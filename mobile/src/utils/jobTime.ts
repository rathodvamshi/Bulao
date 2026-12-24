export type FormattedJobSchedule = {
  label: string;
  startFormatted: string | null;
  endFormatted: string | null;
  isFlexible: boolean;
  isOvernight: boolean;
};

const TIME_SLOT_LABELS: Record<string, string> = {
  early_morning: "Early morning",
  morning: "Morning",
  afternoon: "Afternoon",
  evening: "Evening",
  night: "Night",
  flexible: "Flexible timing",
};

/**
 * Parses a clock string ("HH:MM", "H:MM", "9:00 AM", "22:30") into minutes from midnight [0..1439].
 * Returns null for missing, empty, or malformed values.
 */
export function parseClockTimeMinutes(value?: string | null): number | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^(\d{1,2}):(\d{2})(?:\s*([ap]m))?$/i);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const suffix = match[3]?.toLowerCase();
  if (!Number.isInteger(hour) || !Number.isInteger(minute) || minute < 0 || minute > 59) {
    return null;
  }
  if (suffix) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (suffix === "pm" ? 12 : 0);
  } else if (hour < 0 || hour > 23) {
    return null;
  }
  return hour * 60 + minute;
}

/**
 * Formats valid clock strings cleanly as 12-hour times (e.g. "9:00 AM", "10:00 PM").
 * Never fabricates default clock values for missing or malformed input.
 */
export function formatClockTime12h(value?: string | null): string | null {
  const totalMinutes = parseClockTimeMinutes(value);
  if (totalMinutes === null) return null;
  const hour24 = Math.floor(totalMinutes / 60);
  const minute = totalMinutes % 60;
  const period = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 || 12;
  const minutePadded = String(minute).padStart(2, "0");
  return `${hour12}:${minutePadded} ${period}`;
}

/**
 * Formats job timing consistently across job cards, application history, and job details.
 * Never manufactures 09:00-17:00 fallbacks when schedules are flexible or missing.
 */
export function formatJobScheduleTime(input: {
  startTime?: string | null;
  endTime?: string | null;
  hours?: string | null;
  timingMode?: string | null;
  timeSlots?: string[] | null;
}): FormattedJobSchedule {
  const hoursNormalized = typeof input.hours === "string" ? input.hours.trim().toLowerCase() : "";
  const modeNormalized = typeof input.timingMode === "string" ? input.timingMode.trim().toLowerCase() : "";

  if (modeNormalized === "flexible" || hoursNormalized === "flexible") {
    return {
      label: "Flexible timing",
      startFormatted: null,
      endFormatted: null,
      isFlexible: true,
      isOvernight: false,
    };
  }

  if (modeNormalized === "time_slot" && Array.isArray(input.timeSlots) && input.timeSlots.length > 0) {
    const slotText = input.timeSlots
      .map((slot) => TIME_SLOT_LABELS[slot] || slot)
      .filter(Boolean)
      .join(", ");
    if (slotText) {
      return {
        label: slotText,
        startFormatted: null,
        endFormatted: null,
        isFlexible: slotText.toLowerCase().includes("flexible"),
        isOvernight: false,
      };
    }
  }

  const startMins = parseClockTimeMinutes(input.startTime);
  const endMins = parseClockTimeMinutes(input.endTime);
  const startFormatted = formatClockTime12h(input.startTime);
  const endFormatted = formatClockTime12h(input.endTime);

  if (startFormatted && endFormatted && startMins !== null && endMins !== null) {
    const isOvernight = endMins <= startMins;
    return {
      label: isOvernight ? `${startFormatted} – ${endFormatted} (+1d)` : `${startFormatted} – ${endFormatted}`,
      startFormatted,
      endFormatted,
      isFlexible: false,
      isOvernight,
    };
  }

  if (startFormatted) {
    return {
      label: startFormatted,
      startFormatted,
      endFormatted: null,
      isFlexible: false,
      isOvernight: false,
    };
  }

  if (endFormatted) {
    return {
      label: `Until ${endFormatted}`,
      startFormatted: null,
      endFormatted,
      isFlexible: false,
      isOvernight: false,
    };
  }

  return {
    label: "Flexible timing",
    startFormatted: null,
    endFormatted: null,
    isFlexible: true,
    isOvernight: false,
  };
}
