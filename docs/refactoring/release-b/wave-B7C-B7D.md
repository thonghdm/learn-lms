# Release B — Wave B7C–B7D Consolidated Report

**Branch:** `refactor/release-b-deep-architecture`  
**Starting Baseline:** `ab003b9005e7cc8afe92882ea89b1d098939d446`  
**Commits (Separate Logical Commits):**
- **Wave B7C (Batch Execution Decomposition):** `d85ba95` (`refactor(assignments): decompose transaction-scoped batch execution`)
- **Wave B7D (Operation Lifecycle, Lease & Recovery):** `10f5207` (`refactor(assignments): extract operation lifecycle and lease coordination`)
**Toolchain:** Node `v24.24.0` (matches `.nvmrc` `24`), `pnpm 10.28.2`  
**Status:** **WAVE B7C–B7D — DONE / READY FOR REVIEW** (B8 not started)

---

## 1. Sub-Wave Structural Records

### Wave B7C — Transaction-Scoped Batch Execution (`d85ba95`)

- **Extracted modules:**
  - [`backend/src/admin/assignments/assignment-batch-context.ts`](../../../backend/src/admin/assignments/assignment-batch-context.ts) (`633` LOC, `17,847` B, `26` AST decision sites): `loadDeleteRuleBatchContextInTx`, `loadEditRuleBatchContextInTx`, shared `pairKey`, `buildPairSet`, `buildLinkPairSet`. Preserves exact query semantics and transaction scoping (`tx`).
  - [`backend/src/admin/assignments/assignment-batch-writes.ts`](../../../backend/src/admin/assignments/assignment-batch-writes.ts) (`452` LOC, `14,216` B, `30` AST decision sites): `lockOfflineSessionsForUpdateInTx`, `cancelRegisteredOfflineSeatsInTx`, `revokeRuleEnrollmentSourcesInTx`, `upsertManualRetentionSourcesInTx`, `updateOperationItemOutcomesInTx`, `checkpointOrFinalizeBatchInTx`. Consolidates duplicated offline-seat lock/drift/cancel, `EnrollmentSource` revocation, `MANUAL_RETENTION` upsert, item outcome unnest updates, and batch checkpoint/finalize tails.
  - [`backend/src/admin/assignments/assignment-batch-executor.ts`](../../../backend/src/admin/assignments/assignment-batch-executor.ts) (`1,617` LOC, `51,330` B, `163` AST decision sites): `executeOperationBatch`, `handleEmptyBatchInTx`, `executeDeadlineReconcileBatchInTx`, `executeDeleteRuleBatchInTx`, `executeEditRuleBatchInTx`. Consumes caller/executor `tx` without nested transactions; preserves `AssignmentOperation FOR UPDATE` -> actor `FOR SHARE` -> `AssignmentOperationItem FOR UPDATE SKIP LOCKED` -> `Enrollment (userId, courseId) FOR UPDATE` -> `assertLeaseStillValidInTx` -> `OfflineSession (id) FOR UPDATE` lock ordering.
- **Unit & characterization tests added:** `assignment-batch-executor.spec.ts` (`6` tests).

### Wave B7D — Operation Lifecycle, Lease & Recovery (`10f5207`)

- **Extracted module:**
  - [`backend/src/admin/assignments/assignment-operation-lifecycle.ts`](../../../backend/src/admin/assignments/assignment-operation-lifecycle.ts) (`984` LOC, `29,815` B, `88` AST decision sites): Consolidates `ACTIVE_OPERATION_STATUSES`, `TERMINAL_OPERATION_STATUSES`, `OPERATION_LEASE_MS` (`30_000`), `RECONCILIATION_LEASE_MS` (`30_000`), `OPERATION_WORKER_POLL_INTERVAL_MS` (`5_000`), `DEFAULT_BATCH_SIZE` (`1_000`), `DEFAULT_MANIFEST_CHUNK_SIZE` (`2_000`), `MAX_BACKOFF_MS` (`900_000`), `OperationLeaseExpiredError`, `backoffMs`, `isTransientDbError`, `recomputeOperationCounts`, `formatAssignmentOperation`, `claimNextOperation`, `verifyAndLockAuthorizingActor`, `assertLeaseStillValidInTx`, `pauseForReviewInTx`, `finalizeOperationInTx`, `releaseLeaseOnShutdown`, `retryAssignmentOperation`, `cancelAssignmentOperation`.
- **Preserved facade & worker:** `AssignmentOperationsService` retains its public NestJS facade and re-exports `ACTIVE_OPERATION_STATUSES`, `TERMINAL_OPERATION_STATUSES`, `OperationLeaseExpiredError`; `AssignmentOperationsWorker` imports `OPERATION_WORKER_POLL_INTERVAL_MS` and preserves `onModuleDestroy()` draining.
- **Unit tests added:** `assignment-operation-lifecycle.spec.ts` (`6` tests).

---

## 2. Before / After LOC, Bytes & AST Decision Sites

