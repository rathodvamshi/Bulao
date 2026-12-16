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
  type CompensationAllocation,
  type CompensationSpec,
  type CompensationUnit,
  type PayoutFrequency,
  type SupportedLanguage,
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

type BudgetType = CompensationSpec["type"];

type Stage6Copy = {
  stepLabel: string;
  heading: string;
  fixedTitle: string;
  fixedSub: string;
  rangeTitle: string;
  rangeSub: string;
  negotiableTitle: string;
  negotiableSub: string;
  afterDemoTitle: string;
  afterDemoSub: string;
  amountLabel: string;
  minLabel: string;
  maxLabel: string;
  amountPlaceholder: string;
  rangeErr: string;
  unitLabel: string;
  unitSession: string;
  unitHour: string;
  unitWeek: string;
  unitMonth: string;
  unitCourse: string;
  allocTitle: string;
  allocTotal: string;
  allocStudent: string;
  allocTutor: string;
  freqTitle: string;
  freqSession: string;
  freqWeekly: string;
  freqMonthly: string;
  freqAdvance: string;
  freqCompletion: string;
  freqDiscuss: string;
  benefitsTitle: string;
  optionalTag: string;
  benTravel: string;
  benWifi: string;
  benRefreshments: string;
  benBonus: string;
  diffBudgets: string;
  diffBudgetsSub: string;
  tutorPrefix: string;
  done: string;
  viewEst: string;
  hideEst: string;
  estHourly: string;
  estPerClass: string;
};

