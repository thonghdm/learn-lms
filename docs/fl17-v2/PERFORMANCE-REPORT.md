# FL-17 V2 — Release 1 Performance & Lock Gate Report

**Test:** `backend/test/fl17-v2-perf.e2e-spec.ts` on isolated PostgreSQL 16 (`postgres:16-alpine`, `127.0.0.1:55439`).  
**Workload:** Actual Release 1 `AssignmentsService.sync()` (1 page) and `AssignmentsService.updateMetadata()` (`note`-only vs `dueAt` edit inside `RbacService.mutateAcademic()` with `TenantConfig FOR UPDATE`) concurrent with `EnrollmentTargetsService.reconcileAutoEnrollForUser()` (`TenantConfig FOR SHARE`, 5,000 ms Prisma default interactive tx timeout).

## Historical benchmark at 922cfa8

- **Sync Page (`AssignmentsService.sync`, 1st page):** `251 ms`, `1,000` enrollments created (`1` page of users × 50 courses).

| Employees | Courses | User-Course Pairs | `note`-only Edit (ms) | `dueAt` Edit + Recalc (ms) | Concurrent HR Wait (ms) | `dueAt` Tx Timed Out (20s)? | Concurrent HR Timed Out (5s)? |
| ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |
| 10 | 50 | 500 | 84 ms | 718 ms | 717 ms | No | No |
| 100 | 50 | 5,000 | 94 ms | 9,686 ms | 9,686 ms | No | **Yes** (`>5,000 ms`) |
| 500 | 50 | 25,000 | 63 ms | 5,640 ms | 5,640 ms | No | **Yes** (`>5,000 ms`) |
| 1,000 | 50 | 50,000 | 66 ms | 10,465 ms | 14 ms *(acquired before lock)* | No | No *(would timeout if queued behind `FOR UPDATE`)* |

The nominal 500-pair point already contained 1,000 pairs from the first sync. The original timer included both promises and treated any rejection as timeout. At 50,000 pairs HR ran first, so that row provides no evidence of safe contention.

## Final Release 1 gate

PostgreSQL 16.15 on 127.0.0.1 port 55483, disposable schema. The test asserts each actual enrollment count before the edit. The service acquires TenantConfig FOR UPDATE before sessionActor. A test hook there starts reconciliation for an affected user. A separate connection checks pg_blocking_pids against the holder PID and the waiting FOR SHARE statement before allowing the writer to proceed. Missing contention or an HR rejection fails the test.

| Active pairs | HR during note (ms) | HR during date PATCH (ms) | Date outcome |
| ---: | ---: | ---: | --- |
| 500 | 392 | 569 | committed |
| 5,000 | 175 | 126 | 422 rollback |
| 25,000 | 198 | 113 | 422 rollback |
| 50,000 | 145 | 119 | 422 rollback |

These are single observations of HR elapsed time including retries and reconciliation. They do not measure isolated PATCH latency. In the same run HR completed during removal of one course (1,000 pairs, 2,445 ms including an intentional 2,200 ms hold to exercise retry), archive (49,000 pairs, 1,928 ms) and deletion (49,000 pairs, 9,180 ms). Deletion uses a republished fixture with dates restored. Archive and deletion both assert zero residual dated rows. A separate earlier run with an affected user recorded 10,862 ms during deletion. Other writers may still queue. Program additions and restoration have functional coverage only at smaller scale.

The 500-row admission rule counts all ACTIVE enrollments across the courses, including users outside the targeted audience. A probe stops at 501. PostgreSQL statement and Prisma transaction budgets also apply since row count alone cannot bound rule fan-out or IO. Delete, HR and program changes retain their prior APIs. No assertion of production latency or of durable processing at scale is made. See [Phase 05A](PHASE-05A.md).

## Phase 05A Durable Batch Gate (D24 — 50,000 Pairs, Post-Hardening)

