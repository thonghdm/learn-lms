---
name: failure-injection-testing
description: Use for Gate 6 fault-injection and recovery testing: worker crashes before/after commit, lease expiry and multi-process fencing, SIGTERM drain, uncertain storage/SMTP commits, and fail-closed asset checks.
---

# Failure Injection Testing

Validates resilience under partial failure, process crashes, concurrent worker fencing, and uncertain commit outcomes across `AssignmentOperationsWorker`, `CourseCompletionService.recoverPendingAttendanceCompletions`, `MediaCleanupWorker`, `FrozenAsset` downloads, and `EmailLog` delivery.

## Mandatory Checks

1. **Worker Crash Before & After Commit (`M27`, `FL-17 V2`):**
   - Crash before batch commit leaves `AssignmentOperation` resumable via lease expiry + `retry` without duplicate grants or skipped items.
   - Crash after batch commit (before lease release/next batch) resumes cleanly from committed `AssignmentOperationItem` state without re-applying committed items.
2. **Real Two-OS-Process Worker Fencing:**
   - Two separate OS Node processes racing to claim/execute the same `AssignmentOperation` or `recoverPendingAttendanceCompletions` tick do not produce stale side effects, duplicate `Certificate` rows, or duplicate `CertificateSnapshot` records.
   - Expired lease (`clock_timestamp()`) fences out stale worker (`fenceToken` mismatch) cleanly.
3. **Graceful Shutdown (`SIGTERM` / `SIGINT`) Drain:**
   - `AssignmentOperationsWorker` and `CourseCompletionService` (`inFlightRecovery` + `shuttingDown = true`) stop picking up new work, finish/drain in-flight DB/staging work cleanly, and exit without corrupting state.
4. **Uncertain Commit & Storage Rollback Safety (`M09`, `FL-11`, `FL-13`):**
   - `COMMIT_OUTCOME_UNCERTAIN` / `UNKNOWN_OUTCOME` preserves physical uploaded files (`safeRollbackStoredFile`) instead of deleting potentially referenced objects.
   - Post-SMTP DB error or timeout marks `EmailLog` as `failed` with `DELIVERY_UNCERTAIN` (never auto-retries).
5. **Fail-Closed Missing/Corrupt Asset & Backlog Starvation:**
   - Missing or corrupt `FrozenAsset` file on `/learner/certificates/:id/snapshot-assets/:assetHash` fails closed (`500`/`404`, never serves wrong/empty file).
   - Persistently failing enrollment/course at the head of `recoverPendingAttendanceCompletions` (`updatedAt ASC`, `limit = 50`) does not permanently starve healthy enrollments behind it.
6. **BFF / DB / Idempotency Failure Handling:**
   - `Idempotency-Key` replay on `HomeworkService.submit` and `QuestionImportService.commit` returns cached result without duplicate side effects; mismatched payload returns `409 Conflict`.
   - Live BFF handles backend connection loss / `401` / `403` / `409` / `422` without fabricating success or wiping unsaved form drafts.

## Practical Test Procedures

1. Run existing concurrency and failure-recovery E2E suites on isolated PostgreSQL 16 (never port 5432):
   ```powershell
   pnpm --filter lets-learn exec jest --config ./test/jest-e2e.json test/fl17-v2-phase05a-hardening.e2e-spec.ts
   pnpm --filter lets-learn exec jest --config ./test/jest-e2e.json test/fl17-v2-phase08-gate.e2e-spec.ts
   pnpm --filter lets-learn exec jest --config ./test/jest-e2e.json test/fl18-concurrency.e2e-spec.ts
   pnpm --filter lets-learn exec jest --config ./test/jest-e2e.json test/gate2-storage-recovery.e2e-spec.ts
   pnpm --filter lets-learn exec jest --config ./test/jest-e2e.json test/gate3-learning-data-integrity.e2e-spec.ts
   pnpm --filter lets-learn exec jest --config ./test/jest-e2e.json test/gate4-offline-attendance-completion.e2e-spec.ts
   ```
2. Run a real two-OS-process worker test (two separate `node` processes connected to the same disposable PostgreSQL 16 schema) verifying:
   - `AssignmentOperationsWorker` lease claim + stale `fenceToken` rejection.
   - `CourseCompletionService.recoverPendingAttendanceCompletions` concurrent execution (`1` certificate + `1` snapshot created, `0` duplicates, `0` unhandled errors).
3. Send `SIGTERM`/`SIGINT` to a running backend process during an active recovery/operation tick and verify clean drain log + exit code + consistent DB state.
4. Inject a missing physical file for a `FrozenAsset` and a failing `TX2` after `TX1` attendance commit; verify fail-closed asset response and subsequent durable recovery without re-checkout.

## Evidence Requirements

- Exact commands, PIDs/process counts for two-process fencing, injected fault descriptions, and observed DB/HTTP outcomes.
- SQL assertions confirming zero duplicate `Certificate` / `CertificateSnapshot` / `AssignmentOperationItem` / `HomeworkSubmissionAttempt` rows after fault injection.
- Shutdown drain logs and exit codes for `SIGTERM`/`SIGINT` test.

## Failure Criteria

- Any duplicate certificate, snapshot, homework attempt, or enrollment mutation caused by worker race or crash recovery.
- Stale worker continuing to mutate DB rows after lease expiry or `fenceToken` advance.
- Physical file deletion during uncertain DB commit, or silent `200` on missing/corrupt `FrozenAsset`.
- Unbounded hang on `SIGTERM` or silent data loss on `TX2` failure after `TX1` attendance commit.

## Safety Boundaries

- **Never** inject faults, kill processes, or corrupt files on production, staging, or shared developer databases (port 5432).
- **Never** run destructive filesystem fault tests outside a dedicated disposable test `MEDIA_LOCAL_DIR` inside the test runner's temp/artifact directory.
- **Always** drop temporary schemas and clean up spawned worker processes on teardown.
