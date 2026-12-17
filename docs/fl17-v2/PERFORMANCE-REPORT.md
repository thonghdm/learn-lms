# FL-17 V2 — Release 1 Performance & Lock Gate Report

**Test:** `backend/test/fl17-v2-perf.e2e-spec.ts` on isolated PostgreSQL 16 (`postgres:16-alpine`, `127.0.0.1:55439`).  
**Workload:** Actual Release 1 `AssignmentsService.sync()` (1 page) and `AssignmentsService.updateMetadata()` (`note`-only vs `dueAt` edit inside `RbacService.mutateAcademic()` with `TenantConfig FOR UPDATE`) concurrent with `EnrollmentTargetsService.reconcileAutoEnrollForUser()` (`TenantConfig FOR SHARE`, 5,000 ms Prisma default interactive tx timeout).

## 1. End-to-End Measurements

- **Sync Page (`AssignmentsService.sync`, 1st page):** `251 ms`, `1,000` enrollments created (`1` page of users × 50 courses).

| Employees | Courses | User-Course Pairs | `note`-only Edit (ms) | `dueAt` Edit + Recalc (ms) | Concurrent HR Wait (ms) | `dueAt` Tx Timed Out (20s)? | Concurrent HR Timed Out (5s)? |
| ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |
| 10 | 50 | 500 | 84 ms | 718 ms | 717 ms | No | No |
| 100 | 50 | 5,000 | 94 ms | 9,686 ms | 9,686 ms | No | **Yes** (`>5,000 ms`) |
| 500 | 50 | 25,000 | 63 ms | 5,640 ms | 5,640 ms | No | **Yes** (`>5,000 ms`) |
| 1,000 | 50 | 50,000 | 66 ms | 10,465 ms | 14 ms *(acquired before lock)* | No | No *(would timeout if queued behind `FOR UPDATE`)* |

- **Query Count per `PATCH /admin/course-assignments/:id`:** ~7 SQL round-trips (`TenantConfig FOR UPDATE`, `sessionActor`, `findFirst` rule, duplicate check, atomic `updateMany` with `revision`, `recalculateEnrollmentDeadlinesForCourses` single SQL `UPDATE` when `dueAt` changed, `AuditLog` insert, reload + `resolveListTargets`).

## 2. Release 2 Architecture Gate

1. **`note`-only metadata edits are constant-time (`63–94 ms`):** Safe at 50,000 pairs because `recalculateEnrollmentDeadlinesForCourses()` is skipped when `dueAt` is unchanged.
2. **`dueAt` recalculation holds `TenantConfig FOR UPDATE` for `5.6s–10.5s` at 5k–50k pairs:** While `dueAt` edits fit inside `RbacService.mutate()`'s 20s timeout on an idle local PG 16 instance, holding `TenantConfig FOR UPDATE` for >5s **causes concurrent `reconcileAutoEnrollForUser()` (`TenantConfig FOR SHARE`, 5s timeout) to fail with transaction timeout**.
3. **Mandatory Release 2 Requirement:** Do NOT blindly increase transaction timeouts. Release 2 Smart Revoke, target/policy edits, and 50,000-pair deadline/source maintenance **MUST** use durable batch processing / chunked execution outside a single long-lived `TenantConfig FOR UPDATE` transaction.
