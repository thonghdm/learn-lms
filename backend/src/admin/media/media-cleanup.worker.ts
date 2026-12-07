import {
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { MediaService } from './media.service';

@Injectable()
export class MediaCleanupWorker implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private running = false;
  private readonly logger = new Logger(MediaCleanupWorker.name);
  constructor(
    private readonly db: PrismaService,
    private readonly media: MediaService,
  ) {}
  onModuleInit() {
    if (process.env.MEDIA_CLEANUP_WORKER_ENABLED === 'false') return;
    this.timer = setInterval(
      () =>
        void this.cleanupExpired().catch((error) =>
          this.logger.error('Media cleanup failed', error),
        ),
      3600000,
    );
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
  async cleanupExpired() {
    if (this.running) return { deleted: 0, skipped: 0, failed: 0 };
    this.running = true;
    const result = { deleted: 0, skipped: 0, failed: 0 };
    try {
      const assets = await this.db.mediaAsset.findMany({
        where: { scheduledDeleteAt: { lte: new Date() } },
        select: { id: true },
      });
      for (const asset of assets) {
        try {
          const removed = await this.media.remove(asset.id, true);
          if (removed.deleted) result.deleted++;
          else result.skipped++;
        } catch (error) {
          if (error instanceof NotFoundException) result.skipped++;
          else {
            result.failed++;
            this.logger.error(`Cannot clean asset ${asset.id}`, error);
          }
        }
      }
      return result;
    } finally {
      this.running = false;
    }
  }
}
