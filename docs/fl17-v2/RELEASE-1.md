# FL-17 V2 — Release 1 Summary

## Scope Delivered
- **Phase 01 (Source Audit):** `SOURCE-AUDIT.md`, `ENROLLMENT-SOURCE-MAP.md`, `TRANSACTION-LOCK-MAP.md`, `RBAC-MATRIX.md`.
- **Phase 02 (Business Contracts):** `BUSINESS-CONTRACTS.md` (BC01–BC12).
- **Phase 03 (Enrollment Sources & Safe Migration):**
  - Added `EnrollmentSource` model + `EnrollmentSourceType`, `EnrollmentSourceStatus`, `EnrollmentCancellationReason` enums.
  - Added `CourseAssignmentRule.revision` (`@default(1)`) and `updatedAt`.
  - Added `Enrollment.cancellationReason`, `cancelledAt`, `cancelledById`.
  - Conservative migration `20261227100000_fl17_v2_enrollment_foundation` + corrective hardening migration `20261228100000_fl17_v2_harden_legacy_provenance` preserving all existing enrollments, statuses, progress, certificates, and attendance.
  - Updated all enrollment mutation paths (`EnrollmentTargetsService`, `assignment-reconciliation.ts`, `AssignmentsService`, `EnrollmentRequestsService`, `EnrollmentsService`, `program-registration.ts`) to maintain `EnrollmentSource` idempotently and block silent reactivation of `ADMIN_MANUAL` cancellations across all enrollment, program, request, sync, HR, and publication paths.
- **Phase 04 (Basic Assignment Editing):**
  - Added `PATCH /admin/course-assignments/:id` (`course_assignment:update`, `expectedRevision`, `dueAt`, `note`) with atomic optimistic concurrency (`409 ASSIGNMENT_REVISION_CONFLICT`), non-assignment-preserving deadline recalculation (`recalculateEnrollmentDeadlinesForCourses` across metadata edits, rule deletion, HR transfer, and program updates), and `COURSE_ASSIGNMENT.UPDATE` `AuditLog`.
  - Added `EditAssignmentDialog.tsx` in `CourseAssignmentsTab.tsx` with `vi`/`en`/`zh-TW` i18n, 409 draft preservation + reload, uncertain-outcome handling, and responsive layout.

## Final gate after 922cfa8

[28 criteria](ACCEPTANCE-CRITERIA.md) · [18 concurrency scenarios](CONCURRENCY-MATRIX.md) · [lock measurements](PERFORMANCE-REPORT.md) · [Phase 05A design](PHASE-05A.md)

### Release boundaries and recovery

PATCH requires expectedRevision and returns revision. Changing or clearing an AUTO_ENROLL deadline is available through 500 ACTIVE enrollments on the covered courses combined. Above that limit the entire edit rolls back with 422. Restore the date to save the note alone. No blanket limit applies to delete, HR or program changes. They remain synchronous. The 3 s metadata transaction and 1.5 s statement budgets are safeguards, not a latency guarantee. Timeouts can still roll back a request under load. Reload before retrying uncertain outcomes.

B-005 allows an independent schedule on approval. Migration 20261229100000 adds nullable Enrollment.independentDueAt and copies identifiable legacy dates. BC02 separates stored dates from learner mandatory deadlines. A prior overwritten date cannot be reconstructed from the minimum alone. Reconcile ambiguous historical rows against source records. An ACTIVE source alone never proves valid access.

HR commits personnel changes before reconciliation. Only an initial 55P03 lock failure retries, at most 11 attempts with a 2 s wait per attempt. The exhaustion test holds the actual lock, checks the error log and failedUserIds, then verifies that manual sync grants once and repeat sync grants zero. HR callers discard the aggregate. Monitor “Failed to reconcile AUTO_ENROLL assignments for user” in server logs. An academic administrator with course_assignment:create can POST /admin/course-assignments/:id/sync and follow nextAfter as after until null for every applicable rule. This repairs missing eligible published grants. It cannot clear an obsolete deadline for someone who left the audience. Re-run reconciliation for that user via a subsequent qualifying HR change or an authorized service invocation. No durable retry queue, failure dashboard or general repair endpoint exists in R1.

