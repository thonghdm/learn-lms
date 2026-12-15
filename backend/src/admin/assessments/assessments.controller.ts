import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { PermissionsGuard } from '../../rbac/permissions.guard';
import { RequirePermission } from '../../rbac/permissions.decorator';
import {
  AssessmentAssignmentDto,
  AssessmentQuestionsDto,
  AssessmentsQueryDto,
  CourseLinkDto,
  CreateAssessmentDto,
  GrantAssessmentAttemptsDto,
  UpdateAssessmentDto,
} from './assessment.dto';
import { AssessmentAssignmentsService } from './assessment-assignments.service';
import { AssessmentsService } from './assessments.service';

@Controller('admin/assessments')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class AssessmentsController {
  constructor(
    private readonly service: AssessmentsService,
    private readonly assignments: AssessmentAssignmentsService,
  ) {}
  @Get()
  @RequirePermission('quiz', 'view')
  list(@Req() req, @Query() query: AssessmentsQueryDto) {
    return this.service.list(query, req.user.id);
  }
  @Get('course-options')
  @RequirePermission('quiz', 'view')
  courseOptions() {
    return this.service.courseOptions();
  }
  @Get('assignment-options')
  @RequirePermission('quiz_assignment', 'view')
  assignmentOptions(@Req() req) {
    return this.assignments.options(req.user.id);
  }
  @Get(':id')
  @RequirePermission('quiz', 'view')
  detail(@Req() req, @Param('id') id: string) {
    return this.service.detail(id, req.user.id);
  }
  @Post()
  @RequirePermission('quiz', 'create')
  create(@Req() req, @Body() dto: CreateAssessmentDto) {
    return this.service.create(req.user.id, dto);
  }
  @Patch(':id')
  @RequirePermission('quiz', 'update')
  update(@Param('id') id: string, @Body() dto: UpdateAssessmentDto) {
    return this.service.update(id, dto);
  }
  @Delete(':id')
  @RequirePermission('quiz', 'delete')
  remove(@Param('id') id: string) {
    return this.service.remove(id);
  }
  @Put(':id/questions')
  @RequirePermission('quiz', 'update')
  questions(@Param('id') id: string, @Body() dto: AssessmentQuestionsDto) {
    return this.service.replaceQuestions(id, dto);
  }
  @Post(':id/course-links')
  @RequirePermission('quiz', 'update')
  link(@Param('id') id: string, @Body() dto: CourseLinkDto) {
    return this.service.addCourseLink(id, dto);
  }
  @Delete(':id/course-links/:linkId')
  @RequirePermission('quiz', 'update')
  unlink(@Param('id') id: string, @Param('linkId') linkId: string) {
    return this.service.removeCourseLink(id, linkId);
  }
  @Get(':id/assignments')
  @RequirePermission('quiz_assignment', 'view')
  listAssignments(@Req() req, @Param('id') id: string) {
    return this.assignments.list(id, req.user.id);
  }
  @Post(':id/assignments')
  @RequirePermission('quiz_assignment', 'create')
  createAssignment(
    @Req() req,
    @Param('id') id: string,
    @Body() dto: AssessmentAssignmentDto,
  ) {
    return this.assignments.create(id, req.user.id, dto);
  }
  @Delete(':id/assignments/:assignmentId')
  @RequirePermission('quiz_assignment', 'delete')
  removeAssignment(
    @Req() req,
    @Param('id') id: string,
    @Param('assignmentId') assignmentId: string,
  ) {
    return this.assignments.remove(id, assignmentId, req.user.id);
  }
  @Get(':id/attempts')
  @RequirePermission('quiz', 'view')
  listAttempts(
    @Req() req: { user: { id: string } },
    @Param('id') id: string,
    @Query('search') search?: string,
  ) {
    return this.service.listLearnerAttempts(id, req.user.id, search);
  }
  @Post(':id/attempt-grants')
  @RequirePermission('quiz', 'update')
  grantAttempts(
    @Req() req: { user: { id: string; email?: string } },
    @Param('id') id: string,
    @Body() dto: GrantAssessmentAttemptsDto,
  ) {
    return this.service.grantAdditionalAttempts(
      id,
      req.user.id,
      req.user.email ?? null,
      dto,
    );
  }
}
