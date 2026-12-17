import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { QuestionType } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { Db, hasPermission, RbacService } from '../../rbac/rbac.service';
import {
  claimIdempotencyInTx,
  hashIdempotencyPayload,
  storeIdempotencyInTx,
} from '../../common/idempotency';
import { academic as ACADEMIC_ORGANIZATION_ID } from '../courses/course-builder.helpers';
import { PrismaService } from '../../prisma/prisma.service';
import { aiObject } from '../../ai/ai-json.helpers';
import type { StorageFile } from '../../media-storage/media-storage.service';
import {
  buildXlsxBuffer,
  parseSpreadsheetBuffer,
  type ParsedSpreadsheetRow,
} from '../courses/spreadsheet.helpers';
import { CreateQuestionDto, ImportQuestionsDto } from './question.dto';
import { normalizePrompt, validateQuestion } from './question.helpers';

type CanonicalCol =
  | 'type'
  | 'prompt'
  | 'optionA'
  | 'optionB'
  | 'optionC'
  | 'optionD'
  | 'optionE'
  | 'optionF'
  | 'correctAnswers'
  | 'explanation'
  | 'language'
  | 'tags';

const HEADER_ALIASES: Record<CanonicalCol, string[]> = {
  type: [
    'type',
    'questiontype',
    'loai',
    'loaicauhoi',
    '題型',
    '題型loai',
    '類型',
  ],
  prompt: [
    'prompt',
    'question',
    'noidung',
    'noidungcauhoi',
    'cauhoi',
    '題幹',
    '題目',
    '題幹noidung',
  ],
  optionA: ['optiona', 'a', 'luachona', 'dapana', '選項a'],
  optionB: ['optionb', 'b', 'luachonb', 'dapanb', '選項b'],
  optionC: ['optionc', 'c', 'luachonc', 'dapanc', '選項c'],
  optionD: ['optiond', 'd', 'luachond', 'dapand', '選項d'],
  optionE: ['optione', 'e', 'luachone', 'dapane', '選項e'],
  optionF: ['optionf', 'f', 'luachonf', 'dapanf', '選項f'],
  correctAnswers: [
    'correctanswers',
    'correctanswer',
    'answer',
    'answers',
    'dapan',
    'dapandung',
    '正確答案',
    '答案',
    '正確答案dapan',
  ],
  explanation: ['explanation', 'giaithich', '解析', '解析giaithich'],
  language: ['language', 'lang', 'ngonngu', '語言', '語言ngonngu'],
  tags: ['tags', 'tag', 'nhan', 'the', '標籤', '標籤nhan'],
};

const TYPE_ALIASES: Record<string, QuestionType> = {
  boolean: QuestionType.BOOLEAN,
  tf: QuestionType.BOOLEAN,
  truefalse: QuestionType.BOOLEAN,
  dungsai: QuestionType.BOOLEAN,
  是非: QuestionType.BOOLEAN,
  是非題: QuestionType.BOOLEAN,
  判斷題: QuestionType.BOOLEAN,
  singlechoice: QuestionType.SINGLE_CHOICE,
  single: QuestionType.SINGLE_CHOICE,
  mc: QuestionType.SINGLE_CHOICE,
  motdapan: QuestionType.SINGLE_CHOICE,
  chonmot: QuestionType.SINGLE_CHOICE,
  單選: QuestionType.SINGLE_CHOICE,
  單選題: QuestionType.SINGLE_CHOICE,
  選擇題: QuestionType.SINGLE_CHOICE,
  multiplechoice: QuestionType.MULTIPLE_CHOICE,
  multiple: QuestionType.MULTIPLE_CHOICE,
  mcma: QuestionType.MULTIPLE_CHOICE,
  nhieudapan: QuestionType.MULTIPLE_CHOICE,
  chonnhieu: QuestionType.MULTIPLE_CHOICE,
  複選: QuestionType.MULTIPLE_CHOICE,
  複選題: QuestionType.MULTIPLE_CHOICE,
  多選: QuestionType.MULTIPLE_CHOICE,
  多選題: QuestionType.MULTIPLE_CHOICE,
};

const TRUE_TOKENS = new Set([
  'true',
  't',
  '1',
  'a',
  'o',
  'yes',
  'y',
  'dung',
  'đúng',
  '是',
  '正確',
  '对',
  '對',
]);

