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
  type DayOfWeek,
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
};

type OpenSection = "start" | "days" | "duration" | "time" | "period" | null;

type Stage5Copy = {
  stepLabel: string;
  heading: string;
  startTitle: string;
  startImmediately: string;
  startDate: string;
  startAfterDemo: string;
  startFlexible: string;
  datePlaceholder: string;
  dateTomorrow: string;
  dateIn3Days: string;
  dateNextWeek: string;
  datePastErr: string;
  daysTitle: string;
  weekdays: string;
  weekends: string;
  everyday: string;
  flexible: string;
  classesPerWeek: string;
  daysPerWeekSuffix: string;
  durationTitle: string;
  otherDuration: string;
  customMinPlaceholder: string;
  timeTitle: string;
  exactTime: string;
  timeSlot: string;
  pickTimeBtn: string;
  timeModalTitle: string;
  hourLabel: string;
  minLabel: string;
  startsAt: string;
  endsAt: string;
  nextDay: string;
  done: string;
  periodTitle: string;
  periodRegular: string;
  periodFixed: string;
  periodOneTime: string;
  monthsSuffix: string;
  diffSchedules: string;
  diffSchedulesSub: string;
  tutorPrefix: string;
  hrsPerWeek: string;
  classesWord: string;
};

const COPY: Record<SupportedLanguage, Stage5Copy> = {
  en: {
    stepLabel: "STEP 5 OF 8",
    heading: "When should classes happen?",
    startTitle: "Start tuition",
    startImmediately: "Immediately",
    startDate: "Choose date",
    startAfterDemo: "After demo",
    startFlexible: "Flexible",
    datePlaceholder: "YYYY-MM-DD",
    dateTomorrow: "Tomorrow",
    dateIn3Days: "In 3 days",
    dateNextWeek: "Next week",
    datePastErr: "Please choose today or a future date.",
    daysTitle: "Class days",
    weekdays: "Weekdays",
    weekends: "Weekends",
    everyday: "Every day",
    flexible: "Flexible",
    classesPerWeek: "Classes per week",
    daysPerWeekSuffix: "days/week",
    durationTitle: "Class duration",
    otherDuration: "Other",
    customMinPlaceholder: "Minutes (e.g. 75)",
    timeTitle: "Class time",
    exactTime: "Exact time",
    timeSlot: "Time slot",
    pickTimeBtn: "Choose exact time",
    timeModalTitle: "Choose class time",
    hourLabel: "Hour",
    minLabel: "Min",
    startsAt: "Starts at",
    endsAt: "Ends at",
    nextDay: "(next day)",
    done: "Done",
    periodTitle: "Tuition period",
    periodRegular: "Regular tuition",
    periodFixed: "Fixed period",
    periodOneTime: "One-time class",
    monthsSuffix: "mo",
    diffSchedules: "Different timings",
    diffSchedulesSub: "Set separate schedules per tutor",
    tutorPrefix: "Tutor",
    hrsPerWeek: "hrs/week",
    classesWord: "classes",
  },
  te: {
    stepLabel: "దశ 5 / 8",
    heading: "క్లాసులు ఎప్పుడు జరగాలి?",
    startTitle: "ఎప్పుడు ప్రారంభించాలి?",
    startImmediately: "వెంటనే",
    startDate: "తేదీ ఎంచుకోండి",
    startAfterDemo: "డెమో తర్వాత",
    startFlexible: "ఫ్లెక్సిబుల్",
    datePlaceholder: "YYYY-MM-DD",
    dateTomorrow: "రేపు",
    dateIn3Days: "3 రోజుల్లో",
    dateNextWeek: "వచ్చే వారం",
    datePastErr: "భవిష్యత్తు తేదీని ఎంచుకోండి.",
    daysTitle: "క్లాసులు జరిగే రోజులు",
    weekdays: "వారపు రోజులు",
    weekends: "వారాంతం",
    everyday: "ప్రతి రోజు",
    flexible: "ఫ్లెక్సిబుల్",
    classesPerWeek: "వారానికి క్లాసులు",
    daysPerWeekSuffix: "రోజులు/వారం",
    durationTitle: "క్లాస్ సమయం",
    otherDuration: "ఇతర",
    customMinPlaceholder: "నిమిషాలు (ఉదా. 75)",
    timeTitle: "క్లాస్ వేళ",
    exactTime: "ఖచ్చితమైన సమయం",
    timeSlot: "సమయ స్లాట్",
    pickTimeBtn: "సమయాన్ని ఎంచుకోండి",
    timeModalTitle: "క్లాస్ సమయం ఎంచుకోండి",
    hourLabel: "గంట",
    minLabel: "నిమిషం",
    startsAt: "ప్రారంభం",
    endsAt: "ముగింపు",
    nextDay: "(తర్వాతి రోజు)",
    done: "పూర్తయింది",
    periodTitle: "ట్యూషన్ కాలం",
    periodRegular: "రెగ్యులర్ ట్యూషన్",
    periodFixed: "నిర్దిష్ట కాలం",
    periodOneTime: "ఒకే ఒక క్లాస్",
    monthsSuffix: "నెలలు",
    diffSchedules: "వేరు వేరు సమయాలు",
    diffSchedulesSub: "ప్రతి ట్యూటర్‌కు వేరు షెడ్యూల్",
    tutorPrefix: "ట్యూటర్",
    hrsPerWeek: "గం/వారం",
    classesWord: "క్లాసులు",
  },
  hi: {
    stepLabel: "चरण 5 / 8",
    heading: "क्लास कब होनी चाहिए?",
    startTitle: "ट्यूशन कब शुरू करें?",
    startImmediately: "तुरंत",
    startDate: "तारीख चुनें",
    startAfterDemo: "डेमो के बाद",
    startFlexible: "लचीला",
    datePlaceholder: "YYYY-MM-DD",
    dateTomorrow: "कल",
    dateIn3Days: "3 दिन में",
    dateNextWeek: "अगले हफ्ते",
    datePastErr: "कृपया आज या आगे की तारीख चुनें।",
    daysTitle: "क्लास के दिन",
    weekdays: "सोम–शुक्र",
    weekends: "सप्ताहांत",
    everyday: "हर दिन",
    flexible: "लचीला",
    classesPerWeek: "सप्ताह में क्लास",
    daysPerWeekSuffix: "दिन/सप्ताह",
    durationTitle: "क्लास की अवधि",
    otherDuration: "अन्य",
    customMinPlaceholder: "मिनट (जैसे 75)",
    timeTitle: "क्लास का समय",
    exactTime: "सटीक समय",
    timeSlot: "टाइम स्लॉट",
    pickTimeBtn: "सटीक समय चुनें",
    timeModalTitle: "क्लास का समय चुनें",
    hourLabel: "घंटा",
    minLabel: "मिनट",
    startsAt: "शुरू",
    endsAt: "समाप्त",
    nextDay: "(अगला दिन)",
    done: "हो गया",
    periodTitle: "ट्यूशन अवधि",
    periodRegular: "नियमित ट्यूशन",
    periodFixed: "निश्चित अवधि",
    periodOneTime: "एक बार की क्लास",
    monthsSuffix: "महीने",
    diffSchedules: "अलग-अलग समय",
    diffSchedulesSub: "हर ट्यूटर के लिए अलग शेड्यूल",
    tutorPrefix: "ट्यूटर",
    hrsPerWeek: "घंटे/सप्ताह",
    classesWord: "क्लास",
  },
};

