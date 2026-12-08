import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { Db, hasPermission, RbacService } from '../../rbac/rbac.service';
import { EnterpriseUsersService } from '../enterprise-users/enterprise-users.service';
import { UsersQueryDto } from '../enterprise-users/user.dto';
import {
  ImportDto,
  importRows,
  typedImportRow,
  validatedRow,
} from '../import.dto';
import { validateName } from '../roles/roles.service';
import { CreateOrgUnitDto, UpdateOrgUnitDto } from './dto/org-unit.dto';
import {
  OrgUnitTransferService,
  transferToday,
} from './org-unit-transfer.service';

@Injectable()
export class OrgUnitsService {
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
    private readonly users: EnterpriseUsersService,
    private readonly transfers: OrgUnitTransferService,
  ) {}
  async list(query: UsersQueryDto) {
    await this.transfers.sync();
    const units = await this.db.orgUnit.findMany({
      include: {
        manager: {
          select: {
            id: true,
            username: true,
            firstName: true,
            lastName: true,
            jobTitle: true,
          },
        },
        _count: { select: { users: true } },
      },
      orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
    });
    const all = units.map(({ _count, ...unit }) => ({
      ...unit,
      memberCount: _count.users,
    }));
    const matched = all.filter(
      (unit) =>
        !query.search ||
        `${unit.code} ${Object.values(unit.nameI18n).join(' ')}`
          .toLowerCase()
          .includes(query.search.toLowerCase()),
    );
    // Keep ancestors of matches so filtered trees retain their structure.
    const visible = new Set(matched.map((unit) => unit.id));
    for (const unit of matched) {
      let parentId = unit.parentId;
      while (parentId) {
        visible.add(parentId);
        parentId = all.find((parent) => parent.id === parentId)?.parentId;
      }
    }
    const tree = (parentId: string | null): unknown[] =>
      all
        .filter((unit) => unit.parentId === parentId && visible.has(unit.id))
        .map((unit) => ({ ...unit, children: tree(unit.id) }));
    const page = query.page ?? 1,
      pageSize = query.pageSize ?? 20;
    return {
      tree: tree(null),
      items: matched.slice((page - 1) * pageSize, page * pageSize),
      pagination: {
        page,
        pageSize,
        total: matched.length,
        totalPages: Math.max(1, Math.ceil(matched.length / pageSize)),
      },
    };
  }
  members(id: string) {
    return this.rbac.mutate(async (db) => {
      await this.transfers.syncInTransaction(db, transferToday());
      await db.orgUnit.findUniqueOrThrow({
        where: { id },
        select: { id: true },
      });
      const [settings, users] = await Promise.all([
        db.siteSettings.findUnique({
          where: { id: 'default' },
          select: { mbtiEnabled: true },
        }),
        db.user.findMany({
          where: { orgUnitId: id },
          orderBy: [
            { firstName: 'asc' },
            { lastName: 'asc' },
            { username: 'asc' },
          ],
          select: {
            id: true,
            username: true,
            firstName: true,
            lastName: true,
            employeeCode: true,
            jobTitle: true,
            mbtiType: true,
            active: true,
            orgUnitTransfers: {
              where: { status: { in: ['ACTIVE', 'SCHEDULED'] } },
              orderBy: { startDate: 'asc' },
              select: {
                id: true,
                fromOrgUnitId: true,
                toOrgUnitId: true,
                startDate: true,
                endDate: true,
                status: true,
              },
            },
          },
        }),
      ]);
      const mbtiSummary = { introvert: 0, extrovert: 0, unassessed: 0 };
      const members = users.map(({ orgUnitTransfers, ...user }) => {
        const prefix = user.mbtiType?.trim().charAt(0).toUpperCase();
        if (prefix === 'I') mbtiSummary.introvert++;
        else if (prefix === 'E') mbtiSummary.extrovert++;
        else mbtiSummary.unassessed++;
        const activeTransfer =
          orgUnitTransfers.find((tr) => tr.status === 'ACTIVE') ?? null;
        const scheduledTransfer =
          orgUnitTransfers.find((tr) => tr.status === 'SCHEDULED') ?? null;
        return { ...user, activeTransfer, scheduledTransfer };
      });
      return {
        orgUnitId: id,
        mbtiEnabled: settings?.mbtiEnabled ?? true,
        mbtiSummary,
        members,
      };
    });
  }
  private async checkParent(
    db: Db,
    id: string | undefined,
    parentId: string | null | undefined,
  ) {
    const visited = new Set<string>();
    let cursor = parentId;
    while (cursor) {
      if (cursor === id || visited.has(cursor))
        throw new BadRequestException('Circular org-unit ancestry');
      visited.add(cursor);
      const parent = await db.orgUnit.findUnique({ where: { id: cursor } });
      if (!parent) throw new BadRequestException('Parent unit not found');
      cursor = parent.parentId;
    }
  }
  create(actorId: string, dto: CreateOrgUnitDto) {
    if (!dto.code?.trim()) throw new BadRequestException('Code required');
    const nameI18n = validateName(dto.nameI18n);
    return this.rbac.mutate(async (db) => {
      await this.checkParent(db, undefined, dto.parentId);
      const { managerAccount, ...data } = dto;
      if (managerAccount && dto.managerUserId)
        throw new BadRequestException('Choose managerAccount or managerUserId');
      const actor = managerAccount ? await this.rbac.user(actorId, db) : null;
      if (actor && !hasPermission(actor, 'employee', 'create'))
        throw new ForbiddenException(
          'Creating a manager account requires employee create permission',
        );
      const unit = await db.orgUnit.create({
        data: { ...data, code: data.code.trim(), nameI18n },
      });
      if (!managerAccount) return unit;
      const names = managerAccount.fullName.trim().split(/\s+/);
      const manager = await this.users.createInTransaction(db, actor!, {
        username: managerAccount.username,
        email: managerAccount.email,
        password: managerAccount.password,
        jobTitle: managerAccount.jobTitle,
        firstName: names.shift(),
        lastName: names.join(' ') || undefined,
        orgUnitId: unit.id,
        canAccessConsole: false,
      });
      return db.orgUnit.update({
        where: { id: unit.id },
        data: { managerUserId: manager.id },
      });
    });
  }
  update(id: string, dto: UpdateOrgUnitDto) {
    const data =
      dto.nameI18n !== undefined
        ? { ...dto, nameI18n: validateName(dto.nameI18n) }
        : dto;
    return this.rbac.mutate(async (db) => {
      await db.orgUnit.findUniqueOrThrow({ where: { id } });
      await this.checkParent(db, id, dto.parentId);
      return db.orgUnit.update({ where: { id }, data });
    });
  }
  reorder(id: string, direction: 'up' | 'down') {
    return this.rbac.mutate(async (db) => {
      const unit = await db.orgUnit.findUniqueOrThrow({ where: { id } });
      const siblings = await db.orgUnit.findMany({
        where: { parentId: unit.parentId },
        orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
      });
      const index = siblings.findIndex((sibling) => sibling.id === id),
        next = index + (direction === 'up' ? -1 : 1);
      if (next < 0 || next >= siblings.length) return unit;
      // Normalize ties before swapping so default sortOrder=0 still reorders correctly.
      for (const [i, sibling] of siblings.entries())
        await db.orgUnit.update({
          where: { id: sibling.id },
          data: { sortOrder: i === index ? next : i === next ? index : i },
        });
      return db.orgUnit.findUniqueOrThrow({ where: { id } });
    });
  }
  remove(id: string) {
    return this.rbac.mutate(async (db) => {
      const unit = await db.orgUnit.findUniqueOrThrow({
        where: { id },
        include: { _count: { select: { children: true, users: true } } },
      });
      if (unit._count.children || unit._count.users)
        throw new ConflictException('Unit has children or assigned users');
      return db.orgUnit.delete({ where: { id } });
    });
  }
  async import(actorId: string, input: ImportDto) {
    const results: {
      row: number;
      success: boolean;
      id?: string;
      error?: string;
    }[] = [];
    for (const [index, row] of importRows(input).entries()) {
      try {
        const data = typedImportRow(
          row,
          ['active'],
          ['sortOrder'],
          ['nameI18n'],
        );
        const dto = await validatedRow(UpdateOrgUnitDto, data);
        if (!dto.code || !dto.nameI18n)
          throw new BadRequestException('Code and nameI18n required');
        const existing = await this.db.orgUnit.findUnique({
          where: { code: dto.code },
        });
        if (
          existing &&
          !hasPermission(await this.rbac.user(actorId), 'org_unit', 'update')
        )
          throw new ForbiddenException(
            'Updating imported units requires update permission',
          );
        const unit = existing
          ? await this.update(existing.id, dto)
          : await this.create(actorId, dto);
        results.push({ row: index + 1, success: true, id: unit.id });
      } catch (error) {
        results.push({ row: index + 1, success: false, error: error.message });
      }
    }
    return {
      results,
      succeeded: results.filter((row) => row.success).length,
      failed: results.filter((row) => !row.success).length,
    };
  }
}
