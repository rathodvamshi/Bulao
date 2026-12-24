import { uploadImage } from '../../../api/uploadImage';
import { AppImage as Image } from '../../../components/AppImage';
import { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  Alert,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  TextInput,
  Modal,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import * as ImagePicker from "expo-image-picker";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../../../api/client";
import { organizationApi } from "../../../api/organizationApi";
import {
  invalidateOrganizationQueries,
  queryKeys,
  queryScopeId,
} from "../../../api/queryConfig";
import { colors } from "../../../components/ui";
import { useLocation } from "../../../store/location";
import { useAuth } from "../../../auth";
import { DEFAULT_OTP_RESEND_AFTER_SECONDS, sendPhoneChangeOtp, verifyPhoneChangeOtp } from "../../auth/otp";
import { loginError, OTP_LENGTH } from "../../auth/loginTheme";
import { newRequestIdempotencyKey } from "../../../utils/installationId";
import {
  buildPersonalProfilePatch,
  formatIdentityArea,
  updateScopedBusinessCaches,
  updateScopedPersonalCaches,
  type BusinessIdentityTarget,
} from "../identityHelpers";
import type { CommonProfileData } from "../types";

export function formatPhoneNumber(phone?: string) {
  if (!phone) return "No mobile number";
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) {
    return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  if (digits.length === 12 && digits.startsWith("91")) {
    const core = digits.slice(2);
    return `+91 ${core.slice(0, 5)} ${core.slice(5)}`;
  }
  if (digits.length > 10) {
    const last10 = digits.slice(-10);
    return `+91 ${last10.slice(0, 5)} ${last10.slice(5)}`;
  }
  return phone;
}

function formatMemberSince(createdAt?: number) {
  if (!createdAt) return "Active Member";
  const date = new Date(createdAt > 1e11 ? createdAt : createdAt * 1000);
  if (isNaN(date.getTime())) return "Active Member";
  const month = date.toLocaleString("default", { month: "short" });
  const year = date.getFullYear();
  return `Member since ${month} ${year}`;
}

export function CommonIdentityCard({
  profile,
  compact = false,
  businessOrg = null,
  onEditBusiness,
}: {
  profile: CommonProfileData;
  compact?: boolean;
  businessOrg?: BusinessIdentityTarget | null;
  onEditBusiness?: (orgId: string) => void;
}) {
  const client = useQueryClient();
  const auth = useAuth();
  const token = auth.session?.token || null;
  const userId = auth.user?.id || auth.session?.userId || null;
  const scopeId = queryScopeId(userId, token);

  const authIdentityRef = useRef({ userId, scopeId, token });
  authIdentityRef.current = { userId, scopeId, token };
  const activeBusinessIdRef = useRef<string | null>(businessOrg?.id ?? null);
  activeBusinessIdRef.current = businessOrg?.id ?? null;
  const uploadLockRef = useRef(false);

  const activePhone = profile.phone || auth.user?.phone || "";

  // Edit Modal State
  const [isEditModalVisible, setIsEditModalVisible] = useState(false);
  const [nameInput, setNameInput] = useState(profile.name || "");
  const [currentPhone, setCurrentPhone] = useState(activePhone);

  useEffect(() => {
    if (activePhone && (!currentPhone || currentPhone !== activePhone)) {
      setCurrentPhone(activePhone);
    }
  }, [activePhone]);

  // Phone Change & OTP Flow State
  const [isChangingPhone, setIsChangingPhone] = useState(false);
  const [newPhoneInput, setNewPhoneInput] = useState("");
  const [otpStep, setOtpStep] = useState<"idle" | "otp_sent">("idle");
  const [requestId, setRequestId] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
  const [otpError, setOtpError] = useState("");
  const [otpSuccess, setOtpSuccess] = useState("");
  const [resendAt, setResendAt] = useState(0);
  const [clock, setClock] = useState(() => Date.now());

  useEffect(() => {
    if (otpStep !== "otp_sent") return;
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [otpStep]);

  const resendSeconds = Math.max(0, Math.ceil((resendAt - clock) / 1000));

  const isBusinessIdentity = Boolean(businessOrg);
  const displayName = (isBusinessIdentity ? businessOrg!.name : profile.name) || "Add Your Name";
  const displayPhotoUrl = isBusinessIdentity
    ? businessOrg!.logoUrl ?? null
    : profile.photoUrl ?? null;
  const displayArea = formatIdentityArea(
    isBusinessIdentity ? businessOrg!.area : profile.area,
  );

  const initials = (displayName || "U")
    .trim()
    .split(" ")
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2) || "U";

  // Upload Avatar (Personal) or Business Logo (when explicitly viewing a Business)
  const uploadAvatar = useMutation({
    mutationFn: async () => {
      if (uploadLockRef.current) return null;
      uploadLockRef.current = true;
      const expected = { ...authIdentityRef.current };
      const expectedOrgId = activeBusinessIdRef.current;

      try {
        const picked = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ["images"],
          allowsEditing: true,
          aspect: [1, 1],
          quality: 0.8,
        });
        if (picked.canceled) return null;
        const photo = picked.assets[0];
        if (!photo) return null;

        if (
          authIdentityRef.current.userId !== expected.userId ||
          activeBusinessIdRef.current !== expectedOrgId
        ) {
          return null;
        }

        if (expectedOrgId) {
          if (!expected.token) throw new Error("Please sign in first.");
          const uploaded = await uploadImage(photo, "organization_logo", {
            expectedToken: expected.token,
            expectedUserId: expected.userId,
            isTargetValid: () =>
              authIdentityRef.current.userId === expected.userId &&
              authIdentityRef.current.token === expected.token &&
              activeBusinessIdRef.current === expectedOrgId,
          });
          if (
            authIdentityRef.current.userId !== expected.userId ||
            authIdentityRef.current.token !== expected.token ||
            activeBusinessIdRef.current !== expectedOrgId
          ) {
            return null;
          }
          const nextLogoUrl = uploaded.mediumUrl || uploaded.fullUrl || uploaded.thumbnailUrl;
          const updatedOrg = await organizationApi.update(expected.token, expectedOrgId, {
            logoUrl: nextLogoUrl,
          });
          return {
            kind: "business" as const,
            expected,
            expectedOrgId,
            updatedOrg,
          };
        }

        if (!expected.token) throw new Error("Please sign in first.");
        const uploaded = await uploadImage(photo, "profile", {
          expectedToken: expected.token,
          expectedUserId: expected.userId,
          isTargetValid: () =>
            authIdentityRef.current.userId === expected.userId &&
            authIdentityRef.current.token === expected.token &&
            activeBusinessIdRef.current === null,
        });
        if (
          authIdentityRef.current.userId !== expected.userId ||
          authIdentityRef.current.token !== expected.token ||
          activeBusinessIdRef.current !== null
        ) {
          return null;
        }
        return {
          kind: "personal" as const,
          expected,
          uploaded,
        };
      } finally {
        uploadLockRef.current = false;
      }
    },
    onSuccess: (result) => {
      if (!result) return;
      if (authIdentityRef.current.userId !== result.expected.userId) return;

      if (result.kind === "business") {
        updateScopedBusinessCaches(client, result.expected.scopeId, result.updatedOrg);
        void invalidateOrganizationQueries(
          client,
          result.expected.scopeId,
          result.expectedOrgId,
        );
        return;
      }

      const nextPhotoUrl =
        result.uploaded.thumbnailUrl || result.uploaded.mediumUrl || result.uploaded.fullUrl;
      if (nextPhotoUrl) {
        updateScopedPersonalCaches(client, result.expected.scopeId, {
          photoUrl: nextPhotoUrl,
        });
      }
      void client.invalidateQueries({ queryKey: queryKeys.me(result.expected.scopeId) });
      void client.invalidateQueries({ queryKey: ["profiles", result.expected.scopeId] });
    },
    onError: (err: any) => {
      Alert.alert("Photo Upload Failed", err?.message || "Could not upload your photo. Please try again.");
    },
  });

  // Save Personal Name ONLY (never persists display defaults, browsing location, or business fields)
  const saveName = useMutation({
    mutationFn: async () => {
      if (activeBusinessIdRef.current !== null) return null;
      const expected = { ...authIdentityRef.current };
      const patch = buildPersonalProfilePatch(profile.name, nameInput);
      if (!patch) return { expected, patch: null };
      await api("/users/me", patch, "PATCH", expected.token);
      return { expected, patch };
    },
    onSuccess: (result) => {
      setIsEditModalVisible(false);
      if (!result || !result.patch) return;
      if (authIdentityRef.current.userId !== result.expected.userId) return;
      updateScopedPersonalCaches(client, result.expected.scopeId, {
        name: result.patch.name,
      });
      auth.updateUser({ name: result.patch.name });
      void client.invalidateQueries({ queryKey: queryKeys.me(result.expected.scopeId) });
      void client.invalidateQueries({ queryKey: ["profiles", result.expected.scopeId] });
    },
    onError: (err: any) => {
      setOtpError(err?.message || "Failed to save profile changes.");
    },
  });

  // Send or resend OTP for new mobile number via unified backend OtpService
  const handleSendOtp = async () => {
    if (isSendingOtp) return;
    setOtpError("");
    setOtpSuccess("");
    const cleaned = newPhoneInput.replace(/\D/g, "");
    if (cleaned.length !== 10) {
      setOtpError("Please enter a valid 10-digit mobile number.");
      return;
    }

    try {
      setIsSendingOtp(true);
      const res = await sendPhoneChangeOtp(cleaned, newRequestIdempotencyKey());
      if (!res?.requestId || res.deliveryConfirmed !== true) {
        throw new Error("We couldn't confirm your OTP was sent. Please try again.");
      }
      setRequestId(res.requestId);
      setResendAt(Date.now() + (res.resendAfter || DEFAULT_OTP_RESEND_AFTER_SECONDS) * 1000);
      setOtpStep("otp_sent");
      setOtpSuccess(`OTP sent to +91 ${cleaned}`);
    } catch (err: any) {
      setOtpError(loginError(err));
    } finally {
      setIsSendingOtp(false);
    }
  };

  // Verify OTP and update mobile number in database & local state
  const handleVerifyOtp = async () => {
    if (isVerifyingOtp) return;
    setOtpError("");
    setOtpSuccess("");
    const cleanedPhone = newPhoneInput.replace(/\D/g, "");
    const cleanedOtp = otpCode.replace(/\D/g, "");
    if (cleanedOtp.length !== OTP_LENGTH) {
      setOtpError(`Please enter the ${OTP_LENGTH}-digit OTP received.`);
      return;
    }

    const expected = { ...authIdentityRef.current };
    try {
      setIsVerifyingOtp(true);
      const res = await verifyPhoneChangeOtp(cleanedPhone, requestId, cleanedOtp);
      if (authIdentityRef.current.userId !== expected.userId) return;
      const updatedPhone = res.phone || `+91${cleanedPhone}`;
      setCurrentPhone(updatedPhone);
      auth.updateUser({ phone: updatedPhone });
      updateScopedPersonalCaches(client, expected.scopeId, {
        phone: updatedPhone,
        phoneVerified: 1,
      });
      setIsChangingPhone(false);
      setNewPhoneInput("");
      setOtpStep("idle");
      setOtpCode("");
      setResendAt(0);
      setOtpSuccess("Mobile number updated successfully!");
      void client.invalidateQueries({ queryKey: queryKeys.me(expected.scopeId) });
    } catch (err: any) {
      setOtpError(loginError(err));
    } finally {
      setIsVerifyingOtp(false);
    }
  };

  return (
    <View style={[styles.card, compact && { borderWidth: 0, elevation: 0, shadowOpacity: 0, borderRadius: 16, padding: 14 }]}>
      {/* ── Top Row: Avatar + Info + Top-Right Edit Button ── */}
      <View style={styles.topRow}>
        {/* Avatar with Camera Button */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isBusinessIdentity ? "Change business logo" : "Change profile photo"}
          disabled={uploadAvatar.isPending}
          onPress={() => uploadAvatar.mutate()}
          style={styles.avatarWrap}
        >
          {displayPhotoUrl ? (
            <Image
              source={{ uri: displayPhotoUrl }}
              style={[styles.avatar, compact && { width: 52, height: 52, borderRadius: 26, backgroundColor: "#034E3B" }]}
              accessibilityLabel={displayName}
            />
          ) : (
            <View style={[styles.avatarFallback, compact && { width: 52, height: 52, borderRadius: 26, backgroundColor: "#034E3B" }]}>
              <Text style={[styles.initialsText, compact && { fontFamily: Platform.OS === "android" ? "sans-serif" : "System", fontSize: 20, color: "white" }]}>{initials}</Text>
            </View>
          )}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isBusinessIdentity ? "Change business logo" : "Change profile photo"}
            style={styles.cameraBtn}
            disabled={uploadAvatar.isPending}
            onPress={() => uploadAvatar.mutate()}
          >
            {uploadAvatar.isPending ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Ionicons name="camera" size={13} color="#FFFFFF" />
            )}
          </Pressable>
        </Pressable>

        {/* User Details Column */}
        <View style={styles.detailsCol}>
          <View style={styles.nameRow}>
            <Text style={[styles.nameText, compact && { fontFamily: Platform.OS === "android" ? "sans-serif" : "System", fontSize: 16, flexShrink: 1 }]} numberOfLines={1}>
              {displayName}
            </Text>
            {Boolean(profile.phoneVerified) && <View style={[styles.verifiedShield, compact && { backgroundColor: "#034E3B" }]}>
              <Ionicons name="shield-checkmark" size={12} color={compact ? "white" : "#9FE0BF"} />
            </View>}
          </View>

          {/* Phone Row */}
          <View style={[styles.phoneRow, compact && { flexWrap: "wrap" }]}>
            <Ionicons name="call" size={13} color="#B7D8C8" />
            <Text
              style={[styles.phoneText, compact && { fontFamily: Platform.OS === "android" ? "sans-serif" : "System", fontSize: 11 }]}
              numberOfLines={1}
              ellipsizeMode="clip"
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              {formatPhoneNumber(activePhone || currentPhone || profile.phone)}
            </Text>
          </View>

          {/* Location Picker Row */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isBusinessIdentity ? "Edit business location" : "Change location"}
            onPress={() => {
              if (isBusinessIdentity && businessOrg && onEditBusiness) {
                onEditBusiness(businessOrg.id);
                return;
              }
              useLocation.getState().setLocationSheetVisible(true);
            }}
            style={[styles.locationPill, compact && { backgroundColor: "#034E3B" }]}
          >
            <Ionicons name="location" size={12} color={compact ? "white" : "#B7D8C8"} />
            <Text style={[styles.locationText, compact && { fontFamily: Platform.OS === "android" ? "sans-serif" : "System", color: "white" }]} numberOfLines={1}>
              {displayArea}
            </Text>
            <Ionicons name="chevron-down" size={11} color={compact ? "white" : "#B7D8C8"} />
          </Pressable>
        </View>

        {/* ── Edit Option at Top-Right Corner ── */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isBusinessIdentity ? "Edit business profile" : "Edit profile details"}
          onPress={() => {
            if (isBusinessIdentity && businessOrg && onEditBusiness) {
              onEditBusiness(businessOrg.id);
              return;
            }
            setNameInput(profile.name || "");
            setCurrentPhone(activePhone || currentPhone || profile.phone || "");
            setIsChangingPhone(false);
            setNewPhoneInput("");
            setOtpStep("idle");
            setOtpCode("");
            setOtpError("");
            setOtpSuccess("");
            setIsEditModalVisible(true);
          }}
          style={[styles.editCornerBtn, compact && { backgroundColor: "#034E3B" }]}
        >
          <Ionicons name="pencil" size={13} color="#FFFFFF" />
          <Text style={[styles.editCornerBtnText, compact && { fontFamily: Platform.OS === "android" ? "sans-serif" : "System", color: "white" }]}>Edit</Text>
        </Pressable>
      </View>

      {/* ── Clean Essential Trust Baseline (5.0 ★) ── */}
      {!compact && <View style={styles.cleanTrustRow}>
        <View style={styles.trustPill}>
          {profile.rating !== null && profile.rating !== undefined && profile.rating > 0 ? (
            <>
              <Ionicons name="star" size={13} color="#F5B928" />
              <Text style={styles.trustPillScore}>
                {profile.rating.toFixed(1)}
              </Text>
              <Text style={styles.trustPillDivider}>·</Text>
            </>
          ) : (
            <>
              <Ionicons name="sparkles" size={12} color="#9FE0BF" />
              <Text style={styles.trustPillScore}>New</Text>
              <Text style={styles.trustPillDivider}>·</Text>
            </>
          )}
          <Text style={styles.trustPillText}>
            {profile.phoneVerified ? "Phone verified" : "Phone not verified"}
          </Text>
        </View>
        <Text style={styles.memberSinceText}>
          {formatMemberSince(profile.createdAt)}
        </Text>
      </View>}
      {/* ── Edit Profile & Mobile Number Modal ── */}
      <Modal
        visible={isEditModalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setIsEditModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalOverlay}
        >
          <View style={styles.modalContent}>
            {/* Modal Header */}
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>Edit Profile</Text>
                <Text style={styles.modalSubtitle}>Update your name and mobile number</Text>
              </View>
              <Pressable
                onPress={() => setIsEditModalVisible(false)}
                style={styles.closeBtn}
              >
                <Ionicons name="close" size={20} color={colors.ink} />
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.modalScroll}>
              {/* Field 1: User Full Name */}
              <View style={styles.formGroup}>
                <Text style={styles.fieldLabel}>User Name</Text>
                <TextInput
                  value={nameInput}
                  onChangeText={setNameInput}
                  style={styles.textInput}
                  placeholder="Enter your full name"
                  maxLength={50}
                />
              </View>

              {/* Field 2: Current Mobile Number with Right-Corner [ Change ] Button */}
              <View style={styles.formGroup}>
                <Text style={styles.fieldLabel}>Mobile Number</Text>
                
                <View style={styles.phoneDisplayCard}>
                  <View style={styles.phoneDisplayLeft}>
                    <View style={styles.phoneIconCircle}>
                      <Ionicons name="call" size={15} color="#034E3B" />
                    </View>
                    <View>
                      <Text style={styles.currentPhoneValue}>
                        {formatPhoneNumber(currentPhone || activePhone || profile.phone)}
                      </Text>
                      <Text style={styles.phoneStatusSub}>
                        {profile.phoneVerified ? "Registered Sign-in Number · Verified" : "Registered Sign-in Number"}
                      </Text>
                    </View>
                  </View>

                  {/* Change Button on Right Corner */}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Change mobile number"
                    onPress={() => {
                      setIsChangingPhone(!isChangingPhone);
                      setNewPhoneInput("");
                      setOtpStep("idle");
                      setOtpCode("");
                      setOtpError("");
                      setOtpSuccess("");
                              }}
                    style={[
                      styles.changePhoneCornerBtn,
                      isChangingPhone && styles.changePhoneCornerBtnActive,
                    ]}
                  >
                    <Ionicons
                      name={isChangingPhone ? "close" : "swap-horizontal"}
                      size={13}
                      color={isChangingPhone ? "#DC2626" : "#034E3B"}
                    />
                    <Text
                      style={[
                        styles.changePhoneCornerBtnText,
                        isChangingPhone && { color: "#DC2626" },
                      ]}
                    >
                      {isChangingPhone ? "Cancel" : "Change"}
                    </Text>
                  </Pressable>
                </View>

                {/* When [ Change ] is pressed: Ask New Mobile Number */}
                {isChangingPhone && (
                  <View style={styles.changePhoneBox}>
                    <View style={styles.changePhoneHeader}>
                      <Ionicons name="shield-checkmark" size={15} color="#034E3B" />
                      <Text style={styles.changePhoneTitle}>New Mobile Verification</Text>
                    </View>
                    <Text style={styles.changePhoneSubtitle}>
                      Enter your new 10-digit mobile number. We will send an SMS OTP to confirm before updating.
                    </Text>

                    {/* New Phone Number Input */}
                    <View style={styles.phoneInputRow}>
                      <View style={styles.countryCodeBox}>
                        <Text style={styles.countryCodeText}>+91</Text>
                      </View>
                      <TextInput
                        value={newPhoneInput}
                        onChangeText={(val) => {
                          const digits = val.replace(/\D/g, "").slice(0, 10);
                          setNewPhoneInput(digits);
                          if (otpStep !== "idle") setOtpStep("idle");
                          setOtpError("");
                          setOtpSuccess("");
                        }}
                        style={styles.newPhoneField}
                        placeholder="Enter 10-digit new number"
                        placeholderTextColor="#9CA3AF"
                        keyboardType="phone-pad"
                        maxLength={10}
                        editable={otpStep !== "otp_sent"}
                      />
                    </View>

                    {/* Step 1: Send OTP Button (Only enabled after full 10 digits entered) */}
                    {otpStep === "idle" && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Send OTP"
                        onPress={handleSendOtp}
                        disabled={isSendingOtp || newPhoneInput.length !== 10}
                        style={[
                          styles.sendOtpBtn,
                          newPhoneInput.length !== 10 && styles.sendOtpBtnDisabled,
                        ]}
                      >
                        {isSendingOtp ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                          <>
                            <Ionicons name="paper-plane" size={14} color="#FFFFFF" />
                            <Text style={styles.sendOtpBtnText}>
                              {newPhoneInput.length === 10
                                ? "Send OTP"
                                : `Send OTP (${newPhoneInput.length}/10 digits)`}
                            </Text>
                          </>
                        )}
                      </Pressable>
                    )}

                    {/* Step 2: OTP Entry & Verification */}
                    {otpStep === "otp_sent" && (
                      <View style={styles.otpVerifyContainer}>
                        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                          <Text style={styles.otpInstructions}>
                            Enter {OTP_LENGTH}-digit OTP sent to +91 {newPhoneInput}:
                          </Text>
                          <Pressable
                            accessibilityRole="button"
                            disabled={isSendingOtp || resendSeconds > 0}
                            onPress={handleSendOtp}
                          >
                            <Text style={{ fontSize: 12, fontWeight: "700", color: resendSeconds > 0 ? "#64748B" : "#034E3B" }}>
                              {isSendingOtp ? "Sending…" : resendSeconds > 0 ? `Resend in ${resendSeconds}s` : "Resend OTP"}
                            </Text>
                          </Pressable>
                        </View>
                        <TextInput
                          value={otpCode}
                          onChangeText={(val) => setOtpCode(val.replace(/\D/g, "").slice(0, OTP_LENGTH))}
                          style={styles.otpInput}
                          placeholder="• • • •"
                          placeholderTextColor="#A0AEC0"
                          keyboardType="number-pad"
                          maxLength={OTP_LENGTH}
                          autoFocus
                        />
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Confirm OTP and Update Mobile Number"
                          onPress={handleVerifyOtp}
                          disabled={isVerifyingOtp || otpCode.trim().length < OTP_LENGTH}
                          style={[
                            styles.verifyOtpBtn,
                            otpCode.trim().length < OTP_LENGTH && styles.sendOtpBtnDisabled,
                          ]}
                        >
                          {isVerifyingOtp ? (
                            <ActivityIndicator size="small" color="#FFFFFF" />
                          ) : (
                            <Text style={styles.verifyOtpBtnText}>
                              Confirm OTP &amp; Update Mobile Number
                            </Text>
                          )}
                        </Pressable>
                      </View>
                    )}
                  </View>
                )}

                {/* Feedback Alerts */}
                {otpSuccess ? (
                  <View style={styles.successBox}>
                    <Ionicons name="checkmark-circle" size={16} color="#059669" />
                    <Text style={styles.successBoxText}>{otpSuccess}</Text>
                  </View>
                ) : null}

                {otpError ? (
                  <View style={styles.errorBox}>
                    <Ionicons name="alert-circle" size={16} color="#DC2626" />
                    <Text style={styles.errorBoxText}>{otpError}</Text>
                  </View>
                ) : null}
              </View>
            </ScrollView>

            {/* Modal Actions */}
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setIsEditModalVisible(false)}
                style={styles.modalCancelBtn}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </Pressable>

              <Pressable
                onPress={() => saveName.mutate()}
                disabled={
                  saveName.isPending ||
                  nameInput.trim().length < 2 ||
                  (isChangingPhone && otpStep === "otp_sent")
                }
                style={[
                  styles.modalSaveBtn,
                  (nameInput.trim().length < 2 ||
                    (isChangingPhone && otpStep === "otp_sent")) &&
                    styles.modalSaveBtnDisabled,
                ]}
              >
                {saveName.isPending ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalSaveText}>Save Changes</Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}
