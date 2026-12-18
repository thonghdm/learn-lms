import { lockTransactionKey } from '../src/prisma/transaction-lock';
import { ConflictException } from '@nestjs/common';
import { EnrollmentTargetsService } from '../src/admin/assignments/enrollment-targets.service';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { signSessionToken } from './test-auth-token';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import supertest from 'supertest';
import { AppModule } from '../src/app.module';
import { jwtConstants } from '../src/auth/constants';
import { PrismaService } from '../src/prisma/prisma.service';
import { createIsolatedPostgresTestDb, IsolatedPostgresTestDb } from './postgres-test-db';

const TEST_INTERNAL_API_KEY =
  process.env.INTERNAL_API_KEY?.trim() ||
  'fl16-e2e-internal-key-0123456789abcdef';

function request(server: any) {
  const client = supertest(server);
  return {
    get: (url: string) => client.get(url).set('x-internal-api-key', TEST_INTERNAL_API_KEY),
    post: (url: string) => client.post(url).set('x-internal-api-key', TEST_INTERNAL_API_KEY),
    put: (url: string) => client.put(url).set('x-internal-api-key', TEST_INTERNAL_API_KEY),
    patch: (url: string) => client.patch(url).set('x-internal-api-key', TEST_INTERNAL_API_KEY),
    delete: (url: string) => client.delete(url).set('x-internal-api-key', TEST_INTERNAL_API_KEY),
  };
}

