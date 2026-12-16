import type { CatalogueOption } from "./types";

export const SCHOOL_CLASSES: CatalogueOption[] = [
  { id: "nursery", group: "preschool", label: { en: "Nursery", te: "నర్సరీ", hi: "नर्सरी" }, shortLabel: { en: "Nursery", te: "నర్సరీ", hi: "नर्सरी" }, aliases: ["playgroup", "nursery", "pre-kg"], sortOrder: 1, isActive: true },
  { id: "lkg", group: "preschool", label: { en: "LKG", te: "ఎల్‌కేజీ (LKG)", hi: "एलकेजी (LKG)" }, shortLabel: { en: "LKG", te: "LKG", hi: "LKG" }, aliases: ["lower kg", "pp1", "lkg"], sortOrder: 2, isActive: true },
  { id: "ukg", group: "preschool", label: { en: "UKG", te: "యూకేజీ (UKG)", hi: "यूकेजी (UKG)" }, shortLabel: { en: "UKG", te: "UKG", hi: "UKG" }, aliases: ["upper kg", "pp2", "ukg", "kg"], sortOrder: 3, isActive: true },
  { id: "class-1", group: "primary", label: { en: "Class 1", te: "1వ తరగతి", hi: "कक्षा 1" }, shortLabel: { en: "Class 1", te: "1వ తరగతి", hi: "कक्षा 1" }, aliases: ["1", "1st", "first", "grade 1", "std 1"], sortOrder: 4, isActive: true },
  { id: "class-2", group: "primary", label: { en: "Class 2", te: "2వ తరగతి", hi: "कक्षा 2" }, shortLabel: { en: "Class 2", te: "2వ తరగతి", hi: "कक्षा 2" }, aliases: ["2", "2nd", "second", "grade 2"], sortOrder: 5, isActive: true },
  { id: "class-3", group: "primary", label: { en: "Class 3", te: "3వ తరగతి", hi: "कक्षा 3" }, shortLabel: { en: "Class 3", te: "3వ తరగతి", hi: "कक्षा 3" }, aliases: ["3", "3rd", "third", "grade 3"], sortOrder: 6, isActive: true },
  { id: "class-4", group: "primary", label: { en: "Class 4", te: "4వ తరగతి", hi: "कक्षा 4" }, shortLabel: { en: "Class 4", te: "4వ తరగతి", hi: "कक्षा 4" }, aliases: ["4", "4th", "fourth", "grade 4"], sortOrder: 7, isActive: true },
  { id: "class-5", group: "primary", label: { en: "Class 5", te: "5వ తరగతి", hi: "कक्षा 5" }, shortLabel: { en: "Class 5", te: "5వ తరగతి", hi: "कक्षा 5" }, aliases: ["5", "5th", "fifth", "grade 5"], sortOrder: 8, isActive: true },
  { id: "class-6", group: "secondary", label: { en: "Class 6", te: "6వ తరగతి", hi: "कक्षा 6" }, shortLabel: { en: "Class 6", te: "6వ తరగతి", hi: "कक्षा 6" }, aliases: ["6", "6th", "sixth", "grade 6"], sortOrder: 9, isActive: true },
  { id: "class-7", group: "secondary", label: { en: "Class 7", te: "7వ తరగతి", hi: "कक्षा 7" }, shortLabel: { en: "Class 7", te: "7వ తరగతి", hi: "कक्षा 7" }, aliases: ["7", "7th", "seventh", "grade 7"], sortOrder: 10, isActive: true },
  { id: "class-8", group: "secondary", label: { en: "Class 8", te: "8వ తరగతి", hi: "कक्षा 8" }, shortLabel: { en: "Class 8", te: "8వ తరగతి", hi: "कक्षा 8" }, aliases: ["8", "8th", "eighth", "grade 8"], sortOrder: 11, isActive: true },
  { id: "class-9", group: "secondary", label: { en: "Class 9", te: "9వ తరగతి", hi: "कक्षा 9" }, shortLabel: { en: "Class 9", te: "9వ తరగతి", hi: "कक्षा 9" }, aliases: ["9", "9th", "ninth", "grade 9"], sortOrder: 12, isActive: true },
  { id: "class-10", group: "secondary", label: { en: "Class 10 (SSC / Board)", te: "10వ తరగతి (బోర్డ్)", hi: "कक्षा 10 (बोर्ड)" }, shortLabel: { en: "Class 10", te: "10వ తరగతి", hi: "कक्षा 10" }, aliases: ["10", "10th", "tenth", "ssc", "matric", "board"], sortOrder: 13, isActive: true },
  { id: "class-11", group: "senior_secondary", label: { en: "Class 11 (Inter 1st Yr)", te: "11వ తరగతి (ఇంటర్ 1st)", hi: "कक्षा 11 (इंटर 1st)" }, shortLabel: { en: "Class 11", te: "11వ (ఇంటర్ 1)", hi: "कक्षा 11" }, aliases: ["11", "11th", "inter 1", "inter 1st year", "+1", "junior inter"], sortOrder: 14, isActive: true },
  { id: "class-12", group: "senior_secondary", label: { en: "Class 12 (Inter 2nd Yr)", te: "12వ తరగతి (ఇంటర్ 2nd)", hi: "कक्षा 12 (इंटर 2nd)" }, shortLabel: { en: "Class 12", te: "12వ (ఇంటర్ 2)", hi: "कक्षा 12" }, aliases: ["12", "12th", "inter 2", "inter 2nd year", "+2", "senior inter", "puc"], sortOrder: 15, isActive: true },
];

