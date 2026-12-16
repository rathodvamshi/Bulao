import type { CatalogueOption } from "./types";

export const COMPETITIVE_EXAMS: CatalogueOption[] = [
  // Engineering & Medical UG
  { id: "jee-main-adv", group: "ug_entrance", label: { en: "IIT JEE (Main / Advanced)", te: "ఐఐటీ జేఈఈ (JEE Main / Adv)", hi: "IIT JEE (Main / Advanced)" }, aliases: ["jee", "iit", "jee main", "jee advanced"], sortOrder: 1 },
  { id: "neet-ug", group: "ug_entrance", label: { en: "NEET (UG Medical)", te: "నీట్ (NEET UG)", hi: "NEET (UG मेडिकल)" }, aliases: ["neet", "medical entrance", "mbbs entrance"], sortOrder: 2 },
  { id: "eapcet-eamcet", group: "ug_entrance", label: { en: "EAPCET / EAMCET (TS & AP)", te: "ఈఏపీసెట్ / ఎంసెట్ (TS & AP)", hi: "EAPCET / EAMCET" }, aliases: ["eamcet", "eapcet", "ts eapcet", "ap eapcet", "ecet"], sortOrder: 3 },
  { id: "cuet-ug-pg", group: "ug_entrance", label: { en: "CUET / BITSAT / IPMAT", te: "CUET / BITSAT", hi: "CUET / BITSAT" }, aliases: ["cuet", "bitsat", "ipmat", "viteee"], sortOrder: 4 },

  // School Level & Foundation
  { id: "navodaya-sainik", group: "school_entrance", label: { en: "Navodaya / Sainik / Gurukul Entrance", te: "నవోదయ / సైనిక్ స్కూల్", hi: "नवोदय / सैनिक स्कूल प्रवेश" }, aliases: ["jnv", "navodaya", "sainik school", "aissee", "gurukul"], sortOrder: 5 },
  { id: "olympiads-ntse", group: "school_entrance", label: { en: "Olympiads / NTSE / Scholarship", te: "ఒలింపియాడ్స్ / NTSE", hi: "ओलंपियाड / NTSE" }, aliases: ["olympiad", "ntse", "imo", "nso", "nmms"], sortOrder: 6 },

  // PG & Professional
  { id: "gate", group: "pg_professional", label: { en: "GATE", te: "గేట్ (GATE)", hi: "GATE" }, aliases: ["gate", "mtech entrance"], sortOrder: 7 },
  { id: "cat-mat-mba", group: "pg_professional", label: { en: "CAT / ICET / MBA Entrance", te: "CAT / ICET (MBA)", hi: "CAT / ICET / MBA प्रवेश" }, aliases: ["cat", "mat", "xat", "ts icet", "ap icet"], sortOrder: 8 },
  { id: "clat-law", group: "pg_professional", label: { en: "CLAT / LAWCET", te: "CLAT / LAWCET", hi: "CLAT / LAWCET" }, aliases: ["clat", "lawcet", "ailet", "law entrance"], sortOrder: 9 },
  { id: "ca-cs-cma", group: "pg_professional", label: { en: "CA / CS / CMA", te: "CA / CS / CMA", hi: "CA / CS / CMA" }, aliases: ["ca foundation", "ca inter", "cs", "cma"], sortOrder: 10 },
  { id: "ielts-toefl-gre", group: "abroad_tests", label: { en: "IELTS / TOEFL / PTE / GRE / SAT", te: "IELTS / GRE / SAT", hi: "IELTS / TOEFL / GRE / SAT" }, aliases: ["ielts", "toefl", "pte", "gre", "gmat", "sat", "duolingo"], sortOrder: 11 },

  // Government & Recruitment
  { id: "upsc-cse", group: "govt_exams", label: { en: "UPSC Civil Services (IAS/IPS)", te: "UPSC సివిల్స్ (IAS/IPS)", hi: "UPSC सिविल सेवा (IAS/IPS)" }, aliases: ["upsc", "ias", "ips", "civil services"], sortOrder: 12 },
  { id: "tspsc-appsc", group: "govt_exams", label: { en: "TSPSC / APPSC Groups (Gr 1/2/3/4)", te: "TSPSC / APPSC గ్రూప్స్", hi: "TSPSC / APPSC राज्य PSC" }, aliases: ["tspsc", "appsc", "group 1", "group 2", "group 4", "state psc"], sortOrder: 13 },
  { id: "ssc-cgl-chsl", group: "govt_exams", label: { en: "SSC (CGL / CHSL / GD / MTS)", te: "SSC (CGL / CHSL / GD)", hi: "SSC (CGL / CHSL / GD)" }, aliases: ["ssc cgl", "chsl", "ssc mts", "ssc gd"], sortOrder: 14 },
  { id: "banking-ibps-sbi", group: "govt_exams", label: { en: "Banking (IBPS / SBI PO & Clerk / RBI)", te: "బ్యాంకింగ్ (IBPS / SBI)", hi: "बैंकिंग (IBPS / SBI / RBI)" }, aliases: ["ibps", "sbi po", "sbi clerk", "rbi", "nabard"], sortOrder: 15 },
  { id: "rrb-railways", group: "govt_exams", label: { en: "Railways (RRB NTPC / Group D / ALP)", te: "రైల్వేస్ (RRB)", hi: "रेलवे (RRB NTPC / Group D)" }, aliases: ["rrb", "railway", "ntpc", "alp"], sortOrder: 16 },
  { id: "tet-dsc-ctet", group: "govt_exams", label: { en: "TET / DSC / CTET / TRT", te: "TET / DSC / TRT", hi: "TET / CTET / शिक्षक भर्ती" }, aliases: ["tet", "ctet", "dsc", "trt", "sgt"], sortOrder: 17 },
  { id: "police-defence", group: "govt_exams", label: { en: "Police SI / Constable / Defence (NDA/CDS)", te: "పోలీస్ SI / కానిస్టేబుల్ / NDA", hi: "पुलिस SI / कांस्टेबल / NDA" }, aliases: ["si", "constable", "nda", "cds", "afcat", "agniveer"], sortOrder: 18 },
];

