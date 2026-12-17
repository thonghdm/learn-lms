import { BadRequestException } from '@nestjs/common';

export const BUSINESS_TIMEZONE = 'Asia/Ho_Chi_Minh';
export const BUSINESS_UTC_OFFSET_MS = 7 * 60 * 60 * 1000;

export function parseBusinessDateString(
  raw: string,
  field: 'startDate' | 'endDate',
): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new BadRequestException(`Invalid ${field}`);
  }
  return { year, month, day };
}

export function businessDateStartUtc(
  year: number,
  month: number,
  day: number,
): Date {
  return new Date(
    Date.UTC(year, month - 1, day, 0, 0, 0, 0) - BUSINESS_UTC_OFFSET_MS,
  );
}

export function businessDateNextDayStartUtc(
  year: number,
  month: number,
  day: number,
): Date {
  return new Date(
    Date.UTC(year, month - 1, day + 1, 0, 0, 0, 0) - BUSINESS_UTC_OFFSET_MS,
  );
}

export function parseBusinessDateRange(
  startDate?: string,
  endDate?: string,
): { gte?: Date; lt?: Date; lte?: Date } {
  let gte: Date | undefined;
  let lt: Date | undefined;
  let lte: Date | undefined;

  if (startDate) {
    const calendar = parseBusinessDateString(startDate, 'startDate');
    if (calendar) {
      gte = businessDateStartUtc(calendar.year, calendar.month, calendar.day);
    } else {
      const parsed = new Date(startDate);
      if (Number.isNaN(parsed.getTime())) {
        throw new BadRequestException('Invalid startDate');
      }
      gte = parsed;
    }
  }

  if (endDate) {
    const calendar = parseBusinessDateString(endDate, 'endDate');
    if (calendar) {
      lt = businessDateNextDayStartUtc(
        calendar.year,
        calendar.month,
        calendar.day,
      );
    } else {
      const parsed = new Date(endDate);
      if (Number.isNaN(parsed.getTime())) {
        throw new BadRequestException('Invalid endDate');
      }
      lte = parsed;
    }
  }

  if (gte && lt && gte >= lt) {
    throw new BadRequestException('Invalid date range');
  }
  if (gte && lte && gte > lte) {
    throw new BadRequestException('Invalid date range');
  }

  return { gte, lt, lte };
}

export function parseBusinessEffectiveDate(
  raw: string,
  field = 'leaveDate',
): Date {
  const calendar = parseBusinessDateString(raw, field as 'startDate' | 'endDate');
  if (calendar) {
    return businessDateStartUtc(calendar.year, calendar.month, calendar.day);
  }
  const hasOffset = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw);
  const parsed = new Date(hasOffset ? raw : `${raw}+07:00`);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestException(`Invalid ${field}`);
  }
  return parsed;
}

export function formatBusinessDateKey(date: Date): string {
  return new Date(date.getTime() + BUSINESS_UTC_OFFSET_MS)
    .toISOString()
    .slice(0, 10);
}

export function formatBusinessDateTime(date: Date): string {
  const shifted = new Date(date.getTime() + BUSINESS_UTC_OFFSET_MS);
  return `${shifted.toISOString().slice(0, 19)}+07:00`;
}

export function businessPeriodKeys(
  period: 'day' | 'week' | 'month',
  count: number,
  reference: Date,
): string[] {
  const shifted = new Date(reference.getTime() + BUSINESS_UTC_OFFSET_MS);
  const current = new Date(
    Date.UTC(
      shifted.getUTCFullYear(),
      shifted.getUTCMonth(),
      shifted.getUTCDate(),
    ),
  );
  if (period === 'week') {
    current.setUTCDate(current.getUTCDate() - ((current.getUTCDay() + 6) % 7));
  }
  if (period === 'month') {
    current.setUTCDate(1);
  }
  return Array.from({ length: count }, (_, index) => {
    const bucket = new Date(current);
    if (period === 'day') {
      bucket.setUTCDate(bucket.getUTCDate() - count + 1 + index);
    } else if (period === 'week') {
      bucket.setUTCDate(bucket.getUTCDate() - (count - 1 - index) * 7);
    } else {
      bucket.setUTCMonth(bucket.getUTCMonth() - count + 1 + index);
    }
    return bucket.toISOString().slice(0, 10);
  });
}
