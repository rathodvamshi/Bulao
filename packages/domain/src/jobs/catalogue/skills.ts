import type { CatalogueOption } from "./types";

// 1. Computer & IT
export const COMPUTER_TOPICS: CatalogueOption[] = [
  { id: "basic-computer-ms-office", group: "office", label: { en: "Basic Computer & MS Office", te: "బేసిక్ కంప్యూటర్ & MS ఆఫీస్", hi: "बेसिक कंप्यूटर और MS ऑफिस" }, aliases: ["ms word", "powerpoint", "basic computer", "typing"], sortOrder: 1 },
  { id: "tally-gst", group: "office", label: { en: "Tally Prime & GST Accounting", te: "ట్యాలీ & GST అకౌంటింగ్", hi: "टैली और GST अकाउंटिंग" }, aliases: ["tally", "gst", "tally erp9", "tally prime"], sortOrder: 2 },
  { id: "excel-powerbi", group: "data", label: { en: "Advanced Excel / Power BI", te: "అడ్వాన్స్‌డ్ ఎక్సెల్ / Power BI", hi: "एडवांस एक्सेल / Power BI" }, aliases: ["excel", "vlookup", "pivot", "power bi", "tableau"], sortOrder: 3 },
  { id: "python-programming", group: "coding", label: { en: "Python Programming", te: "పైథాన్ (Python) ప్రోగ్రామింగ్", hi: "पायथन (Python) प्रोग्रामिंग" }, aliases: ["python", "django", "flask"], sortOrder: 4 },
  { id: "java-programming", group: "coding", label: { en: "Core Java / Spring Boot", te: "జావా (Java) ప్రోగ్రామింగ్", hi: "जावा (Java) प्रोग्रामिंग" }, aliases: ["java", "spring", "j2ee"], sortOrder: 5 },
  { id: "c-cpp-coding", group: "coding", label: { en: "C / C++ & DSA", te: "C / C++ & DSA", hi: "C / C++ और DSA" }, aliases: ["c", "c++", "dsa"], sortOrder: 6 },
  { id: "web-development", group: "coding", label: { en: "Web Development (HTML/CSS/JS/React)", te: "వెబ్ డెవలప్‌మెంట్ (React/JS)", hi: "वेब डेवलपमेंट (React/JS)" }, aliases: ["html", "css", "javascript", "react", "node", "fullstack"], sortOrder: 7 },
  { id: "sql-databases", group: "data", label: { en: "SQL & Databases", te: "SQL & డేటాబేస్", hi: "SQL और डेटाबेस" }, aliases: ["sql", "mysql", "postgres", "mongodb"], sortOrder: 8 },
  { id: "data-science-ai", group: "data", label: { en: "Data Science, ML & AI Tools", te: "డేటా సైన్స్, ML & AI టూల్స్", hi: "डेटा साइंस, ML और AI टूल्स" }, aliases: ["ml", "machine learning", "ai", "chatgpt", "data analytics"], sortOrder: 9 },
  { id: "cloud-devops-testing", group: "engineering", label: { en: "Cloud (AWS/Azure) / DevOps / QA Testing", te: "క్లౌడ్ (AWS) / DevOps / సాఫ్ట్‌వేర్ టెస్టింగ్", hi: "क्लाउड (AWS) / DevOps / सॉफ्टवेयर टेस्टिंग" }, aliases: ["aws", "azure", "devops", "selenium", "manual testing", "qa"], sortOrder: 10 },
  { id: "ui-ux-graphic-design", group: "design", label: { en: "UI/UX (Figma) & Graphic Design", te: "UI/UX (Figma) & గ్రాఫిక్ డిజైన్", hi: "UI/UX (Figma) और ग्राफिक डिज़ाइन" }, aliases: ["figma", "photoshop", "illustrator", "canva", "coreldraw"], sortOrder: 11 },
  { id: "autocad-video-editing", group: "design", label: { en: "AutoCAD / 3D / Video Editing", te: "AutoCAD / వీడియో ఎడిటింగ్", hi: "AutoCAD / वीडियो एडिटिंग" }, aliases: ["autocad", "revit", "premiere", "video editing"], sortOrder: 12 },
];