export const SENIOR_SECONDARY_CLASS_IDS = new Set(["class-11", "class-12"]);
export const PRESCHOOL_CLASS_IDS = new Set(["nursery", "lkg", "ukg"]);
export const EARLY_PRIMARY_CLASS_IDS = new Set(["nursery", "lkg", "ukg", "class-1", "class-2"]);
export const PRIMARY_CLASS_IDS = new Set(["class-1", "class-2", "class-3", "class-4", "class-5"]);
export const SECONDARY_CLASS_IDS = new Set(["class-6", "class-7", "class-8", "class-9", "class-10"]);

export const SCHOOL_BOARDS: CatalogueOption[] = [
  {
    id: "state-board",
    label: { en: "SSC / State Board", te: "SSC / స్టేట్ బోర్డ్", hi: "SSC / राज्य बोर्ड" },
    shortLabel: { en: "SSC", te: "SSC", hi: "SSC" },
    subtitle: { en: "State Board", te: "రాష్ట్ర బోర్డు", hi: "राज्य बोर्ड" },
    aliases: ["ssc", "state board", "ts", "ap", "telangana", "andhra", "up board", "maharashtra"],
    sortOrder: 1,
    isActive: true,
  },
  {
    id: "cbse",
    label: { en: "CBSE", te: "CBSE", hi: "CBSE" },
    shortLabel: { en: "CBSE", te: "CBSE", hi: "CBSE" },
    subtitle: { en: "Central Board", te: "సెంట్రల్ బోర్డ్", hi: "केंद्रीय बोर्ड" },
    aliases: ["cbse", "ncert", "kendriya"],
    sortOrder: 2,
    isActive: true,
  },
  {
    id: "icse-cisce",
    label: { en: "ICSE / CISCE", te: "ICSE / CISCE", hi: "ICSE / CISCE" },
    shortLabel: { en: "ICSE", te: "ICSE", hi: "ICSE" },
    subtitle: { en: "CISCE", te: "CISCE బోర్డ్", hi: "CISCE बोर्ड" },
    aliases: ["icse", "cisce"],
    sortOrder: 3,
    isActive: true,
  },
  {
    id: "isc",
    label: { en: "ISC (CISCE Class 11–12)", te: "ISC (ఇంటర్ CISCE)", hi: "ISC (CISCE 11-12)" },
    shortLabel: { en: "ISC", te: "ISC", hi: "ISC" },
    subtitle: { en: "CISCE Senior", te: "CISCE ఇంటర్", hi: "CISCE सीनियर" },
    aliases: ["isc", "cisce 11", "cisce 12"],
    applicableTo: ["class-11", "class-12"],
    sortOrder: 4,
    isActive: true,
  },
  {
    id: "ib",
    label: { en: "IB", te: "IB", hi: "IB" },
    shortLabel: { en: "IB", te: "IB", hi: "IB" },
    subtitle: { en: "International", te: "ఇంటర్నేషనల్", hi: "इंटरनेशनल" },
    aliases: ["ib", "pyp", "myp", "dp", "international baccalaureate"],
    sortOrder: 5,
    isActive: true,
  },
  {
    id: "cambridge-igcse",
    label: { en: "IGCSE", te: "IGCSE", hi: "IGCSE" },
    shortLabel: { en: "IGCSE", te: "IGCSE", hi: "IGCSE" },
    subtitle: { en: "Cambridge", te: "కేంబ్రిడ్జ్", hi: "कैम्ब्रिज" },
    aliases: ["cambridge", "igcse", "o level", "a level"],
    sortOrder: 6,
    isActive: true,
  },
  {
    id: "nios",
    label: { en: "NIOS", te: "NIOS", hi: "NIOS" },
    shortLabel: { en: "NIOS", te: "NIOS", hi: "NIOS" },
    subtitle: { en: "Open schooling", te: "ఓపెన్ స్కూలింగ్", hi: "ओपन स्कूलिंग" },
    aliases: ["nios", "open school", "private board"],
    sortOrder: 7,
    isActive: true,
  },
  {
    id: "other",
    label: { en: "Other", te: "ఇతర బోర్డు", hi: "अन्य" },
    shortLabel: { en: "Other", te: "ఇతర", hi: "अन्य" },
    subtitle: { en: "Another board", te: "వేరే బోర్డు పేరు", hi: "कोई अन्य बोर्ड" },
    aliases: ["other", "custom board"],
    sortOrder: 8,
    isActive: true,
  },
  {
    id: "not-sure",
    label: { en: "Not sure", te: "తెలియదు", hi: "पता नहीं" },
    shortLabel: { en: "Not sure", te: "తెలియదు", hi: "पता नहीं" },
    subtitle: { en: "I don't know", te: "నాకు తెలియదు", hi: "मुझे नहीं पता" },
    aliases: ["not sure", "dont know", "unknown"],
    sortOrder: 9,
    isActive: true,
  },
];

