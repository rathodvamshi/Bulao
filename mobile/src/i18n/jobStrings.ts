import type { SupportedLanguage } from "@bulao/domain";

export type PostJobUIStrings = {
  header: {
    postTitle: string;
    editTitle: string;
    repostTitle: string;
    saveAndExit: string;
    savedToast: string;
    stepOf: string;
    stepOfTotal: string;
    backLabel: string;
    nextLabel: string;
    exitTitle: string;
    exitBody: string;
    exitKeepBtn: string;
    exitConfirmBtn: string;
    backA11y: string;
    languageLabel: string;
  };
  stage1: {
    title: string;
    subtitle: string;
    searchPlaceholder: string;
    recentlyUsed: string;
    allCategories: string;
    noResults: string;
    clearSearch: string;
    continueBtn: string;
    categoryChangedNotice: string;
  };
  stage2: {
    title: string;
    subtitle: string;
    studentGroupsTitle: string;
    studentGroupPrefix: string;
    addAnotherStudent: string;
    removeStudent: string;
    studentsCountLabel: string;
    classLabel: string;
    boardLabel: string;
    boardStateLabel: string;
    streamLabel: string;
    courseLabel: string;
    branchLabel: string;
    yearLabel: string;
    purposeLabel: string;
    examLabel: string;
    examScopeLabel: string;
    subjectsLabel: string;
    searchSubjectsPlaceholder: string;
    selectSubjectsBtn: string;
    topicsLabel: string;
    levelLabel: string;
    mediumLabel: string;
    teachingModeTitle: string;
    tutorArrangementTitle: string;
    singleTutor: string;
    multipleTutors: string;
    tutorPerSubject: string;
    tutorsNeededCount: string;
    tutorRoleTitle: string;
    tutorPreferencesTitle: string;
    extrasTitle: string;
    customRoleLabel: string;
    customRolePlaceholder: string;
    groupNotesPlaceholder: string;
    continueBtn: string;
  };
  stage3: {
    title: string;
    subtitle: string;
    locationSection: string;
    onlineNoAddressNote: string;
    areaLabel: string;
    pickLocationBtn: string;
    changeLocationBtn: string;
    exactAddressLabel: string;
    exactAddressPlaceholder: string;
    landmarkPlaceholder: string;
    privacyHint: string;
    scheduleSection: string;
    whenToStart: string;
    startNow: string;
    startThisWeek: string;
    startSpecificDate: string;
    startFlexible: string;
    startDatePlaceholder: string;
    durationLabel: string;
    durationOneTime: string;
    durationShortTerm: string;
    durationMonthly: string;
    durationOngoing: string;
    daysOfWeekLabel: string;
    timeSlotLabel: string;
    sessionsPerWeekLabel: string;
    hoursPerSessionLabel: string;
    timingWindowLabel: string;
    compensationSection: string;
    budgetTypeLabel: string;
    budgetFixed: string;
    budgetRange: string;
    budgetNegotiable: string;
    budgetAfterDemo: string;
    amountRupeesLabel: string;
    minRupeesLabel: string;
    maxRupeesLabel: string;
    guidelineOptionalLabel: string;
    rateUnitLabel: string;
    allocationLabel: string;
    payoutFrequencyLabel: string;
    demoSection: string;
    offerDemoToggle: string;
    demoFeeModeLabel: string;
    demoFree: string;
    demoPaid: string;
    demoAdjustable: string;
    demoFeeRupeesLabel: string;
    demoDurationLabel: string;
    demoModeLabel: string;
    demoConditionsLabel: string;
    notesSection: string;
    notesPlaceholder: string;
    previewAndPostBtn: string;
    saveChangesBtn: string;
  };
  preview: {
    sheetTitle: string;
    editTitleLabel: string;
    editTitleHint: string;
    summarySection: string;
    learnersSection: string;
    assignmentsSection: string;
    scheduleBudgetSection: string;
    demoSection: string;
    safetyPrivacyBanner: string;
    confirmPostBtn: string;
    confirmUpdateBtn: string;
    editDetailsBtn: string;
    postingLabel: string;
  };
  success: {
    publishedTitle: string;
    publishedBody: string;
    reviewTitle: string;
    reviewBody: string;
    updatedTitle: string;
    updatedBody: string;
    viewJobBtn: string;
    dashboardBtn: string;
    postAnotherBtn: string;
  };
  errors: {
    offlineQueuedTitle: string;
    offlineQueuedBody: string;
    retryBtn: string;
    validationSummaryTitle: string;
  };
};

