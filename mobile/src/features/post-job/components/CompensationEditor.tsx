import React from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type {
  CompensationAllocation,
  CompensationSpec,
  CompensationUnit,
  PayoutFrequency,
  SupportedLanguage,
} from "@bulao/domain";
import { usePostJobStrings } from "../../../i18n";
import { POST_JOB_COLORS } from "../tokens";
import { AnimatedPressable } from "./AnimatedPressable";
import { SelectionChip } from "./SelectionChip";

type Props = {
  compensation: CompensationSpec;
  language: SupportedLanguage;
  onChange: (comp: CompensationSpec) => void;
};

const QUICK_AMOUNTS_RUPEES = [2000, 3000, 5000, 8000, 12000];

const RATE_UNITS: ReadonlyArray<{ id: CompensationUnit; label: { en: string; te: string; hi: string } }> = [
  { id: "per_month", label: { en: "Month", te: "నెలకు", hi: "माह" } },
  { id: "per_hour", label: { en: "Hour", te: "గంటకు", hi: "घंटा" } },
  { id: "per_session", label: { en: "Class", te: "క్లాస్", hi: "क्लास" } },
  { id: "per_week", label: { en: "Week", te: "వారానికి", hi: "सप्ताह" } },
  { id: "per_course", label: { en: "Course", te: "కోర్సు", hi: "पूरा कोर्स" } },
];

const ALLOCATIONS: ReadonlyArray<{
  id: CompensationAllocation;
  label: { en: string; te: string; hi: string };
}> = [
  { id: "total", label: { en: "Total budget", te: "మొత్తం బడ్జెట్", hi: "कुल बजट" } },
  { id: "per_student", label: { en: "Per student", te: "ఒక్కో విద్యార్థికి", hi: "प्रति छात्र" } },
  { id: "per_tutor", label: { en: "Per tutor", te: "ఒక్కో టీచర్‌కు", hi: "प्रति शिक्षक" } },
  { id: "per_subject", label: { en: "Per subject", te: "ఒక్కో సబ్జెక్ట్‌కు", hi: "प्रति विषय" } },
];

const PAYOUTS: ReadonlyArray<{
  id: PayoutFrequency;
  label: { en: string; te: string; hi: string };
}> = [
  { id: "monthly", label: { en: "Monthly", te: "నెలవారీ", hi: "मासिक" } },
  { id: "weekly", label: { en: "Weekly", te: "వారానికి", hi: "साप्ताहिक" } },
  { id: "per_class", label: { en: "Each class", te: "ప్రతి క్లాస్", hi: "हर क्लास" } },
  { id: "milestone", label: { en: "Milestone", te: "దశలవారీ", hi: "चरणबद्ध" } },
];

function parseRupeesToPaise(raw: string): number {
  const digits = raw.replace(/[^0-9]/g, "");
  if (!digits) return 0;
  return Math.min(100000000, Number(digits) * 100);
}

