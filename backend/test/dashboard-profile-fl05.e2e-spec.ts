import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { jwtConstants } from '../src/auth/constants';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
} from './postgres-test-db';
import { signSessionToken } from './test-auth-token';

describe('FL-05 dashboard and profile (e2e)', () => {
  let app: INestApplication;
  let db: PrismaService;
  let testDb: IsolatedPostgresTestDb | undefined;
  let jwt: JwtService;
  let passwordHash: string;

  beforeAll(async () => {
    process.env.TRAINING_WORKER_ENABLED = 'false';
    process.env.EMAIL_ENABLED = 'false';
    testDb = createIsolatedPostgresTestDb('fl05_dashboard');
    db = testDb.db;

    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(db)
      .compile();

    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    passwordHash = await bcrypt.hash('password123', 4);
    jwt = new JwtService({ secret: jwtConstants.secret });

    const org = await db.organization.findUnique({
      where: { id: 'default-academic' },
      select: { modules: true },
    });
    const modules = org ? (JSON.parse(org.modules) as string[]) : [];
    if (!modules.includes('certifications')) {
      await db.organization.update({
        where: { id: 'default-academic' },
        data: { modules: JSON.stringify([...modules, 'certifications']) },
      });
    }
  }, 30000);

  afterAll(async () => {
    await app?.close();
    await testDb?.cleanup();
  });

  async function createLearner(suffix: string, orgUnitId?: string | null) {
    const user = await db.user.create({
      data: {
        username: `fl05-${suffix}`,
        email: `fl05-${suffix}@example.test`,
        password: passwordHash,
        role: 'student',
        firstName: 'First',
        lastName: suffix,
        orgUnitId: orgUnitId ?? null,
        memberships: {
          create: {
            organizationId: 'default-academic',
            role: 'learner',
            active: true,
          },
        },
      },
    });
    const token = await signSessionToken(db, jwt, { sub: user.id });
    return { user, token };
  }

  it('returns zeroed KPIs and ALL_CLEAR for a learner without enrollments', async () => {
    const { token } = await createLearner('empty');
    const res = await request(app.getHttpServer())
      .get('/learner/dashboard')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(res.body.kpis).toEqual({
      totalStudyHours: 0,
      mandatoryTotal: 0,
      mandatoryCompleted: 0,
      mandatoryOverdue: 0,
      enrolledTotal: 0,
      completedTotal: 0,
    });
    expect(res.body.todayFocus.type).toBe('ALL_CLEAR');
    expect(res.body.courseHistory).toEqual([]);
    expect(res.body.mandatoryGroups).toEqual([]);
    expect(res.body.mandatoryByDue).toEqual([]);
    expect(res.body.skillDistribution).toEqual([]);
    expect(res.body.pendingHomework).toEqual([]);
    expect(res.body.assessments).toEqual([]);
  });

  it('deduplicates shared courses across programs, tracks incomplete required gates, and handles overlapping AUTO_ENROLL rules & cancelled enrollments', async () => {
    const parentUnit = await db.orgUnit.create({
      data: {
        code: 'FL05-PARENT',
        nameI18n: { en: 'Parent Unit', vi: 'Đơn vị cha' },
      },
    });
    const childUnit = await db.orgUnit.create({
      data: {
        code: 'FL05-CHILD',
        nameI18n: { en: 'Child Unit', vi: 'Đơn vị con' },
        parentId: parentUnit.id,
      },
    });
    const role = await db.role.create({
      data: {
        code: 'FL05_ROLE',
        nameI18n: { en: 'FL05 Role', vi: 'Vai trò FL05' },
        level: 10,
        permissions: [],
      },
    });
    const { user, token } = await createLearner('complex', childUnit.id);
    await db.userRole.create({ data: { userId: user.id, roleId: role.id } });

    const tag = await db.tag.create({
      data: {
        nameI18n: { en: 'Compliance', vi: 'Tuân thủ' },
      },
    });

    const sharedCourse = await db.course.create({
      data: {
        organizationId: 'default-academic',
        title: 'Shared Required Course',
        price: 0,
        authorId: user.id,
        status: 'PUBLISHED',
        isPublic: true,
        certificationEnabled: true,
        courseTags: { create: { tagId: tag.id } },
        lessons: {
          create: [{ title: 'Lesson 1', order: 1 }],
        },
      },
      include: { lessons: true },
    });

    const completedCourse = await db.course.create({
      data: {
        organizationId: 'default-academic',
        title: 'Completed Past Due Course',
        price: 0,
        authorId: user.id,
        status: 'PUBLISHED',
        isPublic: true,
        certificationEnabled: true,
        lessons: {
          create: [{ title: 'Lesson A', order: 1 }],
        },
      },
      include: { lessons: true },
    });

    const cancelledCourse = await db.course.create({
      data: {
        organizationId: 'default-academic',
        title: 'Cancelled Course',
        price: 0,
        authorId: user.id,
        status: 'PUBLISHED',
        isPublic: true,
        lessons: {
          create: [{ title: 'Lesson C', order: 1 }],
        },
      },
    });

    await db.learningProgram.create({
      data: {
        title: 'Program A',
        status: 'PUBLISHED',
        courses: {
          create: [{ courseId: sharedCourse.id, order: 1, isRequired: true }],
        },
      },
    });
    await db.learningProgram.create({
      data: {
        title: 'Program B',
        status: 'PUBLISHED',
        courses: {
          create: [{ courseId: sharedCourse.id, order: 1, isRequired: true }],
        },
      },
    });

    await db.enrollment.create({
      data: { userId: user.id, courseId: sharedCourse.id, status: 'ACTIVE', progress: 100 },
    });
    await db.videoProgress.create({
      data: {
        userId: user.id,
        courseId: sharedCourse.id,
        lessonId: sharedCourse.lessons[0].id,
        completed: true,
        watchTime: 1800,
      },
    });

    await db.homeworkAssignment.create({
      data: {
        courseId: sharedCourse.id,
        title: 'Required Homework',
        prompt: 'Complete required homework',
        status: 'PUBLISHED',
        requiredForCompletion: true,
      },
    });
    const expiredHw = await db.homeworkAssignment.create({
      data: {
        courseId: sharedCourse.id,
        title: 'Expired Returned Homework',
        prompt: 'Expired homework prompt',
        status: 'PUBLISHED',
        requiredForCompletion: false,
        dueAt: new Date(Date.now() - 86_400_000),
      },
    });
    await db.homeworkSubmission.create({
      data: {
        assignmentId: expiredHw.id,
        userId: user.id,
        currentStatus: 'RETURNED',
        attempts: {
          create: {
            attemptNumber: 1,
            status: 'RETURNED',
            storageDriver: 'local',
            storageKey: 'test-key',
            originalName: 'test.pdf',
            mimeType: 'application/pdf',
            size: 100,
            resubmitDueAt: new Date(Date.now() - 3_600_000),
          },
        },
      },
    });

    await db.enrollment.create({
      data: { userId: user.id, courseId: completedCourse.id, status: 'ACTIVE', progress: 100 },
    });
    await db.videoProgress.create({
      data: {
        userId: user.id,
        courseId: completedCourse.id,
        lessonId: completedCourse.lessons[0].id,
        completed: true,
        watchTime: 1800,
      },
    });
    await db.certificate.create({
      data: {
        organizationId: 'default-academic',
        userId: user.id,
        courseId: completedCourse.id,
        courseTitle: completedCourse.title,
        approvalStatus: 'APPROVED',
      },
    });

    await db.enrollment.create({
      data: { userId: user.id, courseId: cancelledCourse.id, status: 'CANCELLED', progress: 50 },
    });

    const pastDue = new Date(Date.now() - 7 * 86_400_000);
    const futureDueEarly = new Date(Date.now() + 2 * 86_400_000);
    const futureDueLate = new Date(Date.now() + 10 * 86_400_000);

    await db.courseAssignmentRule.createMany({
      data: [
        {
          courseId: sharedCourse.id,
          targetType: 'GROUP',
          orgUnitIds: [parentUnit.id],
          policy: 'AUTO_ENROLL',
          dueAt: futureDueLate,
        },
        {
          courseId: sharedCourse.id,
          targetType: 'GROUP',
          roleIds: [role.id],
          policy: 'AUTO_ENROLL',
          dueAt: futureDueEarly,
        },
        {
          courseId: sharedCourse.id,
          targetType: 'INDIVIDUAL',
          userIds: [user.id],
          policy: 'AUTO_ENROLL',
          dueAt: null,
        },
        {
          courseId: completedCourse.id,
          targetType: 'INDIVIDUAL',
          userIds: [user.id],
          policy: 'AUTO_ENROLL',
          dueAt: pastDue,
        },
      ],
    });

    const dashRes = await request(app.getHttpServer())
      .get('/learner/dashboard')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(dashRes.body.kpis.enrolledTotal).toBe(2);
    expect(dashRes.body.kpis.completedTotal).toBe(1);
    expect(dashRes.body.kpis.mandatoryTotal).toBe(2);
    expect(dashRes.body.kpis.mandatoryCompleted).toBe(1);
    expect(dashRes.body.kpis.mandatoryOverdue).toBe(0);
    expect(dashRes.body.kpis.totalStudyHours).toBe(1);

    const sharedMandatory = dashRes.body.mandatoryByDue.find(
      (c: { courseId: string }) => c.courseId === sharedCourse.id,
    );
    expect(sharedMandatory).toBeDefined();
    expect(sharedMandatory.progress).toBe(100);
    expect(sharedMandatory.status).toBe('IN_PROGRESS');
    expect(new Date(sharedMandatory.dueAt).getTime()).toBe(futureDueEarly.getTime());

    const completedMandatory = dashRes.body.mandatoryByDue.find(
      (c: { courseId: string }) => c.courseId === completedCourse.id,
    );
    expect(completedMandatory.status).toBe('COMPLETED');
    expect(completedMandatory.overdue).toBe(false);

    expect(dashRes.body.courseHistory).toHaveLength(2);
    const histShared = dashRes.body.courseHistory.find(
      (c: { courseId: string }) => c.courseId === sharedCourse.id,
    );
    const histCompleted = dashRes.body.courseHistory.find(
      (c: { courseId: string }) => c.courseId === completedCourse.id,
    );
    expect(histShared.status).toBe('IN_PROGRESS');
    expect(histShared.hasCertificate).toBe(false);
    expect(histCompleted.status).toBe('COMPLETED');
    expect(histCompleted.hasCertificate).toBe(true);

    expect(dashRes.body.skillDistribution).toEqual([
      expect.objectContaining({
        tagId: tag.id,
        courseCount: 1,
        completedCount: 0,
        percent: 50,
      }),
    ]);

    const hwIds = dashRes.body.pendingHomework.map(
      (h: { assignmentId: string }) => h.assignmentId,
    );
    expect(hwIds).not.toContain(expiredHw.id);

    expect(dashRes.body.todayFocus.type).toBe('DUE_SOON');

    const myCoursesRes = await request(app.getHttpServer())
      .get('/enrollments/my-courses')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(myCoursesRes.body).toHaveLength(2);
    const myShared = myCoursesRes.body.find(
      (e: { courseId: string }) => e.courseId === sharedCourse.id,
    );
    const myCompleted = myCoursesRes.body.find(
      (e: { courseId: string }) => e.courseId === completedCourse.id,
    );
    expect(myShared.completed).toBe(false);
    expect(myShared.learningStatus).toBe('IN_PROGRESS');
    expect(myCompleted.completed).toBe(true);
    expect(myCompleted.learningStatus).toBe('COMPLETED');
  });

  it('reflects assessment attempt grants and expired timed sessions on dashboard', async () => {
    const { user, token } = await createLearner('assessments');
    const assessment = await db.assessment.create({
      data: {
        title: 'FL05 Retake Grant Assessment',
        status: 'PUBLISHED',
        allowRetake: false,
        timeLimitEnabled: true,
        timeLimitMinutes: 15,
        passScore: 80,
      },
    });
    await db.assessmentAssignment.create({
      data: {
        assessmentId: assessment.id,
        targetType: 'INDIVIDUAL',
        userIds: [user.id],
      },
    });
    await db.assessmentTimer.create({
      data: {
        assessmentId: assessment.id,
        userId: user.id,
        expiredCount: 0,
        expiresAt: new Date(Date.now() - 60_000),
      },
    });

    const beforeGrant = await request(app.getHttpServer())
      .get('/learner/dashboard')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(beforeGrant.body.assessments[0]).toMatchObject({
      id: assessment.id,
      status: 'FAILED',
      canTake: false,
      remainingAttempts: 0,
    });

    await db.assessmentAttemptGrant.create({
      data: {
        assessmentId: assessment.id,
        userId: user.id,
        additionalAttemptsGranted: 1,
      },
    });

    const afterGrant = await request(app.getHttpServer())
      .get('/learner/dashboard')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(afterGrant.body.assessments[0]).toMatchObject({
      id: assessment.id,
      status: 'FAILED',
      canTake: true,
      additionalAttemptsGranted: 1,
      maxAttempts: 2,
      remainingAttempts: 1,
    });
  });

  it('enforces profile allowlist, rejects whitespace names, and prevents IDOR on /users/:id', async () => {
    const { user: userA, token: tokenA } = await createLearner('profile-a');
    const { user: userB } = await createLearner('profile-b');

    await request(app.getHttpServer())
      .get(`/users/${userB.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(403);

    await request(app.getHttpServer())
      .put('/users/profile')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ firstName: '   ', lastName: 'Valid' })
      .expect(400);

    const updated = await request(app.getHttpServer())
      .put('/users/profile')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        firstName: '  Minh 測試  ',
        lastName: '  Nguyễn  ',
        phone: '  0901234567  ',
        email: 'hacked@example.test',
        role: 'admin',
        active: false,
      })
      .expect(200);

    expect(updated.body.firstName).toBe('Minh 測試');
    expect(updated.body.lastName).toBe('Nguyễn');
    expect(updated.body.phone).toBe('0901234567');
    expect(updated.body.email).toBe(userA.email);
    expect(updated.body.role).toBe('student');
    expect(updated.body.active).toBe(true);
  });

  it('hides internal courses when academic membership is inactive', async () => {
    const { user, token } = await createLearner('inactive-member');
    const internalCourse = await db.course.create({
      data: {
        organizationId: 'default-academic',
        title: 'Internal Only Course',
        price: 0,
        authorId: user.id,
        status: 'PUBLISHED',
        isPublic: false,
      },
    });
    await db.enrollment.create({
      data: { userId: user.id, courseId: internalCourse.id, status: 'ACTIVE' },
    });

    const activeRes = await request(app.getHttpServer())
      .get('/learner/dashboard')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(activeRes.body.courseHistory).toHaveLength(1);

    await db.membership.update({
      where: {
        organizationId_userId: {
          organizationId: 'default-academic',
          userId: user.id,
        },
      },
      data: { active: false },
    });

    const inactiveRes = await request(app.getHttpServer())
      .get('/learner/dashboard')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(inactiveRes.body.courseHistory).toHaveLength(0);
  });
});
