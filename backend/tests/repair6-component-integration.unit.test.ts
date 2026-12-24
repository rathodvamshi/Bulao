import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "../../mobile/node_modules/@tanstack/react-query";

type HookCell = any;

const hookState = vi.hoisted(() => {
  const depsChanged = (prev?: unknown[], next?: unknown[]): boolean => {
    if (!prev || !next) return true;
    if (prev.length !== next.length) return true;
    return prev.some((v, i) => !Object.is(v, next[i]));
  };
  const createVNode = (type: any, props: any, ...children: any[]) => {
    const flatChildren = children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false && c !== true);
    return { type, props: { ...(props || {}), ...(flatChildren.length > 0 ? { children: flatChildren } : {}) } };
  };
  const state: any = {
    slots: [] as any[],
    cursor: 0,
    effectCleanups: new Map<number, (() => void) | undefined>(),
    effectDeps: new Map<number, unknown[] | undefined>(),
    pendingEffects: [] as Array<{ idx: number; fn: () => void | (() => void); deps: unknown[] | undefined }>,
    focusCallbacks: [] as Array<{ fn: () => void | (() => void); cleanup?: (() => void) | void }>,
    backListeners: new Set<() => boolean>(),
    routerCalls: [] as Array<{ method: string; arg: unknown }>,
    alertCalls: [] as Array<{ title: string; message?: string; buttons?: any[] }>,
    authState: {
      session: { token: "tok-a", userId: "user-a" } as { token: string; userId: string } | null,
      user: { id: "user-a", name: "User A" } as { id: string; name?: string } | null,
    },
    locationState: {
      location: { latitude: 17.44, longitude: 78.38, area: "Madhapur" } as any,
    },
    depsChanged,
  };
  const reactObj = {
    Fragment: "Fragment",
    createElement: createVNode,
    createContext: (defVal: any) => ({ Provider: "Provider", Consumer: "Consumer", _currentValue: defVal }),
    useContext: (ctx: any) => ctx?._currentValue,
    useState: (init: any) => {
      const idx = state.cursor++;
      if (idx >= state.slots.length) {
        state.slots[idx] = typeof init === "function" ? init() : init;
      }
      const setter = (val: any) => {
        state.slots[idx] = typeof val === "function" ? val(state.slots[idx]) : val;
      };
      return [state.slots[idx], setter];
    },
    useRef: (init: any) => {
      const idx = state.cursor++;
      if (idx >= state.slots.length) {
        state.slots[idx] = { current: init };
      }
      return state.slots[idx];
    },
    useCallback: (fn: any, deps?: unknown[]) => {
      const idx = state.cursor++;
      const prev = state.slots[idx];
      if (!prev || depsChanged(prev.deps, deps)) {
        state.slots[idx] = { fn, deps };
      }
      return state.slots[idx].fn;
    },
    useMemo: (fn: any, deps?: unknown[]) => {
      const idx = state.cursor++;
      const prev = state.slots[idx];
      if (!prev || depsChanged(prev.deps, deps)) {
        state.slots[idx] = { val: fn(), deps };
      }
      return state.slots[idx].val;
    },
    useEffect: (fn: () => void | (() => void), deps?: unknown[]) => {
      const idx = state.cursor++;
      const prevDeps = state.effectDeps.get(idx);
      if (deps === undefined || !state.effectDeps.has(idx) || depsChanged(prevDeps, deps)) {
        state.pendingEffects.push({ idx, fn, deps });
      }
    },
  };
  state.reactMock = { ...reactObj, default: reactObj };
  state.jsxMock = {
    Fragment: "Fragment",
    jsx: (type: any, props: any) => ({ type, props: props || {} }),
    jsxs: (type: any, props: any) => ({ type, props: props || {} }),
    jsxDEV: (type: any, props: any) => ({ type, props: props || {} }),
  };
  state.queryClientMock = null as any;
  return state;
});

vi.mock("react", () => hookState.reactMock);
vi.mock("../../mobile/node_modules/react", () => hookState.reactMock);
vi.mock("react/jsx-runtime", () => hookState.jsxMock);
vi.mock("../../mobile/node_modules/react/jsx-runtime", () => hookState.jsxMock);

