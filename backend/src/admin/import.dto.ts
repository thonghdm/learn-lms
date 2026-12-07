import { BadRequestException } from '@nestjs/common';
import {
  IsArray,
  ValidateIf,
  IsString,
  MaxLength,
  ArrayMaxSize,
  validate,
} from 'class-validator';
import { plainToInstance } from 'class-transformer';
export class ImportDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MaxLength(2000000)
  csv?: string;
  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(1000)
  rows?: Record<string, unknown>[];
}

export function typedImportRow(
  row: Record<string, unknown>,
  booleans: string[] = [],
  numbers: string[] = [],
  json: string[] = [],
) {
  const data = Object.fromEntries(
    Object.entries(row).filter(([, value]) => value !== ''),
  );
  for (const key of booleans) {
    if (data[key] === 'true') data[key] = true;
    if (data[key] === 'false') data[key] = false;
  }
  for (const key of numbers)
    if (typeof data[key] === 'string') data[key] = Number(data[key]);
  for (const key of json)
    if (typeof data[key] === 'string') data[key] = JSON.parse(data[key]);
  return data;
}
export const csvCell = (value: unknown) => {
  const text = String(value ?? '');
  return `"${(/^[=+@\-\t\r]/.test(text) ? "'" : '') + text.replace(/"/g, '""')}"`;
};
export function importRows(dto: ImportDto): Record<string, unknown>[] {
  if ((dto.rows === undefined) === (dto.csv === undefined))
    throw new BadRequestException('Supply either csv or rows');
  if (dto.rows) {
    if (
      dto.rows.some(
        (row) => !row || typeof row !== 'object' || Array.isArray(row),
      )
    )
      throw new BadRequestException('Each row must be an object');
    return dto.rows;
  }
  const records: string[][] = [];
  let row: string[] = [],
    cell = '',
    quoted = false;
  const csv = dto.csv.replace(/^\uFEFF/, '');
  for (let i = 0; i < csv.length; i++) {
    const char = csv[i];
    if (char === '"') {
      if (quoted && csv[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && (char === ',' || char === '\n' || char === '\r')) {
      row.push(cell);
      cell = '';
      if (char !== ',') {
        if (char === '\r' && csv[i + 1] === '\n') i++;
        if (row.some(Boolean)) records.push(row);
        row = [];
      }
    } else cell += char;
  }
  if (quoted) throw new BadRequestException('Unclosed CSV quote');
  row.push(cell);
  if (row.some(Boolean)) records.push(row);
  const headers = records.shift()?.map((key) => key.trim()) ?? [];
  if (
    !headers.length ||
    new Set(headers).size !== headers.length ||
    records.length > 1000
  )
    throw new BadRequestException('Invalid CSV headers or row count');
  return records.map((values) =>
    values.length !== headers.length
      ? { _invalid: true }
      : Object.fromEntries(headers.map((key, i) => [key, values[i]])),
  );
}
export async function validatedRow<T extends object>(
  type: new () => T,
  row: Record<string, unknown>,
): Promise<T> {
  const dto = plainToInstance(type, row);
  const errors = await validate(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  if (errors.length)
    throw new BadRequestException(
      errors
        .map((error) => Object.values(error.constraints ?? {}).join(', '))
        .join('; '),
    );
  return dto;
}
