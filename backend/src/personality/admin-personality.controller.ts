import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../rbac/permissions.guard';
import { RequirePermission } from '../rbac/permissions.decorator';
import { PersonalityCatalogService } from './personality-catalog.service';
import { PersonalityReportService } from './personality-report.service';
import {
  CreatePersonalityQuestionDto,
  CreatePersonalityVersionDto,
  DuplicatePersonalityQuestionDto,
  PersonalityQuestionQueryDto,
  PersonalitySettingsDto,
  UpdatePersonalityQuestionDto,
} from './personality.dto';

@Controller('admin/personality')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class AdminPersonalityController {
  constructor(
    private readonly catalog: PersonalityCatalogService,
    private readonly reports: PersonalityReportService,
  ) {}

  @Get('reports')
  @Header('Cache-Control', 'no-store')
  @RequirePermission('personality_report', 'view')
  report(
    @Req() req: { user: { id: string } },
    @Query() query: Record<string, unknown>,
  ) {
    if (
      Object.keys(query).some((key) => key !== 'month') ||
      (query.month !== undefined && typeof query.month !== 'string')
    ) {
      throw new BadRequestException('unsupportedReportFilter');
    }
    return this.reports.monthly(
      req.user.id,
      typeof query.month === 'string' ? query.month : undefined,
    );
  }

  @Get('questions')
  @RequirePermission('personality_question', 'view')
  questions(@Query() dto: PersonalityQuestionQueryDto) {
    return this.catalog.listQuestions(dto);
  }

  @Post('questions')
  @RequirePermission('personality_question', 'create')
  createQuestion(@Body() dto: CreatePersonalityQuestionDto) {
    return this.catalog.createQuestion(dto);
  }

  @Patch('questions/:id')
  @RequirePermission('personality_question', 'update')
  editQuestion(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePersonalityQuestionDto,
  ) {
    return this.catalog.editQuestion(id, dto);
  }

  @Post('questions/:id/duplicate')
  @RequirePermission('personality_question', 'create')
  duplicateQuestion(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DuplicatePersonalityQuestionDto,
  ) {
    return this.catalog.duplicateQuestion(id, dto.code);
  }

  @Post('questions/:id/archive')
  @RequirePermission('personality_question', 'update')
  archiveQuestion(@Param('id', ParseUUIDPipe) id: string) {
    return this.catalog.editQuestion(id, { active: false });
  }

  @Get('assessments')
  @RequirePermission('personality_assessment', 'view')
  assessments() {
    return this.catalog.listVersions();
  }

  @Get('assessments/:id')
  @RequirePermission('personality_assessment', 'view')
  assessment(@Param('id', ParseUUIDPipe) id: string) {
    return this.catalog.getVersion(id);
  }

  @Post('assessments')
  @RequirePermission('personality_assessment', 'create')
  createAssessment(@Body() dto: CreatePersonalityVersionDto) {
    return this.catalog.writeDraft(dto);
  }

  @Put('assessments/:id')
  @RequirePermission('personality_assessment', 'update')
  editAssessment(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreatePersonalityVersionDto,
  ) {
    return this.catalog.writeDraft(dto, id);
  }

  @Post('assessments/:id/duplicate')
  @RequirePermission('personality_assessment', 'create')
  duplicateAssessment(@Param('id', ParseUUIDPipe) id: string) {
    return this.catalog.cloneVersion(id);
  }

  @Get('assessments/:id/validation')
  @RequirePermission('personality_assessment', 'view')
  async validate(@Param('id', ParseUUIDPipe) id: string) {
    return { errors: await this.catalog.validateVersion(id) };
  }

  @Post('assessments/:id/publish')
  @RequirePermission('personality_assessment', 'publish')
  publish(@Param('id', ParseUUIDPipe) id: string) {
    return this.catalog.publish(id);
  }

  @Post('assessments/:id/archive')
  @RequirePermission('personality_assessment', 'publish')
  archive(@Param('id', ParseUUIDPipe) id: string) {
    return this.catalog.archive(id);
  }

  @Get('settings')
  @RequirePermission('personality_settings', 'view')
  settings() {
    return this.catalog.getSettings();
  }

  @Put('settings')
  @RequirePermission('personality_settings', 'update')
  saveSettings(@Body() dto: PersonalitySettingsDto) {
    return this.catalog.saveSettings(dto);
  }
}
