export type ExamPhase = "lobby" | "taking" | "result";

export type ExamPageSize = 1 | 5 | 10;

export type PaletteFilter = "ALL" | "UNANSWERED" | "FLAGGED";

export type ReviewFilter = "ALL" | "CORRECT" | "INCORRECT" | "UNANSWERED";

export interface ExamDraft {
  version: 1;
  assessmentId: string;
  startedAt: number;
  sessionId?: string;
  previousAttemptId?: string;
  answers: Record<string, number[]>;
  flaggedIds: string[];
  pageSize: ExamPageSize;
  currentPage: number;
  updatedAt: number;
}
