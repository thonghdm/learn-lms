import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { RBAC_MODULES } from '../../rbac/rbac.constants';
import {
  highestLevel,
  isAdmin,
  RbacService,
  roleInclude,
} from '../../rbac/rbac.service';
import { CreateRoleDto, UpdateRoleDto } from './dto/role.dto';

const SUPPORTED_I18N_KEYS = ['vi', 'zh-TW', 'en'] as const;

export function validateName(name: Record<string, string>) {
  if (!name || typeof name !== 'object' || Array.isArray(name))
    throw new BadRequestException('nameI18n must be an object');
  const entries = Object.entries(name);
  if (
    entries.some(
      ([key, value]) =>
        !(SUPPORTED_I18N_KEYS as readonly string[]).includes(key) ||
        typeof value !== 'string',
    )
  )
    throw new BadRequestException('nameI18n only accepts vi, zh-TW and en strings');
  const normalized = Object.fromEntries(
    entries
      .map(([key, value]) => [key, value.trim()] as const)
      .filter(([, value]) => value.length > 0),
  );
  if (!Object.keys(normalized).length)
    throw new BadRequestException('nameI18n requires at least one language');
  return normalized;
}
@Injectable()
export class RolesService {
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
  ) {}
  async list() {
    const roles = await this.db.role.findMany({
      orderBy: [{ level: 'asc' }, { id: 'asc' }],
      include: { _count: { select: { userRoles: true } } },
    });
    return {
      items: roles.map(({ _count, ...role }) => ({
        ...role,
        userCount: _count.userRoles,
      })),
      modules: RBAC_MODULES,
    };
  }
  async findOne(id: string) {
    const role = await this.db.role.findUnique({
      where: { id },
      include: { _count: { select: { userRoles: true } } },
    });
    if (!role) throw new NotFoundException('Role not found');
    const { _count, ...rest } = role;
    return {
      ...rest,
      userCount: _count.userRoles,
      modules: RBAC_MODULES,
    };
  }
  private validate(dto: UpdateRoleDto) {
    if (dto.isSystemAdmin !== undefined)
      throw new BadRequestException('System Admin flag is immutable');
    if (dto.nameI18n !== undefined) dto.nameI18n = validateName(dto.nameI18n);
    if (dto.permissions !== undefined) {
      if (!dto.permissions)
        throw new BadRequestException('Invalid permissions');
      for (const [module, actions] of Object.entries(dto.permissions)) {
        if (
          !Object.hasOwn(RBAC_MODULES, module) ||
          !actions ||
          typeof actions !== 'object' ||
          Array.isArray(actions)
        )
          throw new BadRequestException('Invalid permission module');
        for (const [action, value] of Object.entries(actions)) {
          if (
            !(RBAC_MODULES[module] as readonly string[]).includes(action) ||
            typeof value !== 'boolean'
          )
            throw new BadRequestException('Invalid permission action');
        }
      }
    }
  }
  create(actorId: string, dto: CreateRoleDto) {
    this.validate(dto);
    return this.rbac.mutate(async (db) => {
      const actor = await this.rbac.user(actorId, db);
      this.rbac.assertBelow(actor, dto.level);
      this.rbac.assertCanGrant(actor, dto.permissions);
      return db.role.create({ data: dto });
    });
  }
  update(actorId: string, id: string, dto: UpdateRoleDto) {
    this.validate(dto);
    return this.rbac.mutate(async (db) => {
      const actor = await this.rbac.user(actorId, db);
      this.rbac.assertSystemAdmin(actor);
      const role = await db.role.findUniqueOrThrow({ where: { id } });
      if (role.isSystemAdmin)
        throw new ForbiddenException('System Admin role is immutable');
      this.rbac.assertBelow(actor, role.level);
      this.rbac.assertBelow(actor, dto.level ?? role.level);
      this.rbac.assertCanGrant(
        actor,
        dto.permissions,
        role.permissions as Record<string, Record<string, boolean>>,
      );
      if (!isAdmin(actor)) {
        const holders = await db.user.findMany({
          where: { userRoles: { some: { roleId: id } } },
          include: roleInclude,
        });
        for (const holder of holders) {
          if (holder.id === actor.id)
            throw new ForbiddenException(
              'Cannot modify a role assigned to yourself',
            );
          this.rbac.assertBelow(actor, highestLevel(holder));
        }
      }
      return db.role.update({ where: { id }, data: dto });
    });
  }
  reorder(actorId: string, orderedIds: string[]) {
    return this.rbac.mutate(async (db) => {
      const actor = await this.rbac.user(actorId, db);
      this.rbac.assertSystemAdmin(actor);
      const roles = await db.role.findMany({ where: { isSystemAdmin: false } });
      if (
        orderedIds.length !== roles.length ||
        roles.some((role) => !orderedIds.includes(role.id))
      )
        throw new BadRequestException(
          'Supply every non-admin role exactly once',
        );
      for (const role of roles) {
        const level = orderedIds.indexOf(role.id) + 2;
        if (role.level === level) continue;
        this.rbac.assertBelow(actor, role.level);
        this.rbac.assertBelow(actor, level);
        await db.role.update({ where: { id: role.id }, data: { level } });
      }
      return { orderedIds };
    });
  }
  setDefault(actorId: string, id: string) {
    return this.rbac.mutate(async (db) => {
      const actor = await this.rbac.user(actorId, db);
      this.rbac.assertSystemAdmin(actor);
      const role = await db.role.findUniqueOrThrow({ where: { id } });
      if (role.isSystemAdmin)
        throw new BadRequestException('System Admin cannot be default');
      this.rbac.assertBelow(actor, role.level);
      const previous = await db.role.findFirst({ where: { isDefault: true } });
      if (previous) this.rbac.assertBelow(actor, previous.level);
      await db.role.updateMany({
        where: { isDefault: true },
        data: { isDefault: false },
      });
      return db.role.update({ where: { id }, data: { isDefault: true } });
    });
  }
  remove(actorId: string, id: string) {
    return this.rbac.mutate(async (db) => {
      const role = await db.role.findUniqueOrThrow({
        where: { id },
        include: { _count: { select: { userRoles: true } } },
      });
      if (role.isSystemAdmin || role.isDefault || role._count.userRoles)
        throw new ConflictException(
          'Protected or assigned role cannot be deleted',
        );
      this.rbac.assertBelow(await this.rbac.user(actorId, db), role.level);
      return db.role.delete({ where: { id } });
    });
  }
}
