import {
  generateDynamicJobTitle,
  type DynamicJobAnswers,
} from "../features/post-work/dynamicCategories";

/**
 * Smart Job Title Generator & Academic Taxonomies
 * 
 * Generates clear, high-intent job titles based on Category, Role, and dynamic details.
 * Supports individual school classes (Nursery, LKG, UKG, 1-10) with multi-selection,
 * shortcut names for Intermediate (MPC, BiPC, CEC, MEC, HEC),
 * and concise board names (SSC, CBSE, ICSE, IB, IGCSE).
 */

export interface EducationDetails {
  academicTier?: 'school' | 'intermediate' | 'college' | 'competitive';
  educationLevel?: string[];
  subjects?: string[];
  customSubject?: string;
  board?: string;
  stream?: string;
  exam?: string;
  teachingFormat?: 'home' | 'online' | 'center' | 'flexible';
  numberOfStudents?: number;
  studentLevel?: string;
  teachingLanguage?: string[];
  tutorQualification?: string;
  demoRequired?: 'required' | 'preferred' | 'none';
  specialRequirements?: string[];
}

export interface TradeDetails {
  tradeSpecialty?: string;
  materialsProvided?: 'poster' | 'worker' | 'discuss';
  taskType?: string;
}

export interface DeliveryDetails {
  vehicleType?: string;
  deliveryType?: string;
  licenseRequired?: boolean;
}

export interface CategoryDetails extends EducationDetails, TradeDetails, DeliveryDetails {
  [key: string]: any;
}

/**
 * Format selected school classes into a clean, human-friendly phrase
 */
export function formatSelectedClasses(classes: string[]): string {
  if (!classes || classes.length === 0) return "";
  const uniqueClasses = [...new Set(classes.map((value) => value.trim()).filter(Boolean))];
  if (uniqueClasses.length === 1) return uniqueClasses[0] || "";
  const prePrimary = ["Nursery", "LKG", "UKG"];
  const allPrePrimary = uniqueClasses.every((c) => prePrimary.includes(c));
  if (allPrePrimary) {
    if (uniqueClasses.length === 3) return "Pre-Primary";
    return uniqueClasses.join(" & ");
  }
  const classNums = uniqueClasses.map((value) => /^Class\s+(\d+)$/i.exec(value));
  if (classNums.every(Boolean)) {
    const numbers = classNums.map((match) => Number(match?.[1])).sort((a, b) => a - b);
    const consecutive = numbers.every((number, index) => index === 0 || number === numbers[index - 1]! + 1);
    if (consecutive) return `Classes ${numbers[0]}–${numbers[numbers.length - 1]}`;
    if (numbers.length <= 3) return `Classes ${numbers.slice(0, -1).join(", ")} & ${numbers[numbers.length - 1]}`;
    return `Classes ${numbers[0]}, ${numbers[1]} +${numbers.length - 2}`;
  }
  return uniqueClasses.length <= 2
    ? uniqueClasses.join(" & ")
    : `${uniqueClasses[0]}, ${uniqueClasses[1]} +${uniqueClasses.length - 2}`;
}

function cleanTitlePart(value?: string, maxLength = 42): string {
  if (!value) return "";
  const cleaned = value.replace(/\s+/g, " ").replace(/^[\s,.;:|•–—-]+|[\s,.;:|•–—-]+$/g, "").trim();
  if (!cleaned || /^(other|any|not specified|general)$/i.test(cleaned)) return "";
  if (cleaned.length <= maxLength) return cleaned;
  const short = cleaned.slice(0, maxLength + 1);
  const boundary = short.lastIndexOf(" ");
  return (boundary > Math.floor(maxLength * 0.65) ? short.slice(0, boundary) : short.slice(0, maxLength)).trim();
}

function compactList(values: string[] | undefined, custom?: string): string {
  const resolved = (values || [])
    .map((value) => value === "Other" ? cleanTitlePart(custom, 34) : cleanTitlePart(value, 34))
    .filter(Boolean);
  const unique = [...new Set(resolved)];
  if (!unique.length) return "";
  if (unique.some((value) => /^(all subjects|all school subjects|all group subjects|full syllabus \/ all subjects|all mpc subjects|all bipc subjects)$/i.test(value))) {
    return "All Subjects";
  }
  if (unique.length === 1) return unique[0]!;
  if (unique.length === 2) return unique.join(" & ");
  return `${unique[0]} +${unique.length - 1}`;
}

