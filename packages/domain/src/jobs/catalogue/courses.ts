import type { CatalogueOption } from "./types";

export const COLLEGE_COURSES: CatalogueOption[] = [
  { id: "btech-be", label: { en: "B.Tech / B.E.", te: "బీటెక్ / బీఈ", hi: "बी.टेक / बी.ई." }, aliases: ["btech", "be", "engineering", "engg"], sortOrder: 1 },
  { id: "diploma-polytechnic", label: { en: "Diploma / Polytechnic", te: "డిప్లొమా / పాలిటెక్నిక్", hi: "डिप्लोमा / पॉलिटेक्निक" }, aliases: ["polytechnic", "diploma", "sbtet"], sortOrder: 2 },
  { id: "bsc", label: { en: "B.Sc", te: "బీఎస్సీ (B.Sc)", hi: "बी.एससी (B.Sc)" }, aliases: ["bsc", "science degree"], sortOrder: 3 },
  { id: "bcom", label: { en: "B.Com", te: "బీకామ్ (B.Com)", hi: "बी.कॉम (B.Com)" }, aliases: ["bcom", "commerce degree", "accounting"], sortOrder: 4 },
  { id: "bba", label: { en: "BBA / BBM", te: "బీబీఏ (BBA)", hi: "बी.बी.ए (BBA)" }, aliases: ["bba", "management degree"], sortOrder: 5 },
  { id: "bca", label: { en: "BCA", te: "బీసీఏ (BCA)", hi: "बी.सी.ए (BCA)" }, aliases: ["bca", "computer applications"], sortOrder: 6 },
  { id: "ba", label: { en: "B.A.", te: "బీఏ (B.A.)", hi: "बी.ए. (B.A.)" }, aliases: ["ba", "arts degree"], sortOrder: 7 },
  { id: "mbbs-allied", label: { en: "MBBS / BDS / Nursing / Allied", te: "ఎంబీబీఎస్ / నర్సింగ్", hi: "एमबीबीएस / नर्सिंग" }, aliases: ["mbbs", "nursing", "bpt", "bds", "medical"], sortOrder: 8 },
  { id: "pharmacy", label: { en: "B.Pharm / D.Pharm / Pharm.D", te: "బీఫార్మసీ / డీఫార్మసీ", hi: "बी.फार्मा / डी.फार्मा" }, aliases: ["bpharm", "dpharm", "pharmacy"], sortOrder: 9 },
  { id: "mba", label: { en: "MBA / PGDM", te: "ఎంబీఏ (MBA)", hi: "एम.बी.ए (MBA)" }, aliases: ["mba", "pgdm"], sortOrder: 10 },
  { id: "mca", label: { en: "MCA / M.Sc CS", te: "ఎంసీఏ (MCA)", hi: "एम.सी.ए (MCA)" }, aliases: ["mca", "msc cs"], sortOrder: 11 },
  { id: "mtech-msc", label: { en: "M.Tech / M.Sc / M.Com / LLB", te: "ఎంటెక్ / ఎంఎస్సీ / ఎల్ఎల్బీ", hi: "एम.टेक / एम.एससी / एलएलबी" }, aliases: ["mtech", "msc", "mcom", "llb", "pg"], sortOrder: 12 },
];

