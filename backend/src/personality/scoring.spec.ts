import {
  personalityPercentages,
  scorePersonality,
  validatePersonalityItems,
} from './scoring';

const axes = ['EI', 'SN', 'TF', 'JP'] as const;
const items = axes.flatMap((dimension) =>
  Array.from({ length: 7 }, (_, i) => ({
    id: dimension + i,
    dimension,
    trait: dimension[i % 2],
    prompt: { vi: 'Câu hỏi', en: 'Statement', 'zh-TW': '敘述' },
  })),
);

function answersFor(code: string) {
  return new Map(
    items.map(({ id, dimension, trait }) => [
      id,
      code[axes.indexOf(dimension)] === 'X'
        ? 0
        : trait === code[axes.indexOf(dimension)]
          ? 3
          : -3,
    ]),
  );
}

describe('personality scoring v1', () => {
  it('scores every standard type with alternating item polarity', () => {
    for (const e of 'EI')
      for (const s of 'SN')
        for (const t of 'TF')
          for (const j of 'JP') {
            const code = e + s + t + j;
            expect(
              scorePersonality(items, answersFor(code)).personalityType,
            ).toBe(code);
          }
  });

  it.each([
    [-3, 3, 'ISXX'],
    [-2, 2, 'ISXX'],
    [-1, 1, 'ISXX'],
    [0, 0, 'XXXX'],
    [1, -1, 'ENXX'],
    [2, -2, 'ENXX'],
    [3, -3, 'ENXX'],
  ] as const)('scores both polarities for %i', (value, inverse, type) => {
    const answers = answersFor('XXXX').set('EI0', value).set('SN1', value);
    const result = scorePersonality(items, answers);
    expect(result.scores).toEqual({ EI: value, SN: inverse, TF: 0, JP: 0 });
    expect(result.personalityType).toBe(type);
  });

  it('preserves neutral and tied axes', () => {
    expect(scorePersonality(items, answersFor('XXXX'))).toEqual({
      personalityType: 'XXXX',
      scores: { EI: 0, SN: 0, TF: 0, JP: 0 },
    });
    expect(scorePersonality(items, answersFor('INXJ')).personalityType).toBe(
      'INXJ',
    );
  });

  it('preserves extremes and ignores presentation order', () => {
    expect(
      scorePersonality([...items].reverse(), answersFor('ISTJ')).scores,
    ).toEqual({
      EI: -21,
      SN: 21,
      TF: 21,
      JP: 21,
    });
  });

  it('calculates complementary percentages before display rounding', () => {
    const { positive, negative } = personalityPercentages(-9);
    expect(positive).toBeCloseTo(28.571428);
    expect(negative).toBeCloseTo(71.428572);
    expect(positive + negative).toBe(100);
  });

  it.each([-4, 4, 0.5, NaN])('rejects invalid score %p', (value) => {
    expect(() =>
      scorePersonality(items, answersFor('ESTJ').set('EI0', value)),
    ).toThrow();
  });

  it('requires exactly the item IDs of the version', () => {
    const answers = answersFor('ESTJ');
    answers.delete('EI0');
    answers.set('other-version', 0);
    expect(() => scorePersonality(items, answers)).toThrow();
  });

  it('validates all locales, distinct IDs, balance and dimension/trait compatibility', () => {
    expect(validatePersonalityItems(items)).toEqual([]);
    expect(validatePersonalityItems(items.slice(1))).toContain('questionCount');
    expect(validatePersonalityItems([...items.slice(1), items[1]])).toContain(
      'duplicateQuestion',
    );
    expect(
      validatePersonalityItems(
        items.map((item, i) =>
          i === 1
            ? { ...item, trait: 'E', prompt: { ...item.prompt, en: ' ' } }
            : item,
        ),
      ),
    ).toEqual(expect.arrayContaining(['missingTranslation', 'traitBalance']));
    expect(
      validatePersonalityItems([
        { ...items[0], trait: 'J' },
        ...items.slice(1),
      ]),
    ).toContain('invalidTrait');
  });
});