export const COMPUTER_LEARNER_TYPES: CatalogueOption[] = [
  { id: "school-student", label: { en: "School Student", te: "స్కూల్ విద్యార్థి", hi: "स्कूल छात्र" }, aliases: [], sortOrder: 1 },
  { id: "college-student", label: { en: "College Student / Fresher", te: "కాలేజీ విద్యార్థి / ఫ్రెషర్", hi: "कॉलेज छात्र / फ्रेशर" }, aliases: [], sortOrder: 2 },
  { id: "working-professional", label: { en: "Working Professional", te: "ఉద్యోగి", hi: "कार्यरत पेशेवर" }, aliases: [], sortOrder: 3 },
  { id: "business-homemaker", label: { en: "Business Owner / Homemaker / Senior", te: "వ్యాపారి / గృహిణి / సీనియర్", hi: "व्यापारी / गृहिणी / वरिष्ठ" }, aliases: [], sortOrder: 4 },
];

export const COMPUTER_GOALS: CatalogueOption[] = [
  { id: "scratch-basics", label: { en: "Learn from scratch", te: "మొదటి నుండి నేర్చుకోవాలి", hi: "बिल्कुल शुरुआत से सीखना है" }, aliases: [], sortOrder: 1 },
  { id: "job-switch-upskill", label: { en: "Job / Interview readiness", te: "ఉద్యోగం / ఇంటర్వ్యూ తయారీ", hi: "नौकरी / इंटरव्यू की तैयारी" }, aliases: [], sortOrder: 2 },
  { id: "project-task-help", label: { en: "Real project / work task help", te: "ప్రాజెక్ట్ లేదా ఆఫీసు పని సహాయం", hi: "प्रोजेक्ट या ऑफिस कार्य में सहायता" }, aliases: [], sortOrder: 3 },
];

export const COMPUTER_LAPTOP_OPTIONS: CatalogueOption[] = [
  { id: "learner-has-system", label: { en: "Learner has a laptop / PC", te: "ల్యాప్‌టాప్ / PC ఉంది", hi: "लैपटॉप / PC उपलब्ध है" }, aliases: [], sortOrder: 1 },
  { id: "need-trainer-laptop", label: { en: "Need trainer to bring laptop for practice", te: "ట్రైనర్ ల్యాప్‌టాప్ తీసుకురావాలి", hi: "ट्रेनर प्रैक्टिस के लिए लैपटॉप लाएं" }, aliases: [], sortOrder: 2 },
  { id: "will-arrange", label: { en: "Flexible / will arrange", te: "సర్దుబాటు చేస్తాము", hi: "बाद में व्यवस्था कर लेंगे" }, aliases: [], sortOrder: 3 },
];

