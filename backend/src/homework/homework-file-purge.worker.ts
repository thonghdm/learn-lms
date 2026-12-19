import { WorkerDrain } from '../worker-drain';
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { MediaFilesService } from '../admin/media/media-files.service';
import { PrismaService } from '../prisma/prisma.service';

const CLAIM_LEASE_MS = 5 * 60 * 1000;
const MAX_RETRY_DELAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class HomeworkFilePurgeWorker implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private running = false;
  private readonly logger = new Logger(HomeworkFilePurgeWorker.name);

  constructor(
    private readonly db: PrismaService,
    private readonly media: MediaFilesService,
  ) {}

  onModuleInit() {
    if (process.env.HOMEWORK_FILE_PURGE_WORKER_ENABLED === 'false') return;
    this.timer = setInterval(
      () =>
        void this.drain.run(() => this.processPending()).catch(() =>
          this.logger.error('Homework file purge worker failed'),
        ),
      60_000,
    );
    this.timer.unref();
  }

  private readonly drain = new WorkerDrain();

  async onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    await this.drain.stop();
  }

  async processPending(now = new Date()) {
    if (this.running) return { deleted: 0, failed: 0 };
    this.running = true;
    const result = { deleted: 0, failed: 0 };
    try {
      const jobs = await this.db.homeworkFileDeletion.findMany({
        where: {
          status: { in: ['PENDING', 'FAILED', 'PROCESSING'] },
          nextAttemptAt: { lte: now },
        },
        orderBy: [{ nextAttemptAt: 'asc' }, { createdAt: 'asc' }],
        take: 25,
      });

      for (const job of jobs) {
        const leaseUntil = new Date(now.getTime() + CLAIM_LEASE_MS);
        const claimed = await this.db.homeworkFileDeletion.updateMany({
          where: {
            id: job.id,
            status: { in: ['PENDING', 'FAILED', 'PROCESSING'] },
            nextAttemptAt: { lte: now },
          },
          data: {
            status: 'PROCESSING',
            attempts: { increment: 1 },
            nextAttemptAt: leaseUntil,
          },
        });
        if (claimed.count !== 1) continue;

        try {
          if (
            typeof this.media.isOwnedStorageKey === 'function' &&
            !this.media.isOwnedStorageKey(job.storageDriver, job.storageKey)
          ) {
            throw new Error('Unmanaged storage key');
          }
          const where = { storageKey: job.storageKey, storageDriver: job.storageDriver };
          const [
            attempt,
            attachment,
            asset,
            proctorSession,
            learnerAttendance,
            externalCertificate,
          ] = await Promise.all([
            this.db.homeworkSubmissionAttempt.findFirst({
              where: {
                ...where,
                submissionId:
                  job.ownerType === 'HomeworkSubmission'
                    ? { not: job.ownerId }
                    : undefined,
              },
              select: { id: true },
            }),
            this.db.homeworkAssignmentAttachment.findFirst({
              where: {
                ...where,
                id:
                  job.ownerType === 'HomeworkAssignmentAttachment'
                    ? { not: job.ownerId }
                    : undefined,
              },
              select: { id: true },
            }),
            this.db.mediaAsset.findFirst({ where, select: { id: true } }),
            this.db.offlineSession?.findFirst
              ? this.db.offlineSession.findFirst({
                  where: {
                    proctorSignatureKey: job.storageKey,
                    proctorSignatureDriver: job.storageDriver,
                  },
                  select: { id: true },
                })
              : Promise.resolve(null),
            this.db.offlineAttendance?.findFirst
              ? this.db.offlineAttendance.findFirst({
                  where: {
                    learnerSignatureKey: job.storageKey,
                    learnerSignatureDriver: job.storageDriver,
                  },
                  select: { id: true },
                })
              : Promise.resolve(null),
            job.storageDriver === 'local' && this.db.certificate?.findFirst
              ? this.db.certificate.findFirst({
                  where: { fileStorageKey: job.storageKey },
                  select: { id: true },
                })
              : Promise.resolve(null),
          ]);
          if (
            attempt ||
            attachment ||
            asset ||
            proctorSession ||
            learnerAttendance ||
            externalCertificate
          )
            throw new Error('File still referenced by another owner');
          await this.media.remove({
            storageDriver: job.storageDriver,
            storageKey: job.storageKey,
          });
          const completed = await this.db.$transaction(async (tx) => {
            const updated = await tx.homeworkFileDeletion.updateMany({
              where: {
                id: job.id,
                status: 'PROCESSING',
                nextAttemptAt: leaseUntil,
              },
              data: {
                status: 'COMPLETED',
                lastError: null,
                completedAt: now,
              },
            });
            if (updated.count !== 1) return false;
            if (job.ownerType === 'HomeworkSubmission') {
              const outstanding = await tx.homeworkFileDeletion.count({
                where: {
                  ownerType: job.ownerType,
                  ownerId: job.ownerId,
                  status: { not: 'COMPLETED' },
                },
              });
              if (outstanding === 0)
                await tx.homeworkSubmission.deleteMany({
                  where: { id: job.ownerId },
                });
            } else if (job.ownerType === 'HomeworkAssignmentAttachment') {
              const outstanding = await tx.homeworkFileDeletion.count({
                where: {
                  ownerType: job.ownerType,
                  ownerId: job.ownerId,
                  status: { not: 'COMPLETED' },
                },
              });
              if (outstanding === 0)
                await tx.homeworkAssignmentAttachment.deleteMany({
                  where: { id: job.ownerId },
                });
            }
            return true;
          });
          if (completed) result.deleted++;
        } catch {
          const attempts = job.attempts + 1;
          const delay = Math.min(
            60_000 * 2 ** Math.min(attempts - 1, 10),
            MAX_RETRY_DELAY_MS,
          );
          const failedUpdate = await this.db.homeworkFileDeletion.updateMany({
            where: { id: job.id, status: 'PROCESSING', nextAttemptAt: leaseUntil },
            data: {
              status: 'FAILED',
              lastError: 'Storage deletion failed',
              nextAttemptAt: new Date(now.getTime() + delay),
            },
          });
          if (failedUpdate.count === 1) {
            this.logger.error(`Homework file purge failed for job ${job.id}`);
            result.failed++;
          }
        }
      }
      return result;
    } finally {
      this.running = false;
    }
  }
}
