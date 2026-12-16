import React from "react";
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import {
  OPTION_LISTS,
  getLocalizedText,
  type DemoArrangement,
  type SupportedLanguage,
} from "@bulao/domain";
import { usePostJobStrings } from "../../../i18n";
import { POST_JOB_COLORS } from "../tokens";
import { triggerSmoothLayoutTransition } from "./AnimatedPressable";
import { SelectionChip } from "./SelectionChip";

type Props = {
  demo: DemoArrangement;
  language: SupportedLanguage;
  onChange: (patch: Partial<DemoArrangement>) => void;
};

const DEMO_DURATIONS = [30, 45, 60];

export function DemoEditor({ demo, language, onChange }: Props) {
  const { strings } = usePostJobStrings();

  return (
    <View style={styles.wrap}>
      <View style={[styles.toggleCard, demo.offered && styles.toggleCardActive]}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.toggleLabel}>{strings.stage3.offerDemoToggle}</Text>
          <Text style={styles.toggleHint}>
            {language === "te"
              ? "డెమో క్లాస్ ఫీజు & సమయం విడిగా నిర్ణయించబడుతుంది"
              : language === "hi"
                ? "डेमो क्लास का शुल्क और समय अलग से तय होता है"
                : "Demo fee & expectations stay transparent before hiring"}
          </Text>
        </View>
        <Switch
          value={demo.offered}
          onValueChange={(offered) => {
            triggerSmoothLayoutTransition();
            onChange({ offered });
          }}
          trackColor={{ false: POST_JOB_COLORS.border, true: POST_JOB_COLORS.primaryBorder }}
          thumbColor={demo.offered ? POST_JOB_COLORS.primary : "#F1F5F9"}
          accessibilityLabel={strings.stage3.offerDemoToggle}
        />
      </View>

      {demo.offered ? (
        <View style={styles.detailsStack}>
          <Text style={styles.fieldLabel}>{strings.stage3.demoFeeModeLabel}</Text>
          <View style={styles.chipRow}>
            <SelectionChip
              label={strings.stage3.demoFree}
              selected={demo.feeMode === "free"}
              onPress={() => onChange({ feeMode: "free", feePaise: 0 })}
            />
            <SelectionChip
              label={strings.stage3.demoPaid}
              selected={demo.feeMode === "paid"}
              onPress={() =>
                onChange({ feeMode: "paid", feePaise: Math.max(20000, demo.feePaise || 20000) })
              }
            />
            <SelectionChip
              label={strings.stage3.demoAdjustable}
              selected={demo.feeMode === "adjustable_if_hired"}
              onPress={() =>
                onChange({
                  feeMode: "adjustable_if_hired",
                  feePaise: Math.max(20000, demo.feePaise || 20000),
                })
              }
            />
          </View>

          {demo.feeMode !== "free" ? (
            <View style={{ gap: 6 }}>
              <Text style={styles.fieldLabel}>{strings.stage3.demoFeeRupeesLabel}</Text>
              <View style={styles.currencyBox}>
                <Text style={styles.currencyPrefix}>₹</Text>
                <TextInput
                  value={demo.feePaise > 0 ? String(Math.round(demo.feePaise / 100)) : ""}
                  onChangeText={(txt) => {
                    const digits = txt.replace(/[^0-9]/g, "");
                    const paise = digits ? Math.min(500000, Number(digits) * 100) : 0;
                    onChange({ feePaise: paise });
                  }}
                  keyboardType="number-pad"
                  placeholder="200"
                  style={styles.currencyInput}
                />
              </View>
            </View>
          ) : null}

          <Text style={styles.fieldLabel}>{strings.stage3.demoDurationLabel}</Text>
          <View style={styles.durationSegmentedRow}>
            {DEMO_DURATIONS.map((mins) => {
              const selected = demo.durationMinutes === mins;
              return (
                <Pressable
                  key={mins}
                  onPress={() => onChange({ durationMinutes: mins })}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  style={[styles.durationBtn, selected && styles.durationBtnSelected]}
                >
                  <Text style={[styles.durationText, selected && styles.durationTextSelected]}>
                    {mins} min
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.fieldLabel}>{strings.stage3.demoConditionsLabel}</Text>
          <View style={styles.chipRow}>
            {OPTION_LISTS.demoConditions.map((cond) => {
              const selected = demo.conditions.includes(cond.id);
              return (
                <SelectionChip
                  key={cond.id}
                  label={getLocalizedText(cond.label, language)}
                  selected={selected}
                  onPress={() =>
                    onChange({
                      conditions: selected
                        ? demo.conditions.filter((id) => id !== cond.id)
                        : [...demo.conditions, cond.id],
                    })
                  }
                />
              );
            })}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 12,
  },
  toggleCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 56,
    gap: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surfaceSubtle,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  toggleCardActive: {
    borderColor: POST_JOB_COLORS.primaryBorder,
    backgroundColor: POST_JOB_COLORS.primaryLight,
  },
  toggleLabel: {
    fontSize: 15,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
  },
  toggleHint: {
    fontSize: 12.5,
    color: POST_JOB_COLORS.textSecondary,
    lineHeight: 17,
  },
  detailsStack: {
    gap: 10,
  },
  fieldLabel: {
    fontSize: 14.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.textPrimary,
    marginTop: 2,
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  currencyBox: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 50,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: POST_JOB_COLORS.borderStrong,
    backgroundColor: POST_JOB_COLORS.surface,
    paddingHorizontal: 14,
    gap: 6,
  },
  currencyPrefix: {
    fontSize: 18,
    fontWeight: "700",
    color: POST_JOB_COLORS.primary,
  },
  currencyInput: {
    flex: 1,
    fontSize: 18,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
    paddingVertical: 8,
  },
  durationSegmentedRow: {
    flexDirection: "row",
    gap: 8,
  },
  durationBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  durationBtnSelected: {
    borderColor: POST_JOB_COLORS.primary,
    backgroundColor: POST_JOB_COLORS.primaryLight,
  },
  durationText: {
    fontSize: 14,
    fontWeight: "600",
    color: POST_JOB_COLORS.textSecondary,
  },
  durationTextSelected: {
    color: POST_JOB_COLORS.primaryDark,
    fontWeight: "700",
  },
});
