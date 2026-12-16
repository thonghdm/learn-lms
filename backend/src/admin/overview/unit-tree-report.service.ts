import { Injectable, Logger, PayloadTooLargeException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { csvCell } from '../../organizations/training-policy';
import {
  CourseProgressBatchService,
  EvaluatedEnrollment,
} from './course-progress-batch.service';

const ACADEMIC_ORGANIZATION_ID = 'default-academic';

export interface UnitReportParams {
  allowedOrgUnitIds?: string[];
  rootOrgUnitId?: string;
  courseId?: string;
  search?: string;
}

export interface UnitMetrics {
  employeeCount: number;
  requiredEnrollments: number;
  completedEnrollments: number;
  notCompletedEnrollments: number;
  completionRate: number;
  overdueEnrollments: number;
  averageProgress: number;
}

export interface UnitTreeRow extends UnitMetrics {
  id: string;
  orgUnitId: string;
  code: string;
  nameI18n: unknown;
  isDirectRow: boolean;
  depth: number;
  children: UnitTreeRow[];
}

export interface UnitReportSummary {
  completionRate: number;
  distinctEmployees: number;
  totalEnrollments: number;
  completedEnrollments: number;
  overdueEnrollments: number;
  averageProgress: number;
}

export interface UnitReportResult {
  summary: UnitReportSummary;
  tree: UnitTreeRow[];
}

interface UnitNode {
  id: string;
  code: string;
  nameI18n: unknown;
  parentId: string | null;
  sortOrder: number;
}

interface UserEntry {
  id: string;
  orgUnitId: string;
}

const unitName = (nameI18n: unknown, fallback: string, locale: string) => {
  const n = (nameI18n ?? {}) as Record<string, unknown>;
  for (const key of [locale, 'vi', 'en', 'zh-TW'])
    if (typeof n[key] === 'string' && n[key]) return n[key] as string;
  return fallback;
};

@Injectable()
export class UnitTreeReportService {
  private readonly logger = new Logger(UnitTreeReportService.name);

  constructor(
    private readonly db: PrismaService,
    private readonly progress: CourseProgressBatchService,
  ) {}

  async buildUnitReport(params: UnitReportParams): Promise<UnitReportResult> {
    const allUnits = await this.db.orgUnit.findMany({
      where: {
        active: true,
        ...(params.allowedOrgUnitIds
          ? { id: { in: params.allowedOrgUnitIds } }
          : {}),
      },
      select: {
        id: true,
        code: true,
        nameI18n: true,
        parentId: true,
        sortOrder: true,
      },
      orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
    });
    const allowed = params.allowedOrgUnitIds
      ? new Set(params.allowedOrgUnitIds)
      : null;
    const inScope = allUnits.filter((u) => !allowed || allowed.has(u.id));
    const scopeIds = new Set(inScope.map((u) => u.id));
    const childrenOf = new Map<string, UnitNode[]>();
    for (const u of inScope) {
      if (!u.parentId || !scopeIds.has(u.parentId)) continue;
      const list = childrenOf.get(u.parentId) ?? [];
      list.push(u);
      childrenOf.set(u.parentId, list);
    }
    const roots = params.rootOrgUnitId
      ? inScope.filter((u) => u.id === params.rootOrgUnitId)
      : inScope.filter((u) => !u.parentId || !scopeIds.has(u.parentId));

    // Units reachable from the chosen roots (guards against corrupted cycles).
    const reachable = new Set<string>();
    const stack = roots.map((r) => r.id);
    while (stack.length) {
      const id = stack.pop()!;
      if (reachable.has(id)) continue;
      reachable.add(id);
      for (const c of childrenOf.get(id) ?? []) stack.push(c.id);
    }
    if (!params.rootOrgUnitId && reachable.size < inScope.length) {
      const unreachable = inScope.filter((u) => !reachable.has(u.id));
      const sampleCodes = unreachable.slice(0, 5).map((u) => u.code);
      this.logger.warn(
        `Skipped ${unreachable.length} unreachable active org units due to malformed hierarchy: ${sampleCodes.join(', ')}`,
      );
    }

    const search = params.search?.trim();
    const users: UserEntry[] = reachable.size
      ? ((await this.db.user.findMany({
          where: {
            active: true,
            orgUnitId: { in: [...reachable] },
            memberships: {
              some: { organizationId: ACADEMIC_ORGANIZATION_ID, active: true },
            },
            ...(search
              ? {
                  OR: [
                    'username',
                    'email',
                    'firstName',
                    'lastName',
                    'employeeCode',
                  ].map((field) => ({
                    [field]: { contains: search, mode: 'insensitive' },
                  })) as Prisma.UserWhereInput[],
                }
              : {}),
          },
          select: { id: true, orgUnitId: true },
        })) as UserEntry[])
      : [];

    const enrollments = users.length
      ? await this.db.enrollment.findMany({
          where: {
            userId: { in: users.map((u) => u.id) },
            status: 'ACTIVE',
            course: {
              organizationId: ACADEMIC_ORGANIZATION_ID,
              status: 'PUBLISHED',
              ...(params.courseId && params.courseId !== 'ALL'
                ? { id: params.courseId }
                : {}),
            },
          },
          select: {
            id: true,
            userId: true,
            courseId: true,
            progress: true,
            dueAt: true,
          },
        })
      : [];
    const evaluated = await this.progress.evaluateEnrollments(enrollments);
    const byUser = new Map<string, EvaluatedEnrollment[]>();
    for (const e of enrollments) {
      const ev = evaluated.get(e.id);
      if (!ev) continue;
      const list = byUser.get(e.userId) ?? [];
      list.push(ev);
      byUser.set(e.userId, list);
    }

    const directUsers = new Map<string, string[]>();
    for (const u of users) {
      const list = directUsers.get(u.orgUnitId) ?? [];
      list.push(u.id);
      directUsers.set(u.orgUnitId, list);
    }
    const metricsFor = (userIds: Iterable<string>): UnitMetrics => {
      const ids = new Set(userIds);
      let required = 0;
      let completed = 0;
      let overdue = 0;
      let progressSum = 0;
      for (const id of ids)
        for (const ev of byUser.get(id) ?? []) {
          required++;
          if (ev.completed) completed++;
          if (ev.overdue) overdue++;
          progressSum += ev.progress;
        }
      return {
        employeeCount: ids.size,
        requiredEnrollments: required,
        completedEnrollments: completed,
        notCompletedEnrollments: required - completed,
        completionRate: required ? Math.round((completed / required) * 100) : 0,
        overdueEnrollments: overdue,
        averageProgress: required ? Math.round(progressSum / required) : 0,
      };
    };

    const build = (
      unit: UnitNode,
      depth: number,
      path: Set<string>,
    ): { row: UnitTreeRow; userIds: Set<string> } => {
      const nextPath = new Set(path).add(unit.id);
      const own = directUsers.get(unit.id) ?? [];
      const userIds = new Set(own);
      const children: UnitTreeRow[] = [];
      const kids = (childrenOf.get(unit.id) ?? []).filter(
        (c) => !nextPath.has(c.id),
      );
      for (const child of kids) {
        const built = build(child, depth + 1, nextPath);
        children.push(built.row);
        for (const id of built.userIds) userIds.add(id);
      }
      if (children.length && own.length)
        children.unshift({
          ...metricsFor(own),
          id: `${unit.id}::direct`,
          orgUnitId: unit.id,
          code: unit.code,
          nameI18n: unit.nameI18n,
          isDirectRow: true,
          depth: depth + 1,
          children: [],
        });
      return {
        userIds,
        row: {
          ...metricsFor(userIds),
          id: unit.id,
          orgUnitId: unit.id,
          code: unit.code,
          nameI18n: unit.nameI18n,
          isDirectRow: false,
          depth,
          children,
        },
      };
    };

    const tree: UnitTreeRow[] = [];
    const allUserIds = new Set<string>();
    for (const root of roots) {
      const built = build(root, 0, new Set());
      tree.push(built.row);
      for (const id of built.userIds) allUserIds.add(id);
    }
    const total = metricsFor(allUserIds);
    return {
      tree,
      summary: {
        completionRate: total.completionRate,
        distinctEmployees: total.employeeCount,
        totalEnrollments: total.requiredEnrollments,
        completedEnrollments: total.completedEnrollments,
        overdueEnrollments: total.overdueEnrollments,
        averageProgress: total.averageProgress,
      },
    };
  }

  flattenForCsv(
    tree: UnitTreeRow[],
    locale: 'vi' | 'en' | 'zh-TW' = 'vi',
    directLabel = '(trực thuộc)',
    maxRows = Infinity,
  ): string {
    const headers = {
      vi: [
        'Đơn vị',
        'Nhân viên',
        'Lượt ghi danh đang hoạt động',
        'Hoàn thành',
        'Chưa hoàn thành',
        'Tỷ lệ hoàn thành (%)',
        'Quá hạn',
        'Tiến độ trung bình (%)',
      ],
      en: [
        'Unit',
        'Employees',
        'Active enrollments',
        'Completed',
        'Not completed',
        'Completion rate (%)',
        'Overdue',
        'Average progress (%)',
      ],
      'zh-TW': [
        '單位',
        '員工',
        '有效選課數',
        '已完成',
        '未完成',
        '完成率 (%)',
        '已逾期',
        '平均進度 (%)',
      ],
    }[locale];
    const header = [...headers];
    const lines: string[] = [header.map(csvCell).join(',')];
    const walk = (rows: UnitTreeRow[]) => {
      for (const r of rows) {
        if (lines.length > maxRows)
          throw new PayloadTooLargeException(
            `CSV export exceeds the ${maxRows.toLocaleString()} row limit. Narrow the filters and try again.`,
          );
        const name =
          unitName(r.nameI18n, r.code, locale) +
          (r.isDirectRow ? ` ${directLabel}` : '');
        lines.push(
          [
            `${'  '.repeat(r.depth)}${name}`,
            r.employeeCount,
            r.requiredEnrollments,
            r.completedEnrollments,
            r.notCompletedEnrollments,
            r.completionRate,
            r.overdueEnrollments,
            r.averageProgress,
          ]
            .map(csvCell)
            .join(','),
        );
        walk(r.children);
      }
    };
    walk(tree);
    return '\ufeff' + lines.join('\r\n');
  }
}
