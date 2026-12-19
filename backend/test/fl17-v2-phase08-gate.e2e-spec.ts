import { randomBytes } from 'crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AssignmentOperationsService } from '../src/admin/assignments/assignment-operations.service';
import { AssignmentOperationsWorker } from '../src/admin/assignments/assignment-operations.worker';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
} from './postgres-test-db';

describe('FL-17 V2 Phase 08 — Release 2 Acceptance Gate (G02–G05)', () => {
  jest.setTimeout(180_000);

  let iso: IsolatedPostgresTestDb;
  let app: INestApplication;
  let db: PrismaService;
  let jwt: JwtService;
  let worker: AssignmentOperationsWorker;

  const uid = (prefix: string) => `${prefix}-${randomBytes(4).toString('hex')}`;
  const internalKey = () =>
    process.env.INTERNAL_API_KEY || 'test-internal-api-key-fl17-v2-phase08';

  const apiPost = (path: string, token?: string) => {
    const req = request(app.getHttpServer())
      .post(path)
      .set('x-internal-api-key', internalKey());
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };
  const apiGet = (path: string, token?: string) => {
    const req = request(app.getHttpServer())
      .get(path)
      .set('x-internal-api-key', internalKey());
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };

  async function createActor(
    perms: string[],
    options?: {
      isSystemAdmin?: boolean;
      orgUnitId?: string | null;
      managedUnitId?: string | null;
      active?: boolean;
      academicMembershipActive?: boolean;
      canAccessConsole?: boolean;
      privateOrgId?: string;
    },
  ) {
    const userId = uid('actor');
    const roleId = uid('role');
    const permMap: Record<string, Record<string, boolean>> = {};
    for (const p of perms) {
      const [mod, act] = p.split(':');
      if (mod && act) {
        permMap[mod] = { ...(permMap[mod] ?? {}), [act]: true };
      }
    }
    await db.role.create({
      data: {
        id: roleId,
        code: uid('ROLE'),
        nameI18n: { en: 'Test Role', vi: 'Test Role', 'zh-TW': 'Test Role' },
        level: options?.isSystemAdmin ? 1 : 10,
        permissions: permMap,
        isSystemAdmin: options?.isSystemAdmin ?? false,
      },
    });
    await db.user.create({
      data: {
        id: userId,
        username: uid('user'),
        email: `${uid('u')}@example.com`,
        password: 'hash',
        firstName: 'Actor',
        lastName: 'Tester',
        role: options?.isSystemAdmin ? 'admin' : 'user',
        active: options?.active ?? true,
        canAccessConsole: options?.canAccessConsole ?? true,
        orgUnitId: options?.orgUnitId ?? null,
      },
    });
    await db.userRole.create({ data: { userId, roleId } });
    if (options?.academicMembershipActive !== false) {
      await db.membership.create({
        data: {
          userId,
          organizationId: 'default-academic',
          role: options?.isSystemAdmin ? 'ADMIN' : 'LEARNER',
          active: true,
        },
      });
    } else {
      await db.membership.create({
        data: {
          userId,
          organizationId: 'default-academic',
          role: 'LEARNER',
          active: false,
        },
      });
    }
    if (options?.privateOrgId) {
      await db.membership.create({
        data: {
          userId,
          organizationId: options.privateOrgId,
          role: 'ADMIN',
          active: true,
        },
      });
    }
    if (options?.managedUnitId) {
      await db.orgUnit.update({
        where: { id: options.managedUnitId },
        data: { managerUserId: userId },
      });
    }
    const session = await db.authSession.create({
      data: { userId, expiresAt: new Date(Date.now() + 3600_000) },
    });
    const token = jwt.sign({
      sub: userId,
      jti: session.id,
    });
    return { userId, roleId, token };
  }

  async function createLearner(orgUnitId: string | null) {
    const userId = uid('learner');
    await db.user.create({
      data: {
        id: userId,
        username: uid('lrn'),
        email: `${uid('lrn')}@example.com`,
        password: 'hash',
        firstName: 'Learner',
        lastName: 'User',
        role: 'user',
        active: true,
        canAccessConsole: false,
        orgUnitId,
      },
    });
    await db.membership.create({
      data: {
        userId,
        organizationId: 'default-academic',
        role: 'LEARNER',
        active: true,
      },
    });
    return userId;
  }

  beforeAll(async () => {
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'fl17-v2-phase08-jwt-secret-key-32bytes-min';
    process.env.INTERNAL_API_KEY = internalKey();
    process.env.ASSIGNMENT_OPERATIONS_WORKER_ENABLED = 'false';

    iso = createIsolatedPostgresTestDb('fl17_v2_p08');
    db = iso.db;

    await db.organization.upsert({
      where: { id: 'default-academic' },
      update: {},
      create: {
        id: 'default-academic',
        name: 'Academic Learning',
      },
    });
    await db.tenantConfig.upsert({
      where: { id: 'default' },
      update: {},
      create: { id: 'default' },
    });

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(db)
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    jwt = app.get(JwtService);
    worker = app.get(AssignmentOperationsWorker);
  });

  afterAll(async () => {
    await app?.close();
    await iso?.cleanup();
  });

  it('G02: enforces complete authorization and academic isolation matrix across FL-17 V2 endpoints', async () => {
    const unitAParent = uid('unitAParent');
    const unitA = uid('unitA');
    const unitB = uid('unitB');
    const privOrg = uid('privOrg');
    await db.orgUnit.createMany({
      data: [
        {
          id: unitAParent,
          code: unitAParent,
          nameI18n: { en: 'Unit A Parent' },
          active: true,
        },
        {
          id: unitA,
          code: unitA,
          parentId: unitAParent,
          nameI18n: { en: 'Unit A' },
          active: true,
        },
        { id: unitB, code: unitB, nameI18n: { en: 'Unit B' }, active: true },
      ],
    });
    await db.organization.create({
      data: { id: privOrg, name: 'Private Org' },
    });

    const sysAdmin = await createActor([], { isSystemAdmin: true });
    const learner = await createActor([], { canAccessConsole: false });
    const viewOnly = await createActor(['course_assignment:view']);
    const updateOnly = await createActor([
      'course_assignment:update',
      'course_assignment:view',
    ]);
    const createOnly = await createActor(
      ['course_assignment:create', 'course_assignment:view'],
      {
        managedUnitId: unitAParent,
      },
    );
    const deleteOnly = await createActor(
      ['course_assignment:delete', 'course_assignment:view'],
      {
        managedUnitId: unitA,
      },
    );
    const noManagedUnitsAdmin = await createActor([
      'course_assignment:view',
      'course_assignment:create',
      'course_assignment:delete',
    ]);
    const inactiveUser = await createActor(['course_assignment:view'], {
      isSystemAdmin: true,
      active: false,
    });
    const inactiveMembership = await createActor(['course_assignment:view'], {
      isSystemAdmin: true,
      academicMembershipActive: false,
    });
    const privateOrgActor = await createActor(['course_assignment:view'], {
      academicMembershipActive: false,
      privateOrgId: privOrg,
    });

    const course = await db.course.create({
      data: {
        id: uid('crs'),
        code: uid('CRS'),
        title: 'G02 Course',
        price: 0,
        authorId: sysAdmin.userId,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
        isPublic: true,
        enrollmentMode: 'ASSIGNED_ONLY',
      },
    });
    const privCourse = await db.course.create({
      data: {
        id: uid('pcrs'),
        code: uid('PCRS'),
        title: 'Private Course',
        price: 0,
        authorId: sysAdmin.userId,
        organizationId: privOrg,
        status: 'PUBLISHED',
        isPublic: false,
        enrollmentMode: 'ASSIGNED_ONLY',
      },
    });

    const learnerA = await createLearner(unitA);
    const learnerB = await createLearner(unitB);

    const rule = await db.courseAssignmentRule.create({
      data: {
        id: uid('rule'),
        courseId: course.id,
        targetType: 'INDIVIDUAL',
        userIds: [learnerA],
        policy: 'AUTO_ENROLL',
        createdById: sysAdmin.userId,
      },
    });
    const privRule = await db.courseAssignmentRule.create({
      data: {
        id: uid('prule'),
        courseId: privCourse.id,
        targetType: 'INDIVIDUAL',
        userIds: [learnerA],
        policy: 'AUTO_ENROLL',
        createdById: sysAdmin.userId,
      },
    });

    const enrA = await db.enrollment.create({
      data: {
        id: uid('enrA'),
        userId: learnerA,
        courseId: course.id,
        status: 'ACTIVE',
      },
    });
    const enrB = await db.enrollment.create({
      data: {
        id: uid('enrB'),
        userId: learnerB,
        courseId: course.id,
        status: 'ACTIVE',
      },
    });
    const enrPriv = await db.enrollment.create({
      data: {
        id: uid('enrPriv'),
        userId: learnerA,
        courseId: privCourse.id,
        status: 'ACTIVE',
      },
    });

    expect((await apiGet('/admin/enrollments')).status).toBe(401);
    expect((await apiGet('/admin/enrollments', learner.token)).status).toBe(
      403,
    );
    expect(
      (await apiGet('/admin/enrollments', inactiveUser.token)).status,
    ).toBe(401);
    expect(
      (await apiGet('/admin/enrollments', inactiveMembership.token)).status,
    ).toBe(403);
    expect(
      (await apiGet('/admin/enrollments', privateOrgActor.token)).status,
    ).toBe(403);
    expect(
      (await apiGet('/admin/enrollments', noManagedUnitsAdmin.token)).status,
    ).toBe(403);

    expect(
      (
        await apiPost(
          `/admin/course-assignments/${rule.id}/edit-preview`,
          viewOnly.token,
        ).send({
          expectedRevision: 1,
          policy: 'SELF_ENROLL',
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await apiPost(
          `/admin/course-assignments/${rule.id}/delete-preview`,
          updateOnly.token,
        ).send({ expectedRevision: 1 })
      ).status,
    ).toBe(403);
    expect(
      (
        await apiPost(
          `/admin/course-assignments/${privRule.id}/edit-preview`,
          sysAdmin.token,
        ).send({
          expectedRevision: 1,
          policy: 'SELF_ENROLL',
        })
      ).status,
    ).toBe(404);

    const previewRes = await apiPost(
      `/admin/course-assignments/${rule.id}/edit-preview`,
      updateOnly.token,
    ).send({
      expectedRevision: 1,
      policy: 'AUTO_ENROLL',
      targetType: 'INDIVIDUAL',
      userIds: [learnerA, learnerB],
      orgUnitIds: [],
      roleIds: [],
    });
    expect(previewRes.status).toBe(200);

    const validateRes = await apiPost(
      `/admin/assignment-previews/${previewRes.body.previewId}/validate`,
      updateOnly.token,
    ).send({
      previewHash: previewRes.body.previewHash,
      expectedRevision: previewRes.body.ruleRevision,
    });
    expect(validateRes.status).toBe(200);
    expect(validateRes.body.executionEnabled).toBe(true);

    expect(
      (
        await apiPost(
          `/admin/course-assignments/${rule.id}/operations/edit`,
          updateOnly.token,
        ).send({
          previewId: previewRes.body.previewId,
          previewHash: previewRes.body.previewHash,
          expectedRevision: previewRes.body.ruleRevision,
          idempotencyKey: uid('idem-upd'),
          removalMode: 'RETAIN_ENROLLMENTS',
          proposedPayload: {
            policy: 'AUTO_ENROLL',
            targetType: 'INDIVIDUAL',
            userIds: [learnerA, learnerB],
            orgUnitIds: [],
            roleIds: [],
          },
        })
      ).status,
    ).toBe(403);

    const revokePreview = await apiPost(
      `/admin/course-assignments/${rule.id}/edit-preview`,
      updateOnly.token,
    ).send({
      expectedRevision: 1,
      policy: 'SELF_ENROLL',
      targetType: 'INDIVIDUAL',
      userIds: [learnerA],
      orgUnitIds: [],
      roleIds: [],
    });
    expect(revokePreview.status).toBe(200);
    expect(
      (
        await apiPost(
          `/admin/course-assignments/${rule.id}/operations/edit`,
          updateOnly.token,
        ).send({
          previewId: revokePreview.body.previewId,
          previewHash: revokePreview.body.previewHash,
          expectedRevision: revokePreview.body.ruleRevision,
          idempotencyKey: uid('idem-del'),
          removalMode: 'REVOKE_ELIGIBLE',
          proposedPayload: {
            policy: 'SELF_ENROLL',
            targetType: 'INDIVIDUAL',
            userIds: [learnerA],
            orgUnitIds: [],
            roleIds: [],
          },
        })
      ).status,
    ).toBe(403);

    expect(
      (
        await apiPost(
          `/admin/enrollments/${enrB.id}/cancel`,
          deleteOnly.token,
        ).send({
          reason: 'Out of scope',
          expectedUpdatedAt: enrB.updatedAt.toISOString(),
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await apiPost(
          `/admin/enrollments/${enrPriv.id}/cancel`,
          sysAdmin.token,
        ).send({
          reason: 'Cross org',
          expectedUpdatedAt: enrPriv.updatedAt.toISOString(),
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await apiPost(
          `/admin/enrollments/${enrA.id}/cancel`,
          createOnly.token,
        ).send({
          reason: 'Wrong perm',
          expectedUpdatedAt: enrA.updatedAt.toISOString(),
        })
      ).status,
    ).toBe(403);

    const cancelRes = await apiPost(
      `/admin/enrollments/${enrA.id}/cancel`,
      deleteOnly.token,
    ).send({
      reason: 'In scope cancel',
      expectedUpdatedAt: enrA.updatedAt.toISOString(),
    });
    expect(cancelRes.status).toBe(200);

    expect(
      (
        await apiPost(
          `/admin/enrollments/${enrA.id}/reactivate`,
          deleteOnly.token,
        ).send({
          reason: 'Wrong perm',
          expectedUpdatedAt: cancelRes.body.updatedAt,
        })
      ).status,
    ).toBe(403);

    const reactivateRes = await apiPost(
      `/admin/enrollments/${enrA.id}/reactivate`,
      createOnly.token,
    ).send({
      reason: 'In scope reactivate',
      expectedUpdatedAt: cancelRes.body.updatedAt,
    });
    expect(reactivateRes.status).toBe(200);
    expect(reactivateRes.body.id).toBe(enrA.id);
    expect(reactivateRes.body.status).toBe('ACTIVE');
  });

  it('G03: resolves program PENDING requests across batch boundaries and prevents worker overwrite of concurrent admin cancel/reactivate', async () => {
    const sysAdmin = await createActor([], { isSystemAdmin: true });
    const unit = uid('unit');
    await db.orgUnit.create({
      data: { id: unit, code: unit, nameI18n: { en: 'Unit' }, active: true },
    });
    const learner1 = await createLearner(unit);
    const learner2 = await createLearner(unit);

    const c1 = await db.course.create({
      data: {
        id: uid('c1'),
        code: uid('C1'),
        title: 'Prog Course 1',
        price: 0,
        authorId: sysAdmin.userId,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
        isPublic: true,
        enrollmentMode: 'APPROVAL_REQUIRED',
      },
    });
    const c2 = await db.course.create({
      data: {
        id: uid('c2'),
        code: uid('C2'),
        title: 'Prog Course 2',
        price: 0,
        authorId: sysAdmin.userId,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
        isPublic: true,
        enrollmentMode: 'APPROVAL_REQUIRED',
      },
    });
    const program = await db.learningProgram.create({
      data: {
        id: uid('prog'),
        code: uid('PROG'),
        title: 'Multi-Course Program',
        status: 'PUBLISHED',
        courses: {
          create: [
            { courseId: c1.id, order: 0 },
            { courseId: c2.id, order: 1 },
          ],
        },
      },
    });
    const progRule = await db.courseAssignmentRule.create({
      data: {
        id: uid('prule'),
        programId: program.id,
        targetType: 'INDIVIDUAL',
        userIds: [learner1],
        policy: 'APPROVAL_REQUIRED',
        createdById: sysAdmin.userId,
      },
    });
    const progReq = await db.enrollmentRequest.create({
      data: {
        id: uid('preq'),
        userId: learner1,
        programId: program.id,
        status: 'PENDING',
      },
    });

    const editPrev = await apiPost(
      `/admin/course-assignments/${progRule.id}/edit-preview`,
      sysAdmin.token,
    ).send({
      expectedRevision: 1,
      policy: 'AUTO_ENROLL',
      targetType: 'INDIVIDUAL',
      userIds: [learner1],
      orgUnitIds: [],
      roleIds: [],
    });
    expect(editPrev.status).toBe(200);

    const editConfirm = await apiPost(
      `/admin/course-assignments/${progRule.id}/operations/edit`,
      sysAdmin.token,
    ).send({
      previewId: editPrev.body.previewId,
      previewHash: editPrev.body.previewHash,
      expectedRevision: editPrev.body.ruleRevision,
      idempotencyKey: uid('idem-prog'),
      proposedPayload: {
        policy: 'AUTO_ENROLL',
        targetType: 'INDIVIDUAL',
        userIds: [learner1],
        orgUnitIds: [],
        roleIds: [],
      },
    });
    expect(editConfirm.status).toBe(201);

    await worker.tick({ batchSize: 1 });

    const reqAfter = await db.enrollmentRequest.findUnique({
      where: { id: progReq.id },
    });
    expect(reqAfter?.status).toBe('APPROVED');
    expect(reqAfter?.reviewedById).toBeNull();

    const enrC1 = await db.enrollment.findUnique({
      where: { userId_courseId: { userId: learner1, courseId: c1.id } },
      include: { sources: true },
    });
    expect(enrC1?.status).toBe('ACTIVE');
    expect(
      enrC1?.sources.some((s) => s.sourceType === 'APPROVAL_REQUEST'),
    ).toBe(false);
    expect(
      enrC1?.sources.some((s) => s.sourceType === 'PROGRAM_ASSIGNMENT'),
    ).toBe(true);

    const revRule = await db.courseAssignmentRule.create({
      data: {
        id: uid('rrule'),
        courseId: c1.id,
        targetType: 'INDIVIDUAL',
        userIds: [learner2],
        policy: 'AUTO_ENROLL',
        createdById: sysAdmin.userId,
      },
    });
    const enr2 = await db.enrollment.create({
      data: {
        id: uid('enr2'),
        userId: learner2,
        courseId: c1.id,
        status: 'ACTIVE',
      },
    });
    await db.enrollmentSource.create({
      data: {
        enrollmentId: enr2.id,
        organizationId: 'default-academic',
        sourceType: 'COURSE_ASSIGNMENT',
        status: 'ACTIVE',
        sourceKey: `COURSE_ASSIGNMENT:${revRule.id}`,
        assignmentRuleId: revRule.id,
      },
    });

    const delPrev = await apiPost(
      `/admin/course-assignments/${revRule.id}/delete-preview`,
      sysAdmin.token,
    ).send({ expectedRevision: 1 });
    expect(delPrev.status).toBe(200);

    const delOp = await apiPost(
      `/admin/course-assignments/${revRule.id}/operations/delete`,
      sysAdmin.token,
    ).send({
      previewId: delPrev.body.previewId,
      previewHash: delPrev.body.previewHash,
      expectedRevision: delPrev.body.ruleRevision,
      actionMode: 'DELETE_RULE_REVOKE_ELIGIBLE',
      idempotencyKey: uid('idem-del-react'),
    });
    expect(delOp.status).toBe(201);

    await worker.tick({
      batchSize: 1,
      hooks: {
        beforeEffects: async () => {
          await db.enrollmentSource.create({
            data: {
              enrollmentId: enr2.id,
              organizationId: 'default-academic',
              sourceType: 'ADMIN_MANUAL',
              status: 'ACTIVE',
              sourceKey: `ADMIN_MANUAL:${sysAdmin.userId}`,
              grantedById: sysAdmin.userId,
            },
          });
        },
      },
    });

    const enr2After = await db.enrollment.findUnique({
      where: { id: enr2.id },
    });
    expect(enr2After?.status).toBe('ACTIVE');
  });

  it('G03: keeps program PENDING request PENDING across batch boundaries when an earlier APPLIED enrollment is cancelled before the final batch', async () => {
    const sysAdmin = await createActor([], { isSystemAdmin: true });
    const unit = uid('unit');
    await db.orgUnit.create({
      data: { id: unit, code: unit, nameI18n: { en: 'Unit' }, active: true },
    });
    const learner = await createLearner(unit);

    const c1 = await db.course.create({
      data: {
        id: uid('c1'),
        code: uid('C1'),
        title: 'Prog Cancel Course 1',
        price: 0,
        authorId: sysAdmin.userId,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
        isPublic: true,
        enrollmentMode: 'APPROVAL_REQUIRED',
      },
    });
    const c2 = await db.course.create({
      data: {
        id: uid('c2'),
        code: uid('C2'),
        title: 'Prog Cancel Course 2',
        price: 0,
        authorId: sysAdmin.userId,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
        isPublic: true,
        enrollmentMode: 'APPROVAL_REQUIRED',
      },
    });
    const program = await db.learningProgram.create({
      data: {
        id: uid('prog'),
        code: uid('PROG'),
        title: 'Multi-Course Cancel Program',
        status: 'PUBLISHED',
        courses: {
          create: [
            { courseId: c1.id, order: 0 },
            { courseId: c2.id, order: 1 },
          ],
        },
      },
    });
    const progRule = await db.courseAssignmentRule.create({
      data: {
        id: uid('prule'),
        programId: program.id,
        targetType: 'INDIVIDUAL',
        userIds: [learner],
        policy: 'APPROVAL_REQUIRED',
        createdById: sysAdmin.userId,
      },
    });
    const progReq = await db.enrollmentRequest.create({
      data: {
        id: uid('preq'),
        userId: learner,
        programId: program.id,
        status: 'PENDING',
      },
    });

    const editPrev = await apiPost(
      `/admin/course-assignments/${progRule.id}/edit-preview`,
      sysAdmin.token,
    ).send({
      expectedRevision: 1,
      policy: 'AUTO_ENROLL',
      targetType: 'INDIVIDUAL',
      userIds: [learner],
      orgUnitIds: [],
      roleIds: [],
    });
    expect(editPrev.status).toBe(200);

    const editConfirm = await apiPost(
      `/admin/course-assignments/${progRule.id}/operations/edit`,
      sysAdmin.token,
    ).send({
      previewId: editPrev.body.previewId,
      previewHash: editPrev.body.previewHash,
      expectedRevision: editPrev.body.ruleRevision,
      idempotencyKey: uid('idem-prog-cancel'),
      proposedPayload: {
        policy: 'AUTO_ENROLL',
        targetType: 'INDIVIDUAL',
        userIds: [learner],
        orgUnitIds: [],
        roleIds: [],
      },
    });
    expect(editConfirm.status).toBe(201);

    const opsService = app.get(AssignmentOperationsService);
    const claimed = await opsService.claimNextOperation(opsService.workerId);
    expect(claimed).not.toBeNull();
    let manifestReady = claimed!.manifestSealed;
    while (!manifestReady) {
      const prep = await opsService.prepareOperationManifest(claimed!, {
        workerId: opsService.workerId,
      });
      manifestReady = prep.manifestSealed;
    }

    const batch1 = await opsService.processOperationBatch(claimed!, {
      workerId: opsService.workerId,
      batchSize: 1,
    });
    expect(batch1.completed).toBe(false);

    const activeFirst = await db.enrollment.findFirst({
      where: { userId: learner, status: 'ACTIVE' },
    });
    expect(activeFirst).not.toBeNull();

    const cancelRes = await apiPost(
      `/admin/enrollments/${activeFirst!.id}/cancel`,
      sysAdmin.token,
    ).send({
      reason: 'Cancelled before second batch',
      expectedUpdatedAt: activeFirst!.updatedAt.toISOString(),
    });
    expect(cancelRes.status).toBe(200);

    await opsService.releaseLeaseOnShutdown(claimed!);
    await worker.tick({ batchSize: 1 });

    const reqAfter = await db.enrollmentRequest.findUnique({
      where: { id: progReq.id },
    });
    expect(reqAfter?.status).toBe('PENDING');
    expect(reqAfter?.reviewedById).toBeNull();
  });

  it('G04 & G05: pauses on duplicate rule at finalization, protects offline check-in drift, and never auto-restores cancelled seats on reactivate', async () => {
    const sysAdmin = await createActor([], { isSystemAdmin: true });
    const unit = uid('unit');
    await db.orgUnit.create({
      data: { id: unit, code: unit, nameI18n: { en: 'Unit' }, active: true },
    });
    const learner = await createLearner(unit);

    const offlineCourse = await db.course.create({
      data: {
        id: uid('ocrs'),
        code: uid('OCRS'),
        title: 'Offline Course',
        price: 0,
        authorId: sysAdmin.userId,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
        isPublic: false,
        deliveryMode: 'OFFLINE',
        enrollmentMode: 'ASSIGNED_ONLY',
      },
    });
    const session = await db.offlineSession.create({
      data: {
        id: uid('sess'),
        courseId: offlineCourse.id,
        title: 'Session 1',
        startsAt: new Date(Date.now() + 86400_000),
        endsAt: new Date(Date.now() + 90000_000),
        capacity: 10,
        status: 'SCHEDULED',
        proctorUserId: sysAdmin.userId,
        qrSecret: uid('qr'),
      },
    });
    const rule = await db.courseAssignmentRule.create({
      data: {
        id: uid('orule'),
        courseId: offlineCourse.id,
        targetType: 'INDIVIDUAL',
        userIds: [learner],
        policy: 'AUTO_ENROLL',
        createdById: sysAdmin.userId,
      },
    });
    const enr = await db.enrollment.create({
      data: {
        id: uid('oenr'),
        userId: learner,
        courseId: offlineCourse.id,
        status: 'ACTIVE',
      },
    });
    await db.enrollmentSource.create({
      data: {
        enrollmentId: enr.id,
        organizationId: 'default-academic',
        sourceType: 'COURSE_ASSIGNMENT',
        status: 'ACTIVE',
        sourceKey: `COURSE_ASSIGNMENT:${rule.id}`,
        assignmentRuleId: rule.id,
      },
    });
    const att = await db.offlineAttendance.create({
      data: {
        id: uid('att'),
        sessionId: session.id,
        userId: learner,
        status: 'REGISTERED',
      },
    });

    const delPrev = await apiPost(
      `/admin/course-assignments/${rule.id}/delete-preview`,
      sysAdmin.token,
    ).send({ expectedRevision: 1 });
    expect(delPrev.status).toBe(200);

    const delOp = await apiPost(
      `/admin/course-assignments/${rule.id}/operations/delete`,
      sysAdmin.token,
    ).send({
      previewId: delPrev.body.previewId,
      previewHash: delPrev.body.previewHash,
      expectedRevision: delPrev.body.ruleRevision,
      actionMode: 'DELETE_RULE_REVOKE_ELIGIBLE',
      offlineSeatConsent: true,
      idempotencyKey: uid('idem-off-drift'),
    });
    expect(delOp.status).toBe(201);

    await worker.tick({
      hooks: {
        beforeEffects: async () => {
          await db.offlineAttendance.update({
            where: { id: att.id },
            data: {
              status: 'CHECKED_IN',
              checkedInAt: new Date(),
              learnerSignatureKey: 'sig/test.png',
            },
          });
        },
      },
    });

    const opAfter = await apiGet(
      `/admin/assignment-operations/${delOp.body.id}`,
      sysAdmin.token,
    );
    expect(opAfter.status).toBe(200);
    expect(['NEEDS_REVIEW', 'COMPLETED']).toContain(opAfter.body.status);

    const attAfter = await db.offlineAttendance.findUnique({
      where: { id: att.id },
    });
    expect(attAfter?.status).toBe('CHECKED_IN');
    expect(attAfter?.learnerSignatureKey).toBe('sig/test.png');

    const enrAfter = await db.enrollment.findUnique({ where: { id: enr.id } });
    expect(enrAfter?.status).toBe('ACTIVE');

    const learner2 = await createLearner(unit);
    const enr2 = await db.enrollment.create({
      data: {
        id: uid('oenr2'),
        userId: learner2,
        courseId: offlineCourse.id,
        status: 'ACTIVE',
      },
    });
    const att2 = await db.offlineAttendance.create({
      data: {
        id: uid('att2'),
        sessionId: session.id,
        userId: learner2,
        status: 'REGISTERED',
      },
    });
    const cancelNoConsent = await apiPost(
      `/admin/enrollments/${enr2.id}/cancel`,
      sysAdmin.token,
    ).send({
      reason: 'Cancel with seat',
      expectedUpdatedAt: enr2.updatedAt.toISOString(),
    });
    expect(cancelNoConsent.status).toBe(400);
    expect(cancelNoConsent.body.code).toBe('OFFLINE_SEAT_CONSENT_REQUIRED');

    const cancelWithConsent = await apiPost(
      `/admin/enrollments/${enr2.id}/cancel`,
      sysAdmin.token,
    ).send({
      reason: 'Cancel with consent',
      expectedUpdatedAt: enr2.updatedAt.toISOString(),
      offlineSeatConsent: true,
    });
    expect(cancelWithConsent.status).toBe(200);

    const reactivate2 = await apiPost(
      `/admin/enrollments/${enr2.id}/reactivate`,
      sysAdmin.token,
    ).send({
      reason: 'Reactivate check seat',
      expectedUpdatedAt: cancelWithConsent.body.updatedAt,
    });
    expect(reactivate2.status).toBe(200);

    const att2After = await db.offlineAttendance.findUnique({
      where: { id: att2.id },
    });
    expect(att2After?.status).toBe('CANCELLED');

    const ruleA = await db.courseAssignmentRule.create({
      data: {
        id: uid('ruleA'),
        courseId: offlineCourse.id,
        targetType: 'INDIVIDUAL',
        userIds: [learner],
        policy: 'SELF_ENROLL',
        note: 'Dup target',
        createdById: sysAdmin.userId,
      },
    });
    const prevA = await apiPost(
      `/admin/course-assignments/${ruleA.id}/edit-preview`,
      sysAdmin.token,
    ).send({
      expectedRevision: 1,
      policy: 'APPROVAL_REQUIRED',
      targetType: 'INDIVIDUAL',
      userIds: [learner],
      orgUnitIds: [],
      roleIds: [],
      note: 'Dup target',
    });
    expect(prevA.status).toBe(200);

    const opA = await apiPost(
      `/admin/course-assignments/${ruleA.id}/operations/edit`,
      sysAdmin.token,
    ).send({
      previewId: prevA.body.previewId,
      previewHash: prevA.body.previewHash,
      expectedRevision: prevA.body.ruleRevision,
      idempotencyKey: uid('idem-dup'),
      proposedPayload: {
        policy: 'APPROVAL_REQUIRED',
        targetType: 'INDIVIDUAL',
        userIds: [learner],
        orgUnitIds: [],
        roleIds: [],
        note: 'Dup target',
      },
    });
    expect(opA.status).toBe(201);

    const dupRule = await db.courseAssignmentRule.create({
      data: {
        id: uid('ruleB'),
        courseId: offlineCourse.id,
        targetType: 'INDIVIDUAL',
        userIds: [learner],
        policy: 'APPROVAL_REQUIRED',
        note: 'Dup target',
        createdById: sysAdmin.userId,
      },
    });

    await worker.tick();
    const opAAfter = await apiGet(
      `/admin/assignment-operations/${opA.body.id}`,
      sysAdmin.token,
    );
    expect(opAAfter.status).toBe(200);
    expect(opAAfter.body.status).toBe('NEEDS_REVIEW');
    expect(opAAfter.body.failureCode).toBe('DUPLICATE_ASSIGNMENT_RULE');

    await db.courseAssignmentRule.delete({ where: { id: dupRule.id } });
    const retryOpA = await apiPost(
      `/admin/assignment-operations/${opA.body.id}/retry`,
      sysAdmin.token,
    ).send({});
    expect(retryOpA.status).toBe(200);
    await worker.tick();

    const opAFinal = await apiGet(
      `/admin/assignment-operations/${opA.body.id}`,
      sysAdmin.token,
    );
    expect(opAFinal.status).toBe(200);
    expect(opAFinal.body.status).toBe('COMPLETED');
  });

  it('characterizes operation permission derivation across admission, worker revocation, retry, and cancel', async () => {
    const unit = await db.orgUnit.create({
      data: {
        id: uid('unit'),
        code: uid('U'),
        nameI18n: { en: 'Char Unit' },
        active: true,
      },
    });
    const learner = await createActor([], { orgUnitId: unit.id });
    const learner2 = await createActor([], { orgUnitId: unit.id });
    const updaterOnly = await createActor([
      'course_assignment:view',
      'course_assignment:update',
    ]);
    const fullOperator = await createActor([
      'course_assignment:view',
      'course_assignment:create',
      'course_assignment:update',
      'course_assignment:delete',
    ]);
    const course = await db.course.create({
      data: {
        id: uid('course'),
        code: uid('CCRS'),
        title: 'Char Course',
        price: 0,
        authorId: fullOperator.userId,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
        isPublic: false,
        enrollmentMode: 'ASSIGNED_ONLY',
      },
    });

    const rule = await db.courseAssignmentRule.create({
      data: {
        id: uid('rule-char'),
        courseId: course.id,
        targetType: 'INDIVIDUAL',
        userIds: [learner.userId],
        policy: 'AUTO_ENROLL',
        note: 'Char rule',
        createdById: fullOperator.userId,
      },
    });
    await db.enrollment.create({
      data: {
        id: uid('enr-char'),
        userId: learner.userId,
        courseId: course.id,
        status: 'ACTIVE',
      },
    });

    const delPreview = await apiPost(
      `/admin/course-assignments/${rule.id}/delete-preview`,
      fullOperator.token,
    ).send({ expectedRevision: 1 });
    expect(delPreview.status).toBe(200);

    const delDenied = await apiPost(
      `/admin/course-assignments/${rule.id}/operations/delete`,
      updaterOnly.token,
    ).send({
      previewId: delPreview.body.previewId,
      previewHash: delPreview.body.previewHash,
      expectedRevision: delPreview.body.ruleRevision,
      actionMode: 'DELETE_RULE_KEEP_ENROLLMENTS',
      idempotencyKey: uid('idem-del-denied'),
    });
    expect(delDenied.status).toBe(403);

    const delOp = await apiPost(
      `/admin/course-assignments/${rule.id}/operations/delete`,
      fullOperator.token,
    ).send({
      previewId: delPreview.body.previewId,
      previewHash: delPreview.body.previewHash,
      expectedRevision: delPreview.body.ruleRevision,
      actionMode: 'DELETE_RULE_KEEP_ENROLLMENTS',
      idempotencyKey: uid('idem-del-ok'),
    });
    expect(delOp.status).toBe(201);

    const cancelDenied = await apiPost(
      `/admin/assignment-operations/${delOp.body.id}/cancel`,
      updaterOnly.token,
    ).send({});
    expect(cancelDenied.status).toBe(403);

    const cancelOk = await apiPost(
      `/admin/assignment-operations/${delOp.body.id}/cancel`,
      fullOperator.token,
    ).send({});
    expect(cancelOk.status).toBe(200);
    expect(cancelOk.body.status).toBe('CANCELLED');

    const editPreview = await apiPost(
      `/admin/course-assignments/${rule.id}/edit-preview`,
      fullOperator.token,
    ).send({
      expectedRevision: 1,
      policy: 'APPROVAL_REQUIRED',
      targetType: 'INDIVIDUAL',
      userIds: [learner2.userId],
      orgUnitIds: [],
      roleIds: [],
      note: 'Revoke eligible char',
    });
    expect(editPreview.status).toBe(200);

    const editDenied = await apiPost(
      `/admin/course-assignments/${rule.id}/operations/edit`,
      updaterOnly.token,
    ).send({
      previewId: editPreview.body.previewId,
      previewHash: editPreview.body.previewHash,
      expectedRevision: editPreview.body.ruleRevision,
      removalMode: 'REVOKE_ELIGIBLE',
      idempotencyKey: uid('idem-edit-denied'),
      proposedPayload: {
        policy: 'APPROVAL_REQUIRED',
        targetType: 'INDIVIDUAL',
        userIds: [learner2.userId],
        orgUnitIds: [],
        roleIds: [],
        note: 'Revoke eligible char',
      },
    });
    expect(editDenied.status).toBe(403);

    const editOp = await apiPost(
      `/admin/course-assignments/${rule.id}/operations/edit`,
      fullOperator.token,
    ).send({
      previewId: editPreview.body.previewId,
      previewHash: editPreview.body.previewHash,
      expectedRevision: editPreview.body.ruleRevision,
      removalMode: 'REVOKE_ELIGIBLE',
      idempotencyKey: uid('idem-edit-ok'),
      proposedPayload: {
        policy: 'APPROVAL_REQUIRED',
        targetType: 'INDIVIDUAL',
        userIds: [learner2.userId],
        orgUnitIds: [],
        roleIds: [],
        note: 'Revoke eligible char',
      },
    });
    expect(editOp.status).toBe(201);

    await db.role.update({
      where: { id: fullOperator.roleId },
      data: {
        permissions: {
          course_assignment: { view: true, create: true, update: true },
        },
      },
    });

    await worker.tick();

    const opRevoked = await apiGet(
      `/admin/assignment-operations/${editOp.body.id}`,
      fullOperator.token,
    );
    expect(opRevoked.status).toBe(200);
    expect(opRevoked.body.status).toBe('NEEDS_REVIEW');
    expect(opRevoked.body.failureCode).toBe('ACTOR_PERMISSION_REVOKED');
    expect(String(opRevoked.body.failureMessage)).toContain(
      'course_assignment:delete',
    );

    const retryDenied = await apiPost(
      `/admin/assignment-operations/${editOp.body.id}/retry`,
      updaterOnly.token,
    ).send({});
    expect(retryDenied.status).toBe(403);

    await db.role.update({
      where: { id: fullOperator.roleId },
      data: {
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

    const retryOk = await apiPost(
      `/admin/assignment-operations/${editOp.body.id}/retry`,
      fullOperator.token,
    ).send({});
    expect(retryOk.status).toBe(200);

    await worker.tick();

    const opCompleted = await apiGet(
      `/admin/assignment-operations/${editOp.body.id}`,
      fullOperator.token,
    );
    expect(opCompleted.status).toBe(200);
    expect(opCompleted.body.status).toBe('COMPLETED');
  });
});
