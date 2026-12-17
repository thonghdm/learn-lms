# FL-17 V2 — Release 1 Performance Baseline

**Test:** `backend/test/fl17-v2-perf.e2e-spec.ts` on isolated PostgreSQL 16 (`postgres:16-alpine`, `127.0.0.1:55439`).  
**Workload:** Synthetic `AUTO_ENROLL` batch `enroll()` (upserts `Enrollment` + inserts `EnrollmentSource`) and `recalculateEnrollmentDeadlinesForCourses()` across 50 courses.

| Employees | Courses | User-Course Pairs | `enroll()` + `EnrollmentSource` (ms) | `recalculateEnrollmentDeadlinesForCourses()` (ms) |
| ---: | ---: | ---: | ---: | ---: |
| 10 | 50 | 500 | 114 ms | 138 ms |
| 100 | 50 | 5,000 | 784 ms | 1,088 ms |
| 500 | 50 | 25,000 | 4,102 ms | 7,569 ms |
| 1,000 | 50 | 50,000 | 13,618 ms | 13,183 ms |

## Observations & Release 2 Implications

1. **Single-query batching works:** 50,000 `Enrollment` + 50,000 `EnrollmentSource` rows were created/upserted in **13.6s** using a single `unnest` + `INSERT ... ON CONFLICT` statement (1 DB round-trip for `Enrollment`, 1 for `EnrollmentSource`).
2. **Transaction timeout risk at 50k pairs:** 13.6s is close to the default 20s `RbacService.mutate()` interactive transaction timeout. In Release 2, Smart Revoke and target-changing edits at 50,000 pairs MUST use chunked/paged execution or a persistent background job rather than a single 50k-pair HTTP transaction.
3. **Indexes verified:** `EnrollmentSource_enrollmentId_sourceKey_key`, `EnrollmentSource_organizationId_enrollmentId_status_idx`, `EnrollmentSource_assignmentRuleId_status_idx`, `EnrollmentSource_programId_status_idx`.
