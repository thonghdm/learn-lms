import { CourseStatus } from "@/types";

export type Locale = "vi" | "zh-TW" | "en";

export const DEFAULT_LOCALE: Locale = "vi";

export const SUPPORTED_LOCALES: {
  value: Locale;
  label: string;
  shortLabel: string;
  intlTag: string;
}[] = [
  { value: "vi", label: "Tiếng Việt", shortLabel: "VI", intlTag: "vi-VN" },
  { value: "zh-TW", label: "繁體中文", shortLabel: "繁中", intlTag: "zh-TW" },
  { value: "en", label: "English", shortLabel: "EN", intlTag: "en-US" },
];

export type AdminModuleKey =
  | "dashboard"
  | "courses"
  | "assessments"
  | "personality"
  | "tags"
  | "media"
  | "users"
  | "org-units"
  | "roles"
  | "settings"
  | "notification-settings"
  | "audit-logs"
  | "email-logs"
  | "certificates"
  | "announcements";

export interface AdminCoursesMessages {
  page: {
    eyebrow: string;
    title: string;
    description: string;
    createButton: string;
    languageLabel: string;
  };
  toolbar: {
    searchPlaceholder: string;
    searchAriaLabel: string;
    clearSearch: string;
    statusFilterLabel: string;
    statusAll: string;
    instructorFilterLabel: string;
    instructorAll: string;
    sortLabel: string;
    sortOptions: {
      display_order: string;
      updated_desc: string;
      created_desc: string;
      title_asc: string;
      title_desc: string;
    };
    resetFilters: string;
  };
  status: Record<CourseStatus, string>;
  visibilityPublic: string;
  visibilityInternal: string;
  table: {
    caption: (count: number) => string;
    columns: {
      course: string;
      code: string;
      content: string;
      deliveryMode: string;
      enrollments: string;
      status: string;
      updatedAt: string;
      actions: string;
    };
    noCode: string;
    unassignedInstructor: string;
    chaptersCount: (count: number) => string;
    sessionsCount: (count: number) => string;
    lessonsCount: (count: number) => string;
    learnersCount: (count: number) => string;
    free: string;
    loadingLabel: string;
  };
  actions: {
    menuAriaLabel: (title: string) => string;
    viewDetails: string;
    edit: string;
    duplicate: string;
    publish: string;
    moveToDraft: string;
    archive: string;
    restoreDraft: string;
    delete: string;
    deleteDisabledHint: string;
  };
  confirmations: {
    archiveTitle: (title: string) => string;
    archiveDescription: string;
    archiveConfirm: string;
    archiving: string;
    deleteTitle: (title: string) => string;
    deleteDescription: string;
    deleteConfirm: string;
    deleting: string;
    duplicateTitle: (title: string) => string;
    duplicateDescription: string;
    duplicateConfirm: string;
    duplicating: string;
    cancel: string;
  };
  drawer: {
    titleFallback: string;
    subtitle: string;
    loading: string;
    loadError: string;
    retry: string;
    descriptionHeading: string;
    noDescription: string;
    metadata: {
      code: string;
      instructor: string;
      price: string;
      lessons: string;
      learners: string;
      createdAt: string;
      updatedAt: string;
    };
    lessonsHeading: (count: number) => string;
    noLessons: string;
    lessonVideo: string;
    lessonText: string;
    manageLessonsButton: string;
    editButton: string;
    closeButton: string;
  };
  modal: {
    createTitle: string;
    createDescription: string;
    createSubmit: string;
    creating: string;
    editTitle: string;
    editDescription: string;
    editSubmit: string;
    saving: string;
    cancel: string;
    fields: {
      title: string;
      titlePlaceholder: string;
      code: string;
      codePlaceholder: string;
      codeHint: string;
      description: string;
      descriptionPlaceholder: string;
      price: string;
      priceHint: string;
      instructor: string;
      instructorPlaceholder: string;
      noInstructors: string;
      imageUrl: string;
      imageUrlPlaceholder: string;
      imageUrlHint: string;
      status: string;
      statusHints: Record<CourseStatus, string>;
    };
    validation: {
      titleRequired: string;
      titleMin: string;
      descriptionRequired: string;
      descriptionMin: string;
      priceMin: string;
      instructorRequired: string;
      codeInvalid: string;
      imageUrlInvalid: string;
    };
  };
  pagination: {
    summary: (from: number, to: number, total: number) => string;
    rowsPerPage: string;
    previous: string;
    next: string;
    pageOf: (page: number, totalPages: number) => string;
  };
  states: {
    emptyTitle: string;
    emptyDescription: string;
    noResultsTitle: string;
    noResultsDescription: string;
    errorTitle: string;
    loadFailed: string;
    instructorsLoadFailed: string;
  };
  toasts: {
    created: (title: string) => string;
    createFailed: string;
    updated: string;
    updateFailed: string;
    duplicated: (title: string) => string;
    duplicateFailed: string;
    duplicateMediaRestricted: string;
    statusUpdated: (statusLabel: string) => string;
    statusUpdateFailed: string;
    deleted: string;
    deleteFailed: string;
  };
}

export interface AdminCommonMessages {
  optionCount: (count: number) => string;
  noMatchingOptions: (query: string) => string;
  paginationSummary: (from: number, to: number, total: number) => string;
  save: string;
  saving: string;
  cancel: string;
  close: string;
  back: string;
  edit: string;
  delete: string;
  confirm: string;
  retry: string;
  loading: string;
  search: string;
  all: string;
  none: string;
  active: string;
  inactive: string;
  actions: string;
  status: string;
  empty: string;
  emptyHint: string;
  errorTitle: string;
  failed: string;
  forbidden: string;
  unauthorized: string;
  notFound: string;
  conflict: string;
  invalid: string;
  errorDetails: {
    unitCodeRequired: string;
    nameRequired: string;
    parentMissing: string;
    parentCycle: string;
    managerChoice: string;
    unitInUse: string;
    offlineCourseRequired: string;
    sessionDates: string;
    sessionOrderChanged: string;
    sessionEditClosed: string;
    sessionCapacity: string;
  };
  saved: string;
  deleted: string;
  up: string;
  down: string;
  expand: string;
  collapse: string;
  importCsv: string;
  exportCsv: string;
  csvFile: string;
  csvText: string;
  importHint: string;
  importing: string;
  importSubmit: string;
  importSuccess: string;
  importFailed: string;
  row: string;
  importRowError: string;
  csvInvalid: string;
  required: string;
  nameRequired: string;
  passwordInvalid: string;
  emailInvalid: string;
  details: string;
  select: string;
  noOptions: string;
  refresh: string;
}

export interface OrgUnitsMessages {
  totalDescription: (total: number) => string;
  import: string;
  memberCount: (count: number) => string;
  mbtiDistribution: string;
  introvert: string;
  extrovert: string;
  unassessed: string;
  noMembers: string;
  transfer: string;
  transferTitle: string;
  transferDescription: (employee: string, source: string) => string;
  sourceUnit: string;
  destinationUnit: string;
  startDate: string;
  endDate: string;
  temporaryUntil: (date: string) => string;
  scheduledFrom: (date: string) => string;
  confirmTransfer: string;
  transferSaved: string;
  invalidDates: string;
  endDatePast: string;
  transferOverlap: string;
  sameUnit: string;
  inactiveDestination: string;
  inactiveUser: string;
  transferNote: string;
  transferNotePlaceholder: string;
  transferDateHint: string;
  transferModeImmediatePermanent: string;
  transferModeImmediateTemp: (date: string) => string;
  transferModeScheduledPermanent: (start: string) => string;
  transferModeScheduledTemp: (start: string, end: string) => string;
  scheduledStatus: string;
  cancelTransfer: string;
  cancelTransferTitle: string;
  cancelTransferDescription: (
    employee: string,
    from: string,
    to: string,
    start: string,
  ) => string;
  cancelTransferConfirm: string;
  cancelTransferCancelled: string;
  cancelTransferReason: string;
  cancelTransferReasonPlaceholder: string;
  transferNotCancellable: string;
  transferAlreadyEffective: string;
  utcDateLabel: (date: string) => string;
  archiveBlocked: string;
  invalidRetainedManager: string;
  unitInUse: string;
  headquarters: string;
  title: string;
  description: string;
  add: string;
  createTitle: string;
  editTitle: string;
  name: string;
  code: string;
  type: string;
  department: string;
  branch: string;
  parent: string;
  root: string;
  address: string;
  phone: string;
  members: string;
  manager: string;
  unassigned: string;
  createManager: string;
  managerHint: string;
  fullName: string;
  username: string;
  jobTitle: string;
  email: string;
  password: string;
  deleteTitle: string;
  deleteHint: string;
  search: string;
  importHint: string;
}

export interface UsersMessages {
  title: string;
  description: string;
  add: string;
  createTitle: string;
  quota: string;
  quotaFull: string;
  quotaHint: string;
  activeCount: string;
  suspendedCount: string;
  mbti: string;
  tested: string;
  untested: string;
  extrovert: string;
  introvert: string;
  search: string;
  orgUnit: string;
  allUnits: string;
  accountStatus: string;
  contentLanguage: string;
  allLanguages: string;
  employeeCode: string;
  name: string;
  firstName: string;
  lastName: string;
  email: string;
  username: string;
  password: string;
  jobTitle: string;
  phone: string;
  hireDate: string;
  birthDate: string;
  leaveDate: string;
  roles: string;
  mbtiType: string;
  console: string;
  notes: string;
  basic: string;
  credentials: string;
  newPassword: string;
  passwordHint: string;
  usernameHint: string;
  suspend: string;
  activate: string;
  suspendTitle: string;
  activateTitle: string;
  statusHint: string;
  danger: string;
  transfer: string;
  transferHint: string;
  transferFirst: string;
  transferSecond: string;
  transferFinalHint: string;
  transferred: string;
  roleRequired: string;
  importHint: string;
}

export interface RolesMessages {
  totalDescription: (total: number) => string;
  scope: string;
  systemAdmin: string;
  fullAccess: string;
  learnerOnly: string;
  adminPermissions: (count: number) => string;
  defaultRule: string;
  hierarchyRule: string;
  scopeNotice: string;
  presetsTitle: string;
  presetHint: string;
  clearAll: string;
  deselect: string;
  permissionCount: (enabled: number, total: number) => string;
  vietnameseName: string;
  nameHint: string;
  codePlaceholder: string;
  codeHint: string;
  unknownModuleDescription: string;
  groups: Record<
    import("@/lib/admin-role-permissions").PermissionGroup,
    string
  >;
  presets: Record<
    import("@/lib/admin-role-permissions").PermissionPreset,
    string
  >;
  moduleDescriptions: Record<
    import("@/types/admin-org-rbac").RbacModule,
    string
  >;
  title: string;
  description: string;
  add: string;
  createTitle: string;
  editTitle: string;
  name: string;
  code: string;
  level: string;
  userCount: string;
  default: string;
  setDefault: string;
  defaultTitle: string;
  defaultHint: string;
  hierarchyHint: string;
  locked: string;
  matrix: string;
  module: string;
  selectAll: string;
  view: string;
  create: string;
  update: string;
  review: string;
  publish: string;
  delete: string;
  unsupported: string;
  deleteTitle: string;
  deleteHint: string;
  modules: Record<import("@/types/admin-org-rbac").RbacModule, string>;
}

export interface TagsMessages {
  title: string;
  description: string;
  add: string;
  createTitle: string;
  editTitle: string;
  name: string;
  languages: string;
  search: string;
  usage: string;
  courses: string;
  questions: string;
  expand: string;
  collapse: string;
  deleteTitle: string;
  deleteHint: string;
  duplicate: string;
  totalCount: (count: number) => string;
}

export interface MediaMessages {
  title: string;
  description: string;
  cleanupNotice: string;
  storage: string;
  root: string;
  up: string;
  breadcrumbs: string;
  newFolder: string;
  renameFolder: string;
  folderName: string;
  folderHint: string;
  locked: string;
  deleteFolder: string;
  deleteFolderHint: string;
  upload: string;
  uploading: string;
  uploadProgress: string;
  uploadHint: string;
  uploaded: string;
  tooLarge: string;
  invalidUpload: string;
  conflict: string;
  search: string;
  category: string;
  allCategories: string;
  list: string;
  grid: string;
  name: string;
  size: string;
  folder: string;
  image: string;
  video: string;
  audio: string;
  pdf: string;
  document: string;
  inUse: string;
  selectAsset: string;
  selectAll: string;
  selectionLimit: string;
  cut: string;
  copy: string;
  paste: string;
  deleteSelected: string;
  deleteAssets: string;
  deleteAssetsHint: string;
  preview: string;
  download: string;
  noPreview: string;
  loadFailed: string;
  choose: string;
  pickerTitle: string;
  pickerHint: string;
  coverPreview: string;
  uploadImage: string;
  uploadingImage: string;
  changeCover: string;
  removeCover: string;
  dropImageTitle: string;
  coverRecommendHint: string;
  emptyHint: string;
  units: [string, string, string, string];
  categories: Record<import("@/types/admin-tags-media").MediaCategory, string>;
  selectedCount: (count: number) => string;
  clipboardCount: (count: number) => string;
  deletionResult: (deleted: number, failed: number) => string;
}

