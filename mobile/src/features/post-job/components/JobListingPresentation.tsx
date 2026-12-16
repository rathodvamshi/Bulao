import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  formatCompensationLabel,
  formatDemoSummary,
  formatScheduleSummary,
  formatTeachingModeLabel,
  generateJobTextBundle,
  getLocalizedText,
  getOptionLabel,
  getSubcategoryDefinition,
  type JobDraftV2,
  type PublicJobProjectionV2,
  type SupportedLanguage,
} from "@bulao/domain";
import { POST_JOB_COLORS, POST_JOB_SHADOWS } from "../tokens";

type Props = {
  data: JobDraftV2 | PublicJobProjectionV2;
  language: SupportedLanguage;
  locationExactHidden?: boolean;
};

function StatPill({
  icon,
  label,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
}) {
  return (
    <View style={styles.statPill}>
      <Ionicons name={icon} size={13} color={POST_JOB_COLORS.primaryDark} />
      <Text style={styles.statPillText}>{label}</Text>
    </View>
  );
}

function InfoRow({
  icon,
  label,
  value,
  subValue,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  subValue?: string | null;
}) {
  return (
    <View style={styles.infoItem}>
      <View style={styles.iconWell}>
        <Ionicons name={icon} size={18} color={POST_JOB_COLORS.primary} />
      </View>
      <View style={styles.infoBody}>
        <Text style={styles.infoLabel}>{label}</Text>
        <Text style={styles.detailStrong}>{value}</Text>
        {subValue ? <Text style={styles.privacySub}>{subValue}</Text> : null}
      </View>
    </View>
  );
}