// 2. Vocational & Practical Skills
export const VOCATIONAL_SKILLS: CatalogueOption[] = [
  { id: "tailoring-fashion", group: "home_craft", label: { en: "Tailoring / Blouse & Boutique Stitching", te: "టైలరింగ్ / కుట్టు శిక్షణ", hi: "सिलाई / टेलरिंग" }, aliases: ["tailor", "stitching", "blouse", "maggam", "embroidery"], sortOrder: 1 },
  { id: "cooking-baking", group: "home_craft", label: { en: "Cooking / Baking / Tiffin Business", te: "వంట / బేకింగ్", hi: "खाना बनाना / बेकिंग" }, aliases: ["cooking", "baking", "cake", "chef"], sortOrder: 2 },
  { id: "beautician-mehendi", group: "home_craft", label: { en: "Beautician / Makeup / Mehendi", te: "బ్యూటీషియన్ / మెహందీ", hi: "ब्यूटीशियन / मेकअप / मेहंदी" }, aliases: ["makeup", "mehendi", "salon", "parlour"], sortOrder: 3 },
  { id: "driving-training", group: "mobility", label: { en: "Car / Two-Wheeler Driving", te: "కారు / బైక్ డ్రైవింగ్", hi: "कार / टू-व्हीलर ड्राइविंग" }, aliases: ["car driving", "scooty", "driving"], sortOrder: 4 },
  { id: "electrician-ac-repair", group: "technical", label: { en: "Electrician / AC / Home Appliance Repair", te: "ఎలక్ట్రీషియన్ / AC రిపేర్", hi: "इलेक्ट्रीशियन / AC रिपेयर" }, aliases: ["ac repair", "fridge", "electrician", "wiring"], sortOrder: 5 },
  { id: "mobile-laptop-repair", group: "technical", label: { en: "Mobile & Laptop Hardware Repair", te: "మొబైల్ & ల్యాప్‌టాప్ రిపేర్", hi: "मोबाइल और लैपटॉप रिपेयर" }, aliases: ["mobile repair", "hardware", "chip level"], sortOrder: 6 },
  { id: "plumbing-carpentry-welding", group: "technical", label: { en: "Plumbing / Carpentry / Welding", te: "ప్లంబింగ్ / కార్పెంట్రీ / వెల్డింగ్", hi: "प्लंबिंग / बढ़ईगीरी / वेल्डिंग" }, aliases: ["plumbing", "carpenter", "welding"], sortOrder: 7 },
  { id: "digital-marketing-social", group: "business", label: { en: "Digital Marketing & Social Media", te: "డిజిటల్ మార్కెటింగ్", hi: "डिजिटल मार्केटिंग" }, aliases: ["seo", "instagram", "meta ads", "youtube"], sortOrder: 8 },
  { id: "photography-videography", group: "creative_trade", label: { en: "Photography & Camera Handling", te: "ఫోటోగ్రఫీ & వీడియోగ్రఫీ", hi: "फोटोग्राफी और वीडियोग्राफी" }, aliases: ["camera", "dslr", "photography"], sortOrder: 9 },
  { id: "yoga-fitness", group: "wellness", label: { en: "Yoga / Home Fitness Coaching", te: "యోగా / ఫిట్‌నెస్ శిక్షణ", hi: "योग / फिटनेस प्रशिक्षण" }, aliases: ["yoga", "meditation", "pranayama", "fitness"], sortOrder: 10 },
];

export const VOCATIONAL_GOALS: CatalogueOption[] = [
  { id: "self-employment", label: { en: "Start own work / business", te: "స్వంత ఉపాధి / వ్యాపారం కోసం", hi: "स्वयं का काम / व्यवसाय शुरू करने हेतु" }, aliases: [], sortOrder: 1 },
  { id: "job-skill", label: { en: "Get a job / upskill", te: "ఉద్యోగం కోసం నైపుణ్యం", hi: "नौकरी के लिए कौशल सीखना" }, aliases: [], sortOrder: 2 },
  { id: "personal-use", label: { en: "Personal / household use", te: "స్వంత అవసరాల కోసం", hi: "व्यक्तिगत / घरेलू उपयोग के लिए" }, aliases: [], sortOrder: 3 },
];

export const VOCATIONAL_TOOL_OPTIONS: CatalogueOption[] = [
  { id: "learner-has-tools", label: { en: "Learner has equipment / vehicle / machine", te: "పరికరాలు / వాహనం మా వద్ద ఉన్నాయి", hi: "सीखने वाले के पास उपकरण / वाहन है" }, aliases: [], sortOrder: 1 },
  { id: "trainer-brings-tools", label: { en: "Trainer needs to bring practice tools/vehicle", te: "ట్రైనర్ పరికరాలు తీసుకురావాలి", hi: "ट्रेनर उपकरण / वाहन साथ लाएं" }, aliases: [], sortOrder: 2 },
  { id: "discuss-tools", label: { en: "Discuss before demo", te: "డెమోకు ముందు మాట్లాడుకుందాం", hi: "डेमो से पहले तय करेंगे" }, aliases: [], sortOrder: 3 },
];

