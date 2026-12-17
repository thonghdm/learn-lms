import { performance } from 'perf_hooks';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { AssignmentsService } from '../src/admin/assignments/assignments.service';
import { EnrollmentTargetsService } from '../src/admin/assignments/enrollment-targets.service';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
} from './postgres-test-db';

describe('FL-17 V2 Release 1 End-to-End Performance & Lock Gate', () => {
  jest.setTimeout(180_000);

  let fixture: IsolatedPostgresTestDb;
  let db: IsolatedPostgresTestDb['db'];
  let app: any;
  let assignments: AssignmentsService;
  let targets: EnrollmentTargetsService;
  let adminActor: { id: string; sessionId: string };

  beforeAll(async () => {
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
  });

  it('measures Release 1 metadata edit, sync page, and lock blocking up to 50,000 pairs', async () => {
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

    const hrUser = await db.user.create({
      data: {
        username: 'perf_hr_probe',
        email: 'perf_hr_probe@test.invalid',
        password: 'x',
        memberships: {
          create: { organizationId: 'default-academic', active: true },
        },
      },
    });

    const syncPageStart = performance.now();
    const syncRes = await assignments.sync(adminActor, rule.id);
    const syncPageMs = Math.round(performance.now() - syncPageStart);

    const results: Array<{
      users: number;
      courses: number;
      pairs: number;
      noteEditMs: number;
      dueAtEditMs: number;
      concurrentHrWaitMs: number;
      dueTimedOut: boolean;
      hrTimedOut: boolean;
    }> = [];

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

      const tNote0 = performance.now();
      await assignments.updateMetadata(adminActor, rule.id, {
        expectedRevision: revision,
        note: `Scale note ${count}`,
      });
      const noteEditMs = Math.round(performance.now() - tNote0);
      revision++;

      const tDue0 = performance.now();
      let dueTimedOut = false;
      let hrTimedOut = false;
      let hrWaitMs = 0;
      const duePromise = assignments
        .updateMetadata(adminActor, rule.id, {
          expectedRevision: revision,
          dueAt: `2027-07-0${results.length + 1}T00:00:00.000Z`,
        })
        .catch(() => {
          dueTimedOut = true;
        });
      const hrPromise = (async () => {
        const h0 = performance.now();
        try {
          await targets.reconcileAutoEnrollForUser(hrUser.id);
        } catch {
          hrTimedOut = true;
        }
        hrWaitMs = Math.round(performance.now() - h0);
      })();
      await Promise.all([duePromise, hrPromise]);
      const dueAtEditMs = Math.round(performance.now() - tDue0);
      if (!dueTimedOut) revision++;

      results.push({
        users: count,
        courses: courseIds.length,
        pairs: count * courseIds.length,
        noteEditMs,
        dueAtEditMs,
        concurrentHrWaitMs: hrWaitMs,
        dueTimedOut,
        hrTimedOut,
      });
    }

    console.log(
      'FL17_V2_R1_PERF_RESULTS=' +
        JSON.stringify({ syncPageMs, syncSuccess: syncRes.success, results }),
    );
    expect(syncRes.success).toBe(1000);
    expect(results).toHaveLength(4);
    expect(
      await db.enrollment.count({ where: { courseId: { in: courseIds } } }),
    ).toBe(50_000);
  });
});
