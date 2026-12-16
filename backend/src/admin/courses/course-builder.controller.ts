import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { PermissionsGuard } from '../../rbac/permissions.guard';
import { RequirePermission } from '../../rbac/permissions.decorator';
import type { StorageFile } from '../../media-storage/media-storage.service';
import { ChapterImportService } from './chapter-import.service';
import { PrismaService } from '../../prisma/prisma.service';
import { feedbackScope } from '../../learner/feedback-privacy';
import { CourseBuilderService } from './course-builder.service';
import { CourseReviewService } from '../../learner/course-review.service';
import { CourseSurveyService } from '../../learner/course-survey.service';
import {
  AdminCourseReviewsQueryDto,
  AdminCourseSurveyQueryDto,
} from '../../learner/course-review.dto';
import { MAX_SPREADSHEET_BYTES } from './spreadsheet.helpers';
import {
  CreateChapterDto,
  AssessmentLinksReorderDto,
  UpdateAssessmentLinkDto,
  UpdateChapterDto,
  OrderedIdsDto,
} from './course-builder.dto';
@Controller('admin/courses')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class CourseBuilderController {
  constructor(
    private readonly db: PrismaService,
    private readonly service: CourseBuilderService,
    private readonly chapterImport: ChapterImportService,
    private readonly reviews: CourseReviewService,
    private readonly surveys: CourseSurveyService,
  ) {}
  // Without a delegated permission, PermissionsGuard requires a system admin.
  @Put('learner-order')
  order(@Req() req, @Body() dto: OrderedIdsDto) {
    return this.service.learnerOrder(req.user.id, dto.orderedIds);
  }
  @Post(':id/chapters')
  @RequirePermission('course', 'update')
  create(@Req() req, @Param('id') id: string, @Body() dto: CreateChapterDto) {
    return this.service.create(req.user.id, id, dto);
  }
  @Patch(':id/chapters/:chapterId')
  @RequirePermission('course', 'update')
  update(
    @Req() req,
    @Param('id') id: string,
    @Param('chapterId') chapterId: string,
    @Body() dto: UpdateChapterDto,
  ) {
    return this.service.update(req.user.id, id, chapterId, dto);
  }
  @Delete(':id/chapters/:chapterId')
  @RequirePermission('course', 'update')
  remove(
    @Req() req,
    @Param('id') id: string,
    @Param('chapterId') chapterId: string,
  ) {
    return this.service.remove(req.user.id, id, chapterId);
  }
  @Put(':id/chapters/reorder')
  @RequirePermission('course', 'update')
  reorder(@Req() req, @Param('id') id: string, @Body() dto: OrderedIdsDto) {
    return this.service.reorder(req.user.id, id, dto.orderedIds);
  }
  @Get(':id/chapters/import/template')
  @RequirePermission('course', 'update')
  importTemplate(
    @Query('locale') locale: string | undefined,
    @Res() res: Response,
  ) {
    const file = this.chapterImport.template(locale);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${file.filename}"`,
    );
    res.send(file.buffer);
  }
  @Post(':id/chapters/import/folders')
  @RequirePermission('course', 'update')
  importFolders(@Req() req, @Param('id') id: string) {
    return this.chapterImport.ensureCourseMediaFolders(req.user.id, id);
  }
  @Post(':id/chapters/import/preview')
  @RequirePermission('course', 'update')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_SPREADSHEET_BYTES, files: 1 },
    }),
  )
  importPreview(@Param('id') id: string, @UploadedFile() file: StorageFile) {
    return this.chapterImport.preview(id, file);
  }
  @Post(':id/chapters/import/commit')
  @RequirePermission('course', 'update')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_SPREADSHEET_BYTES, files: 1 },
    }),
  )
  importCommit(
    @Req() req,
    @Param('id') id: string,
    @UploadedFile() file: StorageFile,
  ) {
    return this.chapterImport.commit(req.user.id, id, file);
  }
  @Post(':id/analyze-content')
  @RequirePermission('course', 'update')
  analyzeContent(@Param('id') id: string, @Req() req) {
    return this.service.analyzeContent(id, req.user.id);
  }
  @Post(':id/vectorize')
  @RequirePermission('course', 'update')
  async vectorize(@Param('id') id: string, @Req() req) {
    const { analyzedCount, estimatedTokens, estimatedPoints } =
      await this.service.analyzeContent(id, req.user.id);
    return {
      vectorizedCount: analyzedCount,
      totalTokens: estimatedTokens,
      points: estimatedPoints,
    };
  }
  @Get(':id/ai-usage')
  @RequirePermission('course', 'view')
  usage(@Param('id') id: string) {
    return this.service.usage(id);
  }

  @Get(':id/reviews')
  @Header('Cache-Control', 'private, no-store')
  @RequirePermission('course', 'view')
  async courseReviews(
    @Req() req: { user: { id: string } },
    @Param('id') id: string,
    @Query() query: AdminCourseReviewsQueryDto,
  ) {
    const scope = await feedbackScope(this.db, req.user.id, 'course');
    return this.reviews.getAdminCourseReviews(id, query, scope);
  }

  @Get(':id/survey-responses')
  @Header('Cache-Control', 'private, no-store')
  @RequirePermission('course', 'view')
  async courseSurveyResponses(
    @Req() req: { user: { id: string } },
    @Param('id') id: string,
    @Query() query: AdminCourseSurveyQueryDto,
  ) {
    const scope = await feedbackScope(this.db, req.user.id, 'course');
    return this.surveys.getAdminCourseSurveyReport(id, query, scope);
  }

  @Get(':id/assessment-links')
  @RequirePermission('quiz', 'view')
  assessmentLinks(@Param('id') id: string) {
    return this.service.assessmentLinks(id);
  }

  @Put(':id/assessment-links/reorder')
  @RequirePermission('quiz', 'update')
  reorderAssessmentLinks(
    @Req() req,
    @Param('id') id: string,
    @Body() dto: AssessmentLinksReorderDto,
  ) {
    return this.service.reorderAssessmentLinks(req.user.id, id, dto);
  }

  @Patch(':id/assessment-links/:linkId')
  @RequirePermission('quiz', 'update')
  updateAssessmentLink(
    @Req() req,
    @Param('id') id: string,
    @Param('linkId') linkId: string,
    @Body() dto: UpdateAssessmentLinkDto,
  ) {
    return this.service.updateAssessmentLink(req.user.id, id, linkId, dto);
  }
}
