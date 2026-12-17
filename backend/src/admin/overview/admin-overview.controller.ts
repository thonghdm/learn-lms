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
import { AcademicAccess, RequirePermission } from '../../rbac/permissions.decorator';
import { AdminOverviewService } from './admin-overview.service';
import { filterValue, ReportDataService } from './report-data.service';
import { OverviewQueryDto, ReportQueryDto } from './overview.dto';
@Controller('admin/overview')
@AcademicAccess()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequirePermission('dashboard', 'view')
export class AdminOverviewController {
  constructor(
    private readonly service: AdminOverviewService,
    private readonly db: PrismaService,
    private readonly reports: ReportDataService,
  ) {}

  private async resolveReportScope(actorId: string, orgUnitId?: string) {
    const scope = await resultScope(this.db, actorId, 'view', 'dashboard');
    if (
      scope.allowedOrgUnitIds &&
      filterValue(orgUnitId) &&
      !scope.allowedOrgUnitIds.includes(orgUnitId!)
    ) {
      throw new ForbiddenException(
        'Organization unit is outside your managed scope',
      );
    }
    return scope;
  }

  private async exportReport(actorId: string, name: Parameters<ReportDataService['report']>[0], q: ReportQueryDto) {
    const before = await this.resolveReportScope(actorId, q.orgUnitId);
    const csv = await this.reports.report(name, q, true, before, true);
    const after = await this.resolveReportScope(actorId, q.orgUnitId);
    const current = new Set(after.allowedOrgUnitIds);
    if (after.allowedOrgUnitIds && (!before.allowedOrgUnitIds || before.allowedOrgUnitIds.some(id => !current.has(id)))) {
      throw new ForbiddenException();
    }
    return csv;
  }

  @Get('summary')
  @Header('Cache-Control', 'private, no-store')
  summary(@Req() req, @Query() q: OverviewQueryDto) {
    return this.service.summary(req.user.id, q.days, q.refresh === 'true');
  }
  @Get('reports/progress')
  @Header('Cache-Control', 'private, no-store')
  async progress(@Req() req, @Query() q: ReportQueryDto) {
    return this.reports.report(
      'progress',
      q,
      false,
      await this.resolveReportScope(req.user.id, q.orgUnitId),
      true,
    );
  }
  @Get('reports/progress/export.csv')
  @Header('Cache-Control', 'private, no-store')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="progress.csv"')
  async progressCsv(@Req() req, @Query() q: ReportQueryDto) {
    return this.exportReport(req.user.id, 'progress', q);
  }
  @Get('reports/assessments')
  @Header('Cache-Control', 'private, no-store')
  async assessments(
    @Req() req,
    @Query() q: ReportQueryDto,
  ) {
    return this.reports.report(
      'assessments',
      q,
      false,
      await this.resolveReportScope(req.user.id, q.orgUnitId),
      true,
    );
  }
  @Get('reports/assessments/export.csv')
  @Header('Cache-Control', 'private, no-store')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="assessments.csv"')
  async assessmentsCsv(@Req() req, @Query() q: ReportQueryDto) {
    return this.exportReport(req.user.id, 'assessments', q);
  }
  @Get('reports/units')
  @Header('Cache-Control', 'private, no-store')
  async units(@Req() req, @Query() q: ReportQueryDto) {
    return this.reports.report(
      'units',
      q,
      false,
      await this.resolveReportScope(req.user.id, q.orgUnitId),
      true,
    );
  }
  @Get('reports/units/export.csv')
  @Header('Cache-Control', 'private, no-store')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="units.csv"')
  async unitsCsv(@Req() req, @Query() q: ReportQueryDto) {
    return this.exportReport(req.user.id, 'units', q);
  }
  @Get('reports/repeat-views')
  @Header('Cache-Control', 'private, no-store')
  async repeat_views(@Req() req, @Query() q: ReportQueryDto) {
    return this.reports.report(
      'repeat-views',
      q,
      false,
      await this.resolveReportScope(req.user.id, q.orgUnitId),
      true,
    );
  }
  @Get('reports/repeat-views/export.csv')
  @Header('Cache-Control', 'private, no-store')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="repeat-views.csv"')
  async repeat_viewsCsv(@Req() req, @Query() q: ReportQueryDto) {
    return this.exportReport(req.user.id, 'repeat-views', q);
  }
  @Get('reports/satisfaction')
  @Header('Cache-Control', 'private, no-store')
  async satisfaction(@Req() req, @Query() q: ReportQueryDto) {
    return this.reports.report(
      'satisfaction',
      q,
      false,
      await this.resolveReportScope(req.user.id, q.orgUnitId),
      true,
    );
  }
  @Get('reports/satisfaction/export.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="satisfaction.csv"')
  @Header('Cache-Control', 'private, no-store')
  async satisfactionCsv(@Req() req, @Query() q: ReportQueryDto) {
    return this.exportReport(req.user.id, 'satisfaction', q);
  }
}