// 3. Languages & Creative Arts
export const LANGUAGES_CREATIVE_TOPICS: CatalogueOption[] = [
  { id: "spoken-english", group: "spoken_languages", label: { en: "Spoken English & Confidence", te: "స్పోకెన్ ఇంగ్లీష్", hi: "स्पोकन इंग्लिश" }, aliases: ["spoken english", "english speaking", "fluency", "accent"], sortOrder: 1 },
  { id: "spoken-telugu", group: "spoken_languages", label: { en: "Spoken / Reading Telugu", te: "తెలుగు చదవడం & మాట్లాడడం", hi: "तेलुगु बोलना और पढ़ना" }, aliases: ["telugu", "learn telugu"], sortOrder: 2 },
  { id: "spoken-hindi", group: "spoken_languages", label: { en: "Spoken / Reading Hindi", te: "హిందీ మాట్లాడడం & రాయడం", hi: "हिंदी बोलना और लिखना" }, aliases: ["hindi", "learn hindi"], sortOrder: 3 },
  { id: "foreign-languages", group: "spoken_languages", label: { en: "French / German / Spanish / Japanese", te: "ఫ్రెంచ్ / జర్మన్ / ఇతర భాషలు", hi: "फ्रेंच / जर्मन / विदेशी भाषाएं" }, aliases: ["french", "german", "spanish", "japanese"], sortOrder: 4 },
  { id: "vocal-music", group: "music", label: { en: "Singing (Carnatic / Hindustani / Light)", te: "సంగీతం / పాటలు (కర్ణాటక / ఫిల్మ్)", hi: "गायन (शास्त्रीय / सुगम संगीत)" }, aliases: ["singing", "carnatic", "hindustani", "vocal"], sortOrder: 5 },
  { id: "guitar-keyboard-piano", group: "music", label: { en: "Guitar / Keyboard / Piano", te: "గిటార్ / కీబోర్డ్ / పియానో", hi: "गिटार / कीबोर्ड / पियानो" }, aliases: ["guitar", "piano", "keyboard", "casio"], sortOrder: 6 },
  { id: "drums-tabla-flute-violin", group: "music", label: { en: "Violin / Flute / Tabla / Mridangam / Drums", te: "వయోలిన్ / ఫ్లూట్ / తబలా / డ్రమ్స్", hi: "वायलिन / बांसुरी / तबला / ड्रम्स" }, aliases: ["violin", "flute", "tabla", "mridangam", "drums"], sortOrder: 7 },
  { id: "classical-dance", group: "dance", label: { en: "Classical Dance (Kuchipudi / Bharatanatyam)", te: "క్లాసికల్ డ్యాన్స్ (కూచిపూడి / భరతనాట్యం)", hi: "शास्त्रीय नृत्य (कुचिपुड़ी / भरतनाट्यम)" }, aliases: ["kuchipudi", "bharatanatyam", "kathak", "classical dance"], sortOrder: 8 },
  { id: "western-bollywood-dance", group: "dance", label: { en: "Western / Bollywood / Zumba Dance", te: "వెస్టర్న్ / సినిమా / జుంబా డ్యాన్స్", hi: "वेस्टर्न / बॉलीवुड / जुम्बा डांस" }, aliases: ["hip hop", "bollywood", "salsa", "zumba", "wedding dance"], sortOrder: 9 },
  { id: "drawing-painting", group: "arts_mind", label: { en: "Drawing, Painting & Sketching", te: "డ్రాయింగ్ & పెయింటింగ్", hi: "ड्राइंग, पेंटिंग और स्केचिंग" }, aliases: ["art", "drawing", "painting", "craft"], sortOrder: 10 },
  { id: "chess-coaching", group: "arts_mind", label: { en: "Chess Coaching", te: "చెస్ (చదరంగం) కోచింగ్", hi: "शतरंज (Chess) कोचिंग" }, aliases: ["chess", "fide", "checkmate"], sortOrder: 11 },
  { id: "abacus-vedic-maths", group: "arts_mind", label: { en: "Abacus & Vedic Maths", te: "అబాకస్ & వేదిక్ మ్యాథ్స్", hi: "अबेकस और वैदिक गणित" }, aliases: ["abacus", "vedic maths", "speed maths"], sortOrder: 12 },
];

export const CREATIVE_AGE_GROUPS: CatalogueOption[] = [
  { id: "kids-4-10", label: { en: "Kids (4–10 yrs)", te: "పిల్లలు (4–10 ఏళ్లు)", hi: "बच्चे (4–10 वर्ष)" }, aliases: [], sortOrder: 1 },
  { id: "teens-11-17", label: { en: "Teens (11–17 yrs)", te: "టీనేజ్ (11–17 ఏళ్లు)", hi: "किशोर (11–17 वर्ष)" }, aliases: [], sortOrder: 2 },
  { id: "adults-18-plus", label: { en: "Adults (18+ yrs)", te: "పెద్దలు (18+ ఏళ్లు)", hi: "वयस्क (18+ वर्ष)" }, aliases: [], sortOrder: 3 },
  { id: "seniors-mixed", label: { en: "Seniors / Family Group", te: "సీనియర్లు / కుటుంబం మొత్తం", hi: "वरिष्ठ / पारिवारिक समूह" }, aliases: [], sortOrder: 4 },
];

