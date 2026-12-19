import {
  ratingNpsCategory,
  satisfactionSummary,
  scaleNpsCategory,
  scaleValue,
} from './satisfaction-metrics';

const scale = (value: unknown) => ({ type: 'SCALE', value });

describe('satisfaction metrics', () => {
  it('skips malformed answers and stops at the first valid SCALE', () => {
    expect(scaleValue(undefined)).toBeNull();
    expect(scaleValue(scale(9))).toBeNull();
    expect(scaleValue([])).toBeNull();
    const invalid = [
      null,
      {},
      { type: 'TEXT', value: 10 },
      ...[
        null,
        true,
        NaN,
        Infinity,
        -Infinity,
        '',
        '+7',
        '7.5',
        '9e0',
        '9007199254740992',
      ].map(scale),
    ];
    expect(scaleValue(invalid)).toBeNull();
    expect(scaleValue([...invalid, scale(' -2 '), scale(9)])).toBe(-2);
    expect(scaleValue([scale(0), scale(8)])).toBe(0);
    expect(scaleValue([scale(' 0 '), scale(8)])).toBe(0);
    expect(scaleValue([scale(7.5)])).toBe(7.5);
    expect(scaleValue([scale(9007199254740992)])).toBe(9007199254740992);
  });

  it.each([
    [6, 'DETRACTOR'],
    [6.99, 'DETRACTOR'],
    [7, 'PASSIVE'],
    [8, 'PASSIVE'],
    [8.99, 'PASSIVE'],
    [9, 'PROMOTER'],
  ] as const)('classifies SCALE %s as %s', (value, expected) => {
    expect(scaleNpsCategory(value)).toBe(expected);
  });

  it.each([
    [0, 'DETRACTOR'],
    [3, 'DETRACTOR'],
    [4, 'PASSIVE'],
    [4.5, 'DETRACTOR'],
    [5, 'PROMOTER'],
    [6, 'PROMOTER'],
  ] as const)('classifies rating %s as %s', (value, expected) => {
    expect(ratingNpsCategory(value)).toBe(expected);
  });

  it('counts unanswered rows without adding them to either denominator', () => {
    expect(satisfactionSummary([])).toEqual({
      averageRating: 0,
      npsScore: 0,
      totalResponses: 0,
    });
    expect(
      satisfactionSummary([{}, { rating: null, npsCategory: null }]),
    ).toEqual({
      averageRating: 0,
      npsScore: 0,
      totalResponses: 2,
    });
  });

  it('counts zero ratings and every string category with independent rounding', () => {
    const rows = [
      { rating: 0, npsCategory: 'OTHER' },
      { rating: 4, npsCategory: 'PASSIVE' },
      { rating: 4, npsCategory: 'DETRACTOR' },
    ];
    expect(satisfactionSummary(rows)).toEqual({
      averageRating: 2.67,
      npsScore: -33,
      totalResponses: 3,
    });
  });

  it('retains duplicate responses and rounds negative halves towards positive infinity', () => {
    const passive = { rating: 4, npsCategory: 'PASSIVE' };
    const rows = [
      ...Array(7).fill(passive),
      { npsCategory: 'DETRACTOR' },
      { rating: 5 },
    ];
    const expected = { averageRating: 4.13, npsScore: -12, totalResponses: 9 };
    expect(satisfactionSummary(rows)).toEqual(expected);
    expect(satisfactionSummary(rows)).toEqual(expected);
  });
});
