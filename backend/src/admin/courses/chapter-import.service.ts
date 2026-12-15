import { BadRequestException, Injectable } from '@nestjs/common';
import { MediaAsset } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { Db, RbacService } from '../../rbac/rbac.service';
import type { StorageFile } from '../../media-storage/media-storage.service';
import { academicCourse, contentSnapshot } from './course-builder.helpers';
import { finalizeTemporaryMediaAssets } from '../media/media-finalization.helper';
import {
  assertCourseStructureEditable,
  lockAcademicCourse,
  requireAcademicCourseActor,
} from '../../courses/academic-course-lifecycle';
import { buildXlsxBuffer, parseSpreadsheetBuffer } from './spreadsheet.helpers';

const PRIMARY_MEDIA_MIMES = new Set([
  'application/pdf',
  'video/mp4',
  'video/webm',
  'audio/mpeg',
  'audio/mp4',
  'audio/wav',
]);

const COURSES_ROOT_FOLDER = 'Khóa học';
const MATERIALS_SUBFOLDER = 'Tài liệu';
const ATTACHMENTS_SUBFOLDER = 'Đính kèm';

type CanonicalColumn =
  | 'title'
  | 'description'
  | 'minReadMinutes'
  | 'videoCompletionPercent'
  | 'primaryMedia'
  | 'attachments'
  | 'content';

const HEADER_ALIASES: Record<CanonicalColumn, string[]> = {
  title: [
    'title',
    'chaptertitle',
    'chapter',
    'tieude',
    'tieudechuong',
    'tenchuong',
    '章節標題',
    '章節名稱',
    '標題',
  ],
  description: [
    'description',
    'desc',
    'summary',
    'mota',
    'motachuong',
    '章節說明',
    '說明',
  ],
  minReadMinutes: [
    'minreadminutes',
    'minread',
    'readingminutes',
    'readtime',
    'thoigiandoc',
    'thoigiandoctoithieu',
    'thoigiandocphut',
    'phutdoc',
    '最少閱讀分鐘',
    '閱讀時間',
  ],
  videoCompletionPercent: [
    'videocompletionpercent',
    'videothreshold',
    'videopercent',
    'nguonghoanthanhvideo',
    'nguongvideo',
    'tylehoanthanhvideo',
    '影片完成門檻',
    '影片完成比例',
  ],
  primaryMedia: [
    'primarymedia',
    'material',
    'coursematerial',
    'media',
    'tailieu',
    'tailieukhoahoc',
    'tailieuchinh',
    '課程教材',
    '主要教材',
    '教材',
  ],
  attachments: [
    'attachments',
    'attachment',
    'dinhkem',
    'tepdinhkem',
    'tepdinhkemkhoahoc',
    '課程附件',
    '附件',
  ],
  content: [
    'content',
    'chaptercontent',
    'body',
    'noidung',
    'noidungchuong',
    '章節內容',
    '內容',
  ],
};

export interface ChapterImportMediaMatch {
  id: string;
  originalName: string;
  mimeType: string;
}

export interface ChapterImportPreviewRow {
  rowNumber: number;
  title: string;
  description: string;
  minReadMinutes: number;
  videoCompletionPercent: number;
  content: string;
  primaryMediaInput: string;
  primaryMediaMatchMode: 'explicit' | 'auto' | 'none';
  primaryMedia: ChapterImportMediaMatch | null;
  attachmentInputs: string[];
  attachments: ChapterImportMediaMatch[];
  errors: string[];
  valid: boolean;
}

export interface CourseMediaFoldersResult {
  coursesFolderId: string;
  courseFolderId: string;
  materialsFolderId: string;
  attachmentsFolderId: string;
  courseFolderName: string;
  pathLabel: string;
}

export interface ChapterImportPreviewResult {
  filename: string;
  folders: CourseMediaFoldersResult;
  summary: {
    total: number;
    valid: number;
    errors: number;
    autoMatched: number;
    explicitMatched: number;
    unmatchedMaterial: number;
  };
  canCommit: boolean;
  rows: ChapterImportPreviewRow[];
}

function normalizeHeader(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/[*()%\s_\-./]+/g, '');
}

function normalizeName(raw: string): string {
  return raw.normalize('NFC').trim().toLowerCase();
}

