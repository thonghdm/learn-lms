import { RbacService } from '../src/rbac/rbac.service';
import { ProgramsService } from '../src/admin/programs/programs.service';
import { performance } from 'perf_hooks';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { AssignmentsService } from '../src/admin/assignments/assignments.service';
import { AssignmentOperationsService } from '../src/admin/assignments/assignment-operations.service';
import { AssignmentOperationsWorker } from '../src/admin/assignments/assignment-operations.worker';
import { AssignmentPreviewService } from '../src/admin/assignments/assignment-preview.service';
import { EnrollmentTargetsService } from '../src/admin/assignments/enrollment-targets.service';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
} from './postgres-test-db';

describe('FL-17 V2 Release 1 End-to-End Performance & Lock Gate', () => {
  jest.setTimeout(240_000);

  let fixture: IsolatedPostgresTestDb;
  let db: IsolatedPostgresTestDb['db'];
  let app: any;
  let assignments: AssignmentsService;
  let operations: AssignmentOperationsService;
  let previewService: AssignmentPreviewService;
  let worker: AssignmentOperationsWorker;
  let targets: EnrollmentTargetsService;
  let adminActor: { id: string; sessionId: string };
  let prevInternalApiKey: string | undefined;

  beforeAll(async () => {
    prevInternalApiKey = process.env.INTERNAL_API_KEY;
    process.env.ASSIGNMENT_OPERATIONS_WORKER_ENABLED = 'false';
    process.env.JWT_SECRET =
      process.env.JWT_SECRET ||
      'test-secret-for-fl17-v2-perf-e2e-at-least-32-chars';
    process.env.INTERNAL_API_KEY =
      process.env.INTERNAL_API_KEY || 'test-internal-api-key-fl17-v2-perf';

    fixture = createIsolatedPostgresTestDb('fl17v2_perf');
    db = fixture.db;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(db)
      .compile();

    app = moduleRef.createNestApplication();
    await app.init();

    assignments = app.get(AssignmentsService);
    operations = app.get(AssignmentOperationsService);
    previewService = app.get(AssignmentPreviewService);
    worker = app.get(AssignmentOperationsWorker);
    targets = app.get(EnrollmentTargetsService);

    const admin = await db.user.create({
      data: {
        username: 'perf_admin',
        email: 'perf_admin@test.invalid',
        password: 'x',
        canAccessConsole: true,
        memberships: {
          create: { organizationId: 'default-academic', active: true },
        },
      },
    });
    const sysRole = await db.role.findFirstOrThrow({
      where: { isSystemAdmin: true },
    });
    await db.userRole.create({
      data: { userId: admin.id, roleId: sysRole.id },
    });
    const session = await db.authSession.create({
      data: { userId: admin.id, expiresAt: new Date(Date.now() + 3600_000) },
    });
    adminActor = { id: admin.id, sessionId: session.id };
  });

  afterAll(async () => {
    if (app) await app.close();
    await fixture.cleanup();
    if (prevInternalApiKey === undefined) delete process.env.INTERNAL_API_KEY;
    else process.env.INTERNAL_API_KEY = prevInternalApiKey;
  });

  it('measures Release 1 metadata edit, program changes, deletion, and lock blocking up to 50,000 pairs', async () => {
    const courseIds: string[] = [];
    for (let i = 0; i < 50; i++) {
      const c = await db.course.create({
        data: {
          title: `Perf Course ${i}`,
          price: 0,
          authorId: adminActor.id,
          status: 'PUBLISHED',
          isPublic: false,
        },
      });
      courseIds.push(c.id);
    }

    const program = await db.learningProgram.create({
      data: {
        title: 'Perf 50-Course Program',
        status: 'PUBLISHED',
        enrollmentMode: 'ASSIGNED_ONLY',
        courses: {
          create: courseIds.map((courseId, index) => ({
            courseId,
            order: index,
          })),
        },
      },
    });

    await db.user.createMany({
      data: Array.from({ length: 1000 }, (_, i) => ({
        username: `perf_u_${i}`,
        email: `perf_u_${i}@test.invalid`,
        password: 'x',
      })),
    });
    const createdUsers = await db.user.findMany({
      where: { username: { startsWith: 'perf_u_' } },
      select: { id: true },
      orderBy: { id: 'asc' },
    });
    const userIds = createdUsers.map((u) => u.id);
    await db.membership.createMany({
      data: userIds.map((userId) => ({
        userId,
        organizationId: 'default-academic',
        active: true,
      })),
    });

    const rule = await db.courseAssignmentRule.create({
      data: {
        programId: program.id,
        targetType: 'INDIVIDUAL',
        userIds,
        policy: 'AUTO_ENROLL',
        dueAt: new Date('2027-06-01T00:00:00.000Z'),
      },
    });

    const results: { operation: string; pairs: number; hrMs: number }[] = [];
    const rbac = RbacService.prototype;
    const programs = app.get(ProgramsService) as ProgramsService;
    const readActor = rbac.sessionActor;
    const contend = async (
      operation: string,
      pairs: number,
      run: () => Promise<unknown>,
    ) => {
      let hr: Promise<void> | undefined;
      const probe = jest
        .spyOn(rbac, 'sessionActor')
        .mockImplementationOnce(async function (this: RbacService, tx, actor) {
          const [holder] = await tx.$queryRaw<
            { pid: number }[]
          >`SELECT pg_backend_pid() AS pid`;
          const start = performance.now();
          hr = targets.reconcileAutoEnrollForUser(userIds[0]).then(() => {
            results.push({
              operation,
              pairs,
              hrMs: Math.round(performance.now() - start),
            });
          });
          while (performance.now() - start < 1500) {
            const blocked = await db.$queryRaw<{ pid: number }[]>`
            SELECT pid FROM pg_stat_activity WHERE ${holder.pid}::int = ANY(pg_blocking_pids(pid))
            AND query LIKE '%TenantConfig%FOR SHARE%'
          `;
            if (blocked.length) {
              if (operation === 'remove course')
                await new Promise((resolve) => setTimeout(resolve, 2200));
              return readActor.call(this, tx, actor);
            }
          }
          throw new Error('HR lock wait was not observed');
        });
      try {
        await run();
        expect(hr).toBeDefined();
      } finally {
        probe.mockRestore();
        await hr;
      }
    };

    let revision = 1;
    let prevCount = 0;
    for (const count of [10, 100, 500, 1000]) {
      const slice = userIds.slice(prevCount, count).map((id) => ({ id }));
      prevCount = count;
      if (slice.length) {
        await db.$transaction(
          async (tx) => {
            await targets.enroll(tx, slice, courseIds, {
              dueAt: new Date('2027-06-01T00:00:00.000Z'),
              assignmentRuleId: rule.id,
              programId: program.id,
            });
          },
          { timeout: 60_000 },
        );
      }

      const pairs = count * courseIds.length;
      expect(await db.enrollment.count()).toBe(pairs);
      await contend('note', pairs, () =>
        assignments.updateMetadata(adminActor, rule.id, {
          expectedRevision: revision,
          note: `Scale note ${count}`,
        }),
      );
      revision++;
      await contend('deadline', pairs, async () => {
        const edit = assignments.updateMetadata(adminActor, rule.id, {
          expectedRevision: revision,
          dueAt: `2027-07-0${count === 10 ? 1 : 2}T00:00:00.000Z`,
        });
        if (pairs > 500)
          await expect(edit).rejects.toMatchObject({ status: 422 });
        else {
          await edit;
          revision++;
        }
      });
      expect(
        await db.courseAssignmentRule.findUniqueOrThrow({
          where: { id: rule.id },
        }),
      ).toMatchObject({
        revision,
        dueAt: new Date('2027-07-01'),
      });
    }
    await contend('remove course', 1000, () =>
      programs.save(
        adminActor,
        {
          courses: courseIds.slice(1).map((courseId) => ({ courseId })),
        },
        program.id,
      ),
    );
    await contend('archive', 49000, () =>
      programs.save(adminActor, { status: 'ARCHIVED' }, program.id),
    );
    expect(await db.enrollment.count({ where: { dueAt: { not: null } } })).toBe(
      0,
    );
    await db.learningProgram.update({
      where: { id: program.id },
      data: { status: 'PUBLISHED' },
    });
    await db.enrollment.updateMany({
      where: { courseId: { in: courseIds.slice(1) } },
      data: { dueAt: new Date('2027-07-01') },
    });
    await expect(assignments.remove(adminActor, rule.id)).rejects.toMatchObject({
      status: 422,
      response: { code: 'ASSIGNMENT_DELETE_PREVIEW_REQUIRED' },
    });
    const deletePreview = await previewService.createDeletePreview(
      adminActor,
      rule.id,
      { expectedRevision: revision },
    );
    const deleteOp = await operations.createDeleteRuleOperation(
      adminActor,
      rule.id,
      {
        previewId: deletePreview.previewId,
        previewHash: deletePreview.previewHash,
        expectedRevision: revision,
        actionMode: 'DELETE_RULE_REVOKE_ELIGIBLE',
        offlineSeatConsent: true,
        idempotencyKey: `perf-delete-${rule.id}`,
        proposedPayload: { action: 'DELETE' },
      },
    );
    const deleteStart = performance.now();
    const hrDelete = targets.reconcileAutoEnrollForUser(userIds[0]).then(() => {
      results.push({
        operation: 'delete',
        pairs: 49000,
        hrMs: Math.round(performance.now() - deleteStart),
      });
    });
    let deleteCompleted = false;
    let lastStatus = 'UNKNOWN';
    for (let i = 0; i < 300; i++) {
      await worker.tick({ batchSize: 2_000, leaseMs: 60_000 });
      const op = await db.assignmentOperation.findUniqueOrThrow({
        where: { id: deleteOp.id },
      });
      lastStatus = op.status;
      if (op.status === 'COMPLETED') {
        deleteCompleted = true;
        break;
      }
      if (op.status === 'FAILED' || op.status === 'NEEDS_REVIEW') {
        throw new Error(`Delete operation ended with status ${op.status}`);
      }
    }
    expect({ deleteCompleted, lastStatus }).toEqual({
      deleteCompleted: true,
      lastStatus: 'COMPLETED',
    });
    await hrDelete;
    expect(
      await db.courseAssignmentRule.findUnique({ where: { id: rule.id } }),
    ).toBeNull();
    expect(
      await db.enrollmentSource.count({
        where: { assignmentRuleId: rule.id, status: 'ACTIVE' },
      }),
    ).toBe(0);
    process.stdout.write(
      'FL17_V2_R1_PERF_RESULTS=' + JSON.stringify(results) + '\n',
    );
    expect(results).toHaveLength(11);
  });
});
