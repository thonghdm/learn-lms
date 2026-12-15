import type { CourseStatus } from "@/types";
import type { MultiLangValue } from "@/components/admin/shared/MultiLangInput";
import type { AiWizardLanguage, AiWizardUsage } from "./admin-ai-wizard";
import type {
  CourseTag,
  PageResponse,
  PersonSummary,
} from "./admin-course-builder";

export type QuestionType = "SINGLE_CHOICE" | "MULTIPLE_CHOICE" | "BOOLEAN";
export type AssessmentVisibility = "PUBLIC" | "ASSIGNED_ONLY";
export type AnswerRevealRule =
  | "ALWAYS"
  | "AFTER_PASS"
  | "AFTER_PERFECT"
  | "NEVER";
export type AssessmentPlacement = "PRE_COURSE" | "CHAPTER" | "SESSION" | "POST_COURSE";
export type AssessmentTabKey =
  | "assessments"
  | "questions"
  | "ai-generate"
  | "assignments";

export const ASSESSMENT_TABS: readonly AssessmentTabKey[] = [
  "assessments",
  "questions",
  "ai-generate",
  "assignments",
];

export const QUESTION_TYPES: readonly QuestionType[] = [
  "SINGLE_CHOICE",
  "MULTIPLE_CHOICE",
  "BOOLEAN",
];

export const ASSESSMENT_VISIBILITIES: readonly AssessmentVisibility[] = [
  "PUBLIC",
  "ASSIGNED_ONLY",
];

export const ANSWER_REVEAL_RULES: readonly AnswerRevealRule[] = [
  "ALWAYS",
  "AFTER_PASS",
  "AFTER_PERFECT",
  "NEVER",
];

export const ASSESSMENT_PLACEMENTS: readonly AssessmentPlacement[] = [
  "PRE_COURSE",
  "CHAPTER",
  "SESSION",
  "POST_COURSE",
];

export const IMPORT_MAX_BYTES = 10 * 1024 * 1024;
export const IMPORT_MAX_ROWS = 2000;

