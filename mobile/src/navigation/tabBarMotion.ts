import { Animated, Easing } from "react-native";

export const tabBarHiddenProgress = new Animated.Value(0);
let hiddenTarget = false;

export function setTabBarHidden(hidden: boolean) {
  if (hiddenTarget === hidden) return;
  hiddenTarget = hidden;
  tabBarHiddenProgress.stopAnimation();
  Animated.timing(tabBarHiddenProgress, {
    toValue: hidden ? 1 : 0,
    duration: 360,
    easing: Easing.inOut(Easing.cubic),
    useNativeDriver: true,
  }).start();
}
