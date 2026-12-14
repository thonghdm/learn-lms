import {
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
import { AdminOverviewService } from './admin-overview.service';
import { ReportDataService } from './report-data.service';
import { OverviewQueryDto, ReportQueryDto } from './overview.dto';
@Controller('admin/overview')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequirePermission('dashboard', 'view')
export class AdminOverviewController {
  constructor(
    private readonly service: AdminOverviewService,
    private readonly reports: ReportDataService,
  ) {}
  @Get('summary')
  summary(@Req() req, @Query() q: OverviewQueryDto) {
    return this.service.summary(req.user.id, q.days, q.refresh === 'true');
  }
  @Get('reports/progress') progress(@Query() q: ReportQueryDto) {
    return this.reports.report('progress', q);
  }
  @Get('reports/progress/export.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="progress.csv"')
  progressCsv(@Query() q: ReportQueryDto) {
    return this.reports.report('progress', q, true);
  }
  @Get('reports/assessments') assessments(@Query() q: ReportQueryDto) {
    return this.reports.report('assessments', q);
  }
  @Get('reports/assessments/export.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="assessments.csv"')
  assessmentsCsv(@Query() q: ReportQueryDto) {
    return this.reports.report('assessments', q, true);
  }
  @Get('reports/units') units(@Query() q: ReportQueryDto) {
    return this.reports.report('units', q);
  }
  @Get('reports/units/export.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="units.csv"')
  unitsCsv(@Query() q: ReportQueryDto) {
    return this.reports.report('units', q, true);
  }
  @Get('reports/repeat-views') repeat_views(@Query() q: ReportQueryDto) {
    return this.reports.report('repeat-views', q);
  }
  @Get('reports/repeat-views/export.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="repeat-views.csv"')
  repeat_viewsCsv(@Query() q: ReportQueryDto) {
    return this.reports.report('repeat-views', q, true);
  }
  @Get('reports/satisfaction') satisfaction(@Query() q: ReportQueryDto) {
    return this.reports.report('satisfaction', q);
  }
  @Get('reports/satisfaction/export.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="satisfaction.csv"')
  satisfactionCsv(@Query() q: ReportQueryDto) {
    return this.reports.report('satisfaction', q, true);
  }
}