export interface Question {
  id: string;
  type: QuestionType;
  prompt: string;
  options: string[];
  correctIndices: number[];
  explanation: string | null;
  language: AiWizardLanguage;
  createdById: string | null;
  tags: CourseTag[];
  assessmentCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface QuestionPayload {
  type: QuestionType;
  prompt: string;
  options: string[];
  correctIndices: number[];
  explanation: string | null;
  language: AiWizardLanguage;
  tagIds: string[];
}

export interface Assessment {
  id: string;
  title: string;
  description: string | null;
  language: AiWizardLanguage;
  status: CourseStatus;
  availableFrom: string | null;
  visibility: AssessmentVisibility;
  timeLimitEnabled: boolean;
  timeLimitMinutes: number | null;
  graded: boolean;
  passScore: number;
  answerRevealRule: AnswerRevealRule;
  allowRetake: boolean;
  createdById: string | null;
  questionCount: number;
  totalPoints: number;
  linkedCourseCount: number;
  courseLinks?: CourseAssessmentLink[];
  assignmentCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AssessmentQuestionLink {
  assessmentId: string;
  questionId: string;
  points: number;
  order: number;
  question: Question;
}

export interface CourseAssessmentLink {
  id: string;
  assessmentId: string;
  courseId: string;
  chapterId: string | null;
  placement: AssessmentPlacement;
  order: number;
  createdAt: string;
  course: { id: string; title: string };
  chapter: { id: string; title: string } | null;
  session?: { id: string; title: string } | null;
}

export interface CourseAssessmentLinkSummary {
  id: string;
  assessmentId: string;
  courseId: string;
  placement: AssessmentPlacement;
  chapterId: string | null;
  sessionId?: string | null;
  order: number;
  requiredForCompletion?: boolean;
  createdAt: string;
  assessment: Pick<
    Assessment,
    | "id"
    | "title"
    | "status"
    | "availableFrom"
    | "visibility"
    | "graded"
    | "passScore"
    | "timeLimitEnabled"
    | "timeLimitMinutes"
    | "allowRetake"
    | "questionCount"
    | "totalPoints"
  >;
}

export interface CourseAssessmentLinksResponse {
  links: CourseAssessmentLinkSummary[];
  counts: {
    total: number;
    preCourse: number;
    chapter: number;
    session: number;
    postCourse: number;
  };
}

export interface AssessmentAssignment {
  id: string;
  assessmentId: string;
  targetType: "GROUP" | "INDIVIDUAL";
  orgUnitIds: string[];
  roleIds: string[];
  userIds: string[];
  dueAt: string | null;
  note: string | null;
  createdById: string | null;
  createdAt: string;
  targets: {
    orgUnits: { id: string; nameI18n: MultiLangValue }[];
    roles: { id: string; nameI18n: MultiLangValue }[];
    users: PersonSummary[];
  };
  matchedUserCount: number;
}

export interface AssessmentDetail extends Assessment {
  protectedFromMaterialEdit?: boolean;
  questions: AssessmentQuestionLink[];
  courseLinks: CourseAssessmentLink[];
  assignments: AssessmentAssignment[];
}

export interface AssessmentFormPayload {
  title: string;
  description: string | null;
  language: AiWizardLanguage;
  status: CourseStatus;
  availableFrom: string | null;
  visibility: AssessmentVisibility;
  timeLimitEnabled: boolean;
  timeLimitMinutes: number | null;
  graded: boolean;
  passScore: number;
  answerRevealRule: AnswerRevealRule;
  allowRetake: boolean;
}

export interface AssessmentQuestionSaveItem {
  questionId: string;
  points: number;
  order: number;
}

export interface CourseLinkPayload {
  courseId: string;
  placement: AssessmentPlacement;
  chapterId?: string;
  sessionId?: string;
}

export interface AssessmentAssignmentPayload {
  targetType: "GROUP" | "INDIVIDUAL";
  orgUnitIds?: string[];
  roleIds?: string[];
  userIds?: string[];
  dueAt?: string | null;
  note?: string | null;
}

export interface GenerateQuestionsPayload {
  topic: string;
  count: number;
  type?: QuestionType;
  language: AiWizardLanguage;
  tagIds?: string[];
}

export interface GenerateQuestionsResponse {
  questions: Question[];
  usage: AiWizardUsage;
}

export interface QuestionImportRow {
  rowNumber: number;
  valid: boolean;
  duplicate: boolean;
  errors: string[];
  data: {
    type: QuestionType;
    prompt: string;
    options: string[];
    correctIndices: number[];
    explanation?: string | null;
    language?: string;
    tagIds?: string[];
  } | null;
}

export interface QuestionImportPreview {
  totalRows: number;
  validCount: number;
  errorCount: number;
  duplicateCount: number;
  rows: QuestionImportRow[];
}

export interface QuestionImportCommitResult {
  imported: number;
  skippedDuplicates: number;
  failed: number;
}

export type AssessmentsPageResponse = PageResponse<Assessment>;
export type QuestionsPageResponse = PageResponse<Question>;

export interface AssessmentLearnerAttemptRecord {
  id: string;
  score: number;
  maxScore: number;
  percent: number;
  passed: boolean;
  submittedAt: string;
}

export interface AssessmentLearnerAttemptRow {
  userId: string;
  username: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  attemptCount: number;
  passed: boolean;
  bestScore: number | null;
  bestPercent: number | null;
  lastSubmittedAt: string | null;
  additionalAttemptsGranted: number;
  maxAttempts: number | null;
  remainingAttempts: number | null;
  exhausted: boolean;
  lastReason: string | null;
  lastGrantedAt: string | null;
  attempts: AssessmentLearnerAttemptRecord[];
}

export interface AssessmentAttemptsResponse {
  assessment: {
    id: string;
    title: string;
    allowRetake: boolean;
    passScore: number;
    graded: boolean;
  };
  items: AssessmentLearnerAttemptRow[];
}
