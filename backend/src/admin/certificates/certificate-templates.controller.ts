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
import {
  CertificateTemplateDto,
  UpdateCertificateTemplateDto,
} from './template.dto';
@Controller('admin/certificates/templates')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class CertificatesAdminTemplatesController {
  constructor(private readonly service: TemplatesService) {}

  @Get() @RequirePermission('certificate', 'view') list() {
    return this.service.list('certificate');
  }
  @Post() @RequirePermission('certificate', 'create') create(
    @Body() dto: CertificateTemplateDto,
    @Req() req: { user: { id: string } },
  ) {
    return this.service.create('certificate', dto, req.user.id);
  }
  @Patch(':id') @RequirePermission('certificate', 'create') update(
    @Param('id') id: string,
    @Body() dto: UpdateCertificateTemplateDto,
    @Req() req: { user: { id: string } },
  ) {
    return this.service.update('certificate', id, dto, req.user.id);
  }
  @Patch(':id/set-default')
  @RequirePermission('certificate', 'create')
  setDefault(@Param('id') id: string) {
    return this.service.setDefault('certificate', id);
  }
  @Patch(':id/archive') @RequirePermission('certificate', 'create') archive(
    @Param('id') id: string,
  ) {
    return this.service.archive('certificate', id);
  }
  @Delete(':id') @RequirePermission('certificate', 'delete') remove(
    @Param('id') id: string,
  ) {
    return this.service.remove('certificate', id);
  }
}
