import { WorkerDrain } from '../../worker-drain';
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import {
  eligibleAdminWhere,
  isAdmin,
  RbacService,
} from '../../rbac/rbac.service';
import { NotificationRealtimeService } from '../../learner/notification-realtime.service';
import { AssignmentOperationsService } from '../assignments/assignment-operations.service';
import { offboardUserInTx } from './offboarding';

@Injectable()
export class LeaveDateService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private running = false;
  private readonly logger = new Logger(LeaveDateService.name);
  constructor(
    private readonly rbac: RbacService,
    @Optional() private readonly realtime?: NotificationRealtimeService,
    @Optional() private readonly operations?: AssignmentOperationsService,
  ) {}

  onModuleInit() {
    if (process.env.ENTERPRISE_USER_WORKER_ENABLED === 'false') return;
    this.timer = setInterval(() => void this.drain.run(() => this.suspendDeparted()), 60000);
    this.timer.unref();
    void this.drain.run(() => this.suspendDeparted());
  }
  private readonly drain = new WorkerDrain();

  async onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    await this.drain.stop();
  }

  async suspendDeparted(now = new Date()) {
    if (this.running) return;
    this.running = true;
    try {
      const suspendedUserIds = await this.rbac.mutate(async (db) => {
        const users = await db.user.findMany({
          where: { active: true, leaveDate: { lte: now } },
          include: {
            userRoles: { include: { role: true } },
            memberships: {
              where: { organizationId: 'default-academic', active: true },
              select: { id: true },
            },
          },
          orderBy: { id: 'asc' },
        });
        let admins = await db.user.count({
          where: eligibleAdminWhere,
        });
        const suspended: string[] = [];
        for (const user of users) {
          const eligible =
            user.canAccessConsole &&
            isAdmin(user) &&
            user.memberships.length > 0;
          if (eligible && admins <= 1) continue;
          await db.user.update({
            where: { id: user.id },
            data: { active: false },
          });
          await db.authSession.updateMany({
            where: { userId: user.id, revokedAt: null },
            data: { revokedAt: now },
          });
          await offboardUserInTx(db, user.id, now);
          await this.operations?.enqueueReconciliation(db, {
            userId: user.id,
            triggerType: 'LEAVE_DATE_SUSPEND',
            triggerSource: 'LEAVE_DATE_WORKER',
          });
          suspended.push(user.id);
          if (eligible) admins--;
        }
        return suspended;
      });
      for (const userId of suspendedUserIds) {
        this.realtime?.invalidateUser(userId);
      }
      if (suspendedUserIds.length > 0) {
        await this.operations?.flushPendingReconciliationsForUsers(
          suspendedUserIds,
        );
      }
    } catch (error) {
      this.logger.error('Leave-date suspension failed', error);
    } finally {
      this.running = false;
    }
  }
}
