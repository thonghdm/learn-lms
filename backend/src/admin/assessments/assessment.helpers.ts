import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Assessment } from '@prisma/client';
import { Db } from '../../rbac/rbac.service';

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
  const assessment = await db.assessment.findUnique({ where: { id } });
  if (!assessment) throw new NotFoundException('Assessment not found');
  return assessment;
}