function finishTitle(parts: Array<string | undefined>): string {
  const selected = parts.map((part) => cleanTitlePart(part, 42)).filter(Boolean);
  while (selected.join(" ").length > 72 && selected.length > 1) selected.pop();
  const title = selected.join(" ");
  return title.length <= 72 ? title : cleanTitlePart(title, 72);
}

/**
 * Generate a smart, human-friendly title
 */
export function generateSmartTitle(
  category: string,
  categoryName: string,
  role: string,
  roleName: string,
  details?: CategoryDetails
): string {
  const cat = `${category || ""} ${categoryName || ""}`.toLowerCase();
  const roleLabel = cleanTitlePart(roleName, 42);
  const specialty = cleanTitlePart(details?.tradeSpecialty || details?.taskType, 34);
  const qualifier = specialty || cleanTitlePart(details?.deliveryType, 34) || cleanTitlePart(details?.vehicleType, 24);
  const education = cat.includes("edu") || cat.includes("tuition") || /tutor|teach|coach|instructor/i.test(roleLabel);

  if (education) {
    const level = formatSelectedClasses(details?.educationLevel || []);
    const board = cleanTitlePart(details?.board, 18);
    const subject = compactList(details?.subjects, details?.customSubject);
    const course = cleanTitlePart(details?.degree, 30);
    const exam = cleanTitlePart(details?.exam, 28);
    const stream = cleanTitlePart(details?.stream, 20);
    const core = exam ? `${exam} Coach` : course ? `${course} Tutor` : stream ? `Inter ${stream} Tutor` : `${level || board ? `${level || board} Tutor` : "Tutor"}`;
    const base = finishTitle([details?.teachingFormat === "online" ? "Online" : undefined, board && !core.includes(board) ? board : undefined, core]);
    const suffix = subject && !core.toLowerCase().includes(subject.toLowerCase()) ? cleanTitlePart(subject) : "";
    return suffix && `${base} · ${suffix}`.length <= 72 ? `${base} · ${suffix}` : base;
  }

  const isConstruction = /construct|build|mason|carpent|paint|plumb|electric|repair|trade/.test(cat);
  const isHome = /house|home|clean|garden|care|beauty|salon/.test(cat);
  const isTransport = /transport|transit|deliver|driver|logistic|automotive/.test(cat);
  const isFood = /food|cook|kitchen|cater|restaurant/.test(cat);
  const usableRole = roleLabel && !/^(other|worker|service provider|general)$/i.test(roleLabel) ? roleLabel : "";
  const categoryFallback = cleanTitlePart(categoryName, 42);
  const base = usableRole || (isConstruction ? "Skilled Worker" : isHome ? "Home Help" : isTransport ? "Driver" : isFood ? "Kitchen Staff" : categoryFallback && !/^other$/i.test(categoryFallback) ? categoryFallback : "Local Work");
  const generic = /\b(needed|wanted)$/i.test(base) ? base : `${base} Needed`;
  const baseTitle = finishTitle([generic]);
  const detail = cleanTitlePart(qualifier, 34);
  return detail && `${baseTitle} · ${detail}`.length <= 72 ? `${baseTitle} · ${detail}` : baseTitle;
}

/** One title path shared by live previews and persisted job drafts. */
export function generateSuggestedJobTitle(
  category: string,
  categoryName: string,
  role: string,
  roleName: string,
  details?: CategoryDetails,
  answers?: DynamicJobAnswers,
): string {
  const dynamicTitle = generateDynamicJobTitle(category, role, answers || {});
  if (dynamicTitle.trim()) return dynamicTitle;
  return generateSmartTitle(category, categoryName, role, roleName, details);
}

/**
 * Individual School Classes (Nursery, LKG, UKG, Class 1 to Class 10)
 */
export const SCHOOL_PRE_PRIMARY = ["Nursery", "LKG", "UKG"] as const;
export const SCHOOL_PRIMARY = ["Class 1", "Class 2", "Class 3", "Class 4", "Class 5"] as const;
export const SCHOOL_MIDDLE = ["Class 6", "Class 7", "Class 8"] as const;
export const SCHOOL_HIGH = ["Class 9", "Class 10"] as const;

