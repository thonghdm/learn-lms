const { execFileSync } = require('node:child_process');
const { join } = require('node:path');
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url || !url.includes('55439')) {
    throw new Error('DATABASE_URL must point to isolated port 55439');
  }
  const parsed = new URL(url);
  const schema = parsed.searchParams.get('schema');
  if (!schema || !schema.includes('smoke')) {
    throw new Error('DATABASE_URL must use a smoke schema');
  }

  const prisma = new PrismaClient({ datasources: { db: { url } } });
  const mode = process.argv[2] || 'seed';

  if (mode === 'cleanup') {
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await prisma.$disconnect();
    return;
  }

  await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await prisma.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  await prisma.$disconnect();

  const backendDir = join(__dirname, '..');
  execFileSync(
    'pnpm',
    ['exec', 'prisma', 'migrate', 'deploy', '--schema', join(backendDir, 'prisma', 'schema.prisma')],
    {
      cwd: backendDir,
      env: { ...process.env, DATABASE_URL: url },
      shell: true,
      stdio: 'pipe',
    },
  );

  const db = new PrismaClient({ datasources: { db: { url } } });
  try {
    await db.organization.upsert({
      where: { id: 'default-academic' },
      update: {},
      create: { id: 'default-academic', name: 'Academic Learning', modules: '[]' },
    });

    const unitA = await db.orgUnit.create({
      data: {
        code: 'SMK-A',
        nameI18n: { vi: 'Đơn vị Smoke A', 'zh-TW': 'Smoke 單位 A', en: 'Smoke Unit A' },
      },
    });
    const unitB = await db.orgUnit.create({
      data: {
        code: 'SMK-B',
        nameI18n: { vi: 'Đơn vị Smoke B', 'zh-TW': 'Smoke 單位 B', en: 'Smoke Unit B' },
      },
    });

    const sysRole = await db.role.create({
      data: {
        code: 'smoke-sysadmin',
        level: 1,
        nameI18n: { en: 'System Admin' },
        isSystemAdmin: true,
        permissions: {},
      },
    });
    const mgrRole = await db.role.create({
      data: {
        code: 'smoke-manager',
        level: 2,
        nameI18n: { en: 'Unit Manager' },
        isSystemAdmin: false,
        permissions: { dashboard: { view: true } },
      },
    });
    const learnerRole = await db.role.create({
      data: {
        code: 'smoke-learner',
        level: 3,
        nameI18n: { en: 'Learner' },
        isSystemAdmin: false,
        permissions: {},
      },
    });

    const passwordHash = await bcrypt.hash('SmokePass123!', 10);
    const makeUser = (username, roleId, orgUnitId, canAccessConsole) =>
      db.user.create({
        data: {
          username,
          email: `${username}@smoke.local`,
          employeeCode: username.toUpperCase(),
          password: passwordHash,
          active: true,
          canAccessConsole,
          orgUnitId,
          memberships: { create: { organizationId: 'default-academic', active: true } },
          userRoles: { create: { roleId } },
        },
      });

    const sysAdmin = await makeUser('smoke-sysadmin', sysRole.id, unitA.id, true);
    const mgr = await makeUser('smoke-mgr', mgrRole.id, unitA.id, true);
    const learnerA = await makeUser('smoke-learner-a', learnerRole.id, unitA.id, false);
    const learnerB = await makeUser('smoke-learner-b', learnerRole.id, unitB.id, false);

    await db.orgUnit.update({
      where: { id: unitA.id },
      data: { managerUserId: mgr.id },
    });

    const course = await db.course.create({
      data: {
        title: 'Smoke Reconciliation Course',
        status: 'PUBLISHED',
        isPublic: true,
        price: 0,
        authorId: sysAdmin.id,
        organizationId: 'default-academic',
      },
    });
    const lesson = await db.lesson.create({
      data: {
        courseId: course.id,
        title: 'Smoke Lesson 1',
        order: 1,
        minReadMinutes: 1,
      },
    });

    await db.enrollment.create({
      data: { userId: learnerA.id, courseId: course.id, status: 'ACTIVE', progress: 100 },
    });
    await db.enrollment.create({
      data: { userId: learnerB.id, courseId: course.id, status: 'ACTIVE', progress: 0 },
    });
    await db.videoProgress.create({
      data: {
        userId: learnerA.id,
        courseId: course.id,
        lessonId: lesson.id,
        completed: true,
        watchTime: 120,
      },
    });

    await db.auditLog.createMany({
      data: [
        {
          actorId: sysAdmin.id,
          actorEmail: sysAdmin.email,
          action: 'SMOKE.BEFORE_MIDNIGHT',
          resourceType: 'SmokeTest',
          source: 'SYSTEM',
          status: 'SUCCESS',
          auditScope: 'ACADEMIC',
          organizationId: 'default-academic',
          createdAt: new Date('2026-12-15T16:59:59.999Z'),
        },
        {
          actorId: sysAdmin.id,
          actorEmail: sysAdmin.email,
          action: 'SMOKE.AT_MIDNIGHT',
          resourceType: 'SmokeTest',
          source: 'SYSTEM',
          status: 'SUCCESS',
          auditScope: 'ACADEMIC',
          organizationId: 'default-academic',
          createdAt: new Date('2026-12-15T17:00:00.000Z'),
        },
      ],
    });
  } finally {
    await db.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
