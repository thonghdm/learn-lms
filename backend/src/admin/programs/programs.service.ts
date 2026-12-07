import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { RbacService } from '../../rbac/rbac.service';
import { academic, pagination } from '../courses/course-builder.helpers';
import {
  CreateProgramDto,
  ProgramsQueryDto,
  UpdateProgramDto,
} from './program.dto';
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
@Injectable()
export class ProgramsService {
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
  ) {}
  async list(query: ProgramsQueryDto) {
    const { page = 1, pageSize = 10, search, status } = query;
    const where: Prisma.LearningProgramWhereInput = {
      ...(status && status !== 'ALL' ? { status } : {}),
      ...(search
        ? {
            OR: [
              { title: { contains: search, mode: 'insensitive' } },
              { code: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.db.learningProgram.findMany({
        where,
        include,
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.db.learningProgram.count({ where }),
    ]);
    return { items, pagination: pagination(page, pageSize, total) };
  }
  async get(id: string) {
    const program = await this.db.learningProgram.findUnique({
      where: { id },
      include,
    });
    if (!program) throw new NotFoundException('Program not found');
    return program;
  }
  save(dto: CreateProgramDto | UpdateProgramDto, id?: string) {
    return this.rbac.mutate(async (db) => {
      if (id && !(await db.learningProgram.findUnique({ where: { id } })))
        throw new NotFoundException('Program not found');
      const { courses, ...fields } = dto;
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
      const data = {
        ...fields,
        ...(fields.code !== undefined
          ? { code: fields.code?.trim().toUpperCase() || null }
          : {}),
        ...(fields.title !== undefined ? { title: fields.title.trim() } : {}),
      };
      if (data.title !== undefined && !data.title)
        throw new BadRequestException('Title is required');
      if (id) {
        if (courses)
          await db.learningProgramCourse.deleteMany({
            where: { programId: id },
          });
        return db.learningProgram.update({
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
    });
  }
  remove(id: string) {
    return this.rbac.mutate(async (db) => {
      const program = await db.learningProgram.findUnique({
        where: { id },
        include: {
          _count: {
            select: {
              assignmentRules: true,
              enrollmentRequests: { where: { status: 'PENDING' } },
            },
          },
        },
      });
      if (!program) throw new NotFoundException('Program not found');
      if (program._count.assignmentRules || program._count.enrollmentRequests)
        throw new ConflictException(
          'Program has assignments or pending requests',
        );
      await db.learningProgram.delete({ where: { id } });
      return { deleted: true };
    });
  }
}
