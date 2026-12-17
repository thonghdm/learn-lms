# FL-17 V2 — Transaction and Lock Map

## 1. Existing Lock Primitives

1. **`TenantConfig` Row Lock (`backend/src/rbac/rbac.service.ts:132-144`, `enrollment-targets.service.ts:46`)**
   - `RbacService.mutate()` acquires `SELECT "id" FROM "TenantConfig" WHERE "id" = 'default' FOR UPDATE` (exclusive serialization for admin mutations: assignments, programs, courses, RBAC, OrgUnit transfers, enrollment request review).
   - `EnrollmentTargetsService.reconcileAutoEnrollForUser()` acquires `SELECT "id" FROM "TenantConfig" WHERE "id" = 'default' FOR SHARE` (allows concurrent per-user HR reconciliations while serializing against exclusive admin mutations).
2. **Advisory Transaction Locks (`backend/src/prisma/transaction-lock.ts`)**
   - `pg_advisory_xact_lock(hashtextextended(JSON.stringify([scope, ...ids]), 0))`
   - Used by `lockEnrollmentRequestTarget(db, userId, { courseId | programId })` (`pending-enrollment-request.ts:6-16`) to serialize concurrent enrollment / unenroll / request / approval operations for the same `(userId, target)`.
3. **Entity Row Locks**
   - `Course FOR UPDATE` (`lockAcademicCourse`, `academic-course-lifecycle.ts`)
   - `LearningProgram FOR UPDATE` (`ProgramsService.save:246`)
   - `Enrollment FOR UPDATE` (`EnrollmentsService.unenroll:285-289`, `lockLearningEnrollment` `active-enrollment.ts:29-38`)
   - `Enrollment FOR SHARE` -> `OfflineSession FOR UPDATE` (`OfflineSessionsService` FL-24)
   - `OfflineSession FOR UPDATE` (`EnrollmentsService.unenroll:333-337`, ordered by `sessionId ASC`)
   - `Certificate FOR UPDATE` (FL-10/FL-11: `TenantConfig -> Enrollment -> Certificate`)

## 2. Canonical Lock Order & Deadlock Avoidance

```
TenantConfig (FOR UPDATE / FOR SHARE)
  └─> Course / LearningProgram / CourseAssignmentRule (FOR UPDATE)
        └─> Advisory lock: enrollment-request (userId, target)
              └─> Enrollment (ORDER BY userId, courseId FOR UPDATE / UPSERT)
                    ├─> EnrollmentSource (ORDER BY enrollmentId, sourceType, sourceKey)
                    └─> OfflineSession (ORDER BY id ASC FOR UPDATE) -> OfflineAttendance
```

**Verified invariants:**
- `EnrollmentTargetsService.enroll` orders `INSERT ... SELECT ... ORDER BY u, c` to reduce row-lock inversion on `(userId, courseId)` unique index (deterministic ordering reduces deadlock probability but does not by itself eliminate all PostgreSQL deadlocks such as index-page or multi-statement lock interactions; admin mutations are serialized by `TenantConfig FOR UPDATE`).
- `EnrollmentsService.unenroll` locks `lockEnrollmentRequestTarget` -> `Enrollment FOR UPDATE` -> `OfflineSession FOR UPDATE` (sorted by `sessionId ASC`). This is compatible with FL-24 (`Enrollment FOR SHARE -> OfflineSession FOR UPDATE`).
- Release 1 `PATCH /admin/course-assignments/:id` runs inside `rbac.mutateAcademic()` (`TenantConfig FOR UPDATE`) and uses atomic `UPDATE "CourseAssignmentRule" SET ... "revision" = "revision" + 1 WHERE "id" = $1 AND "revision" = $2`, preventing lost updates.
- PATCH uses a 3 s transaction budget, 1.5 s per statement after authorization, and a 501-row probe for changed AUTO_ENROLL dates. An oversized edit rolls back before recalculation. Note-only changes omit unchanged dates, preserving original timestamp precision.
- Delete and program changes retain atomicity and the original 20 s admin budget. HR uses a fresh transaction on initial tenant lock timeout only. No retry after acquisition. Recalculation expands relevant rule audiences once and joins course pairs. HR limits the update to one user. Large writes may still delay other admin actions. See [measurements](PERFORMANCE-REPORT.md).
- **Phase 05A Durable Operations & Worker Batches (Hardened):**
  - Admission (`createDeadlineReconcileOperation`) acquires `TenantConfig FOR UPDATE` -> `AssignmentOperation` insert only (~`163 ms` at 50k scale, no item scan under `TenantConfig FOR UPDATE`).
  - `claimNextOperation` and `claimNextReconciliation` use `FOR UPDATE SKIP LOCKED` with monotonic `fenceToken` and PostgreSQL `CURRENT_TIMESTAMP` lease expiry.
  - `prepareOperationManifest` and `processOperationBatch` lock `AssignmentOperation FOR UPDATE` -> `User (actor) FOR SHARE` -> `Enrollment (ORDER BY "userId" ASC, "courseId" ASC) FOR UPDATE` -> `AssignmentOperationItem` without acquiring `TenantConfig FOR UPDATE`.
  - `finalizeOperationInTx` locks `AssignmentOperation FOR UPDATE` -> `CourseAssignmentRule FOR UPDATE` -> `User (actor) FOR SHARE` (and `Membership` / `UserRole` / `Role` `FOR SHARE` in `verifyAndLockAuthorizingActor`), re-checking for newly committed `Enrollment` rows before final swap (compatible with `cancelOperation` / `retryOperation`: `TenantConfig FOR UPDATE` -> `AssignmentOperation FOR UPDATE` -> `CourseAssignmentRule`).
  - `mandatoryDeadlines` and `reconcileLockedUser` lock matching `CourseAssignmentRule` rows `FOR SHARE` (`ORDER BY id ASC`) before reading `dueAt`, serializing concurrent enrollment creation against `finalizeOperationInTx`.
  - Phase 05B previews (`edit-preview`, `delete-preview`, `validate`) run in `RepeatableRead` without acquiring `TenantConfig FOR UPDATE` (0 ms `TenantConfig` lock hold).
  - Phase 06 Smart Revoke (`createDeleteRuleOperation`) locks `TenantConfig FOR UPDATE` -> `CourseAssignmentRule FOR UPDATE` -> `AssignmentChangePreview FOR UPDATE` for short admission (`201 ms` at 50k scale). `processDeleteRuleBatchInTx` locks `AssignmentOperation FOR UPDATE` -> `User (actor) FOR SHARE` -> `Enrollment (ORDER BY userId, courseId) FOR UPDATE` -> `OfflineSession (ORDER BY id ASC) FOR UPDATE` (compatible with FL-24/FL-25), without `TenantConfig FOR UPDATE`.
  - HR worker reconciliation (`reconcileAutoEnrollForUser` with fencing) locks `TenantConfig FOR SHARE` -> `AssignmentReconciliationRequest FOR UPDATE` -> `Enrollment` / `EnrollmentSource`, aborting with `ReconciliationFencedError` if lease/fence is stale.