export const SCHOOL_BOARD_STATES: CatalogueOption[] = [
  { id: "telangana", label: { en: "Telangana (TS SSC / BIE)", te: "తెలంగాణ బోర్డు", hi: "तेलंगाना बोर्ड" }, aliases: ["ts", "telangana", "tsbie"], sortOrder: 1, isActive: true },
  { id: "andhra-pradesh", label: { en: "Andhra Pradesh (AP SSC / BIE)", te: "ఆంధ్రప్రదేశ్ బోర్డు", hi: "आंध्र प्रदेश बोर्ड" }, aliases: ["ap", "andhra", "bieap"], sortOrder: 2, isActive: true },
  { id: "karnataka", label: { en: "Karnataka State Board / PUC", te: "కర్ణాటక బోర్డు", hi: "कर्नाटक बोर्ड" }, aliases: ["ka", "karnataka", "sslc", "puc"], sortOrder: 3, isActive: true },
  { id: "maharashtra", label: { en: "Maharashtra SSC / HSC", te: "మహారాష్ట్ర బోర్డు", hi: "महाराष्ट्र बोर्ड" }, aliases: ["mh", "maharashtra", "hsc"], sortOrder: 4, isActive: true },
  { id: "other-state", label: { en: "Other State Board", te: "ఇతర రాష్ట్ర బోర్డు", hi: "अन्य राज्य बोर्ड" }, aliases: ["state", "other state"], sortOrder: 5, isActive: true },
];

