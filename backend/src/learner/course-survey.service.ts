import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CourseCompletionService } from '../progress/course-completion.service';
import {
  academic,
  academicCourse,
  pagination,
} from '../admin/courses/course-builder.helpers';
import {
  type AdminCourseSurveyQueryDto,
  type UpsertCourseSurveyDto,
} from './course-review.dto';

export type NormalizedSurveyQuestionType =
  | 'RATING'
  | 'SCALE'
  | 'SINGLE_CHOICE'
  | 'MULTIPLE_CHOICE'
  | 'TEXT';

export interface NormalizedSurveyQuestion {
  id: string;
  prompt: string;
  type: NormalizedSurveyQuestionType;
  required: boolean;
  options: string[];
}

export interface StoredSurveyAnswer {
  questionId: string;
  prompt: string;
  type: NormalizedSurveyQuestionType;
  value: string | number | string[];
}

const VALID_TYPES: ReadonlySet<string> = new Set([
  'RATING',
  'SCALE',
  'SINGLE_CHOICE',
  'MULTIPLE_CHOICE',
  'TEXT',
]);

function normalizeSurveyQuestions(raw: unknown): NormalizedSurveyQuestion[] {
  if (!Array.isArray(raw)) return [];
  const seenIds = new Set<string>();
  return raw.slice(0, 100).map((value, index) => {
    const item =
      value && typeof value === 'object'
        ? (value as Record<string, unknown>)
        : {};
    const baseId =
      typeof item.id === 'string' && item.id.trim()
        ? item.id.trim()
        : `q-${index + 1}`;
    const id = seenIds.has(baseId) ? `${baseId}-${index + 1}` : baseId;
    seenIds.add(id);

    const mappedType =
      item.type === 'CHOICE'
        ? 'SINGLE_CHOICE'
        : item.type === 'NPS'
          ? 'SCALE'
          : item.type;
    const type: NormalizedSurveyQuestionType =
      typeof mappedType === 'string' && VALID_TYPES.has(mappedType)
        ? (mappedType as NormalizedSurveyQuestionType)
        : 'RATING';

    return {
      id,
      prompt: typeof item.prompt === 'string' ? item.prompt : '',
      type,
      required: item.required !== false,
      options: Array.isArray(item.options)
        ? item.options.filter(
            (option): option is string => typeof option === 'string',
          )
        : [],
    };
  });
}

function normalizeStoredAnswers(raw: unknown): StoredSurveyAnswer[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === 'object' && !Array.isArray(item),
    )
    .filter(
      (item) =>
        typeof item.questionId === 'string' &&
        typeof item.prompt === 'string' &&
        typeof item.type === 'string' &&
        item.value !== undefined,
    )
    .map((item) => ({
      questionId: item.questionId as string,
      prompt: item.prompt as string,
      type: item.type as NormalizedSurveyQuestionType,
      value: item.value as string | number | string[],
    }));
}