const styles = StyleSheet.create({
  card: {
    backgroundColor: "#164638",
    borderRadius: 22,
    padding: 16,
    borderWidth: 1,
    borderColor: "#2D6553",
    shadowColor: "#061C16",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
    gap: 12,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  avatarWrap: {
    position: "relative",
  },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#E9F8EF",
    borderWidth: 2,
    borderColor: "#D2E8DA",
  },
  avatarFallback: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#E9F8EF",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#D2E8DA",
  },
  initialsText: {
    fontSize: 26,
    fontWeight: "900",
    color: "#034E3B",
  },
  cameraBtn: {
    position: "absolute",
    right: -2,
    bottom: -2,
    backgroundColor: "#034E3B",
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#FFFFFF",
    elevation: 2,
  },
  detailsCol: {
    flex: 1,
    gap: 5,
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  nameText: {
    fontSize: 18,
    fontWeight: "900",
    color: "#FFFFFF",
    letterSpacing: -0.3,
  },
  verifiedShield: {
    backgroundColor: "#2A5B4B",
    padding: 2,
    borderRadius: 6,
  },
  phoneRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginVertical: 0,
    minWidth: 0,
  },
  phoneText: {
    fontSize: 12.5,
    color: "#D7E8E0",
    fontWeight: "700",
    letterSpacing: 0.1,
    flexShrink: 1,
    includeFontPadding: false,
  },
  locationPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#205342",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    alignSelf: "flex-start",
    marginTop: 2,
    maxWidth: "100%",
  },
  locationText: {
    fontSize: 11,
    color: "#E5F0EA",
    fontWeight: "700",
    flexShrink: 1,
  },
  editCornerBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#205A47",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    alignSelf: "flex-start",
  },
  editCornerBtnText: {
    fontSize: 12,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  cleanTrustRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#356B58",
  },
  trustPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#205342",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#39705B",
  },
  trustPillScore: {
    fontSize: 12,
    fontWeight: "900",
    color: "#FFFFFF",
  },
  trustPillDivider: {
    fontSize: 12,
    color: "#9DBBAD",
  },
  trustPillText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#C6E2D4",
  },
  memberSinceText: {
    fontSize: 11,
    color: "#A9C5B7",
    fontWeight: "600",
  },

  // Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(13, 35, 24, 0.5)",
    justifyContent: "flex-end",
  },
  modalContent: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: Platform.OS === "ios" ? 36 : 24,
    maxHeight: "85%",
    shadowColor: "#173A2D",
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.16,
    shadowRadius: 20,
    elevation: 18,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#EEF3EF",
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: colors.ink,
  },
  modalSubtitle: {
    fontSize: 12,
    color: colors.mutedLight,
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#F1F5F2",
    alignItems: "center",
    justifyContent: "center",
  },
  modalScroll: {
    gap: 16,
    paddingBottom: 16,
  },
  formGroup: {
    gap: 6,
  },
  fieldLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: "800",
    color: colors.ink,
  },
  verifiedMiniChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "#E9F8EF",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  verifiedMiniText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#034E3B",
  },
  textInput: {
    height: 48,
    backgroundColor: "#FAFBF9",
    borderWidth: 1,
    borderColor: "#DDE5DF",
    borderRadius: 14,
    paddingHorizontal: 14,
    fontSize: 15,
    fontWeight: "600",
    color: colors.ink,
  },
  phoneDisplayCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#FAFBF9",
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#DDE5DF",
  },
  phoneDisplayLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
  },
  phoneIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#E9F8EF",
    alignItems: "center",
    justifyContent: "center",
  },
  currentPhoneValue: {
    fontSize: 14,
    fontWeight: "800",
    color: colors.ink,
  },
  phoneStatusSub: {
    fontSize: 11,
    fontWeight: "600",
    color: "#034E3B",
    marginTop: 1,
  },
  changePhoneCornerBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#E9F8EF",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#D2E8DA",
  },
  changePhoneCornerBtnActive: {
    backgroundColor: "#FEE2E2",
    borderColor: "#FECACA",
  },
  changePhoneCornerBtnText: {
    fontSize: 12,
    fontWeight: "800",
    color: "#034E3B",
  },
  changePhoneBox: {
    backgroundColor: "#F0F7F3",
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#CDE5D6",
    marginTop: 8,
    gap: 8,
  },
  changePhoneHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  changePhoneTitle: {
    fontSize: 13,
    fontWeight: "800",
    color: "#034E3B",
  },
  changePhoneSubtitle: {
    fontSize: 11,
    color: colors.mutedLight,
    lineHeight: 15,
  },
  phoneInputRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#034E3B",
    overflow: "hidden",
    marginTop: 4,
  },
  countryCodeBox: {
    backgroundColor: "#E9F8EF",
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRightWidth: 1,
    borderRightColor: "#D2E8DA",
  },
  countryCodeText: {
    fontSize: 14,
    fontWeight: "800",
    color: "#034E3B",
  },
  newPhoneField: {
    flex: 1,
    height: 46,
    paddingHorizontal: 12,
    fontSize: 15,
    fontWeight: "700",
    color: colors.ink,
  },
  otpNoticeBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#F0FAF4",
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#D2E8DA",
    marginTop: 4,
  },
  otpNoticeText: {
    fontSize: 11,
    color: "#034E3B",
    fontWeight: "600",
    flex: 1,
  },
  sendOtpBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#034E3B",
    paddingVertical: 12,
    borderRadius: 12,
    marginTop: 6,
  },
  sendOtpBtnDisabled: {
    opacity: 0.5,
  },
  sendOtpBtnText: {
    fontSize: 13,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  otpVerifyContainer: {
    backgroundColor: "#F7FAF8",
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#DDE5DF",
    marginTop: 8,
    gap: 10,
  },
  otpInstructions: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.ink,
  },
  otpInput: {
    height: 48,
    backgroundColor: "#FFFFFF",
    borderWidth: 1.5,
    borderColor: "#034E3B",
    borderRadius: 12,
    fontSize: 22,
    fontWeight: "900",
    textAlign: "center",
    letterSpacing: 8,
    color: colors.ink,
  },
  verifyOtpBtn: {
    backgroundColor: "#034E3B",
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  verifyOtpBtnText: {
    fontSize: 13,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  successBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#ECFDF5",
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    marginTop: 4,
  },
  successBoxText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#059669",
    flex: 1,
  },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#FEF2F2",
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#FECACA",
    marginTop: 4,
  },
  errorBoxText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#DC2626",
    flex: 1,
  },
  modalActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 8,
  },
  modalCancelBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: "#F1F5F2",
    alignItems: "center",
    justifyContent: "center",
  },
  modalCancelText: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.ink,
  },
  modalSaveBtn: {
    flex: 2,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: "#034E3B",
    alignItems: "center",
    justifyContent: "center",
  },
  modalSaveBtnDisabled: {
    opacity: 0.5,
  },
  modalSaveText: {
    fontSize: 14,
    fontWeight: "800",
    color: "#FFFFFF",
  },
});