| File | Before LOC / Bytes / Dec | After LOC / Bytes / Dec | Delta LOC / Dec |
|---|---:|---:|---:|
| `assignment-operations.service.ts` | `4,937` / `166,029` / `467` | `1,723` / `55,034` / `154` | `-3,214` / `-313` |
| `assignment-operations.worker.ts` | `153` / `4,002` / `24` | `154` / `4,116` / `24` | `+1` / `0` |
| `assignment-batch-context.ts` | `0` / `0` / `0` | `633` / `17,847` / `26` | `+633` / `+26` |
| `assignment-batch-writes.ts` | `0` / `0` / `0` | `452` / `14,216` / `30` | `+452` / `+30` |
| `assignment-batch-executor.ts` | `0` / `0` / `0` | `1,617` / `51,330` / `163` | `+1,617` / `+163` |
| `assignment-operation-lifecycle.ts` | `0` / `0` / `0` | `984` / `29,815` / `88` | `+984` / `+88` |
| **Total Touched Production** | **`5,090` / `170,031` / `491`** | **`5,563` / `172,358` / `485`** | **`+473` / `-6`** |

Largest method size in `assignment-operations.service.ts` dropped from `1,038` LOC (`processEditRuleBatchInTx`) to `416` LOC (`createEditRuleOperation`).

---

## 3. Scale Matrix Comparison (50,000 Pairs, PG16 `127.0.0.1:55457`)

| Suite | Baseline (`ab003b9`) | B7C (`d85ba95`) | B7D (`10f5207`) | Status |
|---|---:|---:|---:|---|
| `fl17-v2-phase05a-scale` | `26.458 s` (`manifestPrepMs=5231`, `totalExecMs=12085`, `timeoutCount=0`) | `28.228 s` (`manifestPrepMs=5513`, `totalExecMs=12640`, `timeoutCount=0`) | `29.334 s` (`manifestPrepMs=5423`, `totalExecMs=12912`, `timeoutCount=0`) | **PASS** |
| `fl17-v2-phase05b-scale` | `34.918 s` (`50k=8498ms`) | `28.590 s` (`50k=6015ms`) | `36.562 s` (`50k=7267ms`) | **PASS** |
| `fl17-v2-phase06-scale` | `89.999 s` (`execMs=51109`, `p50=446`, `p95=8527`) | `91.532 s` (`execMs=48389`, `p50=584`, `p95=2267`) | `59.949 s` (`execMs=24833`, `p50=456`, `p95=553`) | **PASS** |
| `fl17-v2-phase07-scale` | `64.960 s` (`p50=720`, `p95=1169`) | `68.702 s` (`p50=829`, `p95=1196`) | `95.556 s` (`p50=1037`, `p95=6292`) | **PASS** |
| `fl17-v2-perf` | `69.610 s` (`50k deadline hrMs=108`) | `70.519 s` (`50k deadline hrMs=109`) | `74.518 s` (`50k deadline hrMs=98`) | **PASS** |

---

## 4. Cumulative Verification Ledger (B7D)

| Check | Command / Scope | Result / Duration | Status |
|---|---|---|---|
| Backend TypeScript | `pnpm --dir backend exec tsc --noEmit` | Exit `0` | **PASS** |
| Backend Nest build | `pnpm --filter lets-learn build` | Exit `0` | **PASS** |
| Changed-file ESLint | `eslint --fix` on all changed/new B7C–B7D files | `0` errors | **PASS** |
| Runtime import cycles | AST cycle scan over `backend/src/` (`288` files) | `0` cycles | **PASS** |
| Assignment unit suites | `pnpm --dir backend test -- --testPathPatterns="admin/assignments"` | `8/8` suites, `31/31` tests (`16.559 s`) | **PASS** |
| Cumulative PG16 E2E | `fl17`, `fl17-publication`, `fl17-v2-*` (9), `org-unit-transfers`, `fl27-bootstrap-workers`, `gate1-m19`, `gate4-offline-attendance-completion` on `127.0.0.1:55457` | `13/13` suites, `72/72` tests (`185.963 s`) | **PASS** |
| 50k Scale & Perf E2E | `phase05a/05b/06/07-scale`, `fl17-v2-perf` on `127.0.0.1:55457` | `5/5` suites, `5/5` tests (`296.289 s`) | **PASS** |
| Two-OS-process fencing | `verify-fencing.mjs` (2 separate Node processes against PG16 `127.0.0.1:55457`) | Concurrent claim `1` winner (`fenceToken=1`), expired lease reclaim (`fenceToken=2`), stale worker `fenced=true`, `4/4` `APPLIED`, `0` duplicates | **PASS** |
| Recovery, drain & actor revocation | `verify-b7d-recovery.mjs` against PG16 `127.0.0.1:55457` | Pre-commit crash -> `NEEDS_REVIEW` -> `retryOperation`, `onModuleDestroy()` drain (`2 -> 4` retained, `leaseOwner=null`), `0` duplicate sources, revoked actor -> `NEEDS_REVIEW` | **PASS** |
| Linux `SIGTERM` drain | Native Linux signal drain check | Windows host (no WSL Linux distro) | **NOT_RUN** |
| Storage & diff hygiene | `backend/uploads/` before/after inventory + `git diff --check` | `Count: 0`, `0` delta, `git diff --check` exit `0` | **PASS** |