@Injectable()
export class CourseSurveyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly completion: CourseCompletionService,
  ) {}

  private async resolveAttachedSurvey(surveyTemplateId: string | null) {
    if (!surveyTemplateId) return null;
    const template = await this.prisma.surveyTemplate.findFirst({
      where: { id: surveyTemplateId, status: 'ACTIVE' },
      select: { id: true, nameI18n: true, questionsJson: true },
    });
    if (!template) return null;
    const questions = normalizeSurveyQuestions(template.questionsJson);
    if (!questions.length) return null;

    return {
      id: template.id,
      nameI18n: template.nameI18n,
      questions,
    };
  }

  private validateAndBuildAnswers(
    questions: NormalizedSurveyQuestion[],
    rawAnswers: unknown,
  ): StoredSurveyAnswer[] {
    const inputList = Array.isArray(rawAnswers) ? rawAnswers : [];
    const byQuestionId = new Map<string, unknown>();
    for (const entry of inputList) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      const obj = entry as Record<string, unknown>;
      if (typeof obj.questionId === 'string' && obj.questionId.trim()) {
        byQuestionId.set(obj.questionId.trim(), obj.value);
      }
    }

    const stored: StoredSurveyAnswer[] = [];
    for (const question of questions) {
      const rawValue = byQuestionId.get(question.id);
      const isMissing =
        rawValue === undefined ||
        rawValue === null ||
        (typeof rawValue === 'string' && rawValue.trim() === '') ||
        (Array.isArray(rawValue) && rawValue.length === 0);

      if (isMissing) {
        if (question.required) {
          throw new BadRequestException(
            `Required survey question "${question.prompt || question.id}" must be answered`,
          );
        }
        continue;
      }

      if (question.type === 'RATING') {
        if (
          typeof rawValue !== 'number' ||
          !Number.isInteger(rawValue) ||
          rawValue < 1 ||
          rawValue > 5
        ) {
          throw new BadRequestException(
            `Survey rating for "${question.prompt || question.id}" must be an integer between 1 and 5`,
          );
        }
        stored.push({
          questionId: question.id,
          prompt: question.prompt,
          type: question.type,
          value: rawValue,
        });
        continue;
      }

      if (question.type === 'SCALE') {
        if (
          typeof rawValue !== 'number' ||
          !Number.isInteger(rawValue) ||
          rawValue < 1 ||
          rawValue > 10
        ) {
          throw new BadRequestException(
            `Survey scale for "${question.prompt || question.id}" must be an integer between 1 and 10`,
          );
        }
        stored.push({
          questionId: question.id,
          prompt: question.prompt,
          type: question.type,
          value: rawValue,
        });
        continue;
      }

      if (question.type === 'SINGLE_CHOICE') {
        if (
          typeof rawValue !== 'string' ||
          !question.options.includes(rawValue)
        ) {
          throw new BadRequestException(
            `Survey selection for "${question.prompt || question.id}" is invalid`,
          );
        }
        stored.push({
          questionId: question.id,
          prompt: question.prompt,
          type: question.type,
          value: rawValue,
        });
        continue;
      }

      if (question.type === 'MULTIPLE_CHOICE') {
        if (!Array.isArray(rawValue)) {
          throw new BadRequestException(
            `Survey selections for "${question.prompt || question.id}" must be a list`,
          );
        }
        const unique = Array.from(
          new Set(rawValue.filter((v): v is string => typeof v === 'string')),
        );
        if (
          unique.length !== rawValue.length ||
          unique.some((v) => !question.options.includes(v))
        ) {
          throw new BadRequestException(
            `Survey selections for "${question.prompt || question.id}" contain invalid options`,
          );
        }
        if (question.required && unique.length === 0) {
          throw new BadRequestException(
            `Required survey question "${question.prompt || question.id}" must have at least one selection`,
          );
        }
        stored.push({
          questionId: question.id,
          prompt: question.prompt,
          type: question.type,
          value: unique,
        });
        continue;
      }

      if (typeof rawValue !== 'string' || rawValue.trim().length > 2000) {
        throw new BadRequestException(
          `Survey text answer for "${question.prompt || question.id}" must be 2000 characters or less`,
        );
      }
      stored.push({
        questionId: question.id,
        prompt: question.prompt,
        type: question.type,
        value: rawValue.trim(),
      });
    }

    return stored;
  }

  private serializeLearnerResponse(record: {
    id: string;
    courseId: string;
    surveyTemplateId: string;
    anonymous: boolean;
    answersJson: Prisma.JsonValue;
    createdAt: Date;
    updatedAt: Date;
  }) {
    return {
      id: record.id,
      courseId: record.courseId,
      surveyTemplateId: record.surveyTemplateId,
      anonymous: record.anonymous,
      answers: normalizeStoredAnswers(record.answersJson),
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
    };
  }

  async getLearnerSurveyState(userId: string, courseId: string) {
    const course = await this.prisma.course.findFirst({
      where: {
        id: courseId,
        organizationId: academic,
        status: 'PUBLISHED',
      },
      select: {
        id: true,
        surveyTemplateId: true,
      },
    });
    if (!course) {
      throw new NotFoundException('Course not found');
    }

    const [enrollment, user, evaluation, existingResponse, surveyTemplate] =
      await Promise.all([
        this.prisma.enrollment.findUnique({
          where: { userId_courseId: { userId, courseId } },
          select: { status: true },
        }),
        this.prisma.user.findUnique({
          where: { id: userId },
          select: {
            active: true,
            memberships: {
              where: { organizationId: academic, active: true },
              select: { id: true },
              take: 1,
            },
          },
        }),
        this.completion.evaluateCourseCompletion(this.prisma, userId, courseId),
        this.prisma.courseSurveyResponse.findUnique({
          where: { userId_courseId: { userId, courseId } },
        }),
        this.resolveAttachedSurvey(course.surveyTemplateId),
      ]);

    const activeEnrolled =
      enrollment?.status === 'active' &&
      Boolean(user?.active) &&
      Boolean(user?.memberships.length);

    return {
      attached: Boolean(surveyTemplate),
      eligible: Boolean(surveyTemplate && activeEnrolled),
      courseCompleted: evaluation.eligible,
      surveyTemplate,
      response:
        existingResponse &&
        surveyTemplate &&
        existingResponse.surveyTemplateId === surveyTemplate.id
          ? this.serializeLearnerResponse(existingResponse)
          : null,
    };
  }

  async upsertLearnerSurveyResponse(
    userId: string,
    courseId: string,
    dto: UpsertCourseSurveyDto,
  ) {
    const course = await this.prisma.course.findFirst({
      where: {
        id: courseId,
        organizationId: academic,
        status: 'PUBLISHED',
      },
      select: {
        id: true,
        surveyTemplateId: true,
      },
    });
    if (!course) {
      throw new NotFoundException('Course not found');
    }

    const [enrollment, user, surveyTemplate] = await Promise.all([
      this.prisma.enrollment.findUnique({
        where: { userId_courseId: { userId, courseId } },
        select: { status: true },
      }),
      this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          active: true,
          memberships: {
            where: { organizationId: academic, active: true },
            select: { id: true },
            take: 1,
          },
        },
      }),
      this.resolveAttachedSurvey(course.surveyTemplateId),
    ]);

    if (
      enrollment?.status !== 'active' ||
      !user?.active ||
      !user.memberships.length
    ) {
      throw new ForbiddenException({
        statusCode: 403,
        error: 'Forbidden',
        code: 'ENROLLMENT_REQUIRED',
        message: 'Active course enrollment is required to submit this survey',
      });
    }

    if (!surveyTemplate) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        code: 'SURVEY_NOT_ATTACHED',
        message: 'No active survey is attached to this course',
      });
    }

    const validatedAnswers = this.validateAndBuildAnswers(
      surveyTemplate.questions,
      dto.answers,
    );
    const anonymous = Boolean(dto.anonymous);

    const saved = await this.prisma.courseSurveyResponse.upsert({
      where: { userId_courseId: { userId, courseId } },
      create: {
        courseId,
        userId,
        surveyTemplateId: surveyTemplate.id,
        anonymous,
        answersJson: validatedAnswers as unknown as Prisma.InputJsonValue,
      },
      update: {
        surveyTemplateId: surveyTemplate.id,
        anonymous,
        answersJson: validatedAnswers as unknown as Prisma.InputJsonValue,
      },
    });

    return this.serializeLearnerResponse(saved);
  }

  async getAdminCourseSurveyReport(
    courseId: string,
    query: AdminCourseSurveyQueryDto,
  ) {
    const course = await academicCourse(this.prisma, courseId);

    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(50, Math.max(1, query.pageSize ?? 10));

    const [attachedTemplate, allResponses, totalCount, pagedRows] =
      await Promise.all([
        course.surveyTemplateId
          ? this.prisma.surveyTemplate.findUnique({
              where: { id: course.surveyTemplateId },
              select: {
                id: true,
                nameI18n: true,
                status: true,
                questionsJson: true,
              },
            })
          : Promise.resolve(null),
        this.prisma.courseSurveyResponse.findMany({
          where: { courseId },
          select: {
            anonymous: true,
            answersJson: true,
          },
        }),
        this.prisma.courseSurveyResponse.count({ where: { courseId } }),
        this.prisma.courseSurveyResponse.findMany({
          where: { courseId },
          orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
          skip: (page - 1) * pageSize,
          take: pageSize,
          select: {
            id: true,
            courseId: true,
            surveyTemplateId: true,
            anonymous: true,
            answersJson: true,
            createdAt: true,
            updatedAt: true,
            user: {
              select: {
                id: true,
                username: true,
                email: true,
                firstName: true,
                lastName: true,
                employeeCode: true,
              },
            },
          },
        }),
      ]);

    const normalizedTemplate = attachedTemplate
      ? {
          id: attachedTemplate.id,
          nameI18n: attachedTemplate.nameI18n,
          status: attachedTemplate.status,
          questions: normalizeSurveyQuestions(attachedTemplate.questionsJson),
        }
      : null;

    const anonymousCount = allResponses.filter((r) => r.anonymous).length;

    const questionStats = (normalizedTemplate?.questions ?? []).map((q) => {
      let answerCount = 0;
      let numericSum = 0;
      const optionCounts: Record<string, number> = {};
      if (q.type === 'SINGLE_CHOICE' || q.type === 'MULTIPLE_CHOICE') {
        for (const opt of q.options) optionCounts[opt] = 0;
      }

      for (const resp of allResponses) {
        const answers = normalizeStoredAnswers(resp.answersJson);
        const match = answers.find((a) => a.questionId === q.id);
        if (!match) continue;
        answerCount++;
        if (
          (q.type === 'RATING' || q.type === 'SCALE') &&
          typeof match.value === 'number'
        ) {
          numericSum += match.value;
        } else if (
          q.type === 'SINGLE_CHOICE' &&
          typeof match.value === 'string'
        ) {
          optionCounts[match.value] = (optionCounts[match.value] ?? 0) + 1;
        } else if (
          q.type === 'MULTIPLE_CHOICE' &&
          Array.isArray(match.value)
        ) {
          for (const opt of match.value) {
            optionCounts[opt] = (optionCounts[opt] ?? 0) + 1;
          }
        }
      }

      return {
        questionId: q.id,
        prompt: q.prompt,
        type: q.type,
        answerCount,
        averageScore:
          (q.type === 'RATING' || q.type === 'SCALE') && answerCount > 0
            ? Math.round((numericSum / answerCount) * 100) / 100
            : null,
        optionCounts:
          q.type === 'SINGLE_CHOICE' || q.type === 'MULTIPLE_CHOICE'
            ? optionCounts
            : null,
      };
    });

    return {
      attachedTemplate: normalizedTemplate,
      summary: {
        totalResponses: totalCount,
        anonymousCount,
      },
      questionStats,
      items: pagedRows.map((row) => ({
        id: row.id,
        courseId: row.courseId,
        surveyTemplateId: row.surveyTemplateId,
        anonymous: row.anonymous,
        answers: normalizeStoredAnswers(row.answersJson),
        respondent: row.anonymous ? null : row.user,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      })),
      pagination: pagination(page, pageSize, totalCount),
    };
  }
}
