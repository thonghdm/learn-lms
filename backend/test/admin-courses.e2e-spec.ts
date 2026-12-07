import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { jwtConstants } from '../src/auth/constants';
import { PrismaService } from '../src/prisma/prisma.service';
import { createIsolatedPostgresTestDb, IsolatedPostgresTestDb } from './postgres-test-db';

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

    adminId = admin.id;
    instructorId = instructor.id;
    studentId = student.id;
    adminToken = jwt.sign({ sub: admin.id });
    studentToken = jwt.sign({ sub: student.id });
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

    // Publish via status endpoint
    const published = await request(app.getHttpServer())
      .patch(`/admin/courses/${courseId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'PUBLISHED' })
      .expect(200);

    expect(published.body.status).toBe('PUBLISHED');
    expect(published.body.isPublished).toBe(true);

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