export interface OrganizationWorkspaceMessages {
  signInTitle: string;
  signInDescription: string;
  signIn: string;
  loadError: string;
  back: string;
  allOrganizations: string;
  workspaceModeLabel(mode: string): string;
  deadlineTimezone(timezone: string): string;
  switchOrganization: string;
  sections: string;
  unreadSuffix: string;
  saved: string;
  myTraining: string;
  myLearning: string;
  catalog: string;
  aiCoach: string;
  peopleTeams: string;
  membersGroups: string;
  certifications: string;
  reports: string;
  inbox: string;
  settings: string;
  noCertificates: string;
  noCertificatesDescription: string;
  goToTraining: string;
  legacy: string;
  noExpiry: string;
  expired: string;
  valid: string;
  issued: string;
  legacyIssued: string;
  validity: string;
  legacyRecord: string;
  validUntilDate(date: string): string;
  expiredDate(date: string): string;
  credentialId: string;
  credentialIdPrefix: string;
  viewCertificate: string;
  studyCoach: string;
  studyCoachDescription: string;
  studyPrompt: string;
  studyPlaceholder: string;
  askCoach: string;
  coachResponse: string;
  coursesAvailable(count: number): string;
  createCourse: string;
  noCourses: string;
  noCoursesTeacher: string;
  noCoursesLearner: string;
  lessonCount(count: number): string;
  quiz: string;
  completionCertificate: string;
  startLearning: string;
  edit: string;
  assignTraining: string;
  assignTrainingHint: string;
  course: string;
  chooseCourseRequired: string;
  chooseCourse: string;
  createCourseFirst: string;
  team: string;
  optional: string;
  individualOnly: string;
  deadline: string;
  deviceTimezone: string;
  employees: string;
  optionalWithTeam: string;
  assignments: string;
  noAssignments: string;
  noAssignmentsHint: string;
  member: string;
  cancelled: string;
  completedRenewing: string;
  active: string;
  due: string;
  cancel: string;
  cancelTitle: string;
  cancelAssignment: string;
  noReminders: string;
  noRemindersHint: string;
  newNotice: string;
  markRead: string;
  employeeProgress: string;
  exportCsv: string;
  filterReport: string;
  employee: string;
  department: string;
  status: string;
  inProgress: string;
  completed: string;
  overdue: string;
  all: string;
  noReportMatches: string;
  clearFiltersHint: string;
  clearFilters: string;
  reportCaption(count: number): string;
  courseCycle: string;
  progress: string;
  certification: string;
  cycleLabel(cycle: number): string;
  academicEnrollmentPrefix: string;
  learnerDashboard: string;
  viewCertificateLabel(course: string): string;
  editCourseLabel(course: string): string;
  cancelAssignmentLabel(course: string, learner: string): string;
  cancelAssignmentDescription(learner: string, course: string): string;
  markReadLabel(subject: string): string;
  validityMonths(months: number): string;
  issuedDate(date: string): string;
  reportSummaryLabels: {
    total: string;
    completed: string;
    overdue: string;
    expired: string;
  };
  trainingPanel: {
    statusCancelled: string;
    statusCompleted: string;
    statusOverdue: string;
    statusInProgress: string;
    statActiveCourses: string;
    statCompletedCycles: string;
    statDueThisWeek: string;
    statCertificatesEarned: string;
    emptyTitle: string;
    emptyDescription: string;
    browseCatalog: string;
    summaryHeading: string;
    summaryDescription: string;
    yourCourses: string;
    quizOnlyRenewal: string;
    lessonsProgress(done: number, total: number): string;
    courseProgressAria(title: string): string;
    dueLabel(date: string): string;
    assignmentCancelled: string;
    completedOn(date: string): string;
    certificateInTab: string;
    completedSr: string;
    watchLessonVideo: string;
    opensInNewTab: string;
    lessonCompleted: string;
    markLessonComplete: string;
    knowledgeCheck: string;
    passPercent(percent: number): string;
    attemptsUsed(used: number, max: number): string;
    unlimitedAttempts: string;
    completeLessonsFirst: string;
    submitQuiz: string;
    attemptHistory: string;
    attemptNumber(num: number): string;
    quizPassed: string;
    quizNotPassed: string;
  };
  peoplePanel: {
    roleLearner: string;
    roleLearnerDesc: string;
    roleManager: string;
    roleManagerDesc: string;
    roleInstructor: string;
    roleInstructorDesc: string;
    roleAdmin: string;
    roleAdminDesc: string;
    inviteMember: string;
    inviteHint: string;
    email: string;
    orgRole: string;
    createInvitation: string;
    invitationLink: string;
    copied: string;
    copy: string;
    linkCopiedToast: string;
    linkCopyFailedToast: string;
    membersHeading: string;
    membersTotal(count: number): string;
    noMembersYet: string;
    noMembersAdminHint: string;
    noMembersMemberHint: string;
    membersTableCaption: string;
    colName: string;
    colRole: string;
    colDepartment: string;
    colStatus: string;
    colActions: string;
    roleFor(name: string): string;
    departmentFor(name: string): string;
    unassigned: string;
    statusActive: string;
    statusInactive: string;
    deactivate: string;
    deactivateLabel(name: string): string;
    deactivateTitle(name: string): string;
    deactivateDesc: string;
    reactivate: string;
    reactivateLabel(name: string): string;
    teamsHeading: string;
    noTeamsYet: string;
    noTeamsAdminHint: string;
    noTeamsMemberHint: string;
    memberCount(count: number): string;
    noDepartment: string;
    editTeamLabel(name: string): string;
    addDepartment: string;
    departmentName: string;
    editTeamTitle(name: string): string;
    createTeam: string;
    teamName: string;
    membersAndManagers: string;
    managesThisTeam: string;
    managesTeamLabel(name: string): string;
    saveTeam: string;
  };
  settingsPanel: {
    workspaceSettings: string;
    orgName: string;
    timezone: string;
    learningMode: string;
    modeHint: string;
    modulesHeading: string;
    modulesHint: string;
    modTeams: string;
    modAssessments: string;
    modCertifications: string;
    modReminders: string;
    modReports: string;
    modeProfessional: string;
    modeProfessionalDesc: string;
    modeAcademic: string;
    modeAcademicDesc: string;
    saveSettings: string;
    emailDelivery: string;
    emailEnabledDesc: string;
    emailNotConfiguredDesc: string;
    noEmailsYet: string;
    noEmailsDesc: string;
    emailLogCaption: string;
    colRecipient: string;
    colAttempts: string;
    deliverySent: string;
    deliveryPending: string;
    deliverySending: string;
    deliveryFailed: string;
    deliveryCancelled: string;
    deliveryDisabled: string;
  };
}

export interface Messages {
  organizationWorkspaceDetail: OrganizationWorkspaceMessages;
  adminLessons: {
    eyebrow: string;
    title: string;
    description: string;
    add: string;
    loadFailed: string;
    empty: string;
    emptyWithCourses: string;
    emptyWithoutCourses: string;
    goToCourses: string;
    updated: string;
    deleted: string;
    created: (title: string) => string;
    tableCaption: (count: number) => string;
    colLesson: string;
    colCourse: string;
    colDuration: string;
    colCreated: string;
    colActions: string;
    hasVideo: string;
    unknownCourse: string;
    durationMinutes: (minutes: number) => string;
    deleteDescription: string;
    itemType: string;
  };
  organizationWorkspace: {
    moduleDisabledTitle: string;
    moduleDisabledDescription: string;
    created: string;
    certMissing: string;
    spaces: string;
    title: string;
    intro: string;
    listSignIn: string;
    listHint: string;
    empty: string;
    emptyHint: string;
    browse: string;
    workspace: string;
    courses: string;
    create: string;
    createTitle: string;
    createHint: string;
    name: string;
    mode: string;
    timezone: string;
    adminEmail: string;
    join: string;
    joinHint: string;
    missingInvitation: string;
    accept: string;
    signup: string;
    signedInAs: string;
    certSignIn: string;
    certHint: string;
    back: string;
    print: string;
    certTitle: string;
    certifies: string;
    completed: string;
    issued: string;
    expiry: string;
    credential: string;
    record: string;
    legacy: string;
    professional: string;
    academic: string;
    teams: string;
    assessments: string;
    certifications: string;
    reminders: string;
    reports: string;
  };
  overviewLogs: {
    title: string;
    training: string;
    reports: string;
    resources: string;
    period: string;
    refreshing: string;
    completionRate: string;
    completionOf: (completed: number, total: number) => string;
    passRate: string;
    passBreakdown: (passed: number, failed: number) => string;
    activeStaff: string;
    activeToday: (count: number) => string;
    actionRequired: string;
    pendingCertificates: string;
    pendingEnrollments: string;
    topUnits: string;
    unitCompletionHint: string;
    memberCount: string;
    rank: (rank: number) => string;
    organizationBreakdown: string;
    roleAndUnit: string;
    distributionTotals: string;
    activityTooltip: (period: string, label: string, count: number) => string;
    employeeCode: string;
    orgUnitName: string;
    createSurvey: string;
    security: string;
    ai7d: string;
    viewAuditLog: string;
    ai: string;
    points: string;
    tokens: string;
    trend: string;
    trendPeriod: (period: "day" | "week" | "month", count: number) => string;
    filters: string;
    searchPlaceholder: string;
    collapse: string;
    storage: string;
    streaming: string;
    media: string;
    videoTranscode: string;
    homeworkSignature: string;
    export: string;
    videoMinutes: string;
    audioMinutes: string;
    totalMinutes: string;
    activeViewers: string;
    failedLogins24h: string;
    distinctFailedIps24h: string;
    writeEvents7d: string;
    org: string;
    activity: string;
    activityCoverage: string;
    day: string;
    week: string;
    month: string;
    byRole: string;
    byUnit: string;
    totalUsers: string;
    units: string;
    roles: string;
    activeUsers: string;
    suspendedUsers: string;
    progress: string;
    assessments: string;
    "repeat-views": string;
    satisfaction: string;
    mode: string;
    course: string;
    chapter: string;
    orgUnitId: string;
    courseId: string;
    assessmentId: string;
    enrollmentType: string;
    status: string;
    search: string;
    minViews: string;
    all: string;
    PUBLIC: string;
    ASSIGNED_ONLY: string;
    APPROVAL_REQUIRED: string;
    COMPLETED: string;
    IN_PROGRESS: string;
    NOT_STARTED: string;
    PASSED: string;
    FAILED: string;
    total: string;
    completed: string;
    averageProgress: string;
    totalAttempts: string;
    passed: string;
    averageScore: string;
    totalViews: string;
    averageRating: string;
    npsScore: string;
    totalResponses: string;
    username: string;
    email: string;
    courseTitle: string;
    chapterTitle: string;
    assessmentTitle: string;
    unitNameI18n: string;
    totalEnrollments: string;
    completedEnrollments: string;
    watchTime: string;
    viewCount: string;
    score: string;
    maxScore: string;
    submittedAt: string;
    csvExportLimit: string;
    emailTitle: string;
    emailHint: string;
    startDate: string;
    endDate: string;
    kind: string;
    recipient: string;
    subject: string;
    deliveryStatus: string;
    smtpResponse: string;
    attempts: string;
    createdAt: string;
    sent: string;
    failed: string;
    delivered: string;
    bounced: string;
    complained: string;
    pending: string;
    sending: string;
    cancelled: string;
    disabled: string;
    retry: string;
    retryConflict: string;
    retrySuccess: string;
    uncertainDelivery: string;
    uncertainRetryTitle: string;
    uncertainRetryDescription: string;
    uncertainRetryConfirm: string;
    refresh: string;
    exportCsv: string;
    apply: string;
    clear: string;
    noData: string;
    noSurvey: string;
    satisfactionSuppressedBanner: (minCohort: number) => string;
    suppressedValue: string;
    timestampHidden: string;
    minutes: string;
    unknown: string;
    COURSE_WIZARD: string;
    QUESTION_GEN: string;
    VECTORIZE: string;
    STUDY_COACH: string;
    days: (count: number) => string;
    headline: (users: number, units: number, roles: number) => string;
  };
  siteSettings: SiteSettingsMessages;
  offlineCourseAdmin: OfflineCourseAdminMessages;
  attendance: AttendanceMessages;
  teamCenter: TeamCenterMessages;
  learnerSupport: {
    guide: string;
    community: string;
    discuss: string;
    articles: string[][];
    cta: string;
    intro: string;
    help: string;
    ways: string;
    contact: string;
    support: string;
    faq: string;
    topics: string;
    search: string;
    results: string;
    empty: string;
    retry: string;
    clear: string;
    ask: string;
    compose: string;
    departmentsTitle: string;
    department: string;
    optional: string;
    none: string;
    subject: string;
    message: string;
    required: string;
    send: string;
    unavailable: string;
    missing: string;
    draft: string;
    draftHint: string;
    invalidName: string;
    missingEmail: string;
    invalidEmail: string;
    invalidSubject: string;
    invalidMessage: string;
    subjectHint: string;
    messageHint: string;
    faqs: { question: string; answer: string }[];
    departments: { name: string; description: string }[];
    topicsList: { title: string; description: string }[];
  };
  homeLanding: {
    hero: {
      title: string;
      description: string;
      signIn: string;
      goToDashboard: string;
      browse: string;
      createAccount: string;
      pillars: {
        deadlinesTitle: string;
        deadlinesDesc: string;
        assessmentsTitle: string;
        assessmentsDesc: string;
        attendanceTitle: string;
        attendanceDesc: string;
      };
      workspaces: {
        title: string;
        badge: string;
        items: {
          dashboardTitle: string;
          dashboardDesc: string;
          catalogTitle: string;
          catalogDesc: string;
          teamTitle: string;
          teamDesc: string;
          attendanceTitle: string;
          attendanceDesc: string;
        };
      };
    };
    featured: {
      title: string;
      description: string;
      browse: string;
      errorTitle: string;
      emptyTitle: string;
      emptyDescription: string;
    };
    workflow: {
      title: string;
      description: string;
      openDashboard: string;
      browseCatalog: string;
      steps: {
        assignTitle: string;
        assignDesc: string;
        learnTitle: string;
        learnDesc: string;
        assessTitle: string;
        assessDesc: string;
        certifyTitle: string;
        certifyDesc: string;
      };
    };
    portalCta: {
      title: string;
      description: string;
      signIn: string;
      createAccount: string;
      contact: string;
    };
  };
  signUpForm: {
    eyebrow: string;
    title: string;
    description: string;
    haveAccount: string;
    firstName: string;
    lastName: string;
    email: string;
    emailPlaceholder: string;
    passwordHint: string;
    confirmPassword: string;
    emailInvalid: string;
    passwordMismatch: string;
    creating: string;
    success: string;
    errorTitle: string;
    error: string;
    registrationDisabledTitle: string;
    registrationDisabledDescription: string;
    hrProvisionedHint: string;
  };
  learningUi: LearningUiMessages;
  learningCenter: LearningCenterMessages;
  notificationSettings: NotificationSettingsMessages;
  certificatesAdmin: CertificatesAdminMessages;
  certificateStudio: CertificateStudioMessages;
  announcementsAdmin: AnnouncementsAdminMessages;
  assessments: AssessmentsMessages;
  aiWizard: AiWizardMessages;
  enrollmentRequests: EnrollmentRequestsMessages;
  courseAssignments: CourseAssignmentsMessages;
  programs: ProgramsMessages;
  courseBuilder: CourseBuilderMessages;
  courseDetail: CourseDetailMessages;
  courseHomework: CourseHomeworkMessages;
  courseReview: CourseReviewMessages;
  courseSurvey: CourseSurveyMessages;
  tags: TagsMessages;
  media: MediaMessages;
  orgUnits: OrgUnitsMessages;
  users: UsersMessages;
  roles: RolesMessages;
  legacyLessons: {
    add: string;
    addHint: string;
    edit: string;
    editHint: string;
    title: string;
    description: string;
    course: string;
    selectCourse: string;
    createCourseFirst: string;
    optionalVideo: string;
    createFailed: string;
    saveFailed: string;
  };
  personality: {
    excel: string;
    excelTemplate: string;
    excelInstructions: string;
    excelInvalid: string;
    excelDuplicate: string;
    excelRow: string;
    title: string;
    intro: string;
    purpose: string;
    privacy: string;
    start: string;
    later: string;
    decline: string;
    resume: string;
    retake: string;
    history: string;
    legacy: string;
    share: string;
    erase: string;
    eraseConfirm: string;
    loading: string;
    error: string;
    retry: string;
    empty: string;
    unavailable: string;
    previous: string;
    next: string;
    submit: string;
    saving: string;
    saved: string;
    saveFailed: string;
    missing: string;
    answered: string;
    axisNote: string;
    uncertain: string;
    unknown: string;
    questions: string;
    assessments: string;
    reports: string;
    settings: string;
    company: string;
    hidden: string;
    month: string;
    create: string;
    edit: string;
    duplicate: string;
    archive: string;
    publish: string;
    preview: string;
    save: string;
    search: string;
    all: string;
    code: string;
    prompt: string;
    dimension: string;
    trait: string;
    status: string;
    updated: string;
    active: string;
    archived: string;
    draft: string;
    published: string;
    name: string;
    description: string;
    durationFrom: string;
    durationTo: string;
    enabled: string;
    invite: string;
    target: string;
    defaultVersion: string;
    allowRetake: string;
    retakeDays: string;
    remindDays: string;
    retentionDays: string;
    total: string;
    completed: string;
    inProgress: string;
    declined: string;
    notStarted: string;
    attempts: string;
    completionRate: string;
    validation: string;
    likert: string[];
    typeDetails: Record<string, [string, string]>;
    traitDetails: Record<string, string>;
    growth: string;
    questionBank: {
      adminEyebrow: string;
      adminDescription: string;
      subtitle: string;
      goToAssessments: string;
      axisTargetHint: (count: number) => string;
      dimensionNames: {
        EI: string;
        SN: string;
        TF: string;
        JP: string;
      };
      traitLabels: {
        E: string;
        I: string;
        S: string;
        N: string;
        T: string;
        F: string;
        J: string;
        P: string;
      };
      searchPlaceholder: string;
      clearFilters: string;
      allTraits: string;
      allStatuses: string;
      translationsLabel: string;
      codeHint: string;
      codePlaceholder: string;
      dimensionLabel: string;
      traitLabel: string;
      statusLabel: string;
      activeHint: string;
      createTitle: string;
      createDescription: string;
      editTitle: string;
      editDescription: string;
      duplicateTitle: string;
      duplicateDescription: string;
      duplicateSource: string;
      duplicateCodeHint: string;
      previewDescription: string;
      previewLocaleLabel: string;
      restore: string;
      restoring: string;
      archiveConfirmTitle: string;
      archiveConfirmDescription: string;
      archiveConfirmAction: string;
      archiving: string;
      createdToast: string;
      updatedToast: string;
      duplicatedToast: string;
      archivedToast: string;
      restoredToast: string;
      duplicateCodeError: string;
      emptyTitle: string;
      emptyDescription: string;
      noMatchTitle: string;
      noMatchDescription: string;
      moreActions: string;
      cancel: string;
      close: string;
    };
    adminUi: {
      assessments: {
        subtitle: string;
        goToSettings: string;
        minutesRange: (min: number, max: number) => string;
        publishedOn: string;
        questionCount: (count: number) => string;
        createTitle: string;
        createDescription: string;
        editTitle: string;
        editDescription: string;
        previewDescription: string;
        publishConfirmTitle: string;
        publishConfirmDescription: string;
        publishConfirmAction: string;
        publishing: string;
        archiveConfirmTitle: string;
        archiveConfirmDescription: string;
        archiveConfirmAction: string;
        archiving: string;
        createdToast: string;
        updatedToast: string;
        duplicatedToast: string;
        publishedToast: string;
        archivedToast: string;
        emptyTitle: string;
        emptyDescription: string;
        noMatchTitle: string;
        noMatchDescription: string;
        searchQuestions: string;
        selectedQuestions: string;
        clearSelection: string;
        pageIndicator: (page: number, totalPages: number) => string;
      };
      reports: {
        subtitle: string;
        refresh: string;
        periodLabel: string;
        participationTitle: string;
        personalityTitle: string;
        groupsTitle: string;
        distributionTitle: string;
        suppressedTitle: string;
        emptyTitle: string;
        emptyDescription: string;
        previousMonth: string;
        nextMonth: string;
        previousYear: string;
        nextYear: string;
        currentMonth: string;
      };
      settings: {
        subtitle: string;
        moduleSectionTitle: string;
        moduleSectionDescription: string;
        enabledHint: string;
        inviteHint: string;
        allowRetakeHint: string;
        rolloutSectionTitle: string;
        rolloutSectionDescription: string;
        noDefaultVersionOption: string;
        defaultVersionPlaceholder: string;
        noPublishedVersionsHint: string;
        targetUnitsHint: string;
        searchUnits: string;
        allUnitsSelected: string;
        unitsSelected: (count: number) => string;
        clearUnits: string;
        memberCount: (count: number) => string;
        noMembers: string;
        moreMembers: (count: number) => string;
        collapseMembers: string;
        scheduleSectionTitle: string;
        scheduleSectionDescription: string;
        retakeDaysHint: string;
        remindDaysHint: string;
        retentionDaysHint: string;
        daysPlaceholder: string;
        resetChanges: string;
        unsavedChanges: string;
        savedToast: string;
      };
    };
    learnerUi: {
      pageOf: (current: number, total: number) => string;
      questionsBadge: string;
      durationBadge: string;
      privateBadge: string;
      axisSectionTitle: string;
      axisNoteTitle: string;
      growthTitle: string;
      partialTypeNote: string;
      viewResult: string;
      resultUnavailable: string;
      backToProfile: string;
      consentSavedToast: string;
      erasedToast: string;
      erasing: string;
    };
  };
  profilePage: {
    editProfile: string;
    preferences: string;
    learning: string;
    backToAccount: string;
    subtitle: string;
    personalDetails: string;
    contactHint: string;
    username: string;
    phone: string;
    orgUnit: string;
    saving: string;
    security: string;
    passwordHint: string;
    changePassword: string;
    passwordRules: string;
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
    passwordMismatch: string;
    incorrectPassword: string;
    passwordUnchanged: string;
    passwordChanged: string;
    passwordFailed: string;
    courses: string;
    overview: string;
    settings: string;
    loading: string;
    loadingCourses: string;
    loadingStats: string;
    emptyCourses: string;
    emptyCoursesHint: string;
    browseCourses: string;
    enrolled: string;
    completed: string;
    recent: string;
    done: string;
    inProgress: string;
    progress: string;
    review: string;
    continue: string;
    memberSince: string;
    admin: string;
    student: string;
    instructor: string;
    dimensions: readonly (readonly [string, string])[];
  };
  profileSettings: {
    title: string;
    account: string;
    edit: string;
    name: string;
    firstName: string;
    lastName: string;
    email: string;
    role: string;
    save: string;
    saved: string;
    loadFailed: string;
    saveFailed: string;
    coursesLoadFailed: string;
    completedLessons: string;
    totalLessons: (total: number) => string;
  };
  common: {
    footerCopyright: string;
    home: string;
    errorReference: (reference: string) => string;
    admin: AdminCommonMessages;
    loading: {
      default: string;
      page: string;
      section: string;
      refreshing: string;
      saving: string;
      submitting: string;
      processing: string;
      confirming: string;
      deleting: string;
      uploading: string;
      downloading: string;
      exporting: string;
      importing: string;
      signingOut: string;
      starting: string;
      doNotClose: string;
      timeoutError: string;
      networkError: string;
      rateLimited: string;
      ambiguousOutcome: string;
      errorTitle: string;
      errorFallback: string;
      retry: string;
      progressPercent: (percent: number) => string;
      progressCount: (done: number, total: number) => string;
    };
    loadingAdmin: string;
    workspacesLabel: string;
    perPageOption: (count: number) => string;
    multiLang: {
      vi: string;
      "zh-TW": string;
      en: string;
      otherLanguages: string;
      filledCount: (filled: number, total: number) => string;
      defaultHint: string;
    };
  };
  shell: {
    brandName: string;
    workspaces: {
      learning: string;
      group: string;
      console: string;
    };
    nav: Record<AdminModuleKey, string>;
    header: {
      openMenu: string;
      closeMenu: string;
      language: string;
      notifications: string;
      roleAdmin: string;
      headquarters: string;
      profile: string;
      signOut: string;
      scrollLeft: string;
      scrollRight: string;
    };
    roadmap: {
      badge: (phase: number) => string;
      description: string;
      backToDashboard: string;
      goToCourses: string;
    };
  };
  auditLogs: {
    title: string;
    description: string;
    refresh: string;
    exportCsv: string;
    exportLimitExceeded: string;
    filters: {
      startDate: string;
      endDate: string;
      invalidDateRange: string;
      action: string;
      actionAll: string;
      status: string;
      statusAll: string;
      statusSuccess: string;
      statusFailed: string;
      actorEmail: string;
      actorEmailPlaceholder: string;
      source: string;
      sourceAll: string;
      resourceType: string;
      resourceTypePlaceholder: string;
      resourceName: string;
      resourceNamePlaceholder: string;
      search: string;
      searchPlaceholder: string;
      searchHint: string;
      clear: string;
      apply: string;
    };
    table: {
      time: string;
      actor: string;
      action: string;
      resource: string;
      source: string;
      ip: string;
      status: string;
      empty: string;
      loading: string;
      errorTitle: string;
      loadFailed: string;
      rowsPerPage: string;
      summary: (from: number, to: number, total: number) => string;
      previous: string;
      next: string;
    };
  };
  courses: AdminCoursesMessages;
}