const FALSE_TOKENS = new Set([
  'false',
  'f',
  '0',
  '2',
  'b',
  'x',
  'no',
  'n',
  'sai',
  '否',
  '錯誤',
  '错',
  '錯',
]);

const LANGUAGE_ALIASES: Record<string, string> = {
  vi: 'vi',
  vietnamese: 'vi',
  tiengviet: 'vi',
  越南文: 'vi',
  '3': 'vi',
  en: 'en',
  english: 'en',
  tienganh: 'en',
  英文: 'en',
  '2': 'en',
  'zh-tw': 'zh-TW',
  zhtw: 'zh-TW',
  zh: 'zh-TW',
  chinese: 'zh-TW',
  中文: 'zh-TW',
  '1': 'zh-TW',
};

function normalizeKey(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/[*()%\s_\-./:：]+/g, '');
}

function resolveType(raw: string): QuestionType | null {
  const key = normalizeKey(raw);
  return TYPE_ALIASES[key] ?? null;
}

function resolveLanguage(raw: string): string | null {
  if (!raw.trim()) return 'vi';
  const key = normalizeKey(raw);
  return LANGUAGE_ALIASES[key] ?? null;
}

function parseCorrectIndices(
  type: QuestionType,
  rawAnswer: string,
  rawOptions: string[],
): number[] {
  const trimmed = rawAnswer.trim();
  if (!trimmed) return [];

  if (type === QuestionType.BOOLEAN) {
    const key = normalizeKey(trimmed);
    if (TRUE_TOKENS.has(key) || TRUE_TOKENS.has(trimmed.toLowerCase())) {
      return [0];
    }
    if (FALSE_TOKENS.has(key) || FALSE_TOKENS.has(trimmed.toLowerCase())) {
      return [1];
    }
    return [];
  }

  const upper = trimmed.toUpperCase();
  const tokens = /^[A-F]+$/.test(upper)
    ? upper.split('')
    : upper.split(/[\s,;|、/]+/).filter(Boolean);

  const indices: number[] = [];
  for (const token of tokens) {
    const slot = /^[A-F]$/.test(token)
      ? token.charCodeAt(0) - 65
      : /^[1-6]$/.test(token)
        ? Number(token) - 1
        : -1;
    if (slot < 0 || !rawOptions[slot]) {
      return [-1];
    }
    const mapped = rawOptions.slice(0, slot).filter(Boolean).length;
    if (!indices.includes(mapped)) indices.push(mapped);
  }
  return indices;
}

function mapColumns(headerCells: string[]): Partial<Record<CanonicalCol, number>> {
  const cols: Partial<Record<CanonicalCol, number>> = {};
  headerCells.forEach((cell, idx) => {
    const key = normalizeKey(cell);
    if (!key) return;
    for (const [canonical, aliases] of Object.entries(HEADER_ALIASES) as [
      CanonicalCol,
      string[],
    ][]) {
      if (aliases.includes(key)) {
        if (cols[canonical] !== undefined) {
          throw new BadRequestException(`Duplicate column header: "${cell}"`);
        }
        cols[canonical] = idx;
      }
    }
  });
  if (
    cols.type === undefined ||
    cols.prompt === undefined ||
    cols.correctAnswers === undefined
  ) {
    throw new BadRequestException(
      'Missing required columns (Loại câu hỏi, Nội dung câu hỏi, Đáp án đúng)',
    );
  }
  return cols;
}

const OPTION_COLS: CanonicalCol[] = [
  'optionA',
  'optionB',
  'optionC',
  'optionD',
  'optionE',
  'optionF',
];

export const questionTemplate =
  '\ufeff' +
  'type,prompt,optionA,optionB,optionC,optionD,correctAnswers,explanation,language,tags\r\n' +
  'SINGLE_CHOICE,Which number is even?,1,2,3,4.5,B,,vi,\r\n';

