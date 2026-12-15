import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { PermissionsGuard } from '../../rbac/permissions.guard';
import { RequirePermission } from '../../rbac/permissions.decorator';
import { AdminLogsService } from './admin-logs.service';
import { EmailLogsQueryDto, RetryEmailLogDto } from './email-logs.dto';

@Controller('admin/email-logs')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequirePermission('email_log', 'view')
export class AdminLogsController {
  constructor(private readonly service: AdminLogsService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  list(@Req() req: { user: { id: string } }, @Query() q: EmailLogsQueryDto) {
    return this.service.list(req.user.id, q);
  }

  @Get('export.csv')
  @Header('Cache-Control', 'private, no-store')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="email-logs.csv"')
  exportCsv(
    @Req() req: { user: { id: string } },
    @Query() q: EmailLogsQueryDto,
  ) {
    return this.service.exportCsv(req.user.id, q);
  }

  @Post(':id/retry')
  retry(
    @Req() req: { user: { id: string } },
    @Param('id') id: string,
    @Body() dto?: RetryEmailLogDto,
  ) {
    return this.service.retry(req.user.id, id, dto);
  }
}
