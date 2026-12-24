import React, { useState, useRef, useEffect } from "react";
import {
  View, TextInput, TouchableOpacity, Alert,
  Platform, ActivityIndicator, Linking, BackHandler,
  Animated, Easing, Keyboard,
} from "react-native";
import { LoginFontContext, LoginText as Text } from "../src/features/auth/LoginText";
import { AppTextInput } from "../src/components/AppTextInput";
import { LoginScreenLayout, useLoginInputFocus } from "../src/features/auth/LoginScreenLayout";
import { PhoneStep } from "../src/features/auth/LoginPhoneForm";
import { BulaoWordmark } from "../src/components/BulaoWordmark";
import { loginStyles as styles } from "../src/features/auth/loginStyles";
import { loginTheme, loginError, OTP_LENGTH } from "../src/features/auth/loginTheme";
import { dismissLoginKeyboard, traceLogin } from "../src/features/auth/loginDiagnostics";
import { useRouter, useLocalSearchParams } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useAuth } from "../src/auth";
import type { SessionData } from "../src/auth";
import { saveSession } from "../src/auth/authStorage";
import { api } from "../src/api/client";
import { DEFAULT_OTP_RESEND_AFTER_SECONDS, resendOtp, sendOtp, verifyLoginOtp } from "../src/features/auth/otp";
import { newRequestIdempotencyKey } from "../src/utils/installationId";

type OtpChallenge = {
  requestId: string;
  expiresIn: number;
  resendAfter: number;
  otpLength: number;
};

const COLORS = {
  green: loginTheme.primary, cream: loginTheme.surface, white: loginTheme.surface,
  ink: loginTheme.ink, muted: loginTheme.muted, border: loginTheme.border,
  error: loginTheme.error, errorBg: loginTheme.errorBg,
};
const TERMS_URL = process.env.EXPO_PUBLIC_TERMS_URL;
const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL;
function openLegal(title: string, url?: string) {
  if (!url) { Alert.alert(title, "This document is not available yet. Please contact Bulao support."); return; }
  void Linking.openURL(url).catch(() => Alert.alert(title, "Could not open this page. Please try again."));
}

export default function Auth() {
  return (
    <LoginFontContext.Provider value={true}>
      <AuthContent fontsReady={true} />
    </LoginFontContext.Provider>
  );
}


