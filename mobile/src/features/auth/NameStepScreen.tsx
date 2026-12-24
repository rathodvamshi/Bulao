import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import Svg, { Path, Rect } from "react-native-svg";
import Ionicons from "@expo/vector-icons/Ionicons";
import { AppTextInput } from "../../components/AppTextInput";
import { BulaoWordmark } from "../../components/BulaoWordmark";
import { api } from "../../api/client";
import { useAuth } from "../../auth";
import { loginTheme } from "./loginTheme";

const FOREST_DARK = "#0A3B24";
const FOREST_BRAND = "#0E3F29";
const CANVAS_BG = "#FCFDFB";

/**
 * Tracks the un-shrunk window height for each width so Android's resize keyboard
 * never shifts the layout or artwork, while still adapting cleanly to foldables/tablets.
 */
function useStableWindowSize() {
  const win = useWindowDimensions();
  const maxHeightByWidth = useRef<Map<number, number>>(new Map());
  const widthKey = Math.round(win.width);
  const currentMax = maxHeightByWidth.current.get(widthKey) ?? 0;
  const stableHeight = Math.max(currentMax, win.height);
  if (win.height > currentMax) {
    maxHeightByWidth.current.set(widthKey, win.height);
  }
  return {
    width: win.width,
    height: stableHeight,
  };
}

function NameOnboardingBackdrop({ width, height }: { width: number; height: number }) {
  const topWidth = Math.min(Math.round(width * 0.52), 260);
  const topHeight = Math.round(topWidth * 0.92);
  const bottomHeight = Math.min(Math.round(height * 0.34), 300);

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { height }]}>
      {/* Top-left layered soft sage curve (never stretches on tablets/tall phones) */}
      <Svg
        width={topWidth}
        height={topHeight}
        viewBox="0 0 180 165"
        preserveAspectRatio="xMinYMin meet"
        style={styles.topDecor}
      >
        <Path d="M0,0 L165,0 C145,58 76,120 0,148 Z" fill="#E4EDE8" />
        <Path d="M0,0 L118,0 C102,48 54,96 0,118 Z" fill="#9EB9AA" />
      </Svg>

      {/* Bottom house watermark + organic forest waves pinned cleanly to the bottom */}
      <Svg
        width={width}
        height={bottomHeight}
        viewBox="0 0 390 240"
        preserveAspectRatio="xMidYMax slice"
        style={styles.bottomDecor}
      >
        <Path
          d="M36,152 L195,24 L272,86 L272,44 L302,44 L302,110 L354,152 L354,240 L36,240 Z"
          fill="#EDF2EF"
        />
        <Path
          d="M78,158 L195,64 L312,158 L312,240 L78,240 Z"
          fill="#F5F8F6"
        />
        <Rect x="166" y="118" width="24" height="22" rx="4" fill="#E6EEEA" />
        <Rect x="200" y="118" width="24" height="22" rx="4" fill="#E6EEEA" />
        <Rect x="166" y="148" width="24" height="22" rx="4" fill="#E6EEEA" />
        <Rect x="200" y="148" width="24" height="22" rx="4" fill="#E6EEEA" />
        <Path d="M128,240 C215,222 286,168 390,114 L390,240 Z" fill="#8BA899" />
        <Path d="M120,240 C228,228 308,194 390,142 L390,240 Z" fill={FOREST_DARK} />
      </Svg>
    </View>
  );
}

