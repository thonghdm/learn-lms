import { activeAcademicUser } from '../team-center/team-scope.service';
import {
  accessibleAssessmentIds,
  academicAssessment,
  assessmentEligibility,
  expiredTimedAttempts,
} from './assessment-policy';
import {
  pendingSubmissionIds,
  submissionPolicy,
} from '../homework/submission-policy';
import { getCourseLocks } from '../progress/course-gate.util';
import {
  ancestorIdsFor,
  applicableRules,
  courseAudience,
} from '../enrollments/mandatory-course';
import { resolveEffectiveAppliedRulePairState } from '../admin/assignments/effective-rule-state';
import { visibleLearningCourse } from '../enrollments/active-enrollment';
import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { paginateArray, type PaginationQuery } from '../common/pagination';
import {
  AssessmentStatus,
  LearnerDashboard,
  LearnerDashboardStatus,
  MandatoryCourseItem,
  TodayFocusType,
} from './learner-dashboard.types';
import { computeCourseProgress } from './learning-progress.util';
import { fetchQualifyingAttendanceCourseIds } from '../progress/attendance-completion.helper';

const ACADEMIC_ORGANIZATION_ID = 'default-academic';
const DUE_SOON_DAYS = 7;

type CourseSnapshot = {
  id: string;
  title: string;
  code: string | null;
  imageUrl: string | null;
  deliveryMode: string;
  requireAttendanceForCompletion: boolean;
  lessons: { id: string; title: string; order: number }[];
  courseTags: { tag: { id: string; nameI18n: unknown } }[];
};

type RuleSnapshot = {
  targetType: 'INDIVIDUAL' | 'GROUP';
  id: string;
  course: CourseSnapshot | null;
  program: { courses: { course: CourseSnapshot }[] } | null;
  orgUnitIds: unknown;
  roleIds: unknown;
  userIds: unknown;
  dueAt: Date | null;
};

type AssessmentSnapshot = {
  visibility: string;
  id: string;
  title: string;
  availableFrom: Date | null;
  passScore: number;
  graded: boolean;
  allowRetake: boolean;
  timeLimitEnabled: boolean;
  timeLimitMinutes: number | null;
  _count: { questions: number };
  questions: { points: number }[];
  courseLinks: {
    courseId: string;
    placement: string;
    course: { title: string };
    chapter: { title: string; order: number } | null;
  }[];
};

type AssessmentAssignmentSnapshot = {
  dueAt: Date | null;
  orgUnitIds: unknown;
  roleIds: unknown;
  userIds: unknown;
  assessment: AssessmentSnapshot;
};

type CourseStats = {
  progress: number;
  status: LearnerDashboardStatus;
  completedLessonCount: number;
  nextLessonId: string | null;
};

type GroupBuilder = {
  key: string;
  sourceType: 'ROLE' | 'ORG_UNIT' | 'DIRECT';
  labelI18n: unknown | null;
  courseIds: Set<string>;
};

type PendingHomeworkItem = LearnerDashboard['pendingHomework'][number];

@Injectable()
export class LearnerDashboardService {
  constructor(private readonly db: PrismaService) {}

