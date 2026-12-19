import { AssignmentOperation, AssignmentPolicy, Prisma } from '@prisma/client';
import { academic } from '../courses/course-builder.helpers';
import { academicRules } from '../../enrollments/mandatory-course';
import { buildConsentedOfflineMap } from './assignment-offline-consent';

export interface BatchItemRef {
  id: string;
  userId: string;
  courseId: string;
  enrollmentId: string | null;
}

export interface OfflineRegisteredSeat {
  sessionId: string;
  attendanceId: string;
  updatedAtMs: number;
}

const ACTIVE_OPERATION_STATUSES = [
  'PENDING',
  'READY',
  'PROCESSING',
  'RETRY_PENDING',
  'NEEDS_REVIEW',
] as const;

export function pairKey(userId: string, courseId: string): string {
  return `${userId}:${courseId}`;
}

export function buildPairSet(
  rows: Array<{ userId: string; courseId: string }>,
): Set<string> {
  return new Set(rows.map((r) => pairKey(r.userId, r.courseId)));
}

export function buildLinkPairSet(
  rows: Array<{
    userId: string;
    assessment: { courseLinks: Array<{ courseId: string }> };
  }>,
): Set<string> {
  const set = new Set<string>();
  for (const row of rows) {
    for (const link of row.assessment.courseLinks) {
      set.add(pairKey(row.userId, link.courseId));
    }
  }
  return set;
}

