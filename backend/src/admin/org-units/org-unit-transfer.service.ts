import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { OrgUnitTransfer } from '@prisma/client';
import {
  Db,
  hasPermission,
  highestLevel,
  RbacService,
} from '../../rbac/rbac.service';
import { CreateOrgUnitTransferDto } from './dto/create-org-unit-transfer.dto';

const DAY = 86_400_000;
// Date-only API values and lifecycle boundaries use UTC calendar days.
export const transferToday = (now = new Date()) =>
  new Date(`${now.toISOString().slice(0, 10)}T00:00:00.000Z`);

@Injectable()
export class OrgUnitTransferService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private running = false;
  private readonly logger = new Logger(OrgUnitTransferService.name);

  constructor(private readonly rbac: RbacService) {}

  onModuleInit() {
    if (process.env.ORG_UNIT_TRANSFER_WORKER_ENABLED === 'false') return;
    this.timer = setInterval(() => void this.tick(), 60_000);
    this.timer.unref();
    void this.tick();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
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

  sync(today = transferToday()) {
    return this.rbac.mutate((db) =>
      this.syncInTransaction(db, transferToday(today)),
    );
  }

  private async audit(db: Db, transfer: OrgUnitTransfer, automatic = false) {
    await db.auditLog.create({
      data: {
        actorId: automatic ? null : transfer.createdById,
        action: 'ORG_UNIT_TRANSFER',
        resourceType: 'OrgUnitTransfer',
        resourceId: transfer.id,
        source: automatic ? 'SYSTEM' : 'HTTP',
        metadataJson: {
          userId: transfer.userId,
          fromOrgUnitId: transfer.fromOrgUnitId,
          toOrgUnitId: transfer.toOrgUnitId,
          startDate: transfer.startDate.toISOString(),
          endDate: transfer.endDate?.toISOString() ?? null,
          status: transfer.status,
        },
      },
    });
  }

  private async move(db: Db, userId: string, from: string | null, to: string) {
    if (from) {
      await db.orgUnit.updateMany({
        where: { id: from, managerUserId: userId },
        data: { managerUserId: null },
      });
    }
    await db.user.update({ where: { id: userId }, data: { orgUnitId: to } });
  }

  async create(actorId: string, dto: CreateOrgUnitTransferDto) {
    const today = transferToday();
    const startDate = dto.startDate
      ? new Date(`${dto.startDate}T00:00:00.000Z`)
      : today;
    const endDate = dto.endDate
      ? new Date(`${dto.endDate}T00:00:00.000Z`)
      : null;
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

    return this.rbac.mutate(async (db) => {
      const actor = await this.rbac.user(actorId, db);
      if (!hasPermission(actor, 'employee', 'update'))
        throw new ForbiddenException('Employee update permission required');
      const user = await this.rbac.user(dto.userId, db);
      this.rbac.assertBelow(actor, highestLevel(user));
      await this.syncInTransaction(db, today);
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
      if (status === 'ACTIVE')
        await this.move(db, dto.userId, current.orgUnitId, dto.toOrgUnitId);
      await this.audit(db, transfer);
      return transfer;
    });
  }

  async syncInTransaction(db: Db, today: Date) {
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
        if (transfer.endDate && transfer.endDate < today)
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
      });
      if (event.start) {
        if (transfer.status !== 'SCHEDULED') continue;
        const destination = await db.orgUnit.findUniqueOrThrow({
          where: { id: transfer.toOrgUnitId },
        });
        const status =
          destination.active && user.orgUnitId !== destination.id
            ? 'ACTIVE'
            : 'CANCELLED';
        const updated = await db.orgUnitTransfer.update({
          where: { id: transfer.id },
          data: { status, fromOrgUnitId: user.orgUnitId },
        });
        if (status === 'ACTIVE')
          await this.move(db, user.id, user.orgUnitId, destination.id);
        await this.audit(db, updated, true);
      } else {
        if (transfer.status !== 'ACTIVE') continue;
        if (transfer.fromOrgUnitId && user.orgUnitId === transfer.toOrgUnitId)
          await this.move(db, user.id, user.orgUnitId, transfer.fromOrgUnitId);
        const updated = await db.orgUnitTransfer.update({
          where: { id: transfer.id },
          data: { status: 'COMPLETED' },
        });
        await this.audit(db, updated, true);
      }
    }
  }
}
