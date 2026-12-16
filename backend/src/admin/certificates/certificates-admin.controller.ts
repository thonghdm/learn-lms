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

import { CertificatesAdminService } from './certificates-admin.service';
import { SiteSettingsService } from '../settings/site-settings.service';
import { CertificateSettingsDto } from '../settings/settings.dto';
import { ApprovalsQueryDto, ReviewCertificateDto } from './template.dto';

@Controller('admin/certificates')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class CertificatesAdminController {
  constructor(
    private readonly service: CertificatesAdminService,
    private readonly settings: SiteSettingsService,
  ) {}

  @Get('settings')
  @RequirePermission('certificate', 'view')
  async getSettings() {
    return {
      autoIssueCertificates: (await this.settings.get()).autoIssueCertificates,
    };
  }
  @Patch('settings')
  @RequirePermission('certificate', 'create')
  async updateSettings(@Body() dto: CertificateSettingsDto, @Req() req) {
    return {
      autoIssueCertificates: (
        await this.settings.updateCertificateSettings(dto, req.user)
      ).autoIssueCertificates,
    };
  }
  @Get('approvals') @RequirePermission('certificate', 'view') list(
    @Query() dto: ApprovalsQueryDto,
    @Req() req,
  ) {
    return this.service.list(dto, undefined, req.user.id);
  }
  @Get('approvals/:id/preview')
  @RequirePermission('certificate', 'view')
  preview(@Param('id') id: string, @Req() req) {
    return this.service.preview(id, undefined, req.user.id);
  }
  @Post('approvals/:id/approve')
  @RequirePermission('certificate', 'create')
  approve(
    @Param('id') id: string,
    @Req() req,
    @Body() dto: ReviewCertificateDto,
  ) {
    return this.service.review(id, req.user.id, 'APPROVED', dto);
  }
  @Post('approvals/:id/reject')
  @RequirePermission('certificate', 'create')
  reject(
    @Param('id') id: string,
    @Req() req,
    @Body() dto: ReviewCertificateDto,
  ) {
    return this.service.review(id, req.user.id, 'REJECTED', dto);
  }
}
