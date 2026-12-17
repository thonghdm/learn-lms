import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
  Sse,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/optional-jwt-auth.guard';
import { LearnerDashboardService } from './learner-dashboard.service';
import { LearnerCatalogService } from './learner-catalog.service';
import {
  buildContentDisposition,
  EXTERNAL_CERT_MULTIPART_LIMITS,
} from './external-certificate-file.policy';
import {
  LearnerCertificatesService,
  type UploadedCertFile,
} from './learner-certificates.service';
import { LearnerWorkService } from './learner-work.service';
import { CourseReviewService } from './course-review.service';
import { CourseSurveyService } from './course-survey.service';
import { CertificateSnapshotService } from '../progress/certificate-snapshot.service';
import { NotificationRealtimeService } from './notification-realtime.service';
import {
  CatalogQueryDto,
  MyCoursesQueryDto,
  NotificationsQueryDto,
} from './learner-catalog.dto';
import {
  CertificatesQueryDto,
  CreateExternalCertificateDto,
} from './learner-certificates.dto';
import {
  LearnerAssessmentsQueryDto,
  LearnerHomeworkQueryDto,
  SubmitAssessmentDto,
} from './learner-work.dto';
import {
  UpsertCourseReviewDto,
  UpsertCourseSurveyDto,
} from './course-review.dto';

@Controller('learner')
export class LearnerDashboardController {
  constructor(
    private readonly dashboard: LearnerDashboardService,
    private readonly catalog: LearnerCatalogService,
    private readonly certificates: LearnerCertificatesService,
    private readonly work: LearnerWorkService,
    private readonly reviews: CourseReviewService,
    private readonly surveys: CourseSurveyService,
    private readonly realtime: NotificationRealtimeService,
    private readonly certificateSnapshots: CertificateSnapshotService,
  ) {}

  @UseGuards(OptionalJwtAuthGuard)
  @Get('catalog')
  getCatalog(
    @Req() request: { user?: { id: string } | null },
    @Query() query: CatalogQueryDto,
  ) {
    return this.catalog.getCatalog(request.user?.id ?? null, query);
  }

  @UseGuards(OptionalJwtAuthGuard)
  @Get('programs/:id')
  getProgramDetail(
    @Req() request: { user?: { id: string } | null },
    @Param('id') programId: string,
  ) {
    return this.catalog.getProgramDetail(programId, request.user?.id ?? null);
  }

  @UseGuards(JwtAuthGuard)
  @Post('programs/:id/enroll')
  enrollInProgram(
    @Req() request: { user: { id: string } },
    @Param('id') programId: string,
  ) {
    return this.catalog.enrollInProgram(request.user.id, programId);
  }

  @UseGuards(JwtAuthGuard)
  @Get('my-courses')
  getMyCourses(
    @Req() request: { user: { id: string } },
    @Query() query: MyCoursesQueryDto,
  ) {
    return this.catalog.getMyCourses(request.user.id, query);
  }