@Injectable()
export class QuestionImportService {
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
  ) {}

  templateXlsx(locale?: string) {
    const lang = locale === 'en' || locale === 'zh-TW' ? locale : 'vi';
    if (lang === 'en') {
      const buffer = buildXlsxBuffer(
        'Question Bank',
        [
          [
            'Type *',
            'Question *',
            'Option A',
            'Option B',
            'Option C',
            'Option D',
            'Option E',
            'Option F',
            'Correct Answer *',
            'Explanation',
            'Tags',
          ],
          [
            'TF',
            'Employees must wash hands before preparing drinks.',
            '',
            '',
            '',
            '',
            '',
            '',
            'TRUE',
            'Food safety policy requires hand washing before shift.',
            'Food Safety',
          ],
          [
            'MC',
            'What is the recommended brewing water temperature for black tea?',
            '60°C',
            '95°C',
            '40°C',
            '120°C',
            '',
            '',
            'B',
            'Black tea extracts best around 95°C.',
            'SOP, Brewing',
          ],
          [
            'MCMA',
            'Which items must be checked before opening the store?',
            'POS terminal',
            'Ice machine cleanliness',
            'Personal social media',
            'Ingredient expiry labels',
            '',
            '',
            'A,B,D',
            'POS, ice machine, and expiry labels are mandatory checks.',
            'Store Operations, Opening',
          ],
        ],
        [16, 42, 22, 22, 22, 22, 18, 18, 18, 36, 24],
      );
      return {
        buffer,
        filename: 'question-import-template-en.xlsx',
        mimeType:
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      };
    }

    if (lang === 'zh-TW') {
      const buffer = buildXlsxBuffer(
        '題庫匯入範本',
        [
          [
            '題型 *',
            '題幹 *',
            '選項 A',
            '選項 B',
            '選項 C',
            '選項 D',
            '選項 E',
            '選項 F',
            '正確答案 *',
            '解析',
            '標籤',
          ],
          [
            '是非',
            '調製飲品前必須先依規定洗手消毒。',
            '',
            '',
            '',
            '',
            '',
            '',
            '是',
            '食品安全規範要求上崗前務必洗手。',
            '食品安全',
          ],
          [
            '單選',
            '沖泡紅茶建議的水溫約為幾度？',
            '60°C',
            '95°C',
            '40°C',
            '120°C',
            '',
            '',
            'B',
            '紅茶適合以約 95°C 熱水沖泡。',
            'SOP、調飲技術',
          ],
          [
            '複選',
            '開店前必須檢查下列哪些項目？',
            'POS 收銀機',
            '製冰機清潔',
            '個人社群帳號',
            '原物料效期標示',
            '',
            '',
            'A,B,D',
            'POS、製冰機與原物料效期皆為必檢項目。',
            '門市營運、開店流程',
          ],
        ],
        [14, 42, 20, 20, 20, 20, 16, 16, 16, 36, 24],
      );
      return {
        buffer,
        filename: 'question-import-template-zh-TW.xlsx',
        mimeType:
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      };
    }

    const buffer = buildXlsxBuffer(
      'Ngân hàng câu hỏi',
      [
        [
          'Loại câu hỏi *',
          'Nội dung câu hỏi *',
          'Lựa chọn A',
          'Lựa chọn B',
          'Lựa chọn C',
          'Lựa chọn D',
          'Lựa chọn E',
          'Lựa chọn F',
          'Đáp án đúng *',
          'Giải thích',
          'Nhãn',
        ],
        [
          'Đúng/sai',
          'Nhân viên bắt buộc rửa tay sạch trước khi pha chế đồ uống.',
          '',
          '',
          '',
          '',
          '',
          '',
          'Đúng',
          'Quy định an toàn thực phẩm yêu cầu rửa tay trước mỗi ca làm.',
          'An toàn thực phẩm',
        ],
        [
          'Một đáp án',
          'Nhiệt độ nước khuyến nghị để ủ hồng trà là bao nhiêu?',
          '60°C',
          '95°C',
          '40°C',
          '120°C',
          '',
          '',
          'B',
          'Hồng trà chiết xuất tốt nhất ở khoảng 95°C.',
          'SOP, Pha chế',
        ],
        [
          'Nhiều đáp án',
          'Những hạng mục nào cần kiểm tra trước khi mở cửa hàng?',
          'Máy POS thu ngân',
          'Vệ sinh máy làm đá',
          'Mạng xã hội cá nhân',
          'Tem hạn sử dụng nguyên liệu',
          '',
          '',
          'A,B,D',
          'POS, máy làm đá và tem hạn sử dụng là các mục kiểm tra bắt buộc.',
          'Vận hành cửa hàng, Mở ca',
        ],
      ],
      [18, 44, 22, 22, 22, 22, 18, 18, 18, 38, 26],
    );
    return {
      buffer,
      filename: 'mau-nhap-cau-hoi.xlsx',
      mimeType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    };
  }

  private parseRowsFromCsv(csv: string): ParsedSpreadsheetRow[] {
    return parseSpreadsheetBuffer(Buffer.from(csv, 'utf8'), 'import.csv');
  }

  private parseRowsFromFile(file: StorageFile): ParsedSpreadsheetRow[] {
    if (!file || !Buffer.isBuffer(file.buffer) || !file.buffer.length) {
      throw new BadRequestException('Please upload a CSV or XLSX file');
    }
    return parseSpreadsheetBuffer(file.buffer, file.originalname);
  }

  preview(dto: ImportQuestionsDto) {
    return this.analyze(this.db, this.parseRowsFromCsv(dto.csv));
  }

  previewFile(file: StorageFile) {
    return this.analyze(this.db, this.parseRowsFromFile(file));
  }

  commit(actorId: string, dto: ImportQuestionsDto, idempotencyKey?: string) {
    const rows = this.parseRowsFromCsv(dto.csv);
    return this.commitRows(
      actorId,
      rows,
      dto.skipDuplicates !== false,
      idempotencyKey,
    );
  }

  commitFile(
    actorId: string,
    file: StorageFile,
    skipDuplicates = true,
    idempotencyKey?: string,
  ) {
    const rows = this.parseRowsFromFile(file);
    return this.commitRows(actorId, rows, skipDuplicates, idempotencyKey);
  }

  private commitRows(
    actorId: string,
    parsedRows: ParsedSpreadsheetRow[],
    skipDuplicates: boolean,
    idempotencyKey?: string,
  ) {
    return this.rbac.mutate(async (db) => {
      const actor = await this.rbac.user(actorId, db);
      if (!hasPermission(actor, 'quiz', 'create'))
        throw new ForbiddenException('Permission denied');
      const idempotencyTarget = idempotencyKey
        ? {
            scope: 'QUESTION_IMPORT_COMMIT',
            actorId,
            resourceId: ACADEMIC_ORGANIZATION_ID,
            idempotencyKey,
            payloadHash: hashIdempotencyPayload({
              skipDuplicates,
              rows: parsedRows,
            }),
          }
        : null;
      if (idempotencyTarget) {
        const hit = await claimIdempotencyInTx(db, idempotencyTarget);
        if (hit.hit) return hit.response;
      }
      const result = await this.analyze(db, parsedRows);
      const accepted = result.rows.flatMap((row) =>
        row.valid && row.data && (!skipDuplicates || !row.duplicate)
          ? [{ id: randomUUID(), data: row.data, newTagNames: row.newTagNames }]
          : [],
      );

      // Auto-create any missing tags referenced by accepted rows
      const createdTagIds = new Map<string, string>();
      const allNewNames = new Map<string, string>();
      for (const item of accepted) {
        for (const name of item.newTagNames) {
          const norm = normalizePrompt(name);
          if (!allNewNames.has(norm)) allNewNames.set(norm, name);
        }
      }
      for (const [norm, displayName] of allNewNames.entries()) {
        const tag = await db.tag.create({
          data: { nameI18n: { vi: displayName } },
          select: { id: true },
        });
        createdTagIds.set(norm, tag.id);
      }

      if (accepted.length) {
        await db.question.createMany({
          data: accepted.map((q) => ({
            id: q.id,
            type: q.data.type,
            prompt: q.data.prompt,
            optionsJson: q.data.options,
            correctIndicesJson: q.data.correctIndices,
            explanation: q.data.explanation,
            language: q.data.language,
            createdById: actorId,
          })),
        });
        const links = accepted.flatMap((q) => {
          const ids = new Set<string>(q.data.tagIds ?? []);
          for (const name of q.newTagNames) {
            const created = createdTagIds.get(normalizePrompt(name));
            if (created) ids.add(created);
          }
          return [...ids].map((tagId) => ({ questionId: q.id, tagId }));
        });
        if (links.length) await db.questionTag.createMany({ data: links });
      }
      const duplicates = result.rows.filter(
        (row) => row.valid && row.duplicate,
      ).length;
      const summary = {
        imported: accepted.length,
        skippedDuplicates: skipDuplicates ? duplicates : 0,
        failed: result.errorCount,
      };
      if (idempotencyTarget) {
        await storeIdempotencyInTx(db, {
          ...idempotencyTarget,
          statusCode: 201,
          responseJson: summary,
        });
      }
      return summary;
    });
  }

  private async analyze(db: Db, parsedRows: ParsedSpreadsheetRow[]) {
    if (parsedRows.length < 2) {
      throw new BadRequestException(
        'File must contain a header row and at least one question row',
      );
    }
    const [headerRow, ...records] = parsedRows;
    const cols = mapColumns(headerRow.cells);

    const [existing, tags] = await Promise.all([
      db.question.findMany({ select: { prompt: true } }),
      db.tag.findMany({ select: { id: true, nameI18n: true } }),
    ]);
    const seen = new Set(existing.map((q) => normalizePrompt(q.prompt)));
    const tagIds = new Map<string, string>();
    for (const tag of tags) {
      tagIds.set(tag.id, tag.id);
      for (const name of Object.values(tag.nameI18n ?? {})) {
        if (typeof name === 'string') tagIds.set(normalizePrompt(name), tag.id);
      }
    }

    const rows = records.map(({ cells, rowNumber }) => {
      const errors: string[] = [];
      const get = (col: CanonicalCol) => {
        const idx = cols[col];
        return idx === undefined ? '' : (cells[idx] ?? '').trim();
      };

      const rawType = get('type');
      const type = resolveType(rawType);
      if (!type) {
        errors.push(
          rawType
            ? `Loại câu hỏi không hợp lệ: "${rawType}"`
            : 'Thiếu loại câu hỏi',
        );
      }

      const prompt = get('prompt');
      if (!prompt) errors.push('Thiếu nội dung câu hỏi');
      const normalized = normalizePrompt(prompt);
      const duplicate = Boolean(normalized) && seen.has(normalized);

      const rawOptions = OPTION_COLS.map((c) => get(c));
      let choices = rawOptions.filter(Boolean);
      if (type === QuestionType.BOOLEAN && choices.length === 0) {
        choices = ['Đúng', 'Sai'];
      }

      const rawAnswer = get('correctAnswers');
      const correctIndices = type
        ? parseCorrectIndices(type, rawAnswer, rawOptions)
        : [];
      if (!rawAnswer) {
        errors.push('Thiếu đáp án đúng');
      } else if (correctIndices.length === 0 || correctIndices.includes(-1)) {
        errors.push(`Đáp án đúng không hợp lệ: "${rawAnswer}"`);
      }

      const rawLanguage = get('language');
      const resolvedLanguage = resolveLanguage(rawLanguage);
      if (!resolvedLanguage) {
        errors.push(`Ngôn ngữ không hợp lệ: "${rawLanguage}"`);
      }

      const rowTagIds = new Set<string>();
      const newTagNames: string[] = [];
      const rawTags = get('tags');
      for (const name of rawTags
        .split(/[,;|、]/)
        .map((v) => v.trim())
        .filter(Boolean)) {
        const id = tagIds.get(name) ?? tagIds.get(normalizePrompt(name));
        if (id) rowTagIds.add(id);
        else newTagNames.push(name);
      }

      let data: CreateQuestionDto | null = null;
      if (type && resolvedLanguage && errors.length === 0) {
        try {
          data = aiObject(CreateQuestionDto, {
            type,
            prompt,
            options: choices,
            correctIndices,
            explanation: get('explanation') || null,
            language: resolvedLanguage,
            tagIds: [...rowTagIds],
          });
          validateQuestion(data);
        } catch (error) {
          errors.push(
            error instanceof BadRequestException
              ? error.message
              : 'Dữ liệu câu hỏi không hợp lệ',
          );
          data = null;
        }
      }

      const valid = errors.length === 0 && data !== null;
      if (valid) seen.add(normalized);
      return { rowNumber, valid, duplicate, errors, data, newTagNames };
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