export const SCHOOL_STREAMS: CatalogueOption[] = [
  { id: "mpc", label: { en: "MPC (Maths, Physics, Chemistry)", te: "MPC (గణితం, ఫిజిక్స్, కెమిస్ట్రీ)", hi: "MPC (गणित, भौतिकी, रसायन)" }, shortLabel: { en: "MPC", te: "MPC", hi: "MPC" }, aliases: ["mpc", "pcm", "maths science"], applicableTo: ["class-11", "class-12"], sortOrder: 1, isActive: true },
  { id: "bipc", label: { en: "BiPC / PCB (Biology, Physics, Chemistry)", te: "BiPC (జీవశాస్త్రం, ఫిజిక్స్, కెమిస్ట్రీ)", hi: "BiPC / PCB (जीवविज्ञान)" }, shortLabel: { en: "BiPC", te: "BiPC", hi: "BiPC" }, aliases: ["bipc", "pcb", "medical stream"], applicableTo: ["class-11", "class-12"], sortOrder: 2, isActive: true },
  { id: "cec", label: { en: "CEC (Civics, Economics, Commerce)", te: "CEC", hi: "CEC" }, shortLabel: { en: "CEC", te: "CEC", hi: "CEC" }, aliases: ["cec"], applicableTo: ["class-11", "class-12"], sortOrder: 3, isActive: true },
  { id: "mec", label: { en: "MEC (Maths, Economics, Commerce)", te: "MEC", hi: "MEC" }, shortLabel: { en: "MEC", te: "MEC", hi: "MEC" }, aliases: ["mec"], applicableTo: ["class-11", "class-12"], sortOrder: 4, isActive: true },
  { id: "hec", label: { en: "HEC (History, Economics, Civics)", te: "HEC", hi: "HEC" }, shortLabel: { en: "HEC", te: "HEC", hi: "HEC" }, aliases: ["hec"], applicableTo: ["class-11", "class-12"], sortOrder: 5, isActive: true },
  { id: "science", label: { en: "Science", te: "సైన్స్", hi: "विज्ञान" }, shortLabel: { en: "Science", te: "సైన్స్", hi: "विज्ञान" }, aliases: ["pcmb", "science"], applicableTo: ["class-11", "class-12"], sortOrder: 6, isActive: true },
  { id: "commerce", label: { en: "Commerce", te: "కామర్స్", hi: "कॉमर्स" }, shortLabel: { en: "Commerce", te: "కామర్స్", hi: "कॉमर्स" }, aliases: ["commerce", "accounts"], applicableTo: ["class-11", "class-12"], sortOrder: 7, isActive: true },
  { id: "humanities", label: { en: "Arts / Humanities", te: "ఆర్ట్స్", hi: "कला" }, shortLabel: { en: "Arts", te: "ఆర్ట్స్", hi: "कला" }, aliases: ["arts", "humanities"], applicableTo: ["class-11", "class-12"], sortOrder: 8, isActive: true },
  { id: "other", label: { en: "Other", te: "ఇతర", hi: "अन्य" }, shortLabel: { en: "Other", te: "ఇతర", hi: "अन्य" }, aliases: ["other", "general"], applicableTo: ["class-11", "class-12"], sortOrder: 9, isActive: true },
  { id: "not-sure", label: { en: "Not sure", te: "తెలియదు", hi: "पता नहीं" }, shortLabel: { en: "Not sure", te: "తెలియదు", hi: "पता नहीं" }, aliases: ["not sure", "unknown"], applicableTo: ["class-11", "class-12"], sortOrder: 10, isActive: true },
];