export interface CourseDetailMessages {
  enrolledBadge: string;
  enrolledTitle: string;
  enrolledSubtitle: string;
  joinTitle: string;
  joinSubtitle: string;
  byInstructor: string;
  learnersCount: (count: number) => string;
  estimatedMinutes: (minutes: number) => string;
  lessonsCount: (count: number) => string;
  tabOverview: string;
  tabCurriculum: string;
  aboutTitle: string;
  noDescription: string;
  whatYouLearnTitle: string;
  whatYouLearnItems: [string, string, string, string];
  courseContentTitle: string;
  courseContentSummary: (lessons: number, minutes: number) => string;
  videoLabel: string;
  minutesShort: (minutes: number) => string;
  lockedSrOnly: string;
  chapterLockedBadge: string;
  chapterLockedNotice: string;
  noLessonsTitle: string;
  noLessonsDescription: string;
  lessonsSoonHint: string;
  benefitCertificate: string;
  benefitLifetime: string;
  benefitDevices: string;
  continueLearning: string;
  enrollNow: string;
  enrollSuccess: string;
  alreadyEnrolled: string;
  enrollError: string;
  rejectedTitle: string;
  summaryCardTitle: string;
}

export interface CourseHomeworkMessages {
  title: string;
  description: string;
  disabled: string;
  noAssignments: string;
  loading: string;
  loadError: string;
  retry: string;
  lesson: (title: string) => string;
  courseScope: string;
  dueAt: (date: string) => string;
  noDueDate: string;
  required: string;
  optional: string;
  notSubmitted: string;
  scheduled: string;
  overdue: string;
  summaryTotal: (count: number) => string;
  summaryDone: (count: number) => string;
  summaryPending: (count: number) => string;
  attachments: string;
  download: string;
  chooseFile: string;
  dropzoneTitle: string;
  dropzoneHint: string;
  removeFile: string;
  expandSubmit: string;
  collapseSubmit: string;
  previewPdf: string;
  hidePreview: string;
  notePlaceholder: string;
  submit: string;
  submitting: string;
  submitted: string;
  resubmit: string;
  status: Record<
    "SUBMITTED" | "RETURNED" | "APPROVED" | "FAILED" | "SUPERSEDED",
    string
  >;
  attempt: (number: number) => string;
  reviewNote: string;
  resubmitDue: (date: string) => string;
  fileRequired: string;
  submitSuccess: string;
  submitError: string;
}

export interface CourseBuilderMessages {
  newTitle: string;
  newHint: string;
  stepSettings: string;
  stepDetails: string;
  next: string;
  create: string;
  backToCourses: string;
  deliveryMode: string;
  onlineHint: string;
  offlineHint: string;
  immutableHint: string;
  language: string;
  enrollmentMode: string;
  creationMethod: string;
  tags: string;
  allTags: string;
  allLanguages: string;
  learnerOrder: string;
  orderHint: string;
  manual: string;
  aiWizard: string;
  aiRoadmap: string;
  basic: string;
  detailTitle: string;
  detailSubtitle: string;
  courseIdLabel: string;
  basicInfoTitle: string;
  publishStatus: string;
  catalogVisibility: string;
  visibilityInternalLabel: string;
  visibilityPublicLabel: string;
  visibilityHint: string;
  visibilityDraftHint: string;
  structureProtectedTitle: string;
  structureProtectedDescription: string;
  structureProtectedDuplicateAction: string;
  structureProtectedActionDisabled: string;
  structureProtectedError: string;
  publishNoChaptersError: string;
  publishEmptyChaptersError: (chapters: string[]) => string;
  publicRequiresPublishedError: string;
  enrollmentHint: string;
  certificateOn: string;
  certificateOff: string;
  orgDefaultTemplate: string;
  noSurveyTemplate: string;
  surveyEmptyHint: string;
  surveyHint: string;
  skillTags: string;
  selectExistingTag: string;
  newTagPlaceholder: string;
  saveChanges: string;
  chapters: string;
  sessions: string;
  assessments: string;
  homework: string;
  reviews: string;
  surveys: string;
  aiUsage: string;
  autoCertificate: string;
  certificateTemplate: string;
  surveyTemplate: string;
  publishedAt: string;
  chapterTitle: string;
  chapterDescription: string;
  content: string;
  addChapter: string;
  selectChapter: string;
  deleteChapter: string;
  deleteChapterHint: string;
  hours: string;
  minutes: string;
  readTime: string;
  videoPercent: string;
  glossary: string;
  term: string;
  definition: string;
  addTerm: string;
  removeTerm: string;
  primaryMedia: string;
  attachments: string;
  addAttachment: string;
  removeMedia: string;
  outlineTitle: string;
  outlineSubtitle: string;
  chaptersCreatedCount: (count: number) => string;
  batchAddChapters: string;
  batchAddTitle: string;
  batchAddHint: string;
  batchAddPlaceholder: string;
  batchAddSubmit: (count: number) => string;
  batchAddEmptyError: string;
  batchAddSuccess: (count: number) => string;
  emptyChaptersHint: string;
  dragReorderHint: string;
  dragHandleLabel: (title: string) => string;
  moveUpLabel: (title: string) => string;
  moveDownLabel: (title: string) => string;
  reorderedAnnouncement: (
    title: string,
    position: number,
    total: number,
  ) => string;
  insertReorderPartialWarning: string;
  importCommitUncertain: string;
  importRefreshCourse: string;
  wizardFinalizeUncertain: string;
  wizardCheckCourses: string;
  insertHere: string;
  insertingAt: (position: number) => string;
  cancelInsert: string;
  editChapterHeading: string;
  addChapterHeading: string;
  switchToAdd: string;
  chapterTitlePlaceholder: string;
  chapterDescPlaceholder: string;
  minReadTimeLabel: string;
  hourUnit: string;
  minuteUnit: string;
  minReadSummary: (hours: number, minutes: number) => string;
  videoThresholdLabel: string;
  videoThresholdHint: string;
  videoUrlLabel: string;
  videoUrlPlaceholder: string;
  videoUrlHint: string;
  videoDurationLabel: string;
  videoDurationPlaceholder: string;
  videoDurationHint: string;
  videoDurationAutoDetecting: string;
  videoDurationAutoDetected: string;
  videoDurationInvalidFormat: string;
  videoDurationOutOfRange: string;
  keyTerms: string;
  keyTermsEnterHint: string;
  termRequiredHint: string;
  courseMaterial: string;
  courseMaterialHint: string;
  pickMaterialFromLibrary: string;
  changeMaterial: string;
  courseAttachments: string;
  courseAttachmentsHint: string;
  pickAttachmentsFromLibrary: string;
  chapterContentLabel: string;
  chapterContentPlaceholder: string;
  chapterContentFallbackHint: string;
  clearForm: string;
  addAndContinue: string;
  chapterTypes: Record<"article" | "video" | "pdf" | "audio", string>;
  batchImport: {
    title: string;
    subtitle: string;
    step1: string;
    step2: string;
    step3: string;
    downloadTemplate: string;
    downloadingTemplate: string;
    uploadToLibrary: string;
    openingLibrary: string;
    libraryModalTitle: string;
    libraryModalHint: (path: string) => string;
    dropzoneTitle: string;
    dropzoneHint: string;
    analyzing: string;
    invalidFileType: string;
    fileTooLarge: string;
    chooseAnotherFile: string;
    recheckMatches: string;
    errorBanner: (count: number) => string;
    readyBanner: (count: number) => string;
    statTotal: (count: number) => string;
    statValid: (count: number) => string;
    statAutoMatched: (count: number) => string;
    statErrors: (count: number) => string;
    colRow: string;
    colTitle: string;
    colReadTime: string;
    colMaterial: string;
    colAttachments: string;
    colStatus: string;
    autoMatchedTag: string;
    matchedTag: string;
    noMaterialTag: string;
    validStatus: string;
    confirmCreate: (count: number) => string;
    creating: string;
    createdSuccess: (count: number) => string;
  };
  needsAnalysis: string;
  analyzed: string;
  analyze: string;
  analysisDone: string;
  assessmentHint: string;
  openAssessments: string;
  assessmentSettings: AssessmentSettingsMessages;
  homeworkEnabled: string;
  homeworkPrompt: string;
  dueAt: string;
  homeworkRequired: string;
  allowResubmit: string;
  homeworkStudio: {
    tabs: {
      settings: string;
      submissions: string;
    };
    settings: {
      step1Title: string;
      step2Title: string;
      subtitle: string;
      enabledLabel: string;
      disabledLabel: string;
      promptPlaceholder: string;
      dueAtLabel: string;
      dueAtHint: string;
      requiredOnHint: string;
      requiredOffHint: string;
      allowResubmitHint: string;
      daysUnit: string;
      resubmitDaysHint: (days: number) => string;
      saveButton: string;
    };
    graders: {
      addButton: string;
      searchPlaceholder: string;
      noOrgUnit: string;
      memberCount: (count: number) => string;
      empty: string;
      done: string;
      hint: string;
      remove: (name: string) => string;
    };
    summary: {
      title: string;
      status: string;
      completion: string;
      required: string;
      optional: string;
      dueAt: string;
      noDueDate: string;
      resubmitWindow: string;
      graders: string;
      noGraders: string;
    };
    statuses: Record<
      | "ALL"
      | "SUBMITTED"
      | "RETURNED"
      | "APPROVED"
      | "FAILED"
      | "NOT_SUBMITTED",
      string
    >;
    submissions: {
      title: string;
      subtitle: string;
      disabledBanner: string;
      quickReview: (count: number) => string;
      progressSummary: (
        approved: number,
        total: number,
        pending: number,
      ) => string;
      searchPlaceholder: string;
      orgUnitFilter: string;
      allOrgUnits: string;
      downloadBulk: string;
      exportCsv: string;
      empty: string;
      reviewButton: string;
      viewButton: string;
      columns: {
        learner: string;
        orgUnit: string;
        status: string;
        submittedAt: string;
        action: string;
      };
    };
    review: {
      previous: string;
      next: string;
      attemptMeta: (
        attempt: number,
        size: string,
        submittedAt: string,
      ) => string;
      downloadFile: string;
      learnerNoteLabel: string;
      noteLabel: string;
      notePlaceholder: string;
      quickNotes: string[];
      autoAdvance: string;
      approveButton: string;
      returnButton: string;
      failButton: string;
      savedToast: string;
      grantCount: string;
      grantReason: string;
      grantButton: string;
      conflict: string;
      grantSuccess: string;
      reopenTitle: string;
      reopenDueAt: string;
      reopenReason: string;
      reopenButton: string;
      reopenSuccess: string;
      extendTitle: string;
      extendDueAt: string;
      extendReason: string;
      extendButton: string;
      extendSuccess: string;
      futureDeadlineRequired: string;
      previousDecision: string;
    };
    multi: {
      addAssignment: string;
      defaultLabel: string;
      titleLabel: string;
      titlePlaceholder: string;
      scopeLabel: string;
      courseWide: string;
      chapterOption: (index: number, title: string) => string;
      contentLocked: string;
      attachmentsLabel: string;
      uploadAttachment: string;
      noAttachments: string;
      dueReasonPlaceholder: string;
      dueReasonRequired: string;
      maxAttemptsLabel: string;
      unlimitedPlaceholder: string;
      maxAttemptsHint: string;
      attemptsCount: (count: number) => string;
      createSubmit: string;
      archiveButton: string;
      assignmentFilter: string;
      allAssignments: string;
    };
    schedule: {
      listHeading: string;
      label: string;
      clear: string;
      presetTomorrow: string;
      presetNextMonday: string;
      homeworkHint: string;
      assessmentHint: string;
      badge: (dateText: string) => string;
      opensAt: (dateText: string) => string;
    };
  };
  resubmitDays: string;
  graders: string;
  totalTokens: string;
  totalPoints: string;
  pointsHint: string;
  feature: string;
  model: string;
  history: string;
  time: string;
  unsavedTitle: string;
  unsavedHint: string;
  discard: string;
  selectHint: string;
  delivery: Record<"ONLINE" | "OFFLINE", string>;
  enrollment: Record<"PUBLIC" | "ASSIGNED_ONLY" | "APPROVAL_REQUIRED", string>;
  creation: Record<"MANUAL" | "AI", string>;
  features: Record<
    "COURSE_WIZARD" | "QUESTION_GEN" | "VECTORIZE" | "STUDY_COACH",
    string
  >;
  listTabs: Record<
    | "courses"
    | "programs"
    | "course-assignments"
    | "program-assignments"
    | "enrollment-requests"
    | "enrollments",
    string
  >;
}

