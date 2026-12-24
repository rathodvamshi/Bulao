import React, { createContext, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { BulaoWordmark } from './BulaoWordmark';

/** True while the startup splash screen is still holding above the initial route. */
export const StartupSplashContext = createContext(false);

interface SplashScreenProps {
  isReady: boolean;
  onExitStart?: () => void;
  onComplete: () => void;
}

const EASE_OUT_EXPO = Easing.bezier(0.22, 1, 0.36, 1);
const ENTRANCE_MS = 450;
const MIN_HOLD_MS = 2000;
const EXIT_FADE_MS = 320;
const PROGRESS_TRACK_WIDTH = 104;

/**
 * Holds the warm ivory brand screen for at least 2 seconds while the first
 * route mounts and decodes its hero artwork silently underneath.
 * Uses a single crisp SVG wordmark and a subtle native-driver progress bar.
 */
export const SplashScreen: React.FC<SplashScreenProps> = ({ isReady, onExitStart, onComplete }) => {
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(0.96)).current;
  const logoTranslateY = useRef(new Animated.Value(12)).current;
  const progressX = useRef(new Animated.Value(-PROGRESS_TRACK_WIDTH)).current;
  const trackOpacity = useRef(new Animated.Value(0)).current;
  const screenOpacity = useRef(new Animated.Value(1)).current;

  const [minHoldDone, setMinHoldDone] = useState(false);
  const [isExiting, setIsExiting] = useState(false);
  const exitStartedRef = useRef(false);
  const completedRef = useRef(false);
  const reduceMotionRef = useRef(false);
  const exitAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const onExitStartRef = useRef(onExitStart);
  onExitStartRef.current = onExitStart;

  useEffect(() => {
    let active = true;
    let introAnim: Animated.CompositeAnimation | null = null;
    const holdTimer = setTimeout(() => {
      if (active) setMinHoldDone(true);
    }, MIN_HOLD_MS);

    void AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduced) => {
        if (!active) return;
        reduceMotionRef.current = reduced;

        if (reduced) {
          logoOpacity.setValue(1);
          logoScale.setValue(1);
          logoTranslateY.setValue(0);
          trackOpacity.setValue(1);
          progressX.setValue(0);
          return;
        }

        introAnim = Animated.parallel([
          Animated.timing(logoOpacity, {
            toValue: 1,
            duration: ENTRANCE_MS,
            easing: EASE_OUT_EXPO,
            useNativeDriver: true,
          }),
          Animated.timing(logoScale, {
            toValue: 1,
            duration: ENTRANCE_MS,
            easing: EASE_OUT_EXPO,
            useNativeDriver: true,
          }),
          Animated.timing(logoTranslateY, {
            toValue: 0,
            duration: ENTRANCE_MS,
            easing: EASE_OUT_EXPO,
            useNativeDriver: true,
          }),
          Animated.sequence([
            Animated.delay(220),
            Animated.timing(trackOpacity, {
              toValue: 1,
              duration: 280,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }),
          ]),
          Animated.timing(progressX, {
            toValue: -PROGRESS_TRACK_WIDTH * 0.12,
            duration: MIN_HOLD_MS - 120,
            easing: Easing.bezier(0.35, 0.0, 0.25, 1.0),
            useNativeDriver: true,
          }),
        ]);
        introAnim.start();
      });

    return () => {
      active = false;
      clearTimeout(holdTimer);
      introAnim?.stop();
    };
  }, [logoOpacity, logoScale, logoTranslateY, progressX, trackOpacity]);

  useEffect(() => {
    return () => {
      exitAnimRef.current?.stop();
      exitAnimRef.current = null;
      if (exitTimerRef.current) {
        clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!isReady || !minHoldDone || exitStartedRef.current) return;
    exitStartedRef.current = true;
    setIsExiting(true);
    onExitStartRef.current?.();

    const finishSplash = () => {
      if (completedRef.current) return;
      completedRef.current = true;
      if (exitTimerRef.current) {
        clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
      onCompleteRef.current();
    };

    if (reduceMotionRef.current) {
      finishSplash();
      return;
    }

    const exitAnim = Animated.sequence([
      Animated.timing(progressX, {
        toValue: 0,
        duration: 130,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.parallel([
        Animated.timing(screenOpacity, {
          toValue: 0,
          duration: EXIT_FADE_MS,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(logoScale, {
          toValue: 1.03,
          duration: EXIT_FADE_MS,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
    ]);
    exitAnimRef.current = exitAnim;
    exitAnim.start(({ finished }) => {
      if (finished) finishSplash();
    });
    // Guarantee unmount even if native driver interrupts the callback
    exitTimerRef.current = setTimeout(finishSplash, EXIT_FADE_MS + 270);
  }, [isReady, minHoldDone, screenOpacity, logoScale, progressX]);

  return (
    <Animated.View
      pointerEvents={isExiting ? 'none' : 'auto'}
      importantForAccessibility={isExiting ? 'no-hide-descendants' : 'yes'}
      accessibilityElementsHidden={isExiting}
      renderToHardwareTextureAndroid
      style={[styles.screen, { opacity: screenOpacity }]}
    >
      <StatusBar style="dark" />
      <Animated.View
        style={[
          styles.centerLockup,
          {
            opacity: logoOpacity,
            transform: [{ translateY: logoTranslateY }, { scale: logoScale }],
          },
        ]}
      >
        <BulaoWordmark
          size={54}
          color="#15533F"
          signalColor="#15533F"
          withSignal
          animateSignal
        />
        <Animated.View style={[styles.progressTrack, { opacity: trackOpacity }]}>
          <Animated.View
            style={[
              styles.progressFill,
              { transform: [{ translateX: progressX }] },
            ]}
          />
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  screen: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FAF8F2',
    zIndex: 1000,
    elevation: 1000,
  },
  centerLockup: {
    alignItems: 'center',
  },
  progressTrack: {
    width: PROGRESS_TRACK_WIDTH,
    height: 2.5,
    borderRadius: 99,
    backgroundColor: '#E5E1D6',
    marginTop: 22,
    overflow: 'hidden',
  },
  progressFill: {
    width: PROGRESS_TRACK_WIDTH,
    height: '100%',
    borderRadius: 99,
    backgroundColor: '#15533F',
  },
});
