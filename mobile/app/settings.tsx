import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, AppState, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import Constants from "expo-constants";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "../src/auth";
import { colors } from "../src/components/ui";
import { api } from "../src/api/client";
import { useLocation } from "../src/store/location";
import { disableAndroidPush, enableAndroidPush, getAndroidPushEnabled } from "../src/notifications/registration";
import { usePostJobStrings } from "../src/i18n";

const MAX_REPORT_LENGTH = 500;
const REPORT_CATEGORIES = ["App problem", "Account", "Safety", "Suggestion", "Other"] as const;
type ReportCategory = (typeof REPORT_CATEGORIES)[number];
type InfoSheet = "about" | "roles" | "terms" | null;

export default function SettingsScreen() {
  const auth = useAuth();
  const insets = useSafeAreaInsets();
  const client = useQueryClient();
  const { language, setLanguage } = usePostJobStrings();
  const [showSignOut, setShowSignOut] = useState(false);
  const [infoSheet, setInfoSheet] = useState<InfoSheet>(null);
  const [expandedRole, setExpandedRole] = useState<"seeker" | "provider" | "service" | null>(null);
  const [reportVisible, setReportVisible] = useState(false);
  const [reportCategory, setReportCategory] = useState<ReportCategory>("App problem");
  const [reportMessage, setReportMessage] = useState("");
  const [reportSuccess, setReportSuccess] = useState(false);
  const [reportError, setReportError] = useState("");
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [notificationLoading, setNotificationLoading] = useState(false);
  const currentLocation = useLocation((state) => state.location);

  useEffect(() => {
    let mounted = true;
    void getAndroidPushEnabled().then((enabled) => { if (mounted) setNotificationsEnabled(enabled); });
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void getAndroidPushEnabled().then((enabled) => { if (mounted) setNotificationsEnabled(enabled); });
    });
    return () => { mounted = false; subscription.remove(); };
  }, []);

  const logoutMutation = useMutation({
    mutationFn: async () => {
      await auth.logout();
      client.clear();
    },
    onError: () => setShowSignOut(false),
  });
  const reportMutation = useMutation({
    mutationFn: () => api<{ id: string; submitted: true }>("/feedback", { category: reportCategory, message: reportMessage.trim() }),
    onSuccess: () => { setReportSuccess(true); setReportError(""); },
    onError: (error) => setReportError(error instanceof Error ? error.message : "Could not send your report. Try again."),
  });

  const toggleNotifications = async (enabled: boolean) => {
    if (notificationLoading) return;
    setNotificationLoading(true);
    try {
      if (enabled) {
        const result = await enableAndroidPush();
        if (result.status !== "enabled") {
          if (result.status === "denied") Alert.alert("Notifications are off", "Allow notifications in your phone settings, then try again.", [{ text: "Cancel", style: "cancel" }, { text: "Open settings", onPress: () => void Linking.openSettings() }]);
          else if (result.status === "expo_go") Alert.alert("App build required", "Push notifications work in the installed Bulao app, not Expo Go.");
          else if (result.status === "unsupported") Alert.alert("Android device required", "Push notifications are available on an Android phone or tablet.");
          else Alert.alert("Could not enable notifications", "Check your connection and try again.");
          return;
        }
        setNotificationsEnabled(true);
      } else {
        await disableAndroidPush();
        setNotificationsEnabled(false);
      }
    } catch {
      Alert.alert("Could not update notifications", "Please check your connection and try again.");
    } finally {
      setNotificationLoading(false);
    }
  };

  const closeReport = () => {
    if (reportMutation.isPending) return;
    setReportVisible(false);
    setReportMessage("");
    setReportCategory("App problem");
    setReportSuccess(false);
    setReportError("");
    reportMutation.reset();
  };

  const row = (icon: React.ComponentProps<typeof Ionicons>["name"], title: string, detail: string, onPress: () => void, last = false) => (
    <Pressable accessibilityRole="button" accessibilityHint={detail} onPress={onPress} style={[styles.settingRow, !last && styles.rowBorder]}>
      <View style={styles.rowIcon}><Ionicons name={icon} size={20} color="#087453" /></View>
      <View style={styles.rowText}><Text style={styles.rowTitle}>{title}</Text><Text style={styles.rowDetail}>{detail}</Text></View>
      <View style={styles.chevronBox}><Ionicons name="chevron-forward" size={17} color="#829188" /></View>
    </Pressable>
  );

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={styles.backButton}><Ionicons name="arrow-back" size={20} color={colors.ink} /></Pressable>
        <Text style={styles.headerTitle}>Settings</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.welcomeCard}>
          <View style={styles.welcomeTop}><View style={styles.brandMark}><Ionicons name="settings-outline" size={21} color="#FFFFFF" /></View><Text style={styles.welcomeEyebrow}>ACCOUNT SETTINGS</Text></View>
          <Text style={styles.welcomeTitle}>Everything in one place.</Text>
          <Text style={styles.welcomeBody}>A few simple settings to make your work easier.</Text>
          <View style={styles.welcomeGlow} />
        </View>

        <Text style={styles.sectionLabel}>PREFERENCES</Text>
        <View style={styles.card}>
          <View style={[styles.settingRow, styles.rowBorder]}>
            <View style={styles.rowIcon}><Ionicons name="notifications-outline" size={20} color="#087453" /></View>
            <View style={styles.rowText}><Text style={styles.rowTitle}>Push notifications</Text><Text style={styles.rowDetail}>{Platform.OS !== "android" ? "Available on Android devices" : notificationsEnabled ? "Job and service updates are on" : "Turn on alerts for important updates"}</Text></View>
            {notificationLoading ? <ActivityIndicator color="#087453" /> : <Switch accessibilityLabel="Push notifications" value={notificationsEnabled} onValueChange={(value) => void toggleNotifications(value)} disabled={Platform.OS !== "android"} trackColor={{ false: "#D8E0DA", true: "#9AD6B8" }} thumbColor={notificationsEnabled ? "#087453" : "#FFFFFF"} />}
          </View>
          {row("navigate-outline", "Work area & alerts", "Choose your work base and travel distance", () => router.push("/work-area"))}
          {row("language-outline", "App language / భాష / भाषा", language === "te" ? "తెలుగు (Telugu)" : language === "hi" ? "हिंदी (Hindi)" : "English", () => {
            const next = language === "en" ? "te" : language === "te" ? "hi" : "en";
            setLanguage(next);
          })}
          {row("location-outline", "Browsing location", currentLocation?.area || "Choose or save the area you use most", () => useLocation.getState().setLocationSheetVisible(true), true)}
        </View>

        <Text style={styles.sectionLabel}>HELP & INFORMATION</Text>
        <View style={styles.card}>
          {row("chatbubble-ellipses-outline", "Report a problem", "Tell us what happened; we’ll review it", () => setReportVisible(true))}
          {row("people-outline", "How roles work", "Choose how you want to use Bulao", () => setInfoSheet("roles"))}
          {row("document-text-outline", "Terms & conditions", "Simple rules for using Bulao", () => setInfoSheet("terms"))}
          {row("information-circle-outline", "About Bulao", "A little about the app", () => setInfoSheet("about"), true)}
        </View>

        <Pressable accessibilityRole="button" accessibilityLabel="Sign out of your Bulao account" onPress={() => setShowSignOut(true)} disabled={logoutMutation.isPending} android_ripple={{ color: "#F1DEDC" }} style={styles.signOutButton}>
          <View style={styles.signOutIcon}><Ionicons name="log-out-outline" size={19} color="#A9433D" /></View>
          <View style={styles.signOutCopy}><Text style={styles.signOutText}>{logoutMutation.isPending ? "Signing out…" : "Sign out"}</Text><Text style={styles.signOutDetail}>You can sign in again anytime</Text></View>
          <View style={styles.signOutArrow}><Ionicons name="chevron-forward" size={17} color="#A9433D" /></View>
        </Pressable>
        {logoutMutation.isError && <Text accessibilityRole="alert" style={styles.inlineError}>Could not sign out. Please try again.</Text>}
        <Text style={styles.version}>Bulao {Constants.expoConfig?.version ?? ""}</Text>
      </ScrollView>

      <Modal visible={showSignOut} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setShowSignOut(false)}>
        <View style={styles.overlay}><View accessibilityViewIsModal style={styles.confirmCard}>
          <View style={styles.confirmIcon}><Ionicons name="log-out-outline" size={25} color="#087453" /></View>
          <Text style={styles.modalTitle}>Sign out of Bulao?</Text><Text style={styles.modalBody}>You can sign back in anytime with your phone number.</Text>
          <Pressable accessibilityRole="button" onPress={() => logoutMutation.mutate()} disabled={logoutMutation.isPending} style={[styles.primaryButton, logoutMutation.isPending && styles.disabled]}>{logoutMutation.isPending ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryButtonText}>Yes, sign out</Text>}</Pressable>
          <Pressable accessibilityRole="button" onPress={() => setShowSignOut(false)} disabled={logoutMutation.isPending} style={styles.cancelButton}><Text style={styles.cancelText}>Stay signed in</Text></Pressable>
        </View></View>
      </Modal>

      <Modal visible={reportVisible} transparent animationType="slide" statusBarTranslucent onRequestClose={closeReport}>
        <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <View accessibilityViewIsModal style={styles.reportCard}>
            <View style={styles.sheetHandle} />
            {reportSuccess ? <>
              <View style={styles.successIcon}><Ionicons name="checkmark" size={28} color="#087453" /></View>
              <Text style={styles.modalTitle}>Thanks for letting us know</Text>
              <Text style={styles.modalBody}>Your report was sent to the Bulao team.</Text>
              <Pressable accessibilityRole="button" onPress={closeReport} style={styles.primaryButton}><Text style={styles.primaryButtonText}>Done</Text></Pressable>
            </> : <>
              <Text style={styles.sheetEyebrow}>WE’RE HERE TO HELP</Text>
              <Text style={styles.sheetTitle}>What’s the issue?</Text>
              <Text style={styles.sheetHint}>Choose a topic and tell us a little more.</Text>
              <View style={styles.categoryWrap}>{REPORT_CATEGORIES.map((category) => <Pressable key={category} accessibilityRole="button" accessibilityState={{ selected: reportCategory === category }} onPress={() => setReportCategory(category)} style={[styles.categoryChip, reportCategory === category && styles.categoryChipSelected]}><Text style={[styles.categoryText, reportCategory === category && styles.categoryTextSelected]}>{category}</Text></Pressable>)}</View>
              <TextInput accessibilityLabel="Describe the issue" value={reportMessage} onChangeText={(value) => { setReportMessage(value.slice(0, MAX_REPORT_LENGTH)); setReportError(""); }} placeholder="Please describe what happened…" placeholderTextColor="#9AA79F" multiline maxLength={MAX_REPORT_LENGTH} textAlignVertical="top" style={styles.reportInput} />
              <View style={styles.inputFooter}><Text style={styles.inputHelper}>At least 10 characters</Text><Text style={styles.charCount}>{reportMessage.length}/{MAX_REPORT_LENGTH}</Text></View>
              {reportError ? <Text accessibilityRole="alert" style={styles.inlineError}>{reportError}</Text> : null}
              <Pressable accessibilityRole="button" onPress={() => reportMutation.mutate()} disabled={reportMutation.isPending || reportMessage.trim().length < 10} style={[styles.primaryButton, (reportMutation.isPending || reportMessage.trim().length < 10) && styles.disabled]}>{reportMutation.isPending ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryButtonText}>Send report</Text>}</Pressable>
              <Pressable accessibilityRole="button" onPress={closeReport} disabled={reportMutation.isPending} style={styles.cancelButton}><Text style={styles.cancelText}>Cancel</Text></Pressable>
            </>}
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={infoSheet !== null} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setInfoSheet(null)}>
        <View style={styles.overlay}><View accessibilityViewIsModal style={styles.infoCard}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => setInfoSheet(null)} style={styles.closeButton}><Ionicons name="close" size={20} color="#64736A" /></Pressable>
          <ScrollView showsVerticalScrollIndicator={false} style={styles.infoScroll} contentContainerStyle={styles.infoScrollContent}>
          {infoSheet === "roles" ? <>
            <View style={styles.infoIcon}><Ionicons name="people-outline" size={23} color="#087453" /></View>
            <Text style={styles.modalTitle}>How roles work</Text><Text style={styles.infoIntro}>Choose a role to see what you can do. You can switch roles from your profile.</Text>
            {([
              { id: "seeker" as const, icon: "briefcase-outline" as const, title: "Find work", summary: "For people looking for a job", points: ["Browse work near your area.", "Apply and follow your applications.", "Agree on pay and details before starting."] },
              { id: "provider" as const, icon: "people-outline" as const, title: "Hire people", summary: "For people who need help with a job", points: ["Post work and review applicants.", "Discuss timing, tasks, and pay clearly.", "Track requests and completed work."] },
              { id: "service" as const, icon: "construct-outline" as const, title: "Offer a service", summary: "For people offering a skill or service", points: ["Create a listing for your service.", "Respond to nearby customer requests.", "Agree on the work and price before you begin."] },
            ]).map((role) => {
              const expanded = expandedRole === role.id;
              return <View key={role.id} style={styles.roleAccordion}>
                <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpandedRole(expanded ? null : role.id)} style={styles.roleAccordionHeader}>
                  <View style={styles.roleIcon}><Ionicons name={role.icon} size={18} color="#087453" /></View>
                  <View style={styles.roleCopy}><Text style={styles.roleTitle}>{role.title}</Text><Text style={styles.roleDescription}>{role.summary}</Text></View>
                  <Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={18} color="#829188" />
                </Pressable>
                {expanded && <View style={styles.rolePoints}>{role.points.map((point, index) => <View key={point} style={styles.rolePoint}><Text style={styles.rolePointNumber}>{index + 1}</Text><Text style={styles.rolePointText}>{point}</Text></View>)}</View>}
              </View>;
            })}
          </> : infoSheet === "terms" ? <>
            <View style={styles.infoIcon}><Ionicons name="document-text-outline" size={23} color="#087453" /></View>
            <Text style={styles.modalTitle}>Terms & conditions</Text><Text style={styles.infoIntro}>A few simple rules help keep Bulao useful and safe for everyone.</Text>
            <View style={styles.termsList}>
              {[
                ["Be honest", "Use accurate details in your profile, job posts, applications, and service listings."],
                ["Treat people with respect", "No harassment, discrimination, threats, scams, or unsafe requests."],
                ["Agree on the work", "Discuss the task, timing, and payment with the other person before work begins."],
                ["Keep your account safe", "Protect your sign-in code and only share personal details when needed."],
                ["Speak up", "Use Report a problem or the safety tools if something feels wrong."],
              ].map(([title, detail], index) => <View key={title} style={[styles.termItem, index === 4 && styles.termItemLast]}><View style={styles.termCheck}><Ionicons name="checkmark" size={13} color="#087453" /></View><View style={styles.roleCopy}><Text style={styles.roleTitle}>{title}</Text><Text style={styles.termDescription}>{detail}</Text></View></View>)}
            </View>
            <Text style={styles.termsNote}>Bulao helps people connect. Each person is responsible for checking the details and agreeing on the work.</Text>
          </> : <>
            <View style={styles.infoIcon}><Ionicons name="leaf-outline" size={23} color="#087453" /></View>
            <Text style={styles.modalTitle}>About Bulao</Text>
            <Text style={styles.aboutBody}>Bulao helps people find local work and connect with people nearby. You can use it to look for a job, hire someone, or offer a service.</Text>
            <View style={styles.aboutPoints}>
              <View style={styles.aboutPoint}><View style={styles.aboutPointIcon}><Ionicons name="location-outline" size={17} color="#087453" /></View><View style={styles.roleCopy}><Text style={styles.aboutPointTitle}>Made for your area</Text><Text style={styles.aboutPointText}>See jobs and services close to you.</Text></View></View>
              <View style={styles.aboutPoint}><View style={styles.aboutPointIcon}><Ionicons name="swap-horizontal-outline" size={17} color="#087453" /></View><View style={styles.roleCopy}><Text style={styles.aboutPointTitle}>Flexible for everyone</Text><Text style={styles.aboutPointText}>Switch between finding work, hiring, and services.</Text></View></View>
              <View style={[styles.aboutPoint, styles.aboutPointLast]}><View style={styles.aboutPointIcon}><Ionicons name="chatbubble-ellipses-outline" size={17} color="#087453" /></View><View style={styles.roleCopy}><Text style={styles.aboutPointTitle}>Keep the details clear</Text><Text style={styles.aboutPointText}>Talk through the job and pay before work begins.</Text></View></View>
            </View>
            <View style={styles.aboutVersion}><Text style={styles.aboutVersionLabel}>APP VERSION</Text><Text style={styles.aboutVersionValue}>{Constants.expoConfig?.version ?? "—"}</Text></View>
          </>}
          <Pressable accessibilityRole="button" onPress={() => setInfoSheet(null)} style={styles.primaryButton}><Text style={styles.primaryButtonText}>Got it</Text></Pressable>
          </ScrollView>
        </View></View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F5F7F4" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 19, paddingBottom: 13, backgroundColor: "#F5F7F4", borderBottomWidth: 1, borderBottomColor: "#E8EDE8" },
  backButton: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 20, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E4EAE5" },
  headerTitle: { fontSize: 18, fontWeight: "800", color: colors.ink }, headerSpacer: { width: 40 },
  content: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 38, gap: 11 },
  welcomeCard: { overflow: "hidden", borderRadius: 24, padding: 21, marginBottom: 6, backgroundColor: "#075B43" },
  welcomeTop: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 19 }, brandMark: { width: 36, height: 36, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.17)" },
  welcomeEyebrow: { color: "#C5E5D4", fontSize: 10, fontWeight: "800", letterSpacing: 2 }, welcomeTitle: { color: "#FFFFFF", fontSize: 23, fontWeight: "900", letterSpacing: -0.45 }, welcomeBody: { color: "#D6E9DF", fontSize: 13, lineHeight: 19, marginTop: 6 }, welcomeGlow: { position: "absolute", width: 155, height: 155, borderRadius: 80, right: -68, top: -75, backgroundColor: "rgba(255,255,255,0.07)" },
  sectionLabel: { fontSize: 10, fontWeight: "900", letterSpacing: 1.2, color: "#7C8A81", marginTop: 7, marginBottom: 1, marginLeft: 3 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 20, paddingHorizontal: 15, borderWidth: 1, borderColor: "#E6ECE7", shadowColor: "#173426", shadowOpacity: 0.04, shadowRadius: 9, shadowOffset: { width: 0, height: 3 }, elevation: 1 },
  settingRow: { minHeight: 76, width: "100%", flexDirection: "row", flexWrap: "nowrap", alignItems: "center", gap: 12 }, rowBorder: { borderBottomWidth: 1, borderBottomColor: "#EFF2EF" }, rowIcon: { flexShrink: 0, width: 42, height: 42, borderRadius: 14, backgroundColor: "#EDF6EF", alignItems: "center", justifyContent: "center" }, rowText: { flex: 1, minWidth: 0, gap: 3 }, rowTitle: { fontSize: 14, fontWeight: "800", color: colors.ink }, rowDetail: { fontSize: 12, lineHeight: 16, color: "#75837A" }, chevronBox: { width: 24, flexShrink: 0, alignItems: "center", justifyContent: "center" }, pressed: { opacity: 0.72 },
  signOutButton: { minHeight: 72, width: "100%", flexDirection: "row", flexWrap: "nowrap", alignItems: "center", paddingHorizontal: 14, gap: 12, marginTop: 6, borderRadius: 18, borderWidth: 1, borderColor: "#EEDAD7", backgroundColor: "#FFF9F8", overflow: "hidden" }, signOutIcon: { width: 42, height: 42, flexShrink: 0, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "#F8E9E7" }, signOutCopy: { flex: 1, gap: 3 }, signOutText: { fontSize: 14, fontWeight: "800", color: "#A9433D" }, signOutDetail: { fontSize: 11, color: "#8C716E" }, signOutArrow: { width: 30, height: 30, flexShrink: 0, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: "#F9ECEA" }, version: { textAlign: "center", fontSize: 11, color: "#8A978F", marginTop: 4 },
  overlay: { flex: 1, backgroundColor: "rgba(13, 28, 20, 0.5)", justifyContent: "center", alignItems: "center", padding: 20 }, confirmCard: { width: "100%", maxWidth: 370, padding: 25, borderRadius: 26, backgroundColor: "#FFFFFF", alignItems: "center", elevation: 14 }, confirmIcon: { width: 56, height: 56, borderRadius: 19, backgroundColor: "#EAF5ED", alignItems: "center", justifyContent: "center", marginBottom: 16 }, modalTitle: { fontSize: 21, fontWeight: "900", color: colors.ink, textAlign: "center", letterSpacing: -0.25 }, modalBody: { marginTop: 8, marginBottom: 22, fontSize: 14, lineHeight: 20, color: "#68766E", textAlign: "center" }, primaryButton: { minHeight: 50, alignSelf: "stretch", alignItems: "center", justifyContent: "center", borderRadius: 15, backgroundColor: "#075B43", marginTop: 5 }, primaryButtonText: { color: "#FFFFFF", fontSize: 14, fontWeight: "800" }, disabled: { opacity: 0.52 }, cancelButton: { paddingVertical: 14 }, cancelText: { color: "#52635A", fontSize: 14, fontWeight: "700" },
  reportCard: { width: "100%", maxWidth: 470, padding: 22, borderRadius: 27, backgroundColor: "#FFFFFF", elevation: 14 }, sheetHandle: { width: 38, height: 4, borderRadius: 2, backgroundColor: "#D9E0DB", alignSelf: "center", marginBottom: 20 }, sheetEyebrow: { fontSize: 10, fontWeight: "900", letterSpacing: 1.3, color: "#348364", marginBottom: 7 }, sheetTitle: { fontSize: 24, fontWeight: "900", color: colors.ink, letterSpacing: -0.5 }, sheetHint: { fontSize: 13, color: "#75837A", marginTop: 5, marginBottom: 15 }, categoryWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 14 }, categoryChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: "#DFE7E1", backgroundColor: "#FFFFFF" }, categoryChipSelected: { borderColor: "#087453", backgroundColor: "#EAF5EF" }, categoryText: { fontSize: 12, fontWeight: "700", color: "#52635A" }, categoryTextSelected: { color: "#075B43" }, reportInput: { minHeight: 128, maxHeight: 180, borderWidth: 1, borderColor: "#DFE7E1", borderRadius: 15, padding: 13, fontSize: 14, lineHeight: 20, color: colors.ink, backgroundColor: "#FBFCFB" }, inputFooter: { flexDirection: "row", justifyContent: "space-between", marginTop: 7, marginBottom: 12 }, inputHelper: { fontSize: 11, color: "#8A978F" }, charCount: { fontSize: 11, color: "#75837A", fontVariant: ["tabular-nums"] }, inlineError: { color: "#B42318", fontSize: 12, textAlign: "center", marginBottom: 8 }, successIcon: { width: 58, height: 58, borderRadius: 20, alignSelf: "center", alignItems: "center", justifyContent: "center", backgroundColor: "#EAF5ED", marginBottom: 15 },
  infoCard: { width: "100%", maxWidth: 390, maxHeight: "88%", padding: 24, paddingTop: 28, borderRadius: 26, backgroundColor: "#FFFFFF", elevation: 14 }, infoScroll: { flexShrink: 1 }, infoScrollContent: { paddingTop: 5, paddingBottom: 2 }, closeButton: { position: "absolute", top: 14, right: 14, zIndex: 2, width: 34, height: 34, borderRadius: 17, backgroundColor: "#F2F5F2", alignItems: "center", justifyContent: "center" }, infoIcon: { width: 50, height: 50, borderRadius: 17, backgroundColor: "#EAF5ED", alignItems: "center", justifyContent: "center", marginBottom: 15 }, infoIntro: { marginTop: 7, marginBottom: 16, fontSize: 13, lineHeight: 19, color: "#68766E" }, roleAccordion: { borderWidth: 1, borderColor: "#E8EEE9", borderRadius: 15, marginBottom: 9, overflow: "hidden" }, roleAccordionHeader: { minHeight: 64, flexDirection: "row", alignItems: "center", gap: 11, paddingHorizontal: 11 }, roleIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: "#EDF6EF", alignItems: "center", justifyContent: "center" }, rolePoints: { paddingHorizontal: 14, paddingBottom: 12, paddingTop: 1, gap: 8 }, rolePoint: { flexDirection: "row", alignItems: "flex-start", gap: 9 }, rolePointNumber: { width: 18, height: 18, borderRadius: 9, textAlign: "center", overflow: "hidden", backgroundColor: "#EAF5ED", color: "#087453", fontSize: 10, fontWeight: "800", lineHeight: 18 }, rolePointText: { flex: 1, fontSize: 12, lineHeight: 18, color: "#52635A" }, termsList: { borderRadius: 16, backgroundColor: "#F8FAF8", paddingHorizontal: 13, paddingVertical: 3 }, termItem: { flexDirection: "row", alignItems: "flex-start", gap: 10, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: "#E9EFEB" }, termItemLast: { borderBottomWidth: 0 }, termCheck: { width: 22, height: 22, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: "#E6F3EA", marginTop: 1 }, termDescription: { marginTop: 3, fontSize: 11.5, lineHeight: 17, color: "#6F7C74" }, termsNote: { fontSize: 11, lineHeight: 17, color: "#7D8981", marginTop: 13, marginBottom: 10 }, roleCopy: { flex: 1, gap: 3 }, roleTitle: { fontSize: 14, fontWeight: "800", color: colors.ink }, roleDescription: { fontSize: 12, lineHeight: 17, color: "#75837A" }, aboutBody: { marginTop: 10, marginBottom: 16, fontSize: 14, lineHeight: 22, color: "#68766E" }, aboutPoints: { borderRadius: 16, backgroundColor: "#F8FAF8", paddingHorizontal: 12, paddingVertical: 3, marginBottom: 14 }, aboutPoint: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "#E9EFEB" }, aboutPointLast: { borderBottomWidth: 0 }, aboutPointIcon: { width: 32, height: 32, borderRadius: 11, backgroundColor: "#E6F3EA", alignItems: "center", justifyContent: "center" }, aboutPointTitle: { fontSize: 12, fontWeight: "800", color: colors.ink }, aboutPointText: { marginTop: 2, fontSize: 11, lineHeight: 16, color: "#6F7C74" }, aboutVersion: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 13, backgroundColor: "#F5F8F5", borderRadius: 13, marginBottom: 14 }, aboutVersionLabel: { fontSize: 10, fontWeight: "800", letterSpacing: 0.8, color: "#75837A" }, aboutVersionValue: { fontSize: 13, fontWeight: "800", color: colors.ink },
});