export interface AssessmentSettingsMessages {
  title: string;
  description: string;
  manageBank: string;
  summary: {
    preCourse: (count: number) => string;
    chapter: (count: number) => string;
    postCourse: (count: number) => string;
  };
  sections: {
    preCourse: {
      title: string;
      description: string;
      empty: string;
    };
    chapter: {
      title: string;
      description: string;
      empty: string;
      noChapters: string;
      chapterHeading: (index: number, title: string) => string;
      linkedCount: (count: number) => string;
    };
    postCourse: {
      title: string;
      description: string;
      empty: string;
    };
  };
  actions: {
    attach: string;
    createAndAttach: string;
    createNew: string;
    edit: string;
    unlink: string;
    moveUp: string;
    moveDown: string;
  };
  status: {
    scheduled: (date: string) => string;
    questionCount: (count: number) => string;
    score: (passScore: string, totalPoints: string) => string;
    ungraded: string;
    timeLimit: (minutes: number) => string;
    retake: string;
    warning: string;
    emptyQuestionsWarning: string;
    requiredToggle: string;
    requiredBadge: string;
    noRetakeRequiredWarning: string;
  };
  picker: {
    title: string;
    description: (position: string) => string;
    searchPlaceholder: string;
    allStatuses: string;
    selectedCount: (count: number) => string;
    confirmAttach: (count: number) => string;
    alreadyLinked: string;
    noMatches: string;
    createNew: string;
    questions: (count: number) => string;
    score: (passScore: string, totalPoints: string) => string;
    timeLimit: (minutes: number) => string;
  };
  dialog: {
    unlinkTitle: (title: string) => string;
    unlinkDescription: string;
    confirm: string;
    confirming: string;
  };
  toast: {
    linked: (count: number) => string;
    unlinked: string;
    reordered: string;
    linkFailed: string;
  };
  aria: {
    sectionActions: (title: string) => string;
    assessmentActions: (title: string) => string;
  };
}
export interface ProgramsMessages {
  add: string;
  createTitle: string;
  editTitle: string;
  title: string;
  titlePlaceholder: string;
  description: string;
  descriptionPlaceholder: string;
  descriptionHint: string;
  code: string;
  codePlaceholder: string;
  cover: string;
  coverHint: string;
  stagedHint: string;
  enrollmentModeHint: string;
  certificateEnabledHint: string;
  publishedOnlyHint: string;
  courses: string;
  requiredCourse: string;
  addCourse: string;
  availableCourses: string;
  selectedCourses: string;
  searchCourses: string;
  filterCourseStatus: string;
  filterCourseTag: string;
  allCourseStatuses: string;
  allCourseTags: string;
  availableCourseCount: (shown: number, total: number) => string;
  showMoreAvailableCourses: (count: number) => string;
  noAvailableCourses: string;
  removeCourse: (title: string) => string;
  publishRequirements: string;
  electiveCreditsRequired: string;
  certificateEnabled: string;
  selectCertificateTemplate: string;
  defaultTemplate: string;
  certificateTemplateRequired: string;
  inactiveCertificateTemplate: string;
  deleteTitle: string;
  deleteHint: string;
  search: string;
  count: string;
  searchHint: string;
  clearFilters: string;
  clearFiltersAria: string;
  learnerOrder: string;
  learnerOrderHint: string;
  courseSummary: (total: number, required: number, elective: number) => string;
  required: string;
  elective: string;
  staged: string;
  pinned: string;
  certificate: string;
  updatedAt: string;
  noCourses: string;
  showMoreCourses: (count: number) => string;
  showFewerCourses: string;
  expandCourses: (title: string) => string;
  collapseCourses: (title: string) => string;
  pinAction: (title: string) => string;
  unpinAction: (title: string) => string;
  duplicateAction: (title: string) => string;
  editAction: (title: string) => string;
  deleteAction: (title: string) => string;
  emptyTitle: string;
  emptyDescription: string;
  noResultsTitle: string;
  noResultsDescription: string;
  moveProgram: (title: string) => string;
  saveOrder: string;
}
export interface CourseAssignmentsMessages {
  add: string;
  createTitle: string;
  course: string;
  program: string;
  target: string;
  group: string;
  individual: string;
  orgUnits: string;
  roles: string;
  users: string;
  policy: string;
  note: string;
  matchedUsers: string;
  search: string;
  deleteTitle: string;
  deleteHint: string;
  targetRequired: string;
  unionHint: string;
  groupUnionHint: string;
  sync: string;
  syncNext: string;
  syncEmpty: string;
  syncIneligible: string;
  syncFailed: string;
  syncResult: (success: number, skipped: number, failed: number) => string;
  editAction: string;
  editTitle: string;
  editSubtitle: string;
  editReadOnlyHint: string;
  saveChanges: string;
  updated: string;
  deadlineLimit: string;
  conflictHint: string;
  reloadLatest: string;
  clearDueAt: string;
  preview: {
    previewChanges: string;
    deletePreviewTitle: string;
    deletePreviewSubtitle: string;
    editPreviewTitle: string;
    editPreviewSubtitle: string;
    validateSnapshot: string;
    refreshPreview: string;
    backToEdit: string;
    staleBanner: string;
    validatedSuccess: string;
    smartRevokeDisabledHint: string;
    policyPreviewOnlyHint: string;
    editExecutionHeading: string;
    editRetainLabel: string;
    editRetainHint: string;
    editRevokeLabel: string;
    editRevokeHint: string;
    confirmEditRetainButton: string;
    confirmEditRevokeButton: string;
    remainingImpactHeading: string;
    loadRemainingPreview: string;
    remainingCountLabel: (count: number) => string;
    renewedOfflineConsentLabel: (pairs: number) => string;
    retryWithConsentButton: string;
    deleteExecutionHeading: string;
    keepEnrollmentsLabel: string;
    keepEnrollmentsHint: string;
    revokeEligibleLabel: string;
    revokeEligibleHint: string;
    offlineSeatConsentLabel: (seats: number) => string;
    confirmDeleteKeepButton: string;
    confirmSmartRevokeButton: string;
    operationAcceptedPending: string;
    operationStatusLabel: string;
    operationStatuses: Record<
      | "PENDING"
      | "READY"
      | "PROCESSING"
      | "RETRY_PENDING"
      | "NEEDS_REVIEW"
      | "COMPLETED"
      | "FAILED"
      | "CANCELLED",
      string
    >;
    operationPartialNotice: string;
    operationEditCompletedBanner: string;
    operationProgressLabel: (resolved: number, total: number) => string;
    operationAppliedLabel: string;
    operationRetainedLabel: string;
    operationProtectedLabel: string;
    operationSkippedLabel: string;
    operationNeedsReviewBanner: string;
    operationCompletedBanner: string;
    operationCancelledBanner: string;
    retryOperation: string;
    cancelOperation: string;
    closeDialog: string;
    audienceHeading: string;
    currentAudience: string;
    proposedAudience: string;
    addedUsers: string;
    removedUsers: string;
    unchangedUsers: string;
    pairsHeading: string;
    pairsHelper: string;
    totalAffectedPairs: string;
    uniqueEmployees: string;
    existingActive: string;
    potentialNewGrants: string;
    potentiallyRevocable: string;
    effectiveDeadlineChanges: string;
    affectedPendingRequests: string;
    protectionHeading: string;
    protectionHelper: string;
    protectionRevokeScopeNote: string;
    protectionAllAffectedNote: string;
    noRevocableHint: string;
    protectedLearning: string;
    protectedOtherSource: string;
    protectedLegacyUnknown: string;
    excludedAdminManual: string;
    protectedOfflineSeat: string;
    protectedOfflineAttendance: string;
    showAllProtections: string;
    hideZeroProtections: string;
    offlineWarning: (seats: number, attended: number, sessions: number) => string;
    affectedItemsHeading: string;
    paginationSummary: (from: number, to: number, total: number) => string;
    searchItemsPlaceholder: string;
    allOutcomes: string;
    emptyItems: string;
    deadlineStatus: {
      extended: string;
      shortened: string;
      added: string;
      removed: string;
      previousPrefix: string;
      proposedPrefix: string;
    };
    columns: {
      employee: string;
      course: string;
      outcome: string;
      protection: string;
      deadline: string;
    };
    outcomes: Record<
      | "POTENTIAL_NEW_GRANT"
      | "REVOKE_CANDIDATE"
      | "PROTECTED_OTHER_SOURCE"
      | "PROTECTED_LEGACY_UNKNOWN"
      | "PROTECTED_LEARNING"
      | "EXCLUDED_ADMIN_MANUAL"
      | "DEADLINE_CHANGE"
      | "PENDING_REQUEST_AFFECTED"
      | "UNCHANGED"
      | "NO_ACCESS_CHANGE",
      string
    >;
    protections: Record<
      | "COMPLETED_OR_CERTIFIED"
      | "OFFLINE_ACTIVE_OR_ATTENDED"
      | "OFFLINE_REGISTERED_SEAT"
      | "ACTIVE_ASSESSMENT_TIMER"
      | "ASSESSMENT_ATTEMPT"
      | "HOMEWORK_SUBMISSION"
      | "IN_PROGRESS_LEARNING"
      | "OTHER_ACTIVE_SOURCE"
      | "LEGACY_UNKNOWN"
      | "ADMIN_MANUAL_EXCLUDED",
      string
    >;
  };
  policies: Record<"AUTO_ENROLL" | "SELF_ENROLL" | "APPROVAL_REQUIRED", string>;
  editFullHint: string;
  enrollments: {
    title: string;
    description: string;
    searchPlaceholder: string;
    allStatuses: string;
    activeStatus: string;
    cancelledStatus: string;
    allReasons: string;
    reasons: Record<
      "ADMIN_MANUAL" | "SMART_REVOKE" | "LEARNER_SELF" | "LEGACY_UNKNOWN",
      string
    >;
    sourceTypes: Record<
      | "COURSE_ASSIGNMENT"
      | "PROGRAM_ASSIGNMENT"
      | "SELF_ENROLLMENT"
      | "APPROVAL_REQUEST"
      | "ADMIN_MANUAL"
      | "MANUAL_RETENTION"
      | "LEGACY_UNKNOWN",
      string
    >;
    columns: {
      learner: string;
      course: string;
      status: string;
      sources: string;
      progress: string;
      actions: string;
    };
    protectedBadge: string;
    offlineSeatsBadge: (count: number) => string;
    cancelAction: string;
    reactivateAction: string;
    cancelTitle: string;
    cancelSubtitle: string;
    reactivateTitle: string;
    reactivateSubtitle: string;
    reasonLabel: string;
    reasonPlaceholder: string;
    offlineConsentLabel: (count: number) => string;
    confirmCancel: string;
    confirmReactivate: string;
    cancelledToast: string;
    reactivatedToast: string;
    empty: string;
  };
  studio: {
    tabs: {
      create: string;
      list: (count: number) => string;
    };
    content: {
      heading: string;
      courseHeading: string;
      programHeading: string;
      addCourse: string;
      addProgram: string;
      collapsePicker: string;
      clearAll: string;
      search: string;
      statusFilter: string;
      allStatuses: string;
      tagFilter: string;
      allTags: string;
      selectedCount: (count: number) => string;
      allItemsTab: (count: number) => string;
      selectedOnlyTab: (count: number) => string;
      selectFiltered: (count: number) => string;
      unselectFiltered: (count: number) => string;
      doneSelecting: (count: number) => string;
      lessonCount: (count: number) => string;
      courseCount: (count: number) => string;
      showMore: (count: number) => string;
      showFewer: string;
      noMatches: string;
      remove: (title: string) => string;
    };
    audience: {
      heading: string;
      methodHeading: string;
      groupModeSummary: string;
      individualModeSummary: string;
      groupDescription: string;
      programGroupDescription: string;
      individualDescription: string;
      programIndividualDescription: string;
      searchUnits: string;
      searchRoles: string;
      searchUsers: string;
      filterUnit: string;
      allUnits: string;
      showEmptyUnits: string;
      hiddenEmptyUnits: (count: number) => string;
      memberCount: (count: number) => string;
      subtreeMemberCount: (total: number, direct: number) => string;
      selectAllFiltered: (count: number) => string;
      clearSelectedUsers: string;
      selectedUsersCount: (count: number) => string;
      selectedOnlyUsers: (count: number) => string;
      loadMoreUsers: (count: number) => string;
      includedByParent: string;
      orDivider: string;
      bothGroupsTitle: string;
      bothGroupsSummary: (
        unitUsers: number,
        roleUsers: number,
        totalUsers: number,
      ) => string;
      selectedCount: (count: number) => string;
      expandAll: string;
      collapseAll: string;
      toggleUnit: (name: string) => string;
      showMoreUnits: (count: number) => string;
      showFewerUnits: string;
      noUnits: string;
      noRoles: string;
      noUsers: string;
      previousPage: string;
      nextPage: string;
      pageSummary: (from: number, to: number, total: number) => string;
      removeUnit: (name: string) => string;
      removeRole: (name: string) => string;
      removeUser: (name: string) => string;
    };
    settings: {
      heading: string;
      dueAtHint: string;
      clearDueAt: string;
      preset7d: string;
      preset14d: string;
      preset30d: string;
      presetEndOfMonth: string;
      notePlaceholder: string;
    };
    summary: {
      title: string;
      courseLabel: string;
      programLabel: string;
      methodLabel: string;
      policyLabel: string;
      audienceLabel: string;
      estimatedLabel: string;
      dueAtLabel: string;
      noDueAt: string;
      noCourseSelected: string;
      noProgramSelected: string;
      noGroupSelected: string;
      noUserSelected: string;
      groupTargetCount: (units: number, roles: number) => string;
      userTargetCount: (users: number) => string;
      moreItems: (count: number) => string;
      selectedContent: string;
      uniqueLearners: string;
      emptyContent: string;
      emptyAudience: string;
      missingFields: string;
    };
    actions: {
      submit: string;
      clear: string;
      viewList: string;
    };
    policyDescriptions: Record<
      "AUTO_ENROLL" | "SELF_ENROLL" | "APPROVAL_REQUIRED",
      string
    >;
    programPolicyDescriptions: Record<
      "AUTO_ENROLL" | "SELF_ENROLL" | "APPROVAL_REQUIRED",
      string
    >;
    resultSummary: (items: number, learners: number) => string;
  };
}
export interface EnrollmentRequestsMessages {
  search: string;
  learner: string;
  target: string;
  reason: string;
  reviewer: string;
  reviewedAt: string;
  reviewNote: string;
  approve: string;
  reject: string;
  approveTitle: string;
  rejectTitle: string;
  reviewHint: string;
  statuses: Record<"PENDING" | "APPROVED" | "REJECTED", string>;
}