export const SCHOOL_SUBJECTS: CatalogueOption[] = [
  // Convenience & Preschool
  { id: "all-subjects", group: "foundation", label: { en: "All Subjects", te: "అన్ని సబ్జెక్టులు", hi: "सभी विषय" }, aliases: ["all", "all subjects", "sarva", "అన్ని"], applicableTo: ["nursery", "lkg", "ukg", "class-1", "class-2", "class-3", "class-4", "class-5", "class-6", "class-7", "class-8"], sortOrder: 1, isActive: true },
  { id: "phonics-reading", group: "foundation", label: { en: "Phonics & Reading", te: "ఫోనిక్స్ & రీడింగ్", hi: "फ़ोनिक्स और पठन" }, aliases: ["phonics", "reading", "alphabet", "jolly phonics"], applicableTo: ["nursery", "lkg", "ukg", "class-1", "class-2", "class-3"], sortOrder: 2, isActive: true },
  { id: "handwriting", group: "foundation", label: { en: "Handwriting & Basics", te: "చేతివ్రాత & బేసిక్స్", hi: "हस्तलेखन और बेसिक्स" }, aliases: ["writing", "cursive", "handwriting"], applicableTo: ["nursery", "lkg", "ukg", "class-1", "class-2", "class-3", "class-4", "class-5"], sortOrder: 3, isActive: true },
  { id: "homework-support", group: "foundation", label: { en: "Daily Homework Help", te: "రోజువారీ హోంవర్క్ సహాయం", hi: "दैनिक होमवर्क सहायता" }, aliases: ["homework", "school work", "assignment"], applicableTo: ["lkg", "ukg", "class-1", "class-2", "class-3", "class-4", "class-5", "class-6", "class-7", "class-8", "class-9"], sortOrder: 4, isActive: true },

  // Core Subjects
  { id: "mathematics", group: "core", label: { en: "Maths", te: "గణితం", hi: "गणित" }, shortLabel: { en: "Maths", te: "గణితం", hi: "गणित" }, aliases: ["math", "maths", "mathematics", "ganit", "ganitham", "గణితం", "गणित", "arithmetic", "algebra", "geometry", "trigonometry", "calculus"], applicableTo: ["class-1", "class-2", "class-3", "class-4", "class-5", "class-6", "class-7", "class-8", "class-9", "class-10", "class-11", "class-12", "mpc", "mec", "science", "commerce"], sortOrder: 10, isActive: true },
  { id: "physics", group: "senior_science", label: { en: "Physics", te: "ఫిజిక్స్", hi: "भौतिक विज्ञान" }, shortLabel: { en: "Physics", te: "ఫిజిక్స్", hi: "भौतिकी" }, aliases: ["physics", "phy", "భౌతిక", "भौतिक"], applicableTo: ["class-8", "class-9", "class-10", "class-11", "class-12", "mpc", "bipc", "science"], sortOrder: 11, isActive: true },
  { id: "chemistry", group: "senior_science", label: { en: "Chemistry", te: "కెమిస్ట్రీ", hi: "रसायन विज्ञान" }, shortLabel: { en: "Chemistry", te: "కెమిస్ట్రీ", hi: "रसायन" }, aliases: ["chemistry", "chem", "organic", "inorganic", "రసాయన", "रसायन"], applicableTo: ["class-8", "class-9", "class-10", "class-11", "class-12", "mpc", "bipc", "science"], sortOrder: 12, isActive: true },
  { id: "biology", group: "senior_science", label: { en: "Biology", te: "జీవశాస్త్రం", hi: "जीव विज्ञान" }, shortLabel: { en: "Biology", te: "బయాలజీ", hi: "जीवविज्ञान" }, aliases: ["biology", "bio", "జీవశాస్త్రం", "जीवविज्ञान"], applicableTo: ["class-8", "class-9", "class-10", "class-11", "class-12", "bipc", "science"], sortOrder: 13, isActive: true },
  { id: "science", group: "core", label: { en: "Science", te: "సైన్స్", hi: "विज्ञान" }, aliases: ["science", "vigyan", "సైన్స్", "विज्ञान"], applicableTo: ["class-1", "class-2", "class-3", "class-4", "class-5", "class-6", "class-7", "class-8", "class-9", "class-10"], sortOrder: 14, isActive: true },
  { id: "english", group: "core", label: { en: "English", te: "ఇంగ్లీష్", hi: "अंग्रेजी" }, aliases: ["english", "grammar", "literature", "ఇంగ్లీష్", "अंग्रेजी"], applicableTo: ["nursery", "lkg", "ukg", "class-1", "class-2", "class-3", "class-4", "class-5", "class-6", "class-7", "class-8", "class-9", "class-10", "class-11", "class-12"], sortOrder: 15, isActive: true },
  { id: "environmental-studies", group: "core", label: { en: "EVS", te: "EVS (పరిసరాల విజ్ఞానం)", hi: "EVS (पर्यावरण)" }, aliases: ["evs", "environmental studies"], applicableTo: ["nursery", "lkg", "ukg", "class-1", "class-2", "class-3", "class-4", "class-5"], sortOrder: 16, isActive: true },
  { id: "social-studies", group: "core", label: { en: "Social Studies", te: "సోషల్ స్టడీస్", hi: "सामाजिक विज्ञान" }, aliases: ["social", "sst", "history civics geography"], applicableTo: ["class-3", "class-4", "class-5", "class-6", "class-7", "class-8", "class-9", "class-10"], sortOrder: 17, isActive: true },

  // Regional & Additional Languages
  { id: "telugu", group: "languages", label: { en: "Telugu", te: "తెలుగు", hi: "तेलुगु" }, aliases: ["telugu", "తెలుగు", "तेलुगु"], applicableTo: ["nursery", "lkg", "ukg", "class-1", "class-2", "class-3", "class-4", "class-5", "class-6", "class-7", "class-8", "class-9", "class-10", "class-11", "class-12"], sortOrder: 20, isActive: true },
  { id: "hindi", group: "languages", label: { en: "Hindi", te: "హిందీ", hi: "हिंदी" }, aliases: ["hindi", "హిందీ", "हिंदी"], applicableTo: ["nursery", "lkg", "ukg", "class-1", "class-2", "class-3", "class-4", "class-5", "class-6", "class-7", "class-8", "class-9", "class-10", "class-11", "class-12"], sortOrder: 21, isActive: true },
  { id: "sanskrit", group: "languages", label: { en: "Sanskrit", te: "సంస్కృతం", hi: "संस्कृत" }, aliases: ["sanskrit", "సంస్కృతం", "संस्कृत"], applicableTo: ["class-6", "class-7", "class-8", "class-9", "class-10", "class-11", "class-12"], sortOrder: 22, isActive: true },
  { id: "urdu", group: "languages", label: { en: "Urdu", te: "ఉర్దూ", hi: "उर्दू" }, aliases: ["urdu", "ఉర్దూ", "उर्दू"], applicableTo: ["class-1", "class-2", "class-3", "class-4", "class-5", "class-6", "class-7", "class-8", "class-9", "class-10", "class-11", "class-12"], sortOrder: 23, isActive: true },
  { id: "french", group: "languages", label: { en: "French", te: "ఫ్రెంచ్", hi: "फ्रेंच" }, aliases: ["french"], applicableTo: ["class-4", "class-5", "class-6", "class-7", "class-8", "class-9", "class-10", "class-11", "class-12"], sortOrder: 24, isActive: true },

  // Senior Secondary Specialized
  { id: "botany", group: "senior_science", label: { en: "Botany", te: "వృక్షశాస్త్రం (Botany)", hi: "वनस्पति विज्ञान" }, shortLabel: { en: "Botany", te: "బోటనీ", hi: "बॉटनी" }, aliases: ["botany", "plant biology"], applicableTo: ["class-11", "class-12", "bipc", "science"], sortOrder: 30, isActive: true },
  { id: "zoology", group: "senior_science", label: { en: "Zoology", te: "జంతుశాస్త్రం (Zoology)", hi: "प्राणि विज्ञान" }, shortLabel: { en: "Zoology", te: "జువాలజీ", hi: "ज़ूलॉजी" }, aliases: ["zoology", "animal biology"], applicableTo: ["class-11", "class-12", "bipc", "science"], sortOrder: 31, isActive: true },
  { id: "computer-science", group: "senior_science", label: { en: "Computer Science", te: "కంప్యూటర్ సైన్స్", hi: "कंप्यूटर साइंस" }, aliases: ["computer", "cs", "python", "ip", "informatics"], applicableTo: ["class-6", "class-7", "class-8", "class-9", "class-10", "class-11", "class-12", "mpc", "science", "commerce"], sortOrder: 32, isActive: true },

  // Commerce & Humanities
  { id: "economics", group: "commerce_humanities", label: { en: "Economics", te: "ఎకనామిక్స్", hi: "अर्थशास्त्र" }, aliases: ["economics", "eco", "microeconomics", "macroeconomics"], applicableTo: ["class-9", "class-10", "class-11", "class-12", "cec", "mec", "hec", "commerce", "humanities"], sortOrder: 40, isActive: true },
  { id: "commerce-business", group: "commerce_humanities", label: { en: "Commerce", te: "కామర్స్", hi: "वाणिज्य (Commerce)" }, shortLabel: { en: "Commerce", te: "కామర్స్", hi: "कॉमर्स" }, aliases: ["business studies", "commerce", "bst"], applicableTo: ["class-11", "class-12", "cec", "mec", "commerce"], sortOrder: 41, isActive: true },
  { id: "accountancy", group: "commerce_humanities", label: { en: "Accountancy", te: "అకౌంటెన్సీ", hi: "लेखाशास्त्र" }, aliases: ["accounts", "accountancy", "book keeping"], applicableTo: ["class-11", "class-12", "cec", "mec", "commerce"], sortOrder: 42, isActive: true },
  { id: "civics-polity", group: "commerce_humanities", label: { en: "Civics", te: "సివిక్స్", hi: "नागरिक शास्त्र" }, aliases: ["civics", "political science", "polity"], applicableTo: ["class-8", "class-9", "class-10", "class-11", "class-12", "cec", "hec", "humanities"], sortOrder: 43, isActive: true },
  { id: "history", group: "commerce_humanities", label: { en: "History", te: "చరిత్ర", hi: "इतिहास" }, aliases: ["history", "చరిత్ర", "इतिहास"], applicableTo: ["class-8", "class-9", "class-10", "class-11", "class-12", "hec", "humanities"], sortOrder: 44, isActive: true },
  { id: "geography", group: "commerce_humanities", label: { en: "Geography", te: "భూగోళం", hi: "भूगोल" }, aliases: ["geography", "భూగోళం", "भूगोल"], applicableTo: ["class-8", "class-9", "class-10", "class-11", "class-12", "humanities"], sortOrder: 45, isActive: true },

  // Controlled fallback for legitimate unlisted subjects (moderated)
  { id: "other-subject", group: "other", label: { en: "Other", te: "ఇతర సబ్జెక్ట్", hi: "अन्य" }, aliases: ["other", "custom subject"], sortOrder: 99, isActive: true },
];

