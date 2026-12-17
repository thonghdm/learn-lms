import { WorkerDrain } from '../../worker-drain';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { OrgUnitTransfer } from '@prisma/client';
import {
  Actor,
  Db,
  hasPermission,
  highestLevel,
  RbacService,
  roleInclude,
} from '../../rbac/rbac.service';
import { activeAcademicMembership } from '../../team-center/team-scope.service';
import { EnrollmentTargetsService } from '../assignments/enrollment-targets.service';
import { AssignmentOperationsService } from '../assignments/assignment-operations.service';
import { CreateOrgUnitTransferDto } from './dto/create-org-unit-transfer.dto';
import {
  hasActiveOrgUnitAncestry,
  moveUserOrgUnit,
} from './org-unit-movement.helper';

const DAY = 86_400_000;
// Date-only API values and lifecycle boundaries use UTC calendar days.
export const transferToday = (now = new Date()) =>
  new Date(`${now.toISOString().slice(0, 10)}T00:00:00.000Z`);

export function parseUtcCalendarDate(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
    throw new BadRequestException({
      code: 'TRANSFER_INVALID_DATES',
      message: 'Date must be a valid YYYY-MM-DD calendar date.',
    });
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  )
    throw new BadRequestException({
      code: 'TRANSFER_INVALID_DATES',
      message: 'Date must be a valid calendar date.',
    });
  return parsed;
}