export interface AiWizardMessages {
  page: {
    eyebrow: string;
    title: string;
    description: string;
  };
  steps: {
    ariaLabel: string;
    source: string;
    outline: string;
    content: string;
    quiz: string;
    finalize: string;
  };
  banners: {
    costNotice: string;
    unconfiguredTitle: string;
    unconfiguredDescription: string;
    statusError: string;
    modelBadge: (model: string) => string;
    usageSummary: (tokens: string, points: string) => string;
  };
  source: {
    heading: string;
    topicLabel: string;
    topicPlaceholder: string;
    sourceTextLabel: string;
    sourceTextPlaceholder: string;
    charCounter: (current: string, max: string) => string;
    referenceMediaLabel: string;
    referenceMediaHint: (count: number, max: number) => string;
    addMedia: string;
    mediaPickerTitle: string;
    removeMedia: (name: string) => string;
    mediaLimitReached: (max: number) => string;
    mediaDuplicate: string;
    difficultyLabel: string;
    difficulties: Record<
      import("@/types/admin-ai-wizard").AiWizardDifficulty,
      string
    >;
    primaryLanguageLabel: string;
    additionalLanguagesLabel: string;
    additionalLanguagesHint: (max: number) => string;
    chapterCountLabel: string;
    chapterCountHint: string;
    generateOutline: string;
    generatingOutline: string;
    continueManually: string;
  };
  outline: {
    heading: string;
    courseTitleLabel: string;
    courseTitlePlaceholder: string;
    courseDescriptionLabel: string;
    courseDescriptionPlaceholder: string;
    chaptersHeading: (count: number) => string;
    chapterIndex: (index: number) => string;
    chapterTitleLabel: string;
    chapterSummaryLabel: string;
    estimatedMinutesLabel: string;
    addChapter: string;
    removeChapter: string;
    emptyChapters: string;
    regenerateOutline: string;
    regeneratingOutline: string;
    next: string;
  };
  content: {
    heading: string;
    promptSectionTitle: string;
    stylePromptLabel: string;
    stylePromptPlaceholder: string;
    detailLevelLabel: string;
    detailLevels: Record<
      import("@/types/admin-ai-wizard").AiWizardDetailLevel,
      string
    >;
    generateContent: string;
    generatingContent: string;
    chaptersHeading: (count: number) => string;
    chapterDescriptionLabel: string;
    chapterContentLabel: string;
    chapterContentPlaceholder: string;
    minReadMinutesLabel: string;
    glossaryCount: (count: number) => string;
    contentLength: (chars: string) => string;
    missingContentBadge: string;
    readyBadge: string;
    next: string;
  };
  quiz: {
    heading: string;
    subtitle: string;
    questionCountLabel: string;
    questionCountHint: string;
    generateQuiz: string;
    generatingQuiz: string;
    addQuestion: string;
    removeQuestion: string;
    questionIndex: (index: number) => string;
    questionTextLabel: string;
    questionTextPlaceholder: string;
    optionsLabel: string;
    optionPlaceholder: (label: string) => string;
    correctAnswerAria: (label: string) => string;
    explanationLabel: string;
    explanationPlaceholder: string;
    emptyTitle: string;
    emptyDescription: string;
    skipOrNext: (count: number) => string;
  };
  finalize: {
    heading: string;
    summaryChapters: string;
    summaryQuestions: string;
    summaryUsage: string;
    usageDetail: (tokens: string, points: string) => string;
    noAiUsage: string;
    courseSummaryTitle: string;
    settingsHeading: string;
    statusLabel: string;
    createCourse: string;
    creatingCourse: string;
  };
  validation: {
    topicRequired: string;
    courseTitleRequired: string;
    courseDescriptionRequired: string;
    chapterRequired: string;
    chapterTitleRequired: string;
    chapterContentRequired: string;
    quizInvalid: string;
  };
  errors: {
    aiUnavailable: string;
    rateLimited: string;
    generationFailed: string;
  };
  toasts: {
    outlineGenerated: string;
    contentGenerated: string;
    quizGenerated: (count: number) => string;
    created: (title: string) => string;
  };
}

export interface AssessmentsMessages {
  page: {
    eyebrow: string;
    title: string;
    description: string;
  };
  tabs: Record<import("@/types/admin-assessments").AssessmentTabKey, string>;
  visibilities: Record<
    import("@/types/admin-assessments").AssessmentVisibility,
    string
  >;
  revealRules: Record<
    import("@/types/admin-assessments").AnswerRevealRule,
    { label: string; description: string }
  >;
  placements: Record<
    import("@/types/admin-assessments").AssessmentPlacement,
    string
  >;
  questionTypes: Record<
    import("@/types/admin-assessments").QuestionType,
    string
  >;
  list: {
    searchPlaceholder: string;
    allStatuses: string;
    allVisibilities: string;
    createButton: string;
    columns: {
      title: string;
      language: string;
      visibility: string;
      scoring: string;
      questions: string;
      passScore: string;
      courses: string;
      status: string;
      createdAt: string;
      updatedAt: string;
      actions: string;
    };
    linkedBadge: (count: number) => string;
    byCourseVisibility: string;
    expandLinks: string;
    collapseLinks: string;
    placementShort: Record<
      import("@/types/admin-assessments").AssessmentPlacement,
      string
    >;
    manageAssignments: string;
    scoringSummary: (
      questions: number,
      totalPoints: string,
      passScore: string,
      graded: boolean,
    ) => string;
    ungradedLabel: string;
    linkedCoursesCount: (count: number) => string;
    deleteTitle: (title: string) => string;
    deleteHint: string;
    hasAttemptsError: string;
  };
  drawer: {
    createTitle: string;
    createDescription: string;
    editTitle: string;
    editDescription: string;
    tabs: {
      basic: string;
      questions: string;
      links: string;
      assignments: string;
      attempts: string;
    };
    saveRequiredHint: string;
    backToBasicButton: string;
    basic: {
      titleLabel: string;
      titlePlaceholder: string;
      descriptionLabel: string;
      descriptionOptional: string;
      descriptionPlaceholder: string;
      languageLabel: string;
      timeLimitLabel: string;
      timeLimitHint: string;
      timeLimitMinutesLabel: string;
      gradedLabel: string;
      gradedHint: string;
      passScoreLabel: string;
      passScoreHelper: (totalPoints: string) => string;
      passScoreWarning: (totalPoints: string, passScore: string) => string;
      revealRuleLabel: string;
      allowRetakeLabel: string;
      allowRetakeHint: string;
      assignedOnlyLabel: string;
      assignedOnlyOffHint: string;
      assignedOnlyOnHint: string;
      courseLinkedVisibilityNotice: string;
      draftToggleLabel: string;
      visibilityLabel: string;
      statusLabel: string;
      publishBlockedHint: string;
      emptyPublishBlockedHint: string;
      publishedEditWarning: string;
      protectedEditNotice: string;
      saveBasic: string;
      createAndContinue: string;
    };
    questions: {
      summaryPill: (
        count: number,
        totalPoints: string,
        passScore: string,
      ) => string;
      addFromBank: string;
      pointsLabel: string;
      removeQuestion: string;
      emptyTitle: string;
      emptyDescription: string;
      saveQuestions: string;
      pickerTitle: string;
      pickerDescription: string;
      pickerSearch: string;
      pickerSelected: (count: number) => string;
      pickerAddSelected: (count: number) => string;
      alreadyAdded: string;
    };
    links: {
      intro: string;
      courseLabel: string;
      placementLabel: string;
      chapterLabel: string;
      noChapters: string;
      addLink: string;
      linkedHeading: (count: number) => string;
      removeLink: string;
      emptyHint: string;
      duplicateLink: string;
      chapterRequired: string;
    };
    assignments: {
      intro: string;
      publicWarning: string;
      heading: (count: number) => string;
      emptyHint: string;
      manageButton: string;
    };
    attempts: {
      intro: string;
      unlimitedNotice: string;
      searchPlaceholder: string;
      emptyTitle: string;
      emptyDescription: string;
      attemptsCount: (used: number, max: number | null) => string;
      extraGrantedBadge: (count: number) => string;
      exhaustedBadge: string;
      passedBadge: string;
      inProgressBadge: string;
      bestScoreLabel: (percent: number) => string;
      grantButton: string;
      grantTitle: (name: string) => string;
      grantDescription: string;
      grantAmountLabel: string;
      grantReasonLabel: string;
      grantReasonPlaceholder: string;
      grantReasonRequired: string;
      grantSubmit: string;
      grantCancel: string;
      grantSuccess: (name: string, count: number) => string;
      lastGrantNote: (reason: string) => string;
      historyToggle: (count: number) => string;
    };
  };
  bank: {
    searchPlaceholder: string;
    allTypes: string;
    importCsv: string;
    addQuestion: string;
    columns: {
      prompt: string;
      type: string;
      answers: string;
      language: string;
      tags: string;
      usage: string;
      actions: string;
    };
    answersSummary: (correct: string, total: number) => string;
    usageCount: (count: number) => string;
    deleteTitle: string;
    deleteHint: string;
    forceDeleteTitle: string;
    forceDeleteHint: string;
    forceDeleteConfirm: string;
    forceDeleteBlocked: string;
    selectedCount: (count: number) => string;
    selectAllPage: string;
    selectRow: (prompt: string) => string;
    clearSelection: string;
    bulkAdjustTags: string;
    bulkTagsTitle: (count: number) => string;
    bulkTagsHint: string;
    bulkTagsSuccess: (count: number) => string;
    bulkDelete: string;
    bulkDeleteTitle: (count: number) => string;
    bulkDeleteHint: string;
    bulkDeleteSuccess: (deleted: number, skipped: number) => string;
    modal: {
      createTitle: string;
      editTitle: string;
      description: string;
      typeLabel: string;
      promptLabel: string;
      promptPlaceholder: string;
      optionsLabel: string;
      singleHint: string;
      multipleHint: string;
      booleanHint: string;
      optionPlaceholder: (label: string) => string;
      markCorrectAria: (label: string) => string;
      removeOptionAria: (label: string) => string;
      addOption: string;
      explanationLabel: string;
      explanationPlaceholder: string;
      languageLabel: string;
      tagsLabel: string;
      defaultTrue: string;
      defaultFalse: string;
      validationPrompt: string;
      validationOptions: string;
      validationDistinct: string;
      validationCorrectSingle: string;
      validationCorrectMultiple: string;
      sharedQuestionWarning: (count: number) => string;
    };
  };
  aiGen: {
    heading: string;
    description: string;
    topicLabel: string;
    topicPlaceholder: string;
    countLabel: string;
    countHint: string;
    typeLabel: string;
    anyType: string;
    languageLabel: string;
    tagsLabel: string;
    generateButton: string;
    generating: string;
    resultHeading: (count: number) => string;
    savedNotice: string;
    usageNotice: (tokens: string, points: string) => string;
    topicRequired: string;
  };
  assignments: {
    selectAssessmentLabel: string;
    selectAssessmentHint: string;
    restrictedHeading: string;
    scopeRestricted: (count: number) => string;
    scopeAll: (count: number) => string;
    searchAssessments: string;
    noMatchingAssessments: string;
    ruleCount: (count: number) => string;
    assignHeading: (title: string) => string;
    submitWithCount: (count: number) => string;
    dueAtOptional: string;
    noteOptional: string;
    notePlaceholder: string;
    existingHeading: (count: number) => string;
    noAssessments: string;
    assignButton: string;
    createTitle: string;
    createDescription: string;
    columns: {
      target: string;
      matchedUsers: string;
      dueAt: string;
      note: string;
      actions: string;
    };
    groupHint: string;
    individualHint: string;
    deleteTitle: string;
    deleteHint: string;
    emptyHint: string;
  };
  importPage: {
    backToBank: string;
    eyebrow: string;
    title: string;
    description: string;
    warningTitle: string;
    warningDescription: string;
    downloadTemplate: string;
    downloadingTemplate: string;
    invalidFileType: string;
    rulesToggle: string;
    rulesColumns: {
      column: string;
      accepted: string;
      whenEmpty: string;
    };
    rulesRows: {
      column: string;
      accepted: string[];
      whenEmpty: string;
    }[];
    uploadHeading: string;
    dropzoneTitle: string;
    dropzoneHint: string;
    chooseFile: string;
    selectedFile: (name: string) => string;
    clearFile: string;
    pasteLabel: string;
    pastePlaceholder: string;
    skipDuplicatesLabel: string;
    previewButton: string;
    previewing: string;
    fileTooLarge: string;
    csvRequired: string;
    summary: {
      total: string;
      valid: string;
      duplicates: string;
      errors: string;
    };
    table: {
      row: string;
      status: string;
      type: string;
      prompt: string;
      answers: string;
      issues: string;
      valid: string;
      duplicate: string;
      invalid: string;
    };
    confirmImport: (count: number) => string;
    importing: string;
    resultTitle: string;
    resultSummary: (
      imported: number,
      skipped: number,
      failed: number,
    ) => string;
    returnToBank: string;
    uncertainOutcomeTitle: string;
    uncertainOutcomeHint: string;
  };
}