On isolated PostgreSQL 16 (`127.0.0.1:55495`), `fl17-v2-phase05a-scale.e2e-spec.ts` executed `DEADLINE_RECONCILE` across `1,000` employees × `50` courses (`50,000` distinct pairs) with separated short admission, bounded `2,000`-row keyset manifest preparation, and `50` bounded batches of `1,000` items without `TenantConfig FOR UPDATE`:
- Admission (`POST .../deadline-reconcile`): `163 ms` (down from `4,443 ms` pre-hardening)
- Manifest preparation (`25` chunks × `2,000` items): `5,792 ms`
- Total batch execution: `13,573 ms` (`p50 = 239 ms`, `p95 = 482 ms`, `p99 = 526 ms`, `max = 526 ms`)
- Concurrent HR updates (`5` samples): `p50 = 482 ms`, `max = 526 ms`, `0` timeouts
- Concurrent learner progress (`4` samples): `p50 = 17 ms`, `max = 33 ms`, `0` timeouts
- Outcomes: `50,000` applied, `0` skipped, `0` failed, `rssDelta = 90 MB`

## Phase 05B Diff Preview Scale Gate (P25 — 50,000 Pairs)

On isolated PostgreSQL 16 (`127.0.0.1:55496`), `fl17-v2-phase05b-scale.e2e-spec.ts` measured read-only `delete-preview` planning without `TenantConfig FOR UPDATE` (`0 ms` lock hold, `0` timeouts, `0` deadlocks):
- `10 × 50` (`500` pairs): `235 ms`, `rssDelta = 0 MB`
- `100 × 50` (`5,000` pairs): `715 ms`, `rssDelta = 8 MB`
- `500 × 50` (`25,000` pairs): `3,265 ms`, `rssDelta = 38 MB`
- `1,000 × 50` (`50,000` pairs): `6,794 ms`, `rssDelta = 203 MB`, concurrent HR `[524, 372, 395] ms`, concurrent learner `[31, 3, 20] ms`
- Preview storage across all 4 tiers: `52,076,544` bytes (~49.7 MB)

## Phase 06 Smart Revoke Scale Gate (S29 — 50,000 Pairs)

On isolated PostgreSQL 16 (`127.0.0.1:55497`), `fl17-v2-phase06-scale.e2e-spec.ts` executed `DELETE_RULE_REVOKE_ELIGIBLE` across `1,000` employees × `50` courses (`49,999` active + `1` `ADMIN_MANUAL` = `50,000` pairs) with mixed protections (`SELF_ENROLLMENT`, `LEGACY_UNKNOWN`, `Certificate`, `OfflineAttendance` `REGISTERED`/`CHECKED_IN`, `ADMIN_MANUAL`), `0` timeouts, `0` deadlocks, and `0` `TenantConfig FOR UPDATE` lock holds during batch execution:
- Delete preview planning: `10,493 ms`
- Confirmation admission (`POST .../operations/delete`): `201 ms`
- Manifest preparation: `6,029 ms`
- Total batch execution (`50` batches × `1,000` items): `36,966 ms` (`p50 = 674 ms`, `p95 = 928 ms`, `p99 = 3,757 ms`, `max = 3,757 ms`)
- Concurrent HR updates (`5` samples): `[32, 21, 38, 17, 27] ms`, `0` timeouts
- RSS delta: `313 MB`

## Phase 07 / Phase 08 Final-Candidate Mixed Edit + Smart Revoke Gate (E39 — 50,000 Pairs)

On isolated PostgreSQL 16 (`127.0.0.1:55499`), `fl17-v2-phase07-scale.e2e-spec.ts` executed `EDIT_RULE` (`REVOKE_ELIGIBLE`) across `1,000` employees × `50` courses (`400` kept + `400` removed with `50` learning-protected + `200` added with `1` `ADMIN_MANUAL` exclusion = `50,000` pairs) with `dueAt` change and concurrent HR reconciliations, `0` timeouts, `0` deadlocks, and `0` `TenantConfig FOR UPDATE` lock holds during execution:
- Edit preview planning: `11,339 ms` (`9,219 ms` in standalone run)
- Operation admission (`POST .../operations/edit`): `279 ms` (`164 ms` standalone)
- Manifest preparation: `9,503 ms` (`6,833 ms` standalone)
- Total batch execution (`50` batches × `1,000` items): `p50 = 791 ms`, `p95 = 1,557 ms`, `p99 = 1,602 ms`, `max = 1,602 ms` (`p50 = 860 ms`, `p95 = 1,472 ms` standalone)
- Concurrent HR updates (`5` samples): `[109, 74, 55, 58, 55] ms`, `0` timeouts
- Final state: `32,499` `ACTIVE`, `17,500` `SMART_REVOKE`, `1` `ADMIN_MANUAL`
- RSS delta: `365 MB` (`271 MB` standalone)