function stripExtension(filename: string): string {
  const trimmed = filename.trim();
  const dot = trimmed.lastIndexOf('.');
  return dot > 0 ? trimmed.slice(0, dot) : trimmed;
}

function parseIntField(
  raw: string,
  fallback: number,
  min: number,
  max: number,
): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  if (!/^-?\d+$/.test(trimmed)) return null;
  const parsed = Number.parseInt(trimmed, 10);
  if (parsed < min || parsed > max) return null;
  return parsed;
}

function matchByPriority(
  query: string,
  tiers: MediaAsset[][],
  allowStemOnly: boolean,
): { asset: MediaAsset | null; ambiguous: boolean } {
  const normQuery = normalizeName(query);
  const queryStem = normalizeName(stripExtension(query));

  for (const pool of tiers) {
    if (!pool.length) continue;
    const exact = pool.filter(
      (a) => normalizeName(a.originalName) === normQuery,
    );
    if (exact.length === 1) return { asset: exact[0], ambiguous: false };
    if (exact.length > 1) return { asset: null, ambiguous: true };

    if (allowStemOnly) {
      const byStem = pool.filter(
        (a) => normalizeName(stripExtension(a.originalName)) === queryStem,
      );
      if (byStem.length === 1) return { asset: byStem[0], ambiguous: false };
      if (byStem.length > 1) return { asset: null, ambiguous: true };
    }
  }
  return { asset: null, ambiguous: false };
}

function mapHeaders(cells: string[]): Partial<Record<CanonicalColumn, number>> {
  const map: Partial<Record<CanonicalColumn, number>> = {};
  cells.forEach((cell, idx) => {
    const key = normalizeHeader(cell);
    if (!key) return;
    for (const [canonical, aliases] of Object.entries(HEADER_ALIASES) as [
      CanonicalColumn,
      string[],
    ][]) {
      if (aliases.includes(key)) {
        if (map[canonical] !== undefined) {
          throw new BadRequestException(
            `Duplicate column header in import file: "${cell.trim()}"`,
          );
        }
        map[canonical] = idx;
      }
    }
  });
  if (map.title === undefined) {
    throw new BadRequestException(
      'Missing required title column (e.g. "Tiêu đề chương" or "title")',
    );
  }
  return map;
}