const DAYS_LIST: ReadonlyArray<{ id: DayOfWeek; label: Record<SupportedLanguage, string> }> = [
  { id: "mon", label: { en: "Mon", te: "సోమ", hi: "सोम" } },
  { id: "tue", label: { en: "Tue", te: "మంగళ", hi: "मंगल" } },
  { id: "wed", label: { en: "Wed", te: "బుధ", hi: "बुध" } },
  { id: "thu", label: { en: "Thu", te: "గురు", hi: "गुरु" } },
  { id: "fri", label: { en: "Fri", te: "శుక్ర", hi: "शुक्र" } },
  { id: "sat", label: { en: "Sat", te: "శని", hi: "शनि" } },
  { id: "sun", label: { en: "Sun", te: "ఆది", hi: "रवि" } },
];

const DURATION_PRESETS = [
  { minutes: 30, label: { en: "30 min", te: "30 ని", hi: "30 मि" } },
  { minutes: 45, label: { en: "45 min", te: "45 ని", hi: "45 मि" } },
  { minutes: 60, label: { en: "1 hour", te: "1 గంట", hi: "1 घंटा" } },
  { minutes: 90, label: { en: "1.5 hrs", te: "1.5 గం", hi: "1.5 घंटे" } },
  { minutes: 120, label: { en: "2 hrs", te: "2 గం", hi: "2 घंटे" } },
  { minutes: 180, label: { en: "3 hrs", te: "3 గం", hi: "3 घंटे" } },
];

const TIME_SLOTS: ReadonlyArray<{
  id: TimeSlot;
  label: Record<SupportedLanguage, string>;
  hint: string;
}> = [
  { id: "morning", label: { en: "Morning", te: "ఉదయం", hi: "सुबह" }, hint: "6 AM – 12 PM" },
  { id: "afternoon", label: { en: "Afternoon", te: "మధ్యాహ్నం", hi: "दोपहर" }, hint: "12 PM – 4 PM" },
  { id: "evening", label: { en: "Evening", te: "సాయంత్రం", hi: "शाम" }, hint: "4 PM – 8 PM" },
  { id: "night", label: { en: "Night", te: "రాత్రి", hi: "रात" }, hint: "8 PM – 11 PM" },
];

const PERIOD_MONTHS = [1, 2, 3, 6, 12];

