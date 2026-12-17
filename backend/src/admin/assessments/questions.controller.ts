import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { extractIdempotencyKey } from '../../common/idempotency';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { PermissionsGuard } from '../../rbac/permissions.guard';
import { RequirePermission } from '../../rbac/permissions.decorator';
import type { StorageFile } from '../../media-storage/media-storage.service';
import { MAX_SPREADSHEET_BYTES } from '../courses/spreadsheet.helpers';
import {
  CreateQuestionDto,
  GenerateQuestionsDto,
  ImportQuestionsDto,
  QuestionsQueryDto,
  UpdateQuestionDto,
} from './question.dto';
import { QuestionImportService } from './question-import.service';
import { QuestionsService } from './questions.service';

@Controller('admin/questions')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class QuestionsController {
  constructor(
    private readonly service: QuestionsService,
    private readonly importer: QuestionImportService,
  ) {}
  @Get()
  @RequirePermission('quiz', 'view')
  list(@Query() query: QuestionsQueryDto) {
    return this.service.list(query);
  }
  @Post()
  @RequirePermission('quiz', 'create')
  create(@Req() req, @Body() dto: CreateQuestionDto) {
    return this.service.create(req.user.id, dto);
  }
  @Patch(':id')
  @RequirePermission('quiz', 'update')
  update(@Param('id') id: string, @Body() dto: UpdateQuestionDto) {
    return this.service.update(id, dto);
  }
  @Delete(':id')
  @RequirePermission('quiz', 'delete')
  remove(@Param('id') id: string, @Query('force') force?: string) {
    return this.service.remove(id, force === 'true');
  }
  @Get('import-template')
  @RequirePermission('quiz', 'view')
  template(@Query('locale') locale: string | undefined, @Res() res: Response) {
    const file = this.importer.templateXlsx(locale);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${file.filename}"`,
    );
    res.send(file.buffer);
  }
  @Post('import/preview')
  @RequirePermission('quiz', 'create')
  preview(@Body() dto: ImportQuestionsDto) {
    return this.importer.preview(dto);
  }
  @Post('import/preview-file')
  @RequirePermission('quiz', 'create')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_SPREADSHEET_BYTES, files: 1 },
    }),
  )
  previewFile(@UploadedFile() file: StorageFile) {
    return this.importer.previewFile(file);
  }
  @Post('import/commit')
  @RequirePermission('quiz', 'create')
  commit(
    @Req() req,
    @Body() dto: ImportQuestionsDto,
    @Headers('idempotency-key') idempotencyKeyHeader?: string | string[],
  ) {
    return this.importer.commit(
      req.user.id,
      dto,
      extractIdempotencyKey(idempotencyKeyHeader, dto.idempotencyKey),
    );
  }
  @Post('import/commit-file')
  @RequirePermission('quiz', 'create')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_SPREADSHEET_BYTES, files: 1 },
    }),
  )
  commitFile(
    @Req() req,
    @UploadedFile() file: StorageFile,
    @Body('skipDuplicates') skipDuplicates?: string,
    @Body('idempotencyKey') idempotencyKeyBody?: string,
    @Headers('idempotency-key') idempotencyKeyHeader?: string | string[],
  ) {
    return this.importer.commitFile(
      req.user.id,
      file,
      skipDuplicates !== 'false',
      extractIdempotencyKey(idempotencyKeyHeader, idempotencyKeyBody),
    );
  }
  @Get('ai-status')
  @RequirePermission('quiz', 'view')
  aiStatus() {
    return this.service.aiStatus();
  }
  @Post('ai-generate')
  @RequirePermission('quiz', 'create')
  generate(@Req() req, @Body() dto: GenerateQuestionsDto) {
    return this.service.generate(req.user.id, dto);
  }
}