export const COLLEGE_BRANCHES: CatalogueOption[] = [
  { id: "cse-it", label: { en: "CSE / IT / Software", te: "సీఎస్ఈ / ఐటీ", hi: "सीएसई / आईटी" }, applicableTo: ["btech-be", "diploma-polytechnic", "bca", "mca", "mtech-msc"], aliases: ["cse", "it", "cs", "computer science"], sortOrder: 1 },
  { id: "ai-ds", label: { en: "AI, ML & Data Science", te: "ఏఐ, ఎంఎల్ & డేటా సైన్స్", hi: "AI, ML और डेटा साइंस" }, applicableTo: ["btech-be", "bsc", "bca", "mca", "mtech-msc"], aliases: ["ai", "aiml", "ml", "data science"], sortOrder: 2 },
  { id: "ece", label: { en: "ECE (Electronics & Comm.)", te: "ఈసీఈ (ఎలక్ట్రానిక్స్)", hi: "ईसीई (इलेक्ट्रॉनिक्स)" }, applicableTo: ["btech-be", "diploma-polytechnic", "mtech-msc"], aliases: ["ece", "electronics"], sortOrder: 3 },
  { id: "eee", label: { en: "EEE (Electrical)", te: "ఈఈఈ (ఎలక్ట్రికల్)", hi: "ईईई (इलेक्ट्रिकल)" }, applicableTo: ["btech-be", "diploma-polytechnic", "mtech-msc"], aliases: ["eee", "electrical"], sortOrder: 4 },
  { id: "mechanical", label: { en: "Mechanical / Automobile", te: "మెకానికల్", hi: "मैकेनिकल" }, applicableTo: ["btech-be", "diploma-polytechnic", "mtech-msc"], aliases: ["mech", "mechanical"], sortOrder: 5 },
  { id: "civil", label: { en: "Civil Engineering", te: "సివిల్ ఇంజనీరింగ్", hi: "सिविल इंजीनियरिंग" }, applicableTo: ["btech-be", "diploma-polytechnic", "mtech-msc"], aliases: ["civil", "structural"], sortOrder: 6 },
  { id: "commerce-finance", label: { en: "Accounting / Finance / Tax", te: "అకౌంటింగ్ / ఫైనాన్స్", hi: "अकाउंटिंग / फाइनेंस" }, applicableTo: ["bcom", "bba", "mba", "mtech-msc"], aliases: ["accounting", "finance", "taxation", "commerce"], sortOrder: 7 },
  { id: "maths-stats", label: { en: "Mathematics / Statistics", te: "మ్యాథ్స్ / స్టాటిస్టిక్స్", hi: "गणित / सांख्यिकी" }, applicableTo: ["bsc", "ba", "bcom", "btech-be", "mtech-msc"], aliases: ["maths", "statistics", "msc maths"], sortOrder: 8 },
  { id: "physics-chem-bio", label: { en: "Physics / Chemistry / Life Sciences", te: "ఫిజిక్స్ / కెమిస్ట్రీ / లైఫ్ సైన్సెస్", hi: "भौतिकी / रसायन / जीवविज्ञान" }, applicableTo: ["bsc", "pharmacy", "mbbs-allied", "mtech-msc"], aliases: ["biotech", "microbiology", "chemistry", "physics"], sortOrder: 9 },
  { id: "medical-nursing", label: { en: "Medical / Nursing / Pharmacy", te: "మెడికల్ / నర్సింగ్ / ఫార్మసీ", hi: "मेडिकल / नर्सिंग / फार्मेसी" }, applicableTo: ["mbbs-allied", "pharmacy"], aliases: ["anatomy", "physiology", "pharmacology", "nursing"], sortOrder: 10 },
  { id: "general-degree", label: { en: "General / All Specialization", te: "జనరల్ / ఇతర బ్రాంచ్", hi: "सामान्य / अन्य शाखा" }, aliases: ["general", "other"], sortOrder: 11 },
];

export const COLLEGE_YEARS: CatalogueOption[] = [
  { id: "year-1", label: { en: "1st Year (Sem 1–2)", te: "1వ సంవత్సరం (Sem 1–2)", hi: "पहला वर्ष (Sem 1–2)" }, aliases: ["1st year", "sem 1", "sem 2", "first year"], sortOrder: 1 },
  { id: "year-2", label: { en: "2nd Year (Sem 3–4)", te: "2వ సంవత్సరం (Sem 3–4)", hi: "दूसरा वर्ष (Sem 3–4)" }, aliases: ["2nd year", "sem 3", "sem 4", "second year"], sortOrder: 2 },
  { id: "year-3", label: { en: "3rd Year (Sem 5–6)", te: "3వ సంవత్సరం (Sem 5–6)", hi: "तीसरा वर्ष (Sem 5–6)" }, aliases: ["3rd year", "sem 5", "sem 6", "third year"], sortOrder: 3 },
  { id: "year-4", label: { en: "4th Year (Sem 7–8)", te: "4వ సంవత్సరం (Sem 7–8)", hi: "चौथा वर्ष (Sem 7–8)" }, aliases: ["4th year", "sem 7", "sem 8", "final year"], sortOrder: 4 },
  { id: "backlog-all", label: { en: "Supplementary / Backlog Prep", te: "బ్యాక్‌లాగ్ / సప్లిమెంటరీ", hi: "बैकलॉग / सप्लीमेंट्री तैयारी" }, aliases: ["backlog", "arrears", "supplementary", "supply"], sortOrder: 5 },
];

