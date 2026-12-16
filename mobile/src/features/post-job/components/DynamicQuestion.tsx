import React from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import {
  getLocalizedText,
  getQuestionOptions,
  type AnswerValue,
  type QuestionDefinition,
  type SupportedLanguage,
} from "@bulao/domain";
import { POST_JOB_COLORS } from "../tokens";
import { SelectionChip } from "./SelectionChip";

type Props = {
  question: QuestionDefinition;
  answers: Record<string, AnswerValue>;
  language: SupportedLanguage;
  onChange: (questionId: string, value: AnswerValue) => void;
};

export function DynamicQuestion({ question, answers, language, onChange }: Props) {
  const label = getLocalizedText(question.label, language);
  const helper = question.helperText ? getLocalizedText(question.helperText, language) : undefined;
  const options = getQuestionOptions(question, answers);
  const current = answers[question.id] ?? question.defaultValue;

  if (question.type === "short_text") {
    return (
      <View style={styles.block}>
        <Text style={styles.label}>{label}</Text>
        {helper ? <Text style={styles.helper}>{helper}</Text> : null}
        <TextInput
          value={typeof current === "string" ? current : ""}
          onChangeText={(txt) => onChange(question.id, txt)}
          maxLength={question.maxLength ?? 120}
          style={styles.input}
          placeholderTextColor={POST_JOB_COLORS.textMuted}
        />
      </View>
    );
  }

  const selectedArray = Array.isArray(current)
    ? current.map(String)
    : typeof current === "string" && current
      ? [current]
      : [];

  return (
    <View style={styles.block}>
      <Text style={styles.label}>{label}</Text>
      {helper ? <Text style={styles.helper}>{helper}</Text> : null}
      <View style={styles.chipWrap}>
        {options.map((opt) => {
          const optLabel = getLocalizedText(opt.label, language);
          const isSelected =
            question.type === "single_select"
              ? current === opt.id
              : selectedArray.includes(opt.id);

          return (
            <SelectionChip
              key={opt.id}
              label={optLabel}
              selected={isSelected}
              onPress={() => {
                if (question.type === "single_select") {
                  onChange(question.id, opt.id);
                } else {
                  const next = isSelected
                    ? selectedArray.filter((id) => id !== opt.id)
                    : [...selectedArray, opt.id];
                  onChange(question.id, next);
                }
              }}
            />
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    gap: 8,
  },
  label: {
    fontSize: 16,
    fontWeight: "500",
    color: POST_JOB_COLORS.textPrimary,
  },
  helper: {
    fontSize: 13.5,
    color: POST_JOB_COLORS.textSecondary,
  },
  chipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  input: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    backgroundColor: POST_JOB_COLORS.surface,
    paddingHorizontal: 14,
    fontSize: 15.5,
    color: POST_JOB_COLORS.textPrimary,
  },
});