export async function loadDeleteRuleBatchContextInTx(
  tx: Prisma.TransactionClient,
  op: AssignmentOperation,
  batchItems: BatchItemRef[],
) {
  const uniqueUserIds = [...new Set(batchItems.map((i) => i.userId))].sort();
  const uniqueCourseIds = [
    ...new Set(batchItems.map((i) => i.courseId)),
  ].sort();
  const now = new Date();

  const [
    enrollments,
    sources,
    users,
    allUnits,
    certs,
    videos,
    homeworks,
    attempts,
    timers,
    offlineAttendances,
    previewItems,
    otherActiveWithdrawnItems,
  ] = await Promise.all([
    tx.enrollment.findMany({
      where: {
        userId: { in: uniqueUserIds },
        courseId: { in: uniqueCourseIds },
      },
      include: {
        course: {
          select: { id: true, status: true, enrollmentMode: true },
        },
      },
    }),
    tx.enrollmentSource.findMany({
      where: {
        organizationId: academic,
        status: 'ACTIVE',
        enrollment: {
          userId: { in: uniqueUserIds },
          courseId: { in: uniqueCourseIds },
        },
      },
      include: {
        assignmentRule: {
          select: {
            id: true,
            policy: true,
            courseId: true,
            programId: true,
            targetType: true,
            orgUnitIds: true,
            roleIds: true,
            userIds: true,
            course: { select: { organizationId: true, status: true } },
            program: {
              select: {
                status: true,
                courses: { select: { courseId: true } },
              },
            },
          },
        },
        enrollmentRequest: {
          select: {
            id: true,
            userId: true,
            courseId: true,
            programId: true,
            status: true,
          },
        },
      },
    }),
    tx.user.findMany({
      where: { id: { in: uniqueUserIds } },
      select: {
        id: true,
        active: true,
        orgUnitId: true,
        memberships: {
          where: { organizationId: academic, active: true },
          select: { id: true },
        },
        userRoles: { select: { roleId: true } },
      },
    }),
    tx.orgUnit.findMany({ select: { id: true, parentId: true } }),
    tx.$queryRaw<Array<{ userId: string; courseId: string }>>`
      SELECT DISTINCT "userId", "courseId"
      FROM "Certificate"
      WHERE "organizationId" = ${academic}
        AND "userId" = ANY(${uniqueUserIds}::text[])
        AND "courseId" = ANY(${uniqueCourseIds}::text[])
        AND "source" = 'COURSE'::"CertificateSource"
        AND "approvalStatus" = 'APPROVED'::"CertificateApprovalStatus"
    `,
    tx.$queryRaw<Array<{ userId: string; courseId: string }>>`
      SELECT DISTINCT "userId", "courseId"
      FROM "VideoProgress"
      WHERE "userId" = ANY(${uniqueUserIds}::text[])
        AND "courseId" = ANY(${uniqueCourseIds}::text[])
        AND ("watchTime" > 0 OR "completed" = TRUE OR "viewCount" > 0)
    `,
    tx.$queryRaw<Array<{ userId: string; courseId: string }>>`
      SELECT DISTINCT hs."userId", ha."courseId"
      FROM "HomeworkSubmission" hs
      INNER JOIN "HomeworkAssignment" ha ON ha."id" = hs."assignmentId"
      WHERE hs."userId" = ANY(${uniqueUserIds}::text[])
        AND ha."courseId" = ANY(${uniqueCourseIds}::text[])
    `,
    tx.$queryRaw<Array<{ userId: string; courseId: string }>>`
      SELECT DISTINCT aa."userId", cal."courseId"
      FROM "AssessmentAttempt" aa
      INNER JOIN "CourseAssessmentLink" cal ON cal."assessmentId" = aa."assessmentId"
      WHERE aa."userId" = ANY(${uniqueUserIds}::text[])
        AND cal."courseId" = ANY(${uniqueCourseIds}::text[])
    `,
    tx.$queryRaw<Array<{ userId: string; courseId: string }>>`
      SELECT DISTINCT at."userId", cal."courseId"
      FROM "AssessmentTimer" at
      INNER JOIN "CourseAssessmentLink" cal ON cal."assessmentId" = at."assessmentId"
      WHERE at."userId" = ANY(${uniqueUserIds}::text[])
        AND cal."courseId" = ANY(${uniqueCourseIds}::text[])
        AND (at."expiresAt" > ${now} OR (at."startedAt" IS NOT NULL AND at."expiresAt" IS NULL))
    `,
    tx.$queryRaw<
      Array<{
        id: string;
        updatedAt: Date;
        userId: string;
        status: string;
        checkedInAt: Date | null;
        checkedOutAt: Date | null;
        learnerSignatureKey: string | null;
        sessionId: string;
        courseId: string;
        sessionStatus: string;
      }>
    >`
      SELECT
        oa."id",
        oa."updatedAt",
        oa."userId",
        oa."status"::text AS "status",
        oa."checkedInAt",
        oa."checkedOutAt",
        oa."learnerSignatureKey",
        os."id" AS "sessionId",
        os."courseId",
        os."status"::text AS "sessionStatus"
      FROM "OfflineAttendance" oa
      INNER JOIN "OfflineSession" os ON os."id" = oa."sessionId"
      WHERE oa."userId" = ANY(${uniqueUserIds}::text[])
        AND os."courseId" = ANY(${uniqueCourseIds}::text[])
    `,
    op.previewId
      ? tx.assignmentChangePreviewItem.findMany({
          where: {
            previewId: op.previewId,
            userId: { in: uniqueUserIds },
            courseId: { in: uniqueCourseIds },
          },
          select: {
            userId: true,
            courseId: true,
            pairOutcome: true,
            primaryProtectionCategory: true,
          },
        })
      : Promise.resolve([]),
    tx.assignmentOperationItem.findMany({
      where: {
        userId: { in: uniqueUserIds },
        courseId: { in: uniqueCourseIds },
        status: { in: ['APPLIED', 'RETAINED', 'PROTECTED'] },
        operation: {
          id: { not: op.id },
          organizationId: academic,
          type: {
            in: ['DELETE_RULE_KEEP_ENROLLMENTS', 'DELETE_RULE_REVOKE_ELIGIBLE'],
          },
          status: { in: [...ACTIVE_OPERATION_STATUSES] },
        },
      },
      select: {
        userId: true,
        courseId: true,
        operation: { select: { ruleId: true } },
      },
    }),
  ]);

  const enrollmentMap = new Map(
    enrollments.map((e) => [pairKey(e.userId, e.courseId), e]),
  );
  const sourcesByEnrollmentId = new Map<string, typeof sources>();
  for (const s of sources) {
    const list = sourcesByEnrollmentId.get(s.enrollmentId) ?? [];
    list.push(s);
    sourcesByEnrollmentId.set(s.enrollmentId, list);
  }
  const userMetaMap = new Map(
    users.map((u) => [
      u.id,
      {
        activeAcademic: u.active && u.memberships.length > 0,
        orgUnitId: u.orgUnitId,
        roleIds: new Set(u.userRoles.map((r) => r.roleId)),
      },
    ]),
  );
  const certSet = buildPairSet(certs);
  const videoSet = buildPairSet(videos);
  const homeworkSet = buildPairSet(homeworks);
  const attemptSet = buildPairSet(attempts);
  const timerSet = buildPairSet(timers);
  const previewOutcomeMap = new Map(
    previewItems.map((p) => [pairKey(p.userId, p.courseId), p]),
  );

  const withdrawnOtherRulePairs = new Set<string>();
  for (const item of otherActiveWithdrawnItems) {
    if (item.operation.ruleId) {
      withdrawnOtherRulePairs.add(
        `${item.operation.ruleId}:${item.userId}:${item.courseId}`,
      );
    }
  }

  const offlineActiveSet = new Set<string>();
  const offlineRegisteredSeatsMap = new Map<string, OfflineRegisteredSeat[]>();
  for (const oa of offlineAttendances) {
    const pk = pairKey(oa.userId, oa.courseId);
    const hasEvidence =
      oa.checkedInAt !== null ||
      oa.checkedOutAt !== null ||
      oa.learnerSignatureKey !== null ||
      ['CHECKED_IN', 'CHECKED_OUT', 'ABSENT', 'EXCUSED'].includes(oa.status) ||
      ['IN_PROGRESS', 'CLOSED'].includes(oa.sessionStatus);
    if (hasEvidence) {
      offlineActiveSet.add(pk);
    } else if (oa.status === 'REGISTERED' && oa.sessionStatus === 'SCHEDULED') {
      const list = offlineRegisteredSeatsMap.get(pk) ?? [];
      list.push({
        sessionId: oa.sessionId,
        attendanceId: oa.id,
        updatedAtMs: oa.updatedAt.getTime(),
      });
      offlineRegisteredSeatsMap.set(pk, list);
    }
  }

  const consentedOfflineMap = buildConsentedOfflineMap(
    (op as AssignmentOperation & { consentedOfflineSeats?: unknown })
      .consentedOfflineSeats,
  );

  return {
    now,
    enrollments,
    enrollmentMap,
    sourcesByEnrollmentId,
    userMetaMap,
    allUnits,
    certSet,
    videoSet,
    homeworkSet,
    attemptSet,
    timerSet,
    previewOutcomeMap,
    withdrawnOtherRulePairs,
    offlineActiveSet,
    offlineRegisteredSeatsMap,
    consentedOfflineMap,
  };
}

