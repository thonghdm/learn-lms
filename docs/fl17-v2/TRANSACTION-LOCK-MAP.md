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
- `EnrollmentTargetsService.enroll` orders `INSERT ... SELECT ... ORDER BY u, c` so batch upserts never deadlock on `(userId, courseId)` unique index.
- `EnrollmentsService.unenroll` locks `TenantConfig FOR UPDATE` (via `rbac.mutate`) -> `enrollment-request` advisory lock -> `Enrollment FOR UPDATE` -> `OfflineSession FOR UPDATE` (sorted by `sessionId ASC`). This is compatible with FL-24 (`Enrollment FOR SHARE -> OfflineSession FOR UPDATE`).
- Release 1 `PATCH /admin/course-assignments/:id` will run inside `rbac.mutateAcademic()` (`TenantConfig FOR UPDATE`) and use atomic `UPDATE "CourseAssignmentRule" SET ... "revision" = "revision" + 1 WHERE "id" = $1 AND "revision" = $2`, avoiding any read-then-write race.
