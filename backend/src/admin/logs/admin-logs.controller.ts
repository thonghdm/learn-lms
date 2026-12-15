import {
  Controller,
  Get,
  Header,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { PermissionsGuard } from '../../rbac/permissions.guard';
import { RequirePermission } from '../../rbac/permissions.decorator';
import { AdminLogsService } from './admin-logs.service';
import { EmailLogsQueryDto } from './email-logs.dto';
@Controller('admin/email-logs')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequirePermission('email_log', 'view')
export class AdminLogsController {
  constructor(private readonly service: AdminLogsService) {}
  @Get()
  @Header('Cache-Control', 'private, no-store')
  list(@Query() q: EmailLogsQueryDto) {
    return this.service.list(q);
  }
  @Get('export.csv')
  @Header('Cache-Control', 'private, no-store')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="email-logs.csv"')
  exportCsv(@Query() q: EmailLogsQueryDto) {
    return this.service.exportCsv(q);
  }
  @Post(':id/retry') retry(@Param('id') id: string) {
    return this.service.retry(id);
  }
}