export function NameStepScreen() {
  const { width, height } = useStableWindowSize();
  const [name, setName] = useState("");
  const [focused, setFocused] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const auth = useAuth();

  // Responsive metrics computed from the stable (un-shrunk) screen dimensions.
  const isSmallHeight = height < 680;
  const isCompactWidth = width < 360;
  const topOffset = Math.max(
    44,
    Math.min(136, Math.round(height * (isSmallHeight ? 0.1 : 0.145))),
  );
  const wordmarkSize = isCompactWidth ? 44 : isSmallHeight ? 48 : 56;
  const brandGap = isSmallHeight ? 28 : 40;
  const horizontalPad = isCompactWidth ? 18 : 24;
  const controlHeight = isSmallHeight ? 54 : 58;

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(20)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [fadeAnim, slideAnim]);

  const cleaned = name.trim().replace(/\s+/g, " ");
  const isValid = cleaned.length >= 2 && cleaned.length <= 60;

  const onSubmit = async () => {
    if (submitting) return;
    setError("");

    if (cleaned.length < 2) {
      setError("Please enter at least 2 characters.");
      return;
    }
    if (cleaned.length > 60) {
      setError("Name cannot exceed 60 characters.");
      return;
    }
    if (!/^[\p{L}\s.'-]+$/u.test(cleaned)) {
      setError("Please enter a valid name (letters only).");
      return;
    }

    setSubmitting(true);
    try {
      await api("/users/me", { name: cleaned }, "PATCH");
      auth.updateUser({ name: cleaned });
    } catch (err: unknown) {
      console.error("Save name error:", err);
      const msg = (err as { message?: string } | null)?.message;
      setError(msg || "Could not save your name. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.root}>
      <StatusBar style="dark" />
      <NameOnboardingBackdrop width={width} height={height} />
      <SafeAreaView style={styles.safe}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <ScrollView
            contentContainerStyle={[
              styles.scrollContent,
              { paddingTop: topOffset, paddingHorizontal: horizontalPad },
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            bounces={false}
          >
            <Animated.View
              style={[
                styles.content,
                { opacity: fadeAnim, transform: [{ translateY: slideAnim }] },
              ]}
            >
              {/* Centered official Bulao wordmark + tagline */}
              <View style={[styles.brandBlock, { marginBottom: brandGap }]}>
                <BulaoWordmark
                  size={wordmarkSize}
                  color={FOREST_BRAND}
                  withSignal
                  animateSignal
                />
                <Text maxFontSizeMultiplier={1.25} style={styles.tagline}>
                  Local Help. Real People.
                </Text>
              </View>

              {/* Pill name input matching reference design */}
              <View
                style={[
                  styles.inputPill,
                  { minHeight: controlHeight },
                  focused && styles.inputPillFocused,
                  !!error && styles.inputPillError,
                ]}
              >
                <Ionicons
                  name="person-outline"
                  size={22}
                  color={FOREST_BRAND}
                  style={styles.inputIcon}
                />
                <View style={styles.inputDivider} />
                <AppTextInput
                  style={[styles.input, { minHeight: controlHeight - 4 }]}
                  placeholder="What should we call you?"
                  placeholderTextColor="#5C6B64"
                  accessibilityLabel="What should we call you?"
                  maxFontSizeMultiplier={1.2}
                  value={name}
                  onChangeText={(t) => {
                    setName(t);
                    setError("");
                  }}
                  onFocus={() => setFocused(true)}
                  onBlur={() => setFocused(false)}
                  onSubmitEditing={() => void onSubmit()}
                  returnKeyType="done"
                  autoCapitalize="words"
                  autoCorrect={false}
                  textContentType="name"
                  autoComplete="off"
                  importantForAutofill="no"
                  maxLength={60}
                  editable={!submitting}
                  selectionColor={FOREST_BRAND}
                  cursorColor={FOREST_BRAND}
                />
                {isValid && !error && (
                  <View style={styles.validBadge} accessibilityLabel="Valid name">
                    <Ionicons name="checkmark" size={13} color="#FFFFFF" />
                  </View>
                )}
              </View>

              <View style={styles.errorSlot}>
                {!!error && (
                  <View style={styles.errorRow}>
                    <Ionicons name="alert-circle-outline" size={15} color={loginTheme.error} />
                    <Text accessibilityRole="alert" style={styles.errorText}>
                      {error}
                    </Text>
                  </View>
                )}
              </View>

              {/* Full-width forest-green pill CTA */}
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={submitting ? "Saving" : "Get Started"}
                accessibilityState={{ disabled: !isValid || submitting, busy: submitting }}
                activeOpacity={0.86}
                disabled={submitting || !isValid}
                onPress={() => void onSubmit()}
                style={[
                  styles.button,
                  { minHeight: controlHeight },
                  (!isValid || submitting) && styles.buttonDisabled,
                  submitting && styles.buttonLoading,
                ]}
              >
                <Text
                  maxFontSizeMultiplier={1.2}
                  style={[styles.buttonText, !isValid && styles.buttonTextDisabled]}
                >
                  {submitting ? "Saving…" : "Get Started"}
                </Text>
                {submitting ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Ionicons
                    name="arrow-forward"
                    size={21}
                    color={isValid ? "#FFFFFF" : "#6B7E75"}
                  />
                )}
              </TouchableOpacity>

              <Text maxFontSizeMultiplier={1.25} style={styles.footerNote}>
                You can change your name anytime in your profile.
              </Text>
            </Animated.View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: CANVAS_BG,
    overflow: "hidden",
  },
  topDecor: {
    position: "absolute",
    top: 0,
    left: 0,
  },
  bottomDecor: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
  },
  safe: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "flex-start",
    paddingBottom: 32,
  },
  content: {
    width: "100%",
    maxWidth: 420,
    alignSelf: "center",
  },
  brandBlock: {
    alignItems: "center",
  },
  tagline: {
    marginTop: 12,
    fontSize: 17,
    lineHeight: 23,
    fontWeight: "500",
    color: "#4B5B53",
    letterSpacing: 0.2,
    textAlign: "center",
  },
  inputPill: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: "#CDD8D2",
    backgroundColor: "#F7FAF8",
    paddingLeft: 20,
    paddingRight: 16,
    overflow: "hidden",
  },
  inputPillFocused: {
    borderColor: FOREST_BRAND,
    backgroundColor: "#FFFFFF",
    shadowColor: FOREST_DARK,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 2,
  },
  inputPillError: {
    borderColor: loginTheme.error,
    backgroundColor: loginTheme.errorBg,
  },
  inputIcon: {
    marginRight: 12,
  },
  inputDivider: {
    width: 1,
    height: 24,
    backgroundColor: "#CDD8D2",
    marginRight: 14,
  },
  input: {
    flex: 1,
    fontSize: 16,
    fontWeight: "500",
    color: "#102019",
    fontFamily: loginTheme.font,
    backgroundColor: "transparent",
    paddingVertical: 0,
  },
  validBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: FOREST_BRAND,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 8,
  },
  errorSlot: {
    minHeight: 24,
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  errorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  errorText: {
    fontSize: 13,
    lineHeight: 18,
    color: loginTheme.error,
    flexShrink: 1,
  },
  button: {
    width: "100%",
    borderRadius: 999,
    backgroundColor: FOREST_DARK,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    marginTop: 4,
    shadowColor: FOREST_DARK,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 14,
    elevation: 4,
  },
  buttonDisabled: {
    backgroundColor: "#DCE6E1",
    shadowOpacity: 0,
    elevation: 0,
  },
  buttonLoading: {
    opacity: 0.88,
  },
  buttonText: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  buttonTextDisabled: {
    color: "#6B7E75",
  },
  footerNote: {
    marginTop: 18,
    fontSize: 13,
    lineHeight: 18,
    color: "#52625A",
    textAlign: "center",
  },
});
