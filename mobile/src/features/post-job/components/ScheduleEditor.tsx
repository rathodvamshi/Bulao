import React from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { ClassSchedule, DayOfWeek, SupportedLanguage, TimeSlot } from "@bulao/domain";
import { usePostJobStrings } from "../../../i18n";
import { POST_JOB_COLORS } from "../tokens";
import { AnimatedPressable } from "./AnimatedPressable";
import { SelectionChip } from "./SelectionChip";

type Props = {
  schedule: ClassSchedule;
  language: SupportedLanguage;
  onChange: (patch: Partial<ClassSchedule>) => void;
};

const DAYS: ReadonlyArray<{ id: DayOfWeek; label: { en: string; te: string; hi: string } }> = [
  { id: "mon", label: { en: "Mon", te: "సోమ", hi: "सोम" } },
  { id: "tue", label: { en: "Tue", te: "మంగళ", hi: "मंगल" } },
  { id: "wed", label: { en: "Wed", te: "బుధ", hi: "बुध" } },
  { id: "thu", label: { en: "Thu", te: "గురు", hi: "गुरु" } },
  { id: "fri", label: { en: "Fri", te: "శుక్ర", hi: "शुक्र" } },
  { id: "sat", label: { en: "Sat", te: "శని", hi: "शनि" } },
  { id: "sun", label: { en: "Sun", te: "ఆది", hi: "रवि" } },
];

const WEEK_PRESETS: ReadonlyArray<{
  id: string;
  days: DayOfWeek[];
  label: { en: string; te: string; hi: string };
}> = [
  { id: "mon-fri", days: ["mon", "tue", "wed", "thu", "fri"], label: { en: "Mon–Fri", te: "సోమ–శుక్ర", hi: "सोम–शुक्र" } },
  { id: "mon-sat", days: ["mon", "tue", "wed", "thu", "fri", "sat"], label: { en: "Mon–Sat", te: "సోమ–శని", hi: "सोम–शनि" } },
  { id: "weekends", days: ["sat", "sun"], label: { en: "Weekends", te: "వారాంతం", hi: "वीकेंड" } },
];

const TIME_SLOTS: ReadonlyArray<{
  id: TimeSlot;
  icon: keyof typeof Ionicons.glyphMap;
  startTime: string;
  endTime: string;
  label: { en: string; te: string; hi: string };
  timeHint: string;
}> = [
  { id: "early_morning", icon: "sunny-outline", startTime: "06:30", endTime: "08:00", label: { en: "Early Morning", te: "తెల్లవారుజాము", hi: "प्रातःकाल" }, timeHint: "6–8 AM" },
  { id: "morning", icon: "partly-sunny-outline", startTime: "09:00", endTime: "11:00", label: { en: "Morning", te: "ఉదయం", hi: "सुबह" }, timeHint: "8–12 PM" },
  { id: "afternoon", icon: "cafe-outline", startTime: "14:00", endTime: "16:00", label: { en: "Afternoon", te: "మధ్యాహ్నం", hi: "दोपहर" }, timeHint: "12–4 PM" },
  { id: "evening", icon: "moon-outline", startTime: "17:00", endTime: "18:30", label: { en: "Evening", te: "సాయంత్రం", hi: "शाम" }, timeHint: "4–7 PM" },
  { id: "night", icon: "cloudy-night-outline", startTime: "19:30", endTime: "21:00", label: { en: "Late Evening", te: "రాత్రి", hi: "रात" }, timeHint: "7–9 PM" },
  { id: "flexible", icon: "time-outline", startTime: "17:00", endTime: "18:30", label: { en: "Flexible", te: "ఫ్లెక్సిబుల్", hi: "लचीला समय" }, timeHint: "Anytime" },
];

