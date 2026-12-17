import { WorkerDrain } from '../worker-drain';
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export const AUTH_SESSION_CLEANUP_INTERVAL_MS = 60 * 60 * 1000;
export const AUTH_SESSION_REVOKED_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

@Injectable()
export class AuthSessionCleanupService
  implements OnModuleInit, OnModuleDestroy
{
  private timer?: NodeJS.Timeout;
  private running = false;
  private readonly logger = new Logger(AuthSessionCleanupService.name);

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    if (
      process.env.AUTH_SESSION_CLEANUP_ENABLED === 'false' ||
      process.env.NODE_ENV === 'test'
    ) {
      return;
    }
    this.timer = setInterval(
      () => void this.drain.run(() => this.cleanupExpiredSessions()),
      AUTH_SESSION_CLEANUP_INTERVAL_MS,
    );
    this.timer.unref();
    void this.drain.run(() => this.cleanupExpiredSessions());
  }

  private readonly drain = new WorkerDrain();

  async onModuleDestroy() {
    if (this.timer) {
      clearInterval(this.timer);
    }
    await this.drain.stop();
  }

  async cleanupExpiredSessions(now = new Date()): Promise<number> {
    if (this.running) {
      return 0;
    }
    this.running = true;
    try {
      const revokedBefore = new Date(
        now.getTime() - AUTH_SESSION_REVOKED_RETENTION_MS,
      );
      const result = await this.prisma.authSession.deleteMany({
        where: {
          OR: [
            { expiresAt: { lte: now } },
            { revokedAt: { lte: revokedBefore } },
          ],
        },
      });
      return result.count;
    } catch (error) {
      this.logger.error('AuthSession cleanup failed', error);
      return 0;
    } finally {
      this.running = false;
    }
  }
}