export const CREATIVE_LEVELS: CatalogueOption[] = [
  { id: "beginner", label: { en: "Complete Beginner", te: "మొదటి స్థాయి (Beginner)", hi: "बिल्कुल शुरुआती" }, aliases: [], sortOrder: 1 },
  { id: "intermediate", label: { en: "Knows basics / Intermediate", te: "బేసిక్స్ తెలుసు", hi: "बुनियादी जानकारी है" }, aliases: [], sortOrder: 2 },
  { id: "grade-exams", label: { en: "Grade Exams / Competitions / Stage", te: "గ్రేడ్ పరీక్షలు / పోటీలు / స్టేజ్", hi: "ग्रेड परीक्षा / प्रतियोगिता / मंच" }, aliases: [], sortOrder: 3 },
];

export const CREATIVE_PURPOSES: CatalogueOption[] = [
  { id: "hobby-interest", label: { en: "Personal interest / Hobby", te: "ఆసక్తి / హాబీ కోసం", hi: "शौक और रुचि के लिए" }, aliases: [], sortOrder: 1 },
  { id: "certification-competition", label: { en: "Certificates / School competition", te: "సర్టిఫికెట్ / పోటీల కోసం", hi: "सर्टिफिकेट / स्कूल प्रतियोगिता" }, aliases: [], sortOrder: 2 },
  { id: "career-communication", label: { en: "Career / Office communication", te: "ఉద్యోగం / ఆఫీసు కమ్యూనికేషన్", hi: "करियर / ऑफिस संवाद" }, aliases: [], sortOrder: 3 },
  { id: "event-performance", label: { en: "Upcoming wedding / family function", te: "ఫంక్షన్ / ఈవెంట్ ప్రదర్శన కోసం", hi: "कार्यक्रम / समारोह प्रदर्शन के लिए" }, aliases: [], sortOrder: 4 },
];

// 4. Other work chips (selection-first)
export const OTHER_WORK_NATURES: CatalogueOption[] = [
  { id: "special-education-shadow", label: { en: "Special Education / Shadow Teacher", te: "స్పెషల్ ఎడ్యుకేషన్ / షాడో టీచర్", hi: "स्पेशल एजुकेशन / शैडो टीचर" }, aliases: ["autism", "adhd", "shadow teacher"], sortOrder: 1 },
  { id: "academic-reading-scribe", label: { en: "Study Buddy / Exam Scribe / Reader", te: "స్టడీ సహాయం / ఎగ్జామ్ స్క్రైబ్", hi: "स्टडी साथी / परीक्षा लेखक" }, aliases: ["scribe", "reader", "study buddy"], sortOrder: 2 },
  { id: "caretaker-elderly-help", label: { en: "Elderly / Home Study Supervision", te: "పెద్దలు / ఇంట్లో పర్యవేక్షణ సహాయం", hi: "वरिष्ठ / घर पर देखरेख सहायता" }, aliases: ["supervision", "companion"], sortOrder: 3 },
  { id: "workshop-group-trainer", label: { en: "Apartment / School Workshop Trainer", te: "అపార్ట్‌మెంట్ / స్కూల్ వర్క్‌షాప్", hi: "अपार्टमेंट / स्कूल वर्कशॉप ट्रेनर" }, aliases: ["workshop", "summer camp"], sortOrder: 4 },
  { id: "custom-requirement", label: { en: "Custom requirement (describe briefly)", te: "ప్రత్యేక అవసరం (సంక్షిప్తంగా రాయండి)", hi: "अन्य आवश्यकता (संक्षेप में लिखें)" }, aliases: ["custom"], sortOrder: 5 },
];

