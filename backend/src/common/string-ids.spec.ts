import { readStringIds } from './string-ids';

describe('readStringIds', () => {
  it('returns empty array for null, undefined, and non-array values', () => {
    expect(readStringIds(null)).toEqual([]);
    expect(readStringIds(undefined)).toEqual([]);
    expect(readStringIds('user-1')).toEqual([]);
    expect(readStringIds('')).toEqual([]);
    expect(readStringIds(123)).toEqual([]);
    expect(readStringIds(true)).toEqual([]);
    expect(readStringIds({ id: 'user-1' })).toEqual([]);
  });

  it('returns empty array for empty array input', () => {
    expect(readStringIds([])).toEqual([]);
  });

  it('filters solely on typeof === string while preserving order, duplicates, empty strings, and whitespace', () => {
    const input: unknown[] = [
      'id-2',
      123,
      '',
      null,
      '   ',
      undefined,
      '  id-1  ',
      { id: 'nested' },
      ['nested-array'],
      true,
      'id-2',
      'id-3',
    ];
    const snapshot = [...input];

    const result = readStringIds(input);

    expect(result).toEqual(['id-2', '', '   ', '  id-1  ', 'id-2', 'id-3']);
    expect(input).toEqual(snapshot);
  });

  it('preserves distinct input orderings without sorting', () => {
    expect(readStringIds(['z', 'a', 'm'])).toEqual(['z', 'a', 'm']);
  });
});