export const POST_JOB_STRINGS: Record<SupportedLanguage, PostJobUIStrings> = {
  en: {
    header: {
      postTitle: "Post a job",
      editTitle: "Edit job",
      repostTitle: "Repost job",
      saveAndExit: "Save & exit",
      savedToast: "Draft saved on this device",
      stepOf: "Step {current} of 3",
      stepOfTotal: "Step {current} of {total}",
      backLabel: "Back",
      nextLabel: "Next",
      exitTitle: "Exit posting?",
      exitBody: "Your draft is saved. Resume anytime.",
      exitKeepBtn: "Keep editing",
      exitConfirmBtn: "Exit",
      backA11y: "Go back",
      languageLabel: "Language",
    },
    stage1: {
      title: "What do you need?",
      subtitle: "Choose the type of work you need.",
      searchPlaceholder: "Search tuition, Java, Maths...",
      recentlyUsed: "Recently used",
      allCategories: "Choose a category",
      noResults: "No matching category found. You can choose 'Other work'.",
      clearSearch: "Clear search",
      continueBtn: "Continue",
      categoryChangedNotice: "Updated questions for the new category while keeping your location and timing.",
    },
    stage2: {
      title: "Tell us what you need",
      subtitle: "Tap choices below — no typing needed for standard jobs.",
      studentGroupsTitle: "Students / Learners",
      studentGroupPrefix: "Student",
      addAnotherStudent: "+ Add another student",
      removeStudent: "Remove",
      studentsCountLabel: "Number of students",
      classLabel: "Class / Grade",
      boardLabel: "School Board",
      boardStateLabel: "State / Board Name (optional)",
      streamLabel: "Stream (Class 11–12)",
      courseLabel: "Course / Degree",
      branchLabel: "Branch / Specialization",
      yearLabel: "Year / Semester",
      purposeLabel: "Focus / Purpose",
      examLabel: "Target Exam",
      examScopeLabel: "Coaching Scope",
      subjectsLabel: "Subjects",
      searchSubjectsPlaceholder: "Search subjects...",
      selectSubjectsBtn: "Choose subjects",
      topicsLabel: "Topics / Skills",
      levelLabel: "Current Learning Level",
      mediumLabel: "School Medium",
      teachingModeTitle: "Class Mode",
      tutorArrangementTitle: "Tutor Arrangement",
      singleTutor: "One tutor for everything",
      multipleTutors: "Multiple tutors",
      tutorPerSubject: "Separate tutor per subject",
      tutorsNeededCount: "Tutors needed",
      tutorRoleTitle: "Tutor role title",
      tutorPreferencesTitle: "Tutor Preferences (optional)",
      extrasTitle: "Expectations & Safety (optional)",
      customRoleLabel: "Brief title for this requirement",
      customRolePlaceholder: "e.g. Exam scribe, shadow teacher",
      groupNotesPlaceholder: "Optional note (e.g. weak in geometry)",
      continueBtn: "Continue",
    },
    stage3: {
      title: "Location, timing & budget",
      subtitle: "Exact house address stays private until you accept a tutor.",
      locationSection: "Location",
      onlineNoAddressNote: "Online job — no house address needed. Pick your city/area for time zone context.",
      areaLabel: "Area / Locality",
      pickLocationBtn: "Choose area on map / GPS",
      changeLocationBtn: "Change area",
      exactAddressLabel: "House / Flat / Street (shared only after hiring)",
      exactAddressPlaceholder: "Flat no, building, street (optional)",
      landmarkPlaceholder: "Nearby landmark (optional)",
      privacyHint: "Only your locality is public. Exact address and pin stay hidden until hired.",
      scheduleSection: "Schedule & Timing",
      whenToStart: "When to start",
      startNow: "Immediately",
      startThisWeek: "This week",
      startSpecificDate: "Specific date",
      startFlexible: "Flexible",
      startDatePlaceholder: "YYYY-MM-DD",
      durationLabel: "Duration",
      durationOneTime: "One-time",
      durationShortTerm: "Few weeks",
      durationMonthly: "Monthly",
      durationOngoing: "Long term",
      daysOfWeekLabel: "Class days",
      timeSlotLabel: "Preferred time",
      sessionsPerWeekLabel: "Classes per week",
      hoursPerSessionLabel: "Hours per class",
      timingWindowLabel: "Class hours",
      compensationSection: "Budget & Payment",
      budgetTypeLabel: "Budget option",
      budgetFixed: "Fixed fee",
      budgetRange: "Fee range",
      budgetNegotiable: "Negotiable",
      budgetAfterDemo: "Decide after demo",
      amountRupeesLabel: "Amount (₹)",
      minRupeesLabel: "Minimum (₹)",
      maxRupeesLabel: "Maximum (₹)",
      guidelineOptionalLabel: "Approximate budget range (optional, ₹)",
      rateUnitLabel: "Fee per",
      allocationLabel: "Applies to",
      payoutFrequencyLabel: "Payment schedule",
      demoSection: "Demo Class",
      offerDemoToggle: "Request a demo class before finalizing",
      demoFeeModeLabel: "Demo class fee",
      demoFree: "Free demo",
      demoPaid: "Paid demo",
      demoAdjustable: "Paid (adjusted in monthly fee)",
      demoFeeRupeesLabel: "Demo fee (₹)",
      demoDurationLabel: "Demo duration",
      demoModeLabel: "Demo mode",
      demoConditionsLabel: "Demo conditions (optional)",
      notesSection: "Additional note (optional)",
      notesPlaceholder: "Any extra details (avoid sharing phone numbers here)",
      previewAndPostBtn: "Review & Post Job",
      saveChangesBtn: "Review & Save Changes",
    },
    preview: {
      sheetTitle: "Review your job listing",
      editTitleLabel: "Job title (optional to edit)",
      editTitleHint: "Generated automatically from your selections",
      summarySection: "Summary",
      learnersSection: "Requirements",
      assignmentsSection: "Tutor Openings",
      scheduleBudgetSection: "Schedule & Budget",
      demoSection: "Demo Class",
      safetyPrivacyBanner: "Safe & Private: Exact address and phone stay hidden until you accept an applicant.",
      confirmPostBtn: "Post Job Now",
      confirmUpdateBtn: "Save Updated Job",
      editDetailsBtn: "Edit details",
      postingLabel: "Submitting...",
    },
    success: {
      publishedTitle: "Your job is live!",
      publishedBody: "Nearby qualified tutors can now view the locality summary and apply.",
      reviewTitle: "Submitted for safety review",
      reviewBody: "Your listing includes contact details or text that needs a quick check before going live. You can see it on your dashboard.",
      updatedTitle: "Job updated",
      updatedBody: "Changes are saved and active applicants have been notified if schedule or terms changed.",
      viewJobBtn: "View Listing",
      dashboardBtn: "Go to Dashboard",
      postAnotherBtn: "Post another job",
    },
    errors: {
      offlineQueuedTitle: "No connection right now",
      offlineQueuedBody: "Your draft and submission ID are safely saved. Tap Retry when your internet returns — you will not create duplicates.",
      retryBtn: "Retry Now",
      validationSummaryTitle: "Please check these fields:",
    },
  },
  te: {
    header: {
      postTitle: "జాబ్ పోస్ట్ చేయండి",
      editTitle: "జాబ్ సవరించండి",
      repostTitle: "మళ్లీ పోస్ట్ చేయండి",
      saveAndExit: "సేవ్ & నిష్క్రమించు",
      savedToast: "డ్రాఫ్ట్ సేవ్ చేయబడింది",
      stepOf: "దశ {current} / 3",
      stepOfTotal: "దశ {current} / {total}",
      backLabel: "వెనుకకు",
      nextLabel: "తదుపరి",
      exitTitle: "పోస్టింగ్ ఆపేయాలా?",
      exitBody: "మీ డ్రాఫ్ట్ సేవ్ అయింది.",
      exitKeepBtn: "కొనసాగించు",
      exitConfirmBtn: "నిష్క్రమించు",
      backA11y: "వెనక్కి వెళ్లండి",
      languageLabel: "భాష",
    },
    stage1: {
      title: "మీకు ఏమి కావాలి?",
      subtitle: "మీకు కావాల్సిన పని రకాన్ని ఎంచుకోండి.",
      searchPlaceholder: "ట్యూషన్, Java, Maths వెతకండి...",
      recentlyUsed: "ఇటీవల ఉపయోగించినవి",
      allCategories: "వర్గాన్ని ఎంచుకోండి",
      noResults: "సరిపోయే వర్గం కనబడలేదు. 'ఇతర పనులు' ఎంచుకోవచ్చు.",
      clearSearch: "శోధన క్లియర్ చేయండి",
      continueBtn: "కొనసాగండి",
      categoryChangedNotice: "కొత్త వర్గానికి అనుగుణంగా ప్రశ్నలు మారాయి. మీ ప్రాంతం మరియు సమయం భద్రంగా ఉన్నాయి.",
    },
    stage2: {
      title: "అవసరమైన వివరాలు ఎంచుకోండి",
      subtitle: "టైప్ చేయాల్సిన అవసరం లేదు — ఆప్షన్లు ట్యాప్ చేయండి.",
      studentGroupsTitle: "విద్యార్థుల వివరాలు",
      studentGroupPrefix: "విద్యార్థి",
      addAnotherStudent: "+ మరో విద్యార్థిని చేర్చండి",
      removeStudent: "తొలగించు",
      studentsCountLabel: "విద్యార్థుల సంఖ్య",
      classLabel: "తరగతి",
      boardLabel: "బోర్డు",
      boardStateLabel: "రాష్ట్రం పేరు (ఐచ్ఛికం)",
      streamLabel: "స్ట్రీమ్ (ఇంటర్ 11–12)",
      courseLabel: "కోర్సు / డిగ్రీ",
      branchLabel: "బ్రాంచ్",
      yearLabel: "సంవత్సరం / సెమిస్టర్",
      purposeLabel: "లక్ష్యం",
      examLabel: "పోటీ పరీక్ష",
      examScopeLabel: "కోచింగ్ విధానం",
      subjectsLabel: "సబ్జెక్టులు",
      searchSubjectsPlaceholder: "సబ్జెక్టులు వెతకండి...",
      selectSubjectsBtn: "సబ్జెక్టులు ఎంచుకోండి",
      topicsLabel: "అంశాలు / నైపుణ్యాలు",
      levelLabel: "ప్రస్తుత స్థాయి",
      mediumLabel: "మీడియం",
      teachingModeTitle: "క్లాస్ విధానం",
      tutorArrangementTitle: "టీచర్ల సంఖ్య & అమరిక",
      singleTutor: "అన్నింటికీ ఒకే టీచర్",
      multipleTutors: "ఒకరికంటే ఎక్కువ టీచర్లు",
      tutorPerSubject: "ప్రతి సబ్జెక్ట్‌కు వేరే టీచర్",
      tutorsNeededCount: "కావలసిన టీచర్లు",
      tutorRoleTitle: "టీచర్ పాత్ర",
      tutorPreferencesTitle: "టీచర్ ప్రాధాన్యాలు (ఐచ్ఛికం)",
      extrasTitle: "అదనపు అవసరాలు & భద్రత",
      customRoleLabel: "పని పేరు (సంక్షిప్తంగా)",
      customRolePlaceholder: "ఉదా: షాడో టీచర్, ఎగ్జామ్ స్క్రైబ్",
      groupNotesPlaceholder: "ఐచ్ఛిక గమనిక (ఉదా: గణితం బేసిక్స్ కావాలి)",
      continueBtn: "కొనసాగండి",
    },
    stage3: {
      title: "ప్రాంతం, సమయం & బడ్జెట్",
      subtitle: "మీరు టీచర్‌ను అంగీకరించే వరకు పూర్తి ఇంటి చిరునామా గోప్యంగా ఉంటుంది.",
      locationSection: "లొకేషన్",
      onlineNoAddressNote: "ఆన్‌లైన్ క్లాసులు — ఇంటి చిరునామా అవసరం లేదు. మీ నగరం/ప్రాంతం ఎంచుకోండి.",
      areaLabel: "ప్రాంతం / ఏరియా",
      pickLocationBtn: "మ్యాప్ / GPS లో ఎంచుకోండి",
      changeLocationBtn: "ప్రాంతం మార్చండి",
      exactAddressLabel: "ఇంటి నంబర్ / వీధి (హైర్ చేసిన తర్వాతే కనిపిస్తుంది)",
      exactAddressPlaceholder: "ఫ్లాట్ నంబర్, వీధి (ఐచ్ఛికం)",
      landmarkPlaceholder: "దగ్గరలోని గుర్తు (ఐచ్ఛికం)",
      privacyHint: "మీ ప్రాంతం మాత్రమే పబ్లిక్‌గా కనిపిస్తుంది. ఖచ్చితమైన చిరునామా సురక్షితంగా దాచబడుతుంది.",
      scheduleSection: "సమయం & రోజులు",
      whenToStart: "ఎప్పుడు ప్రారంభించాలి",
      startNow: "తక్షణం",
      startThisWeek: "ఈ వారం",
      startSpecificDate: "నిర్దిష్ట తేదీ",
      startFlexible: "ఫ్లెక్సిబుల్",
      startDatePlaceholder: "YYYY-MM-DD",
      durationLabel: "వ్యవధి",
      durationOneTime: "ఒక్క రోజు",
      durationShortTerm: "కొన్ని వారాలు",
      durationMonthly: "నెలవారీ",
      durationOngoing: "దీర్ఘకాలం",
      daysOfWeekLabel: "క్లాస్ రోజులు",
      timeSlotLabel: "సమయం",
      sessionsPerWeekLabel: "వారానికి క్లాసులు",
      hoursPerSessionLabel: "ఒక్కో క్లాస్ సమయం (గంటలు)",
      timingWindowLabel: "క్లాస్ వేళలు",
      compensationSection: "బడ్జెట్ & చెల్లింపు",
      budgetTypeLabel: "బడ్జెట్ రకం",
      budgetFixed: "నిర్ణీత ఫీజు",
      budgetRange: "ఫీజు రేంజ్",
      budgetNegotiable: "మాట్లాడుకోవచ్చు",
      budgetAfterDemo: "డెమో తర్వాత నిర్ణయం",
      amountRupeesLabel: "మొత్తం (₹)",
      minRupeesLabel: "కనీసం (₹)",
      maxRupeesLabel: "గరిష్టం (₹)",
      guidelineOptionalLabel: "సుమారు బడ్జెట్ (ఐచ్ఛికం, ₹)",
      rateUnitLabel: "ఫీజు లెక్కింపు",
      allocationLabel: "వర్తింపు",
      payoutFrequencyLabel: "చెల్లింపు విధానం",
      demoSection: "డెమో క్లాస్",
      offerDemoToggle: "ఖరారు చేయడానికి ముందు డెమో క్లాస్ కావాలి",
      demoFeeModeLabel: "డెమో క్లాస్ ఫీజు",
      demoFree: "ఉచిత డెమో",
      demoPaid: "పెయిడ్ డెమో",
      demoAdjustable: "నెల ఫీజులో సర్దుబాటు",
      demoFeeRupeesLabel: "డెమో ఫీజు (₹)",
      demoDurationLabel: "డెమో సమయం",
      demoModeLabel: "డెమో విధానం",
      demoConditionsLabel: "డెమో షరతులు (ఐచ్ఛికం)",
      notesSection: "అదనపు గమనిక (ఐచ్ఛికం)",
      notesPlaceholder: "ఇతర వివరాలు (ఇక్కడ ఫోన్ నంబర్లు రాయవద్దు)",
      previewAndPostBtn: "ప్రివ్యూ చూసి పోస్ట్ చేయండి",
      saveChangesBtn: "ప్రివ్యూ చూసి సేవ్ చేయండి",
    },
    preview: {
      sheetTitle: "మీ జాబ్ వివరాలు సరిచూసుకోండి",
      editTitleLabel: "జాబ్ శీర్షిక (మార్చుకోవచ్చు)",
      editTitleHint: "మీ ఎంపికల ఆధారంగా స్వయంచాలకంగా తయారైంది",
      summarySection: "సారాంశం",
      learnersSection: "అవసరాలు",
      assignmentsSection: "టీచర్ అవసరాలు",
      scheduleBudgetSection: "సమయం & బడ్జెట్",
      demoSection: "డెమో క్లాస్",
      safetyPrivacyBanner: "సురక్షితం & గోప్యం: టీచర్‌ను అంగీకరించే వరకు ఫోన్ నంబర్ మరియు ఖచ్చితమైన చిరునామా దాచబడతాయి.",
      confirmPostBtn: "ఇప్పుడే పోస్ట్ చేయండి",
      confirmUpdateBtn: "మార్పులు సేవ్ చేయండి",
      editDetailsBtn: "వివరాలు మార్చండి",
      postingLabel: "పోస్ట్ అవుతోంది...",
    },
    success: {
      publishedTitle: "మీ జాబ్ పోస్ట్ చేయబడింది!",
      publishedBody: "దగ్గరలోని అర్హులైన టీచర్లు ఇప్పుడు చూసి దరఖాస్తు చేసుకోవచ్చు.",
      reviewTitle: "భద్రతా తనిఖీ కోసం పంపబడింది",
      reviewBody: "మీ పోస్ట్‌లో తనిఖీ చేయాల్సిన పదాలు లేదా కాంటాక్ట్ వివరాలు ఉన్నాయి. త్వరలో సమీక్షించబడుతుంది.",
      updatedTitle: "జాబ్ అప్‌డేట్ చేయబడింది",
      updatedBody: "మీ మార్పులు సేవ్ చేయబడ్డాయి మరియు దరఖాస్తుదారులకు తెలియజేయబడింది.",
      viewJobBtn: "పోస్ట్ చూడండి",
      dashboardBtn: "డ్యాష్‌బోర్డ్‌కు వెళ్లండి",
      postAnotherBtn: "మరో జాబ్ పోస్ట్ చేయండి",
    },
    errors: {
      offlineQueuedTitle: "ఇంటర్నెట్ కనెక్షన్ లేదు",
      offlineQueuedBody: "మీ వివరాలు సురక్షితంగా ఉన్నాయి. నెట్ వచ్చాక 'మళ్లీ ప్రయత్నించండి' నొక్కండి.",
      retryBtn: "మళ్లీ ప్రయత్నించండి",
      validationSummaryTitle: "దయచేసి వీటిని సరిచేయండి:",
    },
  },
  hi: {
    header: {
      postTitle: "जॉब पोस्ट करें",
      editTitle: "जॉब संपादित करें",
      repostTitle: "फिर से पोस्ट करें",
      saveAndExit: "सेव और बाहर निकलें",
      savedToast: "ड्राफ्ट सेव हो गया",
      stepOf: "चरण {current} / 3",
      stepOfTotal: "चरण {current} / {total}",
      backLabel: "पीछे",
      nextLabel: "आगे",
      exitTitle: "पोस्टिंग छोड़ें?",
      exitBody: "आपका ड्राफ्ट सेव हो गया है।",
      exitKeepBtn: "जारी रखें",
      exitConfirmBtn: "बाहर निकलें",
      backA11y: "वापस जाएं",
      languageLabel: "भाषा",
    },
    stage1: {
      title: "आपको क्या चाहिए?",
      subtitle: "आपको जिस प्रकार का काम चाहिए वह चुनें।",
      searchPlaceholder: "ट्यूशन, Java, Maths खोजें...",
      recentlyUsed: "हाल ही में उपयोग किया गया",
      allCategories: "श्रेणी चुनें",
      noResults: "कोई मिलती श्रेणी नहीं मिली। आप 'अन्य काम' चुन सकते हैं।",
      clearSearch: "खोज साफ़ करें",
      continueBtn: "आगे बढ़ें",
      categoryChangedNotice: "नई श्रेणी के अनुसार प्रश्न अपडेट किए गए। आपका स्थान और समय सुरक्षित है।",
    },
    stage2: {
      title: "आवश्यक विवरण चुनें",
      subtitle: "सामान्य जॉब के लिए कुछ भी टाइप करने की ज़रूरत नहीं — बस विकल्प चुनें।",
      studentGroupsTitle: "छात्र / सीखने वाले",
      studentGroupPrefix: "छात्र",
      addAnotherStudent: "+ एक और छात्र जोड़ें",
      removeStudent: "हटाएं",
      studentsCountLabel: "छात्रों की संख्या",
      classLabel: "कक्षा / ग्रेड",
      boardLabel: "बोर्ड",
      boardStateLabel: "राज्य का नाम (वैकल्पिक)",
      streamLabel: "स्ट्रीम (कक्षा 11–12)",
      courseLabel: "कोर्स / डिग्री",
      branchLabel: "ब्रांच / विषय क्षेत्र",
      yearLabel: "वर्ष / सेमेस्टर",
      purposeLabel: "उद्देश्य",
      examLabel: "लक्ष्य परीक्षा",
      examScopeLabel: "कोचिंग का दायरा",
      subjectsLabel: "विषय",
      searchSubjectsPlaceholder: "विषय खोजें...",
      selectSubjectsBtn: "विषय चुनें",
      topicsLabel: "विषय / कौशल",
      levelLabel: "वर्तमान स्तर",
      mediumLabel: "माध्यम",
      teachingModeTitle: "पढ़ाने का माध्यम",
      tutorArrangementTitle: "शिक्षक व्यवस्था",
      singleTutor: "सभी के लिए एक शिक्षक",
      multipleTutors: "एक से अधिक शिक्षक",
      tutorPerSubject: "हर विषय के लिए अलग शिक्षक",
      tutorsNeededCount: "आवश्यक शिक्षक",
      tutorRoleTitle: "शिक्षक भूमिका शीर्षक",
      tutorPreferencesTitle: "शिक्षक प्राथमिकताएं (वैकल्पिक)",
      extrasTitle: "अपेक्षाएं और सुरक्षा (वैकल्पिक)",
      customRoleLabel: "काम का संक्षिप्त शीर्षक",
      customRolePlaceholder: "जैसे: शैडो टीचर, परीक्षा लेखक",
      groupNotesPlaceholder: "वैकल्पिक नोट (जैसे: गणित की बुनियाद कमजोर है)",
      continueBtn: "आगे बढ़ें",
    },
    stage3: {
      title: "स्थान, समय और बजट",
      subtitle: "शिक्षक को स्वीकार करने तक आपका पूरा पता निजी रहता है।",
      locationSection: "स्थान",
      onlineNoAddressNote: "ऑनलाइन क्लास — घर के पते की आवश्यकता नहीं है। समय क्षेत्र के लिए शहर/क्षेत्र चुनें।",
      areaLabel: "क्षेत्र / इलाका",
      pickLocationBtn: "मानचित्र / GPS से चुनें",
      changeLocationBtn: "क्षेत्र बदलें",
      exactAddressLabel: "मकान नं. / गली (चयन के बाद साझा होगा)",
      exactAddressPlaceholder: "फ्लैट नं., इमारत, गली (वैकल्पिक)",
      landmarkPlaceholder: "पास का लैंडमार्क (वैकल्पिक)",
      privacyHint: "केवल आपका क्षेत्र सार्वजनिक दिखेगा। सटीक पता चयन के बाद ही दिखेगा।",
      scheduleSection: "समय और दिन",
      whenToStart: "कब शुरू करना है",
      startNow: "तुरंत",
      startThisWeek: "इस सप्ताह",
      startSpecificDate: "निश्चित तिथि",
      startFlexible: "लचीला",
      startDatePlaceholder: "YYYY-MM-DD",
      durationLabel: "अवधि",
      durationOneTime: "एक बार",
      durationShortTerm: "कुछ सप्ताह",
      durationMonthly: "मासिक",
      durationOngoing: "लंबे समय तक",
      daysOfWeekLabel: "क्लास के दिन",
      timeSlotLabel: "पसंदीदा समय",
      sessionsPerWeekLabel: "सप्ताह में कक्षाएं",
      hoursPerSessionLabel: "प्रति क्लास घंटे",
      timingWindowLabel: "क्लास का समय",
      compensationSection: "बजट और भुगतान",
      budgetTypeLabel: "बजट विकल्प",
      budgetFixed: "निश्चित शुल्क",
      budgetRange: "शुल्क सीमा",
      budgetNegotiable: "बातचीत से तय",
      budgetAfterDemo: "डेमो के बाद तय",
      amountRupeesLabel: "राशि (₹)",
      minRupeesLabel: "न्यूनतम (₹)",
      maxRupeesLabel: "अधिकतम (₹)",
      guidelineOptionalLabel: "अनुमानित बजट (वैकल्पिक, ₹)",
      rateUnitLabel: "शुल्क प्रति",
      allocationLabel: "लागू होता है",
      payoutFrequencyLabel: "भुगतान समय",
      demoSection: "डेमो क्लास",
      offerDemoToggle: "फाइनल करने से पहले डेमो क्लास चाहिए",
      demoFeeModeLabel: "डेमो क्लास शुल्क",
      demoFree: "मुफ्त डेमो",
      demoPaid: "पेड डेमो",
      demoAdjustable: "मासिक शुल्क में समायोजित",
      demoFeeRupeesLabel: "डेमो शुल्क (₹)",
      demoDurationLabel: "डेमो अवधि",
      demoModeLabel: "डेमो मोड",
      demoConditionsLabel: "डेमो शर्तें (वैकल्पिक)",
      notesSection: "अतिरिक्त नोट (वैकल्पिक)",
      notesPlaceholder: "अन्य विवरण (कृपया यहाँ फोन नंबर न लिखें)",
      previewAndPostBtn: "समीक्षा करें और पोस्ट करें",
      saveChangesBtn: "समीक्षा करें और सेव करें",
    },
    preview: {
      sheetTitle: "अपनी जॉब की जांच करें",
      editTitleLabel: "जॉब शीर्षक (बदल सकते हैं)",
      editTitleHint: "आपके चुने हुए विकल्पों से अपने आप तैयार किया गया",
      summarySection: "सारांश",
      learnersSection: "आवश्यकताएं",
      assignmentsSection: "शिक्षक पद",
      scheduleBudgetSection: "समय और बजट",
      demoSection: "डेमो क्लास",
      safetyPrivacyBanner: "सुरक्षित और निजी: आवेदन स्वीकार करने तक फोन नंबर और सटीक पता गुप्त रहेगा।",
      confirmPostBtn: "अभी पोस्ट करें",
      confirmUpdateBtn: "बदलाव सेव करें",
      editDetailsBtn: "विवरण बदलें",
      postingLabel: "पोस्ट हो रहा है...",
    },
    success: {
      publishedTitle: "आपकी जॉब लाइव हो गई है!",
      publishedBody: "आसपास के योग्य शिक्षक अब इसे देखकर आवेदन कर सकते हैं।",
      reviewTitle: "सुरक्षा जांच के लिए भेजा गया",
      reviewBody: "आपकी पोस्ट में जांच योग्य विवरण हैं। समीक्षा पूरी होते ही यह लाइव हो जाएगी।",
      updatedTitle: "जॉब अपडेट हो गई",
      updatedBody: "बदलाव सेव हो गए हैं और संबंधित आवेदकों को सूचित किया गया है।",
      viewJobBtn: "लिस्टिंग देखें",
      dashboardBtn: "डैशबोर्ड पर जाएं",
      postAnotherBtn: "एक और जॉब पोस्ट करें",
    },
    errors: {
      offlineQueuedTitle: "इंटरनेट कनेक्शन नहीं है",
      offlineQueuedBody: "आपका ड्राफ्ट और सबमिशन ID सुरक्षित है। इंटरनेट आने पर पुनः प्रयास करें।",
      retryBtn: "पुनः प्रयास करें",
      validationSummaryTitle: "कृपया इनकी जांच करें:",
    },
  },
};