  @UseGuards(JwtAuthGuard)
  @Get('dashboard')
  getDashboard(@Req() request: { user: { id: string } }) {
    return this.dashboard.getDashboard(request.user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Sse('notifications/stream')
  @Header('Cache-Control', 'private, no-cache, no-transform')
  @Header('X-Accel-Buffering', 'no')
  streamNotifications(
    @Req() request: { user: { id: string; sessionId?: string } },
  ) {
    return this.realtime.subscribeForUser(
      request.user.id,
      request.user.sessionId,
    );
  }

  @UseGuards(JwtAuthGuard)
  @Get('notifications')
  getNotifications(
    @Req() request: { user: { id: string } },
    @Query() query: NotificationsQueryDto,
  ) {
    return this.dashboard.getNotifications(request.user.id, query);
  }

  @UseGuards(JwtAuthGuard)
  @Post('notifications/:id/read')
  markNotificationRead(
    @Req() request: { user: { id: string } },
    @Param('id') notificationId: string,
  ) {
    return this.dashboard.markNotificationRead(request.user.id, notificationId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('notifications/read-all')
  markAllNotificationsRead(@Req() request: { user: { id: string } }) {
    return this.dashboard.markAllNotificationsRead(request.user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Get('certificates')
  listCertificates(
    @Req() request: { user: { id: string } },
    @Query() query: CertificatesQueryDto,
  ) {
    return this.certificates.list(request.user.id, query);
  }

  @UseGuards(JwtAuthGuard)
  @Post('certificates/external')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: EXTERNAL_CERT_MULTIPART_LIMITS,
    }),
  )
  createExternalCertificate(
    @Req() request: { user: { id: string; sessionId?: string } },
    @Body() dto: CreateExternalCertificateDto,
    @UploadedFile() file?: UploadedCertFile,
  ) {
    return this.certificates.createExternal(
      request.user.id,
      dto,
      file,
      request.user.sessionId,
    );
  }

  @UseGuards(JwtAuthGuard)
  @Get('certificates/:id/file')
  async getCertificateFile(
    @Req() request: { user: { id: string; role?: string; sessionId?: string } },
    @Param('id') certificateId: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const file = await this.certificates.getFile(certificateId, request.user);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader(
      'Content-Disposition',
      buildContentDisposition(file.fileName, file.inline),
    );
    return new StreamableFile(file.stream);
  }

  @UseGuards(JwtAuthGuard)
  @Get('certificates/:id/snapshot-assets/:assetHash')
  async getCertificateSnapshotAsset(
    @Req() request: { user: { id: string; sessionId?: string } },
    @Param('id') certificateId: string,
    @Param('assetHash') assetHash: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const asset = await this.certificateSnapshots.getSnapshotAsset(
      certificateId,
      assetHash,
      request.user,
    );
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Cookie, Authorization');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', asset.mimeType);
    return new StreamableFile(asset.buffer);
  }

  @UseGuards(JwtAuthGuard)
  @Delete('certificates/:id')
  deleteExternalCertificate(
    @Req() request: { user: { id: string; sessionId?: string } },
    @Param('id') certificateId: string,
  ) {
    return this.certificates.removeExternal(
      request.user.id,
      certificateId,
      request.user.sessionId,
    );
  }

  @UseGuards(JwtAuthGuard)
  @Get('assessments')
  listAssessments(
    @Req() request: { user: { id: string } },
    @Query() query: LearnerAssessmentsQueryDto,
  ) {
    return this.work.listAssessments(request.user.id, query);
  }

  @UseGuards(JwtAuthGuard)
  @Get('assessments/:id')
  getAssessmentDetail(
    @Req() request: { user: { id: string } },
    @Param('id') assessmentId: string,
  ) {
    return this.work.getAssessmentForLearner(request.user.id, assessmentId);
  }

  @UseGuards(JwtAuthGuard)
  @Get('assessments/:id/attempts/:attemptId')
  getAssessmentAttemptReview(
    @Req() request: { user: { id: string } },
    @Param('id') assessmentId: string,
    @Param('attemptId') attemptId: string,
  ) {
    return this.work.getAttemptReview(request.user.id, assessmentId, attemptId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('assessments/:id/start')
  startAssessment(
    @Req() request: { user: { id: string } },
    @Param('id') assessmentId: string,
  ) {
    return this.work.startAssessment(request.user.id, assessmentId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('assessments/:id/submit')
  submitAssessment(
    @Req() request: { user: { id: string } },
    @Param('id') assessmentId: string,
    @Body() dto: SubmitAssessmentDto,
  ) {
    return this.work.submitAssessment(request.user.id, assessmentId, dto);
  }

  @UseGuards(JwtAuthGuard)
  @Get('homework')
  listHomework(
    @Req() request: { user: { id: string } },
    @Query() query: LearnerHomeworkQueryDto,
  ) {
    return this.work.listHomework(request.user.id, query);
  }

  @UseGuards(JwtAuthGuard)
  @Get('courses/:courseId/review')
  getCourseReview(
    @Req() request: { user: { id: string } },
    @Param('courseId') courseId: string,
  ) {
    return this.reviews.getLearnerReviewState(request.user.id, courseId);
  }

  @UseGuards(JwtAuthGuard)
  @Put('courses/:courseId/review')
  upsertCourseReview(
    @Req() request: { user: { id: string } },
    @Param('courseId') courseId: string,
    @Body() dto: UpsertCourseReviewDto,
  ) {
    return this.reviews.upsertLearnerReview(request.user.id, courseId, dto);
  }

  @UseGuards(JwtAuthGuard)
  @Get('courses/:courseId/survey')
  getCourseSurvey(
    @Req() request: { user: { id: string } },
    @Param('courseId') courseId: string,
  ) {
    return this.surveys.getLearnerSurveyState(request.user.id, courseId);
  }

  @UseGuards(JwtAuthGuard)
  @Put('courses/:courseId/survey')
  upsertCourseSurvey(
    @Req() request: { user: { id: string } },
    @Param('courseId') courseId: string,
    @Body() dto: UpsertCourseSurveyDto,
  ) {
    return this.surveys.upsertLearnerSurveyResponse(
      request.user.id,
      courseId,
      dto,
    );
  }
}
