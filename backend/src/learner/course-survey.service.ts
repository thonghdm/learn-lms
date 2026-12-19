import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  lockTransactionKey,
  lockTransactionKeyShared,
} from '../prisma/transaction-lock';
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
import {
  MIN_ANONYMOUS_COHORT,
  type FeedbackPrivacyMeta,
  type FeedbackScope,
  isAnonymousCohortSuppressed,
  scopedFeedbackUserWhere,
} from './feedback-privacy';
import {
  computeSurveyTemplateRevision,
  type NormalizedSurveyQuestion,
  type NormalizedSurveyQuestionType,
  normalizeStoredAnswers,
  normalizeSurveyQuestions,
  type StoredSurveyAnswer,
} from './survey-template-revision';

export type {
  NormalizedSurveyQuestion,
  NormalizedSurveyQuestionType,
  StoredSurveyAnswer,
};

@Injectable()
export class CourseSurveyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly completion: CourseCompletionService,
  ) {}

  private async resolveAttachedSurvey(
    db: Prisma.TransactionClient | PrismaService,
    surveyTemplateId: string | null,
  ) {
    if (!surveyTemplateId) return null;
    const template = await db.surveyTemplate.findFirst({
      where: { id: surveyTemplateId, status: 'ACTIVE' },
      select: { id: true, nameI18n: true, questionsJson: true },
    });
    if (!template) return null;
    const questions = normalizeSurveyQuestions(template.questionsJson);
    if (!questions.length) return null;

    return {
      id: template.id,
      revision: computeSurveyTemplateRevision(template.questionsJson),
      nameI18n: template.nameI18n,
      questions,
    };
  }

  private validateAndBuildAnswers(
    questions: NormalizedSurveyQuestion[],
    rawAnswers: unknown,
  ): StoredSurveyAnswer[] {
    const inputList = Array.isArray(rawAnswers) ? rawAnswers : [];
    const validIds = new Set(questions.map((q) => q.id));
    const byQuestionId = new Map<string, unknown>();
    for (const entry of inputList) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        throw new BadRequestException('Invalid survey answer entry');
      }
      const obj = entry as Record<string, unknown>;
      if (typeof obj.questionId !== 'string' || !obj.questionId.trim()) {
        throw new BadRequestException('Invalid survey question identifier');
      }
      const qId = obj.questionId.trim();
      if (byQuestionId.has(qId)) {
        throw new BadRequestException(
          `Duplicate answer for survey question "${qId}"`,
        );
      }
      if (!validIds.has(qId)) {
        throw new BadRequestException({
          statusCode: 400,
          error: 'Bad Request',
          code: 'SURVEY_TEMPLATE_CHANGED',
          message: `Unknown survey question "${qId}"`,
        });
      }
      byQuestionId.set(qId, obj.value);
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
        this.resolveAttachedSurvey(this.prisma, course.surveyTemplateId),
      ]);

    const activeEnrolled =
      enrollment?.status === 'ACTIVE' &&
      Boolean(user?.active) &&
      Boolean(user?.memberships.length);

    const hasHistoricalLock = Boolean(
      existingResponse &&
      (!surveyTemplate ||
        existingResponse.surveyTemplateId !== surveyTemplate.id),
    );

    return {
      attached: Boolean(surveyTemplate),
      eligible: Boolean(surveyTemplate && activeEnrolled && !hasHistoricalLock),
      courseCompleted: evaluation.eligible,
      surveyTemplate,
      response:
        existingResponse &&
        surveyTemplate &&
        existingResponse.surveyTemplateId === surveyTemplate.id
          ? this.serializeLearnerResponse(existingResponse)
          : null,
      historicalResponseLocked: hasHistoricalLock,
      historicalResponse:
        hasHistoricalLock && existingResponse
          ? this.serializeLearnerResponse(existingResponse)
          : null,
    };
  }

  async upsertLearnerSurveyResponse(
    userId: string,
    courseId: string,
    dto: UpsertCourseSurveyDto,
  ) {
    const saved = await this.prisma.$transaction(async (tx) => {
      await lockTransactionKey(tx, 'course-survey', userId, courseId);

      const initialCourse = await tx.course.findFirst({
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
      if (!initialCourse) {
        throw new NotFoundException('Course not found');
      }

      if (initialCourse.surveyTemplateId) {
        await lockTransactionKeyShared(
          tx,
          'survey-template',
          initialCourse.surveyTemplateId,
        );
      }

      const course = await tx.course.findFirst({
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

      if (
        course.surveyTemplateId &&
        course.surveyTemplateId !== initialCourse.surveyTemplateId
      ) {
        await lockTransactionKeyShared(
          tx,
          'survey-template',
          course.surveyTemplateId,
        );
      }

      const [enrollment, user, existingResponse, surveyTemplate] =
        await Promise.all([
          tx.enrollment.findUnique({
            where: { userId_courseId: { userId, courseId } },
            select: { status: true },
          }),
          tx.user.findUnique({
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
          tx.courseSurveyResponse.findUnique({
            where: { userId_courseId: { userId, courseId } },
          }),
          this.resolveAttachedSurvey(tx, course.surveyTemplateId),
        ]);

      if (
        enrollment?.status !== 'ACTIVE' ||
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

      if (
        existingResponse &&
        existingResponse.surveyTemplateId !== surveyTemplate.id
      ) {
        throw new ConflictException({
          statusCode: 409,
          error: 'Conflict',
          code: 'HISTORICAL_SURVEY_RESPONSE_LOCKED',
          message:
            'Your previous survey response for an earlier template is preserved and cannot be overwritten by a different survey template.',
        });
      }

      if (
        dto.surveyTemplateId !== surveyTemplate.id ||
        dto.surveyTemplateRevision !== surveyTemplate.revision
      ) {
        throw new ConflictException({
          statusCode: 409,
          error: 'Conflict',
          code: 'SURVEY_TEMPLATE_CHANGED',
          message:
            'The attached survey template has changed. Please reload and try again.',
        });
      }

      if (
        existingResponse &&
        dto.anonymous !== undefined &&
        dto.anonymous !== existingResponse.anonymous
      ) {
        throw new ConflictException({
          statusCode: 409,
          error: 'Conflict',
          code: 'ANONYMITY_IMMUTABLE',
          message:
            'Anonymity setting cannot be changed after initial submission',
        });
      }

      const effectiveAnonymous = existingResponse
        ? existingResponse.anonymous
        : Boolean(dto.anonymous);

      const validatedAnswers = this.validateAndBuildAnswers(
        surveyTemplate.questions,
        dto.answers,
      );

      return tx.courseSurveyResponse.upsert({
        where: { userId_courseId: { userId, courseId } },
        create: {
          courseId,
          userId,
          surveyTemplateId: surveyTemplate.id,
          anonymous: effectiveAnonymous,
          answersJson: validatedAnswers as unknown as Prisma.InputJsonValue,
        },
        update: {
          surveyTemplateId: surveyTemplate.id,
          anonymous: effectiveAnonymous,
          answersJson: validatedAnswers as unknown as Prisma.InputJsonValue,
        },
      });
    });

    return this.serializeLearnerResponse(saved);
  }

  async getAdminCourseSurveyReport(
    courseId: string,
    query: AdminCourseSurveyQueryDto,
    scope?: FeedbackScope,
  ) {
    const course = await academicCourse(this.prisma, courseId);

    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(50, Math.max(1, query.pageSize ?? 10));

    const [attachedTemplate, allResponses] = await Promise.all([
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
        where: {
          courseId,
          user: scopedFeedbackUserWhere(scope),
        },
        select: {
          id: true,
          userId: true,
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
          revision: computeSurveyTemplateRevision(
            attachedTemplate.questionsJson,
          ),
          nameI18n: attachedTemplate.nameI18n,
          status: attachedTemplate.status,
          questions: normalizeSurveyQuestions(attachedTemplate.questionsJson),
        }
      : null;

    const identified = allResponses.filter((r) => !r.anonymous);
    const anonymous = allResponses.filter((r) => r.anonymous);
    const distinctAnonTotal = new Set(anonymous.map((r) => r.userId)).size;


    const anonByTemplate = new Map<string, Set<string>>();
    for (const row of anonymous) {
      let bucket = anonByTemplate.get(row.surveyTemplateId);
      if (!bucket) {
        bucket = new Set<string>();
        anonByTemplate.set(row.surveyTemplateId, bucket);
      }
      bucket.add(row.userId);
    }

    const overallAnonSuppressed =
      isAnonymousCohortSuppressed(distinctAnonTotal) ||
      (distinctAnonTotal > 0 && Boolean(scope?.allowedOrgUnitIds)) ||
      [...anonByTemplate.values()].some(group => isAnonymousCohortSuppressed(group.size));
    const currentTemplateId = normalizedTemplate?.id ?? null;
    const distinctAnonCurrent = currentTemplateId
      ? (anonByTemplate.get(currentTemplateId)?.size ?? 0)
      : 0;
    const distinctAnonHistorical = new Set(
      anonymous
        .filter((r) => r.surveyTemplateId !== currentTemplateId)
        .map((r) => r.userId),
    ).size;

    const templateBreakdownSuppressed =
      !overallAnonSuppressed &&
      (isAnonymousCohortSuppressed(distinctAnonCurrent) ||
        isAnonymousCohortSuppressed(distinctAnonHistorical));

    const identifiedCurrent = currentTemplateId
      ? identified.filter((r) => r.surveyTemplateId === currentTemplateId)
      : [];
    const identifiedHistorical = identified.filter(
      (r) => r.surveyTemplateId !== currentTemplateId,
    );
    const anonCurrent = currentTemplateId
      ? anonymous.filter((r) => r.surveyTemplateId === currentTemplateId)
      : [];
    const anonHistorical = anonymous.filter(
      (r) => r.surveyTemplateId !== currentTemplateId,
    );

    let summary: {
      totalResponses: number | null;
      anonymousCount: number | null;
      currentTemplateResponses: number | null;
      historicalTemplateResponses: number | null;
    };

    if (overallAnonSuppressed) {
      if (identified.length === 0) {
        summary = {
          totalResponses: null,
          anonymousCount: null,
          currentTemplateResponses: null,
          historicalTemplateResponses: null,
        };
      } else {
        summary = {
          totalResponses: identified.length,
          anonymousCount: null,
          currentTemplateResponses: identifiedCurrent.length,
          historicalTemplateResponses: identifiedHistorical.length,
        };
      }
    } else {
      summary = {
        totalResponses: identified.length + anonymous.length,
        anonymousCount: distinctAnonTotal,
        currentTemplateResponses: templateBreakdownSuppressed
          ? null
          : identifiedCurrent.length + anonCurrent.length,
        historicalTemplateResponses: templateBreakdownSuppressed
          ? null
          : identifiedHistorical.length + anonHistorical.length,
      };
    }

    const currentAnonSuppressed =
      overallAnonSuppressed || isAnonymousCohortSuppressed(distinctAnonCurrent);

    const questionStats = (normalizedTemplate?.questions ?? []).map((q) => {
      const collect = (subset: typeof allResponses) => {
        let answerCount = 0;
        let numericSum = 0;
        const optionCounts: Record<string, number> = {};
        const optionUsers = new Map<string, Set<string>>();
        if (q.type === 'SINGLE_CHOICE' || q.type === 'MULTIPLE_CHOICE') {
          for (const opt of q.options) {
            optionCounts[opt] = 0;
            optionUsers.set(opt, new Set<string>());
          }
        }
        const answeredUsers = new Set<string>();

        for (const resp of subset) {
          const answers = normalizeStoredAnswers(resp.answersJson);
          const match = answers.find(
            (a) => a.questionId === q.id && a.type === q.type,
          );
          if (!match) continue;
          if (q.type === 'RATING' || q.type === 'SCALE') {
            if (
              typeof match.value !== 'number' ||
              !Number.isFinite(match.value)
            ) {
              continue;
            }
            answerCount++;
            numericSum += match.value;
            answeredUsers.add(resp.userId);
          } else if (q.type === 'SINGLE_CHOICE') {
            if (typeof match.value !== 'string') continue;
            answerCount++;
            optionCounts[match.value] = (optionCounts[match.value] ?? 0) + 1;
            let optSet = optionUsers.get(match.value);
            if (!optSet) {
              optSet = new Set<string>();
              optionUsers.set(match.value, optSet);
            }
            optSet.add(resp.userId);
            answeredUsers.add(resp.userId);
          } else if (q.type === 'MULTIPLE_CHOICE') {
            if (!Array.isArray(match.value) || match.value.length === 0) {
              continue;
            }
            const validStrings = match.value.filter(
              (v): v is string => typeof v === 'string',
            );
            if (validStrings.length === 0) continue;
            answerCount++;
            for (const opt of validStrings) {
              optionCounts[opt] = (optionCounts[opt] ?? 0) + 1;
              let optSet = optionUsers.get(opt);
              if (!optSet) {
                optSet = new Set<string>();
                optionUsers.set(opt, optSet);
              }
              optSet.add(resp.userId);
            }
            answeredUsers.add(resp.userId);
          } else if (q.type === 'TEXT') {
            if (typeof match.value !== 'string' || !match.value.trim()) {
              continue;
            }
            answerCount++;
            answeredUsers.add(resp.userId);
          }
        }

        return {
          answerCount,
          numericSum,
          optionCounts,
          optionUsers,
          answeredUsers,
        };
      };

      const idStats = collect(identifiedCurrent);
      const anonStats = collect(anonCurrent);
      const qAnonSuppressed =
        currentAnonSuppressed ||
        isAnonymousCohortSuppressed(anonStats.answeredUsers.size) ||
        isAnonymousCohortSuppressed(distinctAnonCurrent - anonStats.answeredUsers.size);

      if (qAnonSuppressed) {
        if (idStats.answerCount === 0) {
          return {
            questionId: q.id,
            prompt: q.prompt,
            type: q.type,
            answerCount: null,
            averageScore: null,
            optionCounts: null,
            suppressed: true,
            optionBreakdownSuppressed: false,
          };
        }
        return {
          questionId: q.id,
          prompt: q.prompt,
          type: q.type,
          answerCount: idStats.answerCount,
          averageScore:
            q.type === 'RATING' || q.type === 'SCALE'
              ? Math.round((idStats.numericSum / idStats.answerCount) * 100) /
                100
              : null,
          optionCounts:
            q.type === 'SINGLE_CHOICE' || q.type === 'MULTIPLE_CHOICE'
              ? idStats.optionCounts
              : null,
          suppressed: true,
          optionBreakdownSuppressed: false,
        };
      }

      const totalAnswered = idStats.answerCount + anonStats.answerCount;
      const totalNumeric = idStats.numericSum + anonStats.numericSum;
      let optionCounts: Record<string, number> | null = null;
      let optionBreakdownSuppressed = false;

      if (q.type === 'SINGLE_CHOICE' || q.type === 'MULTIPLE_CHOICE') {
        if (anonStats.answeredUsers.size >= MIN_ANONYMOUS_COHORT) {
          for (const users of anonStats.optionUsers.values()) {
            if (
              isAnonymousCohortSuppressed(users.size) ||
              isAnonymousCohortSuppressed(anonStats.answeredUsers.size - users.size)
            ) {
              optionBreakdownSuppressed = true;
              break;
            }
          }
        }
        if (!optionBreakdownSuppressed) {
          optionCounts = {};
          const keys = new Set([
            ...Object.keys(idStats.optionCounts),
            ...Object.keys(anonStats.optionCounts),
          ]);
          for (const key of keys) {
            optionCounts[key] =
              (idStats.optionCounts[key] ?? 0) +
              (anonStats.optionCounts[key] ?? 0);
          }
        }
      }

      return {
        questionId: q.id,
        prompt: q.prompt,
        type: q.type,
        answerCount: totalAnswered,
        averageScore:
          (q.type === 'RATING' || q.type === 'SCALE') && totalAnswered > 0
            ? Math.round((totalNumeric / totalAnswered) * 100) / 100
            : null,
        optionCounts,
        suppressed: false,
        optionBreakdownSuppressed,
      };
    });

    const eligibleAnonymous = anonymous.filter(
      (row) =>
        !overallAnonSuppressed && distinctAnonTotal >= MIN_ANONYMOUS_COHORT &&
        (anonByTemplate.get(row.surveyTemplateId)?.size ?? 0) >=
          MIN_ANONYMOUS_COHORT,
    );
    const listAnonymousSuppressed =
      eligibleAnonymous.length < anonymous.length || overallAnonSuppressed;

    const orderedIdentified = [...identified].sort(
      (a, b) =>
        b.updatedAt.getTime() - a.updatedAt.getTime() ||
        a.id.localeCompare(b.id),
    );
    const orderedAnonymous = [...eligibleAnonymous].sort((a, b) =>
      a.surveyTemplateId.localeCompare(b.surveyTemplateId),
    );

    const visibleItems = [...orderedIdentified, ...orderedAnonymous];
    const pagedRows = visibleItems.slice(
      (page - 1) * pageSize,
      page * pageSize,
    );

    const anyQuestionSuppressed = questionStats.some(
      (stat) => stat.suppressed || stat.optionBreakdownSuppressed,
    );

    const privacy: FeedbackPrivacyMeta = {
      minimumCohortSize: MIN_ANONYMOUS_COHORT,
      anonymousSuppressed: overallAnonSuppressed,
      listAnonymousSuppressed,
      templateBreakdownSuppressed,
      reason:
        overallAnonSuppressed ||
        listAnonymousSuppressed ||
        templateBreakdownSuppressed ||
        anyQuestionSuppressed
          ? 'COHORT_TOO_SMALL'
          : null,
    };

    return {
      attachedTemplate: normalizedTemplate,
      summary,
      privacy,
      questionStats,
      items: pagedRows.map((row) =>
        row.anonymous
          ? {
              id: null,
              courseId: row.courseId,
              surveyTemplateId: templateBreakdownSuppressed
                ? null
                : row.surveyTemplateId,
              anonymous: true,
              answers: [],
              respondent: null,
              createdAt: null,
              updatedAt: null,
            }
          : {
              id: row.id,
              courseId: row.courseId,
              surveyTemplateId: row.surveyTemplateId,
              anonymous: false,
              answers: normalizeStoredAnswers(row.answersJson),
              respondent: row.user,
              createdAt: row.createdAt.toISOString(),
              updatedAt: row.updatedAt.toISOString(),
            },
      ),
      pagination: pagination(page, pageSize, visibleItems.length),
    };
  }
}
