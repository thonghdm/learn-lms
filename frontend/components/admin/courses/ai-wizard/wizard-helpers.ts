import { isAxiosError } from "axios";
import { enterpriseError } from "@/lib/admin-enterprise";
import type { Messages } from "@/lib/i18n/types";
import type {
  DraftGeneratedChapter,
  DraftOutlineChapter,
} from "@/types/admin-ai-wizard";

let fallbackCounter = 0;

export function newClientId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  fallbackCounter += 1;
  return `wizard-${Date.now()}-${fallbackCounter}`;
}

export function clampInt(
  raw: string,
  min: number,
  max: number,
  fallback: number,
): number {
  const parsed = Number.parseInt(raw, 10);
  if (Number.isNaN(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function wizardError(error: unknown, t: Messages): string {
  if (isAxiosError(error)) {
    const status = error.response?.status;
    if (status === 503) return t.aiWizard.errors.aiUnavailable;
    if (status === 429) return t.aiWizard.errors.rateLimited;
    if (status && status >= 500) return t.aiWizard.errors.generationFailed;
  }
  return enterpriseError(error, t);
}

export function syncChaptersFromOutline(
  outline: DraftOutlineChapter[],
  existing: DraftGeneratedChapter[],
): DraftGeneratedChapter[] {
  const byId = new Map(existing.map((chapter) => [chapter.clientId, chapter]));
  return outline.map((item) => {
    const prev = byId.get(item.clientId);
    if (prev) {
      return {
        ...prev,
        title: item.title,
        description: prev.description || item.summary,
        minReadMinutes: prev.minReadMinutes || item.estimatedMinutes || 5,
      };
    }
    return {
      clientId: item.clientId,
      title: item.title,
      description: item.summary,
      content: "",
      minReadMinutes: Math.max(1, item.estimatedMinutes || 5),
      glossaryJson: [],
    };
  });
}