export function JobListingPresentation({ data, language, locationExactHidden }: Props) {
  const subDef = getSubcategoryDefinition(data.subcategoryId);
  const subLabel = subDef ? getLocalizedText(subDef.name, language) : data.subcategoryId;

  const isProjected = "presentation" in data;
  const bundle = isProjected
    ? data.presentation
    : generateJobTextBundle(data as JobDraftV2, language);

  const compLabel = formatCompensationLabel(data.compensation, language);
  const scheduleLabel = formatScheduleSummary({ schedule: data.schedule }, language);
  const demoLabel = formatDemoSummary(data.demo, language);
  const modeLabel = formatTeachingModeLabel(data.teachingMode, language);

  const areaLine = [data.location.area, data.location.city].filter(Boolean).join(", ");
  const exactHidden =
    typeof locationExactHidden === "boolean"
      ? locationExactHidden
      : "locationExactHidden" in data.location
        ? data.location.locationExactHidden
        : true;

  const totalStudents = data.requirementGroups.reduce(
    (acc, g) => acc + Math.max(1, g.studentCount),
    0,
  );
  const studentsStat =
    language === "te"
      ? `${totalStudents} విద్యార్థు${totalStudents > 1 ? "లు" : ""}`
      : language === "hi"
        ? `${totalStudents} छात्र`
        : `${totalStudents} ${totalStudents > 1 ? "students" : "student"}`;

  const sessionsStat =
    data.schedule.durationType === "one_time"
      ? language === "te"
        ? "1 క్లాస్"
        : language === "hi"
          ? "1 क्लास"
          : "1 session"
      : language === "te"
        ? `వారానికి ${data.schedule.sessionsPerWeek}`
        : language === "hi"
          ? `सप्ताह में ${data.schedule.sessionsPerWeek}`
          : `${data.schedule.sessionsPerWeek}x / wk`;

  const labels =
    language === "te"
      ? {
          reqs: "విద్యార్థి వివరాలు",
          location: "ప్రదేశం",
          schedule: "షెడ్యూల్",
          budget: "జీతం / బడ్జెట్",
          demo: "డెమో క్లాస్",
          prefs: "ట్యూటర్ ప్రాధాన్యతలు",
          allSubj: "అన్ని సబ్జెక్టులు",
          tutorsNeeded: "ట్యూటర్లు అవసరం",
          privateSub: "అంగీకరించిన తర్వాతే పూర్తి చిరునామా కనిపిస్తుంది",
        }
      : language === "hi"
        ? {
            reqs: "आवश्यक विवरण",
            location: "स्थान",
            schedule: "शेड्यूल",
            budget: "बजट",
            demo: "डेमो क्लास",
            prefs: "ट्यूटर प्राथमिकताएं",
            allSubj: "सभी विषय",
            tutorsNeeded: "ट्यूटर चाहिए",
            privateSub: "स्वीकृति के बाद ही सटीक पता साझा होगा",
          }
        : {
            reqs: "Requirements",
            location: "Location",
            schedule: "Schedule",
            budget: "Budget",
            demo: "Demo class",
            prefs: "Tutor preferences",
            allSubj: "All subjects",
            tutorsNeeded: "tutors needed",
            privateSub: "Exact address shared only after acceptance",
          };

  const hasPrefs =
    data.preferences.preferredLanguages.length > 0 ||
    data.preferences.tutorGenderPreference !== "any" ||
    data.preferences.experienceLevel !== "any" ||
    data.extras.length > 0;

  return (
    <View style={styles.root}>
      {/* Hero Summary Card */}
      <View style={[styles.heroCard, POST_JOB_SHADOWS.card]}>
        <View style={styles.heroAccentStrip} />

        <View style={styles.pillRow}>
          <View style={styles.greenPill}>
            <Text style={styles.greenPillText}>{subLabel}</Text>
          </View>
          <View style={styles.mutedPill}>
            <Ionicons
              name={data.teachingMode === "online" ? "videocam-outline" : "home-outline"}
              size={14}
              color={POST_JOB_COLORS.textSecondary}
            />
            <Text style={styles.mutedPillText}>{modeLabel}</Text>
          </View>
        </View>

        <Text style={styles.title}>{bundle.title}</Text>
        <Text style={styles.compHero}>{compLabel}</Text>

        {data.teachingMode !== "online" && areaLine ? (
          <View style={styles.areaRow}>
            <Ionicons name="location-outline" size={14} color={POST_JOB_COLORS.textSecondary} />
            <Text style={styles.areaRowText} numberOfLines={1}>
              {areaLine}
            </Text>
          </View>
        ) : null}

        <View style={styles.statsRow}>
          <StatPill icon="people-outline" label={studentsStat} />
          <StatPill icon="repeat-outline" label={sessionsStat} />
          {data.demo.offered ? (
            <StatPill
              icon="play-circle-outline"
              label={language === "te" ? "డెమో" : language === "hi" ? "डेमो" : "Demo"}
            />
          ) : null}
        </View>
      </View>

      {/* Academic / Skill Requirements Card */}
      <View style={[styles.sectionCard, POST_JOB_SHADOWS.card]}>
        <View style={styles.sectionHeader}>
          <View style={styles.iconWell}>
            <Ionicons name="school-outline" size={18} color={POST_JOB_COLORS.primary} />
          </View>
          <Text style={styles.sectionTitle}>{labels.reqs}</Text>
        </View>

        {data.requirementGroups.map((g, idx) => {
          const chips: string[] = [];
          const cIds = g.classIds?.length ? g.classIds : g.classId ? [g.classId] : [];
          if (cIds.length > 0) {
            chips.push(cIds.map((id) => getOptionLabel("schoolClasses", id, language, true)).join(", "));
          }
          if (g.boardId) {
            const b = getOptionLabel("schoolBoards", g.boardId, language, true);
            chips.push(g.boardState ? `${b} (${g.boardState})` : b);
          }
          if (g.streamId) chips.push(getOptionLabel("schoolStreams", g.streamId, language, true));
          if (g.courseId) chips.push(getOptionLabel("collegeCourses", g.courseId, language));
          if (g.branchId) chips.push(getOptionLabel("collegeBranches", g.branchId, language));
          if (g.yearSemesterId) chips.push(getOptionLabel("collegeYears", g.yearSemesterId, language));
          if (g.examId) chips.push(getOptionLabel("competitiveExams", g.examId, language));

          const subjList = g.allSubjects
            ? [labels.allSubj]
            : g.subjectIds.map((id) =>
                getOptionLabel(
                  data.subcategoryId === "school-tuition"
                    ? "schoolSubjects"
                    : data.subcategoryId === "college-tuition"
                      ? "collegeSubjects"
                      : "competitiveExamSubjects",
                  id,
                  language,
                  true,
                ),
              );
          const topicList = g.topicIds.map((id) =>
            getOptionLabel(
              data.subcategoryId === "computer-it-courses"
                ? "computerTopics"
                : data.subcategoryId === "vocational-skills"
                  ? "vocationalSkills"
                  : "languagesCreativeTopics",
              id,
              language,
            ),
          );

          return (
            <View
              key={g.id || idx}
              style={[styles.groupRow, idx > 0 && styles.groupRowBordered]}
            >
              <Text style={styles.groupHeading}>
                {data.requirementGroups.length > 1 ? `#${idx + 1} · ` : ""}
                {g.studentCount}{" "}
                {g.studentCount > 1
                  ? language === "te"
                    ? "విద్యార్థులు"
                    : language === "hi"
                      ? "छात्र"
                      : "students"
                  : language === "te"
                    ? "విద్యార్థి"
                    : language === "hi"
                      ? "छात्र"
                      : "student"}
              </Text>
              {chips.length > 0 ? <Text style={styles.detailLine}>{chips.join(" · ")}</Text> : null}
              {subjList.length > 0 ? (
                <Text style={styles.detailStrong}>{subjList.join(", ")}</Text>
              ) : null}
              {topicList.length > 0 ? (
                <Text style={styles.detailStrong}>{topicList.join(", ")}</Text>
              ) : null}
              {g.notes ? <Text style={styles.notesText}>{g.notes}</Text> : null}
            </View>
          );
        })}

        {data.tutorArrangement.totalTutorsNeeded > 1 ? (
          <View style={styles.dividerBlock}>
            <Text style={styles.detailStrong}>
              {data.tutorArrangement.totalTutorsNeeded} {labels.tutorsNeeded}
            </Text>
            {data.tutorArrangement.assignments.map((a) => (
              <Text key={a.id} style={styles.detailLine}>
                • {a.title} ({a.requiredTutors})
              </Text>
            ))}
          </View>
        ) : null}
      </View>

      {/* Structured Key-Value Details Card */}
      <View style={[styles.sectionCard, POST_JOB_SHADOWS.card]}>
        <InfoRow
          icon="location-outline"
          label={labels.location}
          value={data.teachingMode === "online" ? modeLabel : areaLine || modeLabel}
          subValue={
            data.location.address && !exactHidden
              ? data.location.address
              : data.teachingMode !== "online"
                ? labels.privateSub
                : null
          }
        />

        <InfoRow icon="calendar-outline" label={labels.schedule} value={scheduleLabel} />
        <InfoRow icon="play-circle-outline" label={labels.demo} value={demoLabel} />

        {hasPrefs ? (
          <View style={styles.dividerBlock}>
            <Text style={styles.infoLabel}>{labels.prefs}</Text>
            <View style={styles.prefChipsRow}>
              {data.preferences.tutorGenderPreference !== "any" ? (
                <View style={styles.prefChip}>
                  <Text style={styles.prefChipText}>
                    {getOptionLabel("tutorGenders", data.preferences.tutorGenderPreference, language)}
                  </Text>
                </View>
              ) : null}
              {data.preferences.experienceLevel !== "any" ? (
                <View style={styles.prefChip}>
                  <Text style={styles.prefChipText}>
                    {getOptionLabel("tutorExperienceLevels", data.preferences.experienceLevel, language)}
                  </Text>
                </View>
              ) : null}
              {data.preferences.preferredLanguages.map((id) => (
                <View key={id} style={styles.prefChip}>
                  <Text style={styles.prefChipText}>
                    {getOptionLabel("preferredLanguages", id, language)}
                  </Text>
                </View>
              ))}
              {data.extras.map((ext) => (
                <View key={ext} style={styles.prefChip}>
                  <Text style={styles.prefChipText}>
                    {getOptionLabel("requirementExtras", ext, language)}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: 12,
  },
  heroCard: {
    backgroundColor: POST_JOB_COLORS.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    padding: 16,
    gap: 8,
    overflow: "hidden",
  },
  heroAccentStrip: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 4,
    backgroundColor: POST_JOB_COLORS.primary,
  },
  pillRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 2,
  },
  greenPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 99,
    backgroundColor: POST_JOB_COLORS.primaryLight,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.primaryBorder,
  },
  greenPillText: {
    fontSize: 12,
    fontWeight: "700",
    color: POST_JOB_COLORS.primaryDark,
  },
  mutedPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 99,
    backgroundColor: POST_JOB_COLORS.surfaceMuted,
  },
  mutedPillText: {
    fontSize: 12,
    fontWeight: "600",
    color: POST_JOB_COLORS.textSecondary,
  },
  title: {
    fontSize: 20,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
    lineHeight: 27,
    letterSpacing: -0.2,
  },
  compHero: {
    fontSize: 19,
    fontWeight: "800",
    color: POST_JOB_COLORS.primaryDark,
  },
  areaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  areaRowText: {
    fontSize: 13.5,
    color: POST_JOB_COLORS.textSecondary,
    flex: 1,
  },
  statsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 2,
  },
  statPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: POST_JOB_COLORS.background,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
  },
  statPillText: {
    fontSize: 12,
    fontWeight: "600",
    color: POST_JOB_COLORS.textSecondary,
  },
  sectionCard: {
    backgroundColor: POST_JOB_COLORS.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
    padding: 16,
    gap: 12,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  iconWell: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: POST_JOB_COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  sectionTitle: {
    fontSize: 15.5,
    fontWeight: "700",
    color: POST_JOB_COLORS.textPrimary,
  },
  groupRow: {
    gap: 3,
  },
  groupRowBordered: {
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: POST_JOB_COLORS.border,
  },
  groupHeading: {
    fontSize: 13,
    fontWeight: "700",
    color: POST_JOB_COLORS.primaryDark,
  },
  detailLine: {
    fontSize: 13.5,
    color: POST_JOB_COLORS.textSecondary,
    lineHeight: 19,
  },
  detailStrong: {
    fontSize: 14.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.textPrimary,
    lineHeight: 20,
  },
  notesText: {
    fontSize: 13,
    color: POST_JOB_COLORS.textSecondary,
    fontStyle: "italic",
    marginTop: 2,
  },
  dividerBlock: {
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: POST_JOB_COLORS.border,
    gap: 6,
  },
  infoItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  infoBody: {
    flex: 1,
    gap: 1,
  },
  infoLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: POST_JOB_COLORS.textMuted,
  },
  privacySub: {
    fontSize: 12,
    color: POST_JOB_COLORS.textSecondary,
    marginTop: 2,
  },
  prefChipsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 2,
  },
  prefChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: POST_JOB_COLORS.background,
    borderWidth: 1,
    borderColor: POST_JOB_COLORS.border,
  },
  prefChipText: {
    fontSize: 12.5,
    fontWeight: "600",
    color: POST_JOB_COLORS.textPrimary,
  },
});
