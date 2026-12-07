import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { PermissionsGuard } from '../../rbac/permissions.guard';
import { RequirePermission } from '../../rbac/permissions.decorator';
import { TemplatesService } from './templates.service';
import { SurveyTemplateDto, UpdateSurveyTemplateDto } from './template.dto';
@Controller('admin/surveys/templates')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class SurveysAdminTemplatesController {
  constructor(private readonly service: TemplatesService) {}

  @Get() @RequirePermission('certificate', 'view') list() {
    return this.service.list('survey');
  }
  @Post() @RequirePermission('certificate', 'create') create(
    @Body() dto: SurveyTemplateDto,
  ) {
    return this.service.create('survey', dto);
  }
  @Patch(':id') @RequirePermission('certificate', 'create') update(
    @Param('id') id: string,
    @Body() dto: UpdateSurveyTemplateDto,
  ) {
    return this.service.update('survey', id, dto);
  }
  @Patch(':id/set-default')
  @RequirePermission('certificate', 'create')
  setDefault(@Param('id') id: string) {
    return this.service.setDefault('survey', id);
  }
  @Patch(':id/archive') @RequirePermission('certificate', 'create') archive(
    @Param('id') id: string,
  ) {
    return this.service.archive('survey', id);
  }
  @Delete(':id') @RequirePermission('certificate', 'delete') remove(
    @Param('id') id: string,
  ) {
    return this.service.remove('survey', id);
  }
}