export const LEARNER_LEVELS: CatalogueOption[] = [
  { id: "foundation", label: { en: "Needs strong basics / extra patience", te: "బేసిక్స్ నుండి నెమ్మదిగా చెప్పాలి", hi: "बुनियादी समझ मजबूत करनी है" }, aliases: ["weak", "slow learner", "basics", "remedial"], sortOrder: 1, isActive: true },
  { id: "regular", label: { en: "Regular school pace", te: "రెగ్యులర్ స్కూల్ స్థాయి", hi: "सामान्य स्कूल स्तर" }, aliases: ["average", "regular", "normal"], sortOrder: 2, isActive: true },
  { id: "advanced", label: { en: "High scorer / Olympiad prep", te: "అడ్వాన్స్‌డ్ / ర్యాంక్ తయారీ", hi: "उच्च स्कोर / ओलंपियाड तैयारी" }, aliases: ["topper", "advanced", "olympiad"], sortOrder: 3, isActive: true },
];

export const INSTRUCTION_MEDIUMS: CatalogueOption[] = [
  { id: "english", label: { en: "English Medium", te: "ఇంగ్లీష్ మీడియం", hi: "अंग्रेजी माध्यम" }, aliases: ["english medium", "em"], sortOrder: 1, isActive: true },
  { id: "telugu", label: { en: "Telugu Medium", te: "తెలుగు మీడియం", hi: "तेलुगु माध्यम" }, aliases: ["telugu medium", "tm"], sortOrder: 2, isActive: true },
  { id: "hindi", label: { en: "Hindi Medium", te: "హిందీ మీడియం", hi: "हिंदी माध्यम" }, aliases: ["hindi medium", "hm"], sortOrder: 3, isActive: true },
  { id: "bilingual", label: { en: "Bilingual (English + Local)", te: "రెండు భాషల్లో (ఇంగ్లీష్ + తెలుగు/హిందీ)", hi: "द्विभाषी (अंग्रेजी + स्थानीय)" }, aliases: ["bilingual", "mixed"], sortOrder: 4, isActive: true },
];

