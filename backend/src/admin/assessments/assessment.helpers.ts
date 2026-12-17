import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Assessment } from '@prisma/client';
import { academicAssessment } from '../../learner/assessment-policy';
import { lockTransactionKey } from '../../prisma/transaction-lock';
import { Db } from '../../rbac/rbac.service';

export function validateAssessmentConfig(
  assessment: Pick<
    Assessment,
    'graded' | 'status' | 'passScore' | 'timeLimitEnabled' | 'timeLimitMinutes'
  >,
  questionCount: number,
  totalPoints: number,
) {
  if (
    assessment.timeLimitEnabled &&
    (!assessment.timeLimitMinutes || assessment.timeLimitMinutes < 1)
  )
    throw new BadRequestException(
      'timeLimitMinutes is required when timeLimitEnabled is true',
    );
  if (assessment.status === 'PUBLISHED') {
    if (questionCount < 1)
      throw new BadRequestException(
        'Published assessment must have at least one question',
      );
    if (assessment.graded && totalPoints < assessment.passScore)
      throw new BadRequestException(
        'Total question points cannot be less than passing score',
      );
  }
}

export function checkPassScore(
  assessment: Pick<Assessment, 'graded' | 'status' | 'passScore'>,
  totalPoints: number,
) {
  if (
    assessment.status === 'PUBLISHED' &&
    assessment.graded &&
    totalPoints < assessment.passScore
  )
    throw new BadRequestException(
      'Total question points cannot be less than passing score',
    );
}

export async function lockAssessmentStructures(
  db: Db,
  assessmentIds: string[],
) {
  const uniqueIds = [...new Set(assessmentIds)].sort();
  for (const id of uniqueIds) {
    await lockTransactionKey(db, 'assessment-structure', id);
  }
}

export async function isAssessmentProtected(db: Db, assessmentIds: string[]) {
  if (!assessmentIds.length) return false;
  const now = new Date();
  const [attemptCount, activeTimerCount] = await Promise.all([
    db.assessmentAttempt.count({
      where: { assessmentId: { in: assessmentIds } },
    }),
    db.assessmentTimer.count({
      where: {
        assessmentId: { in: assessmentIds },
        OR: [
          { expiresAt: { gt: now } },
          { mode: 'UNTIMED', sessionId: { not: null } },
        ],
      },
    }),
  ]);
  return attemptCount > 0 || activeTimerCount > 0;
}

export async function assertAssessmentsUnprotected(
  db: Db,
  assessmentIds: string[],
  message: string,
) {
  await lockAssessmentStructures(db, assessmentIds);
  if (await isAssessmentProtected(db, assessmentIds)) {
    throw new ConflictException(message);
  }
}

export async function requireAssessment(db: Db, id: string) {
  const assessment = await db.assessment.findFirst({
    where: { id, ...academicAssessment },
  });
  if (!assessment) throw new NotFoundException('Assessment not found');
  return assessment;
}
