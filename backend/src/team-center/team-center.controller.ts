import { Controller, Get, Header, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import {
  filterValue,
  ReportDataService,
  ReportName,
} from '../admin/overview/report-data.service';
import { UnitTreeReportService } from '../admin/overview/unit-tree-report.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  TeamReportQueryDto,
  TeamRequest,
  TeamUnitsQueryDto,
} from './team-center.dto';
import { TeamManagerGuard } from './team-manager.guard';
import {
  ACADEMIC_ORGANIZATION_ID,
  TeamScopeService,
} from './team-scope.service';

@Controller('team-center')
@UseGuards(JwtAuthGuard)
export class TeamCenterController {
  constructor(
    private readonly scope: TeamScopeService,
    private readonly reports: ReportDataService,
    private readonly unitTree: UnitTreeReportService,
    private readonly db: PrismaService,
  ) {}

  @Get('scope')
  getScope(@Req() req: { user: { id: string } }) {
    return this.scope.getScopeSummary(req.user.id);
  }

  @Get('filters')
  @UseGuards(TeamManagerGuard)
  async filters(@Req() req: TeamRequest) {
    const [units, courses] = await Promise.all([
      this.db.orgUnit.findMany({
        where: { id: { in: req.managedOrgUnitIds } },
        select: {
          id: true,
          code: true,
          nameI18n: true,
          type: true,
          parentId: true,
        },
        orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
      }),
      this.db.course.findMany({
        where: {
          organizationId: ACADEMIC_ORGANIZATION_ID,
          status: 'PUBLISHED',
        },
        select: { id: true, title: true, code: true },
        orderBy: { title: 'asc' },
      }),
    ]);
    return { units, courses };
  }

  @Get('reports/units')
  @UseGuards(TeamManagerGuard)
  async units(@Req() req: TeamRequest, @Query() q: TeamUnitsQueryDto) {
    return this.unitTree.buildUnitReport(await this.unitParams(req, q));
  }

  @Get('reports/units/export.csv')
  @UseGuards(TeamManagerGuard)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="units.csv"')
  async unitsCsv(@Req() req: TeamRequest, @Query() q: TeamUnitsQueryDto) {
    const { tree } = await this.unitTree.buildUnitReport(
      await this.unitParams(req, q),
    );
    return this.unitTree.flattenForCsv(tree);
  }

  @Get('reports/repeat-views')
  @UseGuards(TeamManagerGuard)
  repeatViews(@Req() req: TeamRequest, @Query() q: TeamReportQueryDto) {
    return this.scoped(req, 'repeat-views', q, false);
  }

  @Get('reports/repeat-views/export.csv')
  @UseGuards(TeamManagerGuard)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="repeat-views.csv"')
  repeatViewsCsv(@Req() req: TeamRequest, @Query() q: TeamReportQueryDto) {
    return this.scoped(req, 'repeat-views', q, true);
  }

  @Get('reports/satisfaction')
  @UseGuards(TeamManagerGuard)
  satisfaction(@Req() req: TeamRequest, @Query() q: TeamReportQueryDto) {
    return this.scoped(req, 'satisfaction', q, false);
  }

  @Get('reports/satisfaction/export.csv')
  @UseGuards(TeamManagerGuard)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="satisfaction.csv"')
  satisfactionCsv(@Req() req: TeamRequest, @Query() q: TeamReportQueryDto) {
    return this.scoped(req, 'satisfaction', q, true);
  }

  private async unitParams(req: TeamRequest, q: TeamUnitsQueryDto) {
    const rootOrgUnitId = filterValue(q.orgUnitId) ? q.orgUnitId : undefined;
    if (rootOrgUnitId)
      await this.scope.assertOrgUnitInScope(
        req.user.id,
        rootOrgUnitId,
        req.managedOrgUnitIds,
      );
    return {
      allowedOrgUnitIds: req.managedOrgUnitIds,
      rootOrgUnitId,
      courseId: filterValue(q.courseId) ? q.courseId : undefined,
      search: q.search,
    };
  }

  /** Narrows the scope to the requested unit subtree (403 when outside the manager's scope). */
  private async scoped(
    req: TeamRequest,
    name: ReportName,
    q: TeamReportQueryDto,
    exportCsv: boolean,
  ) {
    const allowedOrgUnitIds = filterValue(q.orgUnitId)
      ? await this.scope.assertOrgUnitInScope(
          req.user.id,
          q.orgUnitId!,
          req.managedOrgUnitIds,
        )
      : req.managedOrgUnitIds;
    // The subtree is already resolved; drop orgUnitId so it is not applied twice.
    return this.reports.report(
      name,
      { ...q, orgUnitId: undefined },
      exportCsv,
      { allowedOrgUnitIds },
    );
  }
}
