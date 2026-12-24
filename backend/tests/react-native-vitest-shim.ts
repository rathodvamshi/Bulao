// Minimal Vitest SSR-transform shim for React Native's Flow-syntax entrypoint.
// Component integration tests override primitives cleanly via vi.mock("react-native").
export const View = "View";
export const Text = "Text";
export const Pressable = "Pressable";
export const Modal = "Modal";
export const ScrollView = "ScrollView";
export const ActivityIndicator = "ActivityIndicator";
export const TextInput = "TextInput";
export const KeyboardAvoidingView = "KeyboardAvoidingView";
export const StyleSheet = { create: (s: any) => s, absoluteFill: {}, absoluteFillObject: {} };
export const Platform = { OS: "android" };
export const Share = { share: async () => ({}) };
export const Linking = { openURL: async () => {} };
export const Alert = { alert: () => {} };
export const Vibration = { vibrate: () => {} };
export const useWindowDimensions = () => ({ width: 390, height: 844 });
export const AccessibilityInfo = { isReduceMotionEnabled: async () => true };
export const BackHandler = { addEventListener: () => ({ remove: () => {} }) };
export const PanResponder = { create: () => ({ panHandlers: {} }) };
export const Animated = {
  Value: class { constructor(public val: number) {} setValue(v: number) { this.val = v; } stopAnimation() {} },
  View: "AnimatedView",
  timing: () => ({ start: (cb?: any) => cb?.({ finished: true }) }),
  spring: () => ({ start: (cb?: any) => cb?.({ finished: true }) }),
  parallel: () => ({ start: (cb?: any) => cb?.({ finished: true }) }),
};
export const Easing = { in: (x: any) => x, out: (x: any) => x, cubic: (x: any) => x, quad: (x: any) => x };
export default "Ionicons";
export const router = { push: () => {}, replace: () => {}, back: () => {}, canGoBack: () => true };
export const useFocusEffect = () => {};
export const useSafeAreaInsets = () => ({ top: 24, bottom: 16, left: 0, right: 0 });