// 5. Shared Preferences, Modes, Safety Extras, Demo Conditions
export const PREFERRED_LANGUAGES: CatalogueOption[] = [
  { id: "telugu", label: { en: "Telugu", te: "తెలుగు", hi: "तेलुगु" }, aliases: ["telugu"], sortOrder: 1 },
  { id: "english", label: { en: "English", te: "ఇంగ్లీష్", hi: "अंग्रेजी" }, aliases: ["english"], sortOrder: 2 },
  { id: "hindi", label: { en: "Hindi", te: "హిందీ", hi: "हिंदी" }, aliases: ["hindi"], sortOrder: 3 },
  { id: "urdu", label: { en: "Urdu", te: "ఉర్దూ", hi: "उर्दू" }, aliases: ["urdu"], sortOrder: 4 },
  { id: "tamil", label: { en: "Tamil", te: "తమిళం", hi: "तमिल" }, aliases: ["tamil"], sortOrder: 5 },
  { id: "kannada", label: { en: "Kannada", te: "కన్నడ", hi: "कन्नड़" }, aliases: ["kannada"], sortOrder: 6 },
  { id: "malayalam", label: { en: "Malayalam", te: "మలయాళం", hi: "मलयालम" }, aliases: ["malayalam"], sortOrder: 7 },
  { id: "marathi", label: { en: "Marathi", te: "మరాఠీ", hi: "मराठी" }, aliases: ["marathi"], sortOrder: 8 },
  { id: "bengali", label: { en: "Bengali", te: "బెంగాలీ", hi: "बंगाली" }, aliases: ["bengali"], sortOrder: 9 },
];

export const TUTOR_GENDERS: CatalogueOption[] = [
  { id: "any", label: { en: "Anyone", te: "ఎవరైనా", hi: "कोई भी" }, aliases: ["any", "no preference"], sortOrder: 1 },
  { id: "female", label: { en: "Female", te: "మహిళ", hi: "महिला" }, aliases: ["female", "lady teacher", "madam"], sortOrder: 2 },
  { id: "male", label: { en: "Male", te: "పురుషుడు", hi: "पुरुष" }, aliases: ["male", "sir"], sortOrder: 3 },
];

export const TUTOR_EXPERIENCE_LEVELS: CatalogueOption[] = [
  { id: "any", label: { en: "No preference", te: "ప్రత్యేక అభిప్రాయం లేదు", hi: "कोई विशेष पसंद नहीं" }, aliases: [], sortOrder: 1 },
  { id: "fresher_ok", label: { en: "Freshers welcome", te: "కొత్తవారైనా పరవాలేదు", hi: "नए ट्यूटर भी चलेंगे" }, aliases: [], sortOrder: 2 },
  { id: "1_plus_years", label: { en: "1+ year", te: "1+ సంవత్సరం", hi: "1+ वर्ष" }, aliases: [], sortOrder: 3 },
  { id: "3_plus_years", label: { en: "3+ years", te: "3+ సంవత్సరాలు", hi: "3+ वर्ष" }, aliases: [], sortOrder: 4 },
  { id: "5_plus_years", label: { en: "5+ years", te: "5+ సంవత్సరాలు", hi: "5+ वर्ष" }, aliases: [], sortOrder: 5 },
  { id: "10_plus_years", label: { en: "10+ years", te: "10+ సంవత్సరాలు", hi: "10+ वर्ष" }, aliases: [], sortOrder: 6 },
  { id: "custom", label: { en: "Other", te: "ఇతర", hi: "अन्य" }, aliases: [], sortOrder: 7 },
];

export const TUTOR_QUALIFICATIONS: CatalogueOption[] = [
  { id: "any", label: { en: "No preference", te: "ప్రత్యేక అభిప్రాయం లేదు", hi: "कोई विशेष पसंद नहीं" }, aliases: [], sortOrder: 1 },
  { id: "college_student", label: { en: "College students welcome", te: "కాలేజీ విద్యార్థులైనా పరవాలేదు", hi: "कॉलेज छात्र भी चलेंगे" }, aliases: [], sortOrder: 2 },
  { id: "graduate", label: { en: "Graduate", te: "డిగ్రీ", hi: "स्नातक" }, aliases: [], sortOrder: 3 },
  { id: "postgraduate", label: { en: "Postgraduate", te: "పీజీ (PG)", hi: "स्नातकोत्तर" }, aliases: [], sortOrder: 4 },
  { id: "bed_trained", label: { en: "B.Ed", te: "B.Ed", hi: "B.Ed" }, aliases: [], sortOrder: 5 },
  { id: "ded_deled", label: { en: "D.Ed / D.El.Ed", te: "D.Ed / D.El.Ed", hi: "D.Ed / D.El.Ed" }, aliases: [], sortOrder: 6 },
  { id: "med", label: { en: "M.Ed", te: "M.Ed", hi: "M.Ed" }, aliases: [], sortOrder: 7 },
  { id: "subject_specialist", label: { en: "Subject specialist", te: "సబ్జెక్ట్ నిపుణులు", hi: "विषय विशेषज्ञ" }, aliases: [], sortOrder: 8 },
  { id: "working_professional", label: { en: "Industry practitioner", te: "వర్కింగ్ ప్రొఫెషనల్", hi: "कार्यरत विशेषज्ञ" }, aliases: [], sortOrder: 9 },
];