describe('admin course management (e2e)', () => {
  let app: INestApplication;
  let db: PrismaService;
  let testDb: IsolatedPostgresTestDb | undefined;
  let adminId: string;
  let instructorId: string;
  let studentId: string;
  let adminToken: string;
  let studentToken: string;

  beforeAll(async () => {
    process.env.TRAINING_WORKER_ENABLED = 'false';
    process.env.EMAIL_ENABLED = 'false';
    process.env.INTERNAL_API_KEY = TEST_INTERNAL_API_KEY;
    testDb = createIsolatedPostgresTestDb('admin_courses');
    db = testDb.db;

    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(db)
      .compile();

    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    const password = await bcrypt.hash('password123', 4);
    const jwt = new JwtService({ secret: jwtConstants.secret });

    const admin = await db.user.create({
      data: {
        username: 'admin-e2e',
        email: 'admin-e2e@example.test',
        password,
        role: 'admin',
        memberships: { create: { organizationId: 'default-academic', role: 'admin' } },
      },
    });
    const instructor = await db.user.create({
      data: {
        username: 'instructor-e2e',
        email: 'instructor-e2e@example.test',
        password,
        role: 'instructor',
        memberships: { create: { organizationId: 'default-academic', role: 'instructor' } },
      },
    });
    const student = await db.user.create({
      data: {
        username: 'student-e2e',
        email: 'student-e2e@example.test',
        password,
        role: 'student',
        memberships: { create: { organizationId: 'default-academic', role: 'learner' } },
      },
    });

    const globalRole = await db.role.findFirstOrThrow({ where: { isSystemAdmin: true } });
    await db.userRole.create({ data: { userId: admin.id, roleId: globalRole.id } });
    adminId = admin.id;
    instructorId = instructor.id;
    studentId = student.id;
    adminToken = await signSessionToken(db, jwt, { sub: admin.id });
    studentToken = await signSessionToken(db, jwt, { sub: student.id });
  }, 30000);

  afterAll(async () => {
    await app?.close();
    await testDb?.cleanup();
  });

  it('rejects non-admin users from admin course endpoints', async () => {
    await request(app.getHttpServer())
      .get('/admin/courses?paginated=true')
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(403);
  });

  it('FL-04 isolates private links and duplicates only academic program configuration', async () => {
    const client = request(app.getHttpServer());
    const auth = `Bearer ${adminToken}`;
    const tenant = await db.organization.create({ data: { name: 'FL04 private', modules: '[]' } });
    const course = await db.course.create({
      data: { title: 'Private member', authorId: instructorId, organizationId: tenant.id, price: 0, description: '', status: 'PUBLISHED', isPublic: true },
    });
    const program = await db.learningProgram.create({
      data: { title: 'FL04 isolated', status: 'PUBLISHED', courses: { create: { courseId: course.id } } },
    });
    const path = `/admin/programs/${program.id}`;
    const ids = [program.id];
    try {
      await client.get(path).set('Authorization', `Bearer ${studentToken}`).expect(403);
      await client.get(`/learner/programs/${program.id}`).expect(200)
        .expect(({ body }) => expect(body.courses).toEqual([]));
      await client.get(path).set('Authorization', auth).expect(404);
      await client.get('/admin/programs?search=FL04%20isolated').set('Authorization', auth).expect(200)
        .expect(({ body }) => expect(body.items).toEqual([]));
      await client.post(path + '/duplicate').set('Authorization', auth).expect(404);
      await db.course.update({ where: { id: course.id }, data: { organizationId: 'default-academic' } });
      await db.enrollmentRequest.create({ data: { programId: program.id, userId: studentId } });
      const copy = await client.post(path + '/duplicate').set('Authorization', auth).expect(201);
      ids.push(copy.body.id);
      expect(copy.body).toMatchObject({ status: 'DRAFT', courses: [{ courseId: course.id }] });
      expect(await db.enrollmentRequest.count({ where: { programId: copy.body.id } })).toBe(0);
      await client.get(`/learner/programs/${copy.body.id}`).expect(404);
    } finally {
      await db.enrollmentRequest.deleteMany({ where: { programId: { in: ids } } });
      await db.learningProgram.deleteMany({ where: { id: { in: ids } } });
      await db.course.delete({ where: { id: course.id } });
      await db.organization.delete({ where: { id: tenant.id } });
    }
  });

  it('FL-04 requires program evidence for a shared pending course and preserves ACTIVE visibility', async () => {
    const client = request(app.getHttpServer());
    const auth = `Bearer ${studentToken}`;
    const { id: courseId } = await db.course.create({
      data: { title: 'Shared pending', authorId: instructorId, description: '', price: 0,
        status: 'PUBLISHED', isPublic: true, enrollmentMode: 'APPROVAL_REQUIRED' },
    });
    const programs = await Promise.all(['A', 'B'].map(suffix => db.learningProgram.create({
      data: { title: `Evidence04 ${suffix}`, status: 'PUBLISHED', enrollmentMode: 'APPROVAL_REQUIRED',
        courses: { create: { courseId } } },
    })));
    const ids = programs.map(({ id }) => id);
    const library = () => client.get('/learner/my-courses?kind=program&q=evidence04').set('Authorization', auth).expect(200);
    const count = async () => (await client.get('/learner/my-courses').set('Authorization', auth).expect(200)).body.counts.programsTotal;
    try {
      const baseline = await count();
      await client.post('/enrollments').set('Authorization', auth).send({ courseId }).expect(201);
      await db.enrollmentRequest.create({ data: { userId: adminId, programId: ids[1] } });
      expect((await library()).body.items).toEqual([]);
      expect(await count()).toBe(baseline);
      await db.enrollmentRequest.create({ data: { userId: studentId, programId: ids[0], status: 'APPROVED' } });
      expect((await library()).body.items).toMatchObject([{ programId: ids[0], waiting: 'APPROVAL' }]);
      expect(await count()).toBe(baseline + 1);
      await db.enrollment.create({ data: { userId: studentId, courseId } });
      const active = await library();
      expect(active.body.items.map((item: { programId: string }) => item.programId).sort()).toEqual([...ids].sort());
      expect(await count()).toBe(baseline + 2);
    } finally {
      await db.enrollmentRequest.deleteMany({ where: { OR: [{ courseId }, { programId: { in: ids } }] } });
      await db.enrollment.deleteMany({ where: { courseId } });
      await db.learningProgram.deleteMany({ where: { id: { in: ids } } });
      await db.course.delete({ where: { id: courseId } });
    }
  });

  it('FL-04 lists only matching pending programs and requires one elective when no target is configured', async () => {
    const client = request(app.getHttpServer());
    const auth = `Bearer ${studentToken}`;
    const course = await db.course.create({
      data: { title: 'Elective', authorId: instructorId, description: '', price: 0, status: 'PUBLISHED', isPublic: true },
    });
    const courseId = course.id;
    const userId = studentId;
    const programs = await Promise.all(['A', 'B', 'C'].map((suffix) => db.learningProgram.create({
      data: { title: `Waiting04 ${suffix}`, status: 'PUBLISHED', enrollmentMode: 'APPROVAL_REQUIRED',
        courses: { create: { courseId, isRequired: false } } },
    })));
    const ids = programs.map(({ id }) => id);
    const url = `/learner/programs/${ids[0]}`;
    try {
      await client.get(url).expect(200).expect(({ body }) => expect(body).toMatchObject({ completed: false, progress: 0 }));
      await client.post(url + '/enroll').set('Authorization', auth).expect(201);
      await db.courseAssignmentRule.createMany({
        data: [userId, adminId].map((id, index) => ({
          programId: ids[index + 1], targetType: 'INDIVIDUAL', userIds: [id], policy: 'AUTO_ENROLL',
        })),
      });
      const response = await client.get('/learner/my-courses?kind=program&q=waiting04').set('Authorization', auth).expect(200);
      expect(response.body.counts.ALL).toBe(2);
      expect(response.body.items).toEqual(expect.arrayContaining([
        expect.objectContaining({ programId: ids[0], waiting: 'APPROVAL', completed: false }),
        expect.objectContaining({ programId: ids[1], waiting: 'ASSIGNMENT', completed: false }),
      ]));
      expect(await db.enrollment.count({ where: { userId, courseId } })).toBe(0);
      await db.lesson.create({
        data: { courseId, title: 'Elective lesson', content: 'Elective content', order: 1 },
      });
      const electiveLesson = await db.lesson.findFirstOrThrow({ where: { courseId } });
      await db.videoProgress.create({
        data: { userId, courseId, lessonId: electiveLesson.id, completed: true },
      });
      await db.enrollment.create({ data: { userId, courseId, progress: 100 } });
      const active = await client.get('/learner/my-courses?kind=program&q=waiting04').set('Authorization', auth).expect(200);
      expect(active.body.items).toHaveLength(3);
      for (const item of active.body.items) {
        expect(item).toMatchObject({ waiting: null, progress: 100 });
      }
      await client.get(url).set('Authorization', auth).expect(200)
        .expect(({ body }) => expect(body).toMatchObject({ completed: true, progress: 100 }));
    } finally {
      await db.enrollmentRequest.deleteMany({ where: { programId: { in: ids } } });
      await db.courseAssignmentRule.deleteMany({ where: { programId: { in: ids } } });
      await db.learningProgram.deleteMany({ where: { id: { in: ids } } });
      await db.enrollment.deleteMany({ where: { courseId } });
      await db.course.deleteMany({ where: { id: courseId } });
    }
  });

  it('FL-04 shares active progress and isolates cancelled and internal rows', async () => {
    const client = request(app.getHttpServer());
    const auth = `Bearer ${studentToken}`;
    const course = await db.course.create({
      data: { title: 'FL04 shared', authorId: instructorId, description: '', price: 0, status: 'PUBLISHED', isPublic: true },
    });
    const programs = await Promise.all(['A', 'B'].map((suffix) => db.learningProgram.create({
      data: { title: `FL04 ${suffix}`, status: 'PUBLISHED', courses: { create: { courseId: course.id } } },
    })));
    const url = `/learner/programs/${programs[0].id}`;
    const library = '/learner/my-courses?q=fl04';
    const courseId = course.id;
    const userId = studentId;
    try {
      await client.get(library).expect(401);
      await client.get(library + '&kind=invalid').set('Authorization', auth).expect(400);
      await client.post('/enrollments').set('Authorization', auth).send({ courseId }).expect(201);
      const dueAt = new Date('2030-01-01');
      const original = await db.enrollment.update({
        where: { userId_courseId: { userId, courseId } }, data: { dueAt, progress: 42 },
      });
      await Promise.all(programs.map(({ id }) => client.post(`/learner/programs/${id}/enroll`).set('Authorization', auth).expect(201)));
      expect(await db.enrollment.findMany({ where: { userId, courseId } })).toMatchObject([{ id: original.id, progress: 42, dueAt }]);
      await client.get(library).set('Authorization', auth).expect(200)
        .expect(({ body }) => expect(body).toMatchObject({
          items: [{ courseId, progress: 42, mandatory: false, hasCertificate: false }],
          counts: { programsTotal: 2, coursesTotal: 1 },
        }));
      await db.courseAssignmentRule.create({
        data: { programId: programs[0].id, targetType: 'INDIVIDUAL', userIds: [userId], policy: 'AUTO_ENROLL' },
      });
      await client.get(library).set('Authorization', auth).expect(200)
        .expect(({ body }) => expect(body.items[0].mandatory).toBe(true));
      await db.courseAssignmentRule.deleteMany({ where: { programId: programs[0].id } });
      await client.get(library + '&kind=program&page=99').set('Authorization', auth).expect(200)
        .expect(({ body }) => expect(body).toMatchObject({ counts: { ALL: 2 }, pagination: { page: 1 } }));
      await db.lesson.create({
        data: { title: 'First', description: 'Private', content: 'Private', courseId, order: 1 },
      });
      const lesson = await db.lesson.findFirstOrThrow({ where: { courseId } });
      await db.videoProgress.create({ data: { userId, courseId, lessonId: lesson.id, completed: true } });
      await client.get(url).expect(200).expect(({ body }) => expect(body.courses[0].nextLessonId).toBeNull());
      await client.get(library + '&kind=program').set('Authorization', auth).expect(200)
        .expect(({ body }) => expect(body.items).toMatchObject([{ progress: 100 }, { progress: 100 }]));
      await db.course.update({ where: { id: courseId }, data: { isPublic: false } });
      await client.get(url).expect(200).expect(({ body }) => expect(body.courses).toEqual([]));
      await client.get(url).set('Authorization', auth).expect(200)
        .expect(({ body }) => expect(body.courses[0]).toMatchObject({ enrolled: true, completed: true }));
      await db.course.update({ where: { id: courseId }, data: { isPublic: true } });
      await db.enrollment.update({ where: { id: original.id }, data: { status: 'CANCELLED' } });
      await client.get(url).set('Authorization', auth).expect(200)
        .expect(({ body }) => expect(body).toMatchObject({ completed: false, progress: 0, enrolledCourseCount: 0 }));
      await client.post(url + '/enroll').set('Authorization', auth).expect(201);
      await client.get(url).set('Authorization', auth).expect(200)
        .expect(({ body }) => expect(body).toMatchObject({ completed: true, progress: 100 }));
      await db.learningProgram.update({ where: { id: programs[0].id }, data: { status: 'ARCHIVED' } });
      await client.get(url).set('Authorization', auth).expect(404);
    } finally {
      await db.courseAssignmentRule.deleteMany({ where: { programId: programs[0].id } });
      await db.learningProgram.deleteMany({ where: { id: { in: programs.map(({ id }) => id) } } });
      await db.videoProgress.deleteMany({ where: { courseId } });
      await db.enrollment.deleteMany({ where: { courseId } });
      await db.lesson.deleteMany({ where: { courseId } });
      await db.course.delete({ where: { id: courseId } });
    }
  });
  it('keeps one FL-03 public enrollment on concurrent submissions', async () => {
    const { id: courseId } = await db.course.create({
      data: { title: 'FL-03 public', authorId: instructorId, description: '', price: 0, status: 'PUBLISHED', isPublic: true },
    });
    try {
      const register = () => request(app.getHttpServer()).post('/enrollments')
        .set('Authorization', `Bearer ${studentToken}`).send({ courseId });
      const results = await Promise.all([register(), register(), register()]);
      expect(results.map(r => r.status).sort()).toEqual([201, 409, 409]);
      const created = results.find(r => r.status === 201)!.body;
      expect(created.course).toEqual({ id: courseId, title: 'FL-03 public' });
      await db.enrollment.update({ where: { id: created.id }, data: { progress: 75 } });
      await register().expect(409);
      expect(await db.enrollment.findMany({ where: { courseId } })).toMatchObject([{ id: created.id, progress: 75 }]);
    } finally {
      await db.enrollment.deleteMany({ where: { courseId } });
      await db.course.deleteMany({ where: { id: courseId } });
    }
  });

  it('rejects FL-03 empty program registration and stale approval', async () => {
    const client = request(app.getHttpServer());
    const learner = `Bearer ${studentToken}`;
    const program = await db.learningProgram.create({ data: { title: 'Empty', status: 'PUBLISHED' } });
    const url = `/learner/programs/${program.id}`;
    try {
      await client.post(`${url}/enroll`).set('Authorization', learner).expect(409);
      await db.learningProgram.update({ where: { id: program.id }, data: { enrollmentMode: 'APPROVAL_REQUIRED' } });
      await client.post(`${url}/enroll`).set('Authorization', learner).expect(409);
      const pending = await db.enrollmentRequest.create({ data: { userId: studentId, programId: program.id } });
      await client.post(`/admin/enrollment-requests/${pending.id}/approve`).set('Authorization', `Bearer ${adminToken}`).send({}).expect(409);
      const detail = await client.get(url).set('Authorization', learner).expect(200);
      expect(detail.body).toMatchObject({ enrolled: false, courseCount: 0, requestStatus: 'PENDING', completion: { completed: false } });
    } finally {
      await db.enrollmentRequest.deleteMany({ where: { programId: program.id } });
      await db.learningProgram.deleteMany({ where: { id: program.id } });
    }
  });

  it('preserves FL-03 history and reapplies the current policy on reactivation', async () => {
    const client = request(app.getHttpServer());
    const auth = `Bearer ${studentToken}`;
    const { id: courseId } = await db.course.create({
      data: { title: 'Lifecycle', authorId: instructorId, description: '', price: 0, status: 'PUBLISHED', isPublic: true },
    });
    const lesson = await db.lesson.create({ data: { title: 'History', courseId, order: 1, content: 'Private' } });
    const entry = await db.enrollment.create({ data: { courseId, userId: studentId, progress: 57 } });
    const cancel = () => client.delete(`/enrollments/${courseId}`).set('Authorization', auth);
    const join = () => client.post('/enrollments').set('Authorization', auth).send({ courseId });
    const check = async (status: string) => expect(await db.enrollment.findUnique({ where: { id: entry.id } }))
      .toMatchObject({ status, progress: 57 });
    const assessment = await db.assessment.create({ data: {
      title: 'Independent attempt', status: 'PUBLISHED',
      courseLinks: { create: { courseId, placement: 'PRE_COURSE' } },
      attempts: { create: { userId: studentId, answersJson: {}, score: 1, maxScore: 1, passed: true } },
    } });
    try {
      await cancel().expect(200);
      await check('CANCELLED');
      expect(await db.assessmentAttempt.count({ where: { assessmentId: assessment.id, userId: studentId } })).toBe(1);
      await client.get(`/courses/${courseId}`).set('Authorization', auth).expect(200)
        .expect(({ body }) => expect(body._count.enrollments).toBe(0));
      await cancel().expect(404);
      const results = await Promise.all([join(), join()]);
      expect(results.map(r => r.status).sort()).toEqual([201, 409]);
      await check('ACTIVE');
      await cancel().expect(200);
      await db.course.update({ where: { id: courseId }, data: { enrollmentMode: 'ASSIGNED_ONLY' } });
      await join().expect(403);
      await db.course.update({ where: { id: courseId }, data: { enrollmentMode: 'APPROVAL_REQUIRED' } });
      await join().expect(201);
      await check('CANCELLED');
      const pending = await db.enrollmentRequest.findFirstOrThrow({ where: { courseId, status: 'PENDING' } });
      await client.post(`/admin/enrollment-requests/${pending.id}/approve`).set('Authorization', `Bearer ${adminToken}`).send({}).expect(201);
      await check('ACTIVE');
      await db.course.update({ where: { id: courseId }, data: { isPublic: false } });
      for (const url of [`/courses/${courseId}`, `/lessons/${lesson.id}`]) {
        await client.get(url).expect(404);
        await client.get(url).set('Authorization', auth).expect(200);
      }
      await join().expect(404);
      const membership = { organizationId_userId: { organizationId: 'default-academic', userId: studentId } };
      await db.membership.update({ where: membership, data: { active: false } });
      try {
        await client.get(`/courses/${courseId}`).set('Authorization', auth).expect(404);
        await client.get(`/lessons/${lesson.id}`).set('Authorization', auth).expect(404);
      } finally {
        await db.membership.update({ where: membership, data: { active: true } });
      }
      await db.videoProgress.create({ data: { userId: studentId, courseId, lessonId: lesson.id, completed: true } });
      await cancel().expect(409);
      await check('ACTIVE');
      const certificate = await db.certificate.create({ data: {
        userId: studentId, courseId, courseTitle: 'Lifecycle', organizationId: 'default-academic', issuedAt: new Date(),
      } });
      await db.lesson.create({ data: { courseId, title: 'Added later', order: 2 } });
      await cancel().expect(409);
      expect(await db.certificate.findUnique({ where: { id: certificate.id } })).toEqual(certificate);
    } finally {
      await db.certificate.deleteMany({ where: { courseId } });
      await db.assessmentAttempt.deleteMany({ where: { assessmentId: assessment.id } });
      await db.assessment.deleteMany({ where: { id: assessment.id } });
      await db.enrollmentRequest.deleteMany({ where: { courseId } });
      await db.course.deleteMany({ where: { id: courseId } });
    }
  });

  it('serializes FL-03 reviews, checks the actor and revalidates course state', async () => {
    const client = request(app.getHttpServer());
    const learner = `Bearer ${studentToken}`;
    const admin = `Bearer ${adminToken}`;
    const createdCourseIds: string[] = [];
    try {
      for (const pair of [['approve', 'approve'], ['reject', 'reject'], ['approve', 'reject'], ['reject', 'approve']]) {
        const { id: courseId } = await db.course.create({
          data: { title: 'FL-03', authorId: instructorId, description: '', price: 0, status: 'PUBLISHED', isPublic: true, enrollmentMode: 'APPROVAL_REQUIRED' },
        });
        createdCourseIds.push(courseId);
        const lesson = await db.lesson.create({
          data: { courseId, title: 'FL-03 lesson', description: '', content: 'Restricted', order: 1 },
        });
        const readLesson = () => client.get(`/lessons/${lesson.id}`).set('Authorization', learner);
        const status = () => client.get(`/enrollments/${courseId}/status`).set('Authorization', learner).expect(200);
        await client.post('/enrollments').set('Authorization', learner).send({ courseId, userId: adminId }).expect(201);
        expect((await status()).body).toMatchObject({ isEnrolled: false, requestStatus: 'PENDING' });
        await readLesson().expect(403);
        const { id } = await db.enrollmentRequest.findFirstOrThrow({ where: { courseId, userId: studentId } });
        const review = (action: string, token = admin) =>
          client.post(`/admin/enrollment-requests/${id}/${action}`).set('Authorization', token).send({ reviewNote: action });
        await review('reject', learner).expect(403);
        for (const state of ['DRAFT', 'ARCHIVED'] as const) {
          await db.course.update({ where: { id: courseId }, data: { status: state, isPublic: false } });
          await review('approve').expect(404);
        }
        await db.course.update({ where: { id: courseId }, data: { status: 'PUBLISHED', isPublic: false } });
        await review('approve').expect(404);
        await db.course.update({ where: { id: courseId }, data: { isPublic: true } });
        const failure = jest.spyOn(EnrollmentTargetsService.prototype, 'enroll')
          .mockRejectedValueOnce(new ConflictException('Simulated grant failure'));
        try {
          await review('approve').expect(409);
          expect(failure).toHaveBeenCalledTimes(1);
          expect((await status()).body).toMatchObject({ isEnrolled: false, requestStatus: 'PENDING' });
        } finally {
          failure.mockRestore();
        }
        const results = await Promise.all(pair.map(action => review(action)));
        expect(results.map(r => r.status).sort()).toEqual([201, 409]);
        const winner = pair[results.findIndex(r => r.status === 201)];
        const approved = winner === 'approve';
        expect(await db.enrollmentRequest.findUnique({ where: { id } })).toMatchObject({
          status: approved ? 'APPROVED' : 'REJECTED', reviewedById: adminId, reviewNote: winner,
        });
        expect((await status()).body.isEnrolled).toBe(approved);
        await client.delete(`/enrollments/${courseId}`).set('Authorization', admin).expect(404);
        await readLesson().expect(approved ? 200 : 403);
        if (approved) {
          await client.put('/progress/video').set('Authorization', learner)
            .send({ courseId, lessonId: lesson.id, watchTime: 1 }).expect(200);
          await client.delete(`/enrollments/${courseId}`).set('Authorization', learner).expect(200);
          expect((await status()).body.isEnrolled).toBe(false);
          await readLesson().expect(403);
          expect(await db.videoProgress.count({ where: { courseId, userId: studentId } })).toBe(1);
        }
        await client.delete(`/enrollments/${courseId}`).set('Authorization', learner).expect(404);
      }
    } finally {
      await db.enrollmentRequest.deleteMany({ where: { courseId: { in: createdCourseIds } } });
      await db.course.deleteMany({ where: { id: { in: createdCourseIds } } });
    }
  });

  it('applies each course policy to program registration and approval while keeping authorized assignment separate', async () => {
    const client = request(app.getHttpServer());
    const learner = `Bearer ${studentToken}`;
    const admin = `Bearer ${adminToken}`;
    const course = (title: string, enrollmentMode: 'PUBLIC' | 'APPROVAL_REQUIRED' | 'ASSIGNED_ONLY', draft = false) =>
      db.course.create({ data: {
        title, enrollmentMode, description: '', price: 0, authorId: instructorId,
        status: draft ? 'DRAFT' : 'PUBLISHED', isPublic: !draft,
      } });
    const [publicCourse, approvalCourse, assignedCourse, draftCourse] = await Promise.all([
      course('Program public course', 'PUBLIC'),
      course('Program approval course', 'APPROVAL_REQUIRED'),
      course('Program assigned course', 'ASSIGNED_ONLY'),
      course('Program draft course', 'PUBLIC', true),
    ]);
    const courseIds = [publicCourse.id, approvalCourse.id, assignedCourse.id, draftCourse.id];
    const programs = await Promise.all((['PUBLIC', 'APPROVAL_REQUIRED'] as const).map((enrollmentMode) =>
      db.learningProgram.create({ data: {
        title: `Policy fixture ${enrollmentMode}`, status: 'PUBLISHED', enrollmentMode,
        courses: { create: courseIds.map((courseId, order) => ({ courseId, order })) },
      } }),
    ));
    const [openProgram, approvalProgram] = programs;
    const programIds = programs.map(({ id }) => id);
    const reviewRole = await db.role.create({
      data: { code: 'program-review-only-fixture', nameI18n: { en: 'Review only' }, level: 10, permissions: { dashboard: { view: true }, course_assignment: { view: true, update: true } } },
    });
    const reviewer = await db.user.create({
      data: {
        username: 'program-review-only-fixture', email: 'review-only@example.test',
        password: 'unused', canAccessConsole: true,
        memberships: { create: { organizationId: 'default-academic' } },
        userRoles: { create: { roleId: reviewRole.id } },
      },
    });
    const reviewToken = `Bearer ${await signSessionToken(db, new JwtService({ secret: jwtConstants.secret }), { sub: reviewer.id })}`;
    const freshLearner = await db.user.create({
      data: { username: 'fresh-program-learner', email: 'fresh-program@example.test', password: 'unused' },
    });
    const freshToken = `Bearer ${await signSessionToken(db, new JwtService({ secret: jwtConstants.secret }), { sub: freshLearner.id })}`;
    const programEnroll = (programId: string) => client.post(`/learner/programs/${programId}/enroll`).set('Authorization', learner);
    const enrollments = (userId = studentId) => db.enrollment.findMany({ where: { userId, courseId: { in: courseIds } } });
    const requests = () => db.enrollmentRequest.findMany({ where: { userId: studentId, courseId: { in: courseIds } } });
    const approve = (id: string, token = admin) => client.post(`/admin/enrollment-requests/${id}/approve`).set('Authorization', token).send({});
    try {
      await programEnroll(approvalProgram.id).expect(201).expect(({ body }) => expect(body.status).toBe('PENDING'));
      expect(await enrollments()).toHaveLength(0);
      expect(await requests()).toHaveLength(0);
      const programRequest = await db.enrollmentRequest.findFirstOrThrow({ where: { programId: approvalProgram.id, userId: studentId } });
      const dueAt = new Date(Date.now() + 86_400_000).toISOString();
      const schedule = await client.post('/admin/course-assignments').set('Authorization', admin)
        .send({ programId: approvalProgram.id, targetType: 'INDIVIDUAL', userIds: [studentId], policy: 'SELF_ENROLL', dueAt })
        .expect(201);
      const existing = await db.enrollment.create({ data: { userId: studentId, courseId: publicCourse.id, progress: 75 } });
      await approve(programRequest.id, learner).expect(403);
      await db.role.update({ where: { id: reviewRole.id }, data: { permissions: {} } });
      await approve(programRequest.id, reviewToken).expect(403);
      await db.role.update({ where: { id: reviewRole.id }, data: { permissions: { dashboard: { view: true }, course_assignment: { view: true, update: true } } } });
      await approve(programRequest.id, reviewToken).expect(403);
      const root = await db.orgUnit.create({ data: { code: 'FL03-A', nameI18n: {}, managerUserId: reviewer.id } });
      const child = await db.orgUnit.create({ data: { code: 'FL03-A1', nameI18n: {}, parentId: root.id } });
      const outside = await db.orgUnit.create({ data: { code: 'FL03-B', nameI18n: {} } });
      await db.user.update({ where: { id: studentId }, data: { orgUnitId: child.id } });
      await db.user.update({ where: { id: instructorId }, data: { orgUnitId: outside.id } });
      const other = await db.enrollmentRequest.create({ data: { userId: instructorId, programId: approvalProgram.id } });
      const list = (token: string) => client.get('/admin/enrollment-requests?status=PENDING&search=Policy').set('Authorization', token).expect(200);
      expect((await list(reviewToken)).body).toMatchObject({ items: [{ id: programRequest.id }], pagination: { total: 1 } });
      expect((await list(admin)).body.pagination.total).toBe(2);
      const alertCount = async (token: string) => (await client.get('/admin/overview/summary')
        .set('Authorization', token).expect(200)).body.actionAlerts.pendingEnrollments;
      expect(await alertCount(admin)).toBe((await client.get('/admin/enrollment-requests?status=PENDING')
        .set('Authorization', admin).expect(200)).body.pagination.total);
      expect(await alertCount(reviewToken)).toBe((await client.get('/admin/enrollment-requests?status=PENDING')
        .set('Authorization', reviewToken).expect(200)).body.pagination.total);
      await approve(other.id, reviewToken).expect(404);
      await client.post(`/admin/enrollment-requests/${other.id}/reject`).set('Authorization', reviewToken).send({}).expect(404);
      await client.post(`/admin/enrollment-requests/${other.id}/reject`).set('Authorization', admin).send({}).expect(201);
      await db.user.update({ where: { id: studentId }, data: { orgUnitId: outside.id } });
      await approve(programRequest.id, reviewToken).expect(404);
      await db.user.update({ where: { id: studentId }, data: { orgUnitId: child.id } });
      await approve(programRequest.id, reviewToken).expect(201);
      const [publicEnrollment] = await enrollments();
      expect(publicEnrollment).toMatchObject({
        id: existing.id, progress: 75, dueAt: new Date(dueAt), assignmentRuleId: schedule.body.rule.id,
      });
      expect((await enrollments()).map(({ courseId }) => courseId)).toEqual([publicCourse.id]);
      expect(await requests()).toMatchObject([{ courseId: approvalCourse.id, status: 'PENDING' }]);
      const detail = await client.get(`/learner/programs/${approvalProgram.id}`).set('Authorization', learner).expect(200);
      expect(detail.body).toMatchObject({ enrolled: false, partiallyEnrolled: true, requestStatus: 'APPROVED' });
      expect(detail.body.courses).toEqual(expect.arrayContaining([
        expect.objectContaining({ courseId: approvalCourse.id, enrollmentMode: 'APPROVAL_REQUIRED', enrolled: false, pendingApproval: true }),
        expect.objectContaining({ courseId: assignedCourse.id, enrollmentMode: 'ASSIGNED_ONLY', enrolled: false }),
      ]));

      await Promise.all([
        programEnroll(openProgram.id).expect(201),
        programEnroll(openProgram.id).expect(201),
        client.post('/enrollments').set('Authorization', learner).send({ courseId: approvalCourse.id }).expect(201),
      ]);
      await client.post(`/learner/programs/${openProgram.id}/enroll`).set('Authorization', freshToken).expect(403);
      await db.membership.create({ data: { organizationId: 'default-academic', userId: freshLearner.id, role: 'learner' } });
      const freshResponse = await client.post(`/learner/programs/${openProgram.id}/enroll`).set('Authorization', freshToken).expect(201);
      expect(freshResponse.body).toMatchObject({ totalCourses: 3, enrolledCourseCount: 1 });
      expect((await enrollments(freshLearner.id)).map(({ courseId }) => courseId)).toEqual([publicCourse.id]);
      expect(await enrollments()).toMatchObject([{ id: publicEnrollment.id, courseId: publicCourse.id, progress: 75 }]);
      const childRequests = await requests();
      expect(childRequests).toHaveLength(1);
      await approve(childRequests[0].id).expect(201);
      await programEnroll(approvalProgram.id).expect(201);
      expect((await enrollments()).map(({ courseId }) => courseId).sort()).toEqual([publicCourse.id, approvalCourse.id].sort());
      expect(await db.enrollmentRequest.count({ where: { programId: approvalProgram.id, userId: studentId } })).toBe(1);

      await client.delete(`/enrollments/${publicCourse.id}`).set('Authorization', learner).expect(200);
      await client.delete(`/enrollments/${approvalCourse.id}`).set('Authorization', learner).expect(200);
      await programEnroll(openProgram.id).expect(201);
      expect(await enrollments()).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: publicEnrollment.id, status: 'ACTIVE', progress: 75 }),
        expect.objectContaining({ courseId: approvalCourse.id, status: 'CANCELLED' }),
      ]));
      expect((await requests()).filter(r => r.status === 'PENDING')).toHaveLength(1);
      const staleRequest = await db.enrollmentRequest.create({ data: { userId: studentId, courseId: assignedCourse.id } });
      await approve(staleRequest.id).expect(403);
      await client.post('/enrollments').set('Authorization', learner).send({ courseId: assignedCourse.id }).expect(403);
      const assignment = { programId: openProgram.id, targetType: 'INDIVIDUAL', userIds: [studentId], policy: 'AUTO_ENROLL' };
      await client.post('/admin/course-assignments').set('Authorization', learner).send(assignment).expect(403);
      await client.post('/admin/course-assignments').set('Authorization', reviewToken).send(assignment).expect(403);
      await client.post('/admin/course-assignments').set('Authorization', admin).send(assignment).expect(201);
      await client.delete(`/enrollments/${assignedCourse.id}`).set('Authorization', learner).expect(409);
      await db.courseAssignmentRule.create({ data: {
        courseId: publicCourse.id, policy: 'AUTO_ENROLL', targetType: 'GROUP', orgUnitIds: [root.id],
      } });
      const beforeEdit = await db.enrollment.findMany({
        where: { userId: studentId, courseId: { in: courseIds } }, orderBy: { id: 'asc' },
      });
      expect(beforeEdit).toHaveLength(4);
      expect(beforeEdit.find(row => row.courseId === draftCourse.id)).toMatchObject({ status: 'ACTIVE' });
      await client.get(`/courses/${draftCourse.id}`).set('Authorization', learner).expect(404);
      await db.learningProgram.update({ where: { id: openProgram.id }, data: { staged: true } });
      const staged = await client.get(`/learner/programs/${openProgram.id}`).set('Authorization', learner).expect(200);
      expect(staged.body.courses).toHaveLength(3);
      expect(staged.body.enrolledCourseCount).toBe(3);
      expect(staged.body.courses[2]).toMatchObject({ enrolled: true, locked: true, nextLessonId: null });
      await db.learningProgramCourse.deleteMany({ where: { programId: openProgram.id, courseId: { in: [publicCourse.id, approvalCourse.id] } } });
      const edited = await client.get(`/learner/programs/${openProgram.id}`).set('Authorization', learner).expect(200);
      expect(edited.body.courses).toMatchObject([{ courseId: assignedCourse.id, locked: false }]);
      expect(await db.enrollment.findMany({
        where: { userId: studentId, courseId: { in: courseIds } }, orderBy: { id: 'asc' },
      })).toEqual(beforeEdit);
      expect(await db.enrollment.count({
        where: { userId: studentId, courseId: { in: courseIds }, status: 'ACTIVE', course: { status: 'PUBLISHED' } },
      })).toBe(3);
      await db.courseAssignmentRule.deleteMany({ where: { programId: openProgram.id } });
      await client.delete(`/enrollments/${publicCourse.id}`).set('Authorization', learner).expect(409);
      const afterAssignment = await enrollments();
      expect(afterAssignment.find(({ courseId }) => courseId === assignedCourse.id)).toBeDefined();
      expect(afterAssignment.find(({ courseId }) => courseId === publicCourse.id)).toMatchObject({ id: publicEnrollment.id, progress: 75 });
    } finally {
      await db.enrollmentRequest.deleteMany({ where: { OR: [{ courseId: { in: courseIds } }, { programId: { in: programIds } }] } });
      await db.courseAssignmentRule.deleteMany({ where: { OR: [{ courseId: { in: courseIds } }, { programId: { in: programIds } }] } });
      await db.learningProgram.deleteMany({ where: { id: { in: programIds } } });
      await db.course.deleteMany({ where: { id: { in: courseIds } } });
      await db.user.updateMany({ where: { id: { in: [studentId, instructorId] } }, data: { orgUnitId: null } });
      await db.orgUnit.deleteMany({ where: { code: 'FL03-A1' } });
      await db.orgUnit.deleteMany({ where: { code: { in: ['FL03-A', 'FL03-B'] } } });
      await db.user.delete({ where: { id: reviewer.id } });
      await db.user.delete({ where: { id: freshLearner.id } });
      await db.role.delete({ where: { id: reviewRole.id } });
    }
  });

  it('bounds the Study Coach upstream request and returns 504 on timeout', async () => {
    const previousKey = process.env.OPENROUTER_API_KEY;
    process.env.OPENROUTER_API_KEY = 'fixture-only';
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    const timeoutSpy = jest.spyOn(AbortSignal, 'timeout').mockImplementation(() => timeout(10));
    const upstream = jest.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      const signal = init?.signal;
      if (!signal) throw new Error('Expected a provider deadline');
      return new Promise<Response>((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      });
    });
    try {
      await request(app.getHttpServer()).post('/ai/study-coach')
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ prompt: 'Plan practice' })
        .expect(504);
      expect(timeoutSpy).toHaveBeenCalledWith(30_000);
      expect(upstream).toHaveBeenCalledTimes(1);
    } finally {
      timeoutSpy.mockRestore();
      upstream.mockRestore();
      if (previousKey === undefined) delete process.env.OPENROUTER_API_KEY;
      else process.env.OPENROUTER_API_KEY = previousKey;
    }
  });

  it('persists profile names for the caller only and maps simultaneous signup conflicts', async () => {
    const prevRegistration = process.env.PUBLIC_REGISTRATION_ENABLED;
    process.env.PUBLIC_REGISTRATION_ENABLED = 'true';
    try {
      const input = { username: 'register-race', email: 'register-race@example.test', password: 'fixture-password' };
      const client = request(app.getHttpServer());
      const results = await Promise.all([client.post('/auth/register').send(input), client.post('/auth/register').send(input)]);
      expect(results.map(({ status }) => status).sort()).toEqual([201, 409]);
      expect(results.find(({ status }) => status === 409)?.body.message).toBe('Username or email already exists');

      await client.put('/users/profile')
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ firstName: '  Learner  ', lastName: 'Example', id: adminId, email: 'changed@example.test', role: 'admin' })
        .expect(200);
      const profile = await client.get('/users/profile').set('Authorization', `Bearer ${studentToken}`).expect(200);
      expect(profile.body).toMatchObject({
        id: studentId, firstName: 'Learner', lastName: 'Example', role: 'student', email: 'student-e2e@example.test',
      });
      expect(await db.user.findUnique({ where: { id: adminId }, select: { firstName: true } }))
        .toEqual({ firstName: null });
      await client.put('/users/profile').send({ firstName: 'Anonymous' }).expect(401);
    } finally {
      if (prevRegistration === undefined) {
        delete process.env.PUBLIC_REGISTRATION_ENABLED;
      } else {
        process.env.PUBLIC_REGISTRATION_ENABLED = prevRegistration;
      }
    }
  });

  it('deduplicates concurrent approval requests for courses and programs', async () => {
    const course = await db.course.create({
      data: { title: 'Approval needed', description: '', price: 0, authorId: instructorId, status: 'PUBLISHED', isPublic: true, enrollmentMode: 'APPROVAL_REQUIRED' },
    });
    const program = await db.learningProgram.create({
      data: { title: 'Approval program', courses: { create: { courseId: course.id } }, status: 'PUBLISHED', enrollmentMode: 'APPROVAL_REQUIRED' },
    });
    const client = request(app.getHttpServer());
    const auth = `Bearer ${studentToken}`;
    try {
      await Promise.all(Array.from({ length: 4 }, () => client.post('/enrollments').set('Authorization', auth).send({ courseId: course.id }).expect(201)));
      await Promise.all(Array.from({ length: 4 }, () => client.post(`/learner/programs/${program.id}/enroll`).set('Authorization', auth).expect(201)));
      const rows = await db.enrollmentRequest.findMany({
        where: { userId: studentId, status: 'PENDING', OR: [{ courseId: course.id }, { programId: program.id }] },
      });
      expect(rows.filter(({ courseId }) => courseId === course.id)).toHaveLength(1);
      expect(rows.filter(({ programId }) => programId === program.id)).toHaveLength(1);
    } finally {
      await db.enrollmentRequest.deleteMany({ where: { OR: [{ courseId: course.id }, { programId: program.id }] } });
      await db.learningProgram.delete({ where: { id: program.id } });
      await db.course.delete({ where: { id: course.id } });
    }
  });

  it('pages searched catalog rows in PostgreSQL and includes only the caller’s lesson progress', async () => {
    const [course, assignedOnly] = await Promise.all(
      [false, true].map((assigned) => db.course.create({
        data: {
          title: assigned ? 'Hidden batch fixture' : 'Visible batch fixture',
          description: '<p>Catalog</p> <strong>probe</strong>',
          price: 0,
          authorId: instructorId,
          status: 'PUBLISHED',
          isPublic: true,
          enrollmentMode: assigned ? 'ASSIGNED_ONLY' : 'PUBLIC',
        },
      })),
    );
    const program = await db.learningProgram.create({
      data: {
        title: 'Catalog probe program', status: 'PUBLISHED',
        courses: { create: { courseId: course.id } },
      },
    });
    const client = request(app.getHttpServer());
    const auth = `Bearer ${studentToken}`;
    try {
      await client.post('/admin/lessons').set('Authorization', `Bearer ${adminToken}`)
        .send({ title: 'UUID lesson', description: 'Content submitted from legacy form', courseId: course.id })
        .expect(201);
      const lesson = await db.lesson.findFirstOrThrow({ where: { courseId: course.id } });
      expect(lesson.content).toBe('Content submitted from legacy form');
      await client.patch(`/admin/lessons/${lesson.id}`).set('Authorization', `Bearer ${adminToken}`)
        .send({ title: 'Updated UUID lesson', content: 'Updated content', videoUrl: null }).expect(200);
      await db.enrollment.create({ data: { userId: studentId, courseId: course.id } });
      await db.videoProgress.createMany({
        data: [studentId, adminId].map((userId) => ({ userId, courseId: course.id, lessonId: lesson.id, completed: true })),
      });
      const myCourses = await client.get('/enrollments/my-courses').set('Authorization', auth).expect(200);
      expect(myCourses.body.find((item: { courseId: string }) => item.courseId === course.id))
        .toMatchObject({ completedLessonCount: 1, course: { lessons: [{ id: lesson.id }] } });

      const url = '/learner/catalog?q=catalog%20probe&pageSize=1';
      const first = await client.get(url).expect(200);
      expect(first.body.counts).toEqual({ all: 2, course: 1, program: 1, enrolled: 0, available: 2 });
      expect(first.body.items.map(({ id }: { id: string }) => id)).toEqual([program.id]);
      const last = await client.get(`${url}&page=999&enrollment=enrolled`).set('Authorization', auth).expect(200);
      expect(last.body.pagination).toEqual({ page: 2, pageSize: 1, total: 2, totalPages: 2 });
      expect(last.body.items.map(({ id }: { id: string }) => id)).toEqual([course.id]);
    } finally {
      await db.learningProgram.delete({ where: { id: program.id } });
      await db.course.deleteMany({ where: { id: { in: [course.id, assignedOnly.id] } } });
    }
  });

  it('preserves enrollments and synchronizes publication through legacy course mutations', async () => {
    const course = await db.course.create({
      data: { title: 'Legacy lifecycle', description: '', price: 0, authorId: instructorId, status: 'PUBLISHED', isPublic: true },
    });
    const enrollment = await db.enrollment.create({ data: { userId: studentId, courseId: course.id } });
    const lesson = await db.lesson.create({ data: { title: 'Lifecycle progress', courseId: course.id, order: 1 } });
    const progress = await db.videoProgress.create({
      data: { userId: studentId, courseId: course.id, lessonId: lesson.id, completed: true },
    });
    try {
      for (const prefix of ['/courses', '/admin/courses']) {
        await request(app.getHttpServer())
          .delete(`${prefix}/${course.id}`)
          .set('Authorization', `Bearer ${adminToken}`)
          .expect(409);
      }
      expect(await db.enrollment.findUnique({ where: { id: enrollment.id } })).not.toBeNull();
      expect(await db.videoProgress.findUnique({ where: { id: progress.id } })).not.toBeNull();

      await request(app.getHttpServer())
        .patch(`/courses/${course.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'ARCHIVED' })
        .expect(200);
      expect(await db.course.findUnique({ where: { id: course.id } })).toMatchObject({
        status: 'ARCHIVED',
        isPublic: false,
      });
      const catalog = await request(app.getHttpServer()).get('/courses').expect(200);
      expect(catalog.body).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: course.id })]));
    } finally {
      await db.course.deleteMany({ where: { id: course.id } });
    }
  });

  it('scopes assessment results, exports and grants to managed descendants', async () => {
    const exam = await db.assessment.create({ data: { title: 'Scope', status: 'PUBLISHED', allowRetake: false } });
    const role = await db.role.create({ data: {
      code: 'exam-reviewer', level: 8, nameI18n: {},
      permissions: { quiz: { view: true, update: true }, dashboard: { view: true } },
    } });
    await db.user.update({ where: { id: instructorId }, data: {
      canAccessConsole: true, userRoles: { create: { roleId: role.id } },
    } });
    const jwt = new JwtService({ secret: jwtConstants.secret });
    const token = await signSessionToken(db, jwt, { sub: instructorId });
    const auth = `Bearer ${token}`;
    const api = request(app.getHttpServer());
    const path = `/admin/assessments/${exam.id}`;
    const report = '/admin/overview/reports/assessments';
    const list = () => api.get(path + '/attempts').set('Authorization', auth);
    const grant = (userId: string) => api.post(path + '/attempt-grants').set('Authorization', auth)
      .send({ userId, additionalAttempts: 1, reason: 'Scope test' });
    const root = await db.orgUnit.create({ data: { code: 'exam-root', nameI18n: {} } });
    const child = await db.orgUnit.create({ data: { parentId: root.id, code: 'exam-child', nameI18n: {} } });
    try {
      await db.user.update({ where: { id: studentId }, data: { orgUnitId: child.id } });
      await db.assessmentAttempt.createMany({ data: [studentId, adminId].map(userId => ({
        assessmentId: exam.id, userId, answersJson: {}, score: 0, maxScore: 1, passed: false,
      })) });
      await list().expect(403);
      await grant(studentId).expect(403);
      await api.get(report + '/export.csv').set('Authorization', auth).expect(403);
      await db.orgUnit.update({ where: { id: root.id }, data: { managerUserId: instructorId } });
      expect((await list().expect(200)).body.items.map(item => item.userId)).toEqual([studentId]);
      const csv = await api.get(report + '/export.csv').set('Authorization', auth).expect(200);
      expect(csv.text).toContain(studentId);
      expect(csv.text).not.toContain(adminId);
      const summary = await api.get(report).set('Authorization', auth).expect(200);
      expect(summary.body.summary.totalAttempts).toBe(1);
      await grant(adminId).expect(404);
      await grant(studentId).expect(201);
      const blocked = await db.$transaction(async tx => {
        await lockTransactionKey(tx, 'assessment-timer', studentId, exam.id);
        const response = grant(studentId).then(r => r.status);
        for (let i = 0; i < 100; i++) {
          const waiting = await tx.$queryRaw<{ pid: number }[]>`
            SELECT pid FROM pg_locks WHERE locktype = 'advisory' AND NOT granted
              AND pg_backend_pid() = ANY(pg_blocking_pids(pid))`;
          if (waiting.length) {
            await tx.orgUnit.update({ where: { id: root.id }, data: { managerUserId: null } });
            return { response };
          }
          await new Promise(resolve => setTimeout(resolve, 20));
        }
        throw new Error('Grant did not wait for the exam lock');
      });
      expect(await blocked.response).toBe(403);
      expect(await db.assessmentAttemptGrant.findFirst({ where: { assessmentId: exam.id } }))
        .toMatchObject({ additionalAttemptsGranted: 1 });
      await grant(studentId).expect(403);
      expect((await api.get(path + '/attempts').set('Authorization', `Bearer ${adminToken}`).expect(200)).body.items).toHaveLength(2);
    } finally {
      await db.assessmentAttempt.deleteMany({ where: { assessmentId: exam.id } });
      await db.assessment.delete({ where: { id: exam.id } });
      await db.user.update({ where: { id: studentId }, data: { orgUnitId: null } });
      await db.user.update({ where: { id: instructorId }, data: { canAccessConsole: false } });
      await db.userRole.deleteMany({ where: { roleId: role.id } });
      await db.role.delete({ where: { id: role.id } });
      await db.orgUnit.delete({ where: { id: child.id } });
      await db.orgUnit.delete({ where: { id: root.id } });
    }
  });

  it('requires and enforces a server session before grading a timed assessment', async () => {
    const question = await db.question.create({
      data: { type: 'SINGLE_CHOICE', prompt: 'Choose A', optionsJson: ['A', 'B'], correctIndicesJson: [0] },
    });
    const assessment = await db.assessment.create({
      data: {
        title: 'Timed assessment',
        passScore: 1,
        visibility: 'ASSIGNED_ONLY',
        status: 'PUBLISHED',
        timeLimitEnabled: true,
        timeLimitMinutes: 5,
        allowRetake: false,
        questions: { create: { questionId: question.id } },
        assignments: { create: { targetType: 'INDIVIDUAL', userIds: [studentId], dueAt: new Date(Date.now() + 3_600_000) } },
      },
    });
    const path = `/learner/assessments/${assessment.id}`;
    const auth = `Bearer ${studentToken}`;
    const start = () => request(app.getHttpServer()).post(`${path}/start`).set('Authorization', auth).expect(201);
    const submit = (sessionId?: string) => request(app.getHttpServer())
      .post(`${path}/submit`).set('Authorization', auth).send({ sessionId, answers: { [question.id]: [0] } });
    try {
      await request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${adminToken}`).expect(403);
      await submit().expect(403);
      const lobby = await request(app.getHttpServer()).get(path).set('Authorization', auth).expect(200);
      expect(lobby.body.questions).toEqual([]);
      const [first, duplicate] = await Promise.all([start(), start()]);
      expect(first.body.session).toEqual(duplicate.body.session);
      expect(first.body.questions).toHaveLength(1);
      expect(Object.keys(first.body.questions[0]).sort()).toEqual(['id', 'options', 'order', 'points', 'prompt', 'type']);
      await submit(assessment.id).expect(403);
      expect(Date.parse(first.body.session.expiresAt) - Date.parse(first.body.session.startedAt)).toBe(300_000);
      await request(app.getHttpServer()).post(`${path}/submit`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ sessionId: first.body.session.id, answers: { [question.id]: [0] } })
        .expect(403);
      await db.assessmentTimer.update({
        where: { assessmentId_userId: { assessmentId: assessment.id, userId: studentId } },
        data: { expiresAt: new Date(Date.now() - 1_000) },
      });
      await submit(first.body.session.id).expect(403);
      await request(app.getHttpServer()).post(`${path}/start`).set('Authorization', auth).expect(403);
      await db.assessmentAttemptGrant.create({
        data: { assessmentId: assessment.id, userId: studentId, additionalAttemptsGranted: 1 },
      });
      const next = await start();
      expect(next.body.session.id).not.toBe(first.body.session.id);
      for (const answers of [{ other: [0] }, ...[[null], [0, 0], [2], ['0'], [0, 1], false].map(value => ({ [question.id]: value }))]) {
        await request(app.getHttpServer()).post(`${path}/submit`).set('Authorization', auth)
          .send({ sessionId: next.body.session.id, answers }).expect(400);
      }
      const { submissions, overlap } = await db.$transaction(async tx => {
        await lockTransactionKey(tx, 'assessment-timer', studentId, assessment.id);
        const submissions = Promise.all([submit(next.body.session.id), submit(next.body.session.id)]);
        for (let i = 0; i < 100; i++) {
          const [locks] = await tx.$queryRaw<{ n: number }[]>`
            SELECT count(*)::int AS n FROM pg_locks waiting JOIN pg_locks held
            USING (locktype, database, classid, objid, objsubid)
            WHERE held.pid = pg_backend_pid() AND held.locktype = 'advisory'
              AND NOT waiting.granted`;
          if (locks.n === 2) return { submissions, overlap: true };
          await new Promise(resolve => setTimeout(resolve, 20));
        }
        return { submissions, overlap: false };
      });
      const [graded, replay] = await submissions;
      expect(overlap).toBe(true);
      expect([graded.status, replay.status]).toEqual([201, 201]);
      expect(graded.body.attemptId).toBe(next.body.session.id);
      expect(replay.body.attemptId).toBe(graded.body.attemptId);
      expect(graded.body).toMatchObject({ passed: true, remainingAttempts: 0 });
      await db.assessment.update({ where: { id: assessment.id }, data: { allowRetake: true } });
      const read = (url: string) => request(app.getHttpServer()).get(url).set('Authorization', auth).expect(200);
      for (const open of [true, false]) {
        if (!open) await db.assessmentAssignment.updateMany({
          where: { assessmentId: assessment.id }, data: { dueAt: new Date(Date.now() - 1000) },
        });
        const expected = { id: assessment.id, canTake: open, remainingAttempts: null };
        expect((await read(path)).body).toMatchObject(expected);
        expect((await read('/learner/assessments')).body.items).toContainEqual(expect.objectContaining(expected));
        expect((await read('/learner/dashboard')).body.assessments).toContainEqual(expect.objectContaining(expected));
      }
      await request(app.getHttpServer()).post(`${path}/start`).set('Authorization', auth).expect(403);
      const historical = await request(app.getHttpServer()).post(`${path}/submit`).set('Authorization', auth)
        .send({ sessionId: next.body.session.id, answers: {} }).expect(201);
      expect(historical.body).toMatchObject({ passed: true, canRetake: false, score: graded.body.score });
      await db.assessment.update({ where: { id: assessment.id }, data: { timeLimitEnabled: false } });
      await submit().expect(403);
      await db.membership.updateMany({ where: { userId: studentId }, data: { active: false } });
      await submit(next.body.session.id).expect(403);
      expect(await db.assessmentAttempt.count({ where: { assessmentId: assessment.id } })).toBe(1);
    } finally {
      await db.membership.updateMany({ where: { userId: studentId }, data: { active: true } });
      await db.assessmentAttempt.deleteMany({ where: { assessmentId: assessment.id } });
      await db.assessment.delete({ where: { id: assessment.id } });
      await db.question.delete({ where: { id: question.id } });
    }
  });

  it('allows attendance completion gate on OFFLINE courses and rejects it on ONLINE courses', async () => {
    const client = request(app.getHttpServer());
    const auth = `Bearer ${adminToken}`;
    const onlineData = { title: 'Online course fixture', description: 'Attendance is not allowed on online courses', deliveryMode: 'ONLINE', instructorId };
    await client.post('/admin/courses').set('Authorization', auth)
      .send({ ...onlineData, requireAttendanceForCompletion: true }).expect(400);
    const offlineData = { title: 'Offline course fixture', description: 'Attendance completion enabled', deliveryMode: 'OFFLINE', instructorId };
    const course = await client.post('/admin/courses').set('Authorization', auth)
      .send({ ...offlineData, requireAttendanceForCompletion: false }).expect(201);
    try {
      await client.patch(`/admin/courses/${course.body.id}`).set('Authorization', auth)
        .send({ requireAttendanceForCompletion: true }).expect(200);
      expect(await db.course.findUnique({ where: { id: course.body.id }, select: { requireAttendanceForCompletion: true } }))
        .toEqual({ requireAttendanceForCompletion: true });
    } finally {
      await db.course.delete({ where: { id: course.body.id } });
    }
  });

  it('creates, searches, filters, sorts, paginates, views, duplicates, transitions status, and safely deletes courses', async () => {
    const created = await request(app.getHttpServer())
      .post('/admin/courses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'sop-101',
        title: 'Store Operations Standard',
        description: 'Standard operating procedures for store staff.',
        price: 0,
        instructorId,
        imageUrl: '/images/courses/web-development.jpg',
        status: 'DRAFT',
      })
      .expect(201);

    expect(created.body.code).toBe('SOP-101');
    expect(created.body.status).toBe('DRAFT');
    expect(created.body.isPublished).toBe(false);
    expect(created.body.imageUrl).toBe('/images/courses/web-development.jpg');
    const courseId = created.body.id as string;

    // Duplicate code should be rejected with 409
    await request(app.getHttpServer())
      .post('/admin/courses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'SOP-101',
        title: 'Duplicate Code Course',
        description: 'Should fail unique code constraint.',
        instructorId: adminId,
      })
      .expect(409);

    // Add a lesson and verify quick-view detail
    await db.lesson.create({
      data: {
        courseId,
        title: 'Opening Checklist',
        content: 'Clean counters and inspect inventory.',
        order: 1,
      },
    });

    const detail = await request(app.getHttpServer())
      .get(`/admin/courses/${courseId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(detail.body.lessons).toHaveLength(1);
    expect(detail.body.canDelete).toBe(true);

    // Draft course must NOT appear in public catalog
    const catalogBefore = await request(app.getHttpServer()).get('/courses').expect(200);
    expect(catalogBefore.body.map((c: { id: string }) => c.id)).not.toContain(courseId);

    const publishedInternal = await request(app.getHttpServer())
      .patch(`/admin/courses/${courseId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'PUBLISHED' })
      .expect(200);

    expect(publishedInternal.body.status).toBe('PUBLISHED');
    expect(publishedInternal.body.isPublished).toBe(true);
    expect(publishedInternal.body.isPublic).toBe(false);

    const catalogInternal = await request(app.getHttpServer()).get('/courses').expect(200);
    expect(catalogInternal.body.map((c: { id: string }) => c.id)).not.toContain(courseId);

    const published = await request(app.getHttpServer())
      .patch(`/admin/courses/${courseId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'PUBLISHED', isPublic: true })
      .expect(200);

    expect(published.body.status).toBe('PUBLISHED');
    expect(published.body.isPublished).toBe(true);
    expect(published.body.isPublic).toBe(true);

    const catalogAfter = await request(app.getHttpServer()).get('/courses').expect(200);
    expect(catalogAfter.body.map((c: { id: string }) => c.id)).toContain(courseId);

    // Duplicate course -> clones lessons into a DRAFT copy
    const duplicated = await request(app.getHttpServer())
      .post(`/admin/courses/${courseId}/duplicate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);

    expect(duplicated.body.status).toBe('DRAFT');
    expect(duplicated.body.code).toBe('SOP-101-COPY');
    expect(duplicated.body._count.lessons).toBe(1);

    // Search + pagination + filter
    const list = await request(app.getHttpServer())
      .get('/admin/courses?paginated=true&search=sop-101&sort=title_asc&page=1&pageSize=1')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(list.body.items).toHaveLength(1);
    expect(list.body.pagination.total).toBe(2);
    expect(list.body.pagination.totalPages).toBe(2);
    expect(list.body.counts).toMatchObject({ all: 2, published: 1, draft: 1, archived: 0 });

    // Enrolling a student blocks hard delete (409) and allows archiving instead
    await db.enrollment.create({ data: { userId: studentId, courseId } });
    await request(app.getHttpServer())
      .delete(`/admin/courses/${courseId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(409);

    const archived = await request(app.getHttpServer())
      .patch(`/admin/courses/${courseId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'ARCHIVED' })
      .expect(200);

    expect(archived.body.status).toBe('ARCHIVED');
    expect(archived.body.isPublished).toBe(false);

    // Unused duplicate can be hard deleted
    await request(app.getHttpServer())
      .delete(`/admin/courses/${duplicated.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
  });
});