### Deployment

Drain old writers including HR and publication workers before deploying migrations, regenerate Prisma Client, then roll out new backend writers and the UI. The expansion is nullable. Old binaries can omit source records, bypass the edit cap and lose deadline provenance. Do not assume mixed-version write safety. Empty, seeded and repeat deploy are covered locally. Cluster overlap, migration lock duration at production size, rollback to old writers and external infrastructure remain unverified.

### Verification on 2026-12-17

Node v24.24.0 matches .nvmrc 24. pnpm 10.28.2. TEST_DATABASE_URL and DATABASE_URL pointed to disposable PostgreSQL 16.15 on 127.0.0.1 port 55483, with helper-created isolated schemas. The report at 922cfa8 used port 55439. Earlier results are historical.

| Command from repository root | Result |
| --- | --- |
| `pnpm -C backend exec prisma generate` | PASS |
| `pnpm --filter lets-learn test:e2e --runInBand fl17 admin-courses admin-phase3 fl15 fl24 fl25 migration` | PASS 99/99 in 10 suites (240.167 s). Includes foundation, scale, FL-17 publication, FL-03/B-005, admin, FL-15, FL-24/25 and migration regressions. |
| `pnpm --filter lets-learn test:e2e --runInBand fl17-v2-foundation` | PASS 12/12 rerun after strengthening C05–C07 to use two admins and HTTP calls. These overlap the 99 tests above. |
| `pnpm --filter lets-learn build` and `pnpm -C backend exec tsc --noEmit` | PASS both |
| `pnpm --filter lets-learn-web-frontend build` and `pnpm -C frontend exec tsc --noEmit` | PASS both |
| `pnpm --filter lets-learn test --runInBand` | 73/75 passed, 14/16 suites. Auth spec fixture lacks userRoles. Courses spec lacks RbacService provider. Same two failures as earlier baseline. |
| `pnpm --filter lets-learn-web-frontend lint` | FAIL, 2 existing ref access errors in CreateLessonModal and EditLessonModal, 4 warnings |
| `pnpm -C backend exec eslint src/admin/assignments/assignments.service.ts src/admin/assignments/enrollment-targets.service.ts src/enrollments/enrollment-sources.ts src/rbac/rbac.service.ts test/fl17-v2*.ts` | PASS. Full backend auto-fix lint was not run. |
| `pnpm -C frontend exec eslint components/admin/courses/EditAssignmentDialog.tsx tests/fl17-v2-edit-assignment.spec.ts lib/i18n/types.ts lib/i18n/locales/*.ts` | PASS |
| `pnpm -C frontend exec next start -p 3517` then `pnpm -C frontend exec playwright test fl17-v2-edit-assignment --workers=1` with LMS_TEST_WEB_URL=http://localhost:3517 | PASS 2/2 Chromium, mocked BFF. Draft on 409, date limit on 422, note-only retry, vi/en/zh-TW, both theme classes, 320/390/767/768/1440 px. Document overflow checks only. |
| `node $env:TEMP/fl17live.cjs` | PASS one-off local Chromium smoke with seeded admin session, production Next server on 3518, real BFF, Nest test app on 3519 and isolated PostgreSQL. PATCH 200. DB note changed from Before to After, revision 1 to 2, 10:00 UTC+7 persisted as 03:00Z. Password login and deployed environment unverified. |

The first uncontrolled benchmark and an intermediate forced-wait run exposed HR timeout. An earlier regression process still running pre-retry code required cancelling its blocked test query. Its result is excluded. The final run includes the retry-exhaustion test and the forced waits described in the performance report. Release 2 remains design only.
