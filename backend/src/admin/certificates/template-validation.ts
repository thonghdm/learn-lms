import { BadRequestException } from '@nestjs/common';
import { displayUrl } from '../settings/settings.dto';

const object = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);
function invalid(): never {
  throw new BadRequestException(
    'Invalid certificate layout or survey questions',
  );
}
const fields = [
  'studentName',
  'employeeCode',
  'orgUnitName',
  'courseTitle',
  'courseHours',
  'issuedDate',
  'expiryDate',
  'certificateCode',
];

export function validateCertificateConfig(config?: Record<string, unknown>) {
  if (!config) return;
  if (
    config.validityMonths !== undefined &&
    config.validityMonths !== null &&
    (!Number.isInteger(config.validityMonths) ||
      Number(config.validityMonths) < 1 ||
      Number(config.validityMonths) > 1200)
  )
    invalid();
  if (config.elements === undefined) return; // Legacy open JSON remains supported.
  if (!Array.isArray(config.elements) || config.elements.length > 100)
    invalid();
  const ids = new Set<string>();
  for (const entry of config.elements as unknown[]) {
    if (
      !object(entry) ||
      typeof entry.id !== 'string' ||
      !entry.id ||
      ids.has(entry.id)
    )
      invalid();
    ids.add(entry.id as string);
    if (!['field', 'text', 'image'].includes(String(entry.type))) invalid();
    if (entry.type === 'field' && !fields.includes(String(entry.field)))
      invalid();
    if (
      entry.type === 'image' &&
      (typeof entry.url !== 'string' || !displayUrl.test(entry.url))
    )
      invalid();
    if (
      entry.text !== undefined &&
      (typeof entry.text !== 'string' || entry.text.length > 2000)
    )
      invalid();
    for (const [key, min, max] of [
      ['x', 0, 100],
      ['y', 0, 100],
      ['width', 0.2, 100],
      ['height', 0.2, 100],
      ['rotation', -360, 360],
      ['fontSize', 8, 200],
      ['opacity', 0, 100],
    ] as const) {
      if (
        entry[key] !== undefined &&
        (typeof entry[key] !== 'number' ||
          !Number.isFinite(entry[key]) ||
          entry[key] < min ||
          entry[key] > max)
      )
        invalid();
    }
    if (
      entry.color !== undefined &&
      (typeof entry.color !== 'string' ||
        !/^#[\da-f]{6}(?:[\da-f]{2})?$/i.test(entry.color))
    )
      invalid();
    if (
      entry.fontFamily !== undefined &&
      !['sans', 'serif', 'mono'].includes(String(entry.fontFamily))
    )
      invalid();
    if (
      entry.align !== undefined &&
      !['left', 'center', 'right'].includes(String(entry.align))
    )
      invalid();
    for (const key of ['bold', 'italic', 'hidden', 'locked', 'keepAspect'])
      if (entry[key] !== undefined && typeof entry[key] !== 'boolean')
        invalid();
  }
}

export function validateSurveyQuestions(questions?: unknown[]) {
  if (!questions) return;
  if (questions.length > 100) invalid();
  const ids = new Set<string>();
  for (const entry of questions) {
    if (!object(entry)) invalid();
    if (entry.id !== undefined) {
      const trimmedId = typeof entry.id === 'string' ? entry.id.trim() : '';
      if (!trimmedId || ids.has(trimmedId)) invalid();
      ids.add(trimmedId);
    }
    if (
      entry.type !== undefined &&
      ![
        'RATING',
        'TEXT',
        'CHOICE',
        'SINGLE_CHOICE',
        'MULTIPLE_CHOICE',
        'SCALE',
        'NPS',
      ].includes(String(entry.type))
    )
      invalid();
    if (
      entry.prompt !== undefined &&
      (typeof entry.prompt !== 'string' || entry.prompt.length > 2000)
    )
      invalid();
    if (entry.required !== undefined && typeof entry.required !== 'boolean')
      invalid();
    if (
      ['CHOICE', 'SINGLE_CHOICE', 'MULTIPLE_CHOICE'].includes(
        String(entry.type),
      ) &&
      (!Array.isArray(entry.options) || entry.options.length < 2)
    )
      invalid();
    if (entry.options !== undefined) {
      if (
        !Array.isArray(entry.options) ||
        entry.options.length > 20 ||
        entry.options.some(
          (value) =>
            typeof value !== 'string' || !value.trim() || value.length > 200,
        )
      )
        invalid();
      const options = entry.options as string[];
      if (
        new Set(options.map((value) => value.trim().toLowerCase())).size !==
        options.length
      )
        invalid();
    }
  }
}
