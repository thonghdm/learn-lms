import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
} from './postgres-test-db';
import { signSessionToken } from './test-auth-token';

describe('FL-02 Course Catalog & Course Details (PostgreSQL)', () => {
  let app: INestApplication;
  let db: PrismaService;
  let isolated: IsolatedPostgresTestDb;

  let adminId: string;
  let studentId: string;
  let otherStudentId: string;
  let adminToken: string;
  let studentToken: string;
  let otherStudentToken: string;

  let publicCourseId: string;
  let assignedCourseId: string;
  let draftCourseId: string;
  let archivedCourseId: string;
  let privateCourseId: string;
  let cancelledCourseId: string;
  let unicodeCourseId: string;
  let programId: string;
  let publicLesson1Id: string;
  let publicLesson2Id: string;
  let preExamId: string;

  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    process.env.TRAINING_WORKER_ENABLED = 'false';
    process.env.EMAIL_ENABLED = 'false';

    isolated = createIsolatedPostgresTestDb('catalog_fl02');
    db = isolated.db;

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(db)
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
      }),
    );
    await app.init();

    await db.organization.upsert({
      where: { id: 'default-academic' },
      update: {},
      create: {
        id: 'default-academic',
        name: 'Academic Learning',
        modules: JSON.stringify(['certifications']),
      },
    });

    const privateOrg = await db.organization.create({
      data: { name: 'Private Tenant Org', modules: '[]' },
    });

    const [admin, student, otherStudent] = await Promise.all([
      db.user.create({
        data: {
          username: 'fl02_admin',
          email: 'fl02_admin@test.invalid',
          password: 'hash',
          role: 'admin',
        },
      }),
      db.user.create({
        data: {
          username: 'fl02_student',
          email: 'fl02_student@test.invalid',
          password: 'hash',
          role: 'student',
        },
      }),
      db.user.create({
        data: {
          username: 'fl02_other',
          email: 'fl02_other@test.invalid',
          password: 'hash',
          role: 'student',
        },
      }),
    ]);

    adminId = admin.id;
    studentId = student.id;
    otherStudentId = otherStudent.id;

    await db.membership.createMany({
      data: [
        { organizationId: 'default-academic', userId: adminId, role: 'admin', active: true },
        { organizationId: 'default-academic', userId: studentId, role: 'learner', active: true },
        { organizationId: 'default-academic', userId: otherStudentId, role: 'learner', active: true },
      ],
    });

    const jwt = app.get(JwtService);
    [adminToken, studentToken, otherStudentToken] = await Promise.all([
      signSessionToken(db, jwt, { sub: adminId, username: 'fl02_admin', role: 'admin' }),
      signSessionToken(db, jwt, { sub: studentId, username: 'fl02_student', role: 'student' }),
      signSessionToken(db, jwt, { sub: otherStudentId, username: 'fl02_other', role: 'student' }),
    ]);

    const [pub, assigned, draft, archived, priv, cancelled, unicode] = await Promise.all([
      db.course.create({
        data: {
          title: 'FL02 Public Course',
          description: '<p>Alpha</p>   <strong>Beta</strong>',
          price: 0,
          authorId: adminId,
          status: 'PUBLISHED',
          isPublic: true,
          enrollmentMode: 'PUBLIC',
          homeworkEnabled: true,
          homeworkPrompt: 'Secret prompt',
          quizJson: '{"secret":1}',
          learnerDisplayOrder: 1,
        },
      }),
      db.course.create({
        data: {
          title: 'FL02 Assigned Only Course',
          description: 'Restricted',
          price: 0,
          authorId: adminId,
          status: 'PUBLISHED',
          isPublic: true,
          enrollmentMode: 'ASSIGNED_ONLY',
          learnerDisplayOrder: 2,
        },
      }),
      db.course.create({
        data: {
          title: 'FL02 Draft Course',
          description: 'Draft',
          price: 0,
          authorId: adminId,
          status: 'DRAFT',
          isPublic: false,
        },
      }),
      db.course.create({
        data: {
          title: 'FL02 Archived Course',
          description: 'Archived',
          price: 0,
          authorId: adminId,
          status: 'ARCHIVED',
          isPublic: false,
        },
      }),
      db.course.create({
        data: {
          title: 'FL02 Private Org Course',
          description: 'Private',
          price: 0,
          authorId: adminId,
          organizationId: privateOrg.id,
          status: 'PUBLISHED',
          isPublic: true,
        },
      }),
      db.course.create({
        data: {
          title: 'FL02 Cancelled Enrollment Course',
          description: 'Cancelled',
          price: 0,
          authorId: adminId,
          status: 'PUBLISHED',
          isPublic: true,
          enrollmentMode: 'APPROVAL_REQUIRED',
          learnerDisplayOrder: 3,
        },
      }),
      db.course.create({
        data: {
          title: 'Khóa học Tiếng Việt 中文',
          description: '<p>Nội dung</p> <span>đặc biệt</span>',
          price: 0,
          authorId: adminId,
          status: 'PUBLISHED',
          isPublic: true,
          enrollmentMode: 'PUBLIC',
          learnerDisplayOrder: 4,
        },
      }),
    ]);

    publicCourseId = pub.id;
    assignedCourseId = assigned.id;
    draftCourseId = draft.id;
    archivedCourseId = archived.id;
    privateCourseId = priv.id;
    cancelledCourseId = cancelled.id;
    unicodeCourseId = unicode.id;

    const lesson1 = await db.lesson.create({
      data: {
        courseId: publicCourseId,
        title: 'Lesson 1',
        description: 'Secret lesson1 desc',
        content: '<p>Secret 1</p>',
        videoUrl: 'https://video.example.com/1.mp4',
        contentHash: 'hash1',
        order: 1,
        minReadMinutes: 5,
      },
    });
    const lesson2 = await db.lesson.create({
      data: {
        courseId: publicCourseId,
        title: 'Lesson 2',
        description: 'Secret lesson2 desc',
        content: '<p>Secret 2</p>',
        videoUrl: 'https://video.example.com/2.mp4',
        contentHash: 'hash2',
        order: 2,
        minReadMinutes: 8,
      },
    });
    publicLesson1Id = lesson1.id;
    publicLesson2Id = lesson2.id;

    const preExam = await db.assessment.create({
      data: {
        title: 'FL02 Pre Exam',
        status: 'PUBLISHED',
        visibility: 'ASSIGNED_ONLY',
        graded: true,
        passScore: 100,
        createdById: adminId,
      },
    });
    const ch1Exam = await db.assessment.create({
      data: {
        title: 'FL02 Ch1 Exam',
        status: 'PUBLISHED',
        visibility: 'ASSIGNED_ONLY',
        graded: true,
        passScore: 100,
        createdById: adminId,
      },
    });
    preExamId = preExam.id;
    await db.courseAssessmentLink.createMany({
      data: [
        {
          courseId: publicCourseId,
          assessmentId: preExamId,
          placement: 'PRE_COURSE',
          requiredForCompletion: true,
        },
        {
          courseId: publicCourseId,
          assessmentId: ch1Exam.id,
          chapterId: publicLesson1Id,
          placement: 'CHAPTER',
          requiredForCompletion: true,
        },
      ],
    });
    await db.homeworkAssignment.create({
      data: {
        courseId: publicCourseId,
        lessonId: publicLesson1Id,
        title: 'FL02 Homework',
        prompt: 'Write essay',
        status: 'PUBLISHED',
      },
    });

    const program = await db.learningProgram.create({
      data: {
        title: 'FL02 Program',
        status: 'PUBLISHED',
        courses: { create: { courseId: publicCourseId } },
      },
    });
    programId = program.id;

    await db.enrollment.createMany({
      data: [
        { userId: studentId, courseId: publicCourseId, status: 'ACTIVE' },
        { userId: studentId, courseId: cancelledCourseId, status: 'CANCELLED' },
      ],
    });
  });

  afterAll(async () => {
    await app?.close();
    await isolated?.cleanup();
  });

  it('keeps isPublic ASSIGNED_ONLY visible on GET /courses, excludes DRAFT/ARCHIVED/private-org and internal columns, and blocks self-enroll', async () => {
    const res = await http().get('/courses').expect(200);
    const ids = res.body.map((c: { id: string }) => c.id);
    expect(ids).toContain(publicCourseId);
    expect(ids).toContain(unicodeCourseId);
    expect(ids).toContain(assignedCourseId);
    expect(ids).not.toContain(draftCourseId);
    expect(ids).not.toContain(archivedCourseId);
    expect(ids).not.toContain(privateCourseId);

    const pub = res.body.find((c: { id: string }) => c.id === publicCourseId);
    expect(pub).toBeDefined();
    expect('quizJson' in pub).toBe(false);
    expect('homeworkPrompt' in pub).toBe(false);

    await http()
      .post('/enrollments')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ courseId: assignedCourseId })
      .expect(403);
  });

  it('returns 404 for missing, DRAFT, ARCHIVED, and private-org courses on GET /courses/:id', async () => {
    await http().get('/courses/00000000-0000-0000-0000-000000000000').expect(404);
    await http().get(`/courses/${draftCourseId}`).expect(404);
    await http().get(`/courses/${archivedCourseId}`).expect(404);
    await http().get(`/courses/${privateCourseId}`).expect(404);
    await http().get(`/courses/${privateCourseId}`).set('Authorization', `Bearer ${adminToken}`).expect(404);
    await http().get(`/courses/${draftCourseId}`).set('Authorization', `Bearer ${adminToken}`).expect(404);
  });

  it('redacts restricted course and lesson metadata for guests and unenrolled users, and unlocks for enrolled learners', async () => {
    for (const headers of [{}, { Authorization: `Bearer ${otherStudentToken}` }]) {
      const res = await http().get(`/courses/${publicCourseId}`).set(headers).expect(200);
      expect('quizJson' in res.body).toBe(false);
      expect('homeworkPrompt' in res.body).toBe(false);
      expect(res.body.assessmentLinks).toEqual([]);
      expect(res.body.homeworkAssignments).toEqual([]);
      expect(res.body.lessons).toHaveLength(2);
      for (const lesson of res.body.lessons) {
        expect(lesson.locked).toBe(true);
        expect(lesson.content).toBeNull();
        expect(lesson.videoUrl).toBeNull();
        expect('description' in lesson).toBe(false);
        expect('contentHash' in lesson).toBe(false);
      }
    }

    const enrolledRes = await http()
      .get(`/courses/${publicCourseId}`)
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(200);
    expect(enrolledRes.body.assessmentLinks).toHaveLength(2);
    expect(enrolledRes.body.homeworkAssignments).toHaveLength(1);
    expect(enrolledRes.body.lessons[0].locked).toBe(true);

    await db.assessmentAttempt.create({
      data: {
        assessmentId: preExamId,
        userId: studentId,
        answersJson: {},
        score: 1,
        maxScore: 1,
        passed: true,
      },
    });

    const unlockedRes = await http()
      .get(`/courses/${publicCourseId}`)
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(200);
    expect(unlockedRes.body.lessons[0].locked).toBe(false);
    expect(unlockedRes.body.lessons[0].content).toBe('<p>Secret 1</p>');
    expect(unlockedRes.body.lessons[1].locked).toBe(true);
    expect(unlockedRes.body.lessons[1].content).toBeNull();
  });

  it('requires courseId on GET /lessons for non-admins and redacts locked lesson fields', async () => {
    const emptyGuest = await http().get('/lessons').expect(200);
    expect(emptyGuest.body).toEqual([]);

    const guestLessons = await http().get(`/lessons?courseId=${publicCourseId}`).expect(200);
    expect(guestLessons.body).toHaveLength(2);
    expect(guestLessons.body[0].locked).toBe(true);
    expect('description' in guestLessons.body[0]).toBe(false);
    expect('contentHash' in guestLessons.body[0]).toBe(false);
  });

  it('treats CANCELLED enrollment as unenrolled in GET /enrollments/:courseId/status', async () => {
    const activeRes = await http()
      .get(`/enrollments/${publicCourseId}/status`)
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(200);
    expect(activeRes.body.isEnrolled).toBe(true);

    const cancelledRes = await http()
      .get(`/enrollments/${cancelledCourseId}/status`)
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(200);
    expect(cancelledRes.body.isEnrolled).toBe(false);
  });

  it('excludes CANCELLED from profile and protects retained progress', async () => {
    const auth = `Bearer ${studentToken}`;
    const courseId = cancelledCourseId;
    const profile = await http().get('/enrollments/my-courses').set('Authorization', auth).expect(200);
    expect(profile.body.map((row: { courseId: string }) => row.courseId)).toEqual([publicCourseId]);
    expect(profile.body[0].course).not.toHaveProperty('organizationId');
    await http().put('/enrollments/progress').set('Authorization', auth).send({ courseId, progress: 99 }).expect(404);
    await http().put(`/progress/course/${courseId}`).set('Authorization', auth).send({ progress: 99 }).expect(404);
    await http().get(`/progress/video/${courseId}`).set('Authorization', auth).expect(404);
    await http().delete(`/enrollments/${courseId}`).set('Authorization', auth).expect(404);
    await http().put(`/progress/course/${publicCourseId}`).set('Authorization', auth).send({ progress: 101 }).expect(200)
      .expect(({ body }) => expect(body.progress).toBe(0));
  });

  it('supports normalized Unicode/whitespace search, combined filters, counts, pagination, and validation', async () => {
    const multiSpace = await http()
      .get('/learner/catalog?q=alpha%20%20%20beta&type=course')
      .expect(200);
    expect(multiSpace.body.items.map((i: { id: string }) => i.id)).toEqual([publicCourseId]);
    expect(multiSpace.body.counts.course).toBe(1);

    const nfdVietnamese = 'Kho\u0301a ho\u0323c Tie\u0302\u0301ng Vie\u0323\u0302t';
    const viRes = await http()
      .get(`/learner/catalog?q=${encodeURIComponent(nfdVietnamese)}`)
      .expect(200);
    expect(viRes.body.items.map((i: { id: string }) => i.id)).toEqual([unicodeCourseId]);

    const cjkRes = await http()
      .get(`/learner/catalog?q=${encodeURIComponent('中文')}`)
      .expect(200);
    expect(cjkRes.body.items.map((i: { id: string }) => i.id)).toEqual([unicodeCourseId]);

    const enrolledFilter = await http()
      .get('/learner/catalog?enrollment=enrolled')
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(200);
    const enrolledIds = enrolledFilter.body.items.map((i: { id: string }) => i.id);
    expect(enrolledIds).toContain(publicCourseId);
    expect(enrolledIds).toContain(programId);
    expect(enrolledIds).not.toContain(cancelledCourseId);

    const emptyRes = await http().get('/learner/catalog?q=nonexistent-xyz-999').expect(200);
    expect(emptyRes.body.items).toEqual([]);
    expect(emptyRes.body.pagination).toEqual({ page: 1, pageSize: 12, total: 0, totalPages: 1 });

    await http().get('/learner/catalog?page=0').expect(400);
    await http().get('/learner/catalog?pageSize=999').expect(400);
    await http().get('/learner/catalog?type=invalid').expect(400);
    await http().get('/learner/catalog?sort=invalid').expect(400);
  });

  it('enforces FL-01 internal API key and revoked/expired session handling', async () => {
    const previousKey = process.env.INTERNAL_API_KEY;
    process.env.INTERNAL_API_KEY = 'fl02-test-internal-key-secret-value';
    try {
      await http().get('/learner/catalog').expect(403);
      await http()
        .get('/learner/catalog')
        .set('x-internal-api-key', 'fl02-test-internal-key-secret-value')
        .expect(200);
    } finally {
      if (previousKey === undefined) delete process.env.INTERNAL_API_KEY;
      else process.env.INTERNAL_API_KEY = previousKey;
    }

    const jwt = app.get(JwtService);
    const revokedToken = await signSessionToken(db, jwt, {
      sub: otherStudentId,
      username: 'fl02_other',
      role: 'student',
    });
    await db.authSession.updateMany({
      where: { userId: otherStudentId },
      data: { revokedAt: new Date() },
    });

    await http()
      .get(`/enrollments/${publicCourseId}/status`)
      .set('Authorization', `Bearer ${revokedToken}`)
      .expect(401);

    const anonCatalog = await http()
      .get('/learner/catalog?enrollment=enrolled')
      .set('Authorization', `Bearer ${revokedToken}`)
      .expect(200);
    expect(anonCatalog.body.counts.enrolled).toBe(0);
  });
});
