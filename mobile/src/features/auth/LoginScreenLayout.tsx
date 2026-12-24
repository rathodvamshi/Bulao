import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, Animated, Easing, Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, TouchableWithoutFeedback, View, useWindowDimensions } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { LoginHero } from "./LoginHero";
import { loginStyles as styles } from "./loginStyles";
import { loginTheme } from "./loginTheme";
import { dismissLoginKeyboard } from "./loginDiagnostics";
import { StartupSplashContext } from "../../components/SplashScreen";

type Props = { children: ReactNode; footer: ReactNode; showHero: boolean; step: "phone" | "otp" | "name" };
type RevealSpace = { above?: number; below?: number };
const InputVisibilityContext = createContext<(input: TextInput | null, space?: RevealSpace) => void>(() => {});
export const useLoginInputFocus = () => useContext(InputVisibilityContext);

const EASE_OUT_EXPO = Easing.bezier(0.22, 1, 0.36, 1);
const HERO_ENTER_MS = 520;
const SHEET_ENTER_MS = 560;
const SHEET_ENTER_DELAY_MS = 90;
const STEP_SLIDE_DISTANCE = 44;
const STEP_EXIT_DISTANCE = 32;
const STEP_ENTER_MS = 340;
const STEP_EXIT_MS = 190;
const STEP_ENTER_DELAY_MS = 30;

