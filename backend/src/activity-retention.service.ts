import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from './prisma/prisma.service';
import { WorkerDrain } from './worker-drain';

@Injectable()
export class ActivityRetentionService {
  constructor(private readonly db: PrismaService) {}
  private readonly drain = new WorkerDrain();
  private timer?: NodeJS.Timeout;

  onModuleInit() {
    if (process.env.NODE_ENV === 'test' || process.env.DISABLE_ACTIVITY_RETENTION === 'true') return;
    const run = () => void this.drain.run(() => this.purge()).catch(() =>
      Logger.error('Learning activity retention failed', ActivityRetentionService.name),
    );
    this.timer = setInterval(run, 86400000);
    this.timer.unref();
    run();
  }

  purge() {
    return this.db.$executeRaw`
      DELETE FROM "DailyLearningActivity"
      WHERE "businessDay" < ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - interval '24 months')::date`;
  }

  onModuleDestroy() {
    clearInterval(this.timer);
    return this.drain.stop();
  }
}
