import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { PermissionsGuard } from '../../rbac/permissions.guard';
import { RequirePermission } from '../../rbac/permissions.decorator';
import { AiCourseWizardService } from '../../ai/ai-course-wizard.service';
import {
  WizardContentDto,
  WizardFinalizeDto,
  WizardOutlineDto,
  WizardQuizDto,
} from './ai-wizard.dto';
@Controller('admin/courses/ai-wizard')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequirePermission('course', 'create')
export class AiWizardController {
  constructor(private readonly service: AiCourseWizardService) {}
  @Get('status') status() {
    return this.service.status();
  }
  @Post('outline') outline(@Req() req, @Body() dto: WizardOutlineDto) {
    return this.service.outline(req.user.id, dto);
  }
  @Post('generate-content') content(@Req() req, @Body() dto: WizardContentDto) {
    return this.service.content(req.user.id, dto);
  }
  @Post('generate-quiz') quiz(@Req() req, @Body() dto: WizardQuizDto) {
    return this.service.quiz(req.user.id, dto);
  }
  @Post('finalize') finalize(@Req() req, @Body() dto: WizardFinalizeDto) {
    return this.service.finalize(req.user.id, dto);
  }
}
