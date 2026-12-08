import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { pagination } from '../courses/course-builder.helpers';
import { csvCell } from '../../organizations/training-policy';
import { ReportQueryDto } from './overview.dto';
export const academic = 'default-academic';
export const academicUser: Prisma.UserWhereInput = {
  memberships: { some: { organizationId: academic } },
};
export const filterValue = (v?: string) => !!v && v !== 'ALL';
export type ReportName =
  'progress' | 'assessments' | 'units' | 'repeat-views' | 'satisfaction';
type Row = Record<string, unknown>;
const reportLearner = {
  id: true,
  username: true,
  email: true,
  employeeCode: true,
  orgUnit: { select: { nameI18n: true } },
} as const;
export function reportCsv(rows: Row[], emptyColumns: string[] = []) {
  const columns = rows.length
    ? [...new Set(rows.flatMap((row) => Object.keys(row)))]
    : emptyColumns;
  const cell = (v: unknown) =>
    csvCell(
      v instanceof Date
        ? v.toISOString()
        : v && typeof v === 'object'
          ? JSON.stringify(v)
          : v,
    );
  return (
    '\ufeff' +
    [
      columns.map(csvCell).join(','),
      ...rows.map((row) => columns.map((c) => cell(row[c])).join(',')),
    ].join('\r\n')
  );
}
@Injectable()
export class ReportDataService {
  constructor(private readonly db: PrismaService) {}
  private users(q: ReportQueryDto): Prisma.UserWhereInput {
    const search = q.search?.trim();
    return {
      ...academicUser,
      ...(filterValue(q.orgUnitId) ? { orgUnitId: q.orgUnitId } : {}),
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
            })),
          }
        : {}),
    };
  }
  private courses(q: ReportQueryDto): Prisma.CourseWhereInput {
    return {
      organizationId: academic,
      ...(filterValue(q.courseId) ? { id: q.courseId } : {}),
      ...(filterValue(q.enrollmentType)
        ? {
            enrollmentMode: q.enrollmentType as
              'PUBLIC' | 'ASSIGNED_ONLY' | 'APPROVAL_REQUIRED',
          }
        : {}),
    };
  }
  async report(name: ReportName, q: ReportQueryDto, exportCsv = false) {
    const rows = await this.rows(name, q);
    let summary: Record<string, number> = { total: rows.length };
    if (name === 'satisfaction')
      summary = { averageRating: 0, npsScore: 0, totalResponses: 0 };
    if (name === 'progress')
      summary = {
        total: rows.length,
        completed: rows.filter((r) => r.status === 'COMPLETED').length,
        averageProgress: rows.length
          ? rows.reduce((n, r) => n + Number(r.progress), 0) / rows.length
          : 0,
      };
    if (name === 'assessments')
      summary = {
        totalAttempts: rows.length,
        passed: rows.filter((r) => r.passed).length,
        averageScore: rows.length
          ? rows.reduce((n, r) => n + Number(r.score), 0) / rows.length
          : 0,
      };
    if (name === 'repeat-views')
      summary = {
        total: rows.length,
        totalViews: rows.reduce((n, r) => n + Number(r.viewCount), 0),
      };
    if (exportCsv)
      return reportCsv(
        rows,
        name === 'satisfaction'
          ? [
              'courseId',
              'courseTitle',
              'employeeCode',
              'orgUnitName',
              'rating',
              'npsScore',
              'submittedAt',
            ]
          : name === 'units'
            ? [
                'unitId',
                'orgUnitName',
                'employeeCode',
                'totalUsers',
                'totalEnrollments',
                'completedEnrollments',
                'averageProgress',
              ]
            : ['employeeCode', 'orgUnitName', 'id'],
      );
    const { page, pageSize } = q;
    return {
      summary,
      items: rows.slice((page - 1) * pageSize, page * pageSize),
      pagination: pagination(page, pageSize, rows.length),
    };
  }
  private async rows(name: ReportName, q: ReportQueryDto): Promise<Row[]> {
    if (name === 'satisfaction') return [];
    if (name === 'progress') {
      const enrollments = await this.db.enrollment.findMany({
        where: { user: this.users(q), course: this.courses(q) },
        select: {
          id: true,
          progress: true,
          status: true,
          user: { select: reportLearner },
          course: {
            select: {
              id: true,
              title: true,
              enrollmentMode: true,
              lessons: {
                select: { id: true, title: true },
                orderBy: [{ order: 'asc' }, { id: 'asc' }],
              },
            },
          },
        },
        orderBy: { id: 'asc' },
      });
      const progress = await this.db.videoProgress.findMany({
        where: { user: this.users(q), course: this.courses(q) },
        select: {
          userId: true,
          courseId: true,
          lessonId: true,
          completed: true,
          watchTime: true,
        },
      });
      const byUserLesson = new Map(
        progress.map((p) => [p.userId + ':' + p.lessonId, p]),
      );
      const rows = enrollments.flatMap((e) => {
        const base = {
          enrollmentId: e.id,
          userId: e.user.id,
          username: e.user.username,
          email: e.user.email,
          employeeCode: e.user.employeeCode,
          orgUnitName: e.user.orgUnit?.nameI18n ?? null,
          courseId: e.course.id,
          courseTitle: e.course.title,
          enrollmentType: e.course.enrollmentMode,
        };
        if (q.mode === 'chapter')
          return e.course.lessons.map((l) => {
            const p = byUserLesson.get(e.user.id + ':' + l.id);
            const value = p?.completed ? 100 : 0;
            return {
              ...base,
              chapterId: l.id,
              chapterTitle: l.title,
              progress: value,
              status: p?.completed
                ? 'COMPLETED'
                : p?.watchTime
                  ? 'IN_PROGRESS'
                  : 'NOT_STARTED',
              watchTime: p?.watchTime ?? 0,
            };
          });
        return [
          {
            ...base,
            chapterId: null,
            chapterTitle: null,
            progress: e.progress,
            status:
              e.progress >= 100
                ? 'COMPLETED'
                : e.progress > 0
                  ? 'IN_PROGRESS'
                  : 'NOT_STARTED',
            watchTime: progress
              .filter(
                (p) => p.userId === e.user.id && p.courseId === e.course.id,
              )
              .reduce((n, p) => n + p.watchTime, 0),
          },
        ];
      });
      return filterValue(q.status)
        ? rows.filter((r) => r.status === q.status!.toUpperCase())
        : rows;
    }
    if (name === 'repeat-views') {
      const rows = await this.db.videoProgress.findMany({
        where: {
          user: this.users(q),
          course: this.courses(q),
          viewCount: { gte: q.minViews },
        },
        select: {
          id: true,
          viewCount: true,
          watchTime: true,
          completed: true,
          user: { select: reportLearner },
          course: { select: { id: true, title: true } },
          lesson: { select: { id: true, title: true, courseId: true } },
        },
        orderBy: { id: 'asc' },
      });
      return rows
        .filter((r) => r.lesson.courseId === r.course.id)
        .map((r) => ({
          id: r.id,
          userId: r.user.id,
          username: r.user.username,
          email: r.user.email,
          employeeCode: r.user.employeeCode,
          orgUnitName: r.user.orgUnit?.nameI18n ?? null,
          courseId: r.course.id,
          courseTitle: r.course.title,
          chapterId: r.lesson.id,
          chapterTitle: r.lesson.title,
          viewCount: r.viewCount,
          watchTime: r.watchTime,
          completed: r.completed,
        }));
    }
    if (name === 'assessments') {
      const users = await this.db.user.findMany({
        where: this.users(q),
        select: reportLearner,
      });
      const userMap = new Map(users.map((u) => [u.id, u]));
      const where: Prisma.AssessmentAttemptWhereInput = {
        userId: { in: users.map((u) => u.id) },
        ...(filterValue(q.assessmentId)
          ? { assessmentId: q.assessmentId }
          : {}),
        ...(filterValue(q.status)
          ? { passed: ['PASS', 'PASSED'].includes(q.status!.toUpperCase()) }
          : {}),
        assessment: {
          AND: [
            {
              OR: [
                { courseLinks: { none: {} } },
                {
                  courseLinks: {
                    some: { course: { organizationId: academic } },
                  },
                },
              ],
            },
            ...(filterValue(q.courseId)
              ? [
                  {
                    courseLinks: {
                      some: {
                        courseId: q.courseId,
                        course: { organizationId: academic },
                      },
                    },
                  },
                ]
              : []),
          ],
        },
      };
      const rows = await this.db.assessmentAttempt.findMany({
        where,
        select: {
          id: true,
          userId: true,
          score: true,
          maxScore: true,
          passed: true,
          submittedAt: true,
          assessment: { select: { id: true, title: true } },
        },
        orderBy: [{ submittedAt: 'desc' }, { id: 'asc' }],
      });
      return rows.map((r) => ({
        id: r.id,
        userId: r.userId,
        username: userMap.get(r.userId)!.username,
        email: userMap.get(r.userId)!.email,
        employeeCode: userMap.get(r.userId)!.employeeCode,
        orgUnitName: userMap.get(r.userId)!.orgUnit?.nameI18n ?? null,
        assessmentId: r.assessment.id,
        assessmentTitle: r.assessment.title,
        score: r.score,
        maxScore: r.maxScore,
        passed: r.passed,
        submittedAt: r.submittedAt,
      }));
    }
    const units = await this.db.orgUnit.findMany({
      where: { ...(filterValue(q.orgUnitId) ? { id: q.orgUnitId } : {}) },
      select: { id: true, nameI18n: true, code: true },
      orderBy: { id: 'asc' },
    });
    const groups = await this.db.user.findMany({
      where: academicUser,
      select: {
        id: true,
        orgUnitId: true,
        enrollments: {
          where: { course: this.courses(q) },
          select: { progress: true },
        },
      },
    });
    const search = q.search?.trim().toLowerCase();
    return units
      .filter(
        (u) =>
          !search ||
          u.code.toLowerCase().includes(search) ||
          Object.values(u.nameI18n ?? {}).some((v) =>
            String(v).toLowerCase().includes(search),
          ),
      )
      .map((unit) => {
        const users = groups.filter((u) => u.orgUnitId === unit.id),
          enrollments = users.flatMap((u) => u.enrollments);
        return {
          unitId: unit.id,
          unitNameI18n: unit.nameI18n,
          orgUnitName: unit.nameI18n,
          employeeCode: null,
          totalUsers: users.length,
          totalEnrollments: enrollments.length,
          completedEnrollments: enrollments.filter((e) => e.progress >= 100)
            .length,
          averageProgress: enrollments.length
            ? enrollments.reduce((n, e) => n + e.progress, 0) /
              enrollments.length
            : 0,
        };
      });
  }
}
