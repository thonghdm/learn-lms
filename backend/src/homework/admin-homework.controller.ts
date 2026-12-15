import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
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
import { FileInterceptor } from '@nestjs/platform-express';
import { Readable } from 'node:stream';
import type { Response } from 'express';
import { MediaFilesService } from '../admin/media/media-files.service';
import {
  MAX_MEDIA_BYTES,
  safeFilename,
} from '../admin/media/media-file-policy';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../rbac/permissions.guard';
import { RequirePermission } from '../rbac/permissions.decorator';
import {
  CreateHomeworkAttachmentDto,
  CreateHomeworkAssignmentDto,
  DeleteHomeworkAttachmentDto,
  DeleteHomeworkSubmissionDto,
  ExtendHomeworkDeadlineDto,
  GrantHomeworkAttemptsDto,
  HomeworkDto,
  HomeworkSubmissionsQueryDto,
  ReopenHomeworkDto,
  ReviewHomeworkDto,
  UpdateHomeworkAssignmentDto,
} from './homework.dto';
import { HomeworkService } from './homework.service';
import type { StorageFile } from '../media-storage/media-storage.service';
import { createHomeworkZip } from './homework-zip';

type AuthenticatedRequest = { user: { id: string; sessionId: string } };

@Controller('admin/courses')
@UseGuards(JwtAuthGuard)
export class AdminHomeworkController {
  constructor(
    private readonly homework: HomeworkService,
    private readonly media: MediaFilesService,
  ) {}

  @Patch(':id/homework')
  @UseGuards(PermissionsGuard)
  @RequirePermission('course_homework', 'update')
  updateLegacySettings(
    @Param('id') courseId: string,
    @Body() dto: HomeworkDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.homework.updateLegacySettings(courseId, req.user.id, dto);
  }

  @Get(':id/homework/assignments')
  @UseGuards(PermissionsGuard)
  @RequirePermission('course_homework', 'view')
  listAssignments(
    @Param('id') courseId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.homework.listAssignments(courseId, req.user.id);
  }

  @Post(':id/homework/assignments')
  @UseGuards(PermissionsGuard)
  @RequirePermission('course_homework', 'update')
  createAssignment(
    @Param('id') courseId: string,
    @Body() dto: CreateHomeworkAssignmentDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.homework.createAssignment(courseId, req.user.id, dto);
  }

  @Patch(':id/homework/assignments/:assignmentId')
  @UseGuards(PermissionsGuard)
  @RequirePermission('course_homework', 'update')
  updateAssignment(
    @Param('id') courseId: string,
    @Param('assignmentId') assignmentId: string,
    @Body() dto: UpdateHomeworkAssignmentDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.homework.updateAssignment(
      courseId,
      assignmentId,
      req.user.id,
      dto,
    );
  }

  @Post(':id/homework/assignments/:assignmentId/archive')
  @UseGuards(PermissionsGuard)
  @RequirePermission('course_homework', 'update')
  archiveAssignment(
    @Param('id') courseId: string,
    @Param('assignmentId') assignmentId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.homework.archiveAssignment(courseId, assignmentId, req.user.id);
  }