export const COLLEGE_PURPOSES: CatalogueOption[] = [
  { id: "regular-semester", label: { en: "Regular Semester Exams", te: "రెగ్యులర్ సెమిస్టర్ పరీక్షలు", hi: "नियमित सेमेस्टर परीक्षा" }, aliases: ["regular", "semester"], sortOrder: 1 },
  { id: "backlogs-supplementary", label: { en: "Clear Backlogs / Supply", te: "బ్యాక్‌లాగ్స్ క్లియర్ చేయడానికి", hi: "बैकलॉग क्लियर करने के लिए" }, aliases: ["backlog", "supply", "arrear"], sortOrder: 2 },
  { id: "lab-viva", label: { en: "Lab / Practicals / Viva", te: "ల్యాబ్ / ప్రాక్టికల్స్ / వైవా", hi: "लैब / प्रैक्टिकल / वाइवा" }, aliases: ["lab", "practical", "viva"], sortOrder: 3 },
  { id: "project-thesis", label: { en: "Major / Mini Project Help", te: "ప్రాజెక్ట్ గైడెన్స్", hi: "प्रोजेक्ट सहायता" }, aliases: ["project", "dissertation", "thesis"], sortOrder: 4 },
  { id: "placement-prep", label: { en: "Placement / Interview Prep", te: "ప్లేస్‌మెంట్ / ఇంటర్వ్యూ తయారీ", hi: "प्लेसमेंट / इंटरव्यू तैयारी" }, aliases: ["placement", "campus", "aptitude"], sortOrder: 5 },
];