function format12h(hhmm: string): string {
  const [hRaw, mRaw] = hhmm.split(":").map(Number);
  const h = Number.isFinite(hRaw) ? hRaw! : 17;
  const m = Number.isFinite(mRaw) ? mRaw! : 0;
  const period = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${period}`;
}

function computeEndTime(startTime: string, durationMins: number): { end: string; wraps: boolean } {
  const [hRaw, mRaw] = startTime.split(":").map(Number);
  const startTotal = (Number.isFinite(hRaw) ? hRaw! : 17) * 60 + (Number.isFinite(mRaw) ? mRaw! : 0);
  const rawEnd = startTotal + durationMins;
  const endTotal = rawEnd % 1440;
  const endH = String(Math.floor(endTotal / 60)).padStart(2, "0");
  const endM = String(endTotal % 60).padStart(2, "0");
  return { end: `${endH}:${endM}`, wraps: rawEnd >= 1440 };
}

function offsetIsoDate(daysAhead: number): string {
  const d = new Date(Date.now() + daysAhead * 86400_000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function SchoolScheduleScreen({ onBack, onNext }: Props) {
  const { language, strings } = usePostJobStrings();
  const responsive = usePostJobResponsive();
  const copy = COPY[language] ?? COPY.en;

  const draft = useJobDraftStore((s) => s.draft);
  const mode = useJobDraftStore((s) => s.mode);
  const setSchedule = useJobDraftStore((s) => s.setSchedule);
  const setTeachingDetails = useJobDraftStore((s) => s.setTeachingDetails);

  const [openSection, setOpenSection] = useState<OpenSection>("start");
  const [timePickerOpen, setTimePickerOpen] = useState(false);
  const [customDurationMode, setCustomDurationMode] = useState(false);
  const [overrideModalOpen, setOverrideModalOpen] = useState(false);

  const subcategoryLabel = useMemo(() => {
    const sub = SUBCATEGORY_BY_ID.get(draft.subcategoryId);
    return sub ? getLocalizedText(sub.name, language) : "School tuition";
  }, [draft.subcategoryId, language]);

  const schedule = draft.schedule;
  const daysMode = schedule.daysMode ?? "fixed";
  const timingMode = schedule.timingMode ?? "time_slot";
  const durationMins =
    schedule.durationMinutes !== undefined
      ? schedule.durationMinutes
      : Math.round((schedule.hoursPerSession || 1) * 60);

  const todayIso = useMemo(() => offsetIsoDate(0), []);
  const isSpecificDateInvalid =
    schedule.startPolicy === "specific_date" &&
    (!schedule.startDateIso ||
      !/^\d{4}-\d{2}-\d{2}$/.test(schedule.startDateIso) ||
      (mode === "create" && schedule.startDateIso < todayIso));

  const isDaysValid =
    schedule.durationType === "one_time" ||
    daysMode === "flexible" ||
    schedule.daysOfWeek.length > 0;

  const isStage5Valid = !isSpecificDateInvalid && isDaysValid;

  const toggleSection = (sec: Exclude<OpenSection, null>) => {
    triggerSmoothLayoutTransition();
    setOpenSection((prev) => (prev === sec ? null : sec));
  };

  // Start policy summary
  const startSummary = useMemo(() => {
    if (schedule.startPolicy === "specific_date") {
      return schedule.startDateIso || copy.startDate;
    }
    if (schedule.startPolicy === "after_demo") return copy.startAfterDemo;
    if (schedule.startPolicy === "flexible") return copy.startFlexible;
    return copy.startImmediately;
  }, [schedule.startPolicy, schedule.startDateIso, copy]);

  // Days summary
  const daysSummary = useMemo(() => {
    if (daysMode === "flexible") {
      return `${copy.flexible} · ${schedule.sessionsPerWeek} ${copy.classesWord}`;
    }
    const d = schedule.daysOfWeek;
    if (d.length === 5 && ["mon", "tue", "wed", "thu", "fri"].every((x) => d.includes(x as DayOfWeek))) {
      return copy.weekdays;
    }
    if (d.length === 2 && d.includes("sat") && d.includes("sun")) {
      return copy.weekends;
    }
    if (d.length === 7) return copy.everyday;
    if (d.length === 0) return copy.flexible;
    return d.map((id) => DAYS_LIST.find((x) => x.id === id)?.label[language] ?? id).join(", ");
  }, [daysMode, schedule.daysOfWeek, schedule.sessionsPerWeek, copy, language]);

  // Duration summary
  const durationSummary = useMemo(() => {
    if (durationMins === null) return copy.flexible;
    const preset = DURATION_PRESETS.find((p) => p.minutes === durationMins);
    return preset ? preset.label[language] : `${durationMins} min`;
  }, [durationMins, copy.flexible, language]);

  // Time summary
  const timeSummary = useMemo(() => {
    if (timingMode === "flexible") return copy.flexible;
    if (timingMode === "exact") {
      if (durationMins) {
        const { end, wraps } = computeEndTime(schedule.startTime, durationMins);
        return `${format12h(schedule.startTime)} – ${format12h(end)}${wraps ? ` ${copy.nextDay}` : ""}`;
      }
      return format12h(schedule.startTime);
    }
    const slot = TIME_SLOTS.find((s) => s.id === schedule.timeSlots[0]);
    return slot ? `${slot.label[language]} (${slot.hint})` : copy.flexible;
  }, [timingMode, schedule.startTime, schedule.timeSlots, durationMins, copy, language]);

  // Period summary
  const periodSummary = useMemo(() => {
    if (schedule.durationType === "one_time") return copy.periodOneTime;
    if (schedule.durationType === "short_term") {
      return schedule.periodMonths
        ? `${copy.periodFixed} · ${schedule.periodMonths} ${copy.monthsSuffix}`
        : copy.periodFixed;
    }
    return copy.periodRegular;
  }, [schedule.durationType, schedule.periodMonths, copy]);

  // Weekly teaching hours summary (only when concrete)
  const weeklyCalc = useMemo(() => {
    if (schedule.durationType === "one_time" || !durationMins) return null;
    const count = daysMode === "flexible" ? schedule.sessionsPerWeek : schedule.daysOfWeek.length;
    if (!count) return null;
    const totalHrs = Number(((count * durationMins) / 60).toFixed(1));
    return `${totalHrs} ${copy.hrsPerWeek} · ${count} ${copy.classesWord}`;
  }, [schedule.durationType, durationMins, daysMode, schedule.sessionsPerWeek, schedule.daysOfWeek.length, copy]);

  // Time picker helpers
  const [startH, startM] = schedule.startTime.split(":").map(Number);
  const hour24 = Number.isFinite(startH) ? startH! : 17;
  const minVal = Number.isFinite(startM) ? startM! : 0;
  const isPm = hour24 >= 12;
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;

  const updatePickerTime = (nextH12: number, nextMin: number, nextPm: boolean) => {
    const h24 = nextPm ? (nextH12 === 12 ? 12 : nextH12 + 12) : nextH12 === 12 ? 0 : nextH12;
    const hh = String(h24).padStart(2, "0");
    const mm = String(nextMin).padStart(2, "0");
    setSchedule({ timingMode: "exact", startTime: `${hh}:${mm}` });
  };

  const toggleDay = (day: DayOfWeek) => {
    const exists = schedule.daysOfWeek.includes(day);
    const next = exists
      ? schedule.daysOfWeek.filter((d) => d !== day)
      : DAYS_LIST.map((x) => x.id).filter((id) => id === day || schedule.daysOfWeek.includes(id));
    setSchedule({
      daysMode: "fixed",
      daysOfWeek: next,
      sessionsPerWeek: Math.max(1, next.length),
    });
  };

  const hasMultipleTutors = draft.tutorArrangement.assignments.length > 1;
  const scheduleOverrides = draft.assignmentScheduleOverrides ?? {};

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

        {/* 1. Start tuition */}
        <View style={[styles.card, openSection === "start" && styles.cardActive]}>
          <Pressable
            onPress={() => toggleSection("start")}
            accessibilityRole="button"
            accessibilityState={{ expanded: openSection === "start" }}
            style={styles.accordionHeader}
          >
            <View style={styles.iconBadge}>
              <Ionicons name="calendar-outline" size={19} color={POST_JOB_COLORS.primary} />
            </View>
            <View style={styles.flex1}>
              <Text style={styles.cardTitle}>{copy.startTitle}</Text>
              <Text style={styles.cardSub} numberOfLines={1}>
                {startSummary}
              </Text>
            </View>
            <SmoothChevron expanded={openSection === "start"} />
          </Pressable>

          <SmoothAccordion expanded={openSection === "start"}>
            <View style={styles.sectionBody}>
              <View style={styles.grid2}>
                {(
                  [
                    { id: "immediately", label: copy.startImmediately },
                    { id: "specific_date", label: copy.startDate },
                    { id: "after_demo", label: copy.startAfterDemo },
                    { id: "flexible", label: copy.startFlexible },
                  ] as const
                ).map((opt) => {
                  const selected = schedule.startPolicy === opt.id;
                  return (
                    <Pressable
                      key={opt.id}
                      onPress={() =>
                        setSchedule({
                          startPolicy: opt.id,
                          startDateIso:
                            opt.id === "specific_date"
                              ? schedule.startDateIso || offsetIsoDate(1)
                              : undefined,
                        })
                      }
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      style={[styles.gridTile, { width: responsive.twoColWidth }, selected && styles.chipSelected]}
                    >
                      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {schedule.startPolicy === "specific_date" ? (
                <View style={styles.dateBox}>
                  <View style={styles.chipWrap}>
                    {[
                      { label: copy.dateTomorrow, iso: offsetIsoDate(1) },
                      { label: copy.dateIn3Days, iso: offsetIsoDate(3) },
                      { label: copy.dateNextWeek, iso: offsetIsoDate(7) },
                    ].map((d) => {
                      const selected = schedule.startDateIso === d.iso;
                      return (
                        <Pressable
                          key={d.iso}
                          onPress={() => setSchedule({ startDateIso: d.iso })}
                          style={[styles.miniChip, selected && styles.chipSelected]}
                        >
                          <Text style={[styles.miniChipText, selected && styles.chipTextSelected]}>
                            {d.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <TextInput
                    value={schedule.startDateIso ?? ""}
                    onChangeText={(txt) => setSchedule({ startDateIso: txt.trim() })}
                    placeholder={copy.datePlaceholder}
                    placeholderTextColor={POST_JOB_COLORS.textMuted}
                    maxLength={10}
                    style={styles.input}
                  />
                  {isSpecificDateInvalid ? (
                    <Text style={styles.errText}>{copy.datePastErr}</Text>
                  ) : null}
                </View>
              ) : null}
            </View>
          </SmoothAccordion>
        </View>

        {/* 2. Class days (hidden for one-time class) */}
        {schedule.durationType !== "one_time" ? (
          <View style={[styles.card, openSection === "days" && styles.cardActive]}>
            <Pressable
              onPress={() => toggleSection("days")}
              accessibilityRole="button"
              accessibilityState={{ expanded: openSection === "days" }}
              style={styles.accordionHeader}
            >
              <View style={styles.iconBadge}>
                <Ionicons name="today-outline" size={19} color={POST_JOB_COLORS.primary} />
              </View>
              <View style={styles.flex1}>
                <Text style={styles.cardTitle}>{copy.daysTitle}</Text>
                <Text style={styles.cardSub} numberOfLines={1}>
                  {daysSummary}
                </Text>
              </View>
              <SmoothChevron expanded={openSection === "days"} />
            </Pressable>

            <SmoothAccordion expanded={openSection === "days"}>
              <View style={styles.sectionBody}>
                <View style={styles.chipWrap}>
                  {[
                    {
                      id: "weekdays",
                      label: copy.weekdays,
                      active:
                        daysMode === "fixed" &&
                        schedule.daysOfWeek.length === 5 &&
                        ["mon", "tue", "wed", "thu", "fri"].every((x) =>
                          schedule.daysOfWeek.includes(x as DayOfWeek),
                        ),
                      onPress: () =>
                        setSchedule({
                          daysMode: "fixed",
                          daysOfWeek: ["mon", "tue", "wed", "thu", "fri"],
                          sessionsPerWeek: 5,
                        }),
                    },
                    {
                      id: "weekends",
                      label: copy.weekends,
                      active:
                        daysMode === "fixed" &&
                        schedule.daysOfWeek.length === 2 &&
                        schedule.daysOfWeek.includes("sat") &&
                        schedule.daysOfWeek.includes("sun"),
                      onPress: () =>
                        setSchedule({
                          daysMode: "fixed",
                          daysOfWeek: ["sat", "sun"],
                          sessionsPerWeek: 2,
                        }),
                    },
                    {
                      id: "everyday",
                      label: copy.everyday,
                      active: daysMode === "fixed" && schedule.daysOfWeek.length === 7,
                      onPress: () =>
                        setSchedule({
                          daysMode: "fixed",
                          daysOfWeek: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
                          sessionsPerWeek: 7,
                        }),
                    },
                    {
                      id: "flexible",
                      label: copy.flexible,
                      active: daysMode === "flexible",
                      onPress: () => setSchedule({ daysMode: "flexible" }),
                    },
                  ].map((p) => (
                    <Pressable
                      key={p.id}
                      onPress={p.onPress}
                      style={[styles.miniChip, p.active && styles.chipSelected]}
                    >
                      <Text style={[styles.miniChipText, p.active && styles.chipTextSelected]}>
                        {p.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                <View style={styles.daysRow}>
                  {DAYS_LIST.map((d) => {
                    const selected = daysMode === "fixed" && schedule.daysOfWeek.includes(d.id);
                    return (
                      <Pressable
                        key={d.id}
                        onPress={() => toggleDay(d.id)}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: selected }}
                        style={[styles.dayPill, selected && styles.dayPillSelected]}
                      >
                        <Text
                          style={[styles.dayPillText, selected && styles.dayPillTextSelected]}
                          numberOfLines={1}
                        >
                          {d.label[language]}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                {daysMode === "flexible" ? (
                  <View style={styles.stepperRow}>
                    <Text style={styles.stepperLabel}>{copy.classesPerWeek}</Text>
                    <View style={styles.stepperControls}>
                      <Pressable
                        onPress={() =>
                          setSchedule({ sessionsPerWeek: Math.max(1, schedule.sessionsPerWeek - 1) })
                        }
                        style={styles.stepBtn}
                      >
                        <Ionicons name="remove" size={16} color={POST_JOB_COLORS.textPrimary} />
                      </Pressable>
                      <Text style={styles.stepValue}>{schedule.sessionsPerWeek}</Text>
                      <Pressable
                        onPress={() =>
                          setSchedule({ sessionsPerWeek: Math.min(7, schedule.sessionsPerWeek + 1) })
                        }
                        style={styles.stepBtn}
                      >
                        <Ionicons name="add" size={16} color={POST_JOB_COLORS.textPrimary} />
                      </Pressable>
                    </View>
                  </View>
                ) : null}
              </View>
            </SmoothAccordion>
          </View>
        ) : null}

        {/* 3. Class duration */}
        <View style={[styles.card, openSection === "duration" && styles.cardActive]}>
          <Pressable
            onPress={() => toggleSection("duration")}
            accessibilityRole="button"
            accessibilityState={{ expanded: openSection === "duration" }}
            style={styles.accordionHeader}
          >
            <View style={styles.iconBadge}>
              <Ionicons name="hourglass-outline" size={19} color={POST_JOB_COLORS.primary} />
            </View>
            <View style={styles.flex1}>
              <Text style={styles.cardTitle}>{copy.durationTitle}</Text>
              <Text style={styles.cardSub} numberOfLines={1}>
                {durationSummary}
              </Text>
            </View>
            <SmoothChevron expanded={openSection === "duration"} />
          </Pressable>

          <SmoothAccordion expanded={openSection === "duration"}>
            <View style={styles.sectionBody}>
              <View style={styles.chipWrap}>
                {DURATION_PRESETS.map((p) => {
                  const selected = !customDurationMode && durationMins === p.minutes;
                  return (
                    <Pressable
                      key={p.minutes}
                      onPress={() => {
                        setCustomDurationMode(false);
                        setSchedule({ durationMinutes: p.minutes });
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
                    setCustomDurationMode(false);
                    setSchedule({ durationMinutes: null });
                  }}
                  style={[
                    styles.chip,
                    !customDurationMode && durationMins === null && styles.chipSelected,
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      !customDurationMode && durationMins === null && styles.chipTextSelected,
                    ]}
                  >
                    {copy.flexible}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setCustomDurationMode(true)}
                  style={[styles.chip, customDurationMode && styles.chipSelected]}
                >
                  <Text style={[styles.chipText, customDurationMode && styles.chipTextSelected]}>
                    {copy.otherDuration}
                  </Text>
                </Pressable>
              </View>

              {customDurationMode ? (
                <TextInput
                  value={durationMins ? String(durationMins) : ""}
                  onChangeText={(txt) => {
                    const num = Number(txt.replace(/[^0-9]/g, ""));
                    if (Number.isFinite(num) && num >= 15) {
                      setSchedule({ durationMinutes: Math.min(360, num) });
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

        {/* 4. Class time */}
        <View style={[styles.card, openSection === "time" && styles.cardActive]}>
          <Pressable
            onPress={() => toggleSection("time")}
            accessibilityRole="button"
            accessibilityState={{ expanded: openSection === "time" }}
            style={styles.accordionHeader}
          >
            <View style={styles.iconBadge}>
              <Ionicons name="time-outline" size={19} color={POST_JOB_COLORS.primary} />
            </View>
            <View style={styles.flex1}>
              <Text style={styles.cardTitle}>{copy.timeTitle}</Text>
              <Text style={styles.cardSub} numberOfLines={1}>
                {timeSummary}
              </Text>
            </View>
            <SmoothChevron expanded={openSection === "time"} />
          </Pressable>

          <SmoothAccordion expanded={openSection === "time"}>
            <View style={styles.sectionBody}>
              <View style={styles.modeRow}>
                {(
                  [
                    { id: "exact", label: copy.exactTime },
                    { id: "time_slot", label: copy.timeSlot },
                    { id: "flexible", label: copy.flexible },
                  ] as const
                ).map((m) => {
                  const selected = timingMode === m.id;
                  return (
                    <Pressable
                      key={m.id}
                      onPress={() => {
                        setSchedule({ timingMode: m.id });
                        if (m.id === "exact") setTimePickerOpen(true);
                      }}
                      style={[styles.modePill, selected && styles.chipSelected]}
                    >
                      <Text style={[styles.miniChipText, selected && styles.chipTextSelected]}>
                        {m.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {timingMode === "exact" ? (
                <AnimatedPressable
                  onPress={() => setTimePickerOpen(true)}
                  scaleTo={0.98}
                  style={styles.pickTimeBtn}
                >
                  <Ionicons name="time-outline" size={18} color={POST_JOB_COLORS.primary} />
                  <Text style={styles.pickTimeBtnText}>{timeSummary}</Text>
                  <Ionicons name="create-outline" size={17} color={POST_JOB_COLORS.primary} />
                </AnimatedPressable>
              ) : timingMode === "time_slot" ? (
                <View style={styles.grid2}>
                  {TIME_SLOTS.map((slot) => {
                    const selected = schedule.timeSlots.includes(slot.id);
                    return (
                      <Pressable
                        key={slot.id}
                        onPress={() => setSchedule({ timingMode: "time_slot", timeSlots: [slot.id] })}
                        style={[styles.slotTile, { width: responsive.twoColWidth }, selected && styles.chipSelected]}
                      >
                        <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                          {slot.label[language]}
                        </Text>
                        <Text style={[styles.slotHint, selected && styles.slotHintSelected]}>{slot.hint}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
            </View>
          </SmoothAccordion>
        </View>

        {/* 5. Tuition period (collapsed by default) */}
        <View style={[styles.card, openSection === "period" && styles.cardActive]}>
          <Pressable
            onPress={() => toggleSection("period")}
            accessibilityRole="button"
            accessibilityState={{ expanded: openSection === "period" }}
            style={styles.accordionHeader}
          >
            <View style={styles.iconBadge}>
              <Ionicons name="repeat-outline" size={19} color={POST_JOB_COLORS.primary} />
            </View>
            <View style={styles.flex1}>
              <Text style={styles.cardTitle}>{copy.periodTitle}</Text>
              <Text style={styles.cardSub} numberOfLines={1}>
                {periodSummary}
              </Text>
            </View>
            <SmoothChevron expanded={openSection === "period"} />
          </Pressable>

          <SmoothAccordion expanded={openSection === "period"}>
            <View style={styles.sectionBody}>
              <View style={styles.modeRow}>
                {(
                  [
                    { id: "monthly", label: copy.periodRegular },
                    { id: "short_term", label: copy.periodFixed },
                    { id: "one_time", label: copy.periodOneTime },
                  ] as const
                ).map((p) => {
                  const selected =
                    p.id === "monthly"
                      ? schedule.durationType === "monthly" || schedule.durationType === "ongoing"
                      : schedule.durationType === p.id;
                  return (
                    <Pressable
                      key={p.id}
                      onPress={() => setSchedule({ durationType: p.id })}
                      style={[styles.modePill, selected && styles.chipSelected]}
                    >
                      <Text
                        style={[styles.miniChipText, selected && styles.chipTextSelected]}
                        numberOfLines={1}
                      >
                        {p.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {schedule.durationType === "short_term" ? (
                <View style={styles.chipWrap}>
                  {PERIOD_MONTHS.map((m) => {
                    const selected = schedule.periodMonths === m;
                    return (
                      <Pressable
                        key={m}
                        onPress={() => setSchedule({ periodMonths: m })}
                        style={[styles.miniChip, selected && styles.chipSelected]}
                      >
                        <Text style={[styles.miniChipText, selected && styles.chipTextSelected]}>
                          {m} {copy.monthsSuffix}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
            </View>
          </SmoothAccordion>
        </View>

        {/* Conditional multiple tutor schedule override */}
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
              <Text style={styles.overrideTitle}>{copy.diffSchedules}</Text>
              <Text style={styles.overrideSub} numberOfLines={1}>
                {copy.diffSchedulesSub}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={POST_JOB_COLORS.primary} />
          </AnimatedPressable>
        ) : null}

        {/* Compact calculated summary */}
        {weeklyCalc ? (
          <View style={styles.calcBar}>
            <Ionicons name="stats-chart-outline" size={16} color={POST_JOB_COLORS.primary} />
            <Text style={styles.calcText}>{weeklyCalc}</Text>
          </View>
        ) : null}
      </ScrollView>

      <StickyFooter
        primaryLabel={strings.header.nextLabel}
        onPrimaryPress={onNext}
        secondaryLabel={strings.header.backLabel}
        onSecondaryPress={onBack}
        disabled={!isStage5Valid}
      />

      {/* Focused AM/PM Time Picker Modal */}
      <Modal
        visible={timePickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setTimePickerOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.sheetCard}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{copy.timeModalTitle}</Text>
              <Pressable onPress={() => setTimePickerOpen(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={POST_JOB_COLORS.textSecondary} />
              </Pressable>
            </View>

            <View style={styles.timePickerRow}>
              <View style={styles.timeCol}>
                <Text style={styles.timeColLabel}>{copy.hourLabel}</Text>
                <View style={styles.stepperControls}>
                  <Pressable
                    onPress={() => updatePickerTime(hour12 === 1 ? 12 : hour12 - 1, minVal, isPm)}
                    style={styles.stepBtn}
                  >
                    <Ionicons name="remove" size={16} color={POST_JOB_COLORS.textPrimary} />
                  </Pressable>
                  <Text style={styles.bigTimeVal}>{String(hour12).padStart(2, "0")}</Text>
                  <Pressable
                    onPress={() => updatePickerTime(hour12 === 12 ? 1 : hour12 + 1, minVal, isPm)}
                    style={styles.stepBtn}
                  >
                    <Ionicons name="add" size={16} color={POST_JOB_COLORS.textPrimary} />
                  </Pressable>
                </View>
              </View>

              <Text style={styles.timeColon}>:</Text>

              <View style={styles.timeCol}>
                <Text style={styles.timeColLabel}>{copy.minLabel}</Text>
                <View style={styles.stepperControls}>
                  <Pressable
                    onPress={() => updatePickerTime(hour12, (minVal + 45) % 60, isPm)}
                    style={styles.stepBtn}
                  >
                    <Ionicons name="remove" size={16} color={POST_JOB_COLORS.textPrimary} />
                  </Pressable>
                  <Text style={styles.bigTimeVal}>{String(minVal).padStart(2, "0")}</Text>
                  <Pressable
                    onPress={() => updatePickerTime(hour12, (minVal + 15) % 60, isPm)}
                    style={styles.stepBtn}
                  >
                    <Ionicons name="add" size={16} color={POST_JOB_COLORS.textPrimary} />
                  </Pressable>
                </View>
              </View>

              <View style={styles.ampmCol}>
                {(["AM", "PM"] as const).map((ap) => {
                  const selected = (ap === "PM") === isPm;
                  return (
                    <Pressable
                      key={ap}
                      onPress={() => updatePickerTime(hour12, minVal, ap === "PM")}
                      style={[styles.ampmBtn, selected && styles.chipSelected]}
                    >
                      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                        {ap}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.calcPreviewRow}>
              <View style={styles.calcPreviewBox}>
                <Text style={styles.calcPreviewLabel}>{copy.startsAt}</Text>
                <Text style={styles.calcPreviewVal}>{format12h(schedule.startTime)}</Text>
              </View>
              {durationMins ? (
                <View style={styles.calcPreviewBox}>
                  <Text style={styles.calcPreviewLabel}>{copy.endsAt}</Text>
                  <Text style={styles.calcPreviewVal}>
                    {format12h(computeEndTime(schedule.startTime, durationMins).end)}
                  </Text>
                </View>
              ) : null}
            </View>

            <AnimatedPressable
              onPress={() => setTimePickerOpen(false)}
              scaleTo={0.98}
              style={styles.sheetDoneBtn}
            >
              <Text style={styles.sheetDoneText}>{copy.done}</Text>
            </AnimatedPressable>
          </View>
        </View>
      </Modal>

      {/* Per-tutor schedule override Modal */}
      <Modal
        visible={overrideModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setOverrideModalOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.sheetCard}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{copy.diffSchedules}</Text>
              <Pressable onPress={() => setOverrideModalOpen(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={POST_JOB_COLORS.textSecondary} />
              </Pressable>
            </View>
            <ScrollView style={{ maxHeight: responsive.sheetScrollMaxHeight }} contentContainerStyle={styles.sheetScrollContent}>
              {draft.tutorArrangement.assignments.map((assign, idx) => {
                const ov = scheduleOverrides[assign.id];
                const activeSlot = ov?.timeSlots?.[0];
                return (
                  <View key={assign.id} style={styles.assignBox}>
                    <Text style={styles.assignTitle}>
                      {copy.tutorPrefix} {idx + 1}
                    </Text>
                    <View style={styles.chipWrap}>
                      {TIME_SLOTS.map((slot) => {
                        const selected = activeSlot === slot.id;
                        return (
                          <Pressable
                            key={slot.id}
                            onPress={() =>
                              setTeachingDetails({
                                assignmentScheduleOverrides: {
                                  ...scheduleOverrides,
                                  [assign.id]: {
                                    ...ov,
                                    timingMode: "time_slot",
                                    timeSlots: [slot.id],
                                  },
                                },
                              })
                            }
                            style={[styles.miniChip, selected && styles.chipSelected]}
                          >
                            <Text style={[styles.miniChipText, selected && styles.chipTextSelected]}>
                              {slot.label[language]}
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
  flex1: {
    flex: 1,
    minWidth: 0,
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
  grid2: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  gridTile: {
    width: "48.5%",
    minHeight: 46,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.borderStrong,
    backgroundColor: POST_JOB_COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  dateBox: {
    gap: 8,
  },
  chipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    minHeight: 42,
    paddingHorizontal: 13,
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
  daysRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 5,
  },
  dayPill: {
    flexGrow: 1,
    flexBasis: 40,
    minHeight: 42,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.borderStrong,
    backgroundColor: POST_JOB_COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  dayPillSelected: {
    borderColor: POST_JOB_COLORS.primaryDeep,
    backgroundColor: POST_JOB_COLORS.primaryDark,
  },
  dayPillText: {
    fontSize: 12.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.textPrimary,
  },
  dayPillTextSelected: {
    color: "#FFFFFF",
  },
  stepperRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: POST_JOB_COLORS.background,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
  },
  stepperLabel: {
    fontSize: 13.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.textPrimary,
  },
  stepperControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  stepBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.borderStrong,
    backgroundColor: POST_JOB_COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  stepValue: {
    fontSize: 15,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
    minWidth: 18,
    textAlign: "center",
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
  errText: {
    fontSize: 12.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.error,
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
  pickTimeBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    minHeight: 48,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.primaryBorder,
    backgroundColor: POST_JOB_COLORS.primaryLight,
  },
  pickTimeBtnText: {
    flex: 1,
    marginLeft: 8,
    fontSize: 14.5,
    fontWeight: "700",
    color: POST_JOB_COLORS.primaryDark,
  },
  slotTile: {
    width: "48.5%",
    minHeight: 54,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.borderStrong,
    backgroundColor: POST_JOB_COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
    gap: 2,
  },
  slotHint: {
    fontSize: 11.5,
    color: POST_JOB_COLORS.textSecondary,
  },
  slotHintSelected: {
    color: "#DCFCE7",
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
  calcBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: POST_JOB_COLORS.primaryLight,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.primaryBorder,
  },
  calcText: {
    fontSize: 13.5,
    fontWeight: "700",
    color: POST_JOB_COLORS.primaryDark,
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
    gap: 14,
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
  timePickerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  timeCol: {
    alignItems: "center",
    gap: 6,
  },
  timeColLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: POST_JOB_COLORS.textSecondary,
  },
  bigTimeVal: {
    fontSize: 22,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
    minWidth: 32,
    textAlign: "center",
  },
  timeColon: {
    fontSize: 22,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
    marginTop: 18,
  },
  ampmCol: {
    gap: 6,
    marginTop: 16,
  },
  ampmBtn: {
    minWidth: 50,
    minHeight: 36,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  calcPreviewRow: {
    flexDirection: "row",
    gap: 10,
  },
  calcPreviewBox: {
    flex: 1,
    padding: 10,
    borderRadius: 10,
    backgroundColor: POST_JOB_COLORS.background,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    alignItems: "center",
  },
  calcPreviewLabel: {
    fontSize: 12,
    color: POST_JOB_COLORS.textSecondary,
  },
  calcPreviewVal: {
    fontSize: 15,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
    marginTop: 2,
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