export function filterSchoolBoardsForClasses(classIds: readonly string[]): CatalogueOption[] {
  const hasSenior = classIds.some((id) => SENIOR_SECONDARY_CLASS_IDS.has(id));
  return SCHOOL_BOARDS.filter((opt) => {
    if (opt.isActive === false) return false;
    if (!opt.applicableTo || opt.applicableTo.length === 0) return true;
    return hasSenior && opt.applicableTo.some((c) => SENIOR_SECONDARY_CLASS_IDS.has(c));
  });
}

export function filterSchoolStreamsForBoard(boardId?: string): CatalogueOption[] {
  if (boardId === "cbse" || boardId === "icse-cisce" || boardId === "isc" || boardId === "ib" || boardId === "cambridge-igcse") {
    const preferredOrder = ["science", "commerce", "humanities", "mpc", "bipc", "cec", "mec", "hec", "other", "not-sure"];
    return [...SCHOOL_STREAMS].sort(
      (a, b) => preferredOrder.indexOf(a.id) - preferredOrder.indexOf(b.id),
    );
  }
  return SCHOOL_STREAMS.filter((s) => s.id !== "hec");
}

export function hasIncompatibleClassMix(classIds: readonly string[]): boolean {
  if (classIds.length <= 1) return false;
  const hasEarly = classIds.some((id) => EARLY_PRIMARY_CLASS_IDS.has(id));
  const hasPrimary = classIds.some((id) => PRIMARY_CLASS_IDS.has(id));
  const hasSenior = classIds.some((id) => SENIOR_SECONDARY_CLASS_IDS.has(id));
  const hasHigh = classIds.some((id) => id === "class-9" || id === "class-10" || SENIOR_SECONDARY_CLASS_IDS.has(id));
  return (hasEarly && hasHigh) || (hasPrimary && hasSenior);
}

