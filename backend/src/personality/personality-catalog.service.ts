import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreatePersonalityQuestionDto,
  CreatePersonalityVersionDto,
  PersonalityQuestionQueryDto,
  PersonalitySettingsDto,
  UpdatePersonalityQuestionDto,
} from './personality.dto';
import { validatePersonalityItems } from './scoring';

type Transaction = Prisma.TransactionClient;
const settingsId = 'default-academic';

export async function lockPersonalitySettings(tx: Transaction) {
  await tx.$queryRaw`SELECT id FROM "PersonalitySettings" WHERE id = ${settingsId} FOR UPDATE`;
}

function checkTrait(dimension: string, trait: string) {
  if (trait !== dimension[0] && trait !== dimension[1]) {
    throw new BadRequestException('invalidTrait');
  }
}

@Injectable()
export class PersonalityCatalogService {
  constructor(private readonly db: PrismaService) {}

  async listQuestions(query: PersonalityQuestionQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const search = query.search?.trim();
    const where: Prisma.PersonalityQuestionWhereInput = {
      dimension: query.dimension,
      trait: query.trait,
      active:
        query.status === undefined ? undefined : query.status === 'active',
      ...(search
        ? {
            OR: [
              { code: { contains: search, mode: 'insensitive' } },
              ...['vi', 'en', 'zh-TW'].map((locale) => ({
                prompt: {
                  path: [locale],
                  string_contains: search,
                  mode: 'insensitive' as const,
                },
              })),
            ],
          }
        : {}),
    };
    const [items, total, counts] = await this.db.$transaction([
      this.db.personalityQuestion.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: { code: 'asc' },
      }),
      this.db.personalityQuestion.count({ where }),
      this.db.personalityQuestion.groupBy({
        by: ['dimension'],
        _count: { _all: true },
      }),
    ]);
    return { items, pagination: { page, pageSize, total }, counts };
  }

  async createQuestion(dto: CreatePersonalityQuestionDto) {
    checkTrait(dto.dimension, dto.trait);
    try {
      return await this.db.personalityQuestion.create({
        data: { ...dto, prompt: { ...dto.prompt } },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('duplicateQuestionCode');
      }
      throw error;
    }
  }

  editQuestion(id: string, dto: UpdatePersonalityQuestionDto) {
    return this.db.$transaction(async (tx) => {
      await lockPersonalitySettings(tx);
      const question = await tx.personalityQuestion.findUnique({
        where: { id },
      });
      if (!question) throw new NotFoundException();
      checkTrait(
        dto.dimension ?? question.dimension,
        dto.trait ?? question.trait,
      );
      if (
        dto.code &&
        dto.code !== question.code &&
        (await tx.personalityQuestion.count({ where: { code: dto.code } }))
      ) {
        throw new ConflictException('duplicateQuestionCode');
      }
      const { prompt, ...fields } = dto;
      return tx.personalityQuestion.update({
        where: { id },
        data: { ...fields, prompt: prompt && { ...prompt } },
      });
    });
  }

  async duplicateQuestion(id: string, code: string) {
    const question = await this.db.personalityQuestion.findUnique({
      where: { id },
    });
    if (!question) throw new NotFoundException();
    return this.db.personalityQuestion
      .create({
        data: {
          code,
          dimension: question.dimension,
          trait: question.trait,
          prompt: question.prompt as Prisma.InputJsonValue,
          active: question.active,
        },
      })
      .catch((error: unknown) => {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        ) {
          throw new ConflictException('duplicateQuestionCode');
        }
        throw error;
      });
  }

  async listVersions() {
    const versions = await this.db.personalityVersion.findMany({
      orderBy: { createdAt: 'desc' },
      include: { settings: { select: { id: true } } },
    });
    return versions.map(({ settings, ...version }) => ({
      ...version,
      isDefault: settings?.id === settingsId,
    }));
  }

  async getVersion(id: string, tx: Transaction = this.db) {
    const version = await tx.personalityVersion.findUnique({
      where: { id },
      include: {
        items: { include: { question: true }, orderBy: { sortOrder: 'asc' } },
      },
    });
    if (!version) throw new NotFoundException();
    return {
      ...version,
      items: version.items.map(({ question, ...item }) => ({
        ...item,
        prompt: version.status === 'DRAFT' ? question.prompt : item.prompt,
        dimension: item.dimension ?? question.dimension,
        trait: item.trait ?? question.trait,
        active: version.status !== 'DRAFT' || question.active,
      })),
    };
  }

  writeDraft(dto: CreatePersonalityVersionDto, id?: string) {
    if (dto.minimumMinutes > dto.maximumMinutes)
      throw new BadRequestException('invalidDuration');
    return this.db.$transaction(async (tx) => {
      await lockPersonalitySettings(tx);
      if (
        (await tx.personalityQuestion.count({
          where: { id: { in: dto.questionIds }, active: true },
        })) !== dto.questionIds.length
      )
        throw new BadRequestException('invalidQuestions');
      const data = {
        name: { ...dto.name },
        description: { ...dto.description },
        minimumMinutes: dto.minimumMinutes,
        maximumMinutes: dto.maximumMinutes,
        items: {
          create: dto.questionIds.map((questionId, sortOrder) => ({
            questionId,
            sortOrder,
          })),
        },
      };
      if (!id) {
        return tx.personalityVersion.create({
          data: {
            ...data,
            number: 1,
            assessment: { create: {} },
          },
        });
      }
      const draft = await this.getVersion(id, tx);
      if (draft.status !== 'DRAFT')
        throw new ConflictException('immutableVersion');
      await tx.personalityItem.deleteMany({ where: { versionId: id } });
      return tx.personalityVersion.update({ where: { id }, data });
    });
  }

  cloneVersion(id: string) {
    return this.db.$transaction(async (tx) => {
      await lockPersonalitySettings(tx);
      const original = await this.getVersion(id, tx);
      const version = await tx.personalityVersion.aggregate({
        where: { assessmentId: original.assessmentId },
        _max: { number: true },
      });
      return tx.personalityVersion.create({
        data: {
          assessmentId: original.assessmentId,
          number: (version._max.number ?? 0) + 1,
          name: original.name as Prisma.InputJsonValue,
          description: original.description as Prisma.InputJsonValue,
          minimumMinutes: original.minimumMinutes,
          maximumMinutes: original.maximumMinutes,
          items: {
            create: original.items.map(({ questionId, sortOrder }) => ({
              questionId,
              sortOrder,
            })),
          },
        },
      });
    });
  }

  async validateVersion(id: string) {
    return this.publicationErrors(await this.getVersion(id));
  }

  private publicationErrors(
    version: Awaited<ReturnType<PersonalityCatalogService['getVersion']>>,
  ) {
    const errors = validatePersonalityItems(version.items);
    if (version.items.some((item) => !item.active))
      errors.push('inactiveQuestion');
    return errors;
  }

  private copyQuestionSnapshots(tx: Transaction, versionId: string) {
    return tx.$executeRaw`
      UPDATE "PersonalityItem" AS item
      SET prompt = question.prompt, dimension = question.dimension, trait = question.trait
      FROM "PersonalityQuestion" AS question
      WHERE item."questionId" = question.id AND item."versionId" = ${versionId}
    `;
  }

  publish(id: string) {
    return this.db.$transaction(async (tx) => {
      await lockPersonalitySettings(tx);
      const version = await this.getVersion(id, tx);
      if (version.status !== 'DRAFT')
        throw new ConflictException('immutableVersion');
      const errors = this.publicationErrors(version);
      if (errors.length) throw new UnprocessableEntityException({ errors });
      await this.copyQuestionSnapshots(tx, id);
      return tx.personalityVersion.update({
        where: { id },
        data: { status: 'PUBLISHED', publishedAt: new Date() },
      });
    });
  }

  archive(id: string) {
    return this.db.$transaction(async (tx) => {
      await lockPersonalitySettings(tx);
      const version = await this.getVersion(id, tx);
      if (version.status === 'DRAFT') await this.copyQuestionSnapshots(tx, id);
      await tx.personalitySettings.updateMany({
        where: { defaultVersionId: id },
        data: { defaultVersionId: null },
      });
      return tx.personalityVersion.update({
        where: { id },
        data: { status: 'ARCHIVED' },
      });
    });
  }

  async getSettings() {
    const [settings, units, versions] = await this.db.$transaction([
      this.db.personalitySettings.findUniqueOrThrow({
        where: { id: settingsId },
      }),
      this.db.orgUnit.findMany({
        where: { active: true },
        select: {
          id: true,
          code: true,
          nameI18n: true,
          parentId: true,
          sortOrder: true,
          users: {
            where: { active: true },
            select: {
              id: true,
              firstName: true,
              lastName: true,
              username: true,
              employeeCode: true,
            },
            orderBy: [
              { firstName: 'asc' },
              { lastName: 'asc' },
              { username: 'asc' },
            ],
          },
        },
        orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
      }),
      this.db.personalityVersion.findMany({
        where: { status: 'PUBLISHED' },
        select: { id: true, name: true, number: true },
        orderBy: { publishedAt: 'desc' },
      }),
    ]);
    return { settings, units, versions };
  }

  saveSettings(dto: PersonalitySettingsDto) {
    return this.db.$transaction(async (tx) => {
      await lockPersonalitySettings(tx);
      if (
        dto.defaultVersionId &&
        !(await tx.personalityVersion.findFirst({
          where: { id: dto.defaultVersionId, status: 'PUBLISHED' },
          select: { id: true },
        }))
      )
        throw new BadRequestException('invalidDefaultVersion');
      if (
        (await tx.orgUnit.count({
          where: { id: { in: dto.targetOrgUnitIds }, active: true },
        })) !== dto.targetOrgUnitIds.length
      )
        throw new BadRequestException('invalidTargetUnits');
      return tx.personalitySettings.update({
        where: { id: settingsId },
        data: dto,
      });
    });
  }
}
