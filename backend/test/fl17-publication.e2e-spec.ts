import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import supertest from 'supertest';
import { AppModule } from '../src/app.module';
import { jwtConstants } from '../src/auth/constants';
import {
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
} from './postgres-test-db';
import { signSessionToken } from './test-auth-token';
import { PrismaService } from '../src/prisma/prisma.service';
import { isMandatoryCourse } from '../src/enrollments/mandatory-course';

describe('D17-07 publication and recovery', () => {
  let fixture: IsolatedPostgresTestDb;
  let db: PrismaService;
  let app: INestApplication;
  let admin: string, editor: string, authorId: string;
  const key = randomUUID();
  const token = async (sub: string) =>
    'Bearer ' +
    (await signSessionToken(
      db,
      new JwtService({ secret: jwtConstants.secret }),
      { sub },
    ));
  const member = (username: string, roleId?: string) =>
    db.user.create({
      data: {
        username,
        email: username + '@test.invalid',
        password: 'unused',
        canAccessConsole: !!roleId,
        memberships: {
          create: { organizationId: 'default-academic', role: 'learner' },
        },
        userRoles: roleId ? { create: { roleId } } : undefined,
      },
    });
  const course = (published = false) =>
    db.course.create({
      data: {
        title: 'Training',
        authorId,
        price: 0,
        status: published ? 'PUBLISHED' : 'DRAFT',
        deliveryMode: 'OFFLINE',
        isPublic: false,
        enrollmentMode: 'ASSIGNED_ONLY',
      },
    });
  const role = (code: string, permissions = {}) =>
    db.role.create({
      data: { code, permissions, level: 5, nameI18n: { en: code } },
    });
  const http = (method: 'patch' | 'post', path: string, auth = admin) =>
    supertest(app.getHttpServer())
      [method](path)
      .set('x-internal-api-key', key)
      .set('Authorization', auth);
  const assign = async (body: object) =>
    (await http('post', '/admin/course-assignments').send(body).expect(201))
      .body.rule;
  const entry = (userId: string, courseId: string) =>
    db.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId } },
    });
  beforeAll(async () => {
    process.env.INTERNAL_API_KEY = key;
    process.env.ENTERPRISE_USER_WORKER_ENABLED = 'false';
    process.env.TRAINING_WORKER_ENABLED = 'false';
    process.env.EMAIL_ENABLED = 'false';
    process.env.ORG_UNIT_TRANSFER_WORKER_ENABLED = 'false';
    process.env.MEDIA_CLEANUP_WORKER_ENABLED = 'false';
    fixture = createIsolatedPostgresTestDb('fl17_publication');
    db = fixture.db;
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(db)
      .compile();
    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
    const system = await db.role.findFirstOrThrow({
      where: { isSystemAdmin: true },
    });
    authorId = (await member('operator', system.id)).id;
    admin = await token(authorId);
    const author = await role('editor', {
      course: { update: true },
      course_assignment: { view: true },
    });
    editor = await token((await member('editor', author.id)).id);
  }, 60000);
  afterAll(async () => {
    await app?.close();
    await fixture?.cleanup();
  });
  it.each(['course', 'program'])(
    'fills the missing grant for a late role holder on %s publication',
    async (kind) => {
      const group = await role(kind);
      const item = await course(kind === 'program');
      const plan =
        kind === 'program'
          ? await db.learningProgram.create({
              data: {
                title: 'Draft',
                courses: { create: { courseId: item.id } },
              },
            })
          : null;
      const target = plan ? { programId: plan.id } : { courseId: item.id };
      const rule = await assign({
        ...target,
        targetType: 'GROUP',
        roleIds: [group.id],
      });
      const employee = await member('late-' + kind);
      await http('patch', '/admin/users/' + employee.id)
        .send({ roleIds: [group.id] })
        .expect(200);
      expect(await entry(employee.id, item.id)).toBeNull();
      const path = plan
        ? '/admin/programs/' + plan.id
        : '/admin/courses/' + item.id + '/status';
      await http('patch', path).send({ status: 'PUBLISHED' }).expect(200);
      expect(await entry(employee.id, item.id)).toMatchObject({
        status: 'ACTIVE',
        assignmentRuleId: rule.id,
      });
      expect(
        await db.auditLog.count({
          where: {
            action: 'COURSE_ASSIGNMENT.RECONCILE',
            resourceId: rule.id,
            actorId: authorId,
          },
        }),
      ).toBe(1);
      if (plan) {
        await http('patch', path).send({ status: 'ARCHIVED' }).expect(200);
        expect(await isMandatoryCourse(db, employee.id, item.id)).toBe(false);
        expect(await entry(employee.id, item.id)).toMatchObject({
          status: 'ACTIVE',
        });
      }
    },
  );
  it('excludes a former role holder and preserves direct pre-enrollment without requiring extra authority', async () => {
    const group = await role('former');
    const item = await course();
    const active = await member('active', group.id);
    const former = await member('former');
    await assign({
      courseId: item.id,
      targetType: 'GROUP',
      roleIds: [group.id],
    });
    const before = await entry(active.id, item.id);
    expect(before?.status).toBe('ACTIVE');
    await http('patch', '/admin/users/' + former.id)
      .send({ roleIds: [group.id] })
      .expect(200);
    await http('patch', '/admin/users/' + former.id)
      .send({ roleIds: [(await role('replacement')).id] })
      .expect(200);
    await http('patch', '/admin/courses/' + item.id + '/status', editor)
      .send({ status: 'PUBLISHED' })
      .expect(200);
    expect(await entry(former.id, item.id)).toBeNull();
    expect(await entry(active.id, item.id)).toEqual(before);
  });
  it('defers grants from a draft program, checks authority and excludes non-auto rules', async () => {
    const item = await course(true);
    const plan = await db.learningProgram.create({
      data: { title: 'Deferred', courses: { create: { courseId: item.id } } },
    });
    const users = await Promise.all(
      ['auto', 'self', 'approval'].map((id) => member(id)),
    );
    const policies = ['AUTO_ENROLL', 'SELF_ENROLL', 'APPROVAL_REQUIRED'];
    for (const [index, user] of users.entries())
      await assign({
        programId: plan.id,
        targetType: 'INDIVIDUAL',
        userIds: [user.id],
        policy: policies[index],
      });
    expect(await db.enrollment.count({ where: { courseId: item.id } })).toBe(0);
    await http('patch', '/admin/programs/' + plan.id, editor)
      .send({ status: 'PUBLISHED' })
      .expect(403);
    await http('patch', '/admin/programs/' + plan.id)
      .send({ status: 'PUBLISHED' })
      .expect(200);
    expect(
      await db.enrollment.findMany({ where: { courseId: item.id } }),
    ).toMatchObject([{ userId: users[0].id }]);
  });
  it('protects publication through both admin routes and accepts a live published program source', async () => {
    const item = await course();
    const unit = await db.orgUnit.create({
      data: { nameI18n: {}, code: 'late-unit' },
    });
    const plan = await db.learningProgram.create({
      data: {
        title: 'Existing',
        status: 'PUBLISHED',
        courses: { create: { courseId: item.id } },
      },
    });
    await assign({
      programId: plan.id,
      targetType: 'GROUP',
      orgUnitIds: [unit.id],
    });
    const employee = await member('mover');
    await http('patch', '/admin/users/' + employee.id)
      .send({ orgUnitId: unit.id })
      .expect(200);
    for (const suffix of ['', '/status'])
      await http('patch', '/admin/courses/' + item.id + suffix, editor)
        .send({ status: 'PUBLISHED' })
        .expect(403);
    expect(
      (await db.course.findUniqueOrThrow({ where: { id: item.id } })).status,
    ).toBe('DRAFT');
    await http('patch', '/courses/' + item.id)
      .send({ status: 'PUBLISHED' })
      .expect(200);
    expect(await entry(employee.id, item.id)).toMatchObject({
      status: 'ACTIVE',
    });
  });
  it('recovers a paged audience and keeps completed progress and current scope on repeat', async () => {
    const item = await course(true);
    const group = await role('recovery');
    const payload = {
      courseId: item.id,
      targetType: 'GROUP',
      roleIds: [group.id],
    };
    const rule = await assign(payload);
    await http('post', '/admin/course-assignments').send(payload).expect(409);
    const path = '/admin/course-assignments/' + rule.id + '/sync';
    await supertest(app.getHttpServer())
      .post(path)
      .set('Authorization', admin)
      .send({})
      .expect(403);
    await http('post', path, editor).send({}).expect(403);
    const privateItem = await course(true);
    const workspace = await db.organization.create({
      data: { name: 'Private' },
    });
    await db.course.update({
      where: { id: privateItem.id },
      data: { organizationId: workspace.id },
    });
    const outside = await db.courseAssignmentRule.create({
      data: {
        courseId: privateItem.id,
        createdById: authorId,
        targetType: 'INDIVIDUAL',
        userIds: [authorId],
      },
    });
    await http('post', '/admin/course-assignments/' + outside.id + '/sync')
      .send({})
      .expect(404);
    expect(await entry(authorId, privateItem.id)).toBeNull();
    const users = Array.from({ length: 102 }, (_, i) => ({
      id: randomUUID(),
      username: 'batch' + i,
      email: 'batch' + i + '@test.invalid',
      password: 'unused',
    }));
    await db.user.createMany({ data: users });
    await db.membership.createMany({
      data: users.map((u) => ({
        userId: u.id,
        role: 'learner',
        organizationId: 'default-academic',
      })),
    });
    await db.userRole.createMany({
      data: users.map((u) => ({ userId: u.id, roleId: group.id })),
    });
    users.sort((a, b) => (a.id < b.id ? -1 : 1));
    const sync = async (after?: string) =>
      (await http('post', path).send({ after }).expect(200)).body;
    const first = await sync();
    expect(first).toMatchObject({
      success: 100,
      skipped: 0,
      failed: 0,
      nextAfter: users[99].id,
    });
    await db.userRole.deleteMany({ where: { userId: users[101].id } });
    expect(await sync(first.nextAfter)).toMatchObject({
      success: 1,
      failed: 0,
      nextAfter: null,
    });
    expect(await entry(users[101].id, item.id)).toBeNull();
    const before = await db.enrollment.update({
      where: { userId_courseId: { userId: users[0].id, courseId: item.id } },
      data: { progress: 100 },
    });
    expect(await sync()).toMatchObject({ success: 0, skipped: 100, failed: 0 });
    expect(await entry(users[0].id, item.id)).toEqual(before);
    expect(
      await db.auditLog.count({
        where: {
          actorId: authorId,
          resourceId: rule.id,
          status: 'SUCCESS',
          action: 'COURSE_ASSIGNMENT.SYNC',
        },
      }),
    ).toBe(3);
    expect(
      await db.auditLog.count({
        where: {
          actorId: authorId,
          resourceId: rule.id,
          status: 'SUCCESS',
          action: 'COURSE_ASSIGNMENT.CREATE',
        },
      }),
    ).toBe(1);
  });
});