export interface AssessmentsMessages {
  page: {
    eyebrow: string;
    title: string;
    description: string;
  };
  tabs: Record<import("@/types/admin-assessments").AssessmentTabKey, string>;
  visibilities: Record<
    import("@/types/admin-assessments").AssessmentVisibility,
    string
  >;
  revealRules: Record<
    import("@/types/admin-assessments").AnswerRevealRule,
    { label: string; description: string }
  >;
  placements: Record<
    import("@/types/admin-assessments").AssessmentPlacement,
    string
  >;
  questionTypes: Record<
    import("@/types/admin-assessments").QuestionType,
    string
  >;
  list: {
    searchPlaceholder: string;
    allStatuses: string;
    allVisibilities: string;
    createButton: string;
    columns: {
      title: string;
      language: string;
      visibility: string;
      scoring: string;
      questions: string;
      passScore: string;
      courses: string;
      status: string;
      createdAt: string;
      updatedAt: string;
      actions: string;
    };
    linkedBadge: (count: number) => string;
    byCourseVisibility: string;
    expandLinks: string;
    collapseLinks: string;
    placementShort: Record<
      import("@/types/admin-assessments").AssessmentPlacement,
      string
    >;
    manageAssignments: string;
    scoringSummary: (
      questions: number,
      totalPoints: string,
      passScore: string,
      graded: boolean,
    ) => string;
    ungradedLabel: string;
    linkedCoursesCount: (count: number) => string;
    deleteTitle: (title: string) => string;
    deleteHint: string;
    hasAttemptsError: string;
  };
  drawer: {
    createTitle: string;
    createDescription: string;
    editTitle: string;
    editDescription: string;
    tabs: {
      basic: string;
      questions: string;
      links: string;
      assignments: string;
      attempts: string;
    };
    saveRequiredHint: string;
    backToBasicButton: string;
    basic: {
      titleLabel: string;
      titlePlaceholder: string;
      descriptionLabel: string;
      descriptionOptional: string;
      descriptionPlaceholder: string;
      languageLabel: string;
      timeLimitLabel: string;
      timeLimitHint: string;
      timeLimitMinutesLabel: string;
      gradedLabel: string;
      gradedHint: string;
      passScoreLabel: string;
      passScoreHelper: (totalPoints: string) => string;
      passScoreWarning: (totalPoints: string, passScore: string) => string;
      revealRuleLabel: string;
      allowRetakeLabel: string;
      allowRetakeHint: string;
      assignedOnlyLabel: string;
      assignedOnlyOffHint: string;
      assignedOnlyOnHint: string;
      courseLinkedVisibilityNotice: string;
      draftToggleLabel: string;
      visibilityLabel: string;
      statusLabel: string;
      publishBlockedHint: string;
      emptyPublishBlockedHint: string;
      publishedEditWarning: string;
      protectedEditNotice: string;
      saveBasic: string;
      createAndContinue: string;
    };
    questions: {
      summaryPill: (
        count: number,
        totalPoints: string,
        passScore: string,
      ) => string;
      addFromBank: string;
      pointsLabel: string;
      removeQuestion: string;
      emptyTitle: string;
      emptyDescription: string;
      saveQuestions: string;
      pickerTitle: string;
      pickerDescription: string;
      pickerSearch: string;
      pickerSelected: (count: number) => string;
      pickerAddSelected: (count: number) => string;
      alreadyAdded: string;
    };
    links: {
      intro: string;
      courseLabel: string;
      placementLabel: string;
      chapterLabel: string;
      noChapters: string;
      addLink: string;
      linkedHeading: (count: number) => string;
      removeLink: string;
      emptyHint: string;
      duplicateLink: string;
      chapterRequired: string;
    };
    assignments: {
      intro: string;
      publicWarning: string;
      heading: (count: number) => string;
      emptyHint: string;
      manageButton: string;
    };
    attempts: {
      intro: string;
      unlimitedNotice: string;
      searchPlaceholder: string;
      emptyTitle: string;
      emptyDescription: string;
      attemptsCount: (used: number, max: number | null) => string;
      extraGrantedBadge: (count: number) => string;
      exhaustedBadge: string;
      passedBadge: string;
      inProgressBadge: string;
      bestScoreLabel: (percent: number) => string;
      grantButton: string;
      grantTitle: (name: string) => string;
      grantDescription: string;
      grantAmountLabel: string;
      grantReasonLabel: string;
      grantReasonPlaceholder: string;
      grantReasonRequired: string;
      grantSubmit: string;
      grantCancel: string;
      grantSuccess: (name: string, count: number) => string;
      lastGrantNote: (reason: string) => string;
      historyToggle: (count: number) => string;
    };
  };
  bank: {
    searchPlaceholder: string;
    allTypes: string;
    importCsv: string;
    addQuestion: string;
    columns: {
      prompt: string;
      type: string;
      answers: string;
      language: string;
      tags: string;
      usage: string;
      actions: string;
    };
    answersSummary: (correct: string, total: number) => string;
    usageCount: (count: number) => string;
    deleteTitle: string;
    deleteHint: string;
    forceDeleteTitle: string;
    forceDeleteHint: string;
    forceDeleteConfirm: string;
    forceDeleteBlocked: string;
    selectedCount: (count: number) => string;
    selectAllPage: string;
    selectRow: (prompt: string) => string;
    clearSelection: string;
    bulkAdjustTags: string;
    bulkTagsTitle: (count: number) => string;
    bulkTagsHint: string;
    bulkTagsSuccess: (count: number) => string;
    bulkDelete: string;
    bulkDeleteTitle: (count: number) => string;
    bulkDeleteHint: string;
    bulkDeleteSuccess: (deleted: number, skipped: number) => string;
    modal: {
      createTitle: string;
      editTitle: string;
      description: string;
      typeLabel: string;
      promptLabel: string;
      promptPlaceholder: string;
      optionsLabel: string;
      singleHint: string;
      multipleHint: string;
      booleanHint: string;
      optionPlaceholder: (label: string) => string;
      markCorrectAria: (label: string) => string;
      removeOptionAria: (label: string) => string;
      addOption: string;
      explanationLabel: string;
      explanationPlaceholder: string;
      languageLabel: string;
      tagsLabel: string;
      defaultTrue: string;
      defaultFalse: string;
      validationPrompt: string;
      validationOptions: string;
      validationDistinct: string;
      validationCorrectSingle: string;
      validationCorrectMultiple: string;
      sharedQuestionWarning: (count: number) => string;
    };
  };
  aiGen: {
    heading: string;
    description: string;
    topicLabel: string;
    topicPlaceholder: string;
    countLabel: string;
    countHint: string;
    typeLabel: string;
    anyType: string;
    languageLabel: string;
    tagsLabel: string;
    generateButton: string;
    generating: string;
    resultHeading: (count: number) => string;
    savedNotice: string;
    usageNotice: (tokens: string, points: string) => string;
    topicRequired: string;
  };
  assignments: {
    selectAssessmentLabel: string;
    selectAssessmentHint: string;
    restrictedHeading: string;
    scopeRestricted: (count: number) => string;
    scopeAll: (count: number) => string;
    searchAssessments: string;
    noMatchingAssessments: string;
    ruleCount: (count: number) => string;
    assignHeading: (title: string) => string;
    submitWithCount: (count: number) => string;
    dueAtOptional: string;
    noteOptional: string;
    notePlaceholder: string;
    existingHeading: (count: number) => string;
    noAssessments: string;
    assignButton: string;
    createTitle: string;
    createDescription: string;
    columns: {
      target: string;
      matchedUsers: string;
      dueAt: string;
      note: string;
      actions: string;
    };
    groupHint: string;
    individualHint: string;
    deleteTitle: string;
    deleteHint: string;
    emptyHint: string;
  };
  importPage: {
    backToBank: string;
    eyebrow: string;
    title: string;
    description: string;
    warningTitle: string;
    warningDescription: string;
    downloadTemplate: string;
    downloadingTemplate: string;
    invalidFileType: string;
    rulesToggle: string;
    rulesColumns: {
      column: string;
      accepted: string;
      whenEmpty: string;
    };
    rulesRows: {
      column: string;
      accepted: string[];
      whenEmpty: string;
    }[];
    uploadHeading: string;
    dropzoneTitle: string;
    dropzoneHint: string;
    chooseFile: string;
    selectedFile: (name: string) => string;
    clearFile: string;
    pasteLabel: string;
    pastePlaceholder: string;
    skipDuplicatesLabel: string;
    previewButton: string;
    previewing: string;
    fileTooLarge: string;
    csvRequired: string;
    summary: {
      total: string;
      valid: string;
      duplicates: string;
      errors: string;
    };
    table: {
      row: string;
      status: string;
      type: string;
      prompt: string;
      answers: string;
      issues: string;
      valid: string;
      duplicate: string;
      invalid: string;
    };
    confirmImport: (count: number) => string;
    importing: string;
    resultTitle: string;
    resultSummary: (
      imported: number,
      skipped: number,
      failed: number,
    ) => string;
    returnToBank: string;
    uncertainOutcomeTitle: string;
    uncertainOutcomeHint: string;
  };
}

export interface SiteSettingsMessages {
  appliesImmediately: string;
  unsaved: string;
  siteNameHint: string;
  subdomainHint: string;
  changeSubdomain: string;
  showLogoHint: string;
  logoHint: string;
  coverHint: string;
  watermarkImageHint: string;
  chooseImage: string;
  imageUrl: string;
  enabled: string;
  disabled: string;
  protecting: string;
  seconds: string;
  minutes: (value: number) => string;
  invalidIdle: string;
  defaultTabLabel: string;
  defaultTabHint: string;
  programs: string;
  courses: string;
  refreshFailed: string;
  previewStage: string;
  watermarkContentHint: string;
  imageEmpty: string;
  textCounter: (count: number, limit: number) => string;
  eyebrow: string;
  title: string;
  description: string;
  resetDefaults: string;
  resetConfirmTitle: string;
  resetConfirmDescription: string;
  resetSuccess: string;
  saveButton: string;
  brandingCard: string;
  siteNameLabel: string;
  siteNamePlaceholder: string;
  subdomainLabel: string;
  subdomainPlaceholder: string;
  showLogoLabel: string;
  logoUrlLabel: string;
  defaultCourseCoverLabel: string;
  defaultProgramCoverLabel: string;
  featuresCard: string;
  mbtiEnabledLabel: string;
  mbtiEnabledHint: string;
  videoCard: string;
  idleTimeoutLabel: string;
  idleTimeoutHint: string;
  watermarkCard: string;
  watermarkEnabledLabel: string;
  watermarkStyleLabel: string;
  watermarkStyles: Record<
    import("@/types/admin-settings").WatermarkStyle,
    string
  >;
  watermarkOpacityLabel: string;
  watermarkOpacities: Record<
    import("@/types/admin-settings").WatermarkOpacity,
    string
  >;
  watermarkFieldsLabel: string;
  watermarkFields: Record<
    import("@/types/admin-settings").WatermarkField,
    string
  >;
  watermarkCustomTextLabel: string;
  watermarkCustomTextPlaceholder: string;
  watermarkImageUrlLabel: string;
  previewLabel: string;
  previewDisabled: string;
  previewSampleCode: string;
  previewSampleName: string;
  previewSampleDate: string;
  previewSampleCustom: string;
  previewCanvasLabel: string;
  previewContentTitle: string;
  previewContentSubtitle: string;
  readOnlyNotice: string;
  conflictReload: string;
  reloadAction: string;
  watermarkImageRequired: string;
  watermarkContentRequired: string;
  showLegacyNavHint: string;
}

export interface LearningUiMessages {
  navMain: string;
  dashboard: string;
  teamCenter: string;
  organizations: string;
  browse: string;
  profile: string;
  roleAdmin: string;
  roleManager: string;
  roleLearner: string;
  signOut: string;
  signIn: string;
  getStarted: string;
  openMenu: string;
  closeMenu: string;
  menuDrawerTitle: string;
  themeLabel: string;
  themeSystem: string;
  themeLight: string;
  themeDark: string;
  more: string;
  welcome: string;
  signInDescription: string;
  noAccount: string;
  createAccount: string;
  signInFailed: string;
  username: string;
  password: string;
  usernamePlaceholder: string;
  usernameInvalid: string;
  passwordInvalid: string;
  credentialsInvalid: string;
  connectionFailed: string;
  rateLimited: string;
  serverError: string;
  timeoutError: string;
  usernameTooLong: string;
  passwordTooLong: string;
  emailTooLong: string;
  nameTooLong: string;
  sessionExpired: string;
  signedIn: string;
  signingIn: string;
  checkingSession: string;
  showPassword: string;
  hidePassword: string;
  optional: string;
  enrollmentRequired: string;
  lessonSaved: string;
  progressFailed: string;
  loadingLesson: string;
  lessonLoadFailed: string;
  lessonLoadHint: string;
  backToCourse: string;
  lessonNotFound: string;
  lessonNotFoundHint: string;
  completed: string;
  noVideo: string;
  noVideoHint: string;
  aboutLesson: string;
  markComplete: string;
  nextLesson: string;
  certificate: string;
  courseProgress: string;
  lessonPosition: (index: number, total: number) => string;
  progressLabel: (value: number) => string;
  lessonsCount: (done: number, total: number) => string;
  lessonNumber: (index: number) => string;
  watchedMinutes: (minutes: number) => string;
  videoTitle: (title: string) => string;
  idleTitle: string;
  idleDescription: string;
  resumeVideo: string;
  fullscreen: string;
  playerFailed: string;
  previousLesson: string;
  readMinutes: (minutes: number) => string;
  videoCompletionRule: (percent: number) => string;
  attachmentsTitle: string;
  downloadFile: string;
  openFile: string;
  glossaryTitle: string;
  chapterAssessmentsTitle: string;
  courseAssessmentsTitle: string;
  preCourseQuiz: string;
  postCourseQuiz: string;
  takeAssessment: string;
  chapterHomeworkTitle: string;
  emptyLessonHint: string;
  conditionsTitle: string;
  lessonConditionsTitle: string;
  courseConditionsTitle: string;
  condNone: string;
  condReadTime: (minutes: number) => string;
  condReadHint: string;
  condVideoWatch: (percent: number) => string;
  condVideoHint: string;
  condVideoPending: string;
  condLessonsDone: (done: number, total: number) => string;
  condRequiredHomework: (approved: number, total: number) => string;
  condChapterHomework: (approved: number, total: number) => string;
  condChapterAssessments: (passed: number, total: number) => string;
  condMet: string;
  condPending: string;
  condRequired: string;
  condRecommended: string;
  conditionsNote: string;
  completeBlocked: (remaining: string) => string;
  conditionsNotMetToast: string;
  certificateReady: string;
  certificateLocked: string;
  lessonDoneNote: string;
  tabContent: string;
  tabWork: string;
  focusMode: string;
  showOutline: string;
  condScrollEnd: string;
  condScrollHint: string;
  scrollRequiredHint: string;
  autoCompleteVideoHint: string;
  assessmentRequiredLocked: string;
  assessmentRequiredToast: string;
  homeworkRequiredLocked: string;
  homeworkRequiredToast: string;
  chapterLockedTitle: string;
  chapterLockedHint: (lessonTitle: string) => string;
  chapterLockedReturnedHomeworkHint: (
    lessonTitle: string,
    homeworkTitles: string,
  ) => string;
  chapterLockedMissingHomeworkHint: (
    lessonTitle: string,
    homeworkTitles: string,
  ) => string;
  returnedHomeworkRelockBannerTitle: string;
  returnedHomeworkRelockBannerHint: (homeworkTitles: string) => string;
  resubmitHomeworkAction: string;
  goToBlockingChapterHomework: string;
  reviewerFeedbackLabel: string;
  preCourseLockedTitle: string;
  preCourseLockedHint: string;
  condChapterRequiredAssessments: (passed: number, total: number) => string;
  condCourseRequiredAssessments: (passed: number, total: number) => string;
  assessmentPassedBadge: string;
  finishCourse: string;
  leaveIncompleteTitle: string;
  leaveIncompleteDescription: (reason: string) => string;
  stayAndFinish: string;
  continueWithoutComplete: string;
}