export function ScheduleEditor({ schedule, language, onChange }: Props) {
  const { strings } = usePostJobStrings();

  const matchesPreset = (days: DayOfWeek[]) =>
    days.length === schedule.daysOfWeek.length &&
    days.every((d) => schedule.daysOfWeek.includes(d));

  return (
    <View style={styles.wrap}>
      <Text style={styles.fieldLabel}>{strings.stage3.whenToStart}</Text>
      <View style={styles.chipRow}>
        {(
          [
            ["immediately", strings.stage3.startNow],
            ["this_week", strings.stage3.startThisWeek],
            ["specific_date", strings.stage3.startSpecificDate],
            ["flexible", strings.stage3.startFlexible],
          ] as const
        ).map(([id, label]) => (
          <SelectionChip
            key={id}
            label={label}
            selected={schedule.startPolicy === id}
            onPress={() => onChange({ startPolicy: id })}
          />
        ))}
      </View>

      {schedule.startPolicy === "specific_date" ? (
        <TextInput
          value={schedule.startDateIso ?? ""}
          onChangeText={(txt) => onChange({ startDateIso: txt })}
          placeholder={strings.stage3.startDatePlaceholder}
          placeholderTextColor={POST_JOB_COLORS.textMuted}
          maxLength={10}
          style={styles.dateInput}
        />
      ) : null}

      <Text style={styles.fieldLabel}>{strings.stage3.durationLabel}</Text>
      <View style={styles.chipRow}>
        {(
          [
            ["monthly", strings.stage3.durationMonthly],
            ["ongoing", strings.stage3.durationOngoing],
            ["short_term", strings.stage3.durationShortTerm],
            ["one_time", strings.stage3.durationOneTime],
          ] as const
        ).map(([id, label]) => (
          <SelectionChip
            key={id}
            label={label}
            selected={schedule.durationType === id}
            onPress={() => onChange({ durationType: id })}
          />
        ))}
      </View>

      <View style={styles.daysHeaderRow}>
        <Text style={styles.fieldLabel}>{strings.stage3.daysOfWeekLabel}</Text>
        <View style={styles.presetPills}>
          {WEEK_PRESETS.map((p) => {
            const active = matchesPreset(p.days);
            return (
              <Pressable
                key={p.id}
                onPress={() =>
                  onChange({ daysOfWeek: [...p.days], sessionsPerWeek: p.days.length })
                }
                style={[styles.presetBtn, active && styles.presetBtnActive]}
              >
                <Text style={[styles.presetText, active && styles.presetTextActive]}>
                  {p.label[language] || p.label.en}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.dayButtonsRow}>
        {DAYS.map((day) => {
          const selected = schedule.daysOfWeek.includes(day.id);
          return (
            <Pressable
              key={day.id}
              onPress={() => {
                const nextDays = selected
                  ? schedule.daysOfWeek.filter((d) => d !== day.id)
                  : [...schedule.daysOfWeek, day.id];
                onChange({
                  daysOfWeek: nextDays,
                  sessionsPerWeek: Math.max(1, nextDays.length),
                });
              }}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              style={[styles.dayPill, selected && styles.dayPillSelected]}
            >
              <Text style={[styles.dayPillText, selected && styles.dayPillTextSelected]}>
                {day.label[language] || day.label.en}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.fieldLabel}>{strings.stage3.timeSlotLabel}</Text>
      <View style={styles.slotsGrid}>
        {TIME_SLOTS.map((slot) => {
          const selected = schedule.timeSlots.includes(slot.id);
          return (
            <AnimatedPressable
              key={slot.id}
              onPress={() => {
                const nextSlots = selected
                  ? schedule.timeSlots.filter((t) => t !== slot.id)
                  : [...schedule.timeSlots, slot.id];
                onChange({
                  timeSlots: nextSlots,
                  startTime: slot.startTime,
                  endTime: slot.endTime,
                });
              }}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              scaleTo={0.96}
              style={[styles.slotCard, selected && styles.slotCardSelected]}
            >
              <Ionicons
                name={slot.icon}
                size={18}
                color={selected ? POST_JOB_COLORS.primary : POST_JOB_COLORS.textSecondary}
              />
              <Text style={[styles.slotTitle, selected && styles.slotTitleSelected]} numberOfLines={1}>
                {slot.label[language] || slot.label.en}
              </Text>
              <Text style={styles.slotHint}>{slot.timeHint}</Text>
            </AnimatedPressable>
          );
        })}
      </View>

      {/* Side-by-side Stepper Cards */}
      <View style={styles.stepperGrid}>
        <View style={styles.stepperCard}>
          <Text style={styles.stepperCardLabel} numberOfLines={1}>
            {strings.stage3.sessionsPerWeekLabel}
          </Text>
          <View style={styles.stepperControls}>
            <Pressable
              onPress={() =>
                onChange({ sessionsPerWeek: Math.max(1, schedule.sessionsPerWeek - 1) })
              }
              accessibilityRole="button"
              style={styles.stepBtn}
            >
              <Ionicons name="remove" size={18} color={POST_JOB_COLORS.textPrimary} />
            </Pressable>
            <Text style={styles.stepValue}>{schedule.sessionsPerWeek}</Text>
            <Pressable
              onPress={() =>
                onChange({ sessionsPerWeek: Math.min(7, schedule.sessionsPerWeek + 1) })
              }
              accessibilityRole="button"
              style={styles.stepBtn}
            >
              <Ionicons name="add" size={18} color={POST_JOB_COLORS.primary} />
            </Pressable>
          </View>
        </View>

        <View style={styles.stepperCard}>
          <Text style={styles.stepperCardLabel} numberOfLines={1}>
            {strings.stage3.hoursPerSessionLabel}
          </Text>
          <View style={styles.stepperControls}>
            <Pressable
              onPress={() =>
                onChange({ hoursPerSession: Math.max(0.5, schedule.hoursPerSession - 0.5) })
              }
              accessibilityRole="button"
              style={styles.stepBtn}
            >
              <Ionicons name="remove" size={18} color={POST_JOB_COLORS.textPrimary} />
            </Pressable>
            <Text style={styles.stepValue}>{schedule.hoursPerSession}h</Text>
            <Pressable
              onPress={() =>
                onChange({ hoursPerSession: Math.min(8, schedule.hoursPerSession + 0.5) })
              }
              accessibilityRole="button"
              style={styles.stepBtn}
            >
              <Ionicons name="add" size={18} color={POST_JOB_COLORS.primary} />
            </Pressable>
          </View>
        </View>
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
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  dateInput: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surfaceSubtle,
    paddingHorizontal: 14,
    fontSize: 15.5,
    color: POST_JOB_COLORS.textPrimary,
  },
  daysHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 4,
  },
  presetPills: {
    flexDirection: "row",
    gap: 6,
  },
  presetBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 99,
    backgroundColor: POST_JOB_COLORS.surfaceMuted,
  },
  presetBtnActive: {
    backgroundColor: POST_JOB_COLORS.primarySoft,
  },
  presetText: {
    fontSize: 11.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.textSecondary,
  },
  presetTextActive: {
    color: POST_JOB_COLORS.primaryDark,
  },
  dayButtonsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 4,
  },
  dayPill: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  dayPillSelected: {
    borderColor: POST_JOB_COLORS.primary,
    backgroundColor: POST_JOB_COLORS.primaryLight,
  },
  dayPillText: {
    fontSize: 12.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.textSecondary,
  },
  dayPillTextSelected: {
    color: POST_JOB_COLORS.primaryDark,
    fontWeight: "700",
  },
  slotsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  slotCard: {
    width: "48.5%",
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surfaceSubtle,
    padding: 10,
    gap: 2,
  },
  slotCardSelected: {
    borderColor: POST_JOB_COLORS.primary,
    backgroundColor: POST_JOB_COLORS.primaryLight,
  },
  slotTitle: {
    fontSize: 13.5,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
    marginTop: 2,
  },
  slotTitleSelected: {
    color: POST_JOB_COLORS.primaryDeep,
  },
  slotHint: {
    fontSize: 11.5,
    color: POST_JOB_COLORS.textSecondary,
  },
  stepperGrid: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
  },
  stepperCard: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surfaceSubtle,
    padding: 10,
    gap: 8,
    alignItems: "center",
  },
  stepperCardLabel: {
    fontSize: 12.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.textSecondary,
  },
  stepperControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  stepBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  stepValue: {
    fontSize: 16,
    fontWeight: "700",
    minWidth: 28,
    textAlign: "center",
    color: POST_JOB_COLORS.textPrimary,
  },
});
