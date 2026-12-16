import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { Db, RbacService, SessionActor } from '../../rbac/rbac.service';
import { validateName } from '../roles/roles.service';
import { TagsQueryDto } from './dto/tag.dto';

const usage = {
  _count: {
    select: {
      courseTags: { where: { course: { organizationId: 'default-academic' } } },
      questionTags: true,
    },
  },
} as const;
const normalize = (name: string) =>
  name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
const serialize = <
  T extends { _count: { courseTags: number; questionTags: number } },
>(
  tag: T,
) => {
  const { _count, ...fields } = tag;
  return {
    ...fields,
    courseCount: _count.courseTags,
    questionCount: _count.questionTags,
  };
};

@Injectable()
export class TagsService {
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
  ) {}
  async list(query: TagsQueryDto) {
    const page = query.page ?? 1,
      pageSize = query.pageSize ?? 20;
    const filter = query.search?.trim()
      ? Prisma.sql`WHERE EXISTS (SELECT 1 FROM jsonb_each_text("nameI18n") AS names WHERE strpos(lower(names.value), lower(${query.search.trim()})) > 0)`
      : Prisma.empty;
    const [count, ids] = await this.db.$transaction([
      this.db.$queryRaw<
        { total: bigint }[]
      >`SELECT count(*) AS total FROM "Tag" ${filter}`,
      this.db.$queryRaw<
        { id: string }[]
      >`SELECT "id" FROM "Tag" ${filter} ORDER BY "createdAt" DESC, "id" ASC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
    ]);
    const items = await this.db.tag.findMany({
      where: { id: { in: ids.map((row) => row.id) } },
      include: usage,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });
    const total = Number(count[0].total);
    return {
      items: items.map(serialize),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    };
  }
  private async unique(db: Db, name: Record<string, string>, id?: string) {
    const names = new Set(Object.values(name).map(normalize));
    const existing = await db.tag.findMany({
      where: id ? { id: { not: id } } : {},
      select: { nameI18n: true },
    });
    if (
      existing.some((tag) =>
        Object.values(tag.nameI18n).some(
          (value) => typeof value === 'string' && names.has(normalize(value)),
        ),
      )
    )
      throw new ConflictException('Tag name already exists');
  }
  create(actor: SessionActor, input: Record<string, string>) {
    const nameI18n = validateName(input);
    return this.rbac.mutateAcademic(actor, 'tag', 'create', async (db) => {
      await this.unique(db, nameI18n);
      return serialize(
        await db.tag.create({ data: { nameI18n }, include: usage }),
      );
    });
  }
  update(actor: SessionActor, id: string, input: Record<string, string>) {
    const nameI18n = validateName(input);
    return this.rbac.mutateAcademic(actor, 'tag', 'update', async (db) => {
      await db.tag.findUniqueOrThrow({ where: { id } });
      await this.unique(db, nameI18n, id);
      return serialize(
        await db.tag.update({
          where: { id },
          data: { nameI18n },
          include: usage,
        }),
      );
    });
  }
  remove(actor: SessionActor, id: string) {
    return this.rbac.mutateAcademic(actor, 'tag', 'delete', async (db) => {
      await db.tag.delete({ where: { id } });
      return { deleted: true, id };
    });
  }
}