  @Post(':id/homework/assignments/:assignmentId/attachments')
  @UseGuards(PermissionsGuard)
  @RequirePermission('course_homework', 'update')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_MEDIA_BYTES, files: 1, fields: 2 },
    }),
  )
  addAttachment(
    @Param('id') courseId: string,
    @Param('assignmentId') assignmentId: string,
    @UploadedFile() file: StorageFile,
    @Body() dto: CreateHomeworkAttachmentDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.homework.addAssignmentAttachment(
      courseId,
      assignmentId,
      req.user.id,
      file,
      dto,
      req.user.sessionId,
    );
  }

  @Delete(':id/homework/assignments/:assignmentId/attachments/:attachmentId')
  @UseGuards(PermissionsGuard)
  @RequirePermission('course_homework', 'update')
  deleteAttachment(
    @Param('id') courseId: string,
    @Param('assignmentId') assignmentId: string,
    @Param('attachmentId') attachmentId: string,
    @Body() dto: DeleteHomeworkAttachmentDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.homework.deleteAssignmentAttachment(
      courseId,
      assignmentId,
      attachmentId,
      req.user.id,
      dto,
    );
  }

  @Get(':id/homework/assignments/:assignmentId/attachments/:attachmentId/file')
  async attachmentFile(
    @Param('id') courseId: string,
    @Param('assignmentId') assignmentId: string,
    @Param('attachmentId') attachmentId: string,
    @Req() req: AuthenticatedRequest,
    @Res() response: Response,
  ) {
    const file = await this.homework.assignmentAttachmentFile(
      courseId,
      assignmentId,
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

@Controller('admin/courses')
@UseGuards(JwtAuthGuard)
export class HomeworkReviewController {
  constructor(
    private readonly homework: HomeworkService,
    private readonly media: MediaFilesService,
  ) {}

  @Get(':id/homework/submissions')
  submissions(
    @Param('id') courseId: string,
    @Query() query: HomeworkSubmissionsQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.homework.listSubmissionReports(courseId, req.user.id, query);
  }

  @Get(':id/homework/grader-options')
  @UseGuards(PermissionsGuard)
  @RequirePermission('course_homework', 'view')
  graderOptions(
    @Param('id') courseId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.homework.graderOptions(courseId, req.user.id);
  }

  @Post(':id/homework/submissions/:submissionId/review')
  review(
    @Param('id') courseId: string,
    @Param('submissionId') submissionId: string,
    @Body() dto: ReviewHomeworkDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.homework.reviewSubmission(
      courseId,
      submissionId,
      req.user.id,
      dto,
      req.user.sessionId,
    );
  }

  @Post(':id/homework/submissions/:submissionId/grant-attempts')
  grantAttempts(
    @Param('id') courseId: string,
    @Param('submissionId') submissionId: string,
    @Body() dto: GrantHomeworkAttemptsDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.homework.grantAttempts(
      courseId,
      submissionId,
      req.user.id,
      dto,
      req.user.sessionId,
    );
  }

  @Post(':id/homework/submissions/:submissionId/reopen')
  reopen(
    @Param('id') courseId: string,
    @Param('submissionId') submissionId: string,
    @Body() dto: ReopenHomeworkDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.homework.reopenSubmission(
      courseId,
      submissionId,
      req.user.id,
      dto,
      req.user.sessionId,
    );
  }

  @Post(':id/homework/submissions/:submissionId/extend-deadline')
  extendDeadline(
    @Param('id') courseId: string,
    @Param('submissionId') submissionId: string,
    @Body() dto: ExtendHomeworkDeadlineDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.homework.extendSubmissionDeadline(
      courseId,
      submissionId,
      req.user.id,
      dto,
      req.user.sessionId,
    );
  }

  @Delete(':id/homework/submissions/:submissionId')
  @UseGuards(PermissionsGuard)
  @RequirePermission('course_homework', 'delete')
  deleteSubmission(
    @Param('id') courseId: string,
    @Param('submissionId') submissionId: string,
    @Body() dto: DeleteHomeworkSubmissionDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.homework.deleteSubmission(
      courseId,
      submissionId,
      req.user.id,
      dto,
    );
  }

  @Get(':id/homework/submissions/export')
  async exportSubmissions(
    @Param('id') courseId: string,
    @Query() query: HomeworkSubmissionsQueryDto,
    @Req() req: AuthenticatedRequest,
    @Res() response: Response,
  ) {
    const csv = await this.homework.exportSubmissionCsv(
      courseId,
      req.user.id,
      query,
    );
    return response
      .status(200)
      .type('text/csv; charset=utf-8')
      .set(
        'Content-Disposition',
        'attachment; filename="homework-submissions.csv"',
      )
      .set('Cache-Control', 'private, no-store')
      .send(csv);
  }

  @Get(':id/homework/submissions/download-bulk')
  async downloadBulk(
    @Param('id') courseId: string,
    @Query() query: HomeworkSubmissionsQueryDto,
    @Req() req: AuthenticatedRequest,
    @Res() response: Response,
  ) {
    const files = await this.homework.bulkSubmissionFiles(
      courseId,
      req.user.id,
      query,
    );
    if (!files.length) throw new NotFoundException('No homework files found');
    const source = Readable.from(
      createHomeworkZip(files, (file) =>
        this.homework.readHomeworkZipFile(file),
      ),
    );
    source.on('error', (error: Error) => response.destroy(error));
    response
      .status(200)
      .type('application/zip')
      .set(
        'Content-Disposition',
        'attachment; filename="homework-submissions.zip"',
      )
      .set('Cache-Control', 'private, no-store');
    source.pipe(response);
  }

  @Get(':id/homework/submissions/:submissionId/file')
  async submissionFile(
    @Query('attemptId') attemptId: string | undefined,
    @Param('id') courseId: string,
    @Param('submissionId') submissionId: string,
    @Req() req: AuthenticatedRequest,
    @Res() response: Response,
  ) {
    const file = await this.homework.adminSubmissionFile(
      courseId,
      submissionId,
      req.user.id,
      attemptId,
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
}
