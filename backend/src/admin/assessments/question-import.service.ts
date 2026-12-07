import { BadRequestException, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Db, RbacService } from '../../rbac/rbac.service';
import { PrismaService } from '../../prisma/prisma.service';
import { aiObject } from '../../ai/ai-json.helpers';
import { CreateQuestionDto, ImportQuestionsDto } from './question.dto';
import { normalizePrompt, validateQuestion } from './question.helpers';

const headers = [
  'type',
  'prompt',
  'optionA',
  'optionB',
  'optionC',
  'optionD',
  'correctAnswers',
  'explanation',
  'language',
  'tags',
];
export const questionTemplate =
  '\ufeff' +
  headers.join(',') +
  '\r\nSINGLE_CHOICE,Which number is even?,1,2,3,4.5,B,,en,\r\n';

function parseCsv(input: string) {
  if (Buffer.byteLength(input, 'utf8') > 10 * 1024 * 1024)
    throw new BadRequestException('CSV exceeds 10 MB');
  const rows: { cells: string[]; rowNumber: number }[] = [];
  let cells: string[] = [],
    field = '',
    quoted = false,
    closed = false,
    line = 1,
    rowNumber = 1;
  const endField = () => {
    cells.push(field.trim());
    field = '';
    closed = false;
  };
  const endRow = () => {
    endField();
    if (cells.some(Boolean)) rows.push({ cells, rowNumber });
    if (rows.length > 2001)
      throw new BadRequestException('CSV exceeds 2,000 data rows');
    cells = [];
  };
  const csv = input.replace(/^\ufeff/, '');
  for (let i = 0; i < csv.length; i++) {
    const c = csv[i];
    if (quoted) {
      if (c === '"' && csv[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
        closed = true;
      } else {
        field += c;
        if (c === '\n' || (c === '\r' && csv[i + 1] !== '\n')) line++;
      }
    } else if (c === ',') endField();
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && csv[i + 1] === '\n') i++;
      endRow();
      rowNumber = ++line;
    } else if (c === '"' && !field && !closed) quoted = true;
    else if (c === '"' || (closed && !/\s/.test(c)))
      throw new BadRequestException('Invalid CSV quoting at row ' + line);
    else if (!closed) field += c;
  }
  if (quoted)
    throw new BadRequestException('Unclosed CSV quote at row ' + rowNumber);
  endRow();
  return rows;
}

function prepareCsv(csv: string) {
  const [header, ...records] = parseCsv(csv);
  const keys = header?.cells.map((c) => c.toLowerCase()) ?? [];
  if (
    new Set(keys).size !== keys.length ||
    !['type', 'prompt', 'optiona', 'optionb', 'correctanswers'].every((k) =>
      keys.includes(k),
    )
  ) {
    throw new BadRequestException('Missing or repeated CSV headers');
  }
  return { keys, records };
}

@Injectable()
export class QuestionImportService {
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
  ) {}
  preview(dto: ImportQuestionsDto) {
    return this.analyze(this.db, prepareCsv(dto.csv));
  }
  commit(actorId: string, dto: ImportQuestionsDto) {
    const csv = prepareCsv(dto.csv);
    const skipDuplicates = dto.skipDuplicates !== false;
    return this.rbac.mutate(async (db) => {
      const result = await this.analyze(db, csv);
      const accepted = result.rows.flatMap((row) =>
        row.valid && row.data && (!skipDuplicates || !row.duplicate)
          ? [{ id: randomUUID(), ...row.data }]
          : [],
      );
      if (accepted.length) {
        await db.question.createMany({
          data: accepted.map((q) => ({
            id: q.id,
            type: q.type,
            prompt: q.prompt,
            optionsJson: q.options,
            correctIndicesJson: q.correctIndices,
            explanation: q.explanation,
            language: q.language,
            createdById: actorId,
          })),
        });
        const links = accepted.flatMap((q) =>
          (q.tagIds ?? []).map((tagId) => ({ questionId: q.id, tagId })),
        );
        if (links.length) await db.questionTag.createMany({ data: links });
      }
      const duplicates = result.rows.filter(
        (row) => row.valid && row.duplicate,
      ).length;
      return {
        imported: accepted.length,
        skippedDuplicates: skipDuplicates ? duplicates : 0,
        failed: result.errorCount,
      };
    });
  }
  private async analyze(
    db: Db,
    { keys, records }: ReturnType<typeof prepareCsv>,
  ) {
    const [existing, tags] = await Promise.all([
      db.question.findMany({ select: { prompt: true } }),
      db.tag.findMany({ select: { id: true, nameI18n: true } }),
    ]);
    const seen = new Set(existing.map((q) => normalizePrompt(q.prompt)));
    const tagIds = new Map<string, string>();
    for (const tag of tags) {
      tagIds.set(tag.id, tag.id);
      for (const name of Object.values(tag.nameI18n ?? {}))
        if (typeof name === 'string') tagIds.set(normalizePrompt(name), tag.id);
    }
    const rows = records.map(({ cells, rowNumber }) => {
      const errors: string[] = [];
      const get = (key: string) => cells[keys.indexOf(key.toLowerCase())] ?? '';
      const prompt = get('prompt'),
        normalized = normalizePrompt(prompt),
        duplicate = !!normalized && seen.has(normalized);
      const options = ['A', 'B', 'C', 'D'].map((letter) =>
        get('option' + letter),
      );
      const choices = options.filter(Boolean);
      const correctIndices = get('correctAnswers')
        .toUpperCase()
        .split(/[\s,;|]+/)
        .filter(Boolean)
        .map((answer) => {
          const index = /^[A-D]$/.test(answer)
            ? answer.charCodeAt(0) - 65
            : /^[1-4]$/.test(answer)
              ? Number(answer) - 1
              : -1;
          return index >= 0 && options[index]
            ? options.slice(0, index).filter(Boolean).length
            : -1;
        });
      const rowTagIds = new Set<string>();
      for (const name of get('tags')
        .split(/[,;|]/)
        .map((v) => v.trim())
        .filter(Boolean)) {
        const id = tagIds.get(name) ?? tagIds.get(normalizePrompt(name));
        if (id) rowTagIds.add(id);
        else errors.push('Unknown tag: ' + name);
      }
      if (cells.length > keys.length) errors.push('Too many columns');
      let data: CreateQuestionDto | null = null;
      try {
        data = aiObject(CreateQuestionDto, {
          type: get('type').toUpperCase(),
          prompt,
          options: choices,
          correctIndices,
          explanation: get('explanation') || null,
          language: get('language') || 'vi',
          tagIds: [...rowTagIds],
        });
        validateQuestion(data);
      } catch (error) {
        errors.push(
          error instanceof BadRequestException
            ? error.message
            : 'Invalid type, prompt, options, answers, language, or tags',
        );
      }
      const valid = errors.length === 0;
      if (valid) seen.add(normalized);
      return { rowNumber, valid, duplicate, errors, data };
    });
    const validCount = rows.filter((r) => r.valid).length;
    return {
      totalRows: rows.length,
      validCount,
      errorCount: rows.length - validCount,
      duplicateCount: rows.filter((r) => r.duplicate).length,
      rows,
    };
  }
}
