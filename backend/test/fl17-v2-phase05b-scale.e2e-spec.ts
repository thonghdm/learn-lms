import { randomBytes } from 'crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { EnrollmentTargetsService } from '../src/admin/assignments/enrollment-targets.service';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
} from './postgres-test-db';

describe('FL-17 V2 Phase 05B — Scale & Performance Gate (P25, up to 50,000 pairs)', () => {
  jest.setTimeout(300_000);

  let iso: IsolatedPostgresTestDb;
  let app: INestApplication;
  let db: PrismaService;
  let jwt: JwtService;
  let targets: EnrollmentTargetsService;

  const uid = (prefix: string) => `${prefix}-${randomBytes(4).toString('hex')}`;
  const internalKey = () =>
    process.env.INTERNAL_API_KEY || 'test-internal-api-key-fl17-v2-scale-05b';

  beforeAll(async () => {
    process.env.JWT_SECRET =
      process.env.JWT_SECRET ||
      'test-secret-for-fl17-v2-scale-05b-at-least-32-chars';
    process.env.INTERNAL_API_KEY = internalKey();
    process.env.ASSIGNMENT_OPERATIONS_WORKER_ENABLED = 'false';
    process.env.HOMEWORK_FILE_PURGE_WORKER_ENABLED = 'false';
    process.env.MEDIA_CLEANUP_WORKER_ENABLED = 'false';
    process.env.ORG_UNIT_TRANSFER_WORKER_ENABLED = 'false';
    process.env.LEAVE_DATE_WORKER_ENABLED = 'false';

    iso = createIsolatedPostgresTestDb('fl17v2_05b_scale');
    process.env.DATABASE_URL = iso.databaseUrl;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(iso.db)
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.enableShutdownHooks();
    await app.init();

    db = app.get(PrismaService);
    jwt = app.get(JwtService);
    targets = app.get(EnrollmentTargetsService);

    await db.organization.upsert({
      where: { id: 'default-academic' },
      update: {},
      create: { id: 'default-academic', name: 'Academic Learning' },
    });
    await db.tenantConfig.upsert({
      where: { id: 'default' },
      update: {},
      create: { id: 'default', maxActiveUsers: 5000 },
    });
  });

  afterAll(async () => {
    await app?.close();
    await iso?.cleanup();
  });

  it('P25: Measures preview planning at 500, 5,000, 25,000, and 50,000 pairs with concurrent HR and learner activity', async () => {
    const role = await db.role.create({
      data: {
        id: uid('role'),
        code: uid('SCALE_ADMIN'),
        nameI18n: {
          en: 'Scale Admin',
          vi: 'Scale Admin',
          'zh-TW': 'Scale Admin',
        },
        level: 1,
        isSystemAdmin: true,
        permissions: {
          course_assignment: {
            view: true,
            create: true,
            update: true,
            delete: true,
          },
        },
      },
    });
    const admin = await db.user.create({
      data: {
        id: uid('adm'),
        username: uid('scale_adm'),
        email: `${uid('a')}@example.com`,
        password: 'hash',
        firstName: 'Scale',
        lastName: 'Admin',
        active: true,
        canAccessConsole: true,
      },
    });
    await db.membership.create({
      data: {
        userId: admin.id,
        organizationId: 'default-academic',
        role: 'admin',
        active: true,
      },
    });
    await db.userRole.create({ data: { userId: admin.id, roleId: role.id } });
    const session = await db.authSession.create({
      data: { userId: admin.id, expiresAt: new Date(Date.now() + 3600_000) },
    });
    const token = jwt.sign({ sub: admin.id, jti: session.id });

    const courses: string[] = [];
    for (let c = 0; c < 50; c++) {
      const cid = uid('sc_crs');
      courses.push(cid);
      await db.course.create({
        data: {
          id: cid,
          code: `SC_${c}_${randomBytes(2).toString('hex')}`,
          title: `Scale Course ${c}`,
          price: 0,
          authorId: admin.id,
          organizationId: 'default-academic',
          status: 'PUBLISHED',
        },
      });
    }
    const program = await db.learningProgram.create({
      data: {
        id: uid('sc_prg'),
        code: uid('SCPRG'),
        title: 'Scale 50-Course Program',
        status: 'PUBLISHED',
        enrollmentMode: 'ASSIGNED_ONLY',
        courses: {
          create: courses.map((courseId, idx) => ({
            courseId,
            order: idx + 1,
            isRequired: true,
          })),
        },
      },
    });

    const learnerCourseLesson = await db.lesson.create({
      data: {
        id: uid('sc_les'),
        courseId: courses[0],
        title: 'Scale Lesson',
        content: 'Body',
        order: 1,
      },
    });

    const tiers = [10, 100, 500, 1000];
    const results: Array<{
      employees: number;
      pairs: number;
      durationMs: number;
      rssDeltaMb: number;
      hrLatenciesMs: number[];
      learnerLatenciesMs: number[];
    }> = [];

    let createdUsersCount = 0;
    const allUserIds: string[] = [];
    const orgUnit = await db.orgUnit.create({
      data: {
        id: uid('sc_ou'),
        code: uid('SCOU'),
        nameI18n: { en: 'Scale Unit', vi: 'Scale Unit', 'zh-TW': 'Scale Unit' },
        active: true,
      },
    });

    const rule = await db.courseAssignmentRule.create({
      data: {
        id: uid('sc_rule'),
        programId: program.id,
        targetType: 'GROUP',
        orgUnitIds: [orgUnit.id],
        policy: 'AUTO_ENROLL',
        dueAt: new Date('2027-09-01T00:00:00.000Z'),
        revision: 1,
      },
    });

    for (const targetEmployees of tiers) {
      const toCreate = targetEmployees - createdUsersCount;
      if (toCreate > 0) {
        const newIds: string[] = [];
        for (let i = 0; i < toCreate; i++) {
          newIds.push(uid('sc_u'));
        }
        await db.user.createMany({
          data: newIds.map((id, idx) => ({
            id,
            username: `sc_${createdUsersCount + idx}_${id.slice(-4)}`,
            email: `${id}@example.com`,
            password: 'hash',
            firstName: 'Scale',
            lastName: `U${createdUsersCount + idx}`,
            active: true,
            orgUnitId: orgUnit.id,
          })),
        });
        await db.membership.createMany({
          data: newIds.map((userId) => ({
            userId,
            organizationId: 'default-academic',
            role: 'learner',
            active: true,
          })),
        });
        const enrRows: Array<{
          id: string;
          userId: string;
          courseId: string;
          status: 'ACTIVE';
          dueAt: Date;
        }> = [];
        const srcRows: Array<{
          enrollmentId: string;
          organizationId: string;
          sourceType: 'PROGRAM_ASSIGNMENT';
          status: 'ACTIVE';
          sourceKey: string;
          assignmentRuleId: string;
          programId: string;
        }> = [];
        for (const userId of newIds) {
          for (const courseId of courses) {
            const eid = `enr-${userId}-${courseId}`;
            enrRows.push({
              id: eid,
              userId,
              courseId,
              status: 'ACTIVE',
              dueAt: new Date('2027-09-01T00:00:00.000Z'),
            });
            srcRows.push({
              enrollmentId: eid,
              organizationId: 'default-academic',
              sourceType: 'PROGRAM_ASSIGNMENT',
              status: 'ACTIVE',
              sourceKey: `PROGRAM_ASSIGNMENT:${rule.id}`,
              assignmentRuleId: rule.id,
              programId: program.id,
            });
          }
        }
        for (let i = 0; i < enrRows.length; i += 5000) {
          await db.enrollment.createMany({ data: enrRows.slice(i, i + 5000) });
          await db.enrollmentSource.createMany({
            data: srcRows.slice(i, i + 5000),
          });
        }
        allUserIds.push(...newIds);
        createdUsersCount = targetEmployees;
      }

      const rssBefore = process.memoryUsage().rss;
      const t0 = Date.now();
      const previewPromise = request(app.getHttpServer())
        .post(`/admin/course-assignments/${rule.id}/delete-preview`)
        .set('x-internal-api-key', internalKey())
        .set('Authorization', `Bearer ${token}`)
        .send({ expectedRevision: 1 });

      const hrLatenciesMs: number[] = [];
      const learnerLatenciesMs: number[] = [];
      let concurrentPromise: Promise<void> = Promise.resolve();

      if (targetEmployees === 1000) {
        concurrentPromise = (async () => {
          for (let i = 0; i < 3; i++) {
            const hrStart = Date.now();
            await targets.reconcileAutoEnrollForUser(allUserIds[i]);
            hrLatenciesMs.push(Date.now() - hrStart);

            const lStart = Date.now();
            await db.videoProgress.upsert({
              where: {
                userId_lessonId: {
                  userId: allUserIds[i],
                  lessonId: learnerCourseLesson.id,
                },
              },
              update: { watchTime: 10 + i },
              create: {
                userId: allUserIds[i],
                lessonId: learnerCourseLesson.id,
                courseId: courses[0],
                watchTime: 10 + i,
              },
            });
            learnerLatenciesMs.push(Date.now() - lStart);
          }
        })();
      }

      const [res] = await Promise.all([previewPromise, concurrentPromise]);
      const durationMs = Date.now() - t0;
      const rssDeltaMb = Math.round(
        (process.memoryUsage().rss - rssBefore) / (1024 * 1024),
      );

      expect(res.status).toBe(200);
      expect(res.body.summary.pairs.uniqueAffectedEmployees).toBe(
        targetEmployees,
      );
      expect(res.body.summary.pairs.totalAffectedPairs).toBe(
        targetEmployees * 50,
      );

      results.push({
        employees: targetEmployees,
        pairs: targetEmployees * 50,
        durationMs,
        rssDeltaMb,
        hrLatenciesMs,
        learnerLatenciesMs,
      });
    }

    const storageRows = await db.$queryRaw<Array<{ bytes: string }>>`
      SELECT (pg_total_relation_size('"AssignmentChangePreview"') + pg_total_relation_size('"AssignmentChangePreviewItem"'))::text AS bytes
    `;

    console.info(
      'PHASE_05B_SCALE_METRICS',
      JSON.stringify({
        results,
        previewStorageBytes: Number(storageRows[0]?.bytes ?? 0),
      }),
    );
  });
});