export const COMPETITIVE_EXAM_SCOPES: CatalogueOption[] = [
  { id: "full-syllabus", label: { en: "Complete Exam Coaching", te: "పూర్తి సిలబస్ కోచింగ్", hi: "पूरा पाठ्यक्रम कोचिंग" }, aliases: ["full", "complete"], sortOrder: 1 },
  { id: "specific-subjects", label: { en: "Specific Weak Subjects Only", te: "ప్రత్యేక సబ్జెక్టులు మాత్రమే", hi: "केवल चुने हुए विषय" }, aliases: ["specific", "subject-wise"], sortOrder: 2 },
  { id: "mock-tests-revision", label: { en: "Mock Tests & Previous Papers", te: "మాక్ టెస్టులు & పాత పేపర్లు", hi: "मॉक टेस्ट और पिछले पेपर" }, aliases: ["test series", "mock", "revision", "pyq"], sortOrder: 3 },
  { id: "crash-course", label: { en: "Short Crash Course / Rank Booster", te: "క్రాష్ కోర్స్ / ఫాస్ట్ రివిజన్", hi: "क्रैश कोर्स / त्वरित रिवीजन" }, aliases: ["crash course", "fast track"], sortOrder: 4 },
  { id: "interview-gd", label: { en: "Interview / GD / Physical Guidance", te: "ఇంటర్వ్యూ / GD గైడెన్స్", hi: "इंटरव्यू / GD मार्गदर्शन" }, aliases: ["interview", "gd", "ssb"], sortOrder: 5 },
];

