import type { SurveyTemplate } from "@/types/admin-settings";

export type CourseSurveyQuestionType =
  | "RATING"
  | "SCALE"
  | "SINGLE_CHOICE"
  | "MULTIPLE_CHOICE"
  | "TEXT";

export interface CourseSurveyQuestion {
  id: string;
  prompt: string;
  type: CourseSurveyQuestionType;
  required: boolean;
  options: string[];
}

export interface CourseSurveyAnswer {
  questionId: string;
  prompt?: string;
  type?: CourseSurveyQuestionType;
  value: string | number | string[];
}

export interface CourseSurveyTemplate {
  id: string;
  nameI18n: SurveyTemplate["nameI18n"] | Record<string, unknown>;
  status?: "ACTIVE" | "ARCHIVED";
  questions: CourseSurveyQuestion[];
}

export interface CourseReviewRecord {
  id: string;
  courseId: string;
  rating: number;
  comment: string | null;
  anonymous: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LearnerCourseReviewState {
  eligible: boolean;
  courseCompleted: boolean;
  reason: string | null;
  review: CourseReviewRecord | null;
}

export interface UpsertCourseReviewPayload {
  rating: number;
  comment?: string;
  anonymous?: boolean;
}

export interface CourseSurveyResponseRecord {
  id: string;
  courseId: string;
  surveyTemplateId: string;
  anonymous: boolean;
  answers: CourseSurveyAnswer[];
  createdAt: string;
  updatedAt: string;
}

export interface LearnerCourseSurveyState {
  attached: boolean;
  eligible: boolean;
  courseCompleted: boolean;
  surveyTemplate: CourseSurveyTemplate | null;
  response: CourseSurveyResponseRecord | null;
}

export interface UpsertCourseSurveyPayload {
  surveyTemplateId?: string;
  anonymous?: boolean;
  answers: Array<{
    questionId: string;
    value: string | number | string[];
  }>;
}

export interface AdminCoursePersonSummary {
  id: string;
  username: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  employeeCode: string | null;
}

export interface AdminCourseReviewItem {
  id: string;
  courseId: string;
  rating: number;
  comment: string | null;
  anonymous: boolean;
  reviewer: AdminCoursePersonSummary | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminCourseReviewsSummary {
  totalReviews: number;
  averageRating: number;
  anonymousCount: number;
  distribution: Record<"1" | "2" | "3" | "4" | "5", number>;
}

export interface AdminCourseReviewsResponse {
  summary: AdminCourseReviewsSummary;
  items: AdminCourseReviewItem[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export interface AdminCourseSurveyQuestionStat {
  questionId: string;
  prompt: string;
  type: CourseSurveyQuestionType;
  answerCount: number;
  averageScore: number | null;
  optionCounts: Record<string, number> | null;
}

export interface AdminCourseSurveyResponseItem {
  id: string;
  courseId: string;
  surveyTemplateId: string;
  anonymous: boolean;
  answers: CourseSurveyAnswer[];
  respondent: AdminCoursePersonSummary | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminCourseSurveyReportResponse {
  attachedTemplate: CourseSurveyTemplate | null;
  summary: {
    totalResponses: number;
    anonymousCount: number;
    currentTemplateResponses?: number;
    historicalTemplateResponses?: number;
  };
  questionStats: AdminCourseSurveyQuestionStat[];
  items: AdminCourseSurveyResponseItem[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}
