# FL-17 V2 — Phase 05A Verification Report

**Date:** 2026-12-17  
**Branch:** `feat/fl-17-v2-edit-smart-revoke`  
**Baseline:** `feat/fl-17-v2-enrollment-foundation` (`b3b89f26d0eea1ac04413567c47642ab2afe9c65`)  
**Environment:** Node `v24.24.0` (matches `.nvmrc` `24`), pnpm `10.28.2`, disposable PostgreSQL 16 (`postgres:16-alpine` on `127.0.0.1:55490`, isolated schemas via `backend/test/postgres-test-db.ts`).

## 1. D01–D24 Verification Matrix

| ID | Scenario | Verification Suite | Status |
| --- | --- | --- | --- |
| D01 | Atomic job creation (`AssignmentOperation` + sealed `AssignmentOperationItem` manifest) | `fl17-v2-phase05a.e2e-spec.ts` | **PASS** |
| D02 | Idempotent duplicate job submission (`idempotencyKey` + `payloadHash` conflict check) | `fl17-v2-phase05a.e2e-spec.ts` | **PASS** |
| D03 | Concurrent conflicting rule operations (`409 ASSIGNMENT_OPERATION_ACTIVE` on op & `PATCH`) | `fl17-v2-phase05a.e2e-spec.ts` | **PASS** |
| D04 | Two independent OS worker processes (`phase05a-worker-process.cjs` via `child_process.spawn`) | `fl17-v2-phase05a.e2e-spec.ts` | **PASS** |
| D05 | Duplicate item delivery (unique `(operationId, userId, courseId)` + conditional update) | `fl17-v2-phase05a.e2e-spec.ts` | **PASS** |
| D06 | Worker crash before commit (`beforeEffects` fault injection) | `fl17-v2-phase05a.e2e-spec.ts` | **PASS** |
| D07 | Worker crash after commit (`afterCommit` fault injection, no double-count on recovery) | `fl17-v2-phase05a.e2e-spec.ts` | **PASS** |
| D08 | Recovery after backend restart / expired lease | `fl17-v2-phase05a.e2e-spec.ts` | **PASS** |
| D09 | Lease expiry and reclaim (`fenceToken` incremented monotonically) | `fl17-v2-phase05a.e2e-spec.ts` | **PASS** |
| D10 | Stale worker fencing (old `fenceToken` rejected with `fenced: true`, 0 effects) | `fl17-v2-phase05a.e2e-spec.ts` | **PASS** |
| D11 | Transient failure (`55P03`) and `RETRY_PENDING` backoff recovery | `fl17-v2-phase05a.e2e-spec.ts` | **PASS** |
| D12 | Permanent failure / review pause (`NEEDS_REVIEW` + `AuditLog`) | `fl17-v2-phase05a.e2e-spec.ts` | **PASS** |
| D13 | Checkpoint recovery across batches without skipped items | `fl17-v2-phase05a.e2e-spec.ts` | **PASS** |
| D14 | Revision change during execution (`REVISION_DRIFT` -> `NEEDS_REVIEW`) | `fl17-v2-phase05a.e2e-spec.ts` | **PASS** |
| D15 | Permission revoked during execution (`ACTOR_PERMISSION_REVOKED` -> `NEEDS_REVIEW`) | `fl17-v2-phase05a.e2e-spec.ts` | **PASS** |
| D16 | Concurrent HR transfer (`EnterpriseUsersService.update` during batch execution) | `fl17-v2-phase05a.e2e-spec.ts` | **PASS** |
| D17 | Newer HR state supersedes older events (`SUPERSEDED` on stale `eventTimestamp`) | `fl17-v2-phase05a.e2e-spec.ts` | **PASS** |
| D18 | Concurrent learner activity (`ProgressService.updateVideoProgress` preserved) | `fl17-v2-phase05a.e2e-spec.ts` | **PASS** |
| D19 | Independent deadline protection (`Enrollment.independentDueAt` preserved) | `fl17-v2-phase05a.e2e-spec.ts` | **PASS** |
| D20 | `ADMIN_MANUAL` protection (cancelled enrollment never reactivated) | `fl17-v2-phase05a.e2e-spec.ts` | **PASS** |
| D21 | Accurate progress and audit counts (`CREATE` and `COMPLETED` `AuditLog` entries) | `fl17-v2-phase05a.e2e-spec.ts` | **PASS** |
| D22 | Worker disable flag (`ASSIGNMENT_OPERATIONS_WORKER_ENABLED=false`) and graceful shutdown | `fl17-v2-phase05a.e2e-spec.ts` | **PASS** |
| D23 | Cross-organization isolation (`404` on non-`default-academic` operation) | `fl17-v2-phase05a.e2e-spec.ts` | **PASS** |
| D24 | 50,000-pair deadline reconciliation (1,000 employees × 50 courses + concurrent HR & learner) | `fl17-v2-phase05a-scale.e2e-spec.ts` | **PASS** |

## 2. D24 50,000-Pair Scale Measurements (Local Isolated PostgreSQL 16 — Post-Hardening)

- **Admission (`POST .../deadline-reconcile`, reservation only under `TenantConfig FOR UPDATE`):** `163 ms` (down from `4,443 ms`)
- **Manifest preparation (`25` bounded keyset chunks × `2,000` items, outside `TenantConfig FOR UPDATE`):** `5,792 ms`
- **Batch execution (`50` batches × `1,000` items):** `13,573 ms` total
- **Batch latency:** `p50 = 239 ms`, `p95 = 482 ms`, `p99 = 526 ms`, `max = 526 ms`
- **Concurrent HR updates (`5` samples during execution):** `p50 = 482 ms`, `max = 526 ms` (`0` timeouts, vs `>5,000 ms` timeout in Release 1)
- **Concurrent learner progress (`4` samples during execution):** `p50 = 17 ms`, `max = 33 ms` (`0` timeouts)
- **Outcomes:** `appliedCount = 50,000`, `skippedCount = 0`, `failedCount = 0`, `timeoutCount = 0`, `rssDeltaMb = 90 MB`

See [Phase 05A Hardening Gate (H01–H15)](PHASE-05A-HARDENING.md) for full hardening verification (`fl17-v2-phase05a-hardening.e2e-spec.ts` 7/7 PASS) and the 12-suite PostgreSQL 16 regression gate.

*Note: Measurements are from local isolated PostgreSQL 16 and do not constitute production SLA claims.*
