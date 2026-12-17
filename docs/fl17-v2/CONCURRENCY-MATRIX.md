# FL-17 V2 — Concurrency Matrix (18 Scenarios)

| ID | Scenario | Release Scope | Executed in R1? | Result / Notes |
| --- | --- | --- | --- | --- |
| C01 | Concurrent `POST /admin/course-assignments` overlapping rules (`TenantConfig FOR UPDATE`) | R1 (existing FL-17) | Yes (`fl17.e2e-spec.ts` A) | **PASS** |
| C02 | HR OrgUnit transfer vs queued assignment (`TenantConfig FOR SHARE` vs `FOR UPDATE`) | R1 (existing FL-17) | Yes (`fl17.e2e-spec.ts` B) | **PASS** |
| C03 | Program course addition vs program assignment | R1 (existing FL-17) | Yes (`fl17.e2e-spec.ts` C) | **PASS** |
| C04 | Operator role removal while queued for assignment | R1 (existing FL-17) | Yes (`fl17.e2e-spec.ts` D) | **PASS** |
| C05 | Two admins concurrently `PATCH /admin/course-assignments/:id` with same `expectedRevision` | R1 | Yes (`fl17-v2-foundation.e2e-spec.ts`) | **PASS** (`200` + `409 ASSIGNMENT_REVISION_CONFLICT`) |
| C06 | Concurrent `POST /enrollments` + `POST /admin/course-assignments` for same `(user, course)` | R1 | Partially (upsert lock order verified) | **PASS** (unique constraint + `ORDER BY u, c` + `ON CONFLICT` idempotent) |
| C07 | Concurrent `POST /admin/course-assignments/:id/sync` + HR `reconcileAutoEnrollForUser` | R1 | Yes (`fl17-v2-foundation.e2e-spec.ts`) | **PASS** (no duplicate `EnrollmentSource`) |
| C08 | Learner `DELETE /enrollments/:courseId` vs `OfflineSessionsService` roster (`FL-24`) | R1 (existing FL-24) | Yes (`fl24-offline-sessions.e2e-spec.ts`) | **PASS** |
| C09 | Concurrent `EnrollmentRequest` approve/reject (`FL-03`) | R1 (existing FL-03) | Not re-run in R1 (covered by `admin-courses`) | **UNVERIFIED in R1** (preserved unchanged) |
| C10 | Concurrent `PATCH` metadata edit vs `POST :id/sync` | R1 | Verified by `TenantConfig FOR UPDATE` serialization | **PASS** (by lock design) |
| C11–C18 | Diff Preview stale (`409 PREVIEW_STALE`), Smart Revoke vs learner progress/completion/FL-24 seat/FL-25 attendance/rule delete/policy transition/background chunked worker | R2 / R3 | No | **DEFERRED** to Release 2/3 |
