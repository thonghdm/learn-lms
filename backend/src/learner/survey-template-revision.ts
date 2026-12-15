import { createHash } from 'node:crypto';

export type NormalizedSurveyQuestionType =
  | 'RATING'
  | 'SCALE'
  | 'SINGLE_CHOICE'
  | 'MULTIPLE_CHOICE'
  | 'TEXT';

export interface NormalizedSurveyQuestion {
  id: string;
  prompt: string;
  type: NormalizedSurveyQuestionType;
  required: boolean;
  options: string[];
}

export interface StoredSurveyAnswer {
  questionId: string;
  prompt: string;
  type: NormalizedSurveyQuestionType;
  value: string | number | string[];
}

const VALID_TYPES: ReadonlySet<string> = new Set([
  'RATING',
  'SCALE',
  'SINGLE_CHOICE',
  'MULTIPLE_CHOICE',
  'TEXT',
]);

export function normalizeSurveyQuestions(
  raw: unknown,
): NormalizedSurveyQuestion[] {
  if (!Array.isArray(raw)) return [];
  const seenIds = new Set<string>();
  return raw.slice(0, 100).map((value, index) => {
    const item =
      value && typeof value === 'object'
        ? (value as Record<string, unknown>)
        : {};
    const baseId =
      typeof item.id === 'string' && item.id.trim()
        ? item.id.trim()
        : `q-${index + 1}`;
    const id = seenIds.has(baseId) ? `${baseId}-${index + 1}` : baseId;
    seenIds.add(id);

    const mappedType =
      item.type === 'CHOICE'
        ? 'SINGLE_CHOICE'
        : item.type === 'NPS'
          ? 'SCALE'
          : item.type;
    const type: NormalizedSurveyQuestionType =
      typeof mappedType === 'string' && VALID_TYPES.has(mappedType)
        ? (mappedType as NormalizedSurveyQuestionType)
        : 'RATING';

    return {
      id,
      prompt: typeof item.prompt === 'string' ? item.prompt : '',
      type,
      required: item.required !== false,
      options: Array.isArray(item.options)
        ? item.options.filter(
            (option): option is string => typeof option === 'string',
          )
        : [],
    };
  });
}

export function normalizeStoredAnswers(raw: unknown): StoredSurveyAnswer[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === 'object' && !Array.isArray(item),
    )
    .filter(
      (item) =>
        typeof item.questionId === 'string' &&
        typeof item.prompt === 'string' &&
        typeof item.type === 'string' &&
        item.value !== undefined,
    )
    .map((item) => ({
      questionId: item.questionId as string,
      prompt: item.prompt as string,
      type: item.type as NormalizedSurveyQuestionType,
      value: item.value as string | number | string[],
    }));
}

function canonicalizeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalizeValue);
  }
  if (value && typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const entry = (value as Record<string, unknown>)[key];
      if (entry !== undefined) {
        sorted[key] = canonicalizeValue(entry);
      }
    }
    return sorted;
  }
  return value;
}

export function computeSurveyTemplateRevision(rawQuestions: unknown): string {
  if (!Array.isArray(rawQuestions)) {
    return createHash('sha256').update('[]').digest('hex').slice(0, 32);
  }
  const seenIds = new Set<string>();
  const canonical = rawQuestions.slice(0, 100).map((value, index) => {
    const item =
      value && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {};
    const baseId =
      typeof item.id === 'string' && item.id.trim()
        ? item.id.trim()
        : `q-${index + 1}`;
    const id = seenIds.has(baseId) ? `${baseId}-${index + 1}` : baseId;
    seenIds.add(id);

    const mappedType =
      item.type === 'CHOICE'
        ? 'SINGLE_CHOICE'
        : item.type === 'NPS'
          ? 'SCALE'
          : item.type;
    const type: NormalizedSurveyQuestionType =
      typeof mappedType === 'string' && VALID_TYPES.has(mappedType)
        ? (mappedType as NormalizedSurveyQuestionType)
        : 'RATING';

    const extras: Record<string, unknown> = {};
    for (const key of Object.keys(item).sort()) {
      if (
        key === 'id' ||
        key === 'prompt' ||
        key === 'type' ||
        key === 'required' ||
        key === 'options'
      ) {
        continue;
      }
      if (item[key] !== undefined) {
        extras[key] = canonicalizeValue(item[key]);
      }
    }

    return {
      id,
      prompt: typeof item.prompt === 'string' ? item.prompt : '',
      type,
      required: item.required !== false,
      options: Array.isArray(item.options)
        ? item.options.filter(
            (option): option is string => typeof option === 'string',
          )
        : [],
      extras,
    };
  });

  return createHash('sha256')
    .update(JSON.stringify(canonical))
    .digest('hex')
    .slice(0, 32);
}