export interface LearningCenterMessages {
  nav: {
    dashboard: string;
    courses: string;
    assessments: string;
    certificates: string;
    registration: string;
    notifications: string;
    aria: string;
    shortDashboard: string;
    shortCourses: string;
    shortAssessments: string;
    shortRegistration: string;
    shortMore: string;
    mobileNavAria: string;
  };
  eyebrow: string;
  title: string;
  description: string;
  greeting: (name: string) => string;
  dateTime: (date: string, time: string) => string;
  focus: {
    label: string;
    overdue: string;
    dueSoon: string;
    returnedHomework: string;
    inProgress: string;
    allClear: string;
    open: string;
  };
  kpis: {
    studyHours: string;
    hoursUnit: string;
    mandatory: string;
    overdue: string;
    enrolled: string;
    completed: string;
    mandatoryHint: (completed: number, total: number) => string;
  };
  mandatory: {
    title: string;
    description: string;
    viewMode: string;
    byGroup: string;
    byDue: string;
    directGroup: string;
    roleGroup: (name: string) => string;
    orgUnitGroup: (name: string) => string;
    completedSummary: (completed: number, total: number) => string;
    due: string;
    noDueDate: string;
    overdue: string;
    dueSoon: string;
    nextLesson: string;
    openCourse: string;
    empty: string;
    pagination: string;
  };
  programs: {
    title: string;
    description: string;
    viewAll: string;
    empty: string;
    exploreCta: string;
    completedCourses: (completed: number, total: number) => string;
  };
  courseHistory: {
    mandatoryBadge: string;
    waitingAssignment: string;
    emptyCourses: string;
    emptyPrograms: string;
    noMatches: string;
    searchTasks: string;
    newEnrollments: string;
    shortSearch: string;
    title: string;
    description: string;
    goToPage: string;
    searchPlaceholder: string;
    viewGrid: string;
    viewList: string;
    filterByKind: string;
    filterByStatus: string;
    all: string;
    inProgress: string;
    completed: string;
    notStarted: string;
    lessons: (completed: number, total: number) => string;
    progress: string;
    start: string;
    continue: string;
    review: string;
    certificate: string;
    empty: string;
    pagination: string;
  };
  skills: {
    title: string;
    description: string;
    courseCount: (count: number) => string;
    completedCount: (count: number) => string;
    empty: string;
  };
  homework: {
    title: string;
    tabLabel: string;
    searchPlaceholder: string;
    all: string;
    returned: string;
    notStarted: string;
    submitted: string;
    approved: string;
    failed: string;
    scheduled: string;
    overdue: string;
    requiredBadge: string;
    courseScope: string;
    typeCourse: string;
    typeChapter: string;
    chapterLabel: (order: number | null, title: string) => string;
    attempts: (used: number, max: number | null) => string;
    due: string;
    resubmitDue: string;
    noDueDate: string;
    openCourse: string;
    submitNow: string;
    viewSubmission: string;
    empty: string;
  };
  assessments: {
    title: string;
    tabLabel: string;
    description: string;
    goToPage: string;
    searchPlaceholder: string;
    all: string;
    notStarted: string;
    inProgress: string;
    passed: string;
    failed: string;
    scheduled: string;
    overdue: string;
    placementPreCourse: string;
    placementChapter: string;
    placementPostCourse: string;
    placementStandalone: string;
    noDueDate: string;
    score: (score: number) => string;
    passScore: (score: number, totalPoints?: number) => string;
    questionsCount: (count: number) => string;
    timeLimit: (minutes: number) => string;
    attemptsCount: (count: number) => string;
    noRetake: string;
    remainingAttemptsBadge: (count: number) => string;
    available: string;
    due: string;
    openCourse: string;
    lockedPrerequisite: string;
    lockedScheduled: string;
    lockedOverdue: string;
    submitTest: string;
    submittingTest: string;
    retakeTest: string;
    answeredProgress: (answered: number, total: number) => string;
    timeRemaining: string;
    selectOne: string;
    selectMultiple: string;
    pointsLabel: (points: number) => string;
    correctAnswer: string;
    incorrectAnswer: string;
    explanationLabel: string;
    previousAttempts: string;
    noQuestions: string;
    empty: string;
    pagination: string;
    exam: {
      briefingTitle: string;
      rulesHeading: string;
      startExam: string;
      resumeExam: string;
      discardDraft: string;
      resumeBannerTitle: string;
      resumeBannerDesc: (answered: number, total: number) => string;
      resumeExpiredTitle: string;
      resumeExpiredDesc: string;
      totalPointsStat: (points: number) => string;
      unlimitedTime: string;
      ungradedBadge: string;
      ungradedDesc: string;
      unlimitedRetakes: string;
      attemptsLeft: (remaining: number, max: number) => string;
      singleAttemptOnly: string;
      requiredForCourse: string;
      backToCourse: string;
      backToList: string;
      attemptNumber: (n: number) => string;
      ruleTimeLimit: (minutes: number) => string;
      ruleNoTimeLimit: string;
      ruleGraded: (
        passScore: number,
        totalPoints: number,
        pct: number,
      ) => string;
      ruleUngraded: string;
      ruleRevealAlways: string;
      ruleRevealAfterPass: string;
      ruleRevealAfterPerfect: string;
      ruleRevealNever: string;
      ruleRetakeUnlimited: string;
      ruleRetakeLimited: (remaining: number, max: number) => string;
      ruleRetakeNone: string;
      ruleDueAt: (formatted: string) => string;
      exitExam: string;
      exitConfirmTitle: string;
      exitConfirmDesc: string;
      stayInExam: string;
      leaveExam: string;
      draftSaved: string;
      elapsedTime: string;
      timeWarning5m: string;
      timeWarning1m: string;
      timedSessionExpired: string;
      deadlineCappedNotice: string;
      questionOf: (index: number, total: number) => string;
      typeSingle: string;
      typeMultiple: string;
      typeBoolean: string;
      flagQuestion: string;
      flaggedQuestion: string;
      clearSelection: string;
      unansweredTag: string;
      answeredTag: string;
      paletteTitle: string;
      perPageLabel: string;
      perPageOption: (n: number) => string;
      pageSummary: (page: number, totalPages: number) => string;
      prevQuestion: string;
      nextQuestion: string;
      prevPage: string;
      nextPage: string;
      filterAll: (n: number) => string;
      filterUnanswered: (n: number) => string;
      filterFlagged: (n: number) => string;
      answeredCountLabel: string;
      unansweredCountLabel: string;
      flaggedCountLabel: string;
      jumpNextUnanswered: string;
      jumpNextFlagged: string;
      openPaletteMobile: (
        answered: number,
        total: number,
        flagged: number,
      ) => string;
      keyboardHint: string;
      reviewAndSubmit: string;
      emptyFilterUnanswered: string;
      emptyFilterFlagged: string;
      showAllQuestions: string;
      confirmSubmitTitle: string;
      confirmSubmitDesc: string;
      confirmSubmitAllDone: string;
      confirmUnansweredWarning: (count: number) => string;
      confirmFlaggedNotice: (count: number) => string;
      confirmFinalAttemptWarning: string;
      goToUnanswered: string;
      goToFlagged: string;
      backToReview: string;
      confirmSubmitAction: string;
      resultPassedTitle: string;
      resultFailedTitle: string;
      resultUngradedTitle: string;
      scorePoints: (score: number, maxScore: number) => string;
      passThresholdLabel: (passScore: number, maxScore: number) => string;
      timeSpentLabel: string;
      submittedAtLabel: string;
      statCorrect: string;
      statIncorrect: string;
      statUnanswered: string;
      statAnswered: string;
      reviewQuestionsTitle: string;
      filterCorrect: (n: number) => string;
      filterIncorrect: (n: number) => string;
      yourChoiceBadge: string;
      correctChoiceBadge: string;
      hiddenAnswersTitle: string;
      hiddenAnswersAfterPass: string;
      hiddenAnswersAfterPerfect: string;
      hiddenAnswersNever: string;
      legacyDetailsUnavailableTitle: string;
      legacyDetailsUnavailableBody: string;
      submissionOnlyHeading: string;
      backToOverview: string;
      reviewAttempt: string;
      loadingAttemptReview: string;
      answersRevealedBadge: string;
      answersHiddenBadge: string;
      noMatchingReviewQuestions: string;
      viewingAttemptBadge: (n: number) => string;
      pointsEarned: (earned: number, max: number) => string;
    };
  };
  certificates: {
    title: string;
    description: string;
    summaryLine: (
      total: number,
      fromCourse: number,
      fromExternal: number,
    ) => string;
    tabAll: string;
    tabCourse: string;
    tabExternal: string;
    importButton: string;
    importTitle: string;
    importSubtitle: string;
    fieldTitle: string;
    fieldTitlePlaceholder: string;
    fieldIssuer: string;
    fieldIssuerPlaceholder: string;
    fieldIssuedAt: string;
    fieldExpiresAt: string;
    fieldFile: string;
    dropzoneTitle: string;
    dropzoneHint: string;
    cancel: string;
    submitReview: string;
    submitting: string;
    submitSuccess: string;
    statusPending: string;
    statusApproved: string;
    statusRejected: string;
    issuedLabel: string;
    expiresLabel: string;
    viewFile: string;
    deleteLabel: string;
    deleteConfirmTitle: string;
    deleteConfirmDescription: (title: string) => string;
    deleteConfirmButton: string;
    deleteSuccess: string;
    earnedSection: string;
    inProgressSection: string;
    earnedCount: (count: number) => string;
    emptyEarned: string;
    browseCourses: string;
    metadataRequiredError: string;
    fileRequiredError: string;
    fileEmptyError: string;
    invalidFileTypeError: string;
    fileTooLargeError: string;
    dateRangeError: string;
    futureIssuedAtError: string;
    moduleDisabledNotice: string;
    pageHeading: string;
    congratsLine: (courseTitle: string) => string;
    downloadButton: string;
    searchPlaceholder: string;
    learnerName: string;
    backToCourse: string;
    downloadSuccess: string;
    downloadPrintFallback: string;
    downloading: string;
    artworkTitle: string;
    artworkCertifies: string;
    artworkCompleted: string;
    artworkInstructor: string;
    artworkDate: string;
    artworkProgress: string;
    legacyDynamicBadge: string;
  };
  catalog: {
    title: string;
    subtitle: (total: number, enrolled: number) => string;
    subtitleWithPrograms: (courses: number, programs: number) => string;
    searchPlaceholder: string;
    all: string;
    programsTab: string;
    coursesTab: string;
    available: string;
    enrolled: string;
    filterByType: string;
    filterByEnrollment: string;
    viewMode: string;
    programBadge: string;
    stagedBadge: string;
    stagedNotice: string;
    lockedBadge: string;
    unlockAfter: (courseTitle: string) => string;
    approvalRequiredBadge: string;
    assignedOnlyBadge: string;
    partialEnrollment: (active: number, total: number) => string;
    noVisibleCourses: string;
    pendingApprovalBadge: string;
    rejectedBadge: string;
    requestEnroll: string;
    requestSent: string;
    assignedOnlyNotice: string;
    coursesInProgram: (count: number) => string;
    programProgress: (completed: number, total: number) => string;
    requiredProgress: (completed: number, total: number) => string;
    electiveProgress: (completed: number, required: number) => string;
    sortDisplayOrder: string;
    sortPopular: string;
    sortLessons: string;
    sortAlpha: string;
    enrolledBadge: string;
    notEnrolledBadge: string;
    lessonsCount: (count: number) => string;
    enrolledCount: (count: number) => string;
    viewCourse: string;
    viewProgram: string;
    continueLearning: string;
    enrollProgram: string;
    programCoursePolicyNotice: string;
    enrolling: string;
    enrollSuccess: string;
    backToCatalog: string;
    requiredCourse: string;
    electiveCourse: string;
    signInToEnroll: string;
    programCoursesHeading: string;
    perPage: string;
    perPageOption: (size: number) => string;
    rangeSummary: (from: number, to: number, total: number) => string;
    empty: string;
    emptyFiltered: string;
    clearFilters: string;
    loadError: string;
    filtersButton: string;
    filterSheetTitle: string;
    sortLabel: string;
    applyFilters: (count: number) => string;
    resetFilters: string;
    activeFiltersAria: string;
    removeFilter: (label: string) => string;
  };
  notifications: {
    recentGroup: string;
    pinnedGroup: string;
    shortSearch: string;
    shortMarkAll: string;
    markAllScope: string;
    title: string;
    description: string;
    searchPlaceholder: string;
    all: string;
    unreadTab: string;
    markAllRead: string;
    markRead: string;
    viewDetail: string;
    closeDetail: string;
    readLabel: string;
    unreadLabel: string;
    pinnedLabel: string;
    senderLabel: string;
    systemSender: string;
    audienceLabel: string;
    publishedAtLabel: string;
    contentLabel: string;
    targetAll: string;
    targetOrgUnit: string;
    targetRole: string;
    targetDirect: string;
    kindAnnouncement: string;
    kindHomework: string;
    kindAssessment: string;
    kindAssignment: string;
    kindReminder: string;
    kindSystem: string;
    unread: (count: number) => string;
    none: string;
    open: string;
    newToastTitle: string;
    viewNow: string;
    prefsTitle: string;
    prefsDescription: string;
    prefRealtime: string;
    prefRealtimeHint: string;
    prefSound: string;
    prefSoundHint: string;
    prefToast: string;
    prefToastHint: string;
    testSound: string;
  };
  common: {
    loading: string;
    loadError: string;
    retry: string;
    back: string;
    previous: string;
    next: string;
    page: (page: number, totalPages: number) => string;
    progressLabel: (value: number) => string;
    statusNotStarted: string;
    statusInProgress: string;
    statusCompleted: string;
    lessons: string;
    course: string;
  };
  imageViewer: {
    zoomIn: string;
    zoomOut: string;
    reset: string;
    openOriginal: string;
    close: string;
    clickToZoom: string;
  };
}

export interface NotificationSettingsMessages {
  eyebrow: string;
  title: string;
  description: string;
  saveButton: string;
  eventsCard: string;
  eventsDescription: string;
  events: Record<
    import("@/types/admin-settings").NotificationEventKey,
    { label: string; description: string }
  >;
  timingCard: string;
  timingDescription: string;
  courseReminderLabel: string;
  certReminderLabel: string;
  daysHint: string;
  archiveCard: string;
  archiveDescription: string;
  bccEnabledLabel: string;
  emailsLabel: string;
  emailsPlaceholder: string;
  addEmail: string;
  removeEmail: (email: string) => string;
  emailsHint: (count: number, max: number) => string;
  emailDuplicate: string;
  emailLimitReached: (max: number) => string;
}

