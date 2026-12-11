export const personalityDimensions = ['EI', 'SN', 'TF', 'JP'] as const;
export type PersonalityDimension = (typeof personalityDimensions)[number];
const locales = ['vi', 'en', 'zh-TW'] as const;

type ScoringItem = {
  id: string;
  dimension: PersonalityDimension;
  trait: string;
};
type PublicationItem = ScoringItem & { prompt: unknown };
type Scores = Record<PersonalityDimension, number>;

export function validatePersonalityItems(items: readonly PublicationItem[]) {
  const errors = new Set<string>();
  if (items.length !== 28) errors.add('questionCount');
  if (new Set(items.map(({ id }) => id)).size !== items.length) {
    errors.add('duplicateQuestion');
  }
  for (const { dimension, trait, prompt } of items) {
    if (trait !== dimension[0] && trait !== dimension[1]) {
      errors.add('invalidTrait');
    }
    const translations = prompt as Record<string, unknown> | null;
    if (
      locales.some((locale) => {
        const value = translations?.[locale];
        return typeof value !== 'string' || !value.trim();
      })
    ) {
      errors.add('missingTranslation');
    }
  }
  for (const dimension of personalityDimensions) {
    const group = items.filter((item) => item.dimension === dimension);
    if (group.length !== 7) errors.add('dimensionCount');
    const positive = group.filter((item) => item.trait === dimension[0]).length;
    const negative = group.filter((item) => item.trait === dimension[1]).length;
    if (
      Math.min(positive, negative) !== 3 ||
      Math.max(positive, negative) !== 4
    ) {
      errors.add('traitBalance');
    }
  }
  return [...errors];
}

export function scorePersonality(
  items: readonly ScoringItem[],
  answers: ReadonlyMap<string, number>,
  scoringVersion = 1,
) {
  if (scoringVersion !== 1) throw new Error('Unsupported scoring version');
  if (
    items.length !== 28 ||
    answers.size !== items.length ||
    new Set(items.map(({ id }) => id)).size !== items.length ||
    personalityDimensions.some(
      (dimension) =>
        items.filter((item) => item.dimension === dimension).length !== 7,
    )
  ) {
    throw new Error('Expected answers for all 28 distinct version items');
  }
  const scores: Scores = { EI: 0, SN: 0, TF: 0, JP: 0 };
  for (const { id, dimension, trait } of items) {
    const answer = answers.get(id);
    if (
      answer === undefined ||
      !Number.isInteger(answer) ||
      answer < -3 ||
      answer > 3
    ) {
      throw new Error('Invalid response for version item');
    }
    if (trait !== dimension[0] && trait !== dimension[1]) {
      throw new Error('Invalid scoring polarity');
    }
    scores[dimension] += trait === dimension[0] ? answer : -answer;
  }
  const personalityType = personalityDimensions
    .map((dimension) => {
      const score = scores[dimension];
      if (score === 0) return 'X';
      return dimension[score > 0 ? 0 : 1];
    })
    .join('');
  return { personalityType, scores };
}

export function personalityPercentages(score: number, questionCount = 7) {
  const maxScore = questionCount * 3;
  const positive = ((score + maxScore) / (2 * maxScore)) * 100;
  return { positive, negative: 100 - positive };
}
