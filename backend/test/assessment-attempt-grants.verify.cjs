/**
 * Isolated PostgreSQL verification for Gói 4 (#6: Assessment additional attempts grant):
 *  (1) allowRetake=false: 1st fail -> lockedReason='NO_RETAKE', canTake=false, 2nd submit -> 403
 *  (2) Admin grants +1 attempt with reason -> AssessmentAttemptGrant=1, old history intact, AuditLog written
 *  (3) Learner sees canTake=true, remainingAttempts=1, attempts.length=1; 2nd submit passes -> history=2; 3rd submit -> 403
 *  (4) Concurrent 2x submitAssessment when only 1 granted attempt remains -> max total attempts <= 1 + additionalAttemptsGranted
 *  (5) listLearnerAttempts returns full learner stats, grant metadata, and attempt history
 *  (6) Migration 20261214100000_assessment_attempt_grants applies cleanly on DB with existing AssessmentAttempt rows
 *
 * Run after `pnpm --filter lets-learn build`:
 *   node backend/test/assessment-attempt-grants.verify.cjs
 */
require('reflect-metadata');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const path = require('node:path');
const dotenv = require('dotenv');
const { plainToInstance } = require('class-transformer');
const { validateSync } = require('class-validator');

const BACKEND_ROOT = path.resolve(__dirname, '..');
dotenv.config({ path: path.join(BACKEND_ROOT, '.env') });

const baseUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
if (!baseUrl) {
  throw new Error('Set TEST_DATABASE_URL or DATABASE_URL to run PostgreSQL verification.');
}

function schemaUrl(schemaName) {
  const parsed = new URL(baseUrl);
  parsed.searchParams.set('schema', schemaName);
  return parsed.toString();
}

function deployMigrations(databaseUrl) {
  const prismaCli = require.resolve('prisma/build/index.js', { paths: [BACKEND_ROOT] });
  execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
    cwd: BACKEND_ROOT,
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: 'pipe',
  });
}

const { PrismaService } = require(path.join(BACKEND_ROOT, 'dist/prisma/prisma.service'));
const { AuditService } = require(path.join(BACKEND_ROOT, 'dist/audit/audit.service'));
const { RbacService } = require(path.join(BACKEND_ROOT, 'dist/rbac/rbac.service'));
const { AssessmentsService } = require(path.join(
  BACKEND_ROOT,
  'dist/admin/assessments/assessments.service',
));
const { GrantAssessmentAttemptsDto } = require(path.join(
  BACKEND_ROOT,
  'dist/admin/assessments/assessment.dto',
));
const { CourseCompletionService } = require(path.join(
  BACKEND_ROOT,
  'dist/progress/course-completion.service',
));
const { LearnerWorkService } = require(path.join(
  BACKEND_ROOT,
  'dist/learner/learner-work.service',
));