export function LoginScreenLayout({ children, footer, showHero, step }: Props) {
  useSafeAreaInsets();
  const splashHolding = useContext(StartupSplashContext);
  // Width controls artwork size. Keyboard-induced window-height changes never
  // change the hero, typography, padding, or component tree.
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, loginTheme.maxWidth);
  const viewportRef = useRef<View>(null);
  const scrollRef = useRef<ScrollView>(null);
  const activeInput = useRef<TextInput | null>(null);
  const revealSpace = useRef<RevealSpace>({});
  const keyboardTop = useRef<number | null>(Keyboard.metrics()?.screenY ?? null);
  const insetRef = useRef(0);
  const pendingFrame = useRef<number | null>(null);
  const revealVersion = useRef(0);
  const requestedOffset = useRef<number | null>(null);
  const userScrolling = useRef(false);
  const manualScroll = useRef(false);
  const reduceMotion = useRef(false);
  const hasEntered = useRef(false);

  // Fade-up entrance after splash screen dissolves
  const heroOpacity = useRef(new Animated.Value(0)).current;
  const heroTranslateY = useRef(new Animated.Value(18)).current;
  const sheetOpacity = useRef(new Animated.Value(0)).current;
  const sheetTranslateY = useRef(new Animated.Value(32)).current;

  // Keyboard lift on phone/otp steps
  const cardLift = useRef(new Animated.Value(0)).current;

  // Component-only horizontal step transition (hero image stays completely stationary)
  const enterX = useRef(new Animated.Value(0)).current;
  const enterOpacity = useRef(new Animated.Value(1)).current;
  const exitX = useRef(new Animated.Value(0)).current;
  const exitOpacity = useRef(new Animated.Value(0)).current;
  const footerOpacity = useRef(new Animated.Value(footer ? 1 : 0)).current;

  const previousStep = useRef(step);
  const previousChildrenRef = useRef<ReactNode>(children);
  const exitKeyRef = useRef(0);
  const [exitingView, setExitingView] = useState<{ key: number; node: ReactNode } | null>(null);
  const transitioning = useRef(false);
  const mounted = useRef(true);
  const [bottomInset, setBottomInset] = useState(0);
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  // Keep latest children ref for clean outgoing cross-slide snapshot
  useEffect(() => {
    previousChildrenRef.current = children;
  });

  // Trigger staggered fade-up as soon as splash starts exiting (or on mount after logout)
  useEffect(() => {
    if (splashHolding || hasEntered.current) return;
    hasEntered.current = true;

    if (reduceMotion.current) {
      heroOpacity.setValue(1);
      heroTranslateY.setValue(0);
      sheetOpacity.setValue(1);
      sheetTranslateY.setValue(0);
      return;
    }

    const entrance = Animated.parallel([
      Animated.timing(heroOpacity, {
        toValue: 1,
        duration: HERO_ENTER_MS,
        easing: EASE_OUT_EXPO,
        useNativeDriver: true,
      }),
      Animated.timing(heroTranslateY, {
        toValue: 0,
        duration: HERO_ENTER_MS,
        easing: EASE_OUT_EXPO,
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.delay(SHEET_ENTER_DELAY_MS),
        Animated.parallel([
          Animated.timing(sheetOpacity, {
            toValue: 1,
            duration: SHEET_ENTER_MS,
            easing: EASE_OUT_EXPO,
            useNativeDriver: true,
          }),
          Animated.timing(sheetTranslateY, {
            toValue: 0,
            duration: SHEET_ENTER_MS,
            easing: EASE_OUT_EXPO,
            useNativeDriver: true,
          }),
        ]),
      ]),
    ]);
    entrance.start();
    return () => entrance.stop();
  }, [splashHolding, heroOpacity, heroTranslateY, sheetOpacity, sheetTranslateY]);

  useEffect(() => {
    // When keyboard is open on phone/otp steps (where hero is shown), slightly lift
    // the card so the Continue button is fully clear of the keyboard keypad.
    // On the name step (showHero is false), card stays completely stationary.
    const liftAmount = keyboardOpen && showHero ? -48 : 0;
    Animated.timing(cardLift, {
      toValue: liftAmount,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [keyboardOpen, showHero, cardLift]);

  useEffect(() => {
    if (reduceMotion.current) {
      footerOpacity.setValue(footer ? 1 : 0);
      return;
    }
    Animated.timing(footerOpacity, {
      toValue: footer ? 1 : 0,
      duration: footer ? 240 : 140,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [footer, footerOpacity]);

  const revealInput = useCallback(() => {
    // Stationary: do not scroll or move the page up
  }, []);

  useLayoutEffect(() => {
    const from = previousStep.current;
    previousStep.current = step;

    enterX.stopAnimation();
    enterOpacity.stopAnimation();
    exitX.stopAnimation();
    exitOpacity.stopAnimation();
    transitioning.current = false;

    const switchingCards = (from === "phone" && step === "otp") || (from === "otp" && step === "phone");
    if (!switchingCards || reduceMotion.current) {
      enterX.setValue(0);
      enterOpacity.setValue(1);
      setExitingView(null);
      return;
    }

    const movingForward = step === "otp";
    const outgoingNode = previousChildrenRef.current;
    const nextExitKey = ++exitKeyRef.current;

    ++revealVersion.current;
    transitioning.current = true;
    setExitingView({ key: nextExitKey, node: outgoingNode });

    exitX.setValue(0);
    exitOpacity.setValue(1);
    enterX.setValue(movingForward ? STEP_SLIDE_DISTANCE : -STEP_SLIDE_DISTANCE);
    enterOpacity.setValue(0);

    const animation = Animated.parallel([
      Animated.timing(exitX, {
        toValue: movingForward ? -STEP_EXIT_DISTANCE : STEP_EXIT_DISTANCE,
        duration: STEP_EXIT_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(exitOpacity, {
        toValue: 0,
        duration: STEP_EXIT_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.delay(STEP_ENTER_DELAY_MS),
        Animated.parallel([
          Animated.timing(enterX, {
            toValue: 0,
            duration: STEP_ENTER_MS,
            easing: EASE_OUT_EXPO,
            useNativeDriver: true,
          }),
          Animated.timing(enterOpacity, {
            toValue: 1,
            duration: Math.round(STEP_ENTER_MS * 0.85),
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ]),
      ]),
    ]);

    animation.start(({ finished }) => {
      transitioning.current = false;
      if (mounted.current && exitKeyRef.current === nextExitKey) {
        setExitingView(null);
      }
      if (finished) revealInput();
    });

    return () => {
      animation.stop();
      transitioning.current = false;
    };
  }, [step, enterX, enterOpacity, exitX, exitOpacity, revealInput]);

  const onInputFocus = useCallback((input: TextInput | null, space: RevealSpace = {}) => {
    activeInput.current = input;
    revealSpace.current = space;
    requestedOffset.current = null;
    userScrolling.current = false;
    manualScroll.current = false;
    revealInput(); // A second input can be focused while the keyboard is open.
  }, [revealInput]);

  useEffect(() => { revealInput(); }, [bottomInset, revealInput]);

  useEffect(() => {
    let disposed = false;
    let preferenceChanged = false;
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", (enabled) => {
      preferenceChanged = true;
      reduceMotion.current = enabled;
      if (enabled && hasEntered.current) {
        heroOpacity.setValue(1);
        heroTranslateY.setValue(0);
        sheetOpacity.setValue(1);
        sheetTranslateY.setValue(0);
        enterX.setValue(0);
        enterOpacity.setValue(1);
        setExitingView(null);
      }
    });
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (!disposed && !preferenceChanged) {
        reduceMotion.current = enabled;
        if (enabled) {
          heroOpacity.setValue(1);
          heroTranslateY.setValue(0);
          sheetOpacity.setValue(1);
          sheetTranslateY.setValue(0);
        }
      }
    }).catch(() => { /* Keep the non-animated fallback if the setting is unavailable. */ });
    return () => { disposed = true; subscription.remove(); };
  }, [heroOpacity, heroTranslateY, sheetOpacity, sheetTranslateY, enterX, enterOpacity]);

  useEffect(() => {
    mounted.current = true;
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const show = Keyboard.addListener(showEvent, (event) => {
      setKeyboardOpen(true);
      keyboardTop.current = event.endCoordinates?.screenY ?? null;
      revealInput();
    });
    const change = Keyboard.addListener("keyboardDidChangeFrame", (event) => {
      if (keyboardTop.current === null || !Keyboard.isVisible()) return;
      keyboardTop.current = event.endCoordinates?.screenY ?? null;
      revealInput();
    });
    const hide = Keyboard.addListener(hideEvent, () => {
      setKeyboardOpen(false);
      ++revealVersion.current;
      requestedOffset.current = null;
      userScrolling.current = false;
      manualScroll.current = false;
      keyboardTop.current = null;
      insetRef.current = 0;
      setBottomInset(0);
      scrollRef.current?.scrollTo({ y: 0, animated: !reduceMotion.current });
    });
    return () => {
      mounted.current = false;
      show.remove(); change.remove(); hide.remove();
      if (pendingFrame.current !== null) cancelAnimationFrame(pendingFrame.current);
    };
  }, [revealInput]);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView style={{ flex: 1 }} enabled={false}>
        <View ref={viewportRef} collapsable={false} style={{ flex: 1 }}>
        <ScrollView ref={scrollRef} style={{ flex: 1 }}
          scrollEnabled={false}
          bounces={false}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled" keyboardDismissMode="none"
          automaticallyAdjustKeyboardInsets={false} automaticallyAdjustContentInsets={false}
          contentInsetAdjustmentBehavior="never" removeClippedSubviews={false}>
          <View style={styles.page}>
            {showHero && (
              <Animated.View
                style={[
                  styles.heroArea,
                  {
                    opacity: heroOpacity,
                    transform: [{ translateY: heroTranslateY }],
                  },
                ]}
              >
                <TouchableWithoutFeedback accessible={false} onPress={() => dismissLoginKeyboard("hero-tap")}>
                  <View><LoginHero width={contentWidth} step={step} keyboardOpen={keyboardOpen} /></View>
                </TouchableWithoutFeedback>
              </Animated.View>
            )}
            <Animated.View
              style={[
                styles.content,
                showHero ? styles.phoneContent : styles.nameContent,
                {
                  opacity: sheetOpacity,
                  transform: [{ translateY: sheetTranslateY }, { translateY: cardLift }],
                },
              ]}
            >
              <View style={localStyles.stepSlot}>
                {exitingView ? (
                  <Animated.View
                    key={`exit-${exitingView.key}`}
                    pointerEvents="none"
                    style={[
                      localStyles.exitLayer,
                      {
                        opacity: exitOpacity,
                        transform: [{ translateX: exitX }],
                      },
                    ]}
                  >
                    <InputVisibilityContext.Provider value={() => {}}>{exitingView.node}</InputVisibilityContext.Provider>
                  </Animated.View>
                ) : null}
                <Animated.View
                  style={{
                    opacity: enterOpacity,
                    transform: [{ translateX: enterX }],
                  }}
                >
                  <InputVisibilityContext.Provider value={onInputFocus}>{children}</InputVisibilityContext.Provider>
                </Animated.View>
              </View>
              {footer ? (
                <Animated.View style={[styles.footer, showHero && styles.phoneFooter, { opacity: footerOpacity }]}>
                  {footer}
                </Animated.View>
              ) : null}
            </Animated.View>
          </View>
        </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const localStyles = StyleSheet.create({
  stepSlot: {
    position: "relative",
    overflow: "hidden",
    width: "100%",
  },
  exitLayer: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
  },
});