export function filterSchoolSubjectsForContext(
  classIdOrIds?: string | readonly string[],
  streamId?: string,
): CatalogueOption[] {
  const classIds = Array.isArray(classIdOrIds)
    ? classIdOrIds
    : classIdOrIds
      ? [classIdOrIds]
      : [];

  if (classIds.length === 0) {
    return SCHOOL_SUBJECTS.filter((opt) => opt.isActive !== false);
  }

  const hasSeniorOnly = classIds.every((id) => SENIOR_SECONDARY_CLASS_IDS.has(id));
  const hasAnySenior = classIds.some((id) => SENIOR_SECONDARY_CLASS_IDS.has(id));
  const shouldFilterByStream =
    hasSeniorOnly &&
    Boolean(streamId) &&
    streamId !== "general" &&
    streamId !== "other" &&
    streamId !== "not-sure";

  const matched = SCHOOL_SUBJECTS.filter((opt) => {
    if (opt.isActive === false) return false;
    if (opt.id === "other-subject") return true;
    if (!opt.applicableTo || opt.applicableTo.length === 0) return true;
    const matchesClass = classIds.some((cid) => opt.applicableTo!.includes(cid));
    if (!matchesClass) return false;
    if (shouldFilterByStream && hasAnySenior) {
      if (opt.id === "english" || opt.group === "languages") return true;
      return opt.applicableTo.includes(streamId!);
    }
    return true;
  });

  return matched.length > 0 ? matched : SCHOOL_SUBJECTS.filter((opt) => opt.isActive !== false);
}
