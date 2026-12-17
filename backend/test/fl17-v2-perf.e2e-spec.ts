import { performance } from 'perf_hooks';
import { EnrollmentTargetsService } from '../src/admin/assignments/enrollment-targets.service';
import { recalculateEnrollmentDeadlinesForCourses } from '../src/enrollments/enrollment-sources';
import {
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
} from './postgres-test-db';

describe('FL-17 V2 Release 1 Performance Baseline', () => {
  jest.setTimeout(120_000);

  let fixture: IsolatedPostgresTestDb;
  let db: IsolatedPostgresTestDb['db'];
  let targets: EnrollmentTargetsService;

  beforeAll(async () => {
    fixture = createIsolatedPostgresTestDb('fl17v2_perf');
    db = fixture.db;
    targets = new EnrollmentTargetsService(db);
  });

  afterAll(async () => {
    await fixture.cleanup();
  });

  it('benchmarks enroll + source tracking and deadline recalculation up to 1,000 users x 50 courses', async () => {
    const author = await db.user.create({
      data: {
        username: 'perf_author',
        email: 'perf_author@test.invalid',
        password: 'x',
      },
    });

    const courseIds: string[] = [];
    for (let i = 0; i < 50; i++) {
      const c = await db.course.create({
        data: {
          title: `Perf Course ${i}`,
          price: 0,
          authorId: author.id,
          status: 'PUBLISHED',
          isPublic: false,
        },
      });
      courseIds.push(c.id);
    }

    const userIds: string[] = [];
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
    for (const u of createdUsers) userIds.push(u.id);

    const rule = await db.courseAssignmentRule.create({
      data: {
        courseId: courseIds[0],
        targetType: 'INDIVIDUAL',
        userIds,
        policy: 'AUTO_ENROLL',
        dueAt: new Date('2027-06-01T00:00:00.000Z'),
      },
    });

    const results: Array<{
      users: number;
      courses: number;
      pairs: number;
      enrollMs: number;
      recalcMs: number;
    }> = [];

    for (const count of [10, 100, 500, 1000]) {
      const sliceUsers = userIds.slice(0, count).map((id) => ({ id }));
      const t0 = performance.now();
      await db.$transaction(
        async (tx) => {
          await targets.enroll(tx, sliceUsers, courseIds, {
            dueAt: new Date('2027-06-01T00:00:00.000Z'),
            assignmentRuleId: rule.id,
          });
        },
        { timeout: 60_000 },
      );
      const t1 = performance.now();
      await db.$transaction(
        async (tx) => {
          await recalculateEnrollmentDeadlinesForCourses(tx, courseIds);
        },
        { timeout: 60_000 },
      );
      const t2 = performance.now();
      results.push({
        users: count,
        courses: courseIds.length,
        pairs: count * courseIds.length,
        enrollMs: Math.round(t1 - t0),
        recalcMs: Math.round(t2 - t1),
      });
    }

    console.log('FL17_V2_PERF_RESULTS=' + JSON.stringify(results));
    expect(results).toHaveLength(4);
    expect(await db.enrollment.count({ where: { courseId: { in: courseIds } } })).toBe(
      50_000,
    );
    expect(await db.enrollmentSource.count()).toBe(50_000);
  });
});