async function runBehaviorChecks(pass) {
  const schemaName = `e2e_grants_${randomBytes(6).toString('hex')}`;
  const databaseUrl = schemaUrl(schemaName);
  deployMigrations(databaseUrl);

  const db = new PrismaService({ datasources: { db: { url: databaseUrl } } });
  await db.$connect();

  const audit = new AuditService(db);
  const rbac = new RbacService(db);
  const adminAssessments = new AssessmentsService(db, rbac, null, audit);
  const learnerWork = new LearnerWorkService(db, new CourseCompletionService());

  try {
    await db.organization.upsert({
      where: { id: 'default-academic' },
      update: {},
      create: { id: 'default-academic', name: 'Academic Learning', modules: '[]' },
    });

    const admin = await db.user.create({
      data: { username: 'grant_admin', email: 'grant_admin@test.invalid', password: 'h', role: 'admin' },
    });
    const learner = await db.user.create({
      data: { username: 'grant_learner', email: 'grant_learner@test.invalid', password: 'h', role: 'user' },
    });
    const racer = await db.user.create({
      data: { username: 'grant_racer', email: 'grant_racer@test.invalid', password: 'h', role: 'user' },
    });

    await db.membership.createMany({
      data: [admin, learner, racer].map(({ id }) => ({ userId: id, organizationId: 'default-academic', role: 'learner' })),
    });
    const system = await db.role.findFirstOrThrow({ where: { isSystemAdmin: true } });
    await db.userRole.create({ data: { userId: admin.id, roleId: system.id } });

    const question = await db.question.create({
      data: {
        type: 'SINGLE_CHOICE',
        prompt: 'Pick 1',
        optionsJson: ['Wrong', 'Right'],
        correctIndicesJson: [1],
        createdById: admin.id,
      },
    });
    const assessment = await db.assessment.create({
      data: {
        title: 'Strict Single-Attempt Exam',
        status: 'PUBLISHED',
        visibility: 'ASSIGNED_ONLY',
        graded: true,
        passScore: 10,
        allowRetake: false,
        createdById: admin.id,
        questions: { create: { questionId: question.id, order: 1, points: 10 } },
        assignments: {
          create: {
            targetType: 'INDIVIDUAL',
            userIds: [learner.id, racer.id],
            createdById: admin.id,
          },
        },
      },
    });

    // (1) First fail exhausts allowRetake=false
    const first = await learnerWork.submitAssessment(learner.id, assessment.id, {
      answers: { [question.id]: [0] },
    });
    assert.equal(first.passed, false);
    assert.equal(first.canRetake, false);
    assert.equal(first.remainingAttempts, 0);

    const viewAfterFail = await learnerWork.getAssessmentForLearner(learner.id, assessment.id);
    assert.equal(viewAfterFail.canTake, false);
    assert.equal(viewAfterFail.lockedReason, 'NO_RETAKE');
    assert.equal(viewAfterFail.maxAttempts, 1);
    assert.equal(viewAfterFail.remainingAttempts, 0);

    let blocked = null;
    try {
      await learnerWork.submitAssessment(learner.id, assessment.id, {
        answers: { [question.id]: [1] },
      });
    } catch (err) {
      blocked = err;
    }
    assert.ok(blocked && blocked.status === 403);
    pass('(1) allowRetake=false exhausts after 1 failed attempt (NO_RETAKE & 403 on 2nd submit)');

    // (2) Admin grants +1 attempt with reason -> grant + audit log + preserved history
    const grantRes = await adminAssessments.grantAdditionalAttempts(
      assessment.id,
      admin.id,
      admin.email,
      {
        userId: learner.id,
        additionalAttempts: 1,
        reason: 'Network dropped during first attempt',
      },
    );
    assert.equal(grantRes.additionalAttemptsGranted, 1);
    assert.equal(grantRes.attemptCount, 1);
    assert.equal(grantRes.maxAttempts, 2);
    assert.equal(grantRes.remainingAttempts, 1);

    const auditEntry = await db.auditLog.findFirst({
      where: {
        action: 'ASSESSMENT.ADDITIONAL_ATTEMPTS_GRANTED',
        resourceId: grantRes.id,
      },
    });
    assert.ok(auditEntry, 'AuditLog entry must be created');
    assert.equal(auditEntry.actorId, admin.id);
    assert.equal(auditEntry.metadataJson.reason, 'Network dropped during first attempt');
    assert.equal(auditEntry.metadataJson.targetUserId, learner.id);
    assert.equal(auditEntry.metadataJson.additionalAttemptsAdded, 1);

    const preservedCount = await db.assessmentAttempt.count({
      where: { assessmentId: assessment.id, userId: learner.id },
    });
    assert.equal(preservedCount, 1, 'Previous attempt history must be preserved');
    pass('(2) Admin grant records AssessmentAttemptGrant, writes AuditLog, preserves old attempt');

    // (3) Learner sees remaining=1, passes 2nd attempt -> history=2; 3rd blocked with 403
    const viewAfterGrant = await learnerWork.getAssessmentForLearner(learner.id, assessment.id);
    assert.equal(viewAfterGrant.canTake, true);
    assert.equal(viewAfterGrant.lockedReason, null);
    assert.equal(viewAfterGrant.remainingAttempts, 1);
    assert.equal(viewAfterGrant.attempts.length, 1);

    const listView = await learnerWork.listAssessments(learner.id, {});
    const listedItem = listView.items.find((i) => i.id === assessment.id);
    assert.ok(listedItem);
    assert.equal(listedItem.canTake, true);
    assert.equal(listedItem.additionalAttemptsGranted, 1);
    assert.equal(listedItem.remainingAttempts, 1);

    const second = await learnerWork.submitAssessment(learner.id, assessment.id, {
      answers: { [question.id]: [1] },
    });
    assert.equal(second.passed, true);
    assert.equal(second.canRetake, false);
    assert.equal(second.remainingAttempts, 0);

    const totalHistory = await db.assessmentAttempt.count({
      where: { assessmentId: assessment.id, userId: learner.id },
    });
    assert.equal(totalHistory, 2);

    let thirdBlocked = null;
    try {
      await learnerWork.submitAssessment(learner.id, assessment.id, {
        answers: { [question.id]: [1] },
      });
    } catch (err) {
      thirdBlocked = err;
    }
    assert.ok(thirdBlocked && thirdBlocked.status === 403);
    pass('(3) Learner uses granted attempt, passes with history=2 preserved, 3rd attempt blocked (403)');

    // (4) Concurrent submitAssessment when 1 granted attempt remains never exceeds allowed total
    await learnerWork.submitAssessment(racer.id, assessment.id, {
      answers: { [question.id]: [0] },
    });
    await adminAssessments.grantAdditionalAttempts(
      assessment.id,
      admin.id,
      admin.email,
      {
        userId: racer.id,
        additionalAttempts: 1,
        reason: 'Concurrency test extra attempt',
      },
    );
    const raceResults = await Promise.allSettled([
      learnerWork.submitAssessment(racer.id, assessment.id, {
        answers: { [question.id]: [1] },
      }),
      learnerWork.submitAssessment(racer.id, assessment.id, {
        answers: { [question.id]: [1] },
      }),
    ]);
    const fulfilledCount = raceResults.filter((r) => r.status === 'fulfilled').length;
    assert.equal(fulfilledCount, 1, 'Exactly 1 concurrent retake must succeed');
    const racerAttempts = await db.assessmentAttempt.count({
      where: { assessmentId: assessment.id, userId: racer.id },
    });
    assert.equal(racerAttempts, 2, 'Total attempts must not exceed 1 + 1 granted');
    pass('(4) Concurrent retake submissions enforce strict 1+granted cap via Serializable tx');

    // (5) listLearnerAttempts returns full summary + history + grant reason
    const adminList = await adminAssessments.listLearnerAttempts(assessment.id, admin.id, 'grant_learner');
    assert.equal(adminList.items.length, 1);
    assert.equal(adminList.items[0].attemptCount, 2);
    assert.equal(adminList.items[0].passed, true);
    assert.equal(adminList.items[0].additionalAttemptsGranted, 1);
    assert.equal(adminList.items[0].lastReason, 'Network dropped during first attempt');
    assert.equal(adminList.items[0].attempts.length, 2);
    pass('(5) listLearnerAttempts returns learner attempts, grant counts, and search filter');

    // DTO validation sanity check
    assert.equal(
      validateSync(
        plainToInstance(GrantAssessmentAttemptsDto, {
          userId: learner.id,
          additionalAttempts: 1,
          reason: 'Valid reason',
        }),
      ).length,
      0,
    );
    assert.ok(
      validateSync(
        plainToInstance(GrantAssessmentAttemptsDto, {
          userId: learner.id,
          additionalAttempts: 0,
          reason: '',
        }),
      ).length > 0,
    );
  } finally {
    try {
      await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
    } finally {
      await db.$disconnect();
    }
  }
}