export const TUTOR_RESPONSIBILITIES: CatalogueOption[] = [
  { id: "homework_help", label: { en: "Homework help", te: "హోంవర్క్‌లో సహాయం", hi: "होमवर्क में मदद" }, aliases: ["homework"], sortOrder: 1 },
  { id: "exam_prep", label: { en: "Exam preparation", te: "పరీక్షల తయారీ", hi: "परीक्षा की तैयारी" }, aliases: ["exam"], sortOrder: 2 },
  { id: "weekly_tests", label: { en: "Weekly tests", te: "వారాంతపు పరీక్షలు", hi: "साप्ताहिक टेस्ट" }, aliases: ["test"], sortOrder: 3 },
  { id: "progress_updates", label: { en: "Progress updates", te: "ప్రగతి వివరాలు", hi: "प्रगति अपडेट" }, aliases: ["progress"], sortOrder: 4 },
  { id: "study_materials", label: { en: "Study materials", te: "స్టడీ మెటీరియల్", hi: "स्टडी मटेरियल" }, aliases: ["notes"], sortOrder: 5 },
  { id: "doubt_clearing", label: { en: "Doubt clarification", te: "సందేహాల నివృత్తి", hi: "संदेह समाधान" }, aliases: ["doubt"], sortOrder: 6 },
  { id: "individual_attention", label: { en: "Individual attention", te: "ప్రత్యేక శ్రద్ధ", hi: "व्यक्तिगत ध्यान" }, aliases: ["attention"], sortOrder: 7 },
  { id: "weak_subjects", label: { en: "Help with weak subjects", te: "బలహీన సబ్జెక్టులలో సహాయం", hi: "कमजोर विषयों में मदद" }, aliases: ["weak"], sortOrder: 8 },
];

export const TEACHING_MODES: CatalogueOption[] = [
  { id: "home_visit", label: { en: "At my home", te: "మా ఇంటి వద్ద", hi: "मेरे घर पर" }, shortLabel: { en: "Home visit", te: "ఇంటి వద్ద", hi: "घर पर" }, subtitle: { en: "Tutor comes to you", te: "ట్యూటర్ మీ ఇంటికి వస్తారు", hi: "ट्यूटर आपके घर आएंगे" }, aliases: ["home", "offline", "home tuition"], sortOrder: 1 },
  { id: "tutor_location", label: { en: "At tutor's place", te: "ట్యూటర్ దగ్గర", hi: "ट्यूटर के यहाँ" }, shortLabel: { en: "Tutor's place", te: "టీచర్ వద్ద", hi: "टीचर के यहाँ" }, subtitle: { en: "You visit the tutor", te: "మీరు ట్యూటర్ వద్దకు వెళ్తారు", hi: "आप ट्यूटर के पास जाएंगे" }, aliases: ["institute", "coaching center", "tutor home"], sortOrder: 2 },
  { id: "online", label: { en: "Online", te: "ఆన్‌లైన్", hi: "ऑनलाइन" }, shortLabel: { en: "Online", te: "ఆన్‌లైన్", hi: "ऑनलाइन" }, subtitle: { en: "Learn through video calls", te: "వీడియో కాల్ ద్వారా క్లాసులు", hi: "वीडियो कॉल के ज़रिए पढ़ाई" }, aliases: ["online", "zoom", "meet", "remote"], sortOrder: 3 },
  { id: "hybrid", label: { en: "Online & offline", te: "ఆన్‌లైన్ మరియు ఆఫ్‌లైన్", hi: "ऑनलाइन और ऑफलाइन" }, shortLabel: { en: "Hybrid", te: "హైబ్రిడ్", hi: "हाइब्रिड" }, subtitle: { en: "A mix of both", te: "రెండింటి కలయిక", hi: "दोनों का मिश्रण" }, aliases: ["hybrid", "both"], sortOrder: 4 },
  { id: "flexible", label: { en: "Any mode", te: "ఏదైనా పరవాలేదు", hi: "कोई भी तरीका" }, shortLabel: { en: "Any mode", te: "ఏదైనా", hi: "कोई भी" }, subtitle: { en: "No preference", te: "ప్రత్యేక ఎంపిక లేదు", hi: "कोई विशेष पसंद नहीं" }, aliases: ["any", "flexible", "either"], sortOrder: 5 },
];

