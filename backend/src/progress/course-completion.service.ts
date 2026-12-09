import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

const ACADEMIC_ORGANIZATION_ID = 'default-academic';

@Injectable()
export class CourseCompletionService {
  async reconcileEnrollment(
    tx: Prisma.TransactionClient,
    enrollmentId: string,
  ): Promise<void> {
    const enrollment = await tx.enrollment.findUnique({
      where: { id: enrollmentId },
      include: {
        course: {
          select: {
            id: true,
            title: true,
            organizationId: true,
            homeworkEnabled: true,
            certificationEnabled: true,
            organization: { select: { modules: true } },
          },
        },
        user: {
          select: {
            id: true,
            active: true,
            memberships: {
              where: {
                organizationId: ACADEMIC_ORGANIZATION_ID,
                active: true,
              },
              select: { id: true },
              take: 1,
            },
          },
        },
      },
    });
    if (
      !enrollment ||
      enrollment.status !== 'active' ||
      !enrollment.user.active ||
      !enrollment.user.memberships.length ||
      enrollment.course.organizationId !== ACADEMIC_ORGANIZATION_ID
    )
      return;

    const modules: unknown = JSON.parse(enrollment.course.organization.modules);
    if (
      !enrollment.course.certificationEnabled ||
      !Array.isArray(modules) ||
      !modules.includes('certifications')
    )
      return;

    const [existingCertificate, totalLessons, completedLessons] =
      await Promise.all([
        tx.certificate.findFirst({
          where: {
            organizationId: ACADEMIC_ORGANIZATION_ID,
            userId: enrollment.user.id,
            courseId: enrollment.course.id,
          },
          select: { id: true },
        }),
        tx.lesson.count({ where: { courseId: enrollment.course.id } }),
        tx.videoProgress.count({
          where: {
            userId: enrollment.user.id,
            courseId: enrollment.course.id,
            completed: true,
          },
        }),
      ]);
    if (
      existingCertificate ||
      totalLessons === 0 ||
      completedLessons < totalLessons
    )
      return;

    if (enrollment.course.homeworkEnabled) {
      const requiredAssignments = await tx.homeworkAssignment.findMany({
        where: {
          courseId: enrollment.course.id,
          status: 'PUBLISHED',
          requiredForCompletion: true,
        },
        select: { id: true },
      });
      if (requiredAssignments.length) {
        const approvedSubmissions = await tx.homeworkSubmission.findMany({
          where: {
            userId: enrollment.user.id,
            assignmentId: { in: requiredAssignments.map(({ id }) => id) },
            currentStatus: 'APPROVED',
          },
          select: { assignmentId: true },
        });
        if (
          new Set(approvedSubmissions.map(({ assignmentId }) => assignmentId))
            .size < requiredAssignments.length
        )
          return;
      }
    }

    const requiredAssessmentLinks = await tx.courseAssessmentLink.findMany({
      where: {
        courseId: enrollment.course.id,
        requiredForCompletion: true,
        assessment: { status: 'PUBLISHED' },
      },
      select: { assessmentId: true },
    });
    if (requiredAssessmentLinks.length) {
      const requiredAssessmentIds = [
        ...new Set(
          requiredAssessmentLinks.map(({ assessmentId }) => assessmentId),
        ),
      ];
      const passedAttempts = await tx.assessmentAttempt.findMany({
        where: {
          userId: enrollment.user.id,
          assessmentId: { in: requiredAssessmentIds },
          passed: true,
        },
        select: { assessmentId: true },
      });
      if (
        new Set(passedAttempts.map(({ assessmentId }) => assessmentId)).size <
        requiredAssessmentIds.length
      ) {
        return;
      }
    }

    await tx.certificate.createMany({
      data: [
        {
          id: `academic-${enrollment.id}`,
          organizationId: ACADEMIC_ORGANIZATION_ID,
          userId: enrollment.user.id,
          courseId: enrollment.course.id,
          courseTitle: enrollment.course.title,
          issuedAt: new Date(),
        },
      ],
      skipDuplicates: true,
    });
  }
}