async function runMigrationCheck(pass) {
  const schemaName = `e2e_grants_mig_${randomBytes(6).toString('hex')}`;
  const databaseUrl = schemaUrl(schemaName);
  deployMigrations(databaseUrl);

  const db = new PrismaService({ datasources: { db: { url: databaseUrl } } });
  await db.$connect();

  try {
    await db.$executeRawUnsafe(`DROP TABLE "${schemaName}"."AssessmentAttemptGrant"`);
    await db.$executeRawUnsafe(
      `DELETE FROM "${schemaName}"."_prisma_migrations" WHERE "migration_name" = '20261214100000_assessment_attempt_grants'`,
    );

    const user = await db.user.create({
      data: { username: 'mig_u', email: 'mig_u@test.invalid', password: 'h' },
    });
    const assessment = await db.assessment.create({
      data: { title: 'Pre-existing Exam', status: 'PUBLISHED', allowRetake: false },
    });
    await db.assessmentAttempt.create({
      data: {
        assessmentId: assessment.id,
        userId: user.id,
        answersJson: {},
        score: 0,
        maxScore: 10,
        passed: false,
      },
    });

    deployMigrations(databaseUrl);

    const grants = await db.assessmentAttemptGrant.count();
    assert.equal(grants, 0);
    const existingAttempts = await db.assessmentAttempt.count({
      where: { assessmentId: assessment.id, userId: user.id },
    });
    assert.equal(existingAttempts, 1);
    pass('(6) Migration 20261214100000_assessment_attempt_grants applies cleanly with existing AssessmentAttempt data');
  } finally {
    try {
      await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
    } finally {
      await db.$disconnect();
    }
  }
}

async function main() {
  let checks = 0;
  const pass = (label) => {
    checks++;
    console.log(`  [PASS] ${label}`);
  };
  await runBehaviorChecks(pass);
  await runMigrationCheck(pass);
  console.log(`\nALL ${checks} GÓI 4 ASSESSMENT GRANT CHECKS PASSED`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
