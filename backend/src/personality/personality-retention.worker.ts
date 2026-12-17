import { WorkerDrain } from '../worker-drain';
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { lockPersonalitySettings } from './personality-catalog.service';

@Injectable()
export class PersonalityRetentionWorker
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PersonalityRetentionWorker.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(private readonly db: PrismaService) {}

  onModuleInit() {
    if (process.env.PERSONALITY_RETENTION_WORKER_ENABLED === 'false') return;
    this.timer = setInterval(
      () => {
        void this.drain.run(() => this.purge()).catch(() =>
          this.logger.error('Personality retention run failed'),
        );
      },
      60 * 60 * 1000,
    );
    this.timer.unref();
  }

  private readonly drain = new WorkerDrain();

  async onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    await this.drain.stop();
  }

  async purge(now = new Date()) {
    if (this.running) return;
    this.running = true;
    try {
      await this.db.$transaction(async (tx) => {
        await lockPersonalitySettings(tx);
        const settings = await tx.personalitySettings.findUnique({
          where: { id: 'default-academic' },
          select: { retentionDays: true },
        });
        if (!settings?.retentionDays) return;
        const cutoff = new Date(
          now.getTime() - settings.retentionDays * 86_400_000,
        );
        const rows = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM "PersonalityAttempt"
          WHERE ("status" = 'COMPLETED' AND "completedAt" < ${cutoff})
             OR ("status" <> 'COMPLETED' AND "updatedAt" < ${cutoff})
          ORDER BY "updatedAt", id LIMIT 250 FOR UPDATE
        `;
        if (!rows.length) return;
        const ids = rows.map(({ id }) => id);
        await tx.personalityAnswer.deleteMany({
          where: { attemptId: { in: ids } },
        });
        await tx.personalityResult.deleteMany({
          where: { attemptId: { in: ids } },
        });
        await tx.personalityAttempt.deleteMany({ where: { id: { in: ids } } });
      });
    } finally {
      this.running = false;
    }
  }
}
