import type {
  SurveyQuestionItem,
  SurveyQuestionType,
} from "@/types/admin-settings";
export type SurveyDraftQuestion = SurveyQuestionItem & { id: string };
export type SurveyPreset = "afterCourse" | "instructor" | "quick";
export const SURVEY_EDITOR_TYPES = [
  "RATING",
  "SCALE",
  "SINGLE_CHOICE",
  "MULTIPLE_CHOICE",
  "TEXT",
] as const;
export const choiceQuestion = (type: SurveyQuestionType) =>
  ["CHOICE", "SINGLE_CHOICE", "MULTIPLE_CHOICE"].includes(type);

export function normalizeSurveyQuestions(raw: unknown): SurveyDraftQuestion[] {
  if (!Array.isArray(raw)) return [];
  const ids = new Set<string>();
  return raw.slice(0, 100).map((value) => {
    const item =
      value && typeof value === "object"
        ? (value as Record<string, unknown>)
        : {};
    const id =
      typeof item.id === "string" && item.id && !ids.has(item.id)
        ? item.id
        : crypto.randomUUID();
    ids.add(id);
    const original =
      item.type === "CHOICE"
        ? "SINGLE_CHOICE"
        : item.type === "NPS"
          ? "SCALE"
          : item.type;
    const type = SURVEY_EDITOR_TYPES.includes(
      original as (typeof SURVEY_EDITOR_TYPES)[number],
    )
      ? (original as SurveyQuestionType)
      : "RATING";
    return {
      ...item,
      id,
      prompt: typeof item.prompt === "string" ? item.prompt : "",
      type,
      required: item.required !== false,
      options: Array.isArray(item.options)
        ? item.options.filter(
            (option): option is string => typeof option === "string",
          )
        : [],
    };
  });
}

export function surveyStarter(
  type: SurveyPreset,
  prompts: Record<SurveyPreset, string[]>,
  options: string[],
): SurveyDraftQuestion[] {
  const types: Record<SurveyPreset, SurveyQuestionType[]> = {
    afterCourse: ["RATING", "SCALE", "RATING", "SINGLE_CHOICE", "TEXT"],
    instructor: ["RATING", "RATING", "SCALE", "TEXT"],
    quick: ["RATING", "TEXT"],
  };
  return prompts[type].map((prompt, index) => ({
    id: crypto.randomUUID(),
    prompt,
    type: types[type][index],
    required: types[type][index] !== "TEXT",
    ...(choiceQuestion(types[type][index]) ? { options: [...options] } : {}),
  }));
}

export function validSurveyQuestions(questions: SurveyDraftQuestion[]) {
  return (
    questions.length > 0 &&
    questions.length <= 100 &&
    questions.every((question) => {
      if (!question.prompt.trim()) return false;
      if (!choiceQuestion(question.type)) return true;
      const options = question.options?.map((option) => option.trim()) ?? [];
      return (
        options.length >= 2 &&
        options.length <= 20 &&
        options.every(Boolean) &&
        new Set(options.map((option) => option.toLowerCase())).size ===
          options.length
      );
    })
  );
}
