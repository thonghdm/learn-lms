import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { access, mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = resolve(fileURLToPath(import.meta.url), '..');
const repoRoot = resolve(__dirname, '../..');
const backendRoot = resolve(repoRoot, 'backend');
const frontendRoot = resolve(repoRoot, 'frontend');

const baseUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
if (!baseUrl) {
  throw new Error('Set TEST_DATABASE_URL to a non-5432 PostgreSQL connection string');
}
const parsedUrl = new URL(baseUrl);
if (parsedUrl.port === '5432') {
  throw new Error('Refusing to run live verification on port 5432');
}

const schemaName = `e2e_fl25_live_${randomBytes(6).toString('hex')}`;
parsedUrl.searchParams.set('schema', schemaName);
const databaseUrl = parsedUrl.toString();

const prismaCli = require.resolve('prisma/build/index.js', { paths: [backendRoot] });
execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
  cwd: backendRoot,
  env: { ...process.env, DATABASE_URL: databaseUrl },
  stdio: 'inherit',
});

const { PrismaClient } = require(
  require.resolve('@prisma/client', { paths: [backendRoot] }),
);
const bcrypt = require(require.resolve('bcrypt', { paths: [backendRoot] }));
const { JwtService } = require(
  require.resolve('@nestjs/jwt', { paths: [backendRoot] }),
);

const db = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
const signatureDir = await mkdtemp(join(tmpdir(), 'fl25-live-sigs-'));
const backendPort = 33126;
const frontendPort = 3126;
const internalKey = 'fl25-live-internal-key-0123456789abcdef';
const jwtSecret = 'fl25-live-jwt-secret-0123456789abcdef0123';
const nextAuthSecret = 'fl25-live-nextauth-secret-0123456789abcdef';

let backendProc;
let frontendProc;

