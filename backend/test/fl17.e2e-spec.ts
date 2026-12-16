import { AssignmentsService } from '../src/admin/assignments/assignments.service';
import { EnrollmentTargetsService } from '../src/admin/assignments/enrollment-targets.service';
import { ProgramsService } from '../src/admin/programs/programs.service';
import { TagsService } from '../src/admin/tags/tags.service';
import { Db, RbacService } from '../src/rbac/rbac.service';
import {
  isMandatoryCourse,
  mandatoryDeadlines,
} from '../src/enrollments/mandatory-course';
import {
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
} from './postgres-test-db';

describe('FL-17 assignment transactions', () => {
  let fixture: IsolatedPostgresTestDb;
  let db: IsolatedPostgresTestDb['db'];
  let actor: { id: string; sessionId: string };
  let targets: EnrollmentTargetsService;
  let assignments: AssignmentsService;
  let programs: ProgramsService;
  let tags: TagsService;
  let userId: string, courseId: string, programId: string;
  const member = (username: string, active = true) =>
    db.user.create({
      data: {
        username,
        email: username + '@test.invalid',
        password: 'unused',
        memberships: {
          create: {
            organizationId: 'default-academic',
            role: 'learner',
            active,
          },
        },
      },
    });
  const course = (title: string) =>
    db.course.create({
      data: {
        title,
        price: 0,
        authorId: actor.id,
        status: 'PUBLISHED',
        isPublic: false,
      },
    });
  const individual = () => ({
    targetType: 'INDIVIDUAL' as const,
    userIds: [userId],
  });
  beforeAll(async () => {
    fixture = createIsolatedPostgresTestDb('fl17');
    db = fixture.db;
    const rbac = new RbacService(db);
    targets = new EnrollmentTargetsService(db);
    assignments = new AssignmentsService(db, rbac, targets);
    programs = new ProgramsService(db, rbac, targets);
    tags = new TagsService(db, rbac);
    const admin = await member('operator');
    const role = await db.role.findFirstOrThrow({
      where: { isSystemAdmin: true },
    });
    await db.userRole.create({ data: { userId: admin.id, roleId: role.id } });
    const session = await db.authSession.create({
      data: { userId: admin.id, expiresAt: new Date(Date.now() + 3600000) },
    });
    actor = { id: admin.id, sessionId: session.id };
    userId = (await member('student')).id;
    courseId = (await course('shared')).id;
    programId = (
      await programs.save(actor, {
        title: 'Path',
        status: 'PUBLISHED',
        courses: [{ courseId }],
      })
    ).id;
  }, 60000);
  afterAll(async () => fixture?.cleanup());

  async function overlap(
    operations: (() => Promise<unknown>)[],
    change?: (tx: Db) => Promise<unknown>,
  ) {
    const result = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "TenantConfig" WHERE "id"='default' FOR UPDATE`;
      const pending = Promise.allSettled(operations.map((start) => start()));
      for (let i = 0; i < 120; i++) {
        const rows = await tx.$queryRaw<{ pid: number }[]>`
          WITH RECURSIVE blocked(pid) AS (
            SELECT pg_backend_pid()
            UNION
            SELECT a.pid FROM pg_stat_activity a JOIN blocked b ON b.pid=ANY(pg_blocking_pids(a.pid))
          ) SELECT pid FROM blocked WHERE pid<>pg_backend_pid()`;
        if (rows.length >= operations.length) {
          await change?.(tx);
          return { pending };
        }
        await tx.$executeRaw`SELECT pg_stat_clear_snapshot()`;
        await new Promise((resolve) => setTimeout(resolve, 15));
      }
      throw new Error('Missing PostgreSQL blocking evidence');
    });
    return result.pending;
  }

  it('A serializes overlapping grants and preserves completed history', async () => {
    const lesson = await db.lesson.create({
      data: { courseId, title: 'one', order: 0 },
    });
    const progress = await db.videoProgress.create({
      data: { userId, courseId, lessonId: lesson.id, completed: true },
    });
    const existing = await db.enrollment.create({
      data: { userId, courseId, status: 'CANCELLED', progress: 100 },
    });
    const grants = await overlap([
      () =>
        assignments.create(actor, {
          ...individual(),
          courseId,
          dueAt: '2030-02-01T00:00:00Z',
        }),
      () =>
        assignments.create(actor, {
          ...individual(),
          programId,
          dueAt: '2030-01-01T00:00:00Z',
        }),
    ]);
    expect(grants).toMatchObject([
      { status: 'fulfilled' },
      { status: 'fulfilled' },
    ]);
    expect(
      await db.enrollment.findMany({ where: { userId, courseId } }),
    ).toMatchObject([
      {
        id: existing.id,
        status: 'ACTIVE',
        progress: 100,
        dueAt: new Date('2030-01-01'),
      },
    ]);
    expect(
      await db.videoProgress.findMany({ where: { userId, courseId } }),
    ).toEqual([progress]);
    await expect(
      assignments.create(actor, {
        ...individual(),
        courseId,
        dueAt: '2030-02-01T00:00:00Z',
      }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('B rechecks placement after waiting for employee movement', async () => {
    const unit = await db.orgUnit.create({
      data: { code: 'old', nameI18n: {} },
    });
    const next = await course('placement');
    await assignments.create(actor, {
      courseId: next.id,
      targetType: 'GROUP',
      orgUnitIds: [unit.id],
      userIds: [userId],
    });
    expect(await isMandatoryCourse(db, userId, next.id)).toBe(false);
    expect(
      await db.enrollment.count({ where: { userId, courseId: next.id } }),
    ).toBe(0);
    await db.user.update({
      where: { id: userId },
      data: { orgUnitId: unit.id },
    });
    expect(await isMandatoryCourse(db, userId, next.id)).toBe(true);
    const results = await overlap(
      [() => targets.reconcileAutoEnrollForUser(userId)],
      (tx) =>
        tx.user.update({ where: { id: userId }, data: { orgUnitId: null } }),
    );
    expect(results[0].status).toBe('fulfilled');
    expect(
      await db.enrollment.count({ where: { userId, courseId: next.id } }),
    ).toBe(0);
  });

  it('C synchronizes additions during program assignment, preserving removal history', async () => {
    const added = await course('addition');
    const learner = await member('joining');
    const results = await overlap([
      () =>
        programs.save(
          actor,
          {
            courses: [{ courseId }, { courseId: added.id, isRequired: false }],
          },
          programId,
        ),
      () =>
        assignments.create(actor, {
          programId,
          targetType: 'INDIVIDUAL',
          userIds: [learner.id],
        }),
    ]);
    expect(results).toMatchObject([
      { status: 'fulfilled' },
      { status: 'fulfilled' },
    ]);
    expect(await db.enrollment.count({ where: { courseId: added.id } })).toBe(
      2,
    );
    expect(await isMandatoryCourse(db, learner.id, added.id)).toBe(true);
    await programs.save(actor, { courses: [{ courseId }] }, programId);
    expect(await isMandatoryCourse(db, learner.id, added.id)).toBe(false);
    expect(await db.enrollment.count({ where: { courseId: added.id } })).toBe(
      2,
    );
  });

  it('rejects inactive memberships, invalid publication and duplicate tags', async () => {
    const outside = await member('outside', false);
    expect((await assignments.options()).users.map((u) => u.id)).not.toContain(
      outside.id,
    );
    await expect(
      assignments.create(actor, {
        ...individual(),
        courseId,
        userIds: [outside.id],
      }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      programs.save(actor, { title: 'Empty', status: 'PUBLISHED' }),
    ).rejects.toMatchObject({ status: 400 });
    const draft = await db.course.create({
      data: { authorId: actor.id, title: 'draft', price: 0, status: 'DRAFT' },
    });
    await expect(
      programs.save(actor, { courses: [{ courseId: draft.id }] }, programId),
    ).rejects.toMatchObject({ status: 400 });
    const tag = await tags.create(actor, { en: 'Skill' });
    await expect(tags.create(actor, { en: ' skill ' })).rejects.toMatchObject({
      status: 409,
    });
    await db.courseTag.create({ data: { courseId, tagId: tag.id } });
    await tags.remove(actor, tag.id);
    expect(await db.course.count({ where: { id: courseId } })).toBe(1);
  });

  it('uses live deadlines and keeps shared access after the first due rule is removed', async () => {
    const target = await member('overlap');
    const dto = { ...individual(), userIds: [target.id] };
    const early = await assignments.create(actor, {
      ...dto,
      courseId,
      dueAt: '2029-01-01T00:00:00Z',
    });
    const later = await assignments.create(actor, {
      ...dto,
      programId,
      dueAt: '2031-01-01T00:00:00Z',
    });
    const deadline = async () =>
      (await mandatoryDeadlines(db, target.id, [courseId])).get(courseId);
    expect(await deadline()).toEqual(new Date('2029-01-01'));
    await assignments.remove(actor, early.rules[0].id);
    expect(await deadline()).toEqual(new Date('2031-01-01'));
    await assignments.remove(actor, later.rules[0].id);
    expect(await deadline()).toBeUndefined();
    expect(
      await db.enrollment.count({
        where: { userId: target.id, courseId, status: 'ACTIVE' },
      }),
    ).toBe(1);
  });

  it('requires assignment authority for program expansion and allows central assignment without a managed tree', async () => {
    const editor = await member('editor');
    const role = await db.role.create({
      data: {
        code: 'author',
        nameI18n: {},
        level: 4,
        permissions: {
          course: { update: true },
          course_assignment: { view: true },
        },
      },
    });
    await db.user.update({
      where: { id: editor.id },
      data: {
        canAccessConsole: true,
        userRoles: { create: { roleId: role.id } },
      },
    });
    const session = await db.authSession.create({
      data: { userId: editor.id, expiresAt: new Date(Date.now() + 3600000) },
    });
    const writer = { id: editor.id, sessionId: session.id };
    const added = await course('protected');
    const incoming = { courses: [{ courseId }, { courseId: added.id }] };
    await expect(
      programs.save(writer, incoming, programId),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      assignments.create(writer, { ...individual(), courseId: added.id }),
    ).rejects.toMatchObject({ status: 403 });
    expect(
      await db.learningProgramCourse.count({
        where: { programId, courseId: added.id },
      }),
    ).toBe(0);
    await db.role.update({
      where: { id: role.id },
      data: { permissions: { course_assignment: { create: true } } },
    });
    await assignments.create(writer, {
      ...individual(),
      courseId: added.id,
      roleIds: [role.id],
    });
    expect(await db.enrollment.count({ where: { courseId: added.id } })).toBe(
      1,
    );
    expect(await isMandatoryCourse(db, editor.id, added.id)).toBe(false);
    await db.course.update({
      where: { id: added.id },
      data: { status: 'ARCHIVED' },
    });
    await expect(
      assignments.create(writer, {
        ...individual(),
        courseId: added.id,
        note: 'new',
      }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('counts shared courses once in a bulk grant and rejects a repeated audience in reverse order', async () => {
    const first = await member('first');
    const second = await member('second');
    const copy = await programs.duplicate(actor, programId);
    const dto = {
      programIds: [programId, copy.id],
      targetType: 'INDIVIDUAL' as const,
      userIds: [first.id, second.id],
    };
    const result = await assignments.create(actor, dto);
    expect(result).toMatchObject({
      createdCount: 2,
      matchedUserCount: 2,
      enrolledCount: 2,
    });
    await expect(
      assignments.create(actor, { ...dto, userIds: [second.id, first.id] }),
    ).rejects.toMatchObject({ status: 409 });
    expect(
      await db.enrollment.count({ where: { userId: { in: dto.userIds } } }),
    ).toBe(2);
  });

  it('protects restoration and synchronizes members added while archived', async () => {
    const editor = await member('restorer');
    const role = await db.role.create({
      data: {
        code: 'restorer',
        nameI18n: {},
        level: 4,
        permissions: { course: { update: true } },
      },
    });
    await db.user.update({
      where: { id: editor.id },
      data: {
        canAccessConsole: true,
        userRoles: { create: { roleId: role.id } },
      },
    });
    const session = await db.authSession.create({
      data: { userId: editor.id, expiresAt: new Date(Date.now() + 3600000) },
    });
    const learner = await member('returning');
    const plan = await programs.save(actor, {
      title: 'Restore',
      status: 'PUBLISHED',
      courses: [{ courseId }],
    });
    await assignments.create(actor, {
      ...individual(),
      userIds: [learner.id],
      programId: plan.id,
    });
    const added = await course('archived addition');
    await programs.save(
      actor,
      { status: 'ARCHIVED', courses: [{ courseId }, { courseId: added.id }] },
      plan.id,
    );
    const count = () =>
      db.enrollment.count({
        where: { userId: learner.id, courseId: added.id },
      });
    expect(await count()).toBe(0);
    await expect(
      programs.save(
        { id: editor.id, sessionId: session.id },
        { status: 'PUBLISHED' },
        plan.id,
      ),
    ).rejects.toMatchObject({ status: 403 });
    expect(await count()).toBe(0);
    await programs.save(actor, { status: 'PUBLISHED' }, plan.id);
    expect(await count()).toBe(1);
  });

  it('D rejects a queued assignment after operator role removal', async () => {
    const results = await overlap(
      [
        () =>
          assignments.create(actor, {
            ...individual(),
            courseId,
            note: 'revoked',
          }),
      ],
      (tx) => tx.userRole.deleteMany({ where: { userId: actor.id } }),
    );
    expect(results).toMatchObject([
      { status: 'rejected', reason: { status: 403 } },
    ]);
    expect(
      await db.courseAssignmentRule.count({ where: { note: 'revoked' } }),
    ).toBe(0);
  });
});
