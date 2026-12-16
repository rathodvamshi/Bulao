import React, { useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  SUBCATEGORY_BY_ID,
  getLocalizedText,
  type SupportedLanguage,
  type TimeSlot,
} from "@bulao/domain";
import { usePostJobStrings } from "../../../i18n";
import { AnimatedPressable, triggerSmoothLayoutTransition } from "../components/AnimatedPressable";
import { SmoothAccordion, SmoothChevron } from "../components/SmoothAccordion";
import { StickyFooter } from "../components/StickyFooter";
import { useJobDraftStore } from "../store/useJobDraftStore";
import { POST_JOB_COLORS, POST_JOB_LAYOUT, POST_JOB_SHADOWS } from "../tokens";
import { usePostJobResponsive } from "../responsive";

type Props = {
  onBack: () => void;
  onNext: () => void;
  onJumpToStage?: (stage: 5 | 6) => void;
};

type DemoReq = "none" | "required" | "optional";
type OpenSection = "fee" | "duration" | "schedule" | "location" | null;

type Stage7Copy = {
  stepLabel: string;
  heading: string;
  noDemoTitle: string;
  noDemoSub: string;
  reqDemoTitle: string;
  reqDemoSub: string;
  optDemoTitle: string;
  optDemoSub: string;
  conflictMsg: string;
  switchRequiredBtn: string;
  editScheduleBtn: string;
  editBudgetBtn: string;
  feeTitle: string;
  freeDemo: string;
  paidDemo: string;
  discussFee: string;
  feePlaceholder: string;
  durationTitle: string;
  flexible: string;
  otherDuration: string;
  customMinPlaceholder: string;
  scheduleTitle: string;
  asap: string;
  chooseDate: string;
  arrangeTutor: string;
  tomorrow: string;
  in3Days: string;
  nextWeek: string;
  datePastErr: string;
  timePrefLabel: string;
  locationTitle: string;
  sameAsJob: string;
  onlineDemo: string;
  atHome: string;
  atTutor: string;
  diffDemos: string;
  diffDemosSub: string;
  tutorPrefix: string;
  done: string;
};

