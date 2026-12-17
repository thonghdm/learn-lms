import { reconcileGrants } from '../assignments/assignment-reconciliation';
import { recalculateEnrollmentDeadlinesForCourses } from '../../enrollments/enrollment-sources';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { EnrollmentTargetsService } from '../assignments/enrollment-targets.service';
import { finalizeTemporaryMediaAssets } from '../media/media-finalization.helper';
import { RbacService, SessionActor } from '../../rbac/rbac.service';
import { academic, pagination } from '../courses/course-builder.helpers';
import {
  CreateProgramDto,
  ProgramsQueryDto,
  UpdateProgramDto,
} from './program.dto';
const academicProgram = {
  courses: { every: { course: { organizationId: academic } } },
} satisfies Prisma.LearningProgramWhereInput;

const include = {
  courses: {
    orderBy: [{ order: 'asc' as const }, { courseId: 'asc' as const }],
    include: {
      course: {
        select: { id: true, title: true, status: true, imageUrl: true },
      },
    },
  },
  _count: { select: { courses: true } },
} satisfies Prisma.LearningProgramInclude;
const listInclude = {
  courses: {
    orderBy: [{ order: 'asc' as const }, { courseId: 'asc' as const }],
    include: {
      course: {
        select: { id: true, title: true, status: true },
      },
    },
  },
  _count: { select: { courses: true } },
} satisfies Prisma.LearningProgramInclude;
@Injectable()
export class ProgramsService {
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
    private readonly targets: EnrollmentTargetsService,
  ) {}
  async list(query: ProgramsQueryDto) {
    const { page = 1, pageSize = 10, search, status } = query;
    const normalizedSearch = search?.trim();
    const searchWhere: Prisma.LearningProgramWhereInput = normalizedSearch
      ? {
          OR: [
            { title: { contains: normalizedSearch, mode: 'insensitive' } },
            { code: { contains: normalizedSearch, mode: 'insensitive' } },
            {
              courses: {
                some: {
                  course: {
                    title: {
                      contains: normalizedSearch,
                      mode: 'insensitive',
                    },
                  },
                },
              },
            },
          ],
        }
      : {};
    const where: Prisma.LearningProgramWhereInput = {
      ...academicProgram,
      ...searchWhere,
      ...(status && status !== 'ALL' ? { status } : {}),
    };
    const [programs, total, groupedCounts] = await this.db.$transaction([
      this.db.learningProgram.findMany({
        where,
        include: listInclude,
        orderBy: [
          { pinned: 'desc' },
          { learnerOrder: 'asc' },
          { updatedAt: 'desc' },
          { id: 'asc' },
        ],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.db.learningProgram.count({ where }),
      this.db.learningProgram.groupBy({
        by: ['status'],
        where: { ...academicProgram, ...searchWhere },
        _count: { _all: true },
      }),
    ]);
    const counts = {
      DRAFT: 0,
      PUBLISHED: 0,
      ARCHIVED: 0,
      total: 0,
    };
    for (const group of groupedCounts) {
      counts[group.status] = group._count._all;
      counts.total += group._count._all;
    }
    const items = programs.map((program) => {
      const requiredCount = program.courses.filter(
        ({ isRequired }) => isRequired,
      ).length;
      const electiveCount = program.courses.length - requiredCount;
      return {
        ...program,
        requiredCount,
        electiveCount,
        totalCourses: program.courses.length,
      };
    });
    return { items, pagination: pagination(page, pageSize, total), counts };
  }
  courseOptions() {
    return this.db.course
      .findMany({
        where: { organizationId: academic },
        select: {
          id: true,
          code: true,
          title: true,
          status: true,
          courseTags: {
            select: {
              tag: { select: { id: true, nameI18n: true } },
            },
          },
        },
        orderBy: [{ title: 'asc' }, { id: 'asc' }],
      })
      .then((courses) =>
        courses.map(({ courseTags, ...course }) => ({
          ...course,
          tags: courseTags.map(({ tag }) => tag),
        })),
      );
  }
  pin(actor: SessionActor, id: string, pinned: boolean) {
    return this.rbac.mutateAcademic(actor, 'course', 'update', async (db) => {
      if (
        !(await db.learningProgram.findUnique({
          where: { id, ...academicProgram },
          select: { id: true },
        }))
      )
        throw new NotFoundException('Program not found');
      return db.learningProgram.update({
        where: { id },
        data: { pinned },
      });
    });
  }
  reorder(actor: SessionActor, orderedIds: string[]) {
    return this.rbac.mutateAcademic(actor, 'course', 'update', async (db) => {
      if (new Set(orderedIds).size !== orderedIds.length)
        throw new BadRequestException('Duplicate program IDs');
      const programs = await db.learningProgram.findMany({
        where: academicProgram,
        select: { id: true },
      });
      const currentIds = new Set(programs.map(({ id }) => id));
      if (orderedIds.some((id) => !currentIds.has(id)))
        throw new NotFoundException('Program not found');
      const submittedIds = new Set(orderedIds);
      if (
        orderedIds.length !== programs.length ||
        programs.some(({ id }) => !submittedIds.has(id))
      )
        throw new BadRequestException(
          'Program order must include every program',
        );
      for (const [learnerOrder, id] of orderedIds.entries())
        await db.learningProgram.update({
          where: { id },
          data: { learnerOrder },
        });
      return { orderedIds };
    });
  }
  duplicate(actor: SessionActor, id: string) {
    return this.rbac.mutateAcademic(actor, 'course', 'create', async (db) => {
      const source = await db.learningProgram.findUnique({
        where: { id, ...academicProgram },
        include: {
          courses: {
            orderBy: [{ order: 'asc' }, { courseId: 'asc' }],
            select: { courseId: true, order: true, isRequired: true },
          },
        },
      });
      if (!source) throw new NotFoundException('Program not found');
      return db.learningProgram.create({
        data: {
          code: null,
          title: source.title,
          description: source.description,
          coverUrl: source.coverUrl,
          status: 'DRAFT',
          enrollmentMode: source.enrollmentMode,
          certificateTemplateId: source.certificateTemplateId,
          staged: source.staged,
          electiveCreditsRequired: source.electiveCreditsRequired,
          pinned: source.pinned,
          learnerOrder: 0,
          courses: {
            create: source.courses.map(({ courseId, order, isRequired }) => ({
              courseId,
              order,
              isRequired,
            })),
          },
        },
        include,
      });
    });
  }
  async get(id: string) {
    const program = await this.db.learningProgram.findUnique({
      where: { id, ...academicProgram },
      include,
    });
    if (!program) throw new NotFoundException('Program not found');
    return program;
  }
  save(
    actor: SessionActor,
    dto: CreateProgramDto | UpdateProgramDto,
    id?: string,
  ) {
    return this.rbac.mutateAcademic(
      actor,
      'course',
      id ? 'update' : 'create',
      async (db, actorUser) => {
        if (id)
          await db.$queryRaw`SELECT "id" FROM "LearningProgram" WHERE "id" = ${id} FOR UPDATE`;
        const current = id
          ? await db.learningProgram.findUnique({
              where: { id, ...academicProgram },
              select: { status: true, courses: { select: { courseId: true } } },
            })
          : null;
        if (id && !current) throw new NotFoundException('Program not found');
        const { courses, ...fields } = dto;
        if (
          fields.certificateTemplateId != null &&
          !(await db.certificateTemplate.findUnique({
            where: { id: fields.certificateTemplateId },
            select: { id: true },
          }))
        )
          throw new BadRequestException('Certificate template not found');
        if (courses) {
          const ids = courses.map((c) => c.courseId);
          if (new Set(ids).size !== ids.length)
            throw new BadRequestException('Duplicate course IDs');
          if (
            (await db.course.count({
              where: { id: { in: ids }, organizationId: academic },
            })) !== ids.length
          )
            throw new NotFoundException('Course not found');
        }
        if (
          (fields.status ?? current?.status) === 'PUBLISHED' &&
          (courses || fields.status === 'PUBLISHED')
        ) {
          const members = (courses ?? current?.courses ?? []).map(
            ({ courseId }) => courseId,
          );
          if (
            !members.length ||
            (await db.course.count({
              where: {
                id: { in: members },
                organizationId: academic,
                status: 'PUBLISHED',
              },
            })) !== members.length
          )
            throw new BadRequestException(
              'Program requires one or more published courses and no unpublished courses',
            );
        }
        const data = {
          ...fields,
          ...(fields.code !== undefined
            ? { code: fields.code?.trim().toUpperCase() || null }
            : {}),
          ...(fields.title !== undefined ? { title: fields.title.trim() } : {}),
        };
        if (data.title !== undefined && !data.title)
          throw new BadRequestException('Title is required');
        await finalizeTemporaryMediaAssets(db, actorUser.id, {
          texts: [fields.coverUrl],
        });
        if (id) {
          if (current) {
            const status = fields.status ?? current.status;
            const restoring =
              current.status === 'ARCHIVED' && status !== 'ARCHIVED';
            const previous = new Set(
              current.courses.map((link) => link.courseId),
            );
            const members = (courses ?? current.courses).map(
              (link) => link.courseId,
            );
            const added = members.filter((id) => !previous.has(id));
            const publishing =
              status === 'PUBLISHED' && current.status !== 'PUBLISHED';
            if (restoring || publishing || added.length)
              await reconcileGrants(
                db,
                this.targets,
                actorUser,
                { programId: id },
                status !== 'PUBLISHED' ? [] : publishing ? members : added,
                restoring || added.length > 0,
              );
          }
          if (courses)
            await db.learningProgramCourse.deleteMany({
              where: { programId: id },
            });
          const saved = await db.learningProgram.update({
            where: { id },
            data: {
              ...data,
              ...(courses
                ? {
                    courses: {
                      create: courses.map((c, index) => ({
                        ...c,
                        order: c.order ?? index,
                      })),
                    },
                  }
                : {}),
            },
            include,
          });
          if (current) {
            const nextStatus = fields.status ?? current.status;
            const previousIds = current.courses.map((link) => link.courseId);
            const nextIds = (courses ?? current.courses).map(
              (link) => link.courseId,
            );
            const prevSet = new Set(previousIds);
            const nextSet = new Set(nextIds);
            const removedIds = previousIds.filter((cid) => !nextSet.has(cid));
            const addedIds = nextIds.filter((cid) => !prevSet.has(cid));
            const affectedCourseIds =
              nextStatus !== 'PUBLISHED' && current.status === 'PUBLISHED'
                ? previousIds
                : nextStatus === 'PUBLISHED' && current.status !== 'PUBLISHED'
                  ? nextIds
                  : nextStatus === 'PUBLISHED'
                    ? [...removedIds, ...addedIds]
                    : [];
            if (affectedCourseIds.length) {
              await recalculateEnrollmentDeadlinesForCourses(
                db,
                affectedCourseIds,
              );
            }
          }
          return saved;
        }
        return db.learningProgram.create({
          data: {
            ...data,
            title: data.title!,
            courses: {
              create: (courses ?? []).map((c, index) => ({
                ...c,
                order: c.order ?? index,
              })),
            },
          },
          include,
        });
      },
    );
  }
  remove(actor: SessionActor, id: string) {
    return this.rbac.mutateAcademic(actor, 'course', 'delete', async (db) => {
      const program = await db.learningProgram.findUnique({
        where: { id, ...academicProgram },
        include: {
          _count: {
            select: {
              assignmentRules: true,
              enrollmentRequests: true,
            },
          },
        },
      });
      if (!program) throw new NotFoundException('Program not found');
      if (program._count.assignmentRules || program._count.enrollmentRequests)
        throw new ConflictException(
          'Program has assignments or enrollment requests',
        );
      await db.learningProgram.delete({ where: { id } });
      return { deleted: true };
    });
  }
}
