import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import {
  Keyboard,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewProps,
} from "react-native";

export interface KeyboardAwareScrollViewProps extends ScrollViewProps {
  /** Extra breathing room (in px) kept between the focused input and the top of the keyboard. */
  extraScrollOffset?: number;
}

export interface KeyboardAwareScrollViewHandle {
  scrollToFocusedInput: () => void;
  scrollTo: (options: { x?: number; y?: number; animated?: boolean }) => void;
}

/**
 * Reusable ScrollView that prevents soft-keyboard occlusion on both iOS and Android
 * (including Android 15+ edge-to-edge and legacy adjustResize windows).
 * Measures the ScrollView's actual window bounds against the keyboard screenY so it
 * never double-pads on resized windows and never gets clamped before layout updates.
 */
export const KeyboardAwareScrollView = forwardRef<
  KeyboardAwareScrollViewHandle,
  KeyboardAwareScrollViewProps
>(function KeyboardAwareScrollView(
  {
    children,
    contentContainerStyle,
    extraScrollOffset = 24,
    onScroll,
    onContentSizeChange,
    keyboardShouldPersistTaps = "handled",
    keyboardDismissMode = Platform.OS === "ios" ? "interactive" : "on-drag",
    ...rest
  },
  ref,
) {
  const scrollRef = useRef<ScrollView>(null);
  const scrollYRef = useRef(0);
  const keyboardTopRef = useRef<number | null>(null);
  const pendingScrollRef = useRef(false);
  const [extraBottomPad, setExtraBottomPad] = useState(0);
  const { height: windowHeight } = useWindowDimensions();

  const performScrollToFocused = useCallback(() => {
    const kbTop = keyboardTopRef.current;
    if (kbTop === null) return;

    const focused = TextInput.State.currentlyFocusedInput?.();
    if (!focused || typeof focused.measureInWindow !== "function") return;

    focused.measureInWindow((_x, y, _width, height) => {
      if (!Number.isFinite(y) || !Number.isFinite(height)) return;
      const inputBottom = y + height;
      const safeBottom = kbTop - extraScrollOffset;

      if (inputBottom > safeBottom) {
        const delta = inputBottom - safeBottom;
        scrollRef.current?.scrollTo({
          y: Math.max(0, scrollYRef.current + delta),
          animated: true,
        });
      } else if (y < 84) {
        // Keep focused input below the top navigation bar.
        scrollRef.current?.scrollTo({
          y: Math.max(0, scrollYRef.current - (84 - y)),
          animated: true,
        });
      }
    });
  }, [extraScrollOffset]);

  const scheduleScrollToFocused = useCallback(() => {
    if (keyboardTopRef.current === null) return;
    pendingScrollRef.current = true;
    requestAnimationFrame(() => {
      setTimeout(() => {
        if (pendingScrollRef.current) {
          pendingScrollRef.current = false;
          performScrollToFocused();
        }
      }, Platform.OS === "ios" ? 40 : 90);
    });
  }, [performScrollToFocused]);

  useImperativeHandle(
    ref,
    () => ({
      scrollToFocusedInput: scheduleScrollToFocused,
      scrollTo: (options) => scrollRef.current?.scrollTo(options),
    }),
    [scheduleScrollToFocused],
  );

  useEffect(() => {
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";

    const showSub = Keyboard.addListener(showEvent, (e) => {
      const kbHeight = e?.endCoordinates?.height ?? 0;
      const kbTop =
        typeof e?.endCoordinates?.screenY === "number" && e.endCoordinates.screenY > 0
          ? e.endCoordinates.screenY
          : windowHeight - kbHeight;
      keyboardTopRef.current = kbTop;

      // Measure ScrollView's actual bottom edge to avoid double padding when adjustResize already shrank it.
      const sv = scrollRef.current as unknown as {
        measureInWindow?: (cb: (x: number, y: number, w: number, h: number) => void) => void;
      } | null;

      if (sv && typeof sv.measureInWindow === "function") {
        sv.measureInWindow((_sx, sy, _sw, sHeight) => {
          const svBottom = Number.isFinite(sy) && Number.isFinite(sHeight) ? sy + sHeight : windowHeight;
          const overlap = Math.max(0, svBottom - kbTop);
          setExtraBottomPad(overlap > 0 ? overlap + 16 : 0);
          scheduleScrollToFocused();
        });
      } else {
        setExtraBottomPad(kbHeight);
        scheduleScrollToFocused();
      }
    });

    const hideSub = Keyboard.addListener(hideEvent, () => {
      keyboardTopRef.current = null;
      pendingScrollRef.current = false;
      setExtraBottomPad(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [scheduleScrollToFocused, windowHeight]);

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      scrollYRef.current = e.nativeEvent.contentOffset.y;
      onScroll?.(e);
    },
    [onScroll],
  );

  const handleContentSizeChange = useCallback(
    (w: number, h: number) => {
      onContentSizeChange?.(w, h);
      if (pendingScrollRef.current && keyboardTopRef.current !== null) {
        pendingScrollRef.current = false;
        requestAnimationFrame(() => performScrollToFocused());
      }
    },
    [onContentSizeChange, performScrollToFocused],
  );

  const flatStyle = StyleSheet.flatten(contentContainerStyle) || {};
  const basePaddingBottom =
    typeof flatStyle.paddingBottom === "number" ? flatStyle.paddingBottom : 0;

  return (
    <ScrollView
      ref={scrollRef}
      keyboardShouldPersistTaps={keyboardShouldPersistTaps}
      keyboardDismissMode={keyboardDismissMode}
      onScroll={handleScroll}
      onContentSizeChange={handleContentSizeChange}
      scrollEventThrottle={16}
      contentContainerStyle={[
        contentContainerStyle,
        extraBottomPad > 0 ? { paddingBottom: basePaddingBottom + extraBottomPad } : null,
      ]}
      {...rest}
    >
      {children}
    </ScrollView>
  );
});