const COPY: Record<SupportedLanguage, Stage6Copy> = {
  en: {
    stepLabel: "STEP 6 OF 8",
    heading: "How much can you pay?",
    fixedTitle: "Fixed amount",
    fixedSub: "Amount already decided",
    rangeTitle: "Budget range",
    rangeSub: "Between two amounts",
    negotiableTitle: "Negotiable",
    negotiableSub: "Discuss with the tutor",
    afterDemoTitle: "Decide after demo",
    afterDemoSub: "Fix amount after trial class",
    amountLabel: "Amount (₹)",
    minLabel: "Minimum (₹)",
    maxLabel: "Maximum (₹)",
    amountPlaceholder: "e.g. 5000",
    rangeErr: "Maximum must be greater than or equal to minimum.",
    unitLabel: "Payment unit",
    unitSession: "Per class",
    unitHour: "Per hour",
    unitWeek: "Per week",
    unitMonth: "Per month",
    unitCourse: "Full course",
    allocTitle: "Who is this amount for?",
    allocTotal: "Everyone together",
    allocStudent: "Each student",
    allocTutor: "Each tutor",
    freqTitle: "When will you pay?",
    freqSession: "After each class",
    freqWeekly: "Weekly",
    freqMonthly: "Monthly",
    freqAdvance: "In advance",
    freqCompletion: "After completion",
    freqDiscuss: "Discuss with tutor",
    benefitsTitle: "Extra benefits",
    optionalTag: "Optional",
    benTravel: "Travel allowance",
    benWifi: "Internet / Wi-Fi",
    benRefreshments: "Refreshments",
    benBonus: "Completion bonus",
    diffBudgets: "Different tutor budgets",
    diffBudgetsSub: "Set individual amounts per tutor",
    tutorPrefix: "Tutor",
    done: "Done",
    viewEst: "View estimated equivalent",
    hideEst: "Hide estimate",
    estHourly: "Approx. hourly",
    estPerClass: "Approx. per class",
  },
  te: {
    stepLabel: "దశ 6 / 8",
    heading: "ఎంత చెల్లించగలరు?",
    fixedTitle: "నిర్ణయించిన మొత్తం",
    fixedSub: "మొత్తం ఖరారైంది",
    rangeTitle: "బడ్జెట్ పరిధి",
    rangeSub: "కనీసం – గరిష్టం మధ్య",
    negotiableTitle: "మాట్లాడి నిర్ణయించవచ్చు",
    negotiableSub: "ట్యూటర్‌తో చర్చించండి",
    afterDemoTitle: "డెమో తర్వాత నిర్ణయిస్తాం",
    afterDemoSub: "ట్రయల్ క్లాస్ తర్వాత ఖరారు",
    amountLabel: "మొత్తం (₹)",
    minLabel: "కనీసం (₹)",
    maxLabel: "గరిష్టం (₹)",
    amountPlaceholder: "ఉదా. 5000",
    rangeErr: "గరిష్ట మొత్తం కనీసం కంటే ఎక్కువగా ఉండాలి.",
    unitLabel: "చెల్లింపు విధానం",
    unitSession: "ఒక్కో క్లాస్‌కు",
    unitHour: "గంటకు",
    unitWeek: "వారానికి",
    unitMonth: "నెలకు",
    unitCourse: "పూర్తి కోర్సు",
    allocTitle: "ఈ మొత్తం ఎవరి కోసం?",
    allocTotal: "అందరికీ కలిపి",
    allocStudent: "ఒక్కో విద్యార్థికి",
    allocTutor: "ఒక్కో ట్యూటర్‌కు",
    freqTitle: "ఎప్పుడు చెల్లిస్తారు?",
    freqSession: "ప్రతి క్లాస్ తర్వాత",
    freqWeekly: "వారానికి ఒకసారి",
    freqMonthly: "నెలకు ఒకసారి",
    freqAdvance: "ముందుగా",
    freqCompletion: "పూర్తయిన తర్వాత",
    freqDiscuss: "ట్యూటర్‌తో చర్చించండి",
    benefitsTitle: "అదనపు సదుపాయాలు",
    optionalTag: "ఐచ్ఛికం",
    benTravel: "ప్రయాణ భత్యం",
    benWifi: "ఇంటర్నెట్ / Wi-Fi",
    benRefreshments: "రిఫ్రెష్‌మెంట్స్",
    benBonus: "పూర్తి బోనస్",
    diffBudgets: "వేరు వేరు ట్యూటర్ బడ్జెట్లు",
    diffBudgetsSub: "ప్రతి ట్యూటర్‌కు వేరు మొత్తం",
    tutorPrefix: "ట్యూటర్",
    done: "పూర్తయింది",
    viewEst: "అంచనా రేటు చూడండి",
    hideEst: "అంచనా దాచండి",
    estHourly: "సుమారు గంటకు",
    estPerClass: "సుమారు క్లాస్‌కు",
  },
  hi: {
    stepLabel: "चरण 6 / 8",
    heading: "आप कितना भुगतान कर सकते हैं?",
    fixedTitle: "तय राशि",
    fixedSub: "राशि पहले से तय है",
    rangeTitle: "बजट सीमा",
    rangeSub: "न्यूनतम – अधिकतम के बीच",
    negotiableTitle: "बातचीत से तय करें",
    negotiableSub: "ट्यूटर से बात करके तय करें",
    afterDemoTitle: "डेमो के बाद तय करें",
    afterDemoSub: "ट्रायल क्लास के बाद तय",
    amountLabel: "राशि (₹)",
    minLabel: "न्यूनतम (₹)",
    maxLabel: "अधिकतम (₹)",
    amountPlaceholder: "जैसे 5000",
    rangeErr: "अधिकतम राशि न्यूनतम से कम नहीं होनी चाहिए।",
    unitLabel: "भुगतान इकाई",
    unitSession: "प्रति क्लास",
    unitHour: "प्रति घंटा",
    unitWeek: "प्रति सप्ताह",
    unitMonth: "प्रति माह",
    unitCourse: "पूरा कोर्स",
    allocTitle: "यह राशि किसके लिए है?",
    allocTotal: "सभी के लिए कुल",
    allocStudent: "प्रत्येक छात्र",
    allocTutor: "प्रत्येक ट्यूटर",
    freqTitle: "भुगतान कब करेंगे?",
    freqSession: "हर क्लास के बाद",
    freqWeekly: "साप्ताहिक",
    freqMonthly: "हर महीने",
    freqAdvance: "पहले से",
    freqCompletion: "पूरा होने पर",
    freqDiscuss: "ट्यूटर से तय करें",
    benefitsTitle: "अतिरिक्त सुविधाएँ",
    optionalTag: "वैकल्पिक",
    benTravel: "यात्रा भत्ता",
    benWifi: "इंटरनेट / वाई-फाई",
    benRefreshments: "जलपान",
    benBonus: "पूर्णता बोनस",
    diffBudgets: "अलग-अलग ट्यूटर बजट",
    diffBudgetsSub: "हर ट्यूटर के लिए अलग राशि",
    tutorPrefix: "ट्यूटर",
    done: "हो गया",
    viewEst: "अनुमानित दर देखें",
    hideEst: "अनुमान छिपाएं",
    estHourly: "लगभग प्रति घंटा",
    estPerClass: "लगभग प्रति क्लास",
  },
};