export interface CertificateStudioMessages {
  design: string;
  preview: string;
  duplicate: string;
  copyName: string;
  back: string;
  nameVi: string;
  validity: string;
  noExpiry: string;
  customMonths: string;
  undo: string;
  redo: string;
  background: string;
  backgroundHint: string;
  printPreview: string;
  print: string;
  saveLayout: string;
  dirty: string;
  starters: string;
  replaceTitle: string;
  replaceHint: string;
  border: string;
  addField: string;
  addText: string;
  addImage: string;
  newText: string;
  canvas: string;
  canvasHint: string;
  inspector: string;
  selectHint: string;
  layers: string;
  text: string;
  fontSize: string;
  fontFamily: string;
  bold: string;
  italic: string;
  color: string;
  rotation: string;
  opacity: string;
  keepAspect: string;
  changeImage: string;
  centerHorizontal: string;
  centerVertical: string;
  bringFront: string;
  sendBack: string;
  duplicateElement: string;
  lock: string;
  unlock: string;
  hide: string;
  show: string;
  rotateHandle: string;
  resizeHandle: string;
  emptyLayers: string;
  leaveTitle: string;
  leaveHint: string;
  unavailable: string;
  pendingPreview: string;
  printHint: string;
  surveyPreview: string;
  surveyPresets: string;
  options: string;
  addOption: string;
  removeOption: string;
  optionsRequired: string;
  questionsRequired: string;
  duplicateQuestion: string;
  surveyAnswer: string;
  surveyReplace: string;
  templateStructureLockedHint: string;
  maxElements: string;
  positionX: string;
  positionY: string;
  width: string;
  height: string;
  enabled: string;
  disabled: string;
  fieldNames: Record<
    | "studentName"
    | "employeeCode"
    | "orgUnitName"
    | "courseTitle"
    | "courseHours"
    | "issuedDate"
    | "expiryDate"
    | "certificateCode",
    string
  >;
  elementTypes: Record<"field" | "text" | "image", string>;
  starterNames: Record<"classic" | "modern" | "internal", string>;
  borderNames: Record<"none" | "classic" | "modern", string>;
  fonts: Record<"sans" | "serif" | "mono", string>;
  alignments: Record<"left" | "center" | "right", string>;
  colorNames: Record<
    "black" | "gray" | "navy" | "gold" | "red" | "white",
    string
  >;
  sampleValues: Record<
    | "studentName"
    | "employeeCode"
    | "orgUnitName"
    | "courseTitle"
    | "courseHours"
    | "issuedDate"
    | "expiryDate"
    | "certificateCode",
    string
  >;
  starterCopy: Record<
    "title" | "awardedTo" | "completion" | "signature" | "internal",
    string
  >;
  surveyPresetNames: Record<"afterCourse" | "instructor" | "quick", string>;
  surveyPresetQuestions: Record<
    "afterCourse" | "instructor" | "quick",
    string[]
  >;
  optionSamples: string[];
  months: (count: number) => string;
  newOption: (count: number) => string;
  scoreLabel: (prompt: string, value: number) => string;
}

export interface CertificatesAdminMessages {
  eyebrow: string;
  title: string;
  description: string;
  outerTabs: {
    certificates: string;
    surveys: string;
  };
  innerTabs: {
    settings: string;
    approvals: string;
  };
  autoIssueLabel: string;
  autoIssueHint: string;
  templatesHeading: string;
  addTemplate: string;
  editTemplate: string;
  templateNameLabel: string;
  backgroundUrlLabel: string;
  defaultBadge: string;
  setDefault: string;
  archiveAction: string;
  statuses: Record<import("@/types/admin-settings").TemplateStatus, string>;
  columns: {
    name: string;
    status: string;
    updatedAt: string;
    actions: string;
  };
  deleteTemplateTitle: string;
  deleteTemplateHint: string;
  templateConflict: string;
  archiveConflict: string;
  defaultConflict: string;
  approvals: {
    searchPlaceholder: string;
    allStatuses: string;
    statuses: Record<
      import("@/types/admin-settings").CertificateApprovalStatus,
      string
    >;
    columns: {
      learner: string;
      course: string;
      status: string;
      issuedAt: string;
      note: string;
      actions: string;
    };
    approve: string;
    reject: string;
    approveTitle: string;
    rejectTitle: string;
    reviewNoteLabel: string;
    reviewNotePlaceholder: string;
    alreadyReviewed: string;
  };
  surveys: {
    heading: string;
    addTemplate: string;
    editTemplate: string;
    questionsCount: (count: number) => string;
    questionsLabel: string;
    addQuestion: string;
    removeQuestion: string;
    questionPromptLabel: string;
    questionPromptPlaceholder: string;
    questionTypeLabel: string;
    questionTypes: Record<
      import("@/types/admin-settings").SurveyQuestionType,
      string
    >;
    requiredLabel: string;
    emptyQuestions: string;
  };
}

export interface AnnouncementsAdminMessages {
  eyebrow: string;
  title: string;
  description: string;
  searchPlaceholder: string;
  allStatuses: string;
  totalCount: (count: string) => string;
  createButton: string;
  statuses: Record<import("@/types/admin-settings").AnnouncementStatus, string>;
  pinnedBadge: string;
  emailBadge: string;
  targets: {
    allCompany: string;
    custom: string;
    orgUnits: string;
    roles: string;
    users: string;
    moreCount: (count: string) => string;
  };
  columns: {
    title: string;
    status: string;
    audience: string;
    creator: string;
    date: string;
    actions: string;
  };
  actions: {
    preview: string;
    edit: string;
    duplicate: string;
  };
  publishAction: string;
  publishSuccess: string;
  publishConfirmTitle: (title: string) => string;
  publishConfirmDescription: string;
  unpublishAction: string;
  unpublishSuccess: string;
  unpublishConfirmTitle: (title: string) => string;
  unpublishConfirmDescription: string;
  duplicateSuccess: string;
  deleteConfirmTitle: (title: string) => string;
  deleteConfirmDescription: string;
  deleting: string;
  publishedCannotEdit: string;
  preview: {
    title: string;
    content: string;
    audience: string;
    pinned: string;
    publishedAt: string;
    scheduledAt: string;
    expiresAt: string;
  };
  modal: {
    createTitle: string;
    editTitle: string;
    description: string;
    titleLabel: string;
    titlePlaceholder: string;
    contentLabel: string;
    contentPlaceholder: string;
    charCounter: (current: string, max: string) => string;
    toolbar: {
      bold: string;
      italic: string;
      underline: string;
      strike: string;
      heading: string;
      heading3: string;
      bulletList: string;
      numberedList: string;
      quote: string;
      link: string;
      image: string;
      imageUpload: string;
      imageFromLibrary: string;
      imageUploading: string;
      undo: string;
      redo: string;
      clearFormat: string;
    };
    linkPrompt: string;
    safeHtmlHint: string;
    audienceLabel: string;
    customTargetRequired: string;
    searchWithin: (target: string) => string;
    targetOptionsLoading: string;
    targetOptionsError: string;
    retryLoad: string;
    noTargetResults: string;
    selectedCount: (count: string) => string;
    targetSummary: (count: string) => string;
    scheduleLabel: string;
    scheduleHint: string;
    expiryLabel: string;
    expiryHint: string;
    pinnedLabel: string;
    sendEmailLabel: string;
    sendEmailHint: string;
    missingRequired: string;
    scheduleInPast: string;
    expiryBeforeSchedule: string;
    saveDraft: string;
    saveScheduled: string;
    publishNow: string;
    publishing: string;
  };
}

export interface CourseReviewMessages {
  rateCourseBtn: string;
  editReviewBtn: string;
  ratedBadge: (rating: number) => string;
  completedBadge: string;
  dialogTitle: string;
  dialogEditTitle: string;
  dialogSubtitle: string;
  ratingLabel: string;
  ratingRequired: string;
  starLabel: (stars: number) => string;
  ratingWords: [string, string, string, string, string];
  commentLabel: string;
  commentPlaceholder: string;
  charCount: (current: number, max: number) => string;
  anonymousLabel: string;
  anonymousHint: string;
  anonymousImmutableHint: string;
  anonymousLockedHint: string;
  anonymousOnBadge: string;
  anonymousOffBadge: string;
  laterBtn: string;
  submitBtn: string;
  updateBtn: string;
  submittingBtn: string;
  saveSuccess: string;
  updateSuccess: string;
  saveError: string;
  notCompletedError: string;
  commentTooLongError: string;
  anonymityImmutableError: string;
  admin: {
    tabTitle: string;
    tabSubtitle: string;
    averageRating: string;
    totalReviews: string;
    anonymousReviews: string;
    distributionTitle: string;
    suppressedBanner: (minCohort: number) => string;
    suppressedValue: string;
    distributionSuppressed: string;
    timestampHidden: string;
    starRowLabel: (stars: number) => string;
    filterByStar: (stars: number) => string;
    clearFilter: string;
    reviewsCount: (count: number) => string;
    emptyTitle: string;
    emptyDescription: string;
    emptyFilteredDescription: string;
    anonymousBadge: string;
    publicBadge: string;
    anonymousReviewer: string;
    noComment: string;
    paginationAriaLabel: string;
  };
}

export interface CourseSurveyMessages {
  takeSurveyBtn: string;
  editSurveyBtn: string;
  viewHistoricalBtn: string;
  submittedBadge: string;
  pendingBadge: string;
  dialogTitle: string;
  dialogEditTitle: string;
  dialogSubtitle: string;
  historicalLockedTitle: string;
  historicalLockedDescription: string;
  requiredBadge: string;
  optionalBadge: string;
  requiredError: string;
  answerPlaceholder: string;
  optionsUnavailable: string;
  starLabel: (stars: number) => string;
  scaleLabel: (score: number) => string;
  anonymousLabel: string;
  anonymousHint: string;
  anonymousImmutableHint: string;
  anonymousLockedHint: string;
  anonymousOnBadge: string;
  anonymousOffBadge: string;
  closeBtn: string;
  submitBtn: string;
  updateBtn: string;
  submittingBtn: string;
  saveSuccess: string;
  updateSuccess: string;
  saveError: string;
  notAttachedError: string;
  enrollmentRequiredError: string;
  templateChangedError: string;
  anonymityImmutableError: string;
  historicalLockedError: string;
  admin: {
    tabTitle: string;
    tabSubtitle: string;
    attachedTemplateLabel: string;
    notAttachedBadge: string;
    notAttachedTitle: string;
    notAttachedDescription: string;
    totalResponses: string;
    anonymousResponses: string;
    suppressedBanner: (minCohort: number) => string;
    suppressedValue: string;
    optionBreakdownSuppressed: string;
    timestampHidden: string;
    historicalTemplateNotice: string;
    questionCountLabel: (count: number) => string;
    questionSummaryTitle: string;
    responsesListTitle: string;
    responsesCount: (count: number) => string;
    averageScoreLabel: (avg: string, max: number) => string;
    answeredCountLabel: (count: number) => string;
    emptyResponsesTitle: string;
    emptyResponsesDescription: string;
    anonymousBadge: string;
    publicBadge: string;
    anonymousRespondent: string;
    paginationAriaLabel: string;
  };
}

export interface TeamCenterMessages {
  title: string;
  dashboard: string;
  certificates: string;
  reports: string;
  units: string;
  repeatViews: string;
  satisfaction: string;
  completionRate: string;
  distinctEmployees: string;
  distinctHint: string;
  totalEnrollments: string;
  completedEnrollments: string;
  notCompletedEnrollments: string;
  overdueEnrollments: string;
  averageProgress: string;
  unit: string;
  course: string;
  allUnits: string;
  allCourses: string;
  direct: string;
  expand: string;
  collapse: string;
  exportCsv: string;
  exportUnits: string;
  search: string;
  searchEmployees: string;
  minViews: string;
  employee: string;
  employeeCode: string;
  chapter: string;
  viewCount: string;
  watchTime: string;
  status: string;
  averageRating: string;
  npsScore: string;
  totalResponses: string;
  anonymous: string;
  rating: string;
  comment: string;
  submittedAt: string;
  allStatuses: string;
  pending: string;
  approved: string;
  rejected: string;
  source: string;
  allSources: string;
  courseSource: string;
  externalSource: string;
  refresh: string;
  issuedAt: string;
  createdAt: string;
  expiresAt: string;
  actions: string;
  preview: string;
  review: string;
  cannotSelfReview: string;
  reviewNote: string;
  approve: string;
  reject: string;
  close: string;
  reviewSuccess: string;
  error: string;
  reviewError: string;
  exportError: string;
  exportLimitError: string;
  empty: string;
  emptyHint: string;
  loading: string;
  retry: string;
  forbidden: string;
  forbiddenHint: string;
  signIn: string;
  signInHint: string;
  back: string;
  certificateHint: string;
  noTemplate: string;
  unknown: string;
  satisfactionSuppressedBanner: (minCohort: number) => string;
  suppressedValue: string;
  timestampHidden: string;
  scopeSummary: (employees: number, units: number) => string;
  total: (count: number) => string;
}

export interface AttendanceMessages {
  navTitle: string;
  today: string;
  noSessionsToday: string;
  assignedCourses: string;
  searchCourses: string;
  noMatchingCourses: string;
  courseUnavailable: string;
  backToCourses: string;
  sessionCount: (count: number) => string;
  nextSession: string;
  latestSession: string;
  inProgress: string;
  upcoming: string;
  pastSessions: string;
  title: string;
  subtitle: string;
  classTitle: string;
  location: string;
  startsAt: string;
  endsAt: string;
  capacity: string;
  proctor: string;
  requireSignature: string;
  requireCheckout: string;
  requireAttendance: string;
  create: string;
  edit: string;
  save: string;
  remove: string;
  removeConfirm: string;
  roster: string;
  assign: string;
  userIds: string;
  orgUnitIds: string;
  register: string;
  cancelRegistration: string;
  registered: string;
  remaining: string;
  unlimited: string;
  expected: string;
  present: string;
  absent: string;
  checkedOut: string;
  checkedIn: string;
  all: string;
  start: string;
  checkout: string;
  close: string;
  closeConfirm: string;
  outsideHours: string;
  expired: string;
  expiredQr: string;
  selfReported: string;
  cancelAttendance: string;
  cancelAttendanceHint: string;
  cancelAttendanceAction: string;
  scanMissingTitle: string;
  scanMissingHint: string;
  scanExpiredTitle: string;
  scanExpiredHint: string;
  scanInvalidTitle: string;
  scanInvalidHint: string;
  showQr: string;
  qrHint: string;
  expires: string;
  signature: string;
  signed: string;
  notSigned: string;
  learnerSigned: string;
  drawSignature: string;
  clearSignature: string;
  emptySignature: string;
  scanTitle: string;
  submitIn: string;
  submitOut: string;
  success: string;
  error: string;
  note: string;
  manual: string;
  alreadyRecorded: string;
  showLegacyNav: string;
  learningCenter: string;
  admin: string;
  status: {
    SCHEDULED: string;
    CHECK_IN_OPEN: string;
    CHECK_OUT_OPEN: string;
    CLOSED: string;
    CANCELLED: string;
    REGISTERED: string;
    CHECKED_IN: string;
    CHECKED_OUT: string;
    ABSENT: string;
  };
}

export interface OfflineCourseAdminMessages {
  sessionScope: string;
  sessionAssessments: string;
  sessionAssessmentHint: string;
  offlineAssessmentIntro: string;
  noCourseworkSessions: string;
  noSessionAssessments: string;
  sessionAssessmentCount: (count: number) => string;
  legacyChapterLinks: string;
  sessionHeading: (index: number, title: string) => string;
  sessionLabel: (title: string) => string;
  sessionHasCoursework: string;
  basicSection: string;
  basicHint: string;
  deliverySection: string;
  deliveryHint: string;
  completionSection: string;
  completionHint: string;
  requireAttendance: string;
  requireAttendanceOn: string;
  requireAttendanceOff: string;
  requireAttendanceHint: string;
  enrichmentSection: string;
  enrichmentHint: string;
  configurationHint: string;
  trainingHours: string;
  trainingHoursHint: string;
  hoursInvalid: string;
  language: string;
  viLanguage: string;
  enLanguage: string;
  zhLanguage: string;
  sessionIntro: string;
  emptySessions: string;
  emptySessionsHint: string;
  searchSessions: string;
  reorderSession: (title: string) => string;
  dateRangeInvalid: string;
  titlePlaceholder: string;
  locationPlaceholder: string;
  proctorSearch: string;
  proctorHint: string;
  proctorRequired: string;
  unassigned: string;
  noPeople: string;
  peopleCount: string;
  selected: string;
  sessionNote: string;
  sessionNoteHint: string;
  signatureHint: string;
  checkoutHint: string;
  attendanceHint: string;
  previewSheet: string;
  printPdf: string;
  sheetTitle: string;
  sheetHint: string;
  signatureColumn: string;
  number: string;
  printHint: string;
  printError: string;
  enrolledOnly: string;
  assignedLearners: (count: number) => string;
  noAssignedLearners: string;
  unitEnrolledCount: (name: string, count: number) => string;
  assignmentResult: (added: number, alreadyRegistered: number) => string;
  addLearners: string;
  selectAll: string;
  clearSelection: string;
  allAssigned: string;
  unitRemainingCount: (name: string, count: number) => string;
  assignSelected: (count: number) => string;
  removeAssigned: string;
  removedFromSession: string;
}