  async getDashboard(userId: string): Promise<LearnerDashboard> {
    const [learner, orgUnits, enrollments] = await Promise.all([
      this.db.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          memberships: {
            where: activeAcademicUser.memberships.some,
            select: { active: true },
          },
          firstName: true,
          lastName: true,
          username: true,
          orgUnitId: true,
          userRoles: {
            select: { roleId: true, role: { select: { nameI18n: true } } },
          },
        },
      }),
      this.db.orgUnit.findMany({
        select: { id: true, parentId: true, nameI18n: true },
      }),
      this.db.enrollment.findMany({
        where: {
          userId,
          status: 'ACTIVE',
          course: visibleLearningCourse(userId),
        },
        select: {
          courseId: true,
          progress: true,
          createdAt: true,
          course: {
            select: {
              id: true,
              title: true,
              code: true,
              imageUrl: true,
              deliveryMode: true,
              requireAttendanceForCompletion: true,
              lessons: {
                select: { id: true, title: true, order: true },
                orderBy: { order: 'asc' },
              },
              courseTags: {
                select: { tag: { select: { id: true, nameI18n: true } } },
              },
            },
          },
        },
      }),
    ]);

    if (!learner) throw new NotFoundException('Learner not found');

    const unitsById = new Map(orgUnits.map((unit) => [unit.id, unit]));
    const ancestorIds = ancestorIdsFor(learner.orgUnitId, unitsById);
    const roleIds = learner.userRoles.map(({ roleId }) => roleId);
    const visibleCourse = visibleLearningCourse(userId);
    const audienceFilter = {
      OR: [
        { userIds: { array_contains: [userId] } },
        ...roleIds.map((roleId) => ({
          roleIds: { array_contains: [roleId] },
        })),
        ...ancestorIds.map((orgUnitId) => ({
          orgUnitIds: { array_contains: [orgUnitId] },
        })),
      ],
    };

    const courseIds = enrollments.map((enrollment) => enrollment.courseId);
    const [
      videoProgress,
      rules,
      homework,
      assessmentAssignments,
      linkedAssessments,
      attempts,
      grants,
      timers,
      certificates,
      unreadNotifications,
      attendedCourseIds,
    ] = await Promise.all([
      courseIds.length > 0
        ? this.db.videoProgress.findMany({
            where: { userId, courseId: { in: courseIds } },
            select: {
              courseId: true,
              lessonId: true,
              completed: true,
              watchTime: true,
            },
          })
        : Promise.resolve([]),
      this.db.courseAssignmentRule.findMany({
        where: {
          policy: 'AUTO_ENROLL',
          AND: [
            {
              OR: [
                {
                  course: visibleCourse,
                },
                {
                  program: {
                    courses: {
                      some: {
                        course: visibleCourse,
                      },
                    },
                  },
                },
              ],
            },
            applicableRules,
            learner.memberships.length
              ? courseAudience(userId, roleIds, ancestorIds)
              : { id: { in: [] } },
          ],
        },
        select: {
          id: true,
          targetType: true,
          orgUnitIds: true,
          roleIds: true,
          userIds: true,
          dueAt: true,
          course: {
            select: {
              id: true,
              title: true,
              code: true,
              imageUrl: true,
              deliveryMode: true,
              requireAttendanceForCompletion: true,
              lessons: {
                select: { id: true, title: true, order: true },
                orderBy: { order: 'asc' },
              },
              courseTags: {
                select: { tag: { select: { id: true, nameI18n: true } } },
              },
            },
          },
          program: {
            select: {
              courses: {
                where: {
                  course: visibleCourse,
                },
                orderBy: { order: 'asc' },
                select: {
                  course: {
                    select: {
                      id: true,
                      title: true,
                      code: true,
                      imageUrl: true,
                      lessons: {
                        select: { id: true, title: true, order: true },
                        orderBy: { order: 'asc' },
                      },
                      courseTags: {
                        select: {
                          tag: { select: { id: true, nameI18n: true } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      }) as unknown as Promise<RuleSnapshot[]>,
      courseIds.length > 0
        ? this.db.homeworkAssignment.findMany({
            where: {
              courseId: { in: courseIds },
              status: 'PUBLISHED',
            },
            select: {
              id: true,
              courseId: true,
              title: true,
              availableFrom: true,
              dueAt: true,
              maxAttempts: true,
              allowResubmitBeforeReview: true,
              requiredForCompletion: true,
              course: { select: { title: true } },
              lesson: { select: { title: true, order: true } },
              submissions: {
                where: { userId },
                select: {
                  id: true,
                  currentStatus: true,
                  currentAttemptNumber: true,
                  additionalAttemptsGranted: true,
                  attempts: {
                    orderBy: { attemptNumber: 'desc' },
                    take: 1,
                    select: { resubmitDueAt: true, reviewNote: true },
                  },
                },
              },
            },
          })
        : Promise.resolve([]),
      this.db.assessmentAssignment.findMany({
        where: {
          AND: [
            { assessment: { ...academicAssessment, status: 'PUBLISHED' } },
            audienceFilter,
          ],
        },
        select: {
          dueAt: true,
          orgUnitIds: true,
          roleIds: true,
          userIds: true,
          assessment: {
            select: {
              id: true,
              title: true,
              availableFrom: true,
              passScore: true,
              graded: true,
              visibility: true,
              allowRetake: true,
              timeLimitEnabled: true,
              timeLimitMinutes: true,
              _count: { select: { questions: true } },
              questions: { select: { points: true } },
              courseLinks: {
                where: { course: visibleCourse },
                select: {
                  courseId: true,
                  placement: true,
                  course: { select: { title: true } },
                  chapter: { select: { title: true, order: true } },
                },
              },
            },
          },
        },
      }) as unknown as Promise<AssessmentAssignmentSnapshot[]>,
      courseIds.length > 0
        ? this.db.courseAssessmentLink.findMany({
            where: {
              courseId: { in: courseIds },
              assessment: { ...academicAssessment, status: 'PUBLISHED' },
            },
            select: {
              courseId: true,
              placement: true,
              requiredForCompletion: true,
              course: { select: { title: true } },
              chapter: { select: { title: true, order: true } },
              assessment: {
                select: {
                  id: true,
                  title: true,
                  availableFrom: true,
                  passScore: true,
                  graded: true,
                  visibility: true,
                  allowRetake: true,
                  timeLimitEnabled: true,
                  timeLimitMinutes: true,
                  _count: { select: { questions: true } },
                  questions: { select: { points: true } },
                  courseLinks: {
                    where: { course: visibleCourse },
                    select: {
                      courseId: true,
                      placement: true,
                      course: { select: { title: true } },
                      chapter: { select: { title: true, order: true } },
                    },
                  },
                },
              },
            },
          })
        : Promise.resolve([]),
      this.db.assessmentAttempt.findMany({
        where: { userId },
        select: {
          assessmentId: true,
          score: true,
          maxScore: true,
          passed: true,
          submittedAt: true,
        },
        orderBy: { submittedAt: 'desc' },
      }),
      this.db.assessmentAttemptGrant.findMany({
        where: { userId },
        select: { assessmentId: true, additionalAttemptsGranted: true },
      }),
      this.db.assessmentTimer.findMany({
        where: { userId },
        select: { assessmentId: true, expiresAt: true, expiredCount: true },
      }),
      courseIds.length > 0
        ? this.db.certificate.findMany({
            where: {
              organizationId: ACADEMIC_ORGANIZATION_ID,
              userId,
              courseId: { in: courseIds },
              approvalStatus: 'APPROVED',
            },
            select: { courseId: true },
          })
        : Promise.resolve([]),
      this.countVisibleUnreadNotifications(userId),
      fetchQualifyingAttendanceCourseIds(this.db, userId, courseIds),
    ]);
    const coursesById = new Map<string, CourseSnapshot>();
    for (const enrollment of enrollments)
      coursesById.set(enrollment.courseId, enrollment.course as CourseSnapshot);
    for (const rule of rules) {
      if (rule.course) coursesById.set(rule.course.id, rule.course);
      for (const item of rule.program?.courses ?? [])
        coursesById.set(item.course.id, item.course);
    }

    const progressByCourse = this.groupProgress(videoProgress);
    const enrollmentByCourse = new Map(
      enrollments.map((item) => [item.courseId, item]),
    );
    const requiredHomeworkByCourse = new Map<
      string,
      { total: number; approved: number }
    >();
    for (const row of homework) {
      if (!row.requiredForCompletion) continue;
      const entry = requiredHomeworkByCourse.get(row.courseId) ?? {
        total: 0,
        approved: 0,
      };
      entry.total += 1;
      if (row.submissions[0]?.currentStatus === 'APPROVED') entry.approved += 1;
      requiredHomeworkByCourse.set(row.courseId, entry);
    }
    const passedAssessmentIds = new Set(
      attempts.filter((a) => a.passed).map((a) => a.assessmentId),
    );
    const requiredAssessmentsByCourse = new Map<string, Set<string>>();
    for (const link of linkedAssessments) {
      if (!link.requiredForCompletion) continue;
      const set =
        requiredAssessmentsByCourse.get(link.courseId) ?? new Set<string>();
      set.add(link.assessment.id);
      requiredAssessmentsByCourse.set(link.courseId, set);
    }
    const statsByCourse = new Map<string, CourseStats>();
    const statsFor = (courseId: string) => {
      const existing = statsByCourse.get(courseId);
      if (existing) return existing;
      const course = coursesById.get(courseId);
      const enrollment = enrollmentByCourse.get(courseId);
      const hw = requiredHomeworkByCourse.get(courseId);
      const reqQuizIds = requiredAssessmentsByCourse.get(courseId);
      let reqQuizPassed = 0;
      if (reqQuizIds) {
        for (const id of reqQuizIds) {
          if (passedAssessmentIds.has(id)) reqQuizPassed += 1;
        }
      }
      const stats = this.courseStats(
        course,
        enrollment?.progress ?? 0,
        progressByCourse.get(courseId) ?? [],
        hw?.total ?? 0,
        hw?.approved ?? 0,
        reqQuizIds?.size ?? 0,
        reqQuizPassed,
        attendedCourseIds.has(courseId),
      );
      statsByCourse.set(courseId, stats);
      return stats;
    };

    const dueByCourse = new Map<string, Date | null>();
    const groups = new Map<string, GroupBuilder>();
    const activeRuleIds = rules.map((r) => r.id);
    const appliedOverrides = new Map<string, Date | null>();
    const withdrawnPairs = new Set<string>();
    if (activeRuleIds.length > 0) {
      const appliedItems = await this.db.assignmentOperationItem.findMany({
        where: {
          userId,
          status: { in: ['APPLIED', 'RETAINED', 'PROTECTED'] },
          operation: {
            organizationId: 'default-academic',
            ruleId: { in: activeRuleIds },
            status: {
              in: [
                'PENDING',
                'READY',
                'PROCESSING',
                'RETRY_PENDING',
                'NEEDS_REVIEW',
              ],
            },
          },
        },
        select: {
          courseId: true,
          status: true,
          operation: {
            select: {
              type: true,
              ruleId: true,
              proposedConfig: true,
            },
          },
        },
      });
      for (const item of appliedItems) {
        if (!item.operation.ruleId) continue;
        const key = `${item.operation.ruleId}:${item.courseId}`;
        const effective = resolveEffectiveAppliedRulePairState({
          operationType: item.operation.type,
          itemStatus: item.status,
          proposedConfig: item.operation.proposedConfig,
          userId,
          userOrgUnitId: learner.orgUnitId,
          userRoleIds: roleIds,
          unitsById,
        });
        if (effective.withdrawnFromAutoEnroll) {
          withdrawnPairs.add(key);
        } else if (effective.overrideDueAt.hasOverride) {
          appliedOverrides.set(key, effective.overrideDueAt.dueAt);
        }
      }
    }

    for (const rule of rules) {
      const matches = this.ruleSources(
        rule,
        userId,
        roleIds,
        ancestorIds,
        unitsById,
        learner.userRoles,
      );
      if (!matches.length) continue;
      const courses = [
        ...(rule.course ? [rule.course] : []),
        ...(rule.program?.courses.map(({ course }) => course) ?? []),
      ];
      for (const course of courses) {
        const key = `${rule.id}:${course.id}`;
        if (withdrawnPairs.has(key)) continue;
        const effectiveDueAt = appliedOverrides.has(key)
          ? (appliedOverrides.get(key) ?? null)
          : rule.dueAt;
        if (!dueByCourse.has(course.id))
          dueByCourse.set(course.id, effectiveDueAt);
        else if (
          effectiveDueAt &&
          (!dueByCourse.get(course.id) ||
            effectiveDueAt < dueByCourse.get(course.id)!)
        )
          dueByCourse.set(course.id, effectiveDueAt);
        for (const source of matches) {
          const group = groups.get(source.key) ?? {
            key: source.key,
            sourceType: source.sourceType,
            labelI18n: source.labelI18n,
            courseIds: new Set<string>(),
          };
          group.courseIds.add(course.id);
          groups.set(source.key, group);
        }
      }
    }

    const now = new Date();
    const dueSoonLimit = new Date(
      now.getTime() + DUE_SOON_DAYS * 24 * 60 * 60 * 1000,
    );
    const mandatoryById = new Map<string, MandatoryCourseItem>();
    for (const [courseId, dueAt] of dueByCourse) {
      const course = coursesById.get(courseId);
      if (!course) continue;
      const stats = statsFor(courseId);
      const hasActiveEnrollment = enrollmentByCourse.has(courseId);
      mandatoryById.set(
        courseId,
        this.mandatoryItem(
          course,
          stats,
          dueAt,
          now,
          dueSoonLimit,
          hasActiveEnrollment,
        ),
      );
    }

    const mandatoryGroups = [...groups.values()]
      .map((group) => {
        const courses = [...group.courseIds]
          .map((courseId) => mandatoryById.get(courseId))
          .filter((course): course is MandatoryCourseItem => !!course)
          .sort(this.dueComparator);
        return {
          key: group.key,
          sourceType: group.sourceType,
          labelI18n: group.labelI18n,
          completedCount: courses.filter(
            (course) => course.status === 'COMPLETED',
          ).length,
          totalCount: courses.length,
          courses,
        };
      })
      .filter((group) => group.courses.length > 0)
      .sort((a, b) => a.key.localeCompare(b.key));
    const mandatoryByDue = [...mandatoryById.values()].sort(this.dueComparator);

    const certifiedSet = new Set(certificates.map((c) => c.courseId));

    const courseHistory = enrollments
      .map((enrollment) => {
        const stats = statsFor(enrollment.courseId);
        return {
          courseId: enrollment.courseId,
          title: enrollment.course.title,
          code: enrollment.course.code,
          imageUrl: enrollment.course.imageUrl,
          progress: stats.progress,
          status: stats.status,
          enrolledAt: enrollment.createdAt.toISOString(),
          nextLessonId: stats.nextLessonId,
          lessonCount: enrollment.course.lessons.length,
          completedLessonCount: stats.completedLessonCount,
          hasCertificate: certifiedSet.has(enrollment.courseId),
        };
      })
      .sort((a, b) => b.enrolledAt.localeCompare(a.enrolledAt));

    const skillDistribution = this.skillDistribution(
      enrollments.map(({ course }) => course as CourseSnapshot),
      courseHistory,
    );
    const pending = await pendingSubmissionIds(this.db, homework);
    const locked = await getCourseLocks(this.db, userId, courseIds);
    const pendingHomework = this.pendingHomework(
      homework.filter(
        (row) =>
          !locked(row.courseId, row.lesson?.order ?? -Infinity) &&
          !pending.has(row.submissions[0]?.id) &&
          !submissionPolicy(row, row.submissions[0], now).reason,
      ),
      now,
    );
    const assessments = learner.memberships.length
      ? this.assessmentItems(
          assessmentAssignments,
          linkedAssessments,
          accessibleAssessmentIds(linkedAssessments, locked),
          attempts,
          grants,
          timers,
          userId,
          roleIds,
          ancestorIds,
          courseIds,
          now,
        )
      : [];
    const todayFocus = this.todayFocus(
      mandatoryByDue,
      pendingHomework,
      courseHistory,
      dueSoonLimit,
    );

    const currentUnit = learner.orgUnitId
      ? unitsById.get(learner.orgUnitId)
      : undefined;
    return {
      learner: {
        id: learner.id,
        firstName: learner.firstName,
        lastName: learner.lastName,
        username: learner.username,
        orgUnitNameI18n: currentUnit?.nameI18n ?? null,
        roleNamesI18n: learner.userRoles.map(({ role }) => role.nameI18n),
      },
      todayFocus,
      kpis: {
        totalStudyHours: this.roundOne(
          videoProgress.reduce((sum, row) => sum + row.watchTime, 0) / 3600,
        ),
        mandatoryTotal: mandatoryById.size,
        mandatoryCompleted: mandatoryByDue.filter(
          (course) => course.status === 'COMPLETED',
        ).length,
        mandatoryOverdue: mandatoryByDue.filter((course) => course.overdue)
          .length,
        enrolledTotal: courseHistory.length,
        completedTotal: courseHistory.filter(
          (course) => course.status === 'COMPLETED',
        ).length,
      },
      mandatoryGroups,
      mandatoryByDue,
      courseHistory,
      skillDistribution,
      pendingHomework,
      assessments,
      unreadNotifications,
    };
  }

  private stringIds(value: unknown) {
    return Array.isArray(value)
      ? value.filter((id): id is string => typeof id === 'string')
      : [];
  }

  private ruleSources(
    rule: RuleSnapshot,
    userId: string,
    roleIds: string[],
    ancestorIds: string[],
    unitsById: Map<
      string,
      { id: string; parentId: string | null; nameI18n: unknown }
    >,
    userRoles: { roleId: string; role: { nameI18n: unknown } }[],
  ) {
    const sources: {
      key: string;
      sourceType: 'ROLE' | 'ORG_UNIT' | 'DIRECT';
      labelI18n: unknown | null;
    }[] = [];
    if (
      rule.targetType === 'INDIVIDUAL' &&
      this.stringIds(rule.userIds).includes(userId)
    )
      sources.push({ key: 'DIRECT', sourceType: 'DIRECT', labelI18n: null });
    if (rule.targetType === 'INDIVIDUAL') return sources;
    for (const roleId of this.stringIds(rule.roleIds)) {
      if (roleIds.includes(roleId)) {
        const role = userRoles.find((item) => item.roleId === roleId);
        sources.push({
          key: `ROLE:${roleId}`,
          sourceType: 'ROLE',
          labelI18n: role?.role.nameI18n ?? null,
        });
      }
    }
    for (const orgUnitId of this.stringIds(rule.orgUnitIds)) {
      if (ancestorIds.includes(orgUnitId)) {
        sources.push({
          key: `ORG_UNIT:${orgUnitId}`,
          sourceType: 'ORG_UNIT',
          labelI18n: unitsById.get(orgUnitId)?.nameI18n ?? null,
        });
      }
    }
    return sources;
  }

  private groupProgress(
    rows: {
      courseId: string;
      lessonId: string;
      completed: boolean;
      watchTime: number;
    }[],
  ) {
    const result = new Map<string, typeof rows>();
    for (const row of rows)
      result.set(row.courseId, [...(result.get(row.courseId) ?? []), row]);
    return result;
  }

  private courseStats(
    course: CourseSnapshot | undefined,
    enrollmentProgress: number,
    rows: { lessonId: string; completed: boolean }[],
    requiredHomeworkTotal = 0,
    requiredHomeworkApproved = 0,
    requiredAssessmentsTotal = 0,
    requiredAssessmentsPassed = 0,
    attendanceCompleted = false,
  ): CourseStats {
    const completedIds = new Set(
      rows.filter((row) => row.completed).map((row) => row.lessonId),
    );
    const result = computeCourseProgress({
      lessonIds: course?.lessons.map((l) => l.id) ?? [],
      completedLessonIds: completedIds,
      enrollmentProgress,
      requiredHomeworkTotal,
      requiredHomeworkApproved,
      requiredAssessmentsTotal,
      requiredAssessmentsPassed,
      requireAttendance:
        course?.deliveryMode === 'OFFLINE' &&
        course?.requireAttendanceForCompletion,
      attendanceCompleted,
    });
    return {
      progress: result.progress,
      status: result.status,
      completedLessonCount: result.completedLessonCount,
      nextLessonId: result.nextLessonId,
    };
  }

  private mandatoryItem(
    course: CourseSnapshot,
    stats: CourseStats,
    dueAt: Date | null,
    now: Date,
    dueSoonLimit: Date,
    hasActiveEnrollment: boolean,
  ): MandatoryCourseItem {
    const overdue = !!dueAt && dueAt < now && stats.status !== 'COMPLETED';
    const dueSoon =
      !!dueAt &&
      dueAt >= now &&
      dueAt <= dueSoonLimit &&
      stats.status !== 'COMPLETED';
    return {
      courseId: course.id,
      title: course.title,
      code: course.code,
      imageUrl: course.imageUrl,
      status: stats.status,
      progress: stats.progress,
      dueAt: dueAt?.toISOString() ?? null,
      overdue,
      dueSoon,
      nextLessonId: hasActiveEnrollment ? stats.nextLessonId : null,
      lessonCount: course.lessons.length,
      completedLessonCount: stats.completedLessonCount,
    };
  }

  private dueComparator(
    a: { dueAt: string | null; overdue?: boolean },
    b: { dueAt: string | null; overdue?: boolean },
  ) {
    if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
    if (!a.dueAt && !b.dueAt) return 0;
    if (!a.dueAt) return 1;
    if (!b.dueAt) return -1;
    return a.dueAt.localeCompare(b.dueAt);
  }

  private skillDistribution(
    courses: CourseSnapshot[],
    history: { courseId: string; status: LearnerDashboardStatus }[],
  ) {
    const completed = new Set(
      history
        .filter((course) => course.status === 'COMPLETED')
        .map((course) => course.courseId),
    );
    const byTag = new Map<
      string,
      { nameI18n: unknown; courses: Set<string>; completed: Set<string> }
    >();
    for (const course of courses) {
      for (const { tag } of course.courseTags) {
        const item = byTag.get(tag.id) ?? {
          nameI18n: tag.nameI18n,
          courses: new Set<string>(),
          completed: new Set<string>(),
        };
        item.courses.add(course.id);
        if (completed.has(course.id)) item.completed.add(course.id);
        byTag.set(tag.id, item);
      }
    }
    const total = courses.length;
    return [...byTag.entries()]
      .map(([tagId, item]) => ({
        tagId,
        nameI18n: item.nameI18n,
        courseCount: item.courses.size,
        completedCount: item.completed.size,
        percent: total ? Math.round((item.courses.size / total) * 100) : 0,
      }))
      .sort(
        (a, b) =>
          b.courseCount - a.courseCount ||
          String(a.tagId).localeCompare(String(b.tagId)),
      )
      .slice(0, 5);
  }

  private pendingHomework(
    rows: Array<{
      id: string;
      courseId: string;
      title: string;
      availableFrom: Date | null;
      dueAt: Date | null;
      requiredForCompletion: boolean;
      maxAttempts: number | null;
      course: { title: string };
      lesson: { title: string; order: number } | null;
      submissions: {
        currentStatus: string;
        currentAttemptNumber: number;
        additionalAttemptsGranted: number;
        attempts: { resubmitDueAt: Date | null; reviewNote: string | null }[];
      }[];
    }>,
    now: Date,
  ): PendingHomeworkItem[] {
    return rows
      .flatMap<PendingHomeworkItem>((row) => {
        const submission = row.submissions[0];
        const latestAttempt = submission?.attempts[0];
        if (submission?.currentStatus === 'RETURNED') {
          return [
            {
              assignmentId: row.id,
              courseId: row.courseId,
              courseTitle: row.course.title,
              lessonTitle: row.lesson?.title ?? null,
              lessonOrder: row.lesson?.order ?? null,
              requiredForCompletion: row.requiredForCompletion,
              title: row.title,
              status: 'RETURNED' as const,
              dueAt: row.dueAt?.toISOString() ?? null,
              resubmitDueAt:
                latestAttempt?.resubmitDueAt?.toISOString() ?? null,
              reviewNote: latestAttempt?.reviewNote ?? null,
            },
          ];
        }
        if (
          submission ||
          (row.availableFrom && row.availableFrom > now) ||
          (row.dueAt && row.dueAt < now)
        )
          return [];
        return [
          {
            assignmentId: row.id,
            courseId: row.courseId,
            courseTitle: row.course.title,
            lessonTitle: row.lesson?.title ?? null,
            lessonOrder: row.lesson?.order ?? null,
            requiredForCompletion: row.requiredForCompletion,
            title: row.title,
            status: 'NOT_STARTED' as const,
            dueAt: row.dueAt?.toISOString() ?? null,
            resubmitDueAt: null,
            reviewNote: null,
          },
        ];
      })
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'RETURNED' ? -1 : 1;
        const aDue =
          a.status === 'RETURNED' ? (a.resubmitDueAt ?? a.dueAt) : a.dueAt;
        const bDue =
          b.status === 'RETURNED' ? (b.resubmitDueAt ?? b.dueAt) : b.dueAt;
        if (!aDue && !bDue) return 0;
        if (!aDue) return 1;
        if (!bDue) return -1;
        return aDue.localeCompare(bDue);
      })
      .slice(0, 6);
  }

  private assessmentItems(
    assignments: AssessmentAssignmentSnapshot[],
    linkedRows: Array<{
      courseId: string;
      placement: string;
      course: { title: string };
      chapter: { title: string; order: number } | null;
      assessment: AssessmentSnapshot;
    }>,
    accessible: Set<string>,
    attempts: Array<{
      assessmentId: string;
      score: number;
      maxScore: number;
      passed: boolean;
      submittedAt: Date;
    }>,
    grants: Array<{ assessmentId: string; additionalAttemptsGranted: number }>,
    timers: Array<{
      assessmentId: string;
      expiresAt: Date | null;
      expiredCount: number;
    }>,
    userId: string,
    roleIds: string[],
    ancestorIds: string[],
    courseIds: string[],
    now: Date,
  ) {
    const grantMap = new Map(
      grants.map((g) => [g.assessmentId, g.additionalAttemptsGranted]),
    );
    const expiredByAssessment = new Map(
      timers.map((timer) => [
        timer.assessmentId,
        expiredTimedAttempts(timer, now),
      ]),
    );
    const attemptMap = new Map<string, typeof attempts>();
    for (const attempt of attempts)
      attemptMap.set(attempt.assessmentId, [
        ...(attemptMap.get(attempt.assessmentId) ?? []),
        attempt,
      ]);
    const items = new Map<
      string,
      {
        assessment: AssessmentSnapshot;
        courseId: string | null;
        courseTitle: string | null;
        chapterTitle: string | null;
        chapterOrder: number | null;
        placement: string | null;
        dueAt: Date | null;
      }
    >();
    const add = (
      assessment: AssessmentSnapshot,
      courseId: string | null,
      courseTitle: string | null,
      chapterTitle: string | null,
      chapterOrder: number | null,
      placement: string | null,
      dueAt: Date | null,
    ) => {
      const key = assessment.id;
      const existing = items.get(key);
      if (!existing) {
        items.set(key, {
          assessment,
          courseId,
          courseTitle,
          chapterTitle,
          chapterOrder,
          placement,
          dueAt,
        });
        return;
      }
      const nextDueAt =
        dueAt && (!existing.dueAt || dueAt < existing.dueAt)
          ? dueAt
          : existing.dueAt;
      items.set(key, {
        assessment,
        courseId: existing.courseId ?? courseId,
        courseTitle: existing.courseTitle ?? courseTitle,
        chapterTitle: existing.chapterTitle ?? chapterTitle,
        chapterOrder: existing.chapterOrder ?? chapterOrder,
        placement: existing.placement ?? placement,
        dueAt: nextDueAt,
      });
    };
    for (const row of linkedRows) {
      add(
        row.assessment,
        row.courseId,
        row.course.title,
        row.chapter?.title ?? null,
        row.chapter?.order ?? null,
        row.placement,
        null,
      );
    }
    for (const assignment of assignments) {
      const matches =
        this.stringIds(assignment.userIds).includes(userId) ||
        this.stringIds(assignment.roleIds).some((id) => roleIds.includes(id)) ||
        this.stringIds(assignment.orgUnitIds).some((id) =>
          ancestorIds.includes(id),
        );
      if (!matches) continue;
      accessible.add(assignment.assessment.id);
      const links = assignment.assessment.courseLinks.filter((link) =>
        courseIds.includes(link.courseId),
      );
      if (links.length) {
        for (const link of links) {
          add(
            assignment.assessment,
            link.courseId,
            link.course.title,
            link.chapter?.title ?? null,
            link.chapter?.order ?? null,
            link.placement,
            assignment.dueAt,
          );
        }
      } else {
        add(
          assignment.assessment,
          null,
          null,
          null,
          null,
          null,
          assignment.dueAt,
        );
      }
    }
    return [...items.values()]
      .map(
        ({
          assessment,
          courseId,
          courseTitle,
          chapterTitle,
          chapterOrder,
          placement,
          dueAt,
        }) => {
          const assessmentAttempts = attemptMap.get(assessment.id) ?? [];
          const usedAttempts =
            assessmentAttempts.length +
            (expiredByAssessment.get(assessment.id) ?? 0);
          const additionalAttemptsGranted = grantMap.get(assessment.id) ?? 0;
          const bestScore = assessmentAttempts.length
            ? Math.max(
                ...assessmentAttempts.map((attempt) =>
                  attempt.maxScore > 0
                    ? (attempt.score / attempt.maxScore) * 100
                    : 0,
                ),
              )
            : null;
          const passed = assessmentAttempts.some((attempt) => attempt.passed);
          const {
            isScheduled,
            overdue,
            maxAttempts,
            remainingAttempts,
            canTake: eligible,
          } = assessmentEligibility(
            assessment,
            dueAt,
            usedAttempts,
            additionalAttemptsGranted,
            now,
          );
          const status: AssessmentStatus = isScheduled
            ? 'SCHEDULED'
            : passed
              ? 'PASSED'
              : usedAttempts > 0
                ? 'FAILED'
                : 'NOT_STARTED';
          return {
            id: assessment.id,
            title: assessment.title,
            courseId,
            courseTitle,
            chapterTitle,
            chapterOrder,
            placement,
            status,
            overdue,
            canTake: eligible && accessible.has(assessment.id),
            questionCount: assessment._count.questions,
            totalPoints: assessment.questions.reduce((s, q) => s + q.points, 0),
            timeLimitMinutes: assessment.timeLimitEnabled
              ? assessment.timeLimitMinutes
              : null,
            attemptCount: assessmentAttempts.length,
            allowRetake: assessment.allowRetake,
            additionalAttemptsGranted,
            maxAttempts,
            remainingAttempts,
            availableFrom: assessment.availableFrom?.toISOString() ?? null,
            dueAt: dueAt?.toISOString() ?? null,
            bestScore: bestScore === null ? null : this.roundOne(bestScore),
            passScore: assessment.passScore,
            graded: assessment.graded,
          };
        },
      )
      .sort((a, b) => {
        if (!a.dueAt && !b.dueAt) return a.title.localeCompare(b.title);
        if (!a.dueAt) return 1;
        if (!b.dueAt) return -1;
        return a.dueAt.localeCompare(b.dueAt);
      });
  }

  private todayFocus(
    mandatory: MandatoryCourseItem[],
    homework: PendingHomeworkItem[],
    history: {
      courseId: string;
      title: string;
      progress: number;
      status: LearnerDashboardStatus;
      nextLessonId: string | null;
    }[],
    dueSoonLimit: Date,
  ): LearnerDashboard['todayFocus'] {
    const overdue = mandatory.find((course) => course.overdue);
    if (overdue)
      return this.focus(
        'OVERDUE',
        overdue.title,
        overdue.courseId,
        overdue.nextLessonId,
        overdue.dueAt,
        overdue.progress,
      );
    const dueSoon = mandatory.find(
      (course) =>
        course.dueSoon &&
        !!course.dueAt &&
        new Date(course.dueAt) <= dueSoonLimit,
    );
    if (dueSoon)
      return this.focus(
        'DUE_SOON',
        dueSoon.title,
        dueSoon.courseId,
        dueSoon.nextLessonId,
        dueSoon.dueAt,
        dueSoon.progress,
      );
    const returned = homework.find((item) => item.status === 'RETURNED');
    if (returned)
      return {
        type: 'RETURNED_HOMEWORK',
        title: returned.title,
        subtitle: '',
        href: `/courses/${returned.courseId}#course-homework-heading`,
        courseId: returned.courseId,
        dueAt: returned.resubmitDueAt ?? returned.dueAt ?? undefined,
      };
    const inProgress = history.find(
      (course) => course.status === 'IN_PROGRESS',
    );
    if (inProgress)
      return this.focus(
        'IN_PROGRESS',
        inProgress.title,
        inProgress.courseId,
        inProgress.nextLessonId,
        null,
        inProgress.progress,
      );
    return { type: 'ALL_CLEAR', title: '', subtitle: '', href: '/courses' };
  }

  private focus(
    type: TodayFocusType,
    title: string,
    courseId: string,
    nextLessonId: string | null,
    dueAt: string | null,
    progress: number,
  ) {
    return {
      type,
      title,
      subtitle: '',
      href: nextLessonId
        ? `/courses/${courseId}/lessons/${nextLessonId}`
        : `/courses/${courseId}`,
      courseId,
      ...(dueAt ? { dueAt } : {}),
      progress,
    };
  }

  async getNotifications(
    userId: string,
    query: PaginationQuery & { status?: 'ALL' | 'UNREAD'; q?: string } = {},
  ) {
    const q = (query.q ?? '').trim().toLowerCase();
    const statusFilter = query.status === 'UNREAD' ? 'UNREAD' : 'ALL';
    const rows = await this.db.notification.findMany({
      where: {
        organizationId: ACADEMIC_ORGANIZATION_ID,
        userId,
      },
      select: {
        id: true,
        kind: true,
        dedupeKey: true,
        subject: true,
        message: true,
        readAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    const attemptIds = Array.from(
      new Set(
        rows
          .filter(
            (row) =>
              (row.kind === 'homework-review' ||
                row.kind === 'homework-submission') &&
              row.dedupeKey.startsWith('homework:'),
          )
          .map((row) => row.dedupeKey.split(':')[2])
          .filter((id): id is string => Boolean(id)),
      ),
    );
    const homeworkAttempts = attemptIds.length
      ? await this.db.homeworkSubmissionAttempt.findMany({
          where: { id: { in: attemptIds } },
          select: {
            id: true,
            submission: {
              select: {
                assignmentId: true,
                courseId: true,
              },
            },
          },
        })
      : [];
    const attemptTargetMap = new Map(
      homeworkAttempts.map((a) => [
        a.id,
        {
          assignmentId: a.submission.assignmentId,
          courseId: a.submission.courseId,
        },
      ]),
    );

    const announcementIds = Array.from(
      new Set(
        rows
          .filter(
            (row) =>
              row.kind === 'announcement' &&
              row.dedupeKey.startsWith('announcement:'),
          )
          .map((row) => row.dedupeKey.split(':')[1])
          .filter((id): id is string => Boolean(id)),
      ),
    );

    const announcements = announcementIds.length
      ? await this.db.announcement.findMany({
          where: { id: { in: announcementIds } },
          select: {
            id: true,
            contentHtml: true,
            targetType: true,
            pinned: true,
            status: true,
            expiresAt: true,
            publishedAt: true,
            createdById: true,
          },
        })
      : [];
    const senderIds = Array.from(
      new Set(
        announcements
          .map((a) => a.createdById)
          .filter((id): id is string => Boolean(id)),
      ),
    );
    const senders = senderIds.length
      ? await this.db.user.findMany({
          where: { id: { in: senderIds } },
          select: { id: true, firstName: true, lastName: true, username: true },
        })
      : [];
    const senderNameMap = new Map(
      senders.map((u) => [
        u.id,
        [u.firstName, u.lastName].filter(Boolean).join(' ') || u.username,
      ]),
    );
    const announcementMap = new Map(announcements.map((a) => [a.id, a]));
    const now = new Date();

    const mapped = rows
      .filter((row) => {
        if (
          row.kind !== 'announcement' ||
          !row.dedupeKey.startsWith('announcement:')
        ) {
          return true;
        }
        const annId = row.dedupeKey.split(':')[1];
        const ann = annId ? announcementMap.get(annId) : undefined;
        if (!ann) return true;
        if (ann.expiresAt && ann.expiresAt < now) return false;
        return true;
      })
      .map((row) => {
        const annId =
          row.kind === 'announcement' &&
          row.dedupeKey.startsWith('announcement:')
            ? row.dedupeKey.split(':')[1]
            : undefined;
        const ann = annId ? announcementMap.get(annId) : undefined;
        const { cleanMessage, actionUrl } = this.resolveNotificationAction(
          row,
          attemptTargetMap,
        );
        return {
          id: row.id,
          kind: row.kind,
          subject: row.subject,
          message: cleanMessage,
          contentHtml: ann?.contentHtml ?? null,
          senderName: ann?.createdById
            ? (senderNameMap.get(ann.createdById) ?? null)
            : null,
          targetType: ann?.targetType ?? 'DIRECT',
          pinned: ann?.pinned ?? false,
          actionUrl,
          readAt: row.readAt?.toISOString() ?? null,
          createdAt: (ann?.publishedAt ?? row.createdAt).toISOString(),
        };
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.createdAt.localeCompare(a.createdAt);
      });

    const searched = q
      ? mapped.filter(
          (item) =>
            item.subject.toLowerCase().includes(q) ||
            item.message.toLowerCase().includes(q),
        )
      : mapped;

    const counts = {
      all: searched.length,
      unread: searched.filter((item) => !item.readAt).length,
      totalUnread: mapped.filter((item) => !item.readAt).length,
    };

    const filtered =
      statusFilter === 'UNREAD'
        ? searched.filter((item) => !item.readAt)
        : searched;

    const { items, pagination } = paginateArray(filtered, query, {
      defaultPageSize: 12,
    });

    return {
      items,
      pagination,
      counts,
    };
  }

  async markNotificationRead(userId: string, notificationId: string) {
    const result = await this.db.notification.updateMany({
      where: {
        id: notificationId,
        organizationId: ACADEMIC_ORGANIZATION_ID,
        userId,
        readAt: null,
      },
      data: { readAt: new Date() },
    });
    return { updated: result.count };
  }

  private async countVisibleUnreadNotifications(userId: string) {
    const unreadRows = await this.db.notification.findMany({
      where: {
        organizationId: ACADEMIC_ORGANIZATION_ID,
        userId,
        readAt: null,
      },
      select: { kind: true, dedupeKey: true },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const announcementIds = Array.from(
      new Set(
        unreadRows
          .filter(
            (row) =>
              row.kind === 'announcement' &&
              row.dedupeKey.startsWith('announcement:'),
          )
          .map((row) => row.dedupeKey.split(':')[1])
          .filter((id): id is string => Boolean(id)),
      ),
    );
    if (!announcementIds.length) return unreadRows.length;
    const now = new Date();
    const expired = await this.db.announcement.findMany({
      where: { id: { in: announcementIds }, expiresAt: { lt: now } },
      select: { id: true },
    });
    const expiredIds = new Set(expired.map((item) => item.id));
    return unreadRows.filter((row) => {
      if (
        row.kind !== 'announcement' ||
        !row.dedupeKey.startsWith('announcement:')
      ) {
        return true;
      }
      const annId = row.dedupeKey.split(':')[1];
      return !annId || !expiredIds.has(annId);
    }).length;
  }

  async markAllNotificationsRead(userId: string) {
    const cutoff = new Date();
    const result = await this.db.notification.updateMany({
      where: {
        organizationId: ACADEMIC_ORGANIZATION_ID,
        userId,
        readAt: null,
        createdAt: { lte: cutoff },
      },
      data: { readAt: cutoff },
    });
    return { updated: result.count };
  }

  private resolveNotificationAction(
    row: { kind: string; dedupeKey: string; message: string },
    attemptTargetMap: Map<string, { assignmentId: string; courseId: string }>,
  ): { cleanMessage: string; actionUrl: string | null } {
    const lines = row.message.split(/\r?\n/);
    let extractedPath: string | null = null;
    const keptLines: string[] = [];

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (/[\u0000-\u001f\u007f]/.test(trimmed)) {
        keptLines.push(rawLine);
        continue;
      }
      if (
        !trimmed.startsWith('//') &&
        /^\/(courses|dashboard|admin|organizations)(?:\/[^\s<>"]*)?$/.test(
          trimmed,
        )
      ) {
        extractedPath ??= trimmed;
        continue;
      }
      const urlMatch = trimmed.match(
        /^https?:\/\/[^/\s]+(\/(courses|dashboard|admin|organizations)(?:\/[^\s<>"]*)?)$/,
      );
      if (urlMatch && !urlMatch[1].startsWith('//')) {
        extractedPath ??= urlMatch[1];
        continue;
      }
      keptLines.push(rawLine);
    }

    const cleanMessage = keptLines.join('\n').trim() || row.message;
    const kind = row.kind.toLowerCase();

    // Rich announcements always open the detail popup rather than navigating away
    if (kind === 'announcement') {
      return { cleanMessage, actionUrl: null };
    }

    if (kind === 'homework-assignment') {
      const assignmentId = row.dedupeKey.startsWith('homework:assignment:')
        ? row.dedupeKey.split(':')[2]
        : null;
      return {
        cleanMessage,
        actionUrl: assignmentId
          ? `/dashboard/assessments?tab=homework&assignmentId=${encodeURIComponent(assignmentId)}`
          : '/dashboard/assessments?tab=homework',
      };
    }

    if (kind === 'homework-review') {
      const attemptId = row.dedupeKey.startsWith('homework:review:')
        ? row.dedupeKey.split(':')[2]
        : null;
      const target = attemptId ? attemptTargetMap.get(attemptId) : undefined;
      return {
        cleanMessage,
        actionUrl: target?.assignmentId
          ? `/dashboard/assessments?tab=homework&assignmentId=${encodeURIComponent(target.assignmentId)}`
          : '/dashboard/assessments?tab=homework',
      };
    }

    if (kind === 'homework-submission') {
      const attemptId = row.dedupeKey.startsWith('homework:submission:')
        ? row.dedupeKey.split(':')[2]
        : null;
      const target = attemptId ? attemptTargetMap.get(attemptId) : undefined;
      const courseMatch = extractedPath?.match(/^\/courses\/([^/?#]+)/);
      const courseId = target?.courseId ?? courseMatch?.[1] ?? null;
      return {
        cleanMessage,
        actionUrl: courseId
          ? `/admin/courses/${encodeURIComponent(courseId)}?tab=homework`
          : '/admin/courses',
      };
    }

    if (
      kind.includes('assessment') ||
      kind.includes('quiz') ||
      kind.includes('exam')
    ) {
      return {
        cleanMessage,
        actionUrl: extractedPath ?? '/dashboard/assessments',
      };
    }

    if (kind.includes('certificate')) {
      return {
        cleanMessage,
        actionUrl: extractedPath ?? '/dashboard/certificates',
      };
    }

    if (
      kind.includes('course') ||
      kind.includes('program') ||
      kind.includes('assign') ||
      kind.includes('overdue') ||
      kind.includes('remind') ||
      kind.includes('due')
    ) {
      return {
        cleanMessage,
        actionUrl: extractedPath ?? '/dashboard/courses',
      };
    }

    return { cleanMessage, actionUrl: extractedPath };
  }

  private roundOne(value: number) {
    return Math.round(value * 10) / 10;
  }
}