function AuthContent({ fontsReady }: { fontsReady: boolean }) {
  const params = useLocalSearchParams<{ step?: string }>();
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [step, setStep] = useState<"phone" | "otp" | "name">(() => {
    if (params.step === "name") return "name";
    return "phone";
  });
  const [challenge, setChallenge] = useState<OtpChallenge | null>(null);
  const lastActiveChallengeRef = useRef<{ phone: string; challenge: OtpChallenge; expiresAt: number; resendAt: number } | null>(null);
  const sending = useRef(false);
  const verifying = useRef(false);
  const mounted = useRef(true);

  const auth = useAuth();
  const router = useRouter();

  useEffect(() => {
    mounted.current = true;
    traceLogin("screen:mount");
    return () => { mounted.current = false; traceLogin("screen:unmount"); };
  }, []);

  useEffect(() => { traceLogin(`step:${step}`); }, [step]);

  // Redirect if already authenticated with a completed name; or enforce name step if missing
  useEffect(() => {
    if (auth.status === "authenticated") {
      const hasName = auth.user?.name && auth.user.name.trim() !== "" && auth.user.name.trim().toLowerCase() !== "user";
      if (hasName) {
        dismissLoginKeyboard("authenticated-route");
        router.replace("/");
      } else if (step !== "name") {
        dismissLoginKeyboard("name-step");
        setStep("name");
      }
    }
  }, [auth.status, auth.user?.name, step, router]);

  // Handle Android hardware back press cleanly
  useEffect(() => {
    const onBackPress = () => {
      if (sending.current || verifying.current) return true;
      if (step === "otp") {
        dismissLoginKeyboard("back-to-phone");
        setChallenge(null);
        setStep("phone");
        return true;
      }
      if (step === "name") {
        // Prevent accidental return to expired/used OTP form
        if (Platform.OS === "android") {
          BackHandler.exitApp();
        }
        return true;
      }
      return false;
    };

    const sub = BackHandler.addEventListener("hardwareBackPress", onBackPress);
    return () => sub.remove();
  }, [step]);

  const validate = (n: string) => /^[6-9]\d{9}$/.test(n);

  const transitionToOtp = () => {
    dismissLoginKeyboard("otp-step");
    setStep("otp");
  };

  const onContinue = async () => {
    if (sending.current) return;
    setError("");
    if (!validate(phone)) { setError("Please enter a valid Indian mobile number."); return; }
    sending.current = true;
    setLoading(true);

    const fullPhone = "+91" + phone;
    const nowMs = Date.now();
    const cached = lastActiveChallengeRef.current;
    if (cached && cached.phone === fullPhone && cached.expiresAt > nowMs && cached.resendAt > nowMs) {
      setChallenge({
        ...cached.challenge,
        expiresIn: Math.max(1, Math.ceil((cached.expiresAt - nowMs) / 1000)),
        resendAfter: Math.max(1, Math.ceil((cached.resendAt - nowMs) / 1000)),
      });
      sending.current = false;
      setLoading(false);
      transitionToOtp();
      return;
    }

    const idempotencyKey = newRequestIdempotencyKey();

    try {
      const res = await sendOtp(fullPhone, idempotencyKey);

      if (!mounted.current) return;
      if (!res?.requestId || res.deliveryConfirmed !== true) {
        throw new Error("We couldn't confirm your OTP was sent. Please try again.");
      }
      const nextChallenge: OtpChallenge = {
        requestId: res.requestId,
        expiresIn: res.expiresIn || 300,
        resendAfter: res.resendAfter || DEFAULT_OTP_RESEND_AFTER_SECONDS,
        otpLength: res.otpLength || OTP_LENGTH,
      };
      const issuedAt = Date.now();
      lastActiveChallengeRef.current = {
        phone: fullPhone,
        challenge: nextChallenge,
        expiresAt: issuedAt + nextChallenge.expiresIn * 1000,
        resendAt: issuedAt + nextChallenge.resendAfter * 1000,
      };
      setChallenge(nextChallenge);
      transitionToOtp();
    } catch (failure) {
      if (!mounted.current) return;
      console.warn("[Bulao Auth] OTP dispatch failed:", failure);
      setError(loginError(failure));
    } finally {
      sending.current = false;
      if (mounted.current) setLoading(false);
    }
  };

  const isValid = validate(phone);

  const termsFooter = (
    <Text style={styles.footerNotice}>
      By continuing, you agree to our{" "}
      <Text
        style={styles.legalLinkText}
        onPress={() => openLegal("Terms of Service", TERMS_URL || "https://bulao.co/terms")}
      >
        Terms
      </Text>
      {" & "}
      <Text
        style={styles.legalLinkText}
        onPress={() => openLegal("Privacy Policy", PRIVACY_URL || "https://bulao.co/privacy")}
      >
        Privacy Policy
      </Text>
    </Text>
  );

  return (
    <LoginScreenLayout
      step={step}
      showHero={step === "phone" || step === "otp"}
      footer={step === "phone" ? termsFooter : null}
    >
      {step === "phone" ? (
        <PhoneStep phone={phone}
          setPhone={(value) => { setPhone(value.replace(/\D/g, "").slice(0, 10)); setError(""); }}
          error={error} loading={loading} isValid={isValid} onContinue={onContinue} />
      ) : step === "otp" && challenge ? (
        <OtpStep fontsReady={fontsReady} phone={phone} challenge={challenge}
          onBusyChange={(busy) => { verifying.current = busy; }}
          onChallengeUpdate={(next, nextExpiresAt, nextResendAt) => {
            lastActiveChallengeRef.current = {
              phone: "+91" + phone,
              challenge: next,
              expiresAt: nextExpiresAt,
              resendAt: nextResendAt,
            };
          }}
          onChangePhone={() => { dismissLoginKeyboard("change-phone"); setChallenge(null); setStep("phone"); }} />
      ) : <NameStep fontsReady={fontsReady} />}
    </LoginScreenLayout>
  );
}

