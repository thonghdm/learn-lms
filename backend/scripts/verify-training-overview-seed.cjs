require('reflect-metadata');
const { resolve } = require('node:path');
require('ts-node').register({
  project: resolve(__dirname, '../tsconfig.json'),
  transpileOnly: true,
  compilerOptions: { rootDir: resolve(__dirname, '..') },
});
require('dotenv').config({
  path: resolve(__dirname, '../.env'),
  quiet: true,
});

const assert = require('node:assert/strict');
const { PrismaClient } = require('@prisma/client');
const {
  AdminOverviewService,
} = require('../src/admin/overview/admin-overview.service');
const {
  ReportDataService,
} = require('../src/admin/overview/report-data.service');

const db = new PrismaClient();
const sampleIds = {
  assessment: 'demo-overview-assessment',
  certificate: 'demo-overview-pending-certificate',
  enrollmentRequest: 'demo-overview-pending-enrollment',
};
const expectedAuditIds = [
  ...Array.from(
    { length: 7 },
    (_, index) => `demo-overview-audit-activity-${index + 1}`,
  ),
  ...Array.from(
    { length: 8 },
    (_, index) => `demo-overview-audit-week-${index + 1}`,
  ),
  ...Array.from(
    { length: 12 },
    (_, index) => `demo-overview-audit-month-${index + 1}`,
  ),
  'demo-overview-audit-write-1',
  'demo-overview-audit-write-2',
  'demo-overview-audit-failed-login-1',
  'demo-overview-audit-failed-login-2',
  'demo-overview-audit-failed-login-3',
];

async function main() {
  const [assessmentAttempts, aiUsage, auditLogs, certificate, request, assets] =
    await Promise.all([
      db.assessmentAttempt.count({
        where: { id: { startsWith: 'demo-overview-attempt-' } },
      }),
      db.aiUsageLog.count({
        where: { id: { startsWith: 'demo-overview-ai-' } },
      }),
      db.auditLog.count({
        where: { id: { in: expectedAuditIds } },
      }),
      db.certificate.findUnique({ where: { id: sampleIds.certificate } }),
      db.enrollmentRequest.findUnique({
        where: { id: sampleIds.enrollmentRequest },
      }),
      db.mediaAsset.count({
        where: { storageKey: { startsWith: 'demo-overview/' } },
      }),
    ]);

  assert.equal(
    await db.assessment.count({ where: { id: sampleIds.assessment } }),
    1,
  );
  assert.equal(assessmentAttempts, 3);
  assert.equal(aiUsage, 7);
  assert.equal(auditLogs, 32);
  assert.equal(certificate?.approvalStatus, 'PENDING');
  assert.equal(request?.status, 'PENDING');
  assert.equal(assets, 4);

  const summary = await new AdminOverviewService(db).summary(7, true);
  assert.ok(summary.trainingKpis.totalEnrollments > 0);
  assert.ok(summary.trainingKpis.completedEnrollments > 0);
  assert.ok(summary.trainingKpis.totalAttempts >= assessmentAttempts);
  assert.ok(summary.trainingKpis.passedAttempts > 0);
  assert.ok(summary.trainingKpis.passedAttempts < summary.trainingKpis.totalAttempts);
  assert.ok(summary.trainingKpis.activeLearnersToday > 0);
  assert.ok(summary.trainingKpis.topUnits.length > 0);
  assert.ok(summary.aiTokens.usedPoints > 0);
  assert.ok(summary.videoStreaming.totalMinutes > 0);
  assert.ok(summary.security.failedLogins24h >= 3);
  assert.ok(summary.security.distinctFailedIps24h >= 3);
  assert.ok(summary.security.writeEvents7d >= 2);
  assert.ok(summary.actionAlerts.pendingCertificates > 0);
  assert.ok(summary.actionAlerts.pendingEnrollments > 0);
  assert.ok(summary.activeUsersChart.day.length === 7);
  assert.ok(summary.activeUsersChart.week.length === 8);
  assert.ok(summary.activeUsersChart.month.length === 12);
  assert.ok(summary.activeUsersChart.day.every((row) => row.count > 0));
  assert.ok(summary.activeUsersChart.week.every((row) => row.count > 0));
  assert.ok(summary.activeUsersChart.month.every((row) => row.count > 0));
  for (const value of Object.values(summary.mediaStorage.breakdown))
    assert.ok(value > 0);

  const reports = new ReportDataService(db);
  const query = { page: 1, pageSize: 100, mode: 'course', minViews: 2 };
  const [assessmentReport, repeatViews, progress, units, satisfaction] =
    await Promise.all([
      reports.report('assessments', query),
      reports.report('repeat-views', query),
      reports.report('progress', query),
      reports.report('units', query),
      reports.report('satisfaction', query),
    ]);

  const seededAttempts = assessmentReport.items.filter((row) =>
    row.id.startsWith('demo-overview-attempt-'),
  );
  assert.equal(seededAttempts.length, 3);
  assert.ok(seededAttempts.some((row) => row.passed));
  assert.ok(seededAttempts.some((row) => !row.passed));
  assert.ok(repeatViews.items.length > 0);
  assert.ok(progress.items.length > 0);
  assert.ok(units.items.length > 0);
  assert.equal(satisfaction.summary.totalResponses, 0);
  assert.equal(satisfaction.items.length, 0);

  console.log(
    JSON.stringify(
      {
        verified: true,
        assessmentAttempts,
        aiUsage,
        auditLogs,
        mediaAssets: assets,
        trainingEnrollments: summary.trainingKpis.totalEnrollments,
        activityBuckets: {
          day: summary.activeUsersChart.day.length,
          week: summary.activeUsersChart.week.length,
          month: summary.activeUsersChart.month.length,
        },
        satisfactionResponses: satisfaction.summary.totalResponses,
      },
      null,
      2,
    ),
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
