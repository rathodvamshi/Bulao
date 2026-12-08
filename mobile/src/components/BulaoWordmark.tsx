import React, { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, View, Text, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";
import { loginTheme } from "../features/auth/loginTheme";
import {
  BULAO_RAY_PIVOT_X,
  BULAO_RAY_PIVOT_Y,
  BULAO_WORDMARK_BODY_PATH,
  BULAO_WORDMARK_HEIGHT,
  BULAO_WORDMARK_RAY_LOWER_PATH,
  BULAO_WORDMARK_RAY_MIDDLE_PATH,
  BULAO_WORDMARK_RAY_UPPER_PATH,
  BULAO_WORDMARK_WIDTH,
} from "./bulaoWordmarkPaths";

const SIGNAL_STRETCH_MS = 150;
const SIGNAL_RECOIL_MS = 90;
const SIGNAL_SETTLE_MS = 90;
const SIGNAL_RETURN_MS = 140;
const SIGNAL_REST_MS = 480;
const SIGNAL_PHASE_STAGGER_MS = 70;
export const SIGNAL_RAY_CYCLE_MS =
  SIGNAL_STRETCH_MS + SIGNAL_RECOIL_MS + SIGNAL_SETTLE_MS + SIGNAL_RETURN_MS + SIGNAL_REST_MS;

const VIEWBOX_TOP = -5;
const VIEWBOX_WIDTH = BULAO_WORDMARK_WIDTH;
const VIEWBOX_HEIGHT = BULAO_WORDMARK_HEIGHT - VIEWBOX_TOP;
const VIEWBOX = `0 ${VIEWBOX_TOP} ${VIEWBOX_WIDTH} ${VIEWBOX_HEIGHT}`;

export type BulaoWordmarkProps = {
  /** Size in pixels or preset ("sm" = 22, "md" = 28, "lg" = 38, "xl" = 48). Defaults to "lg" (38). */
  size?: number | "sm" | "md" | "lg" | "xl";
  /** Brand color, defaults to #174C35 (forest green) */
  color?: string;
  /** Whether to show callout signal rays. Defaults to true. */
  withSignal?: boolean;
  /** Retained for layout compatibility across callers. */
  pinScale?: number;
  /** @deprecated The mark uses transparent vector cutouts so it adapts to any background. */
  pinHoleColor?: string;
  /** Callout ray color; defaults to the main wordmark color to match the signature lockup. */
  signalColor?: string;
  /** Gently animate the 3 callout rays above the calling character. */
  animateSignal?: boolean;
  /** Optional tagline rendered below the title */
  tagline?: string;
  /** Tagline color, defaults to #2E5240 */
  taglineColor?: string;
  /** Align items horizontally: "center" (default) | "flex-start" */
  align?: "center" | "flex-start";
  /** Container custom style */
  style?: StyleProp<ViewStyle>;
};

function resolveFontSize(size: number | "sm" | "md" | "lg" | "xl" | undefined): number {
  if (typeof size === "number") return size;
  switch (size) {
    case "sm":
      return 22;
    case "md":
      return 28;
    case "xl":
      return 48;
    case "lg":
    default:
      return 38;
  }
}

export function BulaoWordmark({
  size = "lg",
  color = loginTheme.primary,
  withSignal = true,
  signalColor,
  animateSignal = true,
  tagline,
  taglineColor = "#2E5240",
  align = "center",
  style,
}: BulaoWordmarkProps) {
  const signalScaleOne = useRef(new Animated.Value(1)).current;
  const signalScaleTwo = useRef(new Animated.Value(1)).current;
  const signalScaleThree = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!animateSignal || !withSignal) return;
    const createPulse = (scale: Animated.Value, phaseDelay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(phaseDelay),
          Animated.timing(scale, {
            toValue: 1.18,
            duration: SIGNAL_STRETCH_MS,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(scale, {
            toValue: 0.92,
            duration: SIGNAL_RECOIL_MS,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(scale, {
            toValue: 1.04,
            duration: SIGNAL_SETTLE_MS,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(scale, {
            toValue: 1,
            duration: SIGNAL_RETURN_MS,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.delay(SIGNAL_REST_MS - phaseDelay),
        ]),
      );
    const loops = [
      createPulse(signalScaleOne, 0),
      createPulse(signalScaleTwo, SIGNAL_PHASE_STAGGER_MS),
      createPulse(signalScaleThree, SIGNAL_PHASE_STAGGER_MS * 2),
    ];
    loops.forEach((loop) => loop.start());
    return () => loops.forEach((loop) => loop.stop());
  }, [animateSignal, withSignal, signalScaleOne, signalScaleTwo, signalScaleThree]);

  const fontSize = resolveFontSize(size);
  const svgHeight = Math.max(20, Math.round(fontSize * 1.18));
  const svgWidth = Math.round(svgHeight * (VIEWBOX_WIDTH / VIEWBOX_HEIGHT));
  const effSignalColor = signalColor ?? color;

  const pivotPxX = (BULAO_RAY_PIVOT_X / VIEWBOX_WIDTH) * svgWidth;
  const pivotPxY = ((BULAO_RAY_PIVOT_Y - VIEWBOX_TOP) / VIEWBOX_HEIGHT) * svgHeight;
  const dx = pivotPxX - svgWidth / 2;
  const dy = pivotPxY - svgHeight / 2;

  const taglineFontSize = Math.max(10, Math.round(fontSize * 0.32));
  const taglineMarginTop = Math.max(2, Math.round(fontSize * 0.1));

  const animatedRays = [
    { key: "lower", path: BULAO_WORDMARK_RAY_LOWER_PATH, scale: signalScaleOne },
    { key: "middle", path: BULAO_WORDMARK_RAY_MIDDLE_PATH, scale: signalScaleTwo },
    { key: "upper", path: BULAO_WORDMARK_RAY_UPPER_PATH, scale: signalScaleThree },
  ] as const;

  return (
    <View style={[styles.container, align === "flex-start" && styles.alignStart, style]}>
      <View
        accessible
        accessibilityLabel="Bulao"
        accessibilityRole="image"
        style={[styles.wordmarkWrap, { width: svgWidth, height: svgHeight }]}
      >
        <Svg width={svgWidth} height={svgHeight} viewBox={VIEWBOX}>
          <Path d={BULAO_WORDMARK_BODY_PATH} fill={color} fillRule="evenodd" />
          {withSignal && !animateSignal ? (
            <>
              <Path d={BULAO_WORDMARK_RAY_LOWER_PATH} fill={effSignalColor} />
              <Path d={BULAO_WORDMARK_RAY_MIDDLE_PATH} fill={effSignalColor} />
              <Path d={BULAO_WORDMARK_RAY_UPPER_PATH} fill={effSignalColor} />
            </>
          ) : null}
        </Svg>

        {withSignal && animateSignal
          ? animatedRays.map((ray) => (
              <Animated.View
                key={ray.key}
                pointerEvents="none"
                style={[
                  StyleSheet.absoluteFill,
                  {
                    transform: [
                      { translateX: dx },
                      { translateY: dy },
                      { scale: ray.scale },
                      { translateX: -dx },
                      { translateY: -dy },
                    ],
                  },
                ]}
              >
                <Svg width={svgWidth} height={svgHeight} viewBox={VIEWBOX}>
                  <Path d={ray.path} fill={effSignalColor} />
                </Svg>
              </Animated.View>
            ))
          : null}
      </View>

      {tagline ? (
        <Text
          maxFontSizeMultiplier={1.2}
          style={[
            styles.tagline,
            {
              fontSize: taglineFontSize,
              marginTop: taglineMarginTop,
              color: taglineColor,
              textAlign: align === "flex-start" ? "left" : "center",
            },
          ]}
        >
          {tagline}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
  },
  alignStart: {
    alignItems: "flex-start",
  },
  wordmarkWrap: {
    position: "relative",
    overflow: "visible",
  },
  tagline: {
    lineHeight: 16,
    fontWeight: "600",
    letterSpacing: 0.4,
  },
});