async function waitForHttp(url, timeoutMs = 45000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

try {
  const passwordHash = await bcrypt.hash('Password123!', 4);
  await db.organization.upsert({
    where: { id: 'default-academic' },
    update: { timezone: 'Asia/Ho_Chi_Minh' },
    create: {
      id: 'default-academic',
      name: 'Academic Learning',
      timezone: 'Asia/Ho_Chi_Minh',
    },
  });
  const learnerRole = await db.role.create({
    data: {
      nameI18n: { vi: 'Learner', en: 'Learner' },
      code: 'fl25_live_learner',
      level: 3,
      isSystemAdmin: false,
      permissions: {},
    },
  });
  const admin = await db.user.create({
    data: {
      username: 'fl25-live-admin',
      email: 'fl25-live-admin@example.test',
      password: passwordHash,
      role: 'admin',
      canAccessConsole: true,
      memberships: {
        create: { organizationId: 'default-academic', role: 'admin' },
      },
    },
  });
  const proctor = await db.user.create({
    data: {
      username: 'fl25-live-proctor',
      email: 'fl25-live-proctor@example.test',
      password: passwordHash,
      role: 'student',
      memberships: {
        create: { organizationId: 'default-academic', role: 'member' },
      },
      userRoles: { create: { roleId: learnerRole.id } },
    },
  });
  const learner = await db.user.create({
    data: {
      username: 'fl25-live-learner',
      email: 'fl25-live-learner@example.test',
      password: passwordHash,
      role: 'student',
      memberships: {
        create: { organizationId: 'default-academic', role: 'member' },
      },
      userRoles: { create: { roleId: learnerRole.id } },
    },
  });
  const course = await db.course.create({
    data: {
      title: 'FL25 Live Offline Course',
      code: 'FL25-LIVE-01',
      price: 0,
      organizationId: 'default-academic',
      deliveryMode: 'OFFLINE',
      status: 'PUBLISHED',
      isPublic: true,
      enrollmentMode: 'PUBLIC',
      primaryLanguage: 'en',
      authorId: admin.id,
    },
  });
  await db.enrollment.create({
    data: { userId: learner.id, courseId: course.id, status: 'ACTIVE' },
  });
  const session = await db.offlineSession.create({
    data: {
      courseId: course.id,
      title: 'FL25 Live Session',
      startsAt: new Date(Date.now() - 60_000),
      endsAt: new Date(Date.now() + 3600_000),
      proctorUserId: proctor.id,
      qrSecret: 'fl25-live-qr-secret',
      requireLearnerSignature: true,
      requireCheckOut: true,
      attendances: { create: { userId: learner.id } },
    },
  });

  const authSession = await db.authSession.create({
    data: {
      userId: proctor.id,
      expiresAt: new Date(Date.now() + 86_400_000),
    },
  });
  const jwt = new JwtService({ secret: jwtSecret });
  const proctorToken = jwt.sign({
    sub: proctor.id,
    username: proctor.username,
    role: 'student',
    jti: authSession.id,
  });

  backendProc = spawn(process.execPath, [resolve(backendRoot, 'dist/main.js')], {
    cwd: backendRoot,
    env: {
      ...process.env,
      PORT: String(backendPort),
      DATABASE_URL: databaseUrl,
      AUTO_MIGRATE: 'false',
      TRAINING_WORKER_ENABLED: 'false',
      EMAIL_ENABLED: 'false',
      MEDIA_STORAGE_DRIVER: 'local',
      MEDIA_LOCAL_DIR: signatureDir,
      INTERNAL_API_KEY: internalKey,
      JWT_SECRET: jwtSecret,
      FRONTEND_URL: `http://127.0.0.1:${frontendPort}`,
    },
    stdio: 'pipe',
  });

  await waitForHttp(`http://127.0.0.1:${backendPort}/courses`);

  const nextBin = resolve(frontendRoot, 'node_modules/next/dist/bin/next');
  frontendProc = spawn(process.execPath, [nextBin, 'start', frontendRoot, '-p', String(frontendPort)], {
    cwd: frontendRoot,
    env: {
      ...process.env,
      BACKEND_INTERNAL_URL: `http://127.0.0.1:${backendPort}`,
      NEXTAUTH_URL: `http://127.0.0.1:${frontendPort}`,
      NEXTAUTH_SECRET: nextAuthSecret,
      INTERNAL_API_KEY: internalKey,
    },
    stdio: 'pipe',
  });

  await waitForHttp(`http://127.0.0.1:${frontendPort}/auth/signin`);

  const startRes = await fetch(
    `http://127.0.0.1:${backendPort}/team-center/attendance/sessions/${session.id}/start-checkin`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${proctorToken}`,
        'x-internal-api-key': internalKey,
      },
    },
  );
  if (!startRes.ok) throw new Error(`start-checkin failed: ${startRes.status}`);

  const qrRes = await fetch(
    `http://127.0.0.1:${backendPort}/team-center/attendance/sessions/${session.id}/qr`,
    {
      headers: {
        Authorization: `Bearer ${proctorToken}`,
        'x-internal-api-key': internalKey,
      },
    },
  );
  if (!qrRes.ok) throw new Error(`qr failed: ${qrRes.status}`);
  const qrData = await qrRes.json();

  execFileSync(
    process.execPath,
    [resolve(frontendRoot, 'scripts/verify-fl25-live.mjs')],
    {
      cwd: frontendRoot,
      env: {
        ...process.env,
        LMS_TEST_WEB_URL: `http://127.0.0.1:${frontendPort}`,
        FL25_USERNAME: learner.username,
        FL25_PASSWORD: 'Password123!',
        FL25_QR: qrData.token,
        FL25_BACKEND_URL: `http://127.0.0.1:${backendPort}`,
        FL25_PROCTOR_TOKEN: proctorToken,
        FL25_SESSION_ID: session.id,
        FL25_INTERNAL_API_KEY: internalKey,
      },
      stdio: 'inherit',
    },
  );

  const dbSession = await db.offlineSession.findUniqueOrThrow({
    where: { id: session.id },
  });
  if (dbSession.status !== 'CLOSED') {
    throw new Error(`Expected session CLOSED, got ${dbSession.status}`);
  }
  const dbAttendance = await db.offlineAttendance.findUniqueOrThrow({
    where: { sessionId_userId: { sessionId: session.id, userId: learner.id } },
  });
  if (
    dbAttendance.status !== 'CHECKED_OUT' ||
    !dbAttendance.checkedInAt ||
    !dbAttendance.checkedOutAt ||
    dbAttendance.learnerSignatureDriver !== 'local' ||
    !dbAttendance.learnerSignatureKey
  ) {
    throw new Error('Unexpected final OfflineAttendance state');
  }
  await access(resolve(signatureDir, dbAttendance.learnerSignatureKey));
  const enrollment = await db.enrollment.findUniqueOrThrow({
    where: { userId_courseId: { userId: learner.id, courseId: course.id } },
  });
  const certCount = await db.certificate.count({
    where: { userId: learner.id, courseId: course.id },
  });
  if (enrollment.status !== 'ACTIVE' || certCount !== 0) {
    throw new Error('B-017 invariant violated');
  }
  console.log('FL25_LIVE_PASS', {
    sessionId: session.id,
    attendanceStatus: dbAttendance.status,
    signatureKey: dbAttendance.learnerSignatureKey,
    certCount,
  });
} finally {
  if (frontendProc && !frontendProc.killed) frontendProc.kill('SIGKILL');
  if (backendProc && !backendProc.killed) backendProc.kill('SIGKILL');
  try {
    await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
  } finally {
    await db.$disconnect();
  }
  await rm(signatureDir, { recursive: true, force: true });
}