export const COMPETITIVE_EXAM_SUBJECTS: CatalogueOption[] = [
  { id: "quant-aptitude", label: { en: "Quantitative Aptitude / Maths", te: "క్వాంటిటేటివ్ ఆప్టిట్యూడ్ / మ్యాథ్స్", hi: "क्वांटिटेटिव एप्टीट्यूड / गणित" }, applicableTo: ["navodaya-sainik", "olympiads-ntse", "cat-mat-mba", "ssc-cgl-chsl", "banking-ibps-sbi", "rrb-railways", "police-defence", "tspsc-appsc", "ielts-toefl-gre"], aliases: ["quant", "aptitude", "arithmetic", "maths"], sortOrder: 1 },
  { id: "reasoning-logic", label: { en: "Logical Reasoning & Mental Ability", te: "రీజనింగ్ / మెంటల్ ఎబిలిటీ", hi: "तर्कशक्ति (Reasoning)" }, applicableTo: ["navodaya-sainik", "olympiads-ntse", "cat-mat-mba", "clat-law", "ssc-cgl-chsl", "banking-ibps-sbi", "rrb-railways", "police-defence", "tspsc-appsc"], aliases: ["reasoning", "mental ability", "di"], sortOrder: 2 },
  { id: "english-verbal", label: { en: "English / Verbal Ability / Reading", te: "ఇంగ్లీష్ / వెర్బల్ ఎబిలిటీ", hi: "अंग्रेजी / वर्बल एबिलिटी" }, applicableTo: ["ielts-toefl-gre", "cat-mat-mba", "clat-law", "ssc-cgl-chsl", "banking-ibps-sbi", "cuet-ug-pg", "tet-dsc-ctet"], aliases: ["verbal", "comprehension", "essay", "speaking"], sortOrder: 3 },
  { id: "general-studies-gk", label: { en: "General Studies / Polity / Economy / GK", te: "జనరల్ స్టడీస్ / కరెంట్ అఫైర్స్ / GK", hi: "सामान्य अध्ययन / करंट अफेयर्स / GK" }, applicableTo: ["upsc-cse", "tspsc-appsc", "ssc-cgl-chsl", "banking-ibps-sbi", "rrb-railways", "police-defence", "clat-law", "tet-dsc-ctet"], aliases: ["gs", "gk", "current affairs", "polity", "history", "economy"], sortOrder: 4 },
  { id: "exam-physics", label: { en: "Physics (Competitive Level)", te: "ఫిజిక్స్ (JEE/NEET స్థాయి)", hi: "भौतिकी (JEE/NEET स्तर)" }, applicableTo: ["jee-main-adv", "neet-ug", "eapcet-eamcet", "cuet-ug-pg", "gate"], aliases: ["physics", "mechanics", "electromagnetism"], sortOrder: 5 },
  { id: "exam-chemistry", label: { en: "Chemistry (Physical / Organic / Inorganic)", te: "కెమిస్ట్రీ (JEE/NEET స్థాయి)", hi: "रसायन विज्ञान (JEE/NEET स्तर)" }, applicableTo: ["jee-main-adv", "neet-ug", "eapcet-eamcet", "cuet-ug-pg"], aliases: ["chemistry", "organic", "physical chemistry"], sortOrder: 6 },
  { id: "exam-mathematics", label: { en: "Mathematics (JEE / EAPCET / GATE)", te: "మ్యాథ్స్ (JEE/EAPCET/GATE)", hi: "गणित (JEE/EAPCET/GATE)" }, applicableTo: ["jee-main-adv", "eapcet-eamcet", "cuet-ug-pg", "gate"], aliases: ["calculus", "algebra", "coordinate geometry"], sortOrder: 7 },
  { id: "exam-biology", label: { en: "Biology (Botany & Zoology)", te: "బయాలజీ (బాటనీ & జువాలజీ)", hi: "जीवविज्ञान (वनस्पति और जंतु)" }, applicableTo: ["neet-ug", "eapcet-eamcet"], aliases: ["biology", "ncert biology", "botany", "zoology"], sortOrder: 8 },
  { id: "child-pedagogy", label: { en: "Child Development & Pedagogy", te: "సైకాలజీ & పెడగోజీ", hi: "बाल विकास और शिक्षाशास्त्र" }, applicableTo: ["tet-dsc-ctet"], aliases: ["pedagogy", "psychology", "teaching aptitude"], sortOrder: 9 },
  { id: "accounts-law-commerce", label: { en: "CA Accounts / Law / Tax / Costing", te: "CA అకౌంట్స్ / లా / ట్యాక్స్", hi: "CA लेखा / कानून / टैक्स" }, applicableTo: ["ca-cs-cma", "clat-law"], aliases: ["ca", "legal reasoning", "tax"], sortOrder: 10 },
];

export function filterExamSubjectsForExam(examId?: string): CatalogueOption[] {
  if (!examId) return COMPETITIVE_EXAM_SUBJECTS;
  const filtered = COMPETITIVE_EXAM_SUBJECTS.filter((s) => !s.applicableTo || s.applicableTo.includes(examId));
  return filtered.length > 0 ? filtered : COMPETITIVE_EXAM_SUBJECTS;
}
