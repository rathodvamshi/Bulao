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

export const POST_JOB_STRINGS: { en: PostJobUIStrings } = {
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
};