@Injectable()
export class OrgUnitTransferService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private running = false;
  private readonly logger = new Logger(OrgUnitTransferService.name);

  constructor(
    private readonly rbac: RbacService,
    @Optional() private readonly targets?: EnrollmentTargetsService,
    @Optional() private readonly operations?: AssignmentOperationsService,
  ) {}

  onModuleInit() {
    if (process.env.ORG_UNIT_TRANSFER_WORKER_ENABLED === 'false') return;
    this.timer = setInterval(() => void this.drain.run(() => this.tick()), 60_000);
    this.timer.unref();
    void this.drain.run(() => this.tick());
  }

  private readonly drain = new WorkerDrain();

  async onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    await this.drain.stop();
  }

  private async tick() {
    if (this.running) return;
    this.running = true;
    try {
      await this.sync();
    } catch (error) {
      this.logger.error('Org-unit transfer synchronization failed', error);
    } finally {
      this.running = false;
    }
  }

  async reconcileMovedUsers(userIds: Iterable<string>) {
    if (this.operations) {
      await this.operations.flushPendingReconciliationsForUsers(userIds);
      return;
    }
    if (!this.targets) return;
    await this.targets.reconcileAutoEnrollForUsers(userIds);
  }

  async sync(today = transferToday()) {
    const movedUserIds = await this.rbac.mutate((db) =>
      this.syncInTransaction(db, transferToday(today)),
    );
    await this.reconcileMovedUsers(movedUserIds);
    return movedUserIds;
  }

  private async audit(
    db: Db,
    transfer: OrgUnitTransfer,
    automatic = false,
    extra?: Record<string, unknown>,
  ) {
    await db.auditLog.create({
      data: {
        actorId: automatic ? null : transfer.createdById,
        action: 'ORG_UNIT_TRANSFER',
        resourceType: 'OrgUnitTransfer',
        resourceId: transfer.id,
        source: automatic ? 'SYSTEM' : 'HTTP',
        auditScope: 'ACADEMIC',
        organizationId: 'default-academic',
        metadataJson: {
          userId: transfer.userId,
          fromOrgUnitId: transfer.fromOrgUnitId,
          toOrgUnitId: transfer.toOrgUnitId,
          startDate: transfer.startDate.toISOString(),
          endDate: transfer.endDate?.toISOString() ?? null,
          status: transfer.status,
          ...(extra ?? {}),
        },
      },
    });
  }

  private async isAuthorizedTransferActor(
    db: Db,
    actorId: string,
    target: Actor,
  ) {
    const actor = await db.user.findUnique({
      where: { id: actorId },
      include: {
        ...roleInclude,
        memberships: { where: activeAcademicMembership, select: { id: true } },
      },
    });
    if (!actor || !actor.active || !actor.memberships.length) return false;
    if (
      !hasPermission(actor, 'org_unit', 'update') ||
      !hasPermission(actor, 'employee', 'update')
    )
      return false;
    try {
      this.rbac.assertBelow(actor, highestLevel(target));
      this.rbac.assertCanControl(actor, target);
      return true;
    } catch {
      return false;
    }
  }

  async create(actorId: string, dto: CreateOrgUnitTransferDto) {
    const today = transferToday();
    const startDate = dto.startDate
      ? parseUtcCalendarDate(dto.startDate)
      : today;
    const endDate = dto.endDate ? parseUtcCalendarDate(dto.endDate) : null;
    if (endDate && endDate < today)
      throw new BadRequestException({
        code: 'TRANSFER_END_DATE_PAST',
        message: 'Transfer end date cannot be in the past.',
      });
    if (endDate && endDate < startDate)
      throw new BadRequestException({
        code: 'TRANSFER_INVALID_DATES',
        message: 'Transfer end date must be on or after its start date.',
      });

    const { transfer, movedUserIds } = await this.rbac.mutate(async (db) => {
      const actor = await this.rbac.user(actorId, db);
      const actorMembership = await db.membership.findFirst({
        where: { userId: actorId, ...activeAcademicMembership },
        select: { id: true },
      });
      if (!actor.active || !actorMembership)
        throw new ForbiddenException('Active academic membership required');
      if (
        !hasPermission(actor, 'org_unit', 'update') ||
        !hasPermission(actor, 'employee', 'update')
      )
        throw new ForbiddenException(
          'Org unit and employee update permissions required',
        );
      const user = await this.rbac.user(dto.userId, db);
      const userMembership = await db.membership.findFirst({
        where: { userId: dto.userId, ...activeAcademicMembership },
        select: { id: true },
      });
      if (!user.active || !userMembership)
        throw new BadRequestException({
          code: 'TRANSFER_INACTIVE_USER',
          message: 'Employee must be an active academic user.',
        });
      this.rbac.assertBelow(actor, highestLevel(user));
      this.rbac.assertCanControl(actor, user);
      const movedUserIds = await this.syncInTransaction(db, today);
      // Synchronization may have returned this employee to their original unit.
      const current = await db.user.findUniqueOrThrow({
        where: { id: dto.userId },
      });
      const destination = await db.orgUnit.findUnique({
        where: { id: dto.toOrgUnitId },
      });
      if (!destination)
        throw new NotFoundException('Destination unit not found');
      if (!destination.active)
        throw new BadRequestException({
          code: 'TRANSFER_INACTIVE_DESTINATION',
          message: 'Destination unit must be active.',
        });
      if (current.orgUnitId === dto.toOrgUnitId)
        throw new BadRequestException({
          code: 'TRANSFER_SAME_UNIT',
          message: 'Source and destination units must be different.',
        });
      const overlap = await db.orgUnitTransfer.findFirst({
        where: {
          userId: dto.userId,
          status: { in: ['SCHEDULED', 'ACTIVE'] },
          ...(endDate ? { startDate: { lte: endDate } } : {}),
          OR: [{ endDate: null }, { endDate: { gte: startDate } }],
        },
        select: { id: true },
      });
      if (overlap)
        throw new ConflictException({
          code: 'TRANSFER_OVERLAP',
          message:
            'This employee already has an active or scheduled transfer overlapping the requested dates.',
        });
      const status = startDate <= today ? 'ACTIVE' : 'SCHEDULED';
      const transfer = await db.orgUnitTransfer.create({
        data: {
          userId: dto.userId,
          fromOrgUnitId: current.orgUnitId,
          toOrgUnitId: dto.toOrgUnitId,
          startDate,
          endDate,
          status,
          note: dto.note?.trim() || null,
          createdById: actorId,
        },
      });
      if (status === 'ACTIVE') {
        await moveUserOrgUnit(
          db,
          dto.userId,
          current.orgUnitId,
          dto.toOrgUnitId,
        );
        await this.operations?.enqueueReconciliation(db, {
          userId: dto.userId,
          triggerType: 'ORG_UNIT_TRANSFER',
          triggerSource: 'HR_MUTATION',
          triggerRefId: transfer.id,
        });
        movedUserIds.add(dto.userId);
      }
      await this.audit(db, transfer);
      return { transfer, movedUserIds };
    });
    await this.reconcileMovedUsers(movedUserIds);
    return transfer;
  }

  cancel(actorId: string, transferId: string, reason?: string) {
    const today = transferToday();
    return this.rbac.mutate(async (db) => {
      const actor = await this.rbac.user(actorId, db);
      const actorMembership = await db.membership.findFirst({
        where: { userId: actorId, ...activeAcademicMembership },
        select: { id: true },
      });
      if (!actor.active || !actorMembership)
        throw new ForbiddenException('Active academic membership required');
      if (
        !hasPermission(actor, 'org_unit', 'update') ||
        !hasPermission(actor, 'employee', 'update')
      )
        throw new ForbiddenException(
          'Org unit and employee update permissions required',
        );
      const transfer = await db.orgUnitTransfer.findUnique({
        where: { id: transferId },
      });
      if (!transfer) throw new NotFoundException('Transfer not found');
      const target = await this.rbac.user(transfer.userId, db);
      this.rbac.assertBelow(actor, highestLevel(target));
      this.rbac.assertCanControl(actor, target);
      if (transfer.status !== 'SCHEDULED')
        throw new ConflictException({
          code: 'TRANSFER_NOT_CANCELLABLE',
          message: 'Only scheduled transfers can be cancelled.',
        });
      if (transfer.startDate <= today)
        throw new ConflictException({
          code: 'TRANSFER_ALREADY_EFFECTIVE',
          message: 'Transfer effective date has already arrived.',
        });
      const updated = await db.orgUnitTransfer.update({
        where: { id: transfer.id },
        data: { status: 'CANCELLED' },
      });
      await db.auditLog.create({
        data: {
          actorId,
          action: 'ORG_UNIT_TRANSFER_CANCEL',
          resourceType: 'OrgUnitTransfer',
          auditScope: 'ACADEMIC',
          organizationId: 'default-academic',
          resourceId: updated.id,
          source: 'HTTP',
          metadataJson: {
            userId: updated.userId,
            fromOrgUnitId: updated.fromOrgUnitId,
            toOrgUnitId: updated.toOrgUnitId,
            startDate: updated.startDate.toISOString(),
            endDate: updated.endDate?.toISOString() ?? null,
            status: updated.status,
            cancelledById: actorId,
            reason: reason?.trim() || null,
          },
        },
      });
      return updated;
    });
  }

  async syncInTransaction(db: Db, today: Date): Promise<Set<string>> {
    const movedUserIds = new Set<string>();
    const transfers = await db.orgUnitTransfer.findMany({
      where: {
        OR: [
          { status: 'SCHEDULED', startDate: { lte: today } },
          { status: 'ACTIVE', endDate: { lt: today } },
        ],
      },
    });
    // Replay missed starts AND returns chronologically, so adjacent temporary
    // assignments work even when the server was offline across both boundaries.
    const events = transfers
      .flatMap((transfer) => {
        const result: {
          transfer: OrgUnitTransfer;
          at: number;
          start: boolean;
        }[] = [];
        if (transfer.status === 'SCHEDULED')
          result.push({
            transfer,
            at: transfer.startDate.getTime(),
            start: true,
          });
        if (
          transfer.status === 'ACTIVE' &&
          transfer.endDate &&
          transfer.endDate < today
        )
          result.push({
            transfer,
            at: transfer.endDate.getTime() + DAY,
            start: false,
          });
        return result;
      })
      .sort(
        (a, b) =>
          a.at - b.at ||
          Number(a.start) - Number(b.start) ||
          a.transfer.id.localeCompare(b.transfer.id),
      );

    for (const event of events) {
      const transfer = await db.orgUnitTransfer.findUniqueOrThrow({
        where: { id: event.transfer.id },
      });
      const user = await db.user.findUniqueOrThrow({
        where: { id: transfer.userId },
        include: {
          ...roleInclude,
          memberships: {
            where: activeAcademicMembership,
            select: { id: true },
          },
        },
      });
      if (event.start) {
        if (transfer.status !== 'SCHEDULED') continue;
        const destination = await db.orgUnit.findUnique({
          where: { id: transfer.toOrgUnitId },
        });
        let reason: string | null = null;
        if (transfer.endDate && transfer.endDate < today)
          reason = 'TRANSFER_WINDOW_EXPIRED';
        else if (!destination || !destination.active)
          reason = 'INACTIVE_DESTINATION';
        else if (!user.active || !user.memberships.length)
          reason = 'INACTIVE_USER';
        else if (user.orgUnitId === destination.id)
          reason = 'ALREADY_IN_DESTINATION';
        else if (
          transfer.fromOrgUnitId !== null &&
          user.orgUnitId !== transfer.fromOrgUnitId
        )
          reason = 'STALE_SOURCE_UNIT';
        else if (
          transfer.createdById &&
          !(await this.isAuthorizedTransferActor(
            db,
            transfer.createdById,
            user,
          ))
        )
          reason = 'ACTOR_UNAUTHORIZED';

        if (reason) {
          const updated = await db.orgUnitTransfer.update({
            where: { id: transfer.id },
            data: { status: 'CANCELLED' },
          });
          await this.audit(db, updated, true, { reason });
          continue;
        }
        const updated = await db.orgUnitTransfer.update({
          where: { id: transfer.id },
          data: { status: 'ACTIVE', fromOrgUnitId: user.orgUnitId },
        });
        await moveUserOrgUnit(db, user.id, user.orgUnitId, destination!.id);
        movedUserIds.add(user.id);
        await this.audit(db, updated, true);
      } else {
        if (transfer.status !== 'ACTIVE') continue;
        const originValid = transfer.fromOrgUnitId
          ? await hasActiveOrgUnitAncestry(db, transfer.fromOrgUnitId)
          : false;
        const userEligible = user.active && user.memberships.length > 0;
        let returnSkippedReason: string | undefined;
        if (
          transfer.fromOrgUnitId &&
          originValid &&
          userEligible &&
          user.orgUnitId === transfer.toOrgUnitId
        ) {
          await moveUserOrgUnit(
            db,
            user.id,
            user.orgUnitId,
            transfer.fromOrgUnitId,
          );
          movedUserIds.add(user.id);
        } else if (!transfer.fromOrgUnitId) {
          returnSkippedReason = 'NO_ORIGIN_UNIT';
        } else if (!originValid) {
          returnSkippedReason = 'ORIGIN_UNAVAILABLE';
        } else if (!userEligible) {
          returnSkippedReason = 'INACTIVE_USER';
        } else if (user.orgUnitId !== transfer.toOrgUnitId) {
          returnSkippedReason = 'MANUAL_MOVE';
        }
        const updated = await db.orgUnitTransfer.update({
          where: { id: transfer.id },
          data: { status: 'COMPLETED' },
        });
        await this.audit(
          db,
          updated,
          true,
          returnSkippedReason ? { returnSkippedReason } : undefined,
        );
      }
    }
    for (const userId of movedUserIds) {
      await this.operations?.enqueueReconciliation(db, {
        userId,
        triggerType: 'ORG_UNIT_TRANSFER',
        triggerSource: 'TRANSFER_WORKER',
      });
    }
    return movedUserIds;
  }
}
