import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { RbacService } from '../../rbac/rbac.service';
import { NotificationRealtimeService } from '../../learner/notification-realtime.service';

@Injectable()
export class LeaveDateService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private running = false;
  private readonly logger = new Logger(LeaveDateService.name);
  constructor(
    private readonly rbac: RbacService,
    @Optional() private readonly realtime?: NotificationRealtimeService,
  ) {}

  onModuleInit() {
    if (process.env.ENTERPRISE_USER_WORKER_ENABLED === 'false') return;
    this.timer = setInterval(() => void this.suspendDeparted(), 60000);
    this.timer.unref();
    void this.suspendDeparted();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async suspendDeparted() {
    if (this.running) return;
    this.running = true;
    try {
      const suspendedUserIds = await this.rbac.mutate(async (db) => {
        const users = await db.user.findMany({
          where: { active: true, leaveDate: { lte: new Date() } },
          include: { userRoles: { include: { role: true } } },
          orderBy: { id: 'asc' },
        });
        let admins = await db.user.count({
          where: {
            active: true,
            OR: [
              { role: 'admin' },
              { userRoles: { some: { role: { isSystemAdmin: true } } } },
            ],
          },
        });
        const suspended: string[] = [];
        for (const user of users) {
          const admin =
            user.role === 'admin' ||
            user.userRoles.some((link) => link.role.isSystemAdmin);
          if (admin && admins <= 1) continue;
          await db.user.update({
            where: { id: user.id },
            data: { active: false },
          });
          await db.authSession.updateMany({
            where: { userId: user.id, revokedAt: null },
            data: { revokedAt: new Date() },
          });
          suspended.push(user.id);
          if (admin) admins--;
        }
        return suspended;
      });
      for (const userId of suspendedUserIds) {
        this.realtime?.invalidateUser(userId);
      }
    } catch (error) {
      this.logger.error('Leave-date suspension failed', error);
    } finally {
      this.running = false;
    }
  }
}
