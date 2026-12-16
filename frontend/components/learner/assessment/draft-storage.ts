import type { ExamDraft, ExamPageSize } from "./types";

const DRAFT_PREFIX = "lms_exam_draft";

export function draftKey(userId: string, assessmentId: string, contextId?: string): string {
  const key = `${DRAFT_PREFIX}:${userId}:${assessmentId}`;
  return contextId ? `${key}:${contextId}` : key;
}

function isValidPageSize(value: unknown): value is ExamPageSize {
  return value === 1 || value === 5 || value === 10;
}

export function loadExamDraft(
  userId: string,
  assessmentId: string,
  validQuestionIds: Set<string>,
  contextId?: string,
): ExamDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(draftKey(userId, assessmentId, contextId)) ??
      window.localStorage.getItem(draftKey(userId, assessmentId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ExamDraft> | null;
    if (
      !parsed ||
      parsed.version !== 1 ||
      parsed.assessmentId !== assessmentId ||
      typeof parsed.startedAt !== "number" ||
      !Number.isFinite(parsed.startedAt)
    ) {
      return null;
    }

    const sanitizedAnswers: Record<string, number[]> = {};
    if (parsed.answers && typeof parsed.answers === "object") {
      for (const [qId, indices] of Object.entries(parsed.answers)) {
        if (!validQuestionIds.has(qId) || !Array.isArray(indices)) continue;
        const clean = Array.from(
          new Set(
            indices.filter(
              (item): item is number =>
                typeof item === "number" && Number.isInteger(item) && item >= 0,
            ),
          ),
        ).sort((a, b) => a - b);
        if (clean.length > 0) {
          sanitizedAnswers[qId] = clean;
        }
      }
    }

    const sanitizedFlags = Array.isArray(parsed.flaggedIds)
      ? Array.from(
          new Set(
            parsed.flaggedIds.filter(
              (id): id is string =>
                typeof id === "string" && validQuestionIds.has(id),
            ),
          ),
        )
      : [];

    return {
      version: 1,
      assessmentId,
      startedAt: parsed.startedAt,
      sessionId: typeof parsed.sessionId === "string" ? parsed.sessionId : undefined,
      previousAttemptId: typeof parsed.previousAttemptId === "string" ? parsed.previousAttemptId : undefined,
      answers: sanitizedAnswers,
      flaggedIds: sanitizedFlags,
      pageSize: isValidPageSize(parsed.pageSize) ? parsed.pageSize : 5,
      currentPage:
        typeof parsed.currentPage === "number" && parsed.currentPage >= 1
          ? Math.floor(parsed.currentPage)
          : 1,
      updatedAt:
        typeof parsed.updatedAt === "number" ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function saveExamDraft(
  userId: string,
  assessmentId: string,
  draft: ExamDraft,
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      draftKey(userId, assessmentId, draft.sessionId ?? draft.previousAttemptId),
      JSON.stringify(draft),
    );
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function clearExamDraft(userId: string, assessmentId: string, contextId?: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(draftKey(userId, assessmentId, contextId));
    if (contextId) {
      const key = draftKey(userId, assessmentId);
      const legacy = JSON.parse(window.localStorage.getItem(key) ?? "null");
      if (legacy?.sessionId === contextId) window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors
  }
}

export interface DeadlineInfo {
  deadlineMs: number | null;
  cappedByDueAt: boolean;
}

export function computeEffectiveDeadlineMs(
  expiresAt: string | undefined,
  dueAt: string | null,
): DeadlineInfo {
  const limitMs = expiresAt ? Date.parse(expiresAt) : null;
  const dueMs =
    dueAt ? new Date(dueAt).getTime() : Number.NaN;
  const hasDueMs = Number.isFinite(dueMs);

  if (limitMs !== null && hasDueMs) {
    return {
      deadlineMs: Math.min(limitMs, dueMs),
      cappedByDueAt: dueMs < limitMs,
    };
  }
  if (limitMs !== null) {
    return { deadlineMs: limitMs, cappedByDueAt: false };
  }
  if (hasDueMs) {
    return { deadlineMs: dueMs, cappedByDueAt: true };
  }
  return { deadlineMs: null, cappedByDueAt: false };
}

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function optionLetter(index: number): string {
  if (index >= 0 && index < 26) {
    return String.fromCharCode(65 + index);
  }
  return String(index + 1);
}
