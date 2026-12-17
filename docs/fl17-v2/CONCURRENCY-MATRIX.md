# FL-17 V2 — Concurrency Matrix (18 Master Scenarios)

> Original C01–C18 scenario definitions are preserved without redefinition. Release 2/3 scenarios remain `DEFERRED` until implemented.

| ID | Scenario | Release Scope | Executed in R1? | Result / Notes |
| --- | --- | --- | --- | --- |
| C01 | Concurrent `POST /admin/course-assignments` overlapping rules (`TenantConfig FOR UPDATE`) | R1 (existing FL-17) | Yes (`fl17.e2e-spec.ts` A) | **PASS** |
| C02 | HR OrgUnit transfer vs queued assignment (`TenantConfig FOR SHARE` vs `FOR UPDATE`) | R1 (existing FL-17) | Yes (`fl17.e2e-spec.ts` B) | **PASS** |
| C03 | Program course addition vs program assignment | R1 (existing FL-17) | Yes (`fl17.e2e-spec.ts` C) | **PASS** |
| C04 | Operator role removal while queued for assignment | R1 (existing FL-17) | Yes (`fl17.e2e-spec.ts` D) | **PASS** |
| C05 | Two admins concurrently `PATCH /admin/course-assignments/:id` with same `expectedRevision` | R1 | Yes (`fl17-v2-foundation.e2e-spec.ts`) | **PASS** (`200` + `409 ASSIGNMENT_REVISION_CONFLICT`) |
| C06 | Concurrent `POST /enrollments` + `POST /admin/course-assignments` for same `(user, course)` | R1 | Yes (`fl17-v2-foundation.e2e-spec.ts` competing edits test, HTTP requests + unique index) | **PASS** |
| C07 | Concurrent `POST /admin/course-assignments/:id/sync` + HR `reconcileAutoEnrollForUser` | R1 | Yes (`fl17-v2-foundation.e2e-spec.ts`) | **PASS** (no duplicate `EnrollmentSource`) |
| C08 | Learner `DELETE /enrollments/:courseId` vs `OfflineSessionsService` roster (`FL-24`) | R1 (existing FL-24) | Yes (`fl24-offline-sessions.e2e-spec.ts` + R1-06) | **PASS** |
| C09 | Concurrent `EnrollmentRequest` approve/reject (`FL-03`) | R1 (existing FL-03) | Yes (`fl17-v2-foundation.e2e-spec.ts`, competing approval decisions) | **PASS** |
| C10 | Concurrent `PATCH /admin/course-assignments/:id` vs `POST :id/sync` | R1 | Yes (`fl17-v2-foundation.e2e-spec.ts` R1-06) | **PASS** (200 + 200 in R1-06) |
| C11 | Diff Preview vs concurrent rule mutation (`409 PREVIEW_STALE`) | R2 Phase 05B | Yes (`fl17-v2-phase05b.e2e-spec.ts` P19–P23) | **PASS** (`409 PREVIEW_STALE` with refreshed preview) |
| C12 | Smart Revoke vs active `VideoProgress` (`FL-06`) | R2 Phase 06 | Yes (`fl17-v2-phase06.e2e-spec.ts`) | **PASS** (protected & retained) |
| C13 | Smart Revoke vs `AssessmentAttempt` / `AssessmentTimer` (`FL-08`) | R2 Phase 06 | Yes (`fl17-v2-phase06.e2e-spec.ts`) | **PASS** (protected & retained) |
| C14 | Smart Revoke vs `HomeworkSubmission` (`FL-07`) | R2 Phase 06 | Yes (`fl17-v2-phase06.e2e-spec.ts`) | **PASS** (protected & retained) |
| C15 | Smart Revoke vs `CourseCompletion` / `Certificate` (`FL-10`) | R2 Phase 06 | Yes (`fl17-v2-phase06.e2e-spec.ts`) | **PASS** (protected & retained) |
| C16 | Smart Revoke vs `OfflineAttendance` FL-24 seat / FL-25 check-in | R2 Phase 06 | Yes (`fl17-v2-phase06.e2e-spec.ts`) | **PASS** (consent required; `CHECKED_IN` + signature preserved) |
| C17 | Policy transition (`AUTO_ENROLL` <-> `APPROVAL_REQUIRED`) vs `PENDING` request | R2 Phase 07 | Yes (`fl17-v2-phase07.e2e-spec.ts`) | **PASS** (resolves `PENDING` only after grant succeeds, `reviewedById: null`, no `APPROVAL_REQUEST` source, skips `ADMIN_MANUAL`) |
| C18 | Background chunked reconciliation worker vs concurrent admin edit | R2 Phase 05A | Yes (`fl17-v2-phase05a.e2e-spec.ts` D03/D14/D16 + `fl17-v2-phase05a-scale.e2e-spec.ts` D24) | **PASS** (rule reservation `409`, `REVISION_DRIFT` -> `NEEDS_REVIEW`, concurrent HR `0` timeouts) |

C05–C07 and C09 exercise simultaneous starts. Only the separate [contention test](PERFORMANCE-REPORT.md) establishes the admin-before-HR lock order for metadata, removal and archive. Smart Revoke versus rule deletion remains deferred, including the same-rule reservation check in Phase 05A.
