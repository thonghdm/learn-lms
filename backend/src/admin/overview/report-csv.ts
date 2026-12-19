import { formatBusinessDateTime } from '../../common/business-timezone';
import { csvCell } from '../../organizations/training-policy';

export const REPORT_CSV_MAX_ROWS = 10_000;

const CSV_UTF8_BOM = '\ufeff';
const CSV_LINE_SEPARATOR = '\r\n';
const SUBMITTED_AT_COLUMN = 'submittedAt';
const SUBMITTED_AT_BUSINESS_COLUMN = 'submittedAtBusiness';
const CSV_ROW_LIMIT_EXCEEDED_MESSAGE = 'CSV row limit exceeded';

export type ReportCsvRow = Record<string, unknown>;

export class ReportCsvRowLimitError extends Error {
  constructor() {
    super(CSV_ROW_LIMIT_EXCEEDED_MESSAGE);
    this.name = 'ReportCsvRowLimitError';
  }
}

function resolveCsvColumns(
  rows: readonly ReportCsvRow[],
  emptyColumns: readonly string[],
): string[] {
  const baseColumns = rows.length
    ? [...new Set(rows.flatMap((row) => Object.keys(row)))]
    : [...emptyColumns];

  if (
    !baseColumns.includes(SUBMITTED_AT_COLUMN) ||
    baseColumns.includes(SUBMITTED_AT_BUSINESS_COLUMN)
  ) {
    return baseColumns;
  }

  return baseColumns.flatMap((col) =>
    col === SUBMITTED_AT_COLUMN
      ? [SUBMITTED_AT_COLUMN, SUBMITTED_AT_BUSINESS_COLUMN]
      : [col],
  );
}

function serializeCsvValue(value: unknown): string {
  return csvCell(
    value instanceof Date
      ? value.toISOString()
      : value && typeof value === 'object'
        ? JSON.stringify(value)
        : value,
  );
}

function serializeCsvCellForColumn(row: ReportCsvRow, column: string): string {
  if (
    column === SUBMITTED_AT_BUSINESS_COLUMN &&
    row.submittedAtBusiness === undefined
  ) {
    return serializeCsvValue(
      row.submittedAt instanceof Date
        ? formatBusinessDateTime(row.submittedAt)
        : '',
    );
  }
  return serializeCsvValue(row[column]);
}

export function serializeReportCsv(
  rows: readonly ReportCsvRow[],
  emptyColumns: readonly string[] = [],
): string {
  if (rows.length > REPORT_CSV_MAX_ROWS) {
    throw new ReportCsvRowLimitError();
  }

  const columns = resolveCsvColumns(rows, emptyColumns);
  const headerLine = columns.map(csvCell).join(',');
  const dataLines = rows.map((row) =>
    columns.map((column) => serializeCsvCellForColumn(row, column)).join(','),
  );

  return CSV_UTF8_BOM + [headerLine, ...dataLines].join(CSV_LINE_SEPARATOR);
}
