import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { lockTransactionKey } from '../../prisma/transaction-lock';
import { Db, RbacService } from '../../rbac/rbac.service';
import { finalizeTemporaryMediaAssets } from '../media/media-finalization.helper';
import { computeSurveyTemplateRevision } from '../../learner/survey-template-revision';
import { validateName } from '../roles/roles.service';
import {
  CertificateTemplateDto,
  SurveyTemplateDto,
  UpdateCertificateTemplateDto,
  UpdateSurveyTemplateDto,
} from './template.dto';

type Kind = 'certificate' | 'survey';
import {
  validateCertificateConfig,
  validateSurveyQuestions,
} from './template-validation';
@Injectable()
export class TemplatesService {
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
  ) {}
  async list(kind: Kind) {
    if (kind === 'certificate')
      return this.db.certificateTemplate.findMany({
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
      });
    return this.db.surveyTemplate.findMany({
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });
  }
  private async get(kind: Kind, id: string, db: Db) {
    const item =
      kind === 'certificate'
        ? await db.certificateTemplate.findUnique({ where: { id } })
        : await db.surveyTemplate.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Template not found');
    return item;
  }
  create(
    kind: Kind,
    dto: CertificateTemplateDto | SurveyTemplateDto,
    actorId?: string,
  ) {
    if (kind === 'certificate')
      validateCertificateConfig((dto as CertificateTemplateDto).configJson);
    else validateSurveyQuestions((dto as SurveyTemplateDto).questionsJson);
    const nameI18n = validateName(dto.nameI18n);
    return this.rbac.mutate(async (db) => {
      if (kind === 'certificate') {
        const c = dto as CertificateTemplateDto;
        if (actorId) {
          await finalizeTemporaryMediaAssets(db, actorId, {
            texts: [
              c.backgroundUrl,
              c.configJson !== undefined ? JSON.stringify(c.configJson) : undefined,
            ],
          });
        }
        return db.certificateTemplate.create({
          data: {
            nameI18n,
            backgroundUrl: c.backgroundUrl,
            configJson: c.configJson as Prisma.InputJsonValue,
          },
        });
      }
      return db.surveyTemplate.create({
        data: {
          nameI18n,
          questionsJson: (dto as SurveyTemplateDto)
            .questionsJson as Prisma.InputJsonValue,
        },
      });
    });
  }
  update(
    kind: Kind,
    id: string,
    dto: UpdateCertificateTemplateDto | UpdateSurveyTemplateDto,
    actorId?: string,
  ) {
    if (kind === 'certificate')
      validateCertificateConfig(
        (dto as UpdateCertificateTemplateDto).configJson,
      );
    else
      validateSurveyQuestions((dto as UpdateSurveyTemplateDto).questionsJson);
    const nameI18n =
      dto.nameI18n === undefined ? undefined : validateName(dto.nameI18n);
    return this.rbac.mutate(async (db) => {
      if (kind === 'survey') {
        await lockTransactionKey(db, 'survey-template', id);
      }
      const existing = await this.get(kind, id, db);
      if (kind === 'certificate') {
        const c = dto as UpdateCertificateTemplateDto;
        if (actorId) {
          await finalizeTemporaryMediaAssets(db, actorId, {
            texts: [
              c.backgroundUrl,
              c.configJson !== undefined ? JSON.stringify(c.configJson) : undefined,
            ],
          });
        }
        return db.certificateTemplate.update({
          where: { id },
          data: {
            nameI18n,
            backgroundUrl: c.backgroundUrl,
            configJson: c.configJson as Prisma.InputJsonValue,
          },
        });
      }
      const surveyDto = dto as UpdateSurveyTemplateDto;
      if (surveyDto.questionsJson !== undefined) {
        const currentRevision = computeSurveyTemplateRevision(
          (existing as { questionsJson: unknown }).questionsJson,
        );
        const nextRevision = computeSurveyTemplateRevision(
          surveyDto.questionsJson,
        );
        if (currentRevision !== nextRevision) {
          const [courseCount, surveyResponseCount, reviewCount] =
            await Promise.all([
              db.course.count({ where: { surveyTemplateId: id } }),
              db.courseSurveyResponse.count({
                where: { surveyTemplateId: id },
              }),
              db.courseReview.count({ where: { surveyTemplateId: id } }),
            ]);
          if (courseCount > 0 || surveyResponseCount > 0 || reviewCount > 0) {
            throw new ConflictException({
              statusCode: 409,
              error: 'Conflict',
              code: 'SURVEY_TEMPLATE_IN_USE',
              message:
                'Survey template questions cannot be modified while attached to a course or referenced by existing responses. Create a new template instead.',
            });
          }
        }
      }
      return db.surveyTemplate.update({
        where: { id },
        data: {
          nameI18n,
          questionsJson: surveyDto.questionsJson as Prisma.InputJsonValue,
        },
      });
    });
  }
  setDefault(kind: Kind, id: string) {
    return this.rbac.mutate(async (db) => {
      const item = await this.get(kind, id, db);
      if (item.status !== 'ACTIVE')
        throw new ConflictException('Archived template cannot be default');
      if (kind === 'certificate') {
        await db.certificateTemplate.updateMany({
          where: { isDefault: true },
          data: { isDefault: false },
        });
        return db.certificateTemplate.update({
          where: { id },
          data: { isDefault: true },
        });
      }
      await db.surveyTemplate.updateMany({
        where: { isDefault: true },
        data: { isDefault: false },
      });
      return db.surveyTemplate.update({
        where: { id },
        data: { isDefault: true },
      });
    });
  }
  archive(kind: Kind, id: string) {
    return this.rbac.mutate(async (db) => {
      if (kind === 'survey') {
        await lockTransactionKey(db, 'survey-template', id);
      }
      if ((await this.get(kind, id, db)).isDefault)
        throw new ConflictException('Default template cannot be archived');
      if (kind === 'certificate')
        return db.certificateTemplate.update({
          where: { id },
          data: { status: 'ARCHIVED' },
        });
      return db.surveyTemplate.update({
        where: { id },
        data: { status: 'ARCHIVED' },
      });
    });
  }
  remove(kind: Kind, id: string) {
    return this.rbac.mutate(async (db) => {
      if (kind === 'survey') {
        await lockTransactionKey(db, 'survey-template', id);
      }
      if ((await this.get(kind, id, db)).isDefault)
        throw new ConflictException('Default template cannot be deleted');
      const referenced = await db.course.count({
        where:
          kind === 'certificate'
            ? { certificateTemplateId: id }
            : { surveyTemplateId: id },
      });
      const programs =
        kind === 'certificate'
          ? await db.learningProgram.count({
              where: { certificateTemplateId: id },
            })
          : 0;
      if (referenced || programs)
        throw new ConflictException('Template is in use');
      if (kind === 'survey') {
        const [surveyResponses, reviewResponses] = await Promise.all([
          db.courseSurveyResponse.count({ where: { surveyTemplateId: id } }),
          db.courseReview.count({ where: { surveyTemplateId: id } }),
        ]);
        if (surveyResponses > 0 || reviewResponses > 0) {
          throw new ConflictException(
            'Template has existing survey responses and cannot be deleted',
          );
        }
      }
      if (kind === 'certificate')
        await db.certificateTemplate.delete({ where: { id } });
      else await db.surveyTemplate.delete({ where: { id } });
      return { deleted: true };
    });
  }
}
