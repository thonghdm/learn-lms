import { resultScope } from '../assessments/result-scope';
import { PrismaService } from '../../prisma/prisma.service';
import {
  Controller,
  ForbiddenException,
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
import { filterValue, ReportDataService } from './report-data.service';
import { OverviewQueryDto, ReportQueryDto } from './overview.dto';
@Controller('admin/overview')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequirePermission('dashboard', 'view')
export class AdminOverviewController {
  constructor(
    private readonly service: AdminOverviewService,
    private readonly db: PrismaService,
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
  @Get('reports/assessments') async assessments(
    @Req() req,
    @Query() q: ReportQueryDto,
  ) {
    return this.reports.report(
      'assessments',
      q,
      false,
      await resultScope(this.db, req.user.id, 'view', 'dashboard'),
    );
  }
  @Get('reports/assessments/export.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="assessments.csv"')
  async assessmentsCsv(@Req() req, @Query() q: ReportQueryDto) {
    return this.reports.report(
      'assessments',
      q,
      true,
      await resultScope(this.db, req.user.id, 'view', 'dashboard'),
    );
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
  @Get('reports/satisfaction')
  @Header('Cache-Control', 'private, no-store')
  async satisfaction(@Req() req, @Query() q: ReportQueryDto) {
    const scope = await resultScope(this.db, req.user.id, 'view', 'dashboard');
    if (
      scope.allowedOrgUnitIds &&
      filterValue(q.orgUnitId) &&
      !scope.allowedOrgUnitIds.includes(q.orgUnitId!)
    ) {
      throw new ForbiddenException(
        'Organization unit is outside your managed scope',
      );
    }
    return this.reports.report('satisfaction', q, false, scope);
  }
  @Get('reports/satisfaction/export.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="satisfaction.csv"')
  @Header('Cache-Control', 'private, no-store')
  async satisfactionCsv(@Req() req, @Query() q: ReportQueryDto) {
    const scope = await resultScope(this.db, req.user.id, 'view', 'dashboard');
    if (
      scope.allowedOrgUnitIds &&
      filterValue(q.orgUnitId) &&
      !scope.allowedOrgUnitIds.includes(q.orgUnitId!)
    ) {
      throw new ForbiddenException(
        'Organization unit is outside your managed scope',
      );
    }
    return this.reports.report('satisfaction', q, true, scope);
  }
}
