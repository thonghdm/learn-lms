import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { extractIdempotencyKey } from '../common/idempotency';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { MediaFilesService } from '../admin/media/media-files.service';
import {
  MAX_MEDIA_BYTES,
  safeFilename,
} from '../admin/media/media-file-policy';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import type { StorageFile } from '../media-storage/media-storage.service';
import { SubmitHomeworkDto } from './homework.dto';
import { HomeworkService } from './homework.service';

type LearnerRequest = { user: { id: string; sessionId: string } };

@Controller('courses')
@UseGuards(JwtAuthGuard)
export class LearnerHomeworkController {
  constructor(
    private readonly homework: HomeworkService,
    private readonly media: MediaFilesService,
  ) {}

  @Get(':id/homework')
  assignments(@Param('id') courseId: string, @Req() req: LearnerRequest) {
    return this.homework.learnerAssignments(courseId, req.user.id);
  }

  @Post(':id/homework/assignments/:assignmentId/submissions')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_MEDIA_BYTES, files: 1, fields: 4 },
    }),
  )
  submit(
    @Param('id') courseId: string,
    @Param('assignmentId') assignmentId: string,
    @UploadedFile() file: StorageFile,
    @Body() dto: SubmitHomeworkDto,
    @Headers('idempotency-key') idempotencyKeyHeader: string | string[] | undefined,
    @Req() req: LearnerRequest,
  ) {
    const idempotencyKey = extractIdempotencyKey(
      idempotencyKeyHeader,
      dto.idempotencyKey,
    );
    return this.homework.submit(
      courseId,
      assignmentId,
      req.user.id,
      file,
      dto,
      req.user.sessionId,
      idempotencyKey,
    );
  }

  @Get(':id/homework/attempts/:attemptId/file')
  async attemptFile(
    @Param('id') courseId: string,
    @Param('attemptId') attemptId: string,
    @Req() req: LearnerRequest,
    @Res() response: Response,
  ) {
    const file = await this.homework.learnerAttemptFile(
      courseId,
      attemptId,
      req.user.id,
    );
    if (file.storageDriver === 'b2') {
      const { url } = await this.media.signedUrl(file.storageKey, 300);
      return response.redirect(url);
    }
    const path = await this.media.localFile(file.storageKey);
    return response.sendFile(path, {
      headers: {
        'Content-Type': file.mimeType,
        'Content-Disposition': `${file.mimeType === 'application/pdf' ? 'inline' : 'attachment'}; filename="${encodeURIComponent(safeFilename(file.originalName))}"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  @Get(':id/homework/submissions/:submissionId/file')
  async submissionFile(
    @Param('id') courseId: string,
    @Param('submissionId') submissionId: string,
    @Req() req: LearnerRequest,
    @Res() response: Response,
  ) {
    const file = await this.homework.learnerSubmissionFile(
      courseId,
      submissionId,
      req.user.id,
    );
    if (file.storageDriver === 'b2') {
      const { url } = await this.media.signedUrl(file.storageKey, 300);
      return response.redirect(url);
    }
    const path = await this.media.localFile(file.storageKey);
    return response.sendFile(path, {
      headers: {
        'Content-Type': file.mimeType,
        'Content-Disposition': `${file.mimeType === 'application/pdf' ? 'inline' : 'attachment'}; filename="${encodeURIComponent(safeFilename(file.originalName))}"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  @Get(':id/homework/attachments/:attachmentId/file')
  async attachmentFile(
    @Param('id') courseId: string,
    @Param('attachmentId') attachmentId: string,
    @Req() req: LearnerRequest,
    @Res() response: Response,
  ) {
    const file = await this.homework.learnerAttachmentFile(
      courseId,
      attachmentId,
      req.user.id,
    );
    if (file.storageDriver === 'b2') {
      const { url } = await this.media.signedUrl(file.storageKey, 300);
      return response.redirect(url);
    }
    const path = await this.media.localFile(file.storageKey);
    return response.sendFile(path, {
      headers: {
        'Content-Type': file.mimeType,
        'Content-Disposition': `attachment; filename="${encodeURIComponent(
          safeFilename(file.originalName),
        )}"`,
        'Cache-Control': 'private, no-store',
      },
    });
  }
}
