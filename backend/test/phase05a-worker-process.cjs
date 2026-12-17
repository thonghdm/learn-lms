const { PrismaService } = require('../dist/prisma/prisma.service');
const { RbacService } = require('../dist/rbac/rbac.service');
const { EnrollmentTargetsService } = require('../dist/admin/assignments/enrollment-targets.service');
const { AssignmentOperationsService } = require('../dist/admin/assignments/assignment-operations.service');
const { AssignmentOperationsWorker } = require('../dist/admin/assignments/assignment-operations.worker');

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  const batchSize = Number(process.env.BATCH_SIZE || '5');
  const maxLoops = Number(process.env.MAX_LOOPS || '40');
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required');
  }

  const db = new PrismaService({
    datasources: { db: { url: databaseUrl } },
  });
  await db.$connect();

  const rbac = new RbacService(db);
  const targets = new EnrollmentTargetsService(db);
  const operations = new AssignmentOperationsService(db, rbac, targets);
  const worker = new AssignmentOperationsWorker(operations);

  let totalBatches = 0;
  let totalReconciliations = 0;
  try {
    for (let i = 0; i < maxLoops; i++) {
      const res = await worker.tick({ batchSize });
      totalBatches += res.batchesProcessed;
      totalReconciliations += res.reconciliationsProcessed;
      if (res.operationsProcessed === 0 && res.reconciliationsProcessed === 0) {
        const remaining = await db.assignmentOperation.count({
          where: { status: { in: ['READY', 'PROCESSING', 'RETRY_PENDING'] } },
        });
        if (remaining === 0) break;
      }
      await new Promise((r) => setTimeout(r, 25));
    }
    process.stdout.write(
      JSON.stringify({
        pid: process.pid,
        workerId: operations.workerId,
        totalBatches,
        totalReconciliations,
      }) + '\n',
    );
  } finally {
    await worker.onModuleDestroy();
    await db.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