const COPY: Record<SupportedLanguage, Stage7Copy> = {
  en: {
    stepLabel: "STEP 7 OF 8",
    heading: "Do you need a demo class?",
    noDemoTitle: "No demo",
    noDemoSub: "Hire without a trial class",
    reqDemoTitle: "Yes, required",
    reqDemoSub: "Trial class before hiring",
    optDemoTitle: "Optional",
    optDemoSub: "Arrange a demo if needed",
    conflictMsg: "Your earlier schedule or budget depends on a demo.",
    switchRequiredBtn: "Require demo",
    editScheduleBtn: "Edit schedule",
    editBudgetBtn: "Edit budget",
    feeTitle: "Demo fee",
    freeDemo: "Free demo",
    paidDemo: "Paid demo",
    discussFee: "Discuss",
    feePlaceholder: "Demo fee (e.g. 300)",
    durationTitle: "Demo duration",
    flexible: "Flexible",
    otherDuration: "Custom",
    customMinPlaceholder: "Minutes (15–180)",
    scheduleTitle: "Demo date & time",
    asap: "As soon as possible",
    chooseDate: "Choose date",
    arrangeTutor: "Arrange with tutor",
    tomorrow: "Tomorrow",
    in3Days: "In 3 days",
    nextWeek: "Next week",
    datePastErr: "Please choose today or a future date.",
    timePrefLabel: "Preferred time",
    locationTitle: "Demo location",
    sameAsJob: "Same as regular tuition",
    onlineDemo: "Online demo",
    atHome: "At my home",
    atTutor: "At tutor's place",
    diffDemos: "Different tutor demos",
    diffDemosSub: "Set individual demo preferences",
    tutorPrefix: "Tutor",
    done: "Done",
  },
  te: {
    stepLabel: "దశ 7 / 8",
    heading: "డెమో క్లాస్ కావాలా?",
    noDemoTitle: "డెమో అవసరం లేదు",
    noDemoSub: "నేరుగా ట్యూటర్‌ను నియమించుకోండి",
    reqDemoTitle: "అవును, కావాలి",
    reqDemoSub: "నియామకానికి ముందు ట్రయల్ క్లాస్",
    optDemoTitle: "అవసరమైతే",
    optDemoSub: "అవసరమైతే డెమో ఏర్పాటు చేస్తాం",
    conflictMsg: "మీ మునుపటి షెడ్యూల్ లేదా బడ్జెట్ డెమోపై ఆధారపడి ఉంది.",
    switchRequiredBtn: "డెమో అవసరం ఎంచుకోండి",
    editScheduleBtn: "షెడ్యూల్ మార్చండి",
    editBudgetBtn: "బడ్జెట్ మార్చండి",
    feeTitle: "డెమో ఫీజు",
    freeDemo: "ఉచిత డెమో",
    paidDemo: "చెల్లింపు డెమో",
    discussFee: "చర్చించండి",
    feePlaceholder: "డెమో ఫీజు (ఉదా. 300)",
    durationTitle: "డెమో సమయం",
    flexible: "ఫ్లెక్సిబుల్",
    otherDuration: "ఇతర",
    customMinPlaceholder: "నిమిషాలు (15–180)",
    scheduleTitle: "డెమో తేదీ & సమయం",
    asap: "వీలైనంత త్వరగా",
    chooseDate: "తేదీ ఎంచుకోండి",
    arrangeTutor: "ట్యూటర్‌తో నిర్ణయించండి",
    tomorrow: "రేపు",
    in3Days: "3 రోజుల్లో",
    nextWeek: "వచ్చే వారం",
    datePastErr: "భవిష్యత్తు తేదీని ఎంచుకోండి.",
    timePrefLabel: "సమయ ప్రాధాన్యత",
    locationTitle: "డెమో ప్రదేశం",
    sameAsJob: "రెగ్యులర్ ట్యూషన్ లాగే",
    onlineDemo: "ఆన్‌లైన్ డెమో",
    atHome: "మా ఇంటి వద్ద",
    atTutor: "ట్యూటర్ దగ్గర",
    diffDemos: "వేరు వేరు ట్యూటర్ డెమోలు",
    diffDemosSub: "ప్రతి ట్యూటర్‌కు వేరు డెమో",
    tutorPrefix: "ట్యూటర్",
    done: "పూర్తయింది",
  },
  hi: {
    stepLabel: "चरण 7 / 8",
    heading: "डेमो क्लास चाहिए?",
    noDemoTitle: "डेमो नहीं चाहिए",
    noDemoSub: "बिना ट्रायल क्लास के हायर करें",
    reqDemoTitle: "हाँ, चाहिए",
    reqDemoSub: "हायर करने से पहले ट्रायल क्लास",
    optDemoTitle: "जरूरत पड़ने पर",
    optDemoSub: "जरूरत हो तो डेमो लें",
    conflictMsg: "आपका पिछला शेड्यूल या बजट डेमो पर निर्भर है।",
    switchRequiredBtn: "डेमो ज़रूरी चुनें",
    editScheduleBtn: "शेड्यूल बदलें",
    editBudgetBtn: "बजट बदलें",
    feeTitle: "डेमो शुल्क",
    freeDemo: "मुफ्त डेमो",
    paidDemo: "पेड डेमो",
    discussFee: "बातचीत से",
    feePlaceholder: "डेमो शुल्क (जैसे 300)",
    durationTitle: "डेमो की अवधि",
    flexible: "लचीली",
    otherDuration: "अन्य",
    customMinPlaceholder: "मिनट (15–180)",
    scheduleTitle: "डेमो तारीख और समय",
    asap: "जल्द से जल्द",
    chooseDate: "तारीख चुनें",
    arrangeTutor: "ट्यूटर से बात करके तय करें",
    tomorrow: "कल",
    in3Days: "3 दिन में",
    nextWeek: "अगले हफ्ते",
    datePastErr: "कृपया आज या आगे की तारीख चुनें।",
    timePrefLabel: "पसंदीदा समय",
    locationTitle: "डेमो स्थान",
    sameAsJob: "नियमित ट्यूशन जैसा",
    onlineDemo: "ऑनलाइन डेमो",
    atHome: "मेरे घर पर",
    atTutor: "ट्यूटर के यहाँ",
    diffDemos: "अलग-अलग ट्यूटर डेमो",
    diffDemosSub: "हर ट्यूटर के लिए अलग डेमो",
    tutorPrefix: "ट्यूटर",
    done: "हो गया",
  },
};

const DURATION_PRESETS = [
  { mins: 15, label: { en: "15 min", te: "15 ని", hi: "15 मि" } },
  { mins: 30, label: { en: "30 min", te: "30 ని", hi: "30 मि" } },
  { mins: 45, label: { en: "45 min", te: "45 ని", hi: "45 मि" } },
  { mins: 60, label: { en: "1 hour", te: "1 గంట", hi: "1 घंटा" } },
];

