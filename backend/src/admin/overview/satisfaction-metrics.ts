type NpsCategory = 'PROMOTER' | 'PASSIVE' | 'DETRACTOR';

const SCALE_PROMOTER_MIN = 9;
const SCALE_PASSIVE_MIN = 7;
const RATING_PROMOTER_MIN = 5;
const RATING_PASSIVE = 4;

export const scaleNpsCategory = (value: number): NpsCategory =>
  value >= SCALE_PROMOTER_MIN
    ? 'PROMOTER'
    : value >= SCALE_PASSIVE_MIN
      ? 'PASSIVE'
      : 'DETRACTOR';

export const ratingNpsCategory = (rating: number): NpsCategory =>
  rating >= RATING_PROMOTER_MIN
    ? 'PROMOTER'
    : rating === RATING_PASSIVE
      ? 'PASSIVE'
      : 'DETRACTOR';

export const scaleValue = (answers: unknown): number | null => {
  if (!Array.isArray(answers)) return null;
  for (const a of answers as Record<string, unknown>[]) {
    if (a?.type !== 'SCALE') continue;
    if (typeof a.value === 'number' && Number.isFinite(a.value)) {
      return a.value;
    }
    if (typeof a.value === 'string' && /^-?[0-9]+$/.test(a.value.trim())) {
      const parsed = Number(a.value.trim());
      if (Number.isSafeInteger(parsed)) return parsed;
    }
  }
  return null;
};

type SatisfactionRow = {
  rating?: number | null;
  npsCategory?: string | null;
};

export function satisfactionSummary(rows: readonly SatisfactionRow[]) {
  const rated = rows.filter((r) => typeof r.rating === 'number');
  const categories = rows
    .map((r) => r.npsCategory)
    .filter((c): c is string => typeof c === 'string');
  const count = (c: NpsCategory) => categories.filter((x) => x === c).length;
  return {
    averageRating: rated.length
      ? Math.round(
          (rated.reduce((n, r) => n + Number(r.rating), 0) / rated.length) *
            100,
        ) / 100
      : 0,
    npsScore: categories.length
      ? Math.round(
          ((count('PROMOTER') - count('DETRACTOR')) / categories.length) * 100,
        )
      : 0,
    totalResponses: rows.length,
  };
}
