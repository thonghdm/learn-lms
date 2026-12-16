import { Controller, Get, Header, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AcademicAccess, RequirePermission } from '../rbac/permissions.decorator';
import { PermissionsGuard } from '../rbac/permissions.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AuditService } from './audit.service';
import { AuditLogsQueryDto } from './dto/audit-logs-query.dto';

@ApiTags('Admin Audit Logs')
@ApiBearerAuth()
@Controller('admin/audit-logs')
@AcademicAccess()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequirePermission('audit_log', 'view')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  list(@Req() req, @Query() query: AuditLogsQueryDto) {
    return this.auditService.query(req.user.id, query);
  }

  @Get('export.csv')
  @Header('Cache-Control', 'private, no-store')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="audit-logs.csv"')
  exportCsv(@Req() req, @Query() query: AuditLogsQueryDto) {
    return this.auditService.exportCsv(req.user.id, query);
  }
}