vi.mock("react-native", () => {
  const AnimatedVal = class {
    val: number;
    constructor(v: number) {
      this.val = v;
    }
    setValue(v: number) {
      this.val = v;
    }
    stopAnimation() {}
  };
  const animReturn = { start: (cb?: (res: { finished: boolean }) => void) => cb?.({ finished: true }) };
  return {
    View: "View",
    Text: "Text",
    Pressable: "Pressable",
    Modal: "Modal",
    ScrollView: "ScrollView",
    ActivityIndicator: "ActivityIndicator",
    TextInput: "TextInput",
    KeyboardAvoidingView: "KeyboardAvoidingView",
    StyleSheet: { create: (s: any) => s, absoluteFill: {}, absoluteFillObject: {} },
    Platform: { OS: "android" },
    Share: { share: vi.fn() },
    Linking: { openURL: vi.fn(async () => {}) },
    Alert: {
      alert: vi.fn((title: string, message?: string, buttons?: any[]) => {
        hookState.alertCalls.push({ title, message, buttons });
      }),
    },
    Vibration: { vibrate: vi.fn() },
    useWindowDimensions: () => ({ width: 390, height: 844 }),
    AccessibilityInfo: { isReduceMotionEnabled: vi.fn(async () => true) },
    BackHandler: {
      addEventListener: vi.fn((_ev: string, fn: () => boolean) => {
        hookState.backListeners.add(fn);
        return { remove: () => hookState.backListeners.delete(fn) };
      }),
    },
    PanResponder: { create: () => ({ panHandlers: {} }) },
    Animated: {
      Value: AnimatedVal,
      View: "AnimatedView",
      timing: () => animReturn,
      spring: () => animReturn,
      parallel: () => animReturn,
    },
    Easing: { in: (x: any) => x, out: (x: any) => x, cubic: (x: any) => x, quad: (x: any) => x },
  };
});

vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Ionicons" }));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 16, left: 0, right: 0 }),
}));
vi.mock("expo-router", () => ({
  router: {
    push: vi.fn((arg: unknown) => hookState.routerCalls.push({ method: "push", arg })),
    replace: vi.fn((arg: unknown) => hookState.routerCalls.push({ method: "replace", arg })),
    back: vi.fn(() => hookState.routerCalls.push({ method: "back", arg: null })),
    canGoBack: vi.fn(() => true),
  },
  useFocusEffect: (fn: () => void | (() => void)) => {
    // Invoke once on mount so focus & blur cleanup can be tested explicitly
    if (hookState.focusCallbacks.length === 0) {
      const cleanup = fn();
      hookState.focusCallbacks.push({ fn, cleanup });
    }
  },
}));

vi.mock("@tanstack/react-query", async () => {
  const actual = await vi.importActual<typeof import("@tanstack/react-query")>(
    "../../mobile/node_modules/@tanstack/react-query",
  );
  return {
    ...actual,
    useQueryClient: () => hookState.queryClientMock,
    useQuery: vi.fn(() => ({ data: undefined, refetch: vi.fn(async () => {}), isFetching: false })),
    useMutation: vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
  };
});
vi.mock("../../mobile/node_modules/@tanstack/react-query", async () => {
  const actual = await vi.importActual<typeof import("@tanstack/react-query")>(
    "../../mobile/node_modules/@tanstack/react-query",
  );
  return {
    ...actual,
    useQueryClient: () => hookState.queryClientMock,
    useQuery: vi.fn(() => ({ data: undefined, refetch: vi.fn(async () => {}), isFetching: false })),
    useMutation: vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
  };
});