function extractOtpDigits(raw: string, length: number): string {
  const exactMatch = raw.match(new RegExp(`\\b(\\d{${length}})\\b`));
  if (exactMatch?.[1]) return exactMatch[1];
  return raw.replace(/\D/g, "");
}

function OtpStep({
  fontsReady,
  phone,
  challenge,
  onChangePhone,
  onBusyChange,
  onChallengeUpdate,
}: {
  fontsReady: boolean;
  phone: string;
  challenge: OtpChallenge;
  onChangePhone: () => void;
  onBusyChange: (busy: boolean) => void;
  onChallengeUpdate?: (next: OtpChallenge, expiresAt: number, resendAt: number) => void;
}) {
  const [current, setCurrent] = useState(challenge);
  const [otp, setOtp] = useState<string[]>(() => Array(challenge.otpLength).fill(""));
  const [loading, setLoading] = useState<"verify" | "resend" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [clock, setClock] = useState(Date.now());
  const [resendAt, setResendAt] = useState(() => Date.now() + challenge.resendAfter * 1000);
  const [expiresAt, setExpiresAt] = useState(() => Date.now() + challenge.expiresIn * 1000);
  const inputs = useRef<Array<TextInput | null>>([]);
  const verifyButtonHeight = useRef(56);
  const revealInput = useLoginInputFocus();
  const busy = useRef(false);
  const mounted = useRef(true);
  const focusAfterResend = useRef(false);
  const lastAutoSubmitted = useRef("");
  const [focused, setFocused] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const otpHeaderAnim = useRef(new Animated.Value(1)).current;
  const shakeAnim = useRef(new Animated.Value(0)).current;
  const boxScales = useRef<Animated.Value[]>(
    Array.from({ length: challenge.otpLength }, () => new Animated.Value(1)),
  ).current;

  const triggerShake = () => {
    shakeAnim.setValue(0);
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: -8, duration: 50, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 8, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -5, duration: 55, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 5, duration: 55, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 0, duration: 50, useNativeDriver: true }),
    ]).start();
  };

  const popBox = (idx: number) => {
    const scale = boxScales[idx];
    if (!scale) return;
    scale.setValue(1);
    Animated.sequence([
      Animated.timing(scale, { toValue: 1.08, duration: 75, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(scale, { toValue: 1, duration: 110, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]).start();
  };

  const auth = useAuth();

  useEffect(() => {
    mounted.current = true;
    const timer = setInterval(() => setClock(Date.now()), 1000);
    // Automatically focus first empty OTP box when screen transition is ready
    const focusTimer = setTimeout(() => {
      if (!mounted.current) return;
      const firstEmptyIndex = otp.findIndex((d) => !d);
      const targetIndex = firstEmptyIndex !== -1 ? firstEmptyIndex : 0;
      inputs.current[targetIndex]?.focus();
    }, 200);
    return () => { mounted.current = false; clearInterval(timer); clearTimeout(focusTimer); };
  }, []);

  useEffect(() => {
    const hideSub = Keyboard.addListener("keyboardDidHide", () => {
      setFocused(false);
      setActiveIndex(null);
      inputs.current.forEach((input) => input?.blur());
    });
    return () => hideSub.remove();
  }, []);

  useEffect(() => {
    Animated.timing(otpHeaderAnim, {
      toValue: focused ? 0 : 1,
      duration: 260,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [focused]);

  const headerHeight = otpHeaderAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 68],
  });
  const headerOpacity = otpHeaderAnim.interpolate({
    inputRange: [0, 0.4, 1],
    outputRange: [0, 0.2, 1],
  });
  const headerTranslateY = otpHeaderAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-12, 0],
  });

  const resendSeconds = Math.max(0, Math.ceil((resendAt - clock) / 1000));
  const expired = clock >= expiresAt;

  useEffect(() => {
    if (loading === null && focusAfterResend.current) {
      focusAfterResend.current = false;
      const firstEmptyIndex = otp.findIndex((d) => !d);
      const targetIndex = firstEmptyIndex !== -1 ? firstEmptyIndex : 0;
      inputs.current[targetIndex]?.focus();
    }
  }, [loading]);

  const showFailure = (failure: unknown) => {
    setError(loginError(failure));

  };

  // Verify OTP through centralized backend OtpService and establish session
  const onVerify = async (manualCode?: string) => {
    if (busy.current) return;
    const otpCode = manualCode || otp.join("");
    if (otpCode.length < current.otpLength || Date.now() >= expiresAt) return;
    Keyboard.dismiss();
    busy.current = true;
    onBusyChange(true);
    setLoading("verify");
    setError("");
    setNotice("");

    try {
      const result = await verifyLoginOtp("+91" + phone, current.requestId, otpCode);
      if (!mounted.current) return;

      const session: SessionData = {
        token: result.token,
        expiresAt: result.expiresAt,
        userId: result.user.id,
      };
      await saveSession(session);
      if (mounted.current) {
        auth.login({ ...result.user, phone: result.user.phone || ("+91" + phone) }, session);
        setOtp(Array(current.otpLength).fill(""));
      }
    } catch (failure) {
      if (mounted.current) {
        showFailure(failure);
        const code = (failure as { code?: string } | null)?.code;
        if (code === "INVALID_OTP") {
          triggerShake();
          lastAutoSubmitted.current = "";
          setTimeout(() => {
            if (!mounted.current) return;
            setOtp(Array(current.otpLength).fill(""));
            inputs.current[0]?.focus();
          }, 280);
        }
      }
    } finally {
      busy.current = false;
      onBusyChange(false);
      if (mounted.current) setLoading(null);
    }
  };

  // Resend active OTP (or start fresh after expiry) via centralized backend OtpService
  const onResend = async () => {
    if (busy.current || Date.now() < resendAt) return;
    busy.current = true;
    onBusyChange(true);
    setLoading("resend");
    setError("");
    setNotice("");

    try {
      const res = await resendOtp("+91" + phone, current.requestId, newRequestIdempotencyKey());
      if (!mounted.current) return;
      if (!res?.requestId || res.deliveryConfirmed !== true) {
        throw new Error("We couldn't confirm your OTP was resent. Please try again.");
      }

      const nextChallenge: OtpChallenge = {
        requestId: res.requestId || current.requestId,
        expiresIn: res.expiresIn || current.expiresIn,
        resendAfter: res.resendAfter || current.resendAfter,
        otpLength: res.otpLength || current.otpLength,
      };
      const updatedAt = Date.now();
      const nextExpiresAt = updatedAt + nextChallenge.expiresIn * 1000;
      const nextResendAt = updatedAt + nextChallenge.resendAfter * 1000;
      setCurrent(nextChallenge);
      setOtp(Array(res.otpLength || current.otpLength).fill(""));
      lastAutoSubmitted.current = "";
      setExpiresAt(nextExpiresAt);
      setResendAt(nextResendAt);
      onChallengeUpdate?.(nextChallenge, nextExpiresAt, nextResendAt);
      setNotice(`New OTP sent to +91 ****** ${phone.slice(-4)}`);
      focusAfterResend.current = true;
    } catch (failure) {
      if (mounted.current) {
        const retryAfter = (failure as { status?: number; retryAfter?: number } | null)?.retryAfter;
        const status = (failure as { status?: number } | null)?.status;
        if (status === 429 && typeof retryAfter === "number" && retryAfter > 0) {
          setResendAt(Date.now() + retryAfter * 1000);
        }
        showFailure(failure);
      }
    } finally {
      busy.current = false;
      onBusyChange(false);
      if (mounted.current) setLoading(null);
    }
  };

  const onChange = (idx: number, value: string) => {
    if (busy.current) return;
    const digits = extractOtpDigits(value, current.otpLength);
    const start = digits.length >= current.otpLength ? 0 : idx;
    setError("");
    setNotice("");
    const next = [...otp];
    if (!digits) {
      next[idx] = "";
    } else {
      for (let offset = 0; offset < Math.min(digits.length, current.otpLength - start); offset++) {
        next[start + offset] = digits[offset]!;
        popBox(start + offset);
      }
    }
    setOtp(next);
    if (next.every(Boolean)) {
      const code = next.join("");
      if (code !== lastAutoSubmitted.current) {
        lastAutoSubmitted.current = code;
        void onVerify(code);
      }
    } else {
      lastAutoSubmitted.current = "";
      if (digits) {
        inputs.current[Math.min(current.otpLength - 1, start + digits.length)]?.focus();
      }
    }
  };

  const canVerify = otp.every(Boolean) && !expired && !loading;

  return (
    <View style={styles.otpCard}>
      <Animated.View
        style={{
          maxHeight: headerHeight,
          opacity: headerOpacity,
          transform: [{ translateY: headerTranslateY }],
          overflow: "hidden",
        }}
      >
        <Text style={styles.compactHeading}>Enter {current.otpLength}-digit OTP</Text>
        <Text style={styles.compactSub}>Sent to +91 ****** {phone.slice(-4)}</Text>
      </Animated.View>
      <Animated.View style={[styles.otpRowCompact, { transform: [{ translateX: shakeAnim }] }]}>
        {otp.map((digit, index) => {
          const isBoxFocused = activeIndex === index && !loading;
          const isVerifying = loading === "verify";
          const hasError = !!error && !isBoxFocused;
          const boxScale = boxScales[index] ?? 1;
          return (
            <Animated.View key={index} style={{ flex: 1, maxWidth: 62, transform: [{ scale: boxScale }] }}>
              <AppTextInput
                ref={(ref) => { inputs.current[index] = ref; }}
                style={[
                  styles.otpBoxCompact,
                  !!digit && styles.otpBoxFilled,
                  isBoxFocused && styles.otpBoxFocused,
                  isVerifying && styles.otpBoxVerifying,
                  hasError && styles.otpBoxError,
                ]}
                keyboardType="number-pad"
                maxLength={current.otpLength}
                value={digit}
                editable={!loading && !expired}
                selectTextOnFocus
                onFocus={() => {
                  setFocused(true);
                  setActiveIndex(index);
                  revealInput(inputs.current[index] ?? null, { above: 12, below: verifyButtonHeight.current + 16 });
                }}
                onBlur={() => {
                  setActiveIndex((prev) => (prev === index ? null : prev));
                }}
                onChangeText={(value) => onChange(index, value)}
                onKeyPress={({ nativeEvent }) => {
                  if (nativeEvent.key === "Backspace" && !digit && index > 0) {
                    inputs.current[index - 1]?.focus();
                  }
                }}
                autoComplete="sms-otp"
                importantForAutofill="yes"
                textContentType="oneTimeCode"
                accessibilityLabel={`OTP digit ${index + 1}`}
                selectionColor={COLORS.green}
                cursorColor={COLORS.green}
                textAlign="center"
              />
            </Animated.View>
          );
        })}
      </Animated.View>
      <View style={styles.otpActionRow}>
        <TouchableOpacity disabled={!!loading || resendSeconds > 0} onPress={() => void onResend()}>
          <Text style={[styles.resendCompact, (!!loading || resendSeconds > 0) && styles.resendDisabled]}>
            {loading === "resend" ? "Sending…" : resendSeconds > 0 ? `Resend in ${resendSeconds}s` : expired ? "Send new OTP" : "Resend OTP"}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity disabled={!!loading} onPress={onChangePhone}>
          <Text style={styles.changePhoneText}>Change number</Text>
        </TouchableOpacity>
      </View>
      {expired && <Text style={styles.errorText}>Code expired. Request a new OTP.</Text>}
      {!!notice && !error && <Text accessibilityLiveRegion="polite" style={styles.compactSub}>{notice}</Text>}
      {!!error && <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text>}
      <TouchableOpacity
        style={[styles.btnCompact, !canVerify && styles.btnDisabled]}
        onLayout={(event) => { verifyButtonHeight.current = event.nativeEvent.layout.height; }}
        accessibilityRole="button"
        accessibilityState={{ disabled: !canVerify, busy: loading === "verify" }}
        activeOpacity={0.85}
        onPress={() => void onVerify()}
        disabled={!canVerify}
      >
        <Text style={[styles.btnText, !canVerify && styles.btnTextDisabled]}>{loading === "verify" ? "Signing in…" : "Verify OTP"}</Text>
        {loading === "verify" ? <ActivityIndicator color="#fff" size="small" /> : <Text style={[styles.btnArrow, !canVerify && styles.btnTextDisabled]}>→</Text>}
      </TouchableOpacity>
    </View>
  );
}

