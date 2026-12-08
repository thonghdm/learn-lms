import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { RbacService } from '../../rbac/rbac.service';
import {
  academic,
  academicCourse,
  pagination,
} from '../courses/course-builder.helpers';
import {
  AssessmentsQueryDto,
  AssessmentQuestionsDto,
  CourseLinkDto,
  CreateAssessmentDto,
  UpdateAssessmentDto,
} from './assessment.dto';
import { checkPassScore, requireAssessment } from './assessment.helpers';
import { AssessmentAssignmentsService } from './assessment-assignments.service';
import { hasFilter, questionInclude, questionView } from './question.helpers';

const courseLinkInclude = {
  course: { select: { id: true, title: true } },
  chapter: { select: { id: true, title: true } },
} as const;
const assessmentOrder = [
  { createdAt: 'desc' },
  { id: 'asc' },
] satisfies Prisma.AssessmentOrderByWithRelationInput[];
@Injectable()
export class AssessmentsService {
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
    private readonly assignments: AssessmentAssignmentsService,
  ) {}
  async courseOptions() {
    return this.db.course.findMany({
      where: { organizationId: academic },
      orderBy: [{ title: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        title: true,
        lessons: {
          orderBy: [{ order: 'asc' }, { id: 'asc' }],
          select: { id: true, title: true, order: true },
        },
      },
    });
  }
  async list(query: AssessmentsQueryDto) {
    const { page, pageSize, status, visibility, language } = query,
      search = query.search?.trim();
    const where: Prisma.AssessmentWhereInput = {
      ...(search
        ? {
            OR: [
              { title: { contains: search, mode: 'insensitive' } },
              { description: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(status && status !== 'ALL' ? { status } : {}),
      ...(visibility && visibility !== 'ALL' ? { visibility } : {}),
      ...(hasFilter(language) ? { language } : {}),
    };
    const [items, total] = await this.db.$transaction([
      this.db.assessment.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: assessmentOrder,
        include: {
          _count: { select: { questions: true, assignments: true } },
          courseLinks: {
            where: { course: { organizationId: academic } },
            include: courseLinkInclude,
            orderBy: [{ order: 'asc' }, { id: 'asc' }],
          },
        },
      }),
      this.db.assessment.count({ where }),
    ]);
    const sums = items.length
      ? await this.db.assessmentQuestion.groupBy({
          by: ['assessmentId'],
          where: { assessmentId: { in: items.map((a) => a.id) } },
          _sum: { points: true },
        })
      : [];
    const totals = new Map(sums.map((s) => [s.assessmentId, s._sum.points]));
    return {
      items: items.map(({ _count, courseLinks, ...a }) => ({
        ...a,
        questionCount: _count.questions,
        totalPoints: totals.get(a.id) ?? 0,
        linkedCourseCount: new Set(courseLinks.map((l) => l.courseId)).size,
        courseLinks,
        assignmentCount: _count.assignments,
      })),
      pagination: pagination(page, pageSize, total),
    };
  }
  async detail(id: string, showAssignments: boolean) {
    const assessment = await this.db.assessment.findUnique({
      where: { id },
      include: {
        questions: {
          orderBy: [{ order: 'asc' }, { questionId: 'asc' }],
          include: { question: { include: questionInclude } },
        },
        courseLinks: {
          where: { course: { organizationId: academic } },
          include: courseLinkInclude,
          orderBy: [{ order: 'asc' }, { id: 'asc' }],
        },
      },
    });
    if (!assessment) throw new NotFoundException('Assessment not found');
    const { questions, courseLinks, ...fields } = assessment;
    const assignments = showAssignments ? await this.assignments.list(id) : [];
    return {
      ...fields,
      questions: questions.map((q) => ({
        ...q,
        question: questionView(q.question),
      })),
      courseLinks,
      assignments,
      questionCount: questions.length,
      totalPoints: questions.reduce((total, q) => total + q.points, 0),
      linkedCourseCount: new Set(courseLinks.map((l) => l.courseId)).size,
      assignmentCount: assignments.length,
    };
  }
  create(actorId: string, dto: CreateAssessmentDto) {
    checkPassScore(
      {
        status: dto.status ?? 'DRAFT',
        graded: dto.graded ?? true,
        passScore: dto.passScore ?? 60,
      },
      0,
    );
    return this.rbac.mutate((db) =>
      db.assessment.create({
        data: {
          ...dto,
          title: dto.title.trim(),
          availableFrom: dto.availableFrom ? new Date(dto.availableFrom) : null,
          createdById: actorId,
        },
      }),
    );
  }
  update(id: string, dto: UpdateAssessmentDto) {
    return this.rbac.mutate(async (db) => {
      const current = await requireAssessment(db, id);
      const total = await db.assessmentQuestion.aggregate({
        where: { assessmentId: id },
        _sum: { points: true },
      });
      checkPassScore({ ...current, ...dto }, total._sum.points ?? 0);
      return db.assessment.update({
        where: { id },
        data: {
          ...dto,
          title: dto.title?.trim(),
          ...(dto.availableFrom !== undefined
            ? {
                availableFrom: dto.availableFrom
                  ? new Date(dto.availableFrom)
                  : null,
              }
            : {}),
        },
      });
    });
  }
  remove(id: string) {
    return this.rbac.mutate(async (db) => {
      if (await db.assessmentAttempt.count({ where: { assessmentId: id } }))
        throw new ConflictException('Assessment has attempts');
      await db.assessment.delete({ where: { id } });
      return { deleted: true };
    });
  }
  replaceQuestions(id: string, { items }: AssessmentQuestionsDto) {
    return this.rbac.mutate(async (db) => {
      const assessment = await requireAssessment(db, id);
      const totalPoints = items.reduce((total, item) => total + item.points, 0);
      checkPassScore(assessment, totalPoints);
      if (
        (await db.question.count({
          where: { id: { in: items.map((item) => item.questionId) } },
        })) !== items.length
      )
        throw new BadRequestException('Invalid question IDs');
      await db.assessmentQuestion.deleteMany({ where: { assessmentId: id } });
      if (items.length)
        await db.assessmentQuestion.createMany({
          data: items.map((item) => ({ ...item, assessmentId: id })),
        });
      await db.assessment.update({
        where: { id },
        data: { updatedAt: new Date() },
      });
      return { items, totalPoints };
    });
  }
  addCourseLink(id: string, dto: CourseLinkDto) {
    return this.rbac.mutate(async (db) => {
      await requireAssessment(db, id);
      await academicCourse(db, dto.courseId);
      if (dto.placement === 'CHAPTER') {
        if (!dto.chapterId)
          throw new BadRequestException(
            'chapterId is required for chapter placement',
          );
        if (
          !(await db.lesson.findFirst({
            where: { id: dto.chapterId, courseId: dto.courseId },
          }))
        )
          throw new NotFoundException('Chapter not found');
      } else if (dto.chapterId)
        throw new BadRequestException(
          'chapterId is only valid for chapter placement',
        );
      const where = {
        assessmentId: id,
        courseId: dto.courseId,
        placement: dto.placement,
        chapterId: dto.chapterId ?? null,
      };
      if (await db.courseAssessmentLink.findFirst({ where }))
        throw new ConflictException(
          'Assessment already linked at this placement',
        );
      const last = await db.courseAssessmentLink.aggregate({
        where: {
          courseId: dto.courseId,
          placement: dto.placement,
          chapterId: dto.chapterId ?? null,
        },
        _max: { order: true },
      });
      return db.courseAssessmentLink.create({
        data: { ...where, order: (last._max.order ?? -1) + 1 },
        include: courseLinkInclude,
      });
    });
  }
  removeCourseLink(id: string, linkId: string) {
    return this.rbac.mutate(async (db) => {
      const deleted = await db.courseAssessmentLink.deleteMany({
        where: {
          id: linkId,
          assessmentId: id,
          course: { organizationId: academic },
        },
      });
      if (!deleted.count) throw new NotFoundException('Course link not found');
      return { deleted: true };
    });
  }
}