export function CompensationEditor({ compensation, language, onChange }: Props) {
  const { strings } = usePostJobStrings();

  const switchMode = (type: CompensationSpec["type"]) => {
    const baseUnit = compensation.unit;
    const baseAlloc = compensation.allocation;
    const basePayout = compensation.payoutFrequency;
    if (type === "fixed") {
      onChange({
        type: "fixed",
        amountPaise:
          compensation.type === "fixed"
            ? compensation.amountPaise
            : compensation.type === "range"
              ? compensation.minPaise
              : 400000,
        unit: baseUnit,
        allocation: baseAlloc,
        payoutFrequency: basePayout,
      });
    } else if (type === "range") {
      onChange({
        type: "range",
        minPaise: compensation.type === "fixed" ? compensation.amountPaise : 300000,
        maxPaise: compensation.type === "fixed" ? Math.round(compensation.amountPaise * 1.4) : 600000,
        unit: baseUnit,
        allocation: baseAlloc,
        payoutFrequency: basePayout,
      });
    } else if (type === "after_demo") {
      onChange({
        type: "after_demo",
        unit: baseUnit,
        allocation: baseAlloc,
        payoutFrequency: basePayout,
      });
    } else {
      onChange({
        type: "negotiable",
        unit: baseUnit,
        allocation: baseAlloc,
        payoutFrequency: basePayout,
      });
    }
  };

  const budgetModes: ReadonlyArray<{
    id: CompensationSpec["type"];
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
  }> = [
    { id: "range", label: strings.stage3.budgetRange, icon: "swap-horizontal-outline" },
    { id: "fixed", label: strings.stage3.budgetFixed, icon: "pricetag-outline" },
    { id: "after_demo", label: strings.stage3.budgetAfterDemo, icon: "play-circle-outline" },
    { id: "negotiable", label: strings.stage3.budgetNegotiable, icon: "chatbubbles-outline" },
  ];

  return (
    <View style={styles.wrap}>
      <Text style={styles.fieldLabel}>{strings.stage3.budgetTypeLabel}</Text>
      <View style={styles.modeGrid}>
        {budgetModes.map((m) => {
          const selected = compensation.type === m.id;
          return (
            <AnimatedPressable
              key={m.id}
              onPress={() => switchMode(m.id)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              scaleTo={0.96}
              style={[styles.modeCard, selected && styles.modeCardSelected]}
            >
              <Ionicons
                name={m.icon}
                size={18}
                color={selected ? POST_JOB_COLORS.primary : POST_JOB_COLORS.textSecondary}
              />
              <Text style={[styles.modeTitle, selected && styles.modeTitleSelected]} numberOfLines={2}>
                {m.label}
              </Text>
            </AnimatedPressable>
          );
        })}
      </View>

      {compensation.type === "fixed" ? (
        <View style={styles.amountBlock}>
          <Text style={styles.fieldLabel}>{strings.stage3.amountRupeesLabel}</Text>
          <View style={styles.currencyInputWrap}>
            <Text style={styles.currencyPrefix}>₹</Text>
            <TextInput
              value={compensation.amountPaise > 0 ? String(Math.round(compensation.amountPaise / 100)) : ""}
              onChangeText={(txt) => {
                const paise = parseRupeesToPaise(txt);
                onChange({ ...compensation, amountPaise: Math.max(1000, paise) });
              }}
              keyboardType="number-pad"
              placeholder="4000"
              placeholderTextColor={POST_JOB_COLORS.textMuted}
              style={styles.currencyInput}
            />
          </View>
          <View style={styles.chipRow}>
            {QUICK_AMOUNTS_RUPEES.map((amt) => (
              <SelectionChip
                key={amt}
                label={`₹${amt.toLocaleString("en-IN")}`}
                selected={compensation.amountPaise === amt * 100}
                onPress={() => onChange({ ...compensation, amountPaise: amt * 100 })}
              />
            ))}
          </View>
        </View>
      ) : null}

      {compensation.type === "range" ? (
        <View style={styles.rangeRow}>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={styles.fieldLabel}>{strings.stage3.minRupeesLabel}</Text>
            <View style={styles.currencyInputWrap}>
              <Text style={styles.currencyPrefix}>₹</Text>
              <TextInput
                value={compensation.minPaise > 0 ? String(Math.round(compensation.minPaise / 100)) : ""}
                onChangeText={(txt) => {
                  const paise = parseRupeesToPaise(txt);
                  onChange({ ...compensation, minPaise: Math.max(1000, paise) });
                }}
                keyboardType="number-pad"
                placeholder="3000"
                style={styles.currencyInput}
              />
            </View>
          </View>
          <View style={styles.rangeDash}>
            <Text style={styles.rangeDashText}>—</Text>
          </View>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={styles.fieldLabel}>{strings.stage3.maxRupeesLabel}</Text>
            <View style={styles.currencyInputWrap}>
              <Text style={styles.currencyPrefix}>₹</Text>
              <TextInput
                value={compensation.maxPaise > 0 ? String(Math.round(compensation.maxPaise / 100)) : ""}
                onChangeText={(txt) => {
                  const paise = parseRupeesToPaise(txt);
                  onChange({ ...compensation, maxPaise: Math.max(1000, paise) });
                }}
                keyboardType="number-pad"
                placeholder="5000"
                style={styles.currencyInput}
              />
            </View>
          </View>
        </View>
      ) : null}

      <Text style={styles.fieldLabel}>{strings.stage3.rateUnitLabel}</Text>
      <View style={styles.chipRow}>
        {RATE_UNITS.map((u) => (
          <SelectionChip
            key={u.id}
            label={u.label[language] || u.label.en}
            selected={compensation.unit === u.id}
            onPress={() => onChange({ ...compensation, unit: u.id })}
          />
        ))}
      </View>

      <Text style={styles.fieldLabel}>{strings.stage3.allocationLabel}</Text>
      <View style={styles.chipRow}>
        {ALLOCATIONS.map((a) => (
          <SelectionChip
            key={a.id}
            label={a.label[language] || a.label.en}
            selected={compensation.allocation === a.id}
            onPress={() => onChange({ ...compensation, allocation: a.id })}
          />
        ))}
      </View>

      <Text style={styles.fieldLabel}>{strings.stage3.payoutFrequencyLabel}</Text>
      <View style={styles.chipRow}>
        {PAYOUTS.map((p) => (
          <SelectionChip
            key={p.id}
            label={p.label[language] || p.label.en}
            selected={compensation.payoutFrequency === p.id}
            onPress={() => onChange({ ...compensation, payoutFrequency: p.id })}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 12,
  },
  fieldLabel: {
    fontSize: 14.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.textPrimary,
    marginTop: 2,
  },
  modeGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  modeCard: {
    width: "48.5%",
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surfaceSubtle,
    padding: 12,
    gap: 6,
    minHeight: 74,
    justifyContent: "center",
  },
  modeCardSelected: {
    borderColor: POST_JOB_COLORS.primary,
    backgroundColor: POST_JOB_COLORS.primaryLight,
    borderWidth: 2,
  },
  modeTitle: {
    fontSize: 14,
    fontWeight: "600",
    color: POST_JOB_COLORS.textPrimary,
  },
  modeTitleSelected: {
    color: POST_JOB_COLORS.primaryDeep,
    fontWeight: "700",
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  amountBlock: {
    gap: 10,
  },
  rangeRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
  },
  rangeDash: {
    height: 52,
    justifyContent: "center",
    paddingHorizontal: 2,
  },
  rangeDashText: {
    fontSize: 18,
    fontWeight: "700",
    color: POST_JOB_COLORS.textMuted,
  },
  currencyInputWrap: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 52,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: POST_JOB_COLORS.borderStrong,
    backgroundColor: POST_JOB_COLORS.surface,
    paddingHorizontal: 14,
    gap: 6,
  },
  currencyPrefix: {
    fontSize: 19,
    fontWeight: "700",
    color: POST_JOB_COLORS.primary,
  },
  currencyInput: {
    flex: 1,
    fontSize: 19,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
    paddingVertical: 10,
  },
});