const DEMO_SLOTS: ReadonlyArray<{ id: TimeSlot; label: Record<SupportedLanguage, string> }> = [
  { id: "morning", label: { en: "Morning", te: "ఉదయం", hi: "सुबह" } },
  { id: "afternoon", label: { en: "Afternoon", te: "మధ్యాహ్నం", hi: "दोपहर" } },
  { id: "evening", label: { en: "Evening", te: "సాయంత్రం", hi: "शाम" } },
  { id: "flexible", label: { en: "Flexible", te: "ఫ్లెక్సిబుల్", hi: "लचीला" } },
];

function offsetIsoDate(daysAhead: number): string {
  const d = new Date(Date.now() + daysAhead * 86400_000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function SchoolDemoScreen({ onBack, onNext, onJumpToStage }: Props) {
  const { language, strings } = usePostJobStrings();
  const responsive = usePostJobResponsive();
  const copy = COPY[language] ?? COPY.en;

  const draft = useJobDraftStore((s) => s.draft);
  const mode = useJobDraftStore((s) => s.mode);
  const setDemo = useJobDraftStore((s) => s.setDemo);
  const setTeachingDetails = useJobDraftStore((s) => s.setTeachingDetails);

  const [openSection, setOpenSection] = useState<OpenSection>("fee");
  const [customDurMode, setCustomDurMode] = useState(false);
  const [overrideModalOpen, setOverrideModalOpen] = useState(false);

  const demo = draft.demo;
  const isSelected = draft.demoSelected === true || mode !== "create";
  const currentReq: DemoReq = demo.requirement ?? (demo.offered ? "required" : "none");

  const [feeText, setFeeText] = useState(
    demo.feeMode === "paid" && demo.feePaise > 0 ? String(Math.round(demo.feePaise / 100)) : "",
  );

  const subcategoryLabel = useMemo(() => {
    const sub = SUBCATEGORY_BY_ID.get(draft.subcategoryId);
    return sub ? getLocalizedText(sub.name, language) : "School tuition";
  }, [draft.subcategoryId, language]);

  const scheduleNeedsDemo = draft.schedule.startPolicy === "after_demo";
  const budgetNeedsDemo = draft.compensation.type === "after_demo";
  const hasDemoDependency = scheduleNeedsDemo || budgetNeedsDemo;
  const hasConflict = isSelected && currentReq === "none" && hasDemoDependency;

  const todayIso = useMemo(() => offsetIsoDate(0), []);
  const datePolicy = demo.datePolicy ?? "asap";
  const isDateInvalid =
    currentReq !== "none" &&
    datePolicy === "specific_date" &&
    (!demo.preferredDateIso ||
      !/^\d{4}-\d{2}-\d{2}$/.test(demo.preferredDateIso) ||
      (mode === "create" && demo.preferredDateIso < todayIso));

  const feeNum = Number(feeText);
  const isPaidFeeInvalid =
    currentReq !== "none" &&
    demo.feeMode === "paid" &&
    (!Number.isFinite(feeNum) || feeNum < 10);

  const isStage7Valid =
    isSelected && !hasConflict && !isDateInvalid && !isPaidFeeInvalid;

  const handleSelectReq = (req: DemoReq) => {
    triggerSmoothLayoutTransition();
    setDemo({
      requirement: req,
      offered: req !== "none",
    });
    if (req !== "none" && !openSection) {
      setOpenSection("fee");
    }
  };

  const toggleSection = (sec: Exclude<OpenSection, null>) => {
    triggerSmoothLayoutTransition();
    setOpenSection((prev) => (prev === sec ? null : sec));
  };

  const feeSummary = useMemo(() => {
    if (demo.feeMode === "free") return `${copy.freeDemo} (₹0)`;
    if (demo.feeMode === "discuss") return copy.discussFee;
    return `₹${Math.round((demo.feePaise || 0) / 100)} · ${copy.paidDemo}`;
  }, [demo.feeMode, demo.feePaise, copy]);

  const durationSummary = useMemo(() => {
    if (demo.durationFlexible) return copy.flexible;
    const p = DURATION_PRESETS.find((x) => x.mins === demo.durationMinutes);
    return p ? p.label[language] : `${demo.durationMinutes} min`;
  }, [demo.durationFlexible, demo.durationMinutes, copy.flexible, language]);

  const scheduleSummary = useMemo(() => {
    const base =
      datePolicy === "specific_date"
        ? demo.preferredDateIso || copy.chooseDate
        : datePolicy === "discuss"
          ? copy.arrangeTutor
          : copy.asap;
    const slot = DEMO_SLOTS.find((s) => s.id === demo.preferredTimeSlot);
    return slot && datePolicy !== "discuss" ? `${base} · ${slot.label[language]}` : base;
  }, [datePolicy, demo.preferredDateIso, demo.preferredTimeSlot, copy, language]);

  const locationSummary = useMemo(() => {
    if (demo.mode === "online") return copy.onlineDemo;
    if (demo.mode === "home_visit") return copy.atHome;
    if (demo.mode === "tutor_location") return copy.atTutor;
    return copy.sameAsJob;
  }, [demo.mode, copy]);

  const hasMultipleTutors = draft.tutorArrangement.assignments.length > 1;
  const demoOverrides = draft.assignmentDemoOverrides ?? {};

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[styles.scrollContent, responsive.contentContainerStyle]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.metaRow}>
          <Text style={styles.stepLabel}>{copy.stepLabel}</Text>
          <Text style={styles.categoryPillText}>{subcategoryLabel}</Text>
        </View>

        <Text style={styles.heading}>{copy.heading}</Text>

        {/* Three Primary Demo Requirement Cards */}
        <View style={styles.reqList}>
          {(
            [
              {
                id: "none",
                title: copy.noDemoTitle,
                sub: copy.noDemoSub,
                icon: "flash-outline",
              },
              {
                id: "required",
                title: copy.reqDemoTitle,
                sub: copy.reqDemoSub,
                icon: "play-circle-outline",
              },
              {
                id: "optional",
                title: copy.optDemoTitle,
                sub: copy.optDemoSub,
                icon: "help-circle-outline",
              },
            ] as const
          ).map((opt) => {
            const selected = isSelected && currentReq === opt.id;
            return (
              <AnimatedPressable
                key={opt.id}
                onPress={() => handleSelectReq(opt.id)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                scaleTo={0.98}
                style={[styles.reqCard, selected && styles.reqCardSelected]}
              >
                <View style={[styles.iconWrap, selected && styles.iconWrapSelected]}>
                  <Ionicons
                    name={opt.icon}
                    size={21}
                    color={selected ? POST_JOB_COLORS.primary : POST_JOB_COLORS.textSecondary}
                  />
                </View>
                <View style={styles.flex1}>
                  <Text style={[styles.reqTitle, selected && styles.reqTitleSelected]}>
                    {opt.title}
                  </Text>
                  <Text style={styles.reqSub}>{opt.sub}</Text>
                </View>
                <View style={[styles.checkCircle, selected && styles.checkCircleSelected]}>
                  {selected ? <Ionicons name="checkmark" size={14} color="#FFFFFF" /> : null}
                </View>
              </AnimatedPressable>
            );
          })}
        </View>

        {/* Cross-stage Dependency Conflict Banner */}
        {hasConflict ? (
          <View style={styles.conflictBox}>
            <Text style={styles.conflictText}>{copy.conflictMsg}</Text>
            <View style={styles.conflictActions}>
              <Pressable
                onPress={() => handleSelectReq("required")}
                style={styles.conflictPrimaryBtn}
              >
                <Text style={styles.conflictPrimaryText}>{copy.switchRequiredBtn}</Text>
              </Pressable>
              {scheduleNeedsDemo && onJumpToStage ? (
                <Pressable
                  onPress={() => onJumpToStage(5)}
                  style={styles.conflictSecondaryBtn}
                >
                  <Text style={styles.conflictSecondaryText}>{copy.editScheduleBtn}</Text>
                </Pressable>
              ) : null}
              {budgetNeedsDemo && onJumpToStage ? (
                <Pressable
                  onPress={() => onJumpToStage(6)}
                  style={styles.conflictSecondaryBtn}
                >
                  <Text style={styles.conflictSecondaryText}>{copy.editBudgetBtn}</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        ) : null}

        {/* Conditional Demo Details */}
        {isSelected && currentReq !== "none" ? (
          <>
            {/* 1. Demo Fee */}
            <View style={[styles.card, openSection === "fee" && styles.cardActive]}>
              <Pressable
                onPress={() => toggleSection("fee")}
                style={styles.accordionHeader}
              >
                <View style={styles.iconBadge}>
                  <Ionicons name="cash-outline" size={18} color={POST_JOB_COLORS.primary} />
                </View>
                <View style={styles.flex1}>
                  <Text style={styles.cardTitle}>{copy.feeTitle}</Text>
                  <Text style={styles.cardSub}>{feeSummary}</Text>
                </View>
                <SmoothChevron expanded={openSection === "fee"} />
              </Pressable>

              <SmoothAccordion expanded={openSection === "fee"}>
                <View style={styles.sectionBody}>
                  <View style={styles.modeRow}>
                    {(
                      [
                        { id: "free", label: copy.freeDemo },
                        { id: "paid", label: copy.paidDemo },
                        { id: "discuss", label: copy.discussFee },
                      ] as const
                    ).map((f) => {
                      const selected = demo.feeMode === f.id;
                      return (
                        <Pressable
                          key={f.id}
                          onPress={() => {
                            const nextPaise =
                              f.id === "paid" ? Math.max(1000, demo.feePaise || 30000) : 0;
                            if (f.id === "paid" && !feeText.trim()) {
                              setFeeText(String(Math.round(nextPaise / 100)));
                            }
                            setDemo({
                              feeMode: f.id,
                              feePaise: nextPaise,
                            });
                          }}
                          style={[styles.modePill, selected && styles.chipSelected]}
                        >
                          <Text style={[styles.miniChipText, selected && styles.chipTextSelected]}>
                            {f.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  {demo.feeMode === "paid" ? (
                    <View style={styles.rupeeBox}>
                      <Text style={styles.rupeeSymbol}>₹</Text>
                      <TextInput
                        value={feeText}
                        onChangeText={(txt) => {
                          const clean = txt.replace(/[^0-9]/g, "");
                          setFeeText(clean);
                          const num = Number(clean);
                          if (Number.isFinite(num) && num >= 10) {
                            setDemo({ feeMode: "paid", feePaise: Math.min(500000, num * 100) });
                          }
                        }}
                        placeholder={copy.feePlaceholder}
                        placeholderTextColor={POST_JOB_COLORS.textMuted}
                        keyboardType="number-pad"
                        maxLength={5}
                        style={styles.amountInput}
                      />
                    </View>
                  ) : null}
                </View>
              </SmoothAccordion>
            </View>

            {/* 2. Demo Duration */}
            <View style={[styles.card, openSection === "duration" && styles.cardActive]}>
              <Pressable
                onPress={() => toggleSection("duration")}
                style={styles.accordionHeader}
              >
                <View style={styles.iconBadge}>
                  <Ionicons name="hourglass-outline" size={18} color={POST_JOB_COLORS.primary} />
                </View>
                <View style={styles.flex1}>
                  <Text style={styles.cardTitle}>{copy.durationTitle}</Text>
                  <Text style={styles.cardSub}>{durationSummary}</Text>
                </View>
                <SmoothChevron expanded={openSection === "duration"} />
              </Pressable>

              <SmoothAccordion expanded={openSection === "duration"}>
                <View style={styles.sectionBody}>
                  <View style={styles.chipWrap}>
                    {DURATION_PRESETS.map((p) => {
                      const selected =
                        !customDurMode && !demo.durationFlexible && demo.durationMinutes === p.mins;
                      return (
                        <Pressable
                          key={p.mins}
                          onPress={() => {
                            setCustomDurMode(false);
                            setDemo({ durationMinutes: p.mins, durationFlexible: false });
                          }}
                          style={[styles.chip, selected && styles.chipSelected]}
                        >
                          <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                            {p.label[language]}
                          </Text>
                        </Pressable>
                      );
                    })}
                    <Pressable
                      onPress={() => {
                        setCustomDurMode(false);
                        setDemo({ durationFlexible: true });
                      }}
                      style={[
                        styles.chip,
                        !customDurMode && demo.durationFlexible && styles.chipSelected,
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          !customDurMode && demo.durationFlexible && styles.chipTextSelected,
                        ]}
                      >
                        {copy.flexible}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setCustomDurMode(true)}
                      style={[styles.chip, customDurMode && styles.chipSelected]}
                    >
                      <Text style={[styles.chipText, customDurMode && styles.chipTextSelected]}>
                        {copy.otherDuration}
                      </Text>
                    </Pressable>
                  </View>

                  {customDurMode ? (
                    <TextInput
                      value={String(demo.durationMinutes)}
                      onChangeText={(txt) => {
                        const num = Number(txt.replace(/[^0-9]/g, ""));
                        if (Number.isFinite(num) && num >= 15) {
                          setDemo({
                            durationMinutes: Math.min(180, num),
                            durationFlexible: false,
                          });
                        }
                      }}
                      placeholder={copy.customMinPlaceholder}
                      placeholderTextColor={POST_JOB_COLORS.textMuted}
                      keyboardType="number-pad"
                      maxLength={3}
                      style={styles.input}
                    />
                  ) : null}
                </View>
              </SmoothAccordion>
            </View>

            {/* 3. Demo Date & Timing */}
            <View style={[styles.card, openSection === "schedule" && styles.cardActive]}>
              <Pressable
                onPress={() => toggleSection("schedule")}
                style={styles.accordionHeader}
              >
                <View style={styles.iconBadge}>
                  <Ionicons name="calendar-outline" size={18} color={POST_JOB_COLORS.primary} />
                </View>
                <View style={styles.flex1}>
                  <Text style={styles.cardTitle}>{copy.scheduleTitle}</Text>
                  <Text style={styles.cardSub}>{scheduleSummary}</Text>
                </View>
                <SmoothChevron expanded={openSection === "schedule"} />
              </Pressable>

              <SmoothAccordion expanded={openSection === "schedule"}>
                <View style={styles.sectionBody}>
                  <View style={styles.chipWrap}>
                    {(
                      [
                        { id: "asap", label: copy.asap },
                        { id: "specific_date", label: copy.chooseDate },
                        { id: "discuss", label: copy.arrangeTutor },
                      ] as const
                    ).map((dp) => {
                      const selected = datePolicy === dp.id;
                      return (
                        <Pressable
                          key={dp.id}
                          onPress={() =>
                            setDemo({
                              datePolicy: dp.id,
                              preferredDateIso:
                                dp.id === "specific_date"
                                  ? demo.preferredDateIso || offsetIsoDate(1)
                                  : undefined,
                            })
                          }
                          style={[styles.chip, selected && styles.chipSelected]}
                        >
                          <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                            {dp.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  {datePolicy === "specific_date" ? (
                    <View style={styles.dateBox}>
                      <View style={styles.chipWrap}>
                        {[
                          { label: copy.tomorrow, iso: offsetIsoDate(1) },
                          { label: copy.in3Days, iso: offsetIsoDate(3) },
                          { label: copy.nextWeek, iso: offsetIsoDate(7) },
                        ].map((d) => {
                          const selected = demo.preferredDateIso === d.iso;
                          return (
                            <Pressable
                              key={d.iso}
                              onPress={() => setDemo({ preferredDateIso: d.iso })}
                              style={[styles.miniChip, selected && styles.chipSelected]}
                            >
                              <Text
                                style={[styles.miniChipText, selected && styles.chipTextSelected]}
                              >
                                {d.label}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                      <TextInput
                        value={demo.preferredDateIso ?? ""}
                        onChangeText={(txt) => setDemo({ preferredDateIso: txt.trim() })}
                        placeholder="YYYY-MM-DD"
                        placeholderTextColor={POST_JOB_COLORS.textMuted}
                        maxLength={10}
                        style={styles.input}
                      />
                      {isDateInvalid ? <Text style={styles.errText}>{copy.datePastErr}</Text> : null}
                    </View>
                  ) : null}

                  {datePolicy !== "discuss" ? (
                    <>
                      <Text style={styles.subLabel}>{copy.timePrefLabel}</Text>
                      <View style={styles.chipWrap}>
                        {DEMO_SLOTS.map((s) => {
                          const selected = demo.preferredTimeSlot === s.id;
                          return (
                            <Pressable
                              key={s.id}
                              onPress={() => setDemo({ preferredTimeSlot: s.id })}
                              style={[styles.miniChip, selected && styles.chipSelected]}
                            >
                              <Text
                                style={[styles.miniChipText, selected && styles.chipTextSelected]}
                              >
                                {s.label[language]}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </>
                  ) : null}
                </View>
              </SmoothAccordion>
            </View>

            {/* 4. Demo Location */}
            <View style={[styles.card, openSection === "location" && styles.cardActive]}>
              <Pressable
                onPress={() => toggleSection("location")}
                style={styles.accordionHeader}
              >
                <View style={styles.iconBadge}>
                  <Ionicons name="location-outline" size={18} color={POST_JOB_COLORS.primary} />
                </View>
                <View style={styles.flex1}>
                  <Text style={styles.cardTitle}>{copy.locationTitle}</Text>
                  <Text style={styles.cardSub}>{locationSummary}</Text>
                </View>
                <SmoothChevron expanded={openSection === "location"} />
              </Pressable>

              <SmoothAccordion expanded={openSection === "location"}>
                <View style={styles.chipWrap}>
                  {(
                    [
                      { id: "same_as_job", label: copy.sameAsJob },
                      { id: "online", label: copy.onlineDemo },
                      { id: "home_visit", label: copy.atHome },
                      { id: "tutor_location", label: copy.atTutor },
                    ] as const
                  ).map((loc) => {
                    const selected = demo.mode === loc.id;
                    return (
                      <Pressable
                        key={loc.id}
                        onPress={() => setDemo({ mode: loc.id })}
                        style={[styles.chip, selected && styles.chipSelected]}
                      >
                        <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                          {loc.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </SmoothAccordion>
            </View>

            {/* Multiple tutor demo overrides */}
            {hasMultipleTutors ? (
              <AnimatedPressable
                onPress={() => setOverrideModalOpen(true)}
                scaleTo={0.98}
                style={styles.overrideBtn}
              >
                <View style={styles.iconBadge}>
                  <Ionicons name="git-branch-outline" size={18} color={POST_JOB_COLORS.primary} />
                </View>
                <View style={styles.flex1}>
                  <Text style={styles.overrideTitle}>{copy.diffDemos}</Text>
                  <Text style={styles.overrideSub} numberOfLines={1}>
                    {copy.diffDemosSub}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={POST_JOB_COLORS.primary} />
              </AnimatedPressable>
            ) : null}
          </>
        ) : null}
      </ScrollView>

      <StickyFooter
        primaryLabel={strings.header.nextLabel}
        onPrimaryPress={onNext}
        secondaryLabel={strings.header.backLabel}
        onSecondaryPress={onBack}
        disabled={!isStage7Valid}
        errorMessage={
          hasConflict
            ? copy.conflictMsg
            : isDateInvalid
              ? copy.datePastErr
              : isPaidFeeInvalid
                ? copy.feePlaceholder
                : null
        }
      />

      {/* Per-tutor demo override Modal */}
      <Modal
        visible={overrideModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setOverrideModalOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.sheetCard}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{copy.diffDemos}</Text>
              <Pressable onPress={() => setOverrideModalOpen(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={POST_JOB_COLORS.textSecondary} />
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: responsive.sheetScrollMaxHeight }} contentContainerStyle={styles.sheetScrollContent}>
              {draft.tutorArrangement.assignments.map((assign, idx) => {
                const ovReq = demoOverrides[assign.id]?.requirement ?? currentReq;
                return (
                  <View key={assign.id} style={styles.assignBox}>
                    <Text style={styles.assignTitle}>
                      {copy.tutorPrefix} {idx + 1}
                    </Text>
                    <View style={styles.chipWrap}>
                      {(
                        [
                          { id: "none", label: copy.noDemoTitle },
                          { id: "required", label: copy.reqDemoTitle },
                          { id: "optional", label: copy.optDemoTitle },
                        ] as const
                      ).map((r) => {
                        const selected = ovReq === r.id;
                        return (
                          <Pressable
                            key={r.id}
                            onPress={() =>
                              setTeachingDetails({
                                assignmentDemoOverrides: {
                                  ...demoOverrides,
                                  [assign.id]: {
                                    ...demoOverrides[assign.id],
                                    requirement: r.id,
                                  },
                                },
                              })
                            }
                            style={[styles.miniChip, selected && styles.chipSelected]}
                          >
                            <Text style={[styles.miniChipText, selected && styles.chipTextSelected]}>
                              {r.label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                );
              })}
            </ScrollView>

            <AnimatedPressable
              onPress={() => setOverrideModalOpen(false)}
              scaleTo={0.98}
              style={styles.sheetDoneBtn}
            >
              <Text style={styles.sheetDoneText}>{copy.done}</Text>
            </AnimatedPressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    width: "100%",
    backgroundColor: POST_JOB_COLORS.background,
  },
  scrollContent: {
    width: "100%",
    paddingHorizontal: POST_JOB_LAYOUT.screenPadding,
    paddingTop: 8,
    paddingBottom: 24,
    gap: 10,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  stepLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: POST_JOB_COLORS.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.7,
  },
  categoryPillText: {
    fontSize: 13,
    fontWeight: "600",
    color: POST_JOB_COLORS.primary,
  },
  heading: {
    fontSize: 23,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
    letterSpacing: -0.3,
    marginBottom: 2,
  },
  reqList: {
    gap: 10,
  },
  reqCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: POST_JOB_COLORS.surface,
    borderRadius: POST_JOB_LAYOUT.cardRadius,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    paddingHorizontal: 14,
    paddingVertical: 13,
    minHeight: 64,
    ...POST_JOB_SHADOWS.card,
  },
  reqCardSelected: {
    borderColor: POST_JOB_COLORS.primary,
    backgroundColor: POST_JOB_COLORS.primaryLight,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 11,
    backgroundColor: POST_JOB_COLORS.background,
    alignItems: "center",
    justifyContent: "center",
  },
  iconWrapSelected: {
    backgroundColor: "#DCFCE7",
  },
  flex1: {
    flex: 1,
    minWidth: 0,
  },
  reqTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: POST_JOB_COLORS.textPrimary,
  },
  reqTitleSelected: {
    color: POST_JOB_COLORS.primaryDark,
    fontWeight: "700",
  },
  reqSub: {
    fontSize: 13,
    color: POST_JOB_COLORS.textSecondary,
    marginTop: 1,
  },
  checkCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: POST_JOB_COLORS.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  checkCircleSelected: {
    borderColor: POST_JOB_COLORS.primary,
    backgroundColor: POST_JOB_COLORS.primary,
  },
  conflictBox: {
    backgroundColor: "#FEF2F2",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#FECACA",
    padding: 13,
    gap: 10,
  },
  conflictText: {
    fontSize: 13.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.error,
  },
  conflictActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  conflictPrimaryBtn: {
    minHeight: 38,
    paddingHorizontal: 12,
    borderRadius: 9,
    backgroundColor: POST_JOB_COLORS.error,
    alignItems: "center",
    justifyContent: "center",
  },
  conflictPrimaryText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  conflictSecondaryBtn: {
    minHeight: 38,
    paddingHorizontal: 12,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: "#FCA5A5",
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  conflictSecondaryText: {
    fontSize: 13,
    fontWeight: "600",
    color: POST_JOB_COLORS.error,
  },
  card: {
    backgroundColor: POST_JOB_COLORS.surface,
    borderRadius: POST_JOB_LAYOUT.cardRadius,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    padding: 14,
    gap: 10,
    ...POST_JOB_SHADOWS.card,
  },
  cardActive: {
    borderColor: POST_JOB_COLORS.primaryBorder,
  },
  accordionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 40,
  },
  iconBadge: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: POST_JOB_COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  cardTitle: {
    fontSize: 15.5,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
  },
  cardSub: {
    fontSize: 13,
    color: POST_JOB_COLORS.textSecondary,
    marginTop: 1,
  },
  sectionBody: {
    paddingTop: 4,
    gap: 10,
  },
  modeRow: {
    flexDirection: "row",
    gap: 8,
  },
  modePill: {
    flex: 1,
    minHeight: 42,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.borderStrong,
    backgroundColor: POST_JOB_COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
  },
  rupeeBox: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 48,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.borderStrong,
    backgroundColor: POST_JOB_COLORS.background,
    paddingHorizontal: 12,
    gap: 6,
  },
  rupeeSymbol: {
    fontSize: 18,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
  },
  amountInput: {
    flex: 1,
    fontSize: 18,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
    paddingVertical: 6,
  },
  chipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.borderStrong,
    backgroundColor: POST_JOB_COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  miniChip: {
    minHeight: 38,
    paddingHorizontal: 11,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.borderStrong,
    backgroundColor: POST_JOB_COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  chipSelected: {
    borderColor: POST_JOB_COLORS.primaryDeep,
    backgroundColor: POST_JOB_COLORS.primaryDark,
  },
  chipText: {
    fontSize: 13.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.textPrimary,
  },
  miniChipText: {
    fontSize: 13,
    fontWeight: "600",
    color: POST_JOB_COLORS.textPrimary,
  },
  chipTextSelected: {
    color: POST_JOB_COLORS.white,
    fontWeight: "700",
  },
  input: {
    minHeight: 46,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.borderStrong,
    backgroundColor: POST_JOB_COLORS.background,
    paddingHorizontal: 12,
    fontSize: 14,
    color: POST_JOB_COLORS.textPrimary,
  },
  dateBox: {
    gap: 8,
  },
  errText: {
    fontSize: 12.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.error,
  },
  subLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: POST_JOB_COLORS.textSecondary,
  },
  overrideBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: POST_JOB_COLORS.surface,
    borderRadius: POST_JOB_LAYOUT.cardRadius,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.primaryBorder,
    padding: 12,
    minHeight: 58,
  },
  overrideTitle: {
    fontSize: 14.5,
    fontWeight: "700",
    color: POST_JOB_COLORS.primaryDark,
  },
  overrideSub: {
    fontSize: 12.5,
    color: POST_JOB_COLORS.textSecondary,
    marginTop: 1,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "flex-end",
  },
  sheetCard: {
    backgroundColor: POST_JOB_COLORS.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 16,
    maxHeight: "80%",
    gap: 12,
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
  },
  sheetScroll: {
    maxHeight: 340,
  },
  sheetScrollContent: {
    gap: 10,
    paddingBottom: 6,
  },
  assignBox: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    padding: 12,
    gap: 8,
  },
  assignTitle: {
    fontSize: 14.5,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
  },
  sheetDoneBtn: {
    minHeight: 50,
    borderRadius: 12,
    backgroundColor: POST_JOB_COLORS.primaryDeep,
    alignItems: "center",
    justifyContent: "center",
  },
  sheetDoneText: {
    fontSize: 15,
    fontWeight: "700",
    color: "#FFFFFF",
  },
});
