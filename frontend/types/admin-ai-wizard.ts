import type { GlossaryEntry, EnrollmentMode } from "./admin-course-builder";

export type AiWizardLanguage = "vi" | "zh-TW" | "en";
export type AiWizardDifficulty = "BEGINNER" | "INTERMEDIATE" | "ADVANCED";
export type AiWizardDetailLevel = "CONCISE" | "STANDARD" | "DETAILED";
export type AiWizardCourseStatus = "DRAFT" | "PUBLISHED";

export const AI_WIZARD_MAX_SOURCE_CHARS = 200_000;
export const AI_WIZARD_MAX_MEDIA = 5;
export const AI_WIZARD_MAX_ADDITIONAL_LANGUAGES = 3;
export const AI_WIZARD_MIN_CHAPTERS = 1;
export const AI_WIZARD_MAX_CHAPTERS = 12;
export const AI_WIZARD_MIN_QUESTIONS = 3;
export const AI_WIZARD_MAX_QUESTIONS = 15;

export const AI_WIZARD_DIFFICULTIES: readonly AiWizardDifficulty[] = [
  "BEGINNER",
  "INTERMEDIATE",
  "ADVANCED",
];

export const AI_WIZARD_DETAIL_LEVELS: readonly AiWizardDetailLevel[] = [
  "CONCISE",
  "STANDARD",
  "DETAILED",
];

export const AI_WIZARD_STATUSES: readonly AiWizardCourseStatus[] = [
  "DRAFT",
  "PUBLISHED",
];

export const AI_WIZARD_DOCUMENT_MIMES: string[] = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
  "text/csv",
];

export interface AiWizardStatusResponse {
  configured: boolean;
  model: string;
}

export interface AiWizardUsage {
  logId: string;
  model: string;
  totalTokens: number;
  points: number;
}

export interface AiWizardOutlineChapter {
  title: string;
  summary: string;
  estimatedMinutes: number;
}

export interface AiWizardOutlineRequest {
  topic: string;
  sourceText?: string;
  mediaAssetIds?: string[];
  difficulty: AiWizardDifficulty;
  primaryLanguage: AiWizardLanguage;
  additionalLanguages?: AiWizardLanguage[];
  chapterCount?: number;
}

export interface AiWizardOutlineResponse {
  outline: {
    title: string;
    description: string;
    chapters: AiWizardOutlineChapter[];
  };
  usage: AiWizardUsage;
}

export interface AiWizardGeneratedChapter {
  title: string;
  description: string;
  content: string;
  minReadMinutes: number;
  glossaryJson: GlossaryEntry[];
}

export interface AiWizardGenerateContentRequest {
  title: string;
  description?: string;
  outline: {
    title: string;
    summary?: string;
    estimatedMinutes?: number;
  }[];
  stylePrompt?: string;
  detailLevel: AiWizardDetailLevel;
  primaryLanguage: AiWizardLanguage;
}

export interface AiWizardGenerateContentResponse {
  chapters: AiWizardGeneratedChapter[];
  usage: AiWizardUsage;
}

export interface AiWizardQuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface AiWizardGenerateQuizRequest {
  title: string;
  chapters: {
    title: string;
    content: string;
  }[];
  questionCount?: number;
  primaryLanguage: AiWizardLanguage;
}

export interface AiWizardGenerateQuizResponse {
  questions: AiWizardQuizQuestion[];
  usage: AiWizardUsage;
}

export interface AiWizardFinalizeRequest {
  title: string;
  code?: string;
  description: string;
  imageUrl?: string;
  price?: number;
  instructorId?: string;
  primaryLanguage?: AiWizardLanguage;
  enrollmentMode?: EnrollmentMode;
  status?: AiWizardCourseStatus;
  isPublic?: boolean;
  tagIds?: string[];
  chapters: {
    title: string;
    description?: string;
    content: string;
    minReadMinutes?: number;
    glossaryJson?: GlossaryEntry[];
  }[];
  quizQuestions?: {
    question: string;
    options: string[];
    correctIndex: number;
    explanation?: string;
  }[];
  usageLogIds?: string[];
}

export interface AiWizardFinalizeResponse {
  id: string;
  title: string;
  status: AiWizardCourseStatus;
  isPublic?: boolean;
  chapterCount: number;
  questionCount: number;
}

export interface DraftOutlineChapter extends AiWizardOutlineChapter {
  clientId: string;
}

export interface DraftGeneratedChapter extends AiWizardGeneratedChapter {
  clientId: string;
}

export interface DraftQuizQuestion extends AiWizardQuizQuestion {
  clientId: string;
}
