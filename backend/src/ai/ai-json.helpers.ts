import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ClassConstructor } from 'class-transformer';
export function aiObject<T extends object>(
  type: ClassConstructor<T>,
  value: unknown,
): T {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Expected object');
  const dto = plainToInstance(type, value);
  if (validateSync(dto, { whitelist: true, forbidNonWhitelisted: true }).length)
    throw new Error('Invalid generated object');
  return dto;
}
export function aiArray<T>(
  value: unknown,
  parse: (entry: unknown) => T,
  min = 1,
  max = 100,
): T[] {
  if (!Array.isArray(value) || value.length < min || value.length > max)
    throw new Error('Invalid generated array');
  return value.map(parse);
}
export function aiField(value: unknown, key: string): unknown {
  if (!value || typeof value !== 'object') throw new Error('Expected object');
  return (value as Record<string, unknown>)[key];
}