vi.mock("../../mobile/src/auth", () => ({
  useAuth: () => hookState.authState,
}));
vi.mock("../../mobile/src/store/location", () => ({
  useLocation: (sel: (s: any) => any) => sel(hookState.locationState),
}));
vi.mock("../../mobile/src/components/AppPressable", () => ({
  AppPressable: "AppPressable",
}));
vi.mock("../../mobile/src/components/AppImage", () => ({
  AppImage: "AppImage",
}));
vi.mock("../../mobile/src/api/client", () => ({
  api: vi.fn(async () => ({})),
}));
vi.mock("../../mobile/src/api/serviceApi", () => ({
  serviceApi: {
    request: vi.fn(async () => ({ id: "req-1", status: "PENDING" })),
    getReviews: vi.fn(async () => ({ reviews: [], totalReviews: 0, rating: null })),
    submitRating: vi.fn(async () => ({})),
  },
  invalidateServiceQueries: vi.fn(async () => {}),
  tenDigitPhone: (p: string) => p,
  servicePhoneVisible: () => true,
}));
vi.mock("../../mobile/src/api/serviceRequests", () => ({
  invalidateScopedServiceRequestCaches: vi.fn(async () => {}),
}));
vi.mock("../../mobile/src/api/jobLifecycleCache", () => ({
  invalidateJobLifecycleQueries: vi.fn(async () => {}),
}));
vi.mock("../../mobile/src/features/profile/components/serviceProfileTheme", () => ({
  ServiceText: "Text",
  servicePrice: () => "₹500",
  servicePhotos: () => [],
  serviceCategoryFallbackIcon: () => "construct",
}));
vi.mock("../../mobile/src/features/profile/components/service-detail", () => ({
  ServicesIncludedList: "ServicesIncludedList",
  ServiceLocationMap: "ServiceLocationMap",
  ServiceSpecificationsCard: "ServiceSpecificationsCard",
  ServiceAboutCard: "ServiceAboutCard",
  ServiceReviewsPhotosSection: "ServiceReviewsPhotosSection",
  RateServiceModal: "RateServiceModal",
  FullScreenImageViewer: "FullScreenImageViewer",
}));

import { JobCompletionConfirmationSheet } from "../../mobile/src/components/JobCompletionConfirmationSheet";
import { ServiceCompletionConfirmationSheet } from "../../mobile/src/components/service/ServiceCompletionConfirmationSheet";
import { ServiceListingDetail } from "../../mobile/src/features/profile/components/ServiceListingDetail";
import { api } from "../../mobile/src/api/client";
import { serviceApi, invalidateServiceQueries } from "../../mobile/src/api/serviceApi";

hookState.queryClientMock = new QueryClient({ defaultOptions: { queries: { retry: false } } });
(globalThis as any).React = hookState.reactMock;
(globalThis as any).requestAnimationFrame = () => 1;
(globalThis as any).cancelAnimationFrame = () => {};

function resetHarness() {
  for (const cleanup of hookState.effectCleanups.values()) {
    cleanup?.();
  }
  for (const entry of hookState.focusCallbacks) {
    entry.cleanup?.();
  }
  hookState.slots = [];
  hookState.cursor = 0;
  hookState.effectCleanups.clear();
  hookState.effectDeps.clear();
  hookState.pendingEffects = [];
  hookState.focusCallbacks = [];
  hookState.backListeners.clear();
  hookState.routerCalls = [];
  hookState.alertCalls = [];
  hookState.authState = {
    session: { token: "tok-a", userId: "user-a" },
    user: { id: "user-a", name: "User A" },
  };
  hookState.locationState = {
    location: { latitude: 17.44, longitude: 78.38, area: "Madhapur" },
  };
}

function flushEffects() {
  while (hookState.pendingEffects.length > 0) {
    const batch = hookState.pendingEffects.splice(0);
    for (const eff of batch) {
      hookState.effectCleanups.get(eff.idx)?.();
      const cleanup = eff.fn();
      hookState.effectDeps.set(eff.idx, eff.deps);
      hookState.effectCleanups.set(eff.idx, typeof cleanup === "function" ? cleanup : undefined);
    }
  }
}

function renderComponent<TProps>(Comp: (p: TProps) => any, props: TProps) {
  hookState.cursor = 0;
  let tree = Comp(props);
  flushEffects();
  // One extra pass if effects updated state (mirrors React commit/rerender)
  hookState.cursor = 0;
  tree = Comp(props);
  flushEffects();
  return tree;
}