export const COLLEGE_SUBJECTS: CatalogueOption[] = [
  { id: "eng-maths-m1-m2-m3", label: { en: "Engineering Mathematics (M1/M2/M3)", te: "ఇంజనీరింగ్ మ్యాథ్స్ (M1/M2/M3)", hi: "इंजीनियरिंग गणित (M1/M2/M3)" }, applicableTo: ["btech-be", "diploma-polytechnic", "mtech-msc"], aliases: ["m1", "m2", "m3", "calculus", "linear algebra", "probability"], sortOrder: 1 },
  { id: "c-cpp-programming", label: { en: "C / C++ Programming", te: "C / C++ ప్రోగ్రామింగ్", hi: "C / C++ प्रोग्रामिंग" }, applicableTo: ["btech-be", "bca", "bsc", "diploma-polytechnic"], aliases: ["c language", "cpp", "pps"], sortOrder: 2 },
  { id: "data-structures-algo", label: { en: "Data Structures & Algorithms (DSA)", te: "డేటా స్ట్రక్చర్స్ (DSA)", hi: "डेटा स्ट्रक्चर (DSA)" }, applicableTo: ["btech-be", "bca", "mca", "bsc"], aliases: ["dsa", "ds", "algorithms"], sortOrder: 3 },
  { id: "java-python-college", label: { en: "Java / Python Programming", te: "జావా / పైథాన్", hi: "जावा / पायथन" }, applicableTo: ["btech-be", "bca", "mca", "bsc"], aliases: ["java", "python", "oops"], sortOrder: 4 },
  { id: "dbms-os-cn", label: { en: "DBMS / OS / Computer Networks", te: "DBMS / OS / నెట్‌వర్క్స్", hi: "DBMS / OS / कंप्यूटर नेटवर्क" }, applicableTo: ["btech-be", "bca", "mca"], aliases: ["dbms", "sql", "operating systems", "cn"], sortOrder: 5 },
  { id: "ece-signals-vlsi", label: { en: "Circuit Theory / Signals / Electronics", te: "సర్క్యూట్ థియరీ / ఎలక్ట్రానిక్స్", hi: "सर्किट थ्योरी / इलेक्ट्रॉनिक्स" }, applicableTo: ["btech-be", "diploma-polytechnic"], aliases: ["signals", "edc", "digital electronics", "vlsi", "network analysis"], sortOrder: 6 },
  { id: "mech-civil-core", label: { en: "Thermodynamics / SOM / Fluid Mechanics", te: "థర్మోడైనమిక్స్ / SOM / ఫ్లూయిడ్ మెకానిక్స్", hi: "थर्मोडायनामिक्स / SOM / मैकेनिक्स" }, applicableTo: ["btech-be", "diploma-polytechnic"], aliases: ["som", "fm", "thermo", "engineering drawing", "cad"], sortOrder: 7 },
  { id: "financial-accounting", label: { en: "Financial & Corporate Accounting", te: "ఫైనాన్షియల్ అకౌంటింగ్", hi: "वित्तीय और कॉर्पोरेट लेखांकन" }, applicableTo: ["bcom", "bba", "mba", "mtech-msc"], aliases: ["accounts", "financial accounting", "corporate accounting"], sortOrder: 8 },
  { id: "cost-mgmt-tax", label: { en: "Cost Accounting / Income Tax / GST", te: "కాస్ట్ అకౌంటింగ్ / ట్యాక్స్ / GST", hi: "लागत लेखांकन / आयकर / GST" }, applicableTo: ["bcom", "bba", "mba"], aliases: ["taxation", "gst", "cost accounting", "tally"], sortOrder: 9 },
  { id: "business-stats-eco", label: { en: "Business Statistics & Economics", te: "బిజినెస్ స్టాటిస్టిక్స్ & ఎకనామిక్స్", hi: "व्यावसायिक सांख्यिकी और अर्थशास्त्र" }, applicableTo: ["bcom", "bba", "ba", "mba", "bsc"], aliases: ["statistics", "economics", "qt"], sortOrder: 10 },
  { id: "degree-maths-physics-chem", label: { en: "Degree Maths / Physics / Chemistry", te: "డిగ్రీ మ్యాథ్స్ / ఫిజిక్స్ / కెమిస్ట్రీ", hi: "डिग्री गणित / भौतिकी / रसायन" }, applicableTo: ["bsc", "pharmacy", "mbbs-allied"], aliases: ["organic chemistry", "bsc maths", "bsc physics"], sortOrder: 11 },
  { id: "medical-pharma-core", label: { en: "Anatomy / Pharmacology / Nursing Core", te: "అనాటమీ / ఫార్మకాలజీ / నర్సింగ్", hi: "एनाटॉमी / फार्माकोलॉजी / नर्सिंग" }, applicableTo: ["mbbs-allied", "pharmacy"], aliases: ["anatomy", "physiology", "pharmacology", "biochemistry", "pathology"], sortOrder: 12 },
  { id: "english-communication-college", label: { en: "English / Business Communication", te: "ఇంగ్లీష్ / కమ్యూనికేషన్", hi: "अंग्रेजी / व्यावसायिक संवाद" }, aliases: ["english", "communication"], sortOrder: 13 },
];

export function filterCollegeBranchesForCourse(courseId?: string): CatalogueOption[] {
  if (!courseId) return COLLEGE_BRANCHES;
  const filtered = COLLEGE_BRANCHES.filter((b) => !b.applicableTo || b.applicableTo.includes(courseId));
  return filtered.length > 0 ? filtered : COLLEGE_BRANCHES;
}

export function filterCollegeSubjectsForCourse(courseId?: string): CatalogueOption[] {
  if (!courseId) return COLLEGE_SUBJECTS;
  const filtered = COLLEGE_SUBJECTS.filter((s) => !s.applicableTo || s.applicableTo.includes(courseId));
  return filtered.length > 0 ? filtered : COLLEGE_SUBJECTS;
}