@Injectable()
export class ChapterImportService {
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
  ) {}

  template(locale?: string) {
    const lang = locale === 'en' || locale === 'zh-TW' ? locale : 'vi';
    if (lang === 'en') {
      const buffer = buildXlsxBuffer(
        'Chapters',
        [
          [
            'Chapter Title *',
            'Description',
            'Min Reading Time (min)',
            'Video Threshold (%)',
            'Chapter Content',
          ],
          [
            'Chapter 1: Course Overview',
            'Introduce core objectives and workflow',
            10,
            100,
            '',
          ],
          [
            'Chapter 2: Standard Operating Procedure',
            'Step-by-step operating guide',
            15,
            80,
            'Review the key steps carefully after watching.',
          ],
        ],
        [34, 36, 24, 22, 42],
      );
      return {
        buffer,
        filename: 'chapter-import-template-en.xlsx',
        mimeType:
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      };
    }
    if (lang === 'zh-TW') {
      const buffer = buildXlsxBuffer(
        '章節範本',
        [
          [
            '章節標題 *',
            '章節說明',
            '最少閱讀分鐘',
            '影片完成門檻 (%)',
            '章節內容',
          ],
          ['第 1 章：課程總覽', '介紹課程目標與學習流程', 10, 100, ''],
          [
            '第 2 章：標準作業流程',
            '分步驟說明現場標準作業',
            15,
            80,
            '觀看影片後請檢視重點步驟。',
          ],
        ],
        [34, 36, 20, 22, 42],
      );
      return {
        buffer,
        filename: 'chapter-import-template-zh-TW.xlsx',
        mimeType:
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      };
    }

    const buffer = buildXlsxBuffer(
      'Danh sách chương',
      [
        [
          'Tiêu đề chương *',
          'Mô tả',
          'Thời gian đọc (phút)',
          'Ngưỡng hoàn thành video (%)',
          'Nội dung chương',
        ],
        [
          'Chương 1: Giới thiệu tổng quan',
          'Mục tiêu khóa học và hướng dẫn học tập',
          10,
          100,
          '',
        ],
        [
          'Chương 2: Quy trình thao tác chuẩn',
          'Hướng dẫn chi tiết từng bước thực hiện',
          15,
          80,
          'Học viên xem hết video và ôn tập lại các bước chính.',
        ],
      ],
      [34, 38, 22, 26, 44],
    );
    return {
      buffer,
      filename: 'mau-them-nhieu-chuong.xlsx',
      mimeType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    };
  }

  private async findOrCreateFolder(
    db: Db,
    name: string,
    parentId: string | null,
  ) {
    const existing = await db.mediaFolder.findFirst({
      where: {
        parentId,
        name: { equals: name, mode: 'insensitive' },
      },
      orderBy: { createdAt: 'asc' },
    });
    if (existing) return existing;
    return db.mediaFolder.create({
      data: { name, parentId },
    });
  }

  private async ensureFoldersInTx(
    db: Db,
    courseId: string,
  ): Promise<CourseMediaFoldersResult> {
    const course = await academicCourse(db, courseId);
    const courseFolderName = course.title.trim().slice(0, 120) || course.id;
    const coursesFolder = await this.findOrCreateFolder(
      db,
      COURSES_ROOT_FOLDER,
      null,
    );
    const courseFolder = await this.findOrCreateFolder(
      db,
      courseFolderName,
      coursesFolder.id,
    );
    const materialsFolder = await this.findOrCreateFolder(
      db,
      MATERIALS_SUBFOLDER,
      courseFolder.id,
    );
    const attachmentsFolder = await this.findOrCreateFolder(
      db,
      ATTACHMENTS_SUBFOLDER,
      courseFolder.id,
    );
    return {
      coursesFolderId: coursesFolder.id,
      courseFolderId: courseFolder.id,
      materialsFolderId: materialsFolder.id,
      attachmentsFolderId: attachmentsFolder.id,
      courseFolderName: courseFolder.name,
      pathLabel: `${coursesFolder.name} / ${courseFolder.name} / ${materialsFolder.name}`,
    };
  }

  private async findExistingFolders(
    db: Db,
    courseId: string,
  ): Promise<CourseMediaFoldersResult> {
    const course = await academicCourse(db, courseId);
    const courseFolderName = course.title.trim().slice(0, 120) || course.id;
    const findFolder = (name: string, parentId: string | null) =>
      db.mediaFolder.findFirst({
        where: { parentId, name: { equals: name, mode: 'insensitive' } },
        orderBy: { createdAt: 'asc' },
      });
    const coursesFolder = await findFolder(COURSES_ROOT_FOLDER, null);
    const courseFolder = coursesFolder
      ? await findFolder(courseFolderName, coursesFolder.id)
      : null;
    const [materialsFolder, attachmentsFolder] = courseFolder
      ? await Promise.all([
          findFolder(MATERIALS_SUBFOLDER, courseFolder.id),
          findFolder(ATTACHMENTS_SUBFOLDER, courseFolder.id),
        ])
      : [null, null];
    return {
      coursesFolderId: coursesFolder?.id ?? '',
      courseFolderId: courseFolder?.id ?? '',
      materialsFolderId: materialsFolder?.id ?? '',
      attachmentsFolderId: attachmentsFolder?.id ?? '',
      courseFolderName: courseFolder?.name ?? courseFolderName,
      pathLabel: `${coursesFolder?.name ?? COURSES_ROOT_FOLDER} / ${courseFolder?.name ?? courseFolderName} / ${materialsFolder?.name ?? MATERIALS_SUBFOLDER}`,
    };
  }

  ensureCourseMediaFolders(
    actorId: string,
    courseId: string,
  ): Promise<CourseMediaFoldersResult> {
    return this.rbac.mutate(async (db) => {
      await requireAcademicCourseActor(db, actorId, 'course', 'update');
      return this.ensureFoldersInTx(db, courseId);
    });
  }

  private async analyze(
    db: Db,
    courseId: string,
    file: StorageFile,
    createFolders: boolean,
  ): Promise<ChapterImportPreviewResult> {
    if (!file || !Buffer.isBuffer(file.buffer) || !file.buffer.length) {
      throw new BadRequestException('Please upload a CSV or XLSX file');
    }
    const folders = createFolders
      ? await this.ensureFoldersInTx(db, courseId)
      : await this.findExistingFolders(db, courseId);
    const parsedRows = parseSpreadsheetBuffer(file.buffer, file.originalname);
    if (parsedRows.length < 2) {
      throw new BadRequestException(
        'File must include a header row and at least one chapter row',
      );
    }

    const [headerRow, ...dataRows] = parsedRows;
    const cols = mapHeaders(headerRow.cells);

    const assets = await db.mediaAsset.findMany({
      where: {
        category: 'MEDIA',
        OR: [{ ownerCourseId: null }, { ownerCourseId: courseId }],
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });

    const inMaterials = assets.filter(
      (a) => a.folderId === folders.materialsFolderId,
    );
    const inAttachments = assets.filter(
      (a) => a.folderId === folders.attachmentsFolderId,
    );
    const inCourseRoot = assets.filter(
      (a) => a.folderId === folders.courseFolderId,
    );
    const primaryInMaterials = inMaterials.filter((a) =>
      PRIMARY_MEDIA_MIMES.has(a.mimeType),
    );
    const primaryInCourseRoot = inCourseRoot.filter((a) =>
      PRIMARY_MEDIA_MIMES.has(a.mimeType),
    );

    const cell = (cells: string[], key: CanonicalColumn) => {
      const idx = cols[key];
      return idx === undefined ? '' : (cells[idx] ?? '').trim();
    };

    const rows: ChapterImportPreviewRow[] = dataRows.map((row) => {
      const errors: string[] = [];
      const title = cell(row.cells, 'title');
      const description = cell(row.cells, 'description');
      const content = cell(row.cells, 'content');
      const minReadRaw = cell(row.cells, 'minReadMinutes');
      const videoRaw = cell(row.cells, 'videoCompletionPercent');
      const primaryInput = cell(row.cells, 'primaryMedia');
      const attachmentsRaw = cell(row.cells, 'attachments');

      if (!title) {
        errors.push('Thiếu tiêu đề chương');
      } else if (title.length > 200) {
        errors.push('Tiêu đề chương vượt quá 200 ký tự');
      }
      if (description.length > 200000) {
        errors.push('Mô tả chương vượt quá 200.000 ký tự');
      }
      if (content.length > 200000) {
        errors.push('Nội dung chương vượt quá 200.000 ký tự');
      }

      const minReadMinutes = parseIntField(minReadRaw, 0, 0, 60000);
      if (minReadMinutes === null) {
        errors.push(`Thời gian đọc không hợp lệ: "${minReadRaw}"`);
      }

      const videoCompletionPercent = parseIntField(videoRaw, 100, 0, 100);
      if (videoCompletionPercent === null) {
        errors.push(`Ngưỡng hoàn thành video phải từ 0 đến 100: "${videoRaw}"`);
      }

      let primaryMedia: ChapterImportMediaMatch | null = null;
      let primaryMediaMatchMode: 'explicit' | 'auto' | 'none' = 'none';

      if (primaryInput) {
        const matched = matchByPriority(
          primaryInput,
          [inMaterials, inCourseRoot, assets],
          true,
        );
        if (matched.ambiguous) {
          errors.push(
            `Có nhiều tệp tài liệu khớp với "${primaryInput}" — hãy ghi rõ phần mở rộng`,
          );
        } else if (!matched.asset) {
          errors.push(`Không tìm thấy tệp tài liệu: "${primaryInput}"`);
        } else if (!PRIMARY_MEDIA_MIMES.has(matched.asset.mimeType)) {
          errors.push(
            `Tệp "${matched.asset.originalName}" không hỗ trợ làm tài liệu chính (chỉ PDF/MP4/MP3)`,
          );
        } else {
          primaryMedia = {
            id: matched.asset.id,
            originalName: matched.asset.originalName,
            mimeType: matched.asset.mimeType,
          };
          primaryMediaMatchMode = 'explicit';
        }
      } else if (title) {
        const auto = matchByPriority(
          title,
          [primaryInMaterials, primaryInCourseRoot],
          true,
        );
        if (auto.ambiguous) {
          errors.push(
            `Có nhiều tệp tài liệu trùng tên tiêu đề "${title}" trong thư mục Tài liệu`,
          );
        } else if (auto.asset) {
          primaryMedia = {
            id: auto.asset.id,
            originalName: auto.asset.originalName,
            mimeType: auto.asset.mimeType,
          };
          primaryMediaMatchMode = 'auto';
        }
      }

      const attachmentInputs = attachmentsRaw
        ? attachmentsRaw
            .split(/[;|,]/)
            .map((part) => part.trim())
            .filter(Boolean)
        : [];
      const attachments: ChapterImportMediaMatch[] = [];
      const seenAttachmentIds = new Set<string>();

      for (const attName of attachmentInputs) {
        const matched = matchByPriority(
          attName,
          [inAttachments, inCourseRoot, assets],
          true,
        );
        if (matched.ambiguous) {
          errors.push(
            `Có nhiều tệp đính kèm khớp với "${attName}" — hãy ghi rõ phần mở rộng`,
          );
        } else if (!matched.asset) {
          errors.push(`Không tìm thấy tệp đính kèm: "${attName}"`);
        } else if (matched.asset.mimeType.startsWith('video/')) {
          errors.push(
            `Tệp đính kèm không hỗ trợ video: "${matched.asset.originalName}"`,
          );
        } else if (!seenAttachmentIds.has(matched.asset.id)) {
          seenAttachmentIds.add(matched.asset.id);
          attachments.push({
            id: matched.asset.id,
            originalName: matched.asset.originalName,
            mimeType: matched.asset.mimeType,
          });
        }
      }

      return {
        rowNumber: row.rowNumber,
        title,
        description,
        minReadMinutes: minReadMinutes ?? 0,
        videoCompletionPercent: videoCompletionPercent ?? 100,
        content,
        primaryMediaInput: primaryInput,
        primaryMediaMatchMode,
        primaryMedia,
        attachmentInputs,
        attachments,
        errors,
        valid: errors.length === 0,
      };
    });

    const valid = rows.filter((r) => r.valid).length;
    const errors = rows.length - valid;
    const autoMatched = rows.filter(
      (r) => r.primaryMediaMatchMode === 'auto',
    ).length;
    const explicitMatched = rows.filter(
      (r) => r.primaryMediaMatchMode === 'explicit',
    ).length;
    const unmatchedMaterial = rows.filter(
      (r) => r.valid && r.primaryMedia === null,
    ).length;

    return {
      filename: file.originalname,
      folders,
      summary: {
        total: rows.length,
        valid,
        errors,
        autoMatched,
        explicitMatched,
        unmatchedMaterial,
      },
      canCommit: valid > 0 && errors === 0,
      rows,
    };
  }

  preview(
    courseId: string,
    file: StorageFile,
  ): Promise<ChapterImportPreviewResult> {
    return this.analyze(this.db, courseId, file, false);
  }

  commit(actorId: string, courseId: string, file: StorageFile) {
    return this.rbac.mutate(async (db) => {
      await requireAcademicCourseActor(db, actorId, 'course', 'update');
      const course = await lockAcademicCourse(db, courseId);
      await assertCourseStructureEditable(db, course);
      const analysis = await this.analyze(db, courseId, file, true);
      if (!analysis.canCommit) {
        throw new BadRequestException(
          `Import aborted: ${analysis.summary.errors} row(s) contain errors`,
        );
      }
      await finalizeTemporaryMediaAssets(
        db,
        actorId,
        {
          ids: analysis.rows.flatMap((row) => [
            row.primaryMedia?.id,
            ...row.attachments.map((a) => a.id),
          ]),
          texts: analysis.rows.flatMap((row) => [row.content, row.description]),
        },
        { courseId },
      );

      const last = await db.lesson.aggregate({
        where: { courseId },
        _max: { order: true },
      });
      let order = (last._max.order ?? -1) + 1;

      const created: { id: string; title: string; order: number }[] = [];
      for (const row of analysis.rows) {
        const attachmentMediaIds = row.attachments.map((a) => a.id);
        const lesson = await db.lesson.create({
          data: {
            courseId,
            title: row.title,
            description: row.description || null,
            content: row.content || null,
            minReadMinutes: row.minReadMinutes,
            videoCompletionPercent: row.videoCompletionPercent,
            primaryMediaId: row.primaryMedia?.id ?? null,
            attachmentMediaIds,
            order: order++,
            contentHash: contentSnapshot({
              title: row.title,
              description: row.description,
              content: row.content,
            }).hash,
          },
          select: { id: true, title: true, order: true },
        });
        created.push(lesson);
      }

      return {
        createdCount: created.length,
        chapters: created,
      };
    });
  }
}