function unmountHarness() {
  for (const entry of hookState.focusCallbacks) {
    entry.cleanup?.();
  }
  for (const cleanup of hookState.effectCleanups.values()) {
    cleanup?.();
  }
  hookState.effectCleanups.clear();
  hookState.focusCallbacks = [];
}

function findAllNodes(node: any, pred: (n: any) => boolean, acc: any[] = []): any[] {
  if (!node || typeof node !== "object") return acc;
  if (Array.isArray(node)) {
    for (const item of node) findAllNodes(item, pred, acc);
    return acc;
  }
  if (pred(node)) acc.push(node);
  if (node.props?.children) findAllNodes(node.props.children, pred, acc);
  return acc;
}

function findByLabel(tree: any, label: string) {
  return findAllNodes(tree, (n) => n.props?.accessibilityLabel === label)[0];
}

function getAllText(node: any): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (!node || typeof node !== "object") return "";
  if (Array.isArray(node)) return node.map(getAllText).join(" ");
  return getAllText(node.props?.children);
}

describe("Repair 6: Real Component Integration Verification", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    resetHarness();
  });

  afterEach(() => {
    unmountHarness();
    vi.useRealTimers();
  });

  it("JobCompletionConfirmationSheet preserves ratings/tags/feedback across parent rerenders and network errors, enforces mutually exclusive confirm vs reject lock, and resets on a new interaction", async () => {
    let confirmCalls = 0;
    let rejectDeferred: { resolve: () => void } | null = null;
    vi.mocked(api).mockImplementation(
      () =>
        new Promise((resolve) => {
          rejectDeferred = { resolve: () => resolve({}) };
        }),
    );

    const onClose = vi.fn();
    let tree = renderComponent(JobCompletionConfirmationSheet, {
      visible: true,
      interaction: {
        id: "int-1",
        jobId: "job-1",
        status: "IN_PROGRESS",
        title: "Paint room",
        area: "Madhapur",
        otherName: "Raju",
      },
      isOwner: true,
      onClose,
      onConfirm: async () => {
        confirmCalls += 1;
        return { status: "COMPLETED" };
      },
    });

    // Advance from prompt -> confirm_step, then fire Reject AND Confirm concurrently!
    const rejectBtn = findByLabel(tree, "Reject completion because work is not complete");
    expect(rejectBtn).toBeDefined();
    const rejectPromise = rejectBtn.props.onPress(); // in-flight reject holds actionLockRef!

    // Rerender to step or directly simulate confirm attempt while reject is held
    const acceptBtn = findByLabel(tree, "Accept & Confirm Completed");
    acceptBtn.props.onPress();
    tree = renderComponent(JobCompletionConfirmationSheet, {
      visible: true,
      interaction: {
        id: "int-1",
        jobId: "job-1",
        status: "IN_PROGRESS",
        title: "Paint room",
        area: "Madhapur",
        otherName: "Raju",
      },
      isOwner: true,
      onClose,
      onConfirm: async () => {
        confirmCalls += 1;
        return { status: "COMPLETED" };
      },
    });
    const confirmFinalBtn = findByLabel(tree, "Confirm and mark completed");
    // Pressing confirm while reject is in-flight MUST be blocked by shared actionLockRef!
    await confirmFinalBtn?.props?.onPress?.();
    expect(confirmCalls).toBe(0);
    expect(api).toHaveBeenCalledTimes(1);

    // Finish reject -> flush microtasks -> lock releases and onClose fires cleanly
    rejectDeferred!.resolve();
    await rejectPromise;
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(onClose).toHaveBeenCalledTimes(1);

    // Open COMPLETED interaction for rating & feedback flow
    resetHarness();
    let reviewCalls = 0;
    let failReview = true;
    const onSubmitReview = vi.fn(async () => {
      reviewCalls += 1;
      if (failReview) throw new Error("Network offline");
    });

    const baseProps = {
      visible: true,
      interaction: {
        id: "int-rating-1",
        jobId: "job-9",
        status: "COMPLETED",
        title: "Carpenter work",
        area: "Madhapur",
        otherName: "Suresh",
      },
      isOwner: true,
      onClose: () => {},
      onConfirm: async () => ({ status: "COMPLETED" }),
      onSubmitReview,
    };

    tree = renderComponent(JobCompletionConfirmationSheet, baseProps);
    // Select 5 stars, toggle tag "Punctual", enter comment
    findByLabel(tree, "Rate 5 stars").props.onPress();
    findByLabel(tree, "Punctual").props.onPress();
    tree = renderComponent(JobCompletionConfirmationSheet, baseProps);
    const input = findAllNodes(tree, (n) => n.type === "TextInput")[0];
    input.props.onChangeText("Excellent carpenter");

    // Simulate parent rerendering with brand-new interaction object & inline onClose callback!
    tree = renderComponent(JobCompletionConfirmationSheet, {
      ...baseProps,
      interaction: { ...baseProps.interaction, otherName: "Suresh K" },
      onClose: () => {},
    });
    const inputAfterRerender = findAllNodes(tree, (n) => n.type === "TextInput")[0];
    expect(inputAfterRerender.props.value).toBe("Excellent carpenter");

    // Submit review when offline -> error shown, text & rating preserved!
    const submitBtn = findByLabel(tree, "Submit rating and feedback");
    expect(submitBtn).toBeDefined();
    submitBtn.props.onPress();
    await Promise.resolve();
    await Promise.resolve();
    tree = renderComponent(JobCompletionConfirmationSheet, baseProps);
    expect(reviewCalls).toBe(1);
    expect(findAllNodes(tree, (n) => n.type === "TextInput")[0].props.value).toBe("Excellent carpenter");
    expect(getAllText(tree)).toContain("Network offline");

    // Retry succeeds -> moves to success step
    failReview = false;
    const retryBtn = findByLabel(tree, "Submit rating and feedback");
    retryBtn.props.onPress();
    for (let i = 0; i < 10; i += 1) await Promise.resolve();
    tree = renderComponent(JobCompletionConfirmationSheet, baseProps);
    expect(reviewCalls).toBe(2);
    expect(getAllText(tree)).toContain("Thank you for your feedback!");

    // Opening a DIFFERENT interaction int-rating-2 cleanly resets comment & stars
    tree = renderComponent(JobCompletionConfirmationSheet, {
      ...baseProps,
      interaction: { ...baseProps.interaction, id: "int-rating-2" },
    });
    expect(findAllNodes(tree, (n) => n.type === "TextInput")[0].props.value).toBe("");
  });

  it("ServiceCompletionConfirmationSheet preserves user input on parent rerender & network error and resets on new interaction", async () => {
    let failReview = true;
    const onSubmitReview = vi.fn(async () => {
      if (failReview) throw new Error("Server error");
    });

    const props = {
      visible: true,
      interaction: {
        id: "svc-int-1",
        title: "AC Repair",
        otherName: "Anil",
        status: "COMPLETED",
      },
      isProvider: false,
      onClose: () => {},
      onSubmitReview,
    };

    let tree = renderComponent(ServiceCompletionConfirmationSheet, props);
    const fiveStar = findAllNodes(tree, (n) => String(n.props?.accessibilityLabel || "").includes("5"))[0];
    fiveStar.props.onPress();
    tree = renderComponent(ServiceCompletionConfirmationSheet, props);
    const commentBox = findAllNodes(tree, (n) => n.type === "TextInput")[0];
    commentBox.props.onChangeText("Cool airflow restored");

    // Parent rerender with new interaction reference & inline onClose -> input preserved!
    tree = renderComponent(ServiceCompletionConfirmationSheet, {
      ...props,
      interaction: { ...props.interaction, otherName: "Anil Kumar" },
      onClose: () => {},
    });
    expect(findAllNodes(tree, (n) => n.type === "TextInput")[0].props.value).toBe("Cool airflow restored");

    // Network failure preserves input & lets user retry
    const submitBtn = findAllNodes(tree, (n) => n.props?.onPress && getAllText(n).includes("Submit"))[0];
    await submitBtn.props.onPress();
    tree = renderComponent(ServiceCompletionConfirmationSheet, props);
    expect(findAllNodes(tree, (n) => n.type === "TextInput")[0].props.value).toBe("Cool airflow restored");

    // Opening different service interaction resets cleanly
    tree = renderComponent(ServiceCompletionConfirmationSheet, {
      ...props,
      interaction: { ...props.interaction, id: "svc-int-2" },
    });
    expect(findAllNodes(tree, (n) => n.type === "TextInput")[0].props.value).toBe("");
  });

  it("ServiceListingDetail blocks late responses after Back/modal-close/logout, produces 0 unwanted alerts/redirects, and allows a second legitimate booking", async () => {
    const onClose = vi.fn();
    let deferredRequest: { resolve: () => void } | null = null;
    vi.mocked(serviceApi.request).mockImplementation(
      () =>
        new Promise((resolve) => {
          deferredRequest = { resolve: () => resolve({ id: "req-1" } as any) };
        }),
    );

    const props = {
      service: { id: "svc-1", title: "Plumbing", available: true, provider: { id: "prov-1" } } as any,
      isClientView: true,
      onClose,
    };

    // 1. Open Booking modal and start delayed API request, then close via Back BEFORE response resolves
    let tree = renderComponent(ServiceListingDetail, props);
    findByLabel(tree, "Book Service").props.onPress();
    tree = renderComponent(ServiceListingDetail, props);

    const confirmBtn = findAllNodes(tree, (n) => n.props?.onPress && getAllText(n) === "Confirm")[0];
    const inFlightBooking = confirmBtn.props.onPress();

    // User closes detail / switches account (logout) while API request is in-flight!
    findByLabel(tree, "Back").props.onPress();
    hookState.authState = { session: null, user: null };
    tree = renderComponent(ServiceListingDetail, props);

    // Delayed API response finally resolves!
    deferredRequest!.resolve();
    await inFlightBooking;
    vi.advanceTimersByTime(3000);

    // Expected: ZERO alerts, ZERO navigation pushes/replaces, ZERO cache invalidations after logout, ZERO timers left!
    expect(hookState.alertCalls).toHaveLength(0);
    expect(hookState.routerCalls).toHaveLength(0);
    expect(invalidateServiceQueries).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);

    // 2. Fresh session -> Booking 1 uses manual View Requests -> Back -> Second legitimate booking ALSO works!
    resetHarness();
    vi.mocked(serviceApi.request).mockResolvedValue({ id: "req-2" } as any);
    tree = renderComponent(ServiceListingDetail, props);
    findByLabel(tree, "Book Service").props.onPress();
    tree = renderComponent(ServiceListingDetail, props);
    const confirmBtn2 = findAllNodes(tree, (n) => n.props?.onPress && getAllText(n) === "Confirm")[0];
    await confirmBtn2.props.onPress();
    tree = renderComponent(ServiceListingDetail, props);

    // User taps View Requests manually before 1200ms -> 1 navigation, timer cleared!
    const viewReqsBtn = findAllNodes(tree, (n) => n.props?.onPress && getAllText(n).includes("View Requests"))[0];
    viewReqsBtn.props.onPress();
    vi.advanceTimersByTime(2000);
    expect(hookState.routerCalls).toHaveLength(1);
    expect(hookState.routerCalls[0]).toEqual({ method: "replace", arg: "/service-requests" });

    // Second legitimate booking on a second service opens and navigates cleanly!
    const props2 = { ...props, service: { id: "svc-2", title: "Electrical", available: true, provider: { id: "prov-2" } } as any };
    tree = renderComponent(ServiceListingDetail, props2);
    findByLabel(tree, "Book Service").props.onPress();
    tree = renderComponent(ServiceListingDetail, props2);
    const confirmBtn3 = findAllNodes(tree, (n) => n.props?.onPress && getAllText(n) === "Confirm")[0];
    await confirmBtn3.props.onPress();
    vi.advanceTimersByTime(1300);
    expect(hookState.routerCalls).toHaveLength(2);
    expect(vi.getTimerCount()).toBe(0);
  });
});
