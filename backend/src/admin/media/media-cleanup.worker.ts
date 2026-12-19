import { WorkerDrain } from '../../worker-drain';
import {
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { MediaService } from './media.service';

const CLEANUP_INTERVAL_MS = 3_600_000;
const CLEANUP_BATCH_SIZE = 100;
const CLEANUP_MAX_BATCHES = 5;

export interface MediaCleanupResult {
  dryRun: boolean;
  candidates: number;
  deleted: number;
  skipped: number;
  failed: number;
}

@Injectable()
export class MediaCleanupWorker implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private running = false;
  private readonly logger = new Logger(MediaCleanupWorker.name);
  constructor(
    private readonly db: PrismaService,
    private readonly media: MediaService,
  ) {}
  static isScheduledRunEnabled(env = process.env) {
    return env.MEDIA_CLEANUP_WORKER_ENABLED === 'true';
  }
  static isScheduledRunDryRun(env = process.env) {
    return env.MEDIA_CLEANUP_DRY_RUN !== 'false';
  }
  onModuleInit() {
    if (!MediaCleanupWorker.isScheduledRunEnabled()) return;
    const dryRun = MediaCleanupWorker.isScheduledRunDryRun();
    this.logger.warn(
      JSON.stringify({ event: 'media_cleanup_scheduled', dryRun }),
    );
    this.timer = setInterval(
      () =>
        void this.drain.run(() => this.cleanupExpired({ dryRun })).catch((error) =>
          this.logger.error('Media cleanup failed', error),
        ),
      CLEANUP_INTERVAL_MS,
    );
    this.timer.unref();
  }
  private readonly drain = new WorkerDrain();

  async onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    await this.drain.stop();
  }
  async cleanupExpired(
    options: { dryRun?: boolean } = {},
  ): Promise<MediaCleanupResult> {
    const dryRun = options.dryRun === true;
    const result: MediaCleanupResult = {
      dryRun,
      candidates: 0,
      deleted: 0,
      skipped: 0,
      failed: 0,
    };
    if (this.running) return result;
    this.running = true;
    try {
      let cursorId: string | undefined;
      for (let batch = 0; batch < CLEANUP_MAX_BATCHES; batch++) {
        const assets = await this.db.mediaAsset.findMany({
          where: { scheduledDeleteAt: { lte: new Date() } },
          select: { id: true, storageDriver: true, storageKey: true },
          orderBy: [{ scheduledDeleteAt: 'asc' }, { id: 'asc' }],
          ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
          take: CLEANUP_BATCH_SIZE,
        });
        if (!assets.length) break;
        cursorId = assets[assets.length - 1].id;
        result.candidates += assets.length;
        if (dryRun) {
          for (const asset of assets) {
            this.logger.log(
              JSON.stringify({
                event: 'media_cleanup_dry_run_candidate',
                assetId: asset.id,
                storageDriver: asset.storageDriver,
                storageKey: asset.storageKey,
              }),
            );
          }
          if (assets.length < CLEANUP_BATCH_SIZE) break;
          continue;
        }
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
        if (assets.length < CLEANUP_BATCH_SIZE) break;
      }
      if (!dryRun) {
        this.logger.log(
          JSON.stringify({ event: 'media_cleanup_completed', ...result }),
        );
        if (result.failed > 0) {
          this.logger.error(
            JSON.stringify({ event: 'media_cleanup_alert', ...result }),
          );
        }
      }
      return result;
    } finally {
      this.running = false;
    }
  }
}
