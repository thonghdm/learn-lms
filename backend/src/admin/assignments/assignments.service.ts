import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { RbacService } from '../../rbac/rbac.service';
import { pagination } from '../courses/course-builder.helpers';
import { AssignmentsQueryDto, CreateAssignmentDto } from './assignment.dto';
import { EnrollmentTargetsService } from './enrollment-targets.service';
const include = {
  course: { select: { id: true, title: true, code: true } },
  program: { select: { id: true, title: true, code: true } },
} as const;
@Injectable()
export class AssignmentsService {
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
    private readonly targets: EnrollmentTargetsService,
  ) {}
  async list(query: AssignmentsQueryDto) {
    const { page = 1, pageSize = 10, search, type } = query;
    const where: Prisma.CourseAssignmentRuleWhereInput = {
      OR: [
        { course: { organizationId: 'default-academic' } },
        { programId: { not: null } },
      ],
      ...(type === 'course'
        ? { courseId: { not: null } }
        : type === 'program'
          ? { programId: { not: null } }
          : {}),
      ...(search
        ? {
            AND: [
              {
                OR: [
                  {
                    course: {
                      title: { contains: search, mode: 'insensitive' },
                    },
                  },
                  {
                    program: {
                      title: { contains: search, mode: 'insensitive' },
                    },
                  },
                  { note: { contains: search, mode: 'insensitive' } },
                ],
              },
            ],
          }
        : {}),
    };
    const [rules, total] = await Promise.all([
      this.db.courseAssignmentRule.findMany({
        where,
        include,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      }),
      this.db.courseAssignmentRule.count({ where }),
    ]);
    const items = await Promise.all(
      rules.map(async (rule) => ({
        ...rule,
        targets: await this.targets.labels(this.db, rule),
        matchedUserCount: (await this.targets.users(this.db, rule)).length,
      })),
    );
    return { items, pagination: pagination(page, pageSize, total) };
  }
  create(actorId: string, dto: CreateAssignmentDto) {
    return this.rbac.mutate(async (db) => {
      const courses = await this.targets.courses(
        db,
        dto.courseId,
        dto.programId,
      );
      await this.targets.validate(db, dto);
      const rule = await db.courseAssignmentRule.create({
        data: {
          ...dto,
          dueAt: dto.dueAt ? new Date(dto.dueAt) : null,
          createdById: actorId,
        },
        include,
      });
      const enrolledCount =
        rule.policy === 'AUTO_ENROLL'
          ? await this.targets.enroll(
              db,
              await this.targets.users(db, rule),
              courses,
            )
          : 0;
      return { rule, enrolledCount };
    });
  }
  remove(id: string) {
    return this.rbac.mutate(async (db) => {
      const rule = await db.courseAssignmentRule.findUnique({ where: { id } });
      if (!rule) throw new NotFoundException('Assignment rule not found');
      await this.targets.courses(db, rule.courseId, rule.programId);
      await db.courseAssignmentRule.delete({ where: { id } });
      return { deleted: true };
    });
  }
}
