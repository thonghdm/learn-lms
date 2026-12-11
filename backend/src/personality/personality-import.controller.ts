import {
  BadRequestException, ConflictException, Controller, Get, Post, Res,
  UploadedFile, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { PersonalityDimension, Prisma } from '@prisma/client';
import type { Response } from 'express';
import { buildXlsxBuffer, MAX_SPREADSHEET_BYTES, parseSpreadsheetBuffer } from '../admin/courses/spreadsheet.helpers';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import type { StorageFile } from '../media-storage/media-storage.service';
import { PrismaService } from '../prisma/prisma.service';
import { RequirePermission } from '../rbac/permissions.decorator';
import { PermissionsGuard } from '../rbac/permissions.guard';

const columns = ['code', 'dimension', 'trait', 'vi', 'en', 'zh-TW'];

export function readPersonalityQuestions(file: StorageFile) {
  if (!file?.originalname.toLowerCase().endsWith('.xlsx')) {
    throw new BadRequestException('invalidWorkbook');
  }
  const [header, ...records] = parseSpreadsheetBuffer(file.buffer, file.originalname);
  if (!header || columns.some((column, index) => header.cells[index]?.trim() !== column)) {
    throw new BadRequestException('invalidWorkbookHeader');
  }
  const rows = records.filter(({ cells }) => cells.some((cell) => cell.trim()));
  if (!rows.length) throw new BadRequestException('emptyWorkbook');
  const seen = new Set<string>();
  return rows.map(({ rowNumber, cells }) => {
    const [rawCode, axis, rawTrait, vi, en, zhTW] = columns.map((_, i) => cells[i]?.trim() ?? '');
    const code = rawCode.toUpperCase();
    const dimension = axis.toUpperCase() as PersonalityDimension;
    const trait = rawTrait.toUpperCase();
    const errors: string[] = [];
    if (!/^[A-Z0-9_-]{1,32}$/.test(code)) errors.push('code');
    if (!Object.hasOwn(PersonalityDimension, dimension) || trait.length !== 1 || !dimension.includes(trait)) {
      errors.push('trait');
    }
    const prompt = { vi, en, 'zh-TW': zhTW };
    if (Object.values(prompt).some((value) => !value || value.length > 4000)) errors.push('prompt');
    if (seen.has(code)) errors.push('duplicate');
    seen.add(code);
    return { rowNumber, question: { code, dimension, trait, prompt }, errors };
  });
}

@Controller('admin/personality/questions/import')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class PersonalityImportController {
  constructor(private readonly db: PrismaService) {}

  @Get('template')
  @RequirePermission('personality_question', 'create')
  template(@Res() response: Response) {
    response.attachment('personality-questions.xlsx');
    response.send(buildXlsxBuffer('Questions', [columns]));
  }

  @Post('preview')
  @RequirePermission('personality_question', 'create')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_SPREADSHEET_BYTES } }))
  async preview(@UploadedFile() file: StorageFile) {
    return { rows: await this.inspect(file) };
  }

  @Post('commit')
  @RequirePermission('personality_question', 'create')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_SPREADSHEET_BYTES } }))
  async commit(@UploadedFile() file: StorageFile) {
    const rows = await this.inspect(file);
    if (rows.some(({ errors }) => errors.length)) throw new BadRequestException({ rows });
    try {
      return await this.db.personalityQuestion.createMany({ data: rows.map(({ question }) => question) });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('duplicateQuestionCode');
      }
      throw error;
    }
  }

  private async inspect(file: StorageFile) {
    const rows = readPersonalityQuestions(file);
    const existing = new Set((await this.db.personalityQuestion.findMany({
      where: { code: { in: rows.map(({ question }) => question.code) } }, select: { code: true },
    })).map(({ code }) => code));
    return rows.map((row) => ({
      ...row,
      errors: existing.has(row.question.code) ? [...new Set([...row.errors, 'duplicate'])] : row.errors,
    }));
  }
}
