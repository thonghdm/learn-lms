import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  ForbiddenException,
  UseGuards,
} from '@nestjs/common';
import { CertificatesAdminService } from '../admin/certificates/certificates-admin.service';
import {
  ApprovalsQueryDto,
  ReviewCertificateDto,
} from '../admin/certificates/template.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { courseDisplayOrder } from '../courses/course-display-order';
import {
  filterValue,
  REPORT_CSV_MAX_ROWS,
  ReportDataService,
  ReportName,
} from '../admin/overview/report-data.service';
import { UnitTreeReportService } from '../admin/overview/unit-tree-report.service';
import { PrismaService } from '../prisma/prisma.service';
import { TeamReportQueryDto, TeamRequest } from './team-center.dto';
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
    private readonly certificates: CertificatesAdminService,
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
        orderBy: courseDisplayOrder,
      }),
    ]);
    return { units, courses };
  }

  @Get('reports/units')
  @Header('Cache-Control', 'private, no-store')
  @UseGuards(TeamManagerGuard)
  async units(@Req() req: TeamRequest, @Query() q: TeamReportQueryDto) {
    return this.unitTree.buildUnitReport(await this.unitParams(req, q));
  }

  @Get('reports/units/export.csv')
  @Header('Cache-Control', 'private, no-store')
  @UseGuards(TeamManagerGuard)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="units.csv"')
  async unitsCsv(@Req() req: TeamRequest, @Query() q: TeamReportQueryDto) {
    const { tree } = await this.unitTree.buildUnitReport(
      await this.unitParams(req, q),
    );
    const directLabels = {
      vi: '(trực thuộc)',
      en: '(direct)',
      'zh-TW': '(直屬)',
    } as const;
    const locale = q.locale ?? 'vi';
    return this.unitTree.flattenForCsv(
      tree,
      locale,
      directLabels[locale],
      REPORT_CSV_MAX_ROWS,
    );
  }

  @Get('reports/repeat-views')
  @Header('Cache-Control', 'private, no-store')
  @UseGuards(TeamManagerGuard)
  repeatViews(@Req() req: TeamRequest, @Query() q: TeamReportQueryDto) {
    return this.scoped(req, 'repeat-views', q, false);
  }

  @Get('reports/repeat-views/export.csv')
  @Header('Cache-Control', 'private, no-store')
  @UseGuards(TeamManagerGuard)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="repeat-views.csv"')
  repeatViewsCsv(@Req() req: TeamRequest, @Query() q: TeamReportQueryDto) {
    return this.scoped(req, 'repeat-views', q, true);
  }

  @Get('reports/satisfaction')
  @UseGuards(TeamManagerGuard)
  @Header('Cache-Control', 'private, no-store')
  satisfaction(@Req() req: TeamRequest, @Query() q: TeamReportQueryDto) {
    return this.scoped(req, 'satisfaction', q, false);
  }

  @Get('reports/satisfaction/export.csv')
  @UseGuards(TeamManagerGuard)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="satisfaction.csv"')
  @Header('Cache-Control', 'private, no-store')
  satisfactionCsv(@Req() req: TeamRequest, @Query() q: TeamReportQueryDto) {
    return this.scoped(req, 'satisfaction', q, true);
  }

  private async unitParams(req: TeamRequest, q: TeamReportQueryDto) {
    this.reports.validateReportQuery('units', q, true);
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

  @Get('certificates')
  @UseGuards(TeamManagerGuard)
  async certificateList(
    @Req() req: TeamRequest,
    @Query() q: ApprovalsQueryDto,
  ) {
    return this.certificates.list(
      q,
      await this.certificateScope(req, q.orgUnitId),
    );
  }

  @Get('certificates/:id/preview')
  @UseGuards(TeamManagerGuard)
  async certificatePreview(
    @Req() req: TeamRequest,
    @Param('id') id: string,
    @Query() q: ApprovalsQueryDto,
  ) {
    return this.certificates.preview(
      id,
      await this.certificateScope(req, q.orgUnitId),
    );
  }

  @Post('certificates/:id/approve')
  @HttpCode(200)
  @UseGuards(TeamManagerGuard)
  async certificateApprove(
    @Req() req: TeamRequest,
    @Param('id') id: string,
    @Body() dto: ReviewCertificateDto,
    @Query() q: ApprovalsQueryDto,
  ) {
    return this.certificates.review(
      id,
      req.user.id,
      'APPROVED',
      dto,
      await this.certificateScope(req, q.orgUnitId),
    );
  }

  @Post('certificates/:id/reject')
  @HttpCode(200)
  @UseGuards(TeamManagerGuard)
  async certificateReject(
    @Req() req: TeamRequest,
    @Param('id') id: string,
    @Body() dto: ReviewCertificateDto,
    @Query() q: ApprovalsQueryDto,
  ) {
    return this.certificates.review(
      id,
      req.user.id,
      'REJECTED',
      dto,
      await this.certificateScope(req, q.orgUnitId),
    );
  }

  private async certificateScope(req: TeamRequest, orgUnitId?: string) {
    const requestedOrgUnitId = filterValue(orgUnitId) ? orgUnitId : undefined;
    const allowedOrgUnitIds = requestedOrgUnitId
      ? await this.scope.assertOrgUnitInScope(
          req.user.id,
          requestedOrgUnitId,
          req.managedOrgUnitIds,
        )
      : req.managedOrgUnitIds;
    return {
      allowedOrgUnitIds,
      requestedOrgUnitId,
      actorId: req.user.id,
      enforceNonSelfReview: true,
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
    const result = await this.reports.report(
      name,
      { ...q, orgUnitId: undefined },
      exportCsv,
      { allowedOrgUnitIds },
      true,
    );
    if (exportCsv) {
      const current = new Set(await this.scope.getManagedOrgUnitIds(req.user.id));
      if (allowedOrgUnitIds.some(id => !current.has(id))) throw new ForbiddenException();
    }
    return result;
  }
}
