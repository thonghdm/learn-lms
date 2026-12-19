import { BadRequestException } from '@nestjs/common';
import {
  BUSINESS_TIMEZONE,
  businessDateNextDayStartUtc,
  businessDateStartUtc,
  businessPeriodKeys,
  formatBusinessDateKey,
  formatBusinessDateTime,
  parseBusinessDateRange,
  parseBusinessEffectiveDate,
} from './business-timezone';

describe('business-timezone', () => {
  it('exposes Asia/Ho_Chi_Minh as BUSINESS_TIMEZONE', () => {
    expect(BUSINESS_TIMEZONE).toBe('Asia/Ho_Chi_Minh');
  });

  it('maps 16:59:59.999Z and 17:00:00.000Z across Vietnam business-day, month, and year boundaries', () => {
    expect(formatBusinessDateKey(new Date('2026-12-15T16:59:59.999Z'))).toBe(
      '2026-12-15',
    );
    expect(formatBusinessDateKey(new Date('2026-12-15T17:00:00.000Z'))).toBe(
      '2026-12-16',
    );

    expect(formatBusinessDateKey(new Date('2026-11-30T16:59:59.999Z'))).toBe(
      '2026-11-30',
    );
    expect(formatBusinessDateKey(new Date('2026-11-30T17:00:00.000Z'))).toBe(
      '2026-12-01',
    );

    expect(formatBusinessDateKey(new Date('2025-12-31T16:59:59.999Z'))).toBe(
      '2025-12-31',
    );
    expect(formatBusinessDateKey(new Date('2025-12-31T17:00:00.000Z'))).toBe(
      '2026-01-01',
    );
  });

  it('formats CSV business timestamps with +07:00 offset', () => {
    expect(formatBusinessDateTime(new Date('2026-12-15T16:59:59.999Z'))).toBe(
      '2026-12-15T23:59:59+07:00',
    );
    expect(formatBusinessDateTime(new Date('2026-12-15T17:00:00.000Z'))).toBe(
      '2026-12-16T00:00:00+07:00',
    );
    expect(formatBusinessDateTime(new Date('2026-12-31T17:00:00.000Z'))).toBe(
      '2027-01-01T00:00:00+07:00',
    );
  });

  it('computes inclusive start and exclusive end UTC bounds for business dates', () => {
    expect(businessDateStartUtc(2026, 12, 16).toISOString()).toBe(
      '2026-12-15T17:00:00.000Z',
    );
    expect(businessDateNextDayStartUtc(2026, 12, 16).toISOString()).toBe(
      '2026-12-16T17:00:00.000Z',
    );

    const range = parseBusinessDateRange('2026-12-16', '2026-12-16');
    expect(range.gte?.toISOString()).toBe('2026-12-15T17:00:00.000Z');
    expect(range.lt?.toISOString()).toBe('2026-12-16T17:00:00.000Z');
    expect(range.lte).toBeUndefined();
  });

  it('rejects invalid calendar dates and reversed ranges', () => {
    expect(() => parseBusinessDateRange('2026-02-31', undefined)).toThrow(
      BadRequestException,
    );
    expect(() => parseBusinessDateRange('2026-12-17', '2026-12-16')).toThrow(
      BadRequestException,
    );
  });

  it('parses effective dates at 00:00 Asia/Ho_Chi_Minh', () => {
    expect(parseBusinessEffectiveDate('2026-12-20').toISOString()).toBe(
      '2026-12-19T17:00:00.000Z',
    );
  });

  it('computes day, week, and month period keys in Asia/Ho_Chi_Minh', () => {
    const ref = new Date('2026-12-31T17:00:00.000Z');
    expect(businessPeriodKeys('day', 2, ref)).toEqual([
      '2026-12-31',
      '2027-01-01',
    ]);
    expect(businessPeriodKeys('month', 2, ref)).toEqual([
      '2026-12-01',
      '2027-01-01',
    ]);
  });
});
