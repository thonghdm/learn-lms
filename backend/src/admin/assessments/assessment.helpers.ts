import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Assessment } from '@prisma/client';
import { academicAssessment } from '../../learner/assessment-policy';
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

export async function requireAssessment(db: Db, id: string) {
  const assessment = await db.assessment.findFirst({
    where: { id, ...academicAssessment },
  });
  if (!assessment) throw new NotFoundException('Assessment not found');
  return assessment;
}