export function SchoolBudgetScreen({ onBack, onNext }: Props) {
  const { language, strings } = usePostJobStrings();
  const responsive = usePostJobResponsive();
  const copy = COPY[language] ?? COPY.en;

  const draft = useJobDraftStore((s) => s.draft);
  const mode = useJobDraftStore((s) => s.mode);
  const setCompensation = useJobDraftStore((s) => s.setCompensation);
  const setTeachingDetails = useJobDraftStore((s) => s.setTeachingDetails);
  const setTutorArrangement = useJobDraftStore((s) => s.setTutorArrangement);

  const [freqOpen, setFreqOpen] = useState(false);
  const [benefitsOpen, setBenefitsOpen] = useState(false);
  const [showEstimate, setShowEstimate] = useState(false);
  const [overrideModalOpen, setOverrideModalOpen] = useState(false);

  const comp = draft.compensation;
  const isSelected = draft.compensationSelected === true || mode !== "create";

  const [fixedText, setFixedText] = useState(
    comp.type === "fixed" && comp.amountPaise > 0 ? String(Math.round(comp.amountPaise / 100)) : "",
  );
  const [minText, setMinText] = useState(
    comp.type === "range" && comp.minPaise > 0 ? String(Math.round(comp.minPaise / 100)) : "",
  );
  const [maxText, setMaxText] = useState(
    comp.type === "range" && comp.maxPaise > 0 ? String(Math.round(comp.maxPaise / 100)) : "",
  );

  const subcategoryLabel = useMemo(() => {
    const sub = SUBCATEGORY_BY_ID.get(draft.subcategoryId);
    return sub ? getLocalizedText(sub.name, language) : "School tuition";
  }, [draft.subcategoryId, language]);

  const totalStudents = draft.requirementGroups.reduce((sum, g) => sum + (g.studentCount || 1), 0);
  const totalTutors = draft.tutorArrangement.totalTutorsNeeded || 1;
  const showAllocation = totalStudents > 1 || totalTutors > 1;
  const hasMultipleTutors = draft.tutorArrangement.assignments.length > 1;

  const defaultUnitForSchedule: CompensationUnit =
    draft.schedule.durationType === "one_time" ? "per_session" : "per_month";

  const handleSelectBudgetType = (nextType: BudgetType) => {
    triggerSmoothLayoutTransition();
    const unit = comp.unit || defaultUnitForSchedule;
    const freq: PayoutFrequency = comp.payoutFrequency || "monthly";
    const alloc: CompensationAllocation = comp.allocation || "total";

    if (nextType === "fixed") {
      const rupees = Number(fixedText.replace(/[^0-9]/g, ""));
      const paise = Number.isFinite(rupees) && rupees >= 10 ? rupees * 100 : 0;
      setCompensation({
        type: "fixed",
        amountPaise: paise || 1000,
        unit,
        allocation: alloc,
        payoutFrequency: freq,
      });
    } else if (nextType === "range") {
      const minR = Number(minText.replace(/[^0-9]/g, ""));
      const maxR = Number(maxText.replace(/[^0-9]/g, ""));
      const minP = Number.isFinite(minR) && minR >= 10 ? minR * 100 : 1000;
      const maxP = Number.isFinite(maxR) && maxR >= 10 ? maxR * 100 : Math.max(minP, 1000);
      setCompensation({
        type: "range",
        minPaise: minP,
        maxPaise: maxP,
        unit,
        allocation: alloc,
        payoutFrequency: freq,
      });
    } else if (nextType === "negotiable") {
      setCompensation({
        type: "negotiable",
        unit,
        allocation: alloc,
        payoutFrequency: freq === "monthly" ? "discuss" : freq,
      });
    } else {
      setCompensation({
        type: "after_demo",
        unit,
        allocation: alloc,
        payoutFrequency: freq === "monthly" ? "discuss" : freq,
      });
    }
  };

  const handleFixedAmountChange = (txt: string) => {
    const clean = txt.replace(/[^0-9]/g, "");
    setFixedText(clean);
    const num = Number(clean);
    if (Number.isFinite(num) && num >= 10) {
      setCompensation({
        type: "fixed",
        amountPaise: Math.min(100000000, num * 100),
        unit: comp.unit,
        allocation: comp.allocation,
        payoutFrequency: comp.payoutFrequency,
      });
    }
  };

  const handleRangeChange = (which: "min" | "max", txt: string) => {
    const clean = txt.replace(/[^0-9]/g, "");
    const nextMinStr = which === "min" ? clean : minText;
    const nextMaxStr = which === "max" ? clean : maxText;
    if (which === "min") setMinText(clean);
    else setMaxText(clean);

    const minNum = Number(nextMinStr);
    const maxNum = Number(nextMaxStr);
    if (Number.isFinite(minNum) && Number.isFinite(maxNum) && minNum >= 10 && maxNum >= minNum) {
      setCompensation({
        type: "range",
        minPaise: Math.min(100000000, minNum * 100),
        maxPaise: Math.min(100000000, maxNum * 100),
        unit: comp.unit,
        allocation: comp.allocation,
        payoutFrequency: comp.payoutFrequency,
      });
    }
  };

  const updateSharedCompField = (patch: {
    unit?: CompensationUnit;
    allocation?: CompensationAllocation;
    payoutFrequency?: PayoutFrequency;
  }) => {
    setCompensation({ ...comp, ...patch } as CompensationSpec);
  };

  const fixedNum = Number(fixedText);
  const minNum = Number(minText);
  const maxNum = Number(maxText);
  const rangeOrderError =
    comp.type === "range" &&
    minText.length > 0 &&
    maxText.length > 0 &&
    maxNum < minNum;

  const isStage6Valid = useMemo(() => {
    if (!isSelected) return false;
    if (comp.type === "fixed") return Number.isFinite(fixedNum) && fixedNum >= 10;
    if (comp.type === "range") {
      return (
        Number.isFinite(minNum) &&
        Number.isFinite(maxNum) &&
        minNum >= 10 &&
        maxNum >= minNum
      );
    }
    return true;
  }, [isSelected, comp.type, fixedNum, minNum, maxNum]);

  const unitOptions: { id: CompensationUnit; label: string }[] = [
    { id: "per_session", label: copy.unitSession },
    { id: "per_hour", label: copy.unitHour },
    { id: "per_week", label: copy.unitWeek },
    { id: "per_month", label: copy.unitMonth },
    ...(draft.schedule.durationType === "short_term"
      ? [{ id: "per_course" as CompensationUnit, label: copy.unitCourse }]
      : []),
  ];

  const freqOptions: { id: PayoutFrequency; label: string }[] = [
    { id: "per_class", label: copy.freqSession },
    { id: "weekly", label: copy.freqWeekly },
    { id: "monthly", label: copy.freqMonthly },
    { id: "in_advance", label: copy.freqAdvance },
    { id: "after_completion", label: copy.freqCompletion },
    { id: "discuss", label: copy.freqDiscuss },
  ];

  const benefitOptions = [
    ...(draft.teachingMode !== "online"
      ? [{ id: "travel_allowance", label: copy.benTravel }]
      : []),
    { id: "wifi", label: copy.benWifi },
    { id: "refreshments", label: copy.benRefreshments },
    { id: "completion_bonus", label: copy.benBonus },
  ];

  const selectedBenefits = draft.compensationBenefits ?? [];
  const toggleBenefit = (id: string) => {
    const exists = selectedBenefits.includes(id);
    const next = exists
      ? selectedBenefits.filter((b) => b !== id)
      : [...selectedBenefits, id];
    setTeachingDetails({ compensationBenefits: next });
  };

  // Optional estimated hourly/per-class equivalent when schedule & monthly amount are concrete
  const estimateData = useMemo(() => {
    if (comp.type !== "fixed" || !fixedNum || fixedNum < 10) return null;
    if (comp.unit !== "per_month" || draft.schedule.durationType === "one_time") return null;
    const mins =
      draft.schedule.durationMinutes !== undefined
        ? draft.schedule.durationMinutes
        : Math.round((draft.schedule.hoursPerSession || 1) * 60);
    if (!mins) return null;
    const classesPerWeek =
      draft.schedule.daysMode === "flexible"
        ? draft.schedule.sessionsPerWeek
        : draft.schedule.daysOfWeek.length;
    if (!classesPerWeek) return null;
    const approxMonthlyClasses = (classesPerWeek * 52) / 12;
    const approxMonthlyHours = (approxMonthlyClasses * mins) / 60;
    if (!approxMonthlyClasses || !approxMonthlyHours) return null;
    return {
      perClass: Math.round(fixedNum / approxMonthlyClasses),
      perHour: Math.round(fixedNum / approxMonthlyHours),
    };
  }, [comp.type, comp.unit, fixedNum, draft.schedule]);

  const currentFreqLabel =
    freqOptions.find((f) => f.id === comp.payoutFrequency)?.label ?? copy.freqMonthly;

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

        {/* Four Budget Type Cards */}
        <View style={styles.grid2}>
          {(
            [
              { id: "fixed", title: copy.fixedTitle, sub: copy.fixedSub, icon: "pricetag-outline" },
              { id: "range", title: copy.rangeTitle, sub: copy.rangeSub, icon: "swap-horizontal-outline" },
              { id: "negotiable", title: copy.negotiableTitle, sub: copy.negotiableSub, icon: "chatbubbles-outline" },
              { id: "after_demo", title: copy.afterDemoTitle, sub: copy.afterDemoSub, icon: "play-circle-outline" },
            ] as const
          ).map((opt) => {
            const selected = isSelected && comp.type === opt.id;
            return (
              <AnimatedPressable
                key={opt.id}
                onPress={() => handleSelectBudgetType(opt.id)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                scaleTo={0.98}
                style={[styles.typeCard, { width: responsive.twoColWidth }, selected && styles.typeCardSelected]}
              >
                <View style={styles.typeTopRow}>
                  <Ionicons
                    name={opt.icon}
                    size={20}
                    color={selected ? POST_JOB_COLORS.primary : POST_JOB_COLORS.textSecondary}
                  />
                  <View style={[styles.checkCircle, selected && styles.checkCircleSelected]}>
                    {selected ? <Ionicons name="checkmark" size={13} color="#FFFFFF" /> : null}
                  </View>
                </View>
                <Text style={[styles.typeTitle, selected && styles.typeTitleSelected]}>
                  {opt.title}
                </Text>
                <Text style={styles.typeSub} numberOfLines={2}>
                  {opt.sub}
                </Text>
              </AnimatedPressable>
            );
          })}
        </View>

        {/* Amount & Unit Card for Fixed / Range */}
        {isSelected && (comp.type === "fixed" || comp.type === "range") ? (
          <View style={styles.card}>
            {comp.type === "fixed" ? (
              <View style={styles.inputGroup}>
                <Text style={styles.fieldLabel}>{copy.amountLabel}</Text>
                <View style={styles.rupeeBox}>
                  <Text style={styles.rupeeSymbol}>₹</Text>
                  <TextInput
                    value={fixedText}
                    onChangeText={handleFixedAmountChange}
                    placeholder={copy.amountPlaceholder}
                    placeholderTextColor={POST_JOB_COLORS.textMuted}
                    keyboardType="number-pad"
                    maxLength={7}
                    style={styles.amountInput}
                  />
                </View>
              </View>
            ) : (
              <View style={styles.rangeRow}>
                <View style={[styles.inputGroup, styles.flex1]}>
                  <Text style={styles.fieldLabel}>{copy.minLabel}</Text>
                  <View style={styles.rupeeBox}>
                    <Text style={styles.rupeeSymbol}>₹</Text>
                    <TextInput
                      value={minText}
                      onChangeText={(t) => handleRangeChange("min", t)}
                      placeholder="4000"
                      placeholderTextColor={POST_JOB_COLORS.textMuted}
                      keyboardType="number-pad"
                      maxLength={7}
                      style={styles.amountInput}
                    />
                  </View>
                </View>
                <View style={[styles.inputGroup, styles.flex1]}>
                  <Text style={styles.fieldLabel}>{copy.maxLabel}</Text>
                  <View style={styles.rupeeBox}>
                    <Text style={styles.rupeeSymbol}>₹</Text>
                    <TextInput
                      value={maxText}
                      onChangeText={(t) => handleRangeChange("max", t)}
                      placeholder="6000"
                      placeholderTextColor={POST_JOB_COLORS.textMuted}
                      keyboardType="number-pad"
                      maxLength={7}
                      style={styles.amountInput}
                    />
                  </View>
                </View>
              </View>
            )}

            {rangeOrderError ? <Text style={styles.errText}>{copy.rangeErr}</Text> : null}

            <Text style={styles.fieldLabel}>{copy.unitLabel}</Text>
            <View style={styles.chipWrap}>
              {unitOptions.map((u) => {
                const selected = comp.unit === u.id;
                return (
                  <Pressable
                    key={u.id}
                    onPress={() => updateSharedCompField({ unit: u.id })}
                    style={[styles.chip, selected && styles.chipSelected]}
                  >
                    <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                      {u.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {estimateData ? (
              <View style={styles.estWrap}>
                <Pressable
                  onPress={() => setShowEstimate((p) => !p)}
                  style={styles.estToggle}
                >
                  <Ionicons name="calculator-outline" size={16} color={POST_JOB_COLORS.primary} />
                  <Text style={styles.estToggleText}>
                    {showEstimate ? copy.hideEst : copy.viewEst}
                  </Text>
                </Pressable>
                {showEstimate ? (
                  <View style={styles.estRow}>
                    <Text style={styles.estVal}>
                      {copy.estHourly}: ₹{estimateData.perHour}
                    </Text>
                    <Text style={styles.estVal}>
                      {copy.estPerClass}: ₹{estimateData.perClass}
                    </Text>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Conditional Budget Allocation for multiple students or tutors */}
        {isSelected && showAllocation && (comp.type === "fixed" || comp.type === "range") ? (
          <View style={styles.card}>
            <Text style={styles.fieldLabel}>{copy.allocTitle}</Text>
            <View style={styles.chipWrap}>
              {(
                [
                  { id: "total", label: copy.allocTotal },
                  ...(totalStudents > 1 ? [{ id: "per_student", label: copy.allocStudent }] : []),
                  ...(totalTutors > 1 ? [{ id: "per_tutor", label: copy.allocTutor }] : []),
                ] as const
              ).map((a) => {
                const selected = comp.allocation === a.id;
                return (
                  <Pressable
                    key={a.id}
                    onPress={() => updateSharedCompField({ allocation: a.id as CompensationAllocation })}
                    style={[styles.chip, selected && styles.chipSelected]}
                  >
                    <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                      {a.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* Payment Frequency Accordion */}
        {isSelected ? (
          <View style={[styles.card, freqOpen && styles.cardActive]}>
            <Pressable
              onPress={() => {
                triggerSmoothLayoutTransition();
                setFreqOpen((p) => !p);
              }}
              style={styles.accordionHeader}
            >
              <View style={styles.iconBadge}>
                <Ionicons name="calendar-clear-outline" size={18} color={POST_JOB_COLORS.primary} />
              </View>
              <View style={styles.flex1}>
                <Text style={styles.cardTitle}>{copy.freqTitle}</Text>
                <Text style={styles.cardSub}>{currentFreqLabel}</Text>
              </View>
              <SmoothChevron expanded={freqOpen} />
            </Pressable>

            <SmoothAccordion expanded={freqOpen}>
              <View style={styles.chipWrap}>
                {freqOptions.map((f) => {
                  const selected = comp.payoutFrequency === f.id;
                  return (
                    <Pressable
                      key={f.id}
                      onPress={() => updateSharedCompField({ payoutFrequency: f.id })}
                      style={[styles.chip, selected && styles.chipSelected]}
                    >
                      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                        {f.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </SmoothAccordion>
          </View>
        ) : null}

        {/* Optional Extra Benefits Accordion */}
        {isSelected ? (
          <View style={[styles.card, benefitsOpen && styles.cardActive]}>
            <Pressable
              onPress={() => {
                triggerSmoothLayoutTransition();
                setBenefitsOpen((p) => !p);
              }}
              style={styles.accordionHeader}
            >
              <View style={styles.iconBadge}>
                <Ionicons name="gift-outline" size={18} color={POST_JOB_COLORS.primary} />
              </View>
              <View style={styles.flex1}>
                <Text style={styles.cardTitle}>{copy.benefitsTitle}</Text>
                <Text style={styles.cardSub}>
                  {selectedBenefits.length > 0
                    ? `${selectedBenefits.length} selected`
                    : copy.optionalTag}
                </Text>
              </View>
              <SmoothChevron expanded={benefitsOpen} />
            </Pressable>

            <SmoothAccordion expanded={benefitsOpen}>
              <View style={styles.chipWrap}>
                {benefitOptions.map((b) => {
                  const selected = selectedBenefits.includes(b.id);
                  return (
                    <Pressable
                      key={b.id}
                      onPress={() => toggleBenefit(b.id)}
                      style={[styles.chip, selected && styles.chipSelected]}
                    >
                      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                        {b.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </SmoothAccordion>
          </View>
        ) : null}

        {/* Conditional Individual Tutor Budgets */}
        {isSelected && hasMultipleTutors ? (
          <AnimatedPressable
            onPress={() => setOverrideModalOpen(true)}
            scaleTo={0.98}
            style={styles.overrideBtn}
          >
            <View style={styles.iconBadge}>
              <Ionicons name="git-branch-outline" size={18} color={POST_JOB_COLORS.primary} />
            </View>
            <View style={styles.flex1}>
              <Text style={styles.overrideTitle}>{copy.diffBudgets}</Text>
              <Text style={styles.overrideSub} numberOfLines={1}>
                {copy.diffBudgetsSub}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={POST_JOB_COLORS.primary} />
          </AnimatedPressable>
        ) : null}
      </ScrollView>

      <StickyFooter
        primaryLabel={strings.header.nextLabel}
        onPrimaryPress={onNext}
        secondaryLabel={strings.header.backLabel}
        onSecondaryPress={onBack}
        disabled={!isStage6Valid}
      />

      {/* Individual Tutor Budget Modal */}
      <Modal
        visible={overrideModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setOverrideModalOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.sheetCard}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{copy.diffBudgets}</Text>
              <Pressable onPress={() => setOverrideModalOpen(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={POST_JOB_COLORS.textSecondary} />
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: responsive.sheetScrollMaxHeight }} contentContainerStyle={styles.sheetScrollContent}>
              {draft.tutorArrangement.assignments.map((assign, idx) => {
                const ov = assign.compensationOverride;
                const val =
                  ov && ov.type === "fixed" && ov.amountPaise > 0
                    ? String(Math.round(ov.amountPaise / 100))
                    : "";
                return (
                  <View key={assign.id} style={styles.assignBox}>
                    <Text style={styles.assignTitle}>
                      {copy.tutorPrefix} {idx + 1}
                    </Text>
                    <View style={styles.rupeeBox}>
                      <Text style={styles.rupeeSymbol}>₹</Text>
                      <TextInput
                        value={val}
                        onChangeText={(txt) => {
                          const num = Number(txt.replace(/[^0-9]/g, ""));
                          const nextAssignments = draft.tutorArrangement.assignments.map((a, i) =>
                            i === idx
                              ? {
                                  ...a,
                                  compensationOverride:
                                    Number.isFinite(num) && num >= 10
                                      ? ({
                                          type: "fixed",
                                          amountPaise: num * 100,
                                          unit: comp.unit,
                                          allocation: "per_tutor",
                                          payoutFrequency: comp.payoutFrequency,
                                        } as CompensationSpec)
                                      : undefined,
                                }
                              : a,
                          );
                          setTutorArrangement({ assignments: nextAssignments });
                        }}
                        placeholder={copy.amountPlaceholder}
                        placeholderTextColor={POST_JOB_COLORS.textMuted}
                        keyboardType="number-pad"
                        maxLength={7}
                        style={styles.amountInput}
                      />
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
  grid2: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  typeCard: {
    width: "48.3%",
    backgroundColor: POST_JOB_COLORS.surface,
    borderRadius: POST_JOB_LAYOUT.cardRadius,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    padding: 13,
    gap: 6,
    minHeight: 104,
    ...POST_JOB_SHADOWS.card,
  },
  typeCardSelected: {
    borderColor: POST_JOB_COLORS.primary,
    backgroundColor: POST_JOB_COLORS.primaryLight,
  },
  typeTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  checkCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: POST_JOB_COLORS.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  checkCircleSelected: {
    borderColor: POST_JOB_COLORS.primary,
    backgroundColor: POST_JOB_COLORS.primary,
  },
  typeTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
    marginTop: 2,
  },
  typeTitleSelected: {
    color: POST_JOB_COLORS.primaryDark,
  },
  typeSub: {
    fontSize: 12.5,
    color: POST_JOB_COLORS.textSecondary,
    lineHeight: 17,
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
  inputGroup: {
    gap: 6,
  },
  rangeRow: {
    flexDirection: "row",
    gap: 10,
  },
  flex1: {
    flex: 1,
    minWidth: 0,
  },
  fieldLabel: {
    fontSize: 13.5,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
  },
  rupeeBox: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 50,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.borderStrong,
    backgroundColor: POST_JOB_COLORS.background,
    paddingHorizontal: 12,
    gap: 6,
  },
  rupeeSymbol: {
    fontSize: 20,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
  },
  amountInput: {
    flex: 1,
    fontSize: 20,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
    paddingVertical: 8,
  },
  errText: {
    fontSize: 12.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.error,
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
  chipSelected: {
    borderColor: POST_JOB_COLORS.primaryDeep,
    backgroundColor: POST_JOB_COLORS.primaryDark,
  },
  chipText: {
    fontSize: 13.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.textPrimary,
  },
  chipTextSelected: {
    color: POST_JOB_COLORS.white,
    fontWeight: "700",
  },
  estWrap: {
    gap: 6,
    paddingTop: 2,
  },
  estToggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  estToggleText: {
    fontSize: 13,
    fontWeight: "600",
    color: POST_JOB_COLORS.primary,
  },
  estRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: POST_JOB_COLORS.primaryLight,
  },
  estVal: {
    fontSize: 13,
    fontWeight: "700",
    color: POST_JOB_COLORS.primaryDark,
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