function NameStep({ fontsReady }: { fontsReady: boolean }) {
  const inputRef = useRef<TextInput>(null);
  const revealInput = useLoginInputFocus();
  const [name, setName] = useState("");
  const [focused, setFocused] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const auth = useAuth();

  const sanitize = (val: string) => val.trim().replace(/\s+/g, " ");
  const cleaned = sanitize(name);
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
    // Unicode letter validation with spaces, dots, and hyphens (supports all Indian & international scripts)
    if (!/^[\p{L}\s.'-]+$/u.test(cleaned)) {
      setError("Please enter a valid name (letters only).");
      return;
    }

    setSubmitting(true);

    try {
      await api("/users/me", { name: cleaned }, "PATCH");
      auth.updateUser({ name: cleaned });
    } catch (err: any) {
      console.error("Save name error:", err);
      setError(err?.message || "Could not save your name. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.authCard}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", marginBottom: 12 }}>
        <Text style={[styles.heading, { marginBottom: 0 }]}>Welcome to </Text>
        <BulaoWordmark size={24} color={styles.heading.color} />
        <Text style={[styles.heading, { marginBottom: 0 }]}>!</Text>
      </View>
      <Text style={styles.sub}>What should we call you?</Text>

      <View style={[styles.nameInputWrap, focused && styles.inputWrapFocused, !!error && styles.inputWrapError]}>
        <AppTextInput
          style={styles.nameInput}
          placeholder="Enter your full name"
          ref={inputRef}
          placeholderTextColor={COLORS.muted}
          value={name}
          onChangeText={(t) => { setName(t); setError(""); }}
          onFocus={() => { setFocused(true); revealInput(inputRef.current); }}
          onBlur={() => setFocused(false)}
          onSubmitEditing={onSubmit}
          returnKeyType="done"
          autoCapitalize="words"
          autoCorrect={false}
          maxLength={60}
          editable={!submitting}
          selectionColor={COLORS.green}
          cursorColor={COLORS.green}
        />
      </View>

      <View style={styles.errorWrap}>
        {error ? (
          <View style={styles.errorRow}>
            <Text style={styles.errorIcon}>⚠</Text>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}
      </View>

      <TouchableOpacity
        activeOpacity={0.85}
        onPress={onSubmit}
        disabled={submitting || !isValid}
        style={[styles.btn, (!isValid || submitting) && styles.btnDisabled, submitting && styles.btnLoading]}
      >
        {submitting ? (
          <>
            <Text style={styles.btnText}>Saving Name</Text>
            <ActivityIndicator color="#fff" size="small" style={{ marginLeft: 6 }} />
          </>
        ) : (
          <Text style={styles.btnText}>Continue</Text>
        )}
        {!submitting && <Text style={styles.btnArrow}>→</Text>}
      </TouchableOpacity>

      <View style={styles.security}>
        <Text style={styles.lockIcon}>✨</Text>
        <Text style={styles.securityText}>This is how other members will see you</Text>
      </View>
    </View>
  );
}
