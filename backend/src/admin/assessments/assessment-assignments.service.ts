import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AssessmentAssignment } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { Db, RbacService } from '../../rbac/rbac.service';
import { EnrollmentTargetsService } from '../assignments/enrollment-targets.service';
import { AssessmentAssignmentDto } from './assessment.dto';
import { requireAssessment } from './assessment.helpers';

@Injectable()
export class AssessmentAssignmentsService {
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
    private readonly targets: EnrollmentTargetsService,
  ) {}
  private async view(db: Db, assignment: AssessmentAssignment) {
    const [targets, users] = await Promise.all([
      this.targets.labels(db, assignment),
      this.targets.users(db, assignment),
    ]);
    return { ...assignment, targets, matchedUserCount: users.length };
  }
  async list(assessmentId: string) {
    await requireAssessment(this.db, assessmentId);
    const assignments = await this.db.assessmentAssignment.findMany({
      where: { assessmentId },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });
    return Promise.all(assignments.map((a) => this.view(this.db, a)));
  }
  create(assessmentId: string, actorId: string, dto: AssessmentAssignmentDto) {
    return this.rbac.mutate(async (db) => {
      await requireAssessment(db, assessmentId);
      const {
        targetType,
        orgUnitIds = [],
        roleIds = [],
        userIds = [],
        dueAt,
        note,
      } = dto;
      if (
        targetType === 'GROUP'
          ? userIds?.length
          : orgUnitIds?.length || roleIds?.length
      )
        throw new BadRequestException('Targets do not match assignment type');
      await this.targets.validate(db, dto);
      const assignment = await db.assessmentAssignment.create({
        data: {
          assessmentId,
          createdById: actorId,
          targetType,
          orgUnitIds: orgUnitIds ?? [],
          roleIds: roleIds ?? [],
          userIds: userIds ?? [],
          dueAt: dueAt ? new Date(dueAt) : null,
          note,
        },
      });
      return this.view(db, assignment);
    });
  }
  remove(assessmentId: string, assignmentId: string) {
    return this.rbac.mutate(async (db) => {
      const deleted = await db.assessmentAssignment.deleteMany({
        where: { assessmentId, id: assignmentId },
      });
      if (!deleted.count)
        throw new NotFoundException('Assessment assignment not found');
      return { deleted: true };
    });
  }
}