export const TRAVEL_DISTANCES: CatalogueOption[] = [
  { id: "radius-2", label: { en: "2 km", te: "2 కి.మీ", hi: "2 किमी" }, aliases: ["2km"], sortOrder: 1 },
  { id: "radius-5", label: { en: "5 km", te: "5 కి.మీ", hi: "5 किमी" }, aliases: ["5km"], sortOrder: 2 },
  { id: "radius-10", label: { en: "10 km", te: "10 కి.మీ", hi: "10 किमी" }, aliases: ["10km"], sortOrder: 3 },
  { id: "flexible", label: { en: "Flexible", te: "ఏదైనా పరవాలేదు", hi: "कोई भी दूरी" }, aliases: ["flexible", "any"], sortOrder: 4 },
];

export const REQUIREMENT_EXTRAS: CatalogueOption[] = [
  { id: "parents_present", label: { en: "Parents at home during class", te: "క్లాస్ సమయంలో తల్లిదండ్రులు ఇంట్లో ఉంటారు", hi: "कक्षा के समय माता-पिता घर पर रहेंगे" }, aliases: [], sortOrder: 1 },
  { id: "id_verification_preferred", label: { en: "ID check preferred on arrival", te: "గుర్తింపు కార్డు పరిశీలన అవసరం", hi: "पहचान पत्र जांच वांछित" }, aliases: [], sortOrder: 2 },
  { id: "regular_tests", label: { en: "Weekly tests & revision needed", te: "వారాంతపు పరీక్షలు & రివిజన్ అవసరం", hi: "साप्ताहिक टेस्ट और रिवीजन चाहिए" }, aliases: [], sortOrder: 3 },
  { id: "progress_updates", label: { en: "Update parents weekly", te: "తల్లిదండ్రులకు ప్రగతి చెప్పాలి", hi: "माता-पिता को साप्ताहिक अपडेट दें" }, aliases: [], sortOrder: 4 },
  { id: "study_notes_needed", label: { en: "Worksheets / study notes needed", te: "వర్క్‌షీట్లు / నోట్స్ కావాలి", hi: "वर्कशीट / स्टडी नोट्स चाहिए" }, aliases: [], sortOrder: 5 },
  { id: "urgent_start", label: { en: "Urgent requirement (start ASAP)", te: "తక్షణం ప్రారంభించాలి", hi: "तुरंत शुरू करना है" }, aliases: [], sortOrder: 6 },
];

export const DEMO_CONDITIONS: CatalogueOption[] = [
  { id: "parents_join_demo", label: { en: "Parent / guardian will attend demo", te: "డెమోలో తల్లిదండ్రులు ఉంటారు", hi: "डेमो में अभिभावक मौजूद रहेंगे" }, aliases: [], sortOrder: 1 },
  { id: "study_plan_expected", label: { en: "Discuss syllabus & plan in demo", te: "డెమోలో సిలబస్ ప్లాన్ చర్చించాలి", hi: "डेमो में सिलेबस योजना पर चर्चा" }, aliases: [], sortOrder: 2 },
  { id: "bring_id_in_person", label: { en: "Bring valid Govt/College ID for home demo", te: "హోమ్ డెమోకు ID కార్డు తీసుకురావాలి", hi: "होम डेमो के लिए वैध ID लाएं" }, aliases: [], sortOrder: 3 },
  { id: "assess_student_level", label: { en: "Assess student current level in demo", te: "విద్యార్థి స్థాయిని డెమోలో పరీక్షించాలి", hi: "डेमो में छात्र के स्तर की जांच करें" }, aliases: [], sortOrder: 4 },
];
