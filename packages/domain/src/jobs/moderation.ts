export type ModerationOutcome = "approved" | "requires_review" | "rejected";

export type ModerationReport = {
  status: ModerationOutcome;
  reasons: string[];
  flaggedFields: string[];
};

const ZERO_WIDTH_STRIP_RE = /[\u200B\u200E\u200F\u202A-\u202E\uFEFF]/g;
const COMBINING_MARKS_STRIP_RE = /[\u0300-\u036f]/g;

// Explicit sexual / abusive / illegal exploitation terms — whole-word checked so "sexual reproduction" in biology is contextually handled and "history"/"chemistry"/"biology"/"analytics"/"classic" never false-trigger
const HARD_REJECT_PATTERNS: ReadonlyArray<{ code: string; pattern: RegExp }> = [
  // Sexual harassment / escort / explicit solicitation (not academic biology terms)
  {
    code: "MOD_EXPLICIT_SEXUAL",
    pattern:
      /(?<![a-z])(escort|call\s*girl|call\s*boy|sex\s*chat|nude\s*video|adult\s*massage|body\s*massage\s*fun|porn|xxx|blowjob|randi|chinal|prostitut(?:e|ion))(?![a-z])/i,
  },
  // Severe English & Romanized profanity / abuse (word-bounded)
  {
    code: "MOD_ABUSE_PROFANITY",
    pattern:
      /(?<![a-z])(fuck(?:ing|er|ed)?|motherfuck(?:er|ing)?|bitch(?:es)?|bastard|asshole|cunt|whore|slut|dickhead|madarchod|bhenchod|bhosdike|chutiya|gandu|harami|lauda|loda|kutte|lanja|modda|pooka|boothu|donga\s*lanja)(?![a-z])/i,
  },
  // Devanagari explicit abuse & sexual solicitation
  {
    code: "MOD_ABUSE_HI",
    pattern: /(मादरचोद|बहनचोद|चूतिया|भोसड़ी|रंडी|गांडू|हरामी|वेश्या|सेक्स\s*सर्विस)/u,
  },
  // Telugu explicit abuse & sexual solicitation
  {
    code: "MOD_ABUSE_TE",
    pattern: /(లంజ|దెంగు|మొడ్డ|పూకు|బూతు|వ్యభిచారం|సెక్స్\s*సేవ)/u,
  },
  // Financial scam / pyramid / fake fee trap phrases
  {
    code: "MOD_SCAM_PATTERN",
    pattern:
      /(?<![a-z])(registration\s*fee\s*first|pay\s*security\s*deposit\s*first|mlm\s*join|guaranteed\s*\d+\s*lakh\s*per\s*day|double\s*your\s*money|crypto\s*signal|whatsapp\s*for\s*nudes)(?![a-z])/i,
  },
];

// Soft signals -> require manual review rather than hard-rejecting genuine local families (unless clearly abusive)
const REVIEW_PATTERNS: ReadonlyArray<{ code: string; pattern: RegExp }> = [
  {
    code: "MOD_EXTERNAL_URL",
    pattern: /(https?:\/\/|www\.|bit\.ly\/|tinyurl\.com\/|wa\.me\/|t\.me\/)/i,
  },
  {
    code: "MOD_EMAIL_ADDRESS",
    pattern: /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i,
  },
  {
    code: "MOD_PHONE_NUMBER",
    pattern: /(?<!\d)(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}(?!\d)/,
  },
  {
    code: "MOD_GIBBERISH_REPEAT",
    pattern: /(.)\1{7,}/u,
  },
];

// Academic phrases allowed safely even if containing sensitive biological words
const ACADEMIC_CONTEXT_ALLOW_RE =
  /(?<![a-z])(sexual\s+reproduction|reproduction\s+in\s+(?:plants|animals|organisms)|class\s*1[012]\s+biology|ncert\s+biology)(?![a-z])/gi;

function normalizeForScan(input: string): string {
  return input
    .normalize("NFKC")
    .replace(ZERO_WIDTH_STRIP_RE, "")
    .replace(COMBINING_MARKS_STRIP_RE, "")
    .replace(/\s+/g, " ")
    .trim();
}

function isKeyboardGibberish(value: string): boolean {
  const cleaned = value.trim().toLowerCase().replace(/[^a-z]/g, "");
  if (cleaned.length < 10) return false;
  if (/^(asdf|qwert|zxcvb|aaaaa|xxxxx|zzzzz)/.test(cleaned)) return true;
  const uniqueChars = new Set(cleaned).size;
  if (cleaned.length >= 12 && uniqueChars <= 3) return true;
  return false;
}

export function moderateTextValue(raw: string): {
  status: ModerationOutcome;
  reasons: string[];
} {
  const normalized = normalizeForScan(raw);
  if (!normalized) {
    return { status: "approved", reasons: [] };
  }

  const reasons: string[] = [];
  const academicMasked = normalized.replace(ACADEMIC_CONTEXT_ALLOW_RE, " academic_topic ");

  for (const rule of HARD_REJECT_PATTERNS) {
    if (rule.pattern.test(academicMasked)) {
      reasons.push(rule.code);
    }
  }
  if (reasons.length > 0) {
    return { status: "rejected", reasons: Array.from(new Set(reasons)) };
  }

  for (const rule of REVIEW_PATTERNS) {
    if (rule.pattern.test(academicMasked)) {
      reasons.push(rule.code);
    }
  }
  if (isKeyboardGibberish(academicMasked)) {
    reasons.push("MOD_GIBBERISH_TEXT");
  }

  if (reasons.length > 0) {
    return { status: "requires_review", reasons: Array.from(new Set(reasons)) };
  }
  return { status: "approved", reasons: [] };
}

export function moderateJobFields(fields: Record<string, string | undefined>): ModerationReport {
  let worstStatus: ModerationOutcome = "approved";
  const reasons = new Set<string>();
  const flaggedFields: string[] = [];

  for (const [field, value] of Object.entries(fields)) {
    if (!value || !value.trim()) continue;
    const res = moderateTextValue(value);
    if (res.status !== "approved") {
      flaggedFields.push(field);
      for (const r of res.reasons) reasons.add(r);
      if (res.status === "rejected") {
        worstStatus = "rejected";
      } else if (worstStatus === "approved") {
        worstStatus = "requires_review";
      }
    }
  }

  return {
    status: worstStatus,
    reasons: Array.from(reasons),
    flaggedFields,
  };
}