export const ALL_SCHOOL_CLASSES = [
  ...SCHOOL_PRE_PRIMARY,
  ...SCHOOL_PRIMARY,
  ...SCHOOL_MIDDLE,
  ...SCHOOL_HIGH,
] as const;

/**
 * Common Education Board / Curriculum Options (Clean short names)
 */
export const EDUCATION_BOARDS = [
  "SSC",
  "CBSE",
  "ICSE",
  "IB",
  "IGCSE",
  "Other",
] as const;

export const BOARD_DESCRIPTIONS: Record<string, string> = {
  SSC: "Telangana / State Board",
  CBSE: "Central Board",
  ICSE: "ICSE / ISC",
  IB: "International Baccalaureate",
  IGCSE: "Cambridge Board",
  Other: "Other Curriculum",
};

/**
 * Intermediate Streams (Clean short names)
 */
export const INTERMEDIATE_STREAMS = [
  "MPC",
  "BiPC",
  "CEC",
  "MEC",
  "HEC",
  "Other",
] as const;

export const STREAM_DESCRIPTIONS: Record<string, string> = {
  MPC: "Maths, Physics, Chemistry",
  BiPC: "Biology, Physics, Chemistry",
  CEC: "Civics, Economics, Commerce",
  MEC: "Maths, Economics, Commerce",
  HEC: "History, Economics, Civics",
  Other: "Other Groups / Vocational",
};

/**
 * Intermediate Years
 */
export const INTERMEDIATE_YEARS = [
  "Inter 1st Year (11th)",
  "Inter 2nd Year (12th)",
  "Both Years (11th & 12th)",
] as const;

/**
 * Competitive Exams (Clean short names)
 */
export const COMPETITIVE_EXAMS = [
  "JEE",
  "NEET",
  "EAMCET",
  "CA Foundation",
  "CLAT",
  "GATE",
  "UPSC",
  "Other",
] as const;

export const EXAM_DESCRIPTIONS: Record<string, string> = {
  JEE: "Main & Advanced",
  NEET: "Medical Entrance",
  EAMCET: "TG / AP EAPCET",
  "CA Foundation": "Commerce & CPT",
  CLAT: "Law Entrance",
  GATE: "Engineering & PSU",
  UPSC: "Civil Services / Govt",
  Other: "Other Competitive Exam",
};

/**
 * College / Degree Options
 */
export const COLLEGE_DEGREES = [
  "B.Tech / Engineering",
  "Degree (B.Sc / B.Com / B.A)",
  "BBA / BBM",
  "B.Pharmacy",
  "Postgraduate / Masters",
  "Other Degree",
] as const;

/**
 * Common Subjects by Level
 */
export const SUBJECT_OPTIONS: Record<string, string[]> = {
  school: [
    "All Subjects",
    "Mathematics",
    "Science",
    "Physics",
    "Chemistry",
    "Biology",
    "English",
    "Social Studies",
    "Hindi",
    "Telugu",
    "Computer Science",
    "Sanskrit",
    "Other",
  ],
  inter_mpc: [
    "All MPC Subjects",
    "Mathematics (1A/1B/2A/2B)",
    "Physics",
    "Chemistry",
    "English",
    "Sanskrit / Telugu",
    "Other",
  ],
  inter_bipc: [
    "All BiPC Subjects",
    "Botany",
    "Zoology",
    "Physics",
    "Chemistry",
    "English",
    "Other",
  ],
  inter_commerce: [
    "All Group Subjects",
    "Commerce & Accountancy",
    "Economics",
    "Civics / Political Science",
    "Mathematics",
    "English",
    "Other",
  ],
  college: [
    "Engineering Mathematics (M1/M2/M3)",
    "Data Structures & Algorithms",
    "Programming (Python / Java / C++)",
    "Financial Accounting",
    "Statistics & Quantitative Methods",
    "Micro / Macro Economics",
    "Organic / Inorganic Chemistry",
    "Other",
  ],
  competitive: [
    "Quantitative Aptitude",
    "Logical Reasoning",
    "Physics (JEE / NEET)",
    "Chemistry (JEE / NEET)",
    "Mathematics (JEE / EAMCET)",
    "Biology (NEET)",
    "General Studies & Current Affairs",
    "English & Verbal Ability",
    "Other",
  ],
};
