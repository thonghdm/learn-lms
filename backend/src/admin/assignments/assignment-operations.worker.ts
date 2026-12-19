import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import {
  AssignmentOperationsService,
  BatchExecutionHooks,
} from './assignment-operations.service';
import { OPERATION_WORKER_POLL_INTERVAL_MS } from './assignment-operation-lifecycle';

@Injectable()
export class AssignmentOperationsWorker
  implements OnModuleInit, OnModuleDestroy
{
  private timer?: NodeJS.Timeout;
  private running = false;
  private shuttingDown = false;
  private inFlight: Promise<unknown> | null = null;
  private readonly logger = new Logger(AssignmentOperationsWorker.name);

  constructor(private readonly operations: AssignmentOperationsService) {}

  onModuleInit() {
    if (process.env.ASSIGNMENT_OPERATIONS_WORKER_ENABLED === 'false') return;
    this.timer = setInterval(
      () =>
        void this.tick().catch((error) =>
          this.logger.error('Assignment operations worker failed', error),
        ),
      OPERATION_WORKER_POLL_INTERVAL_MS,
    );
    this.timer.unref();
  }

  async onModuleDestroy() {
    this.shuttingDown = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
    if (this.inFlight) {
      await this.inFlight.catch(() => undefined);
    }
  }

  isTimerActive(): boolean {
    return this.timer !== undefined;
  }

  async tick(options?: {
    batchSize?: number;
    leaseMs?: number;
    hooks?: BatchExecutionHooks;
  }) {
    if (this.shuttingDown || this.running) {
      return {
        operationsProcessed: 0,
        batchesProcessed: 0,
        reconciliationsProcessed: 0,
      };
    }
    this.running = true;
    const run = async () => {
      let operationsProcessed = 0;
      let batchesProcessed = 0;
      let reconciliationsProcessed = 0;

      while (!this.shuttingDown) {
        const req = await this.operations.claimNextReconciliation(
          this.operations.workerId,
          options?.leaseMs,
        );
        if (!req) break;
        const outcome = await this.operations.processReconciliation(
          req,
          this.operations.workerId,
        );
        if (outcome.completed) {
          reconciliationsProcessed++;
        }
      }

      while (!this.shuttingDown) {
        const op = await this.operations.claimNextOperation(
          this.operations.workerId,
          options?.leaseMs,
        );
        if (!op) break;
        operationsProcessed++;

        let manifestReady = op.manifestSealed;
        let operationHalted = false;
        while (!manifestReady && !this.shuttingDown) {
          const prep = await this.operations.prepareOperationManifest(op, {
            workerId: this.operations.workerId,
            leaseMs: options?.leaseMs,
          });
          if (prep.completed || prep.fenced || prep.needsReview) {
            operationHalted = true;
            break;
          }
          manifestReady = prep.manifestSealed;
        }

        if (operationHalted) continue;
        if (this.shuttingDown) {
          await this.operations.releaseLeaseOnShutdown(op);
          break;
        }

        while (!this.shuttingDown) {
          const batchResult = await this.operations.processOperationBatch(op, {
            workerId: this.operations.workerId,
            leaseMs: options?.leaseMs,
            batchSize: options?.batchSize,
            hooks: options?.hooks,
          });
          batchesProcessed++;
          if (
            batchResult.completed ||
            batchResult.fenced ||
            batchResult.needsReview ||
            batchResult.status !== 'PROCESSING'
          ) {
            operationHalted = true;
            break;
          }
        }

        if (!operationHalted && this.shuttingDown) {
          await this.operations.releaseLeaseOnShutdown(op);
        }
      }

      return {
        operationsProcessed,
        batchesProcessed,
        reconciliationsProcessed,
      };
    };

    const promise = run();
    this.inFlight = promise;
    try {
      return await promise;
    } finally {
      this.inFlight = null;
      this.running = false;
    }
  }
}