export async function loadEditRuleBatchContextInTx(
  tx: Prisma.TransactionClient,
  op: AssignmentOperation,
  ruleProgramId: string | null,
  proposedPolicy: AssignmentPolicy,
  batchItems: BatchItemRef[],
) {
  const uniqueUserIds = [...new Set(batchItems.map((i) => i.userId))].sort();
  const uniqueCourseIds = [
    ...new Set(batchItems.map((i) => i.courseId)),
  ].sort();

  const [
    enrollments,
    users,
    courses,
    allUnits,
    allCandidateRules,
    certs,
    videos,
    homeworks,
    attempts,
    timers,
    offlineAttendances,
    previewItems,
    pendingRequests,
  ] = await Promise.all([
    tx.enrollment.findMany({
      where: {
        userId: { in: uniqueUserIds },
        courseId: { in: uniqueCourseIds },
      },
      include: {
        sources: {
          where: { status: 'ACTIVE' },
          include: {
            assignmentRule: {
              include: {
                course: { select: { organizationId: true, status: true } },
                program: {
                  select: {
                    status: true,
                    courses: { select: { courseId: true } },
                  },
                },
              },
            },
            enrollmentRequest: {
              select: {
                id: true,
                userId: true,
                courseId: true,
                programId: true,
                status: true,
              },
            },
          },
        },
      },
    }),
    tx.user.findMany({
      where: { id: { in: uniqueUserIds } },
      select: {
        id: true,
        active: true,
        orgUnitId: true,
        memberships: {
          where: { organizationId: academic, active: true },
          select: { id: true },
        },
        userRoles: { select: { roleId: true } },
      },
    }),
    tx.course.findMany({
      where: { id: { in: uniqueCourseIds } },
      select: {
        id: true,
        organizationId: true,
        status: true,
        enrollmentMode: true,
      },
    }),
    tx.orgUnit.findMany({
      select: { id: true, parentId: true },
    }),
    tx.courseAssignmentRule.findMany({
      where: {
        policy: 'AUTO_ENROLL',
        AND: [
          academicRules,
          {
            OR: [
              { courseId: { in: uniqueCourseIds } },
              {
                program: {
                  courses: { some: { courseId: { in: uniqueCourseIds } } },
                },
              },
            ],
          },
        ],
      },
      include: {
        program: {
          select: {
            id: true,
            status: true,
            courses: { select: { courseId: true } },
          },
        },
      },
    }),
    tx.certificate.findMany({
      where: {
        userId: { in: uniqueUserIds },
        courseId: { in: uniqueCourseIds },
        approvalStatus: 'APPROVED',
      },
      select: { userId: true, courseId: true },
    }),
    tx.videoProgress.findMany({
      where: {
        userId: { in: uniqueUserIds },
        courseId: { in: uniqueCourseIds },
      },
      select: { userId: true, courseId: true },
    }),
    tx.homeworkSubmission.findMany({
      where: {
        userId: { in: uniqueUserIds },
        assignment: { courseId: { in: uniqueCourseIds } },
      },
      select: { userId: true, assignment: { select: { courseId: true } } },
    }),
    tx.assessmentAttempt.findMany({
      where: {
        userId: { in: uniqueUserIds },
        assessment: {
          courseLinks: { some: { courseId: { in: uniqueCourseIds } } },
        },
      },
      select: {
        userId: true,
        assessment: {
          select: {
            courseLinks: {
              where: { courseId: { in: uniqueCourseIds } },
              select: { courseId: true },
            },
          },
        },
      },
    }),
    tx.assessmentTimer.findMany({
      where: {
        userId: { in: uniqueUserIds },
        expiresAt: { gt: new Date() },
        assessment: {
          courseLinks: { some: { courseId: { in: uniqueCourseIds } } },
        },
      },
      select: {
        userId: true,
        assessment: {
          select: {
            courseLinks: {
              where: { courseId: { in: uniqueCourseIds } },
              select: { courseId: true },
            },
          },
        },
      },
    }),
    tx.$queryRaw<
      Array<{
        id: string;
        updatedAt: Date;
        userId: string;
        courseId: string;
        sessionId: string;
        status: string;
        checkedInAt: Date | null;
        checkedOutAt: Date | null;
        learnerSignatureKey: string | null;
      }>
    >`
      SELECT oa."id", oa."updatedAt", oa."userId", os."courseId", oa."sessionId", oa."status",
             oa."checkedInAt", oa."checkedOutAt", oa."learnerSignatureKey"
      FROM "OfflineAttendance" oa
      INNER JOIN "OfflineSession" os ON os."id" = oa."sessionId"
      WHERE oa."userId" = ANY(${uniqueUserIds}::text[])
        AND os."courseId" = ANY(${uniqueCourseIds}::text[])
        AND oa."status" <> 'CANCELLED'
    `,
    op.previewId
      ? tx.assignmentChangePreviewItem.findMany({
          where: {
            previewId: op.previewId,
            userId: { in: uniqueUserIds },
            courseId: { in: uniqueCourseIds },
          },
          select: {
            userId: true,
            courseId: true,
            pairOutcome: true,
            primaryProtectionCategory: true,
          },
        })
      : Promise.resolve([]),
    proposedPolicy === 'AUTO_ENROLL'
      ? tx.enrollmentRequest.findMany({
          where: {
            userId: { in: uniqueUserIds },
            status: 'PENDING',
            OR: [
              { courseId: { in: uniqueCourseIds } },
              ...(ruleProgramId ? [{ programId: ruleProgramId }] : []),
            ],
          },
          select: {
            id: true,
            userId: true,
            courseId: true,
            programId: true,
          },
        })
      : Promise.resolve([]),
  ]);

  void allCandidateRules;

  const enrollmentMap = new Map(
    enrollments.map((e) => [pairKey(e.userId, e.courseId), e]),
  );
  const userMetaMap = new Map(
    users.map((u) => [
      u.id,
      {
        active: u.active,
        hasAcademicMembership: u.memberships.length > 0,
        orgUnitId: u.orgUnitId,
        roleIds: u.userRoles.map((r) => r.roleId),
      },
    ]),
  );
  const courseMetaMap = new Map(courses.map((c) => [c.id, c]));
  const certSet = buildPairSet(certs);
  const videoSet = buildPairSet(videos);
  const homeworkSet = new Set(
    homeworks.map((h) => pairKey(h.userId, h.assignment.courseId)),
  );
  const attemptSet = buildLinkPairSet(attempts);
  const timerSet = buildLinkPairSet(timers);

  const offlineActiveSet = new Set<string>();
  const offlineRegisteredSeatsMap = new Map<string, OfflineRegisteredSeat[]>();
  for (const oa of offlineAttendances) {
    const pk = pairKey(oa.userId, oa.courseId);
    if (
      oa.status !== 'REGISTERED' ||
      oa.checkedInAt !== null ||
      oa.checkedOutAt !== null ||
      oa.learnerSignatureKey !== null
    ) {
      offlineActiveSet.add(pk);
    } else {
      const list = offlineRegisteredSeatsMap.get(pk) ?? [];
      list.push({
        sessionId: oa.sessionId,
        attendanceId: oa.id,
        updatedAtMs: oa.updatedAt.getTime(),
      });
      offlineRegisteredSeatsMap.set(pk, list);
    }
  }

  const previewOutcomeMap = new Map(
    previewItems.map((pi) => [pairKey(pi.userId, pi.courseId), pi]),
  );
  const consentedOfflineMap = buildConsentedOfflineMap(
    (op as AssignmentOperation & { consentedOfflineSeats?: unknown })
      .consentedOfflineSeats,
  );

  return {
    enrollmentMap,
    userMetaMap,
    courseMetaMap,
    allUnits,
    certSet,
    videoSet,
    homeworkSet,
    attemptSet,
    timerSet,
    offlineActiveSet,
    offlineRegisteredSeatsMap,
    previewOutcomeMap,
    consentedOfflineMap,
    pendingRequests,
  };
}
