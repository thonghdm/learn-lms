# FL-17 V2 — Phase 05A Implementation (Durable Assignment Operations Foundation)

## 1. Scope & Design Goals

Phase 05A establishes the durable, PostgreSQL-backed assignment operation foundation required before Phase 05B (Diff Preview, Smart Revoke, target/policy editing). It enables bounded-batch `DEADLINE_RECONCILE` operations at 50,000-pair scale (1,000 employees × 50 courses) and durable HR reconciliation recovery without holding `TenantConfig FOR UPDATE` across bulk updates.

**Explicitly excluded in Phase 05A:** Smart Revoke execution, enrollment revocation, `MANUAL_RETENTION` execution, Diff Preview UI, target/policy editing, and advanced AND/OR targeting.

## 2. Schema & Expand-Only Migrations (`20261230100000_fl17_v2_durable_operations`, `20261231100000_fl17_v2_phase05a_hardening`)

- **`User.lastHrMutationAt` (nullable `DateTime`):** Records the latest HR event timestamp per user so out-of-order/older HR events are marked `SUPERSEDED` instead of overwriting newer HR state.
- **`AssignmentOperation`:** Tracks operation identity, `type` (`DEADLINE_RECONCILE`), `source` (`ADMIN` | `SYSTEM`), `organizationId` (`default-academic`), `ruleId` (`onDelete: SetNull` to preserve history), `ruleRevision`, `appliedRevision`, `actorId` (original initiating actor, `onDelete: SetNull`), `authorizedById` (current authorizing admin updated on `retryOperation` takeover, `onDelete: SetNull`), `idempotencyKey`, `payloadHash`, `proposedConfig`, `beforeState`, `status` (`PENDING` | `READY` | `PROCESSING` | `RETRY_PENDING` | `NEEDS_REVIEW` | `COMPLETED` | `FAILED` | `CANCELLED`), `manifestSealed`, per-outcome counters (`appliedCount`, `retainedCount`, `protectedCount`, `skippedCount`, `failedCount`), `checkpointCursor`, `attempts`/`maxAttempts`, `nextRetryAt`, `leaseOwner`, `leaseExpiresAt`, monotonically increasing `fenceToken`, and structured failure metadata.
  - **Partial unique index `AssignmentOperation_active_rule_reservation_idx`:** Enforces at most one active (`PENDING`, `READY`, `PROCESSING`, `RETRY_PENDING`, `NEEDS_REVIEW`) operation per `(organizationId, ruleId)` at the PostgreSQL level.
  - **Partial unique index `AssignmentOperation_idempotency_idx`:** Enforces idempotent deduplication per `(organizationId, actorId, idempotencyKey)` when `idempotencyKey IS NOT NULL`.
- **`AssignmentOperationItem`:** Tracks distinct `(operationId, userId, courseId)` pair outcomes (`PENDING` | `PROCESSING` | `RETRY_PENDING` | `APPLIED` | `RETAINED` | `PROTECTED` | `SKIPPED` | `FAILED`), `reasonCode`, `attempts`, `lastFenceToken`, `previousDueAt`, `nextDueAt`, and `processedAt`.
  - **Unique constraint `@@unique([operationId, userId, courseId])`:** Prevents duplicate pair entries or double application.
- **`AssignmentReconciliationRequest`:** Durable HR reconciliation queue (`PENDING` | `PROCESSING` | `RETRY_PENDING` | `COMPLETED` | `FAILED` | `SUPERSEDED`) with `leaseOwner`, `leaseExpiresAt`, `fenceToken`, and `nextAttemptAt`.
  - **Partial unique index `AssignmentReconciliationRequest_pending_user_idx`:** Coalesces multiple pending HR events for the same `(organizationId, userId)` into a single `PENDING`/`RETRY_PENDING` row while allowing a new `PENDING` row if another request is currently `PROCESSING`.

## 3. Worker Lifecycle, Claims, Leases & Fencing

Implemented in `AssignmentOperationsService` (`backend/src/admin/assignments/assignment-operations.service.ts`) and `AssignmentOperationsWorker` (`backend/src/admin/assignments/assignment-operations.worker.ts`):

- **Multi-process atomic claim:** `claimNextOperation` and `claimNextReconciliation` use `FOR UPDATE SKIP LOCKED` against PostgreSQL `CURRENT_TIMESTAMP` (`timezone('UTC', CURRENT_TIMESTAMP)`), atomically setting `status = 'PROCESSING'`, `leaseOwner = workerId`, `leaseExpiresAt`, and incrementing `fenceToken = fenceToken + 1` and `attempts = attempts + 1`.
- **Fencing & lease validation:** Every batch commit (`processOperationBatch`), finalization, and HR reconciliation completion checks `leaseOwner`, `fenceToken`, `status = 'PROCESSING'`, and `leaseExpiresAt > db_now` under `AssignmentOperation FOR UPDATE`. Stale workers from expired leases or network partitions are fenced (`fenced: true`) and cannot commit effects.
- **Crash & retry semantics:** Transient DB errors (`55P03`, `40P01`, `40001`, `57014`, `P2034`, `P1008`) transition to `RETRY_PENDING` with bounded exponential backoff (`2s * 2^(attempts-1)`, capped at `15m`). Exhausted attempts or permanent errors/drift/permission revocation transition to `NEEDS_REVIEW` with `AuditLog` (`COURSE_ASSIGNMENT_OPERATION.NEEDS_REVIEW`).
- **Graceful shutdown & disable flag:** `ASSIGNMENT_OPERATIONS_WORKER_ENABLED=false` disables the polling interval (`5s`). `onModuleDestroy()` sets `shuttingDown = true`, clears the timer, stops accepting new claims/batches, and awaits any in-flight tick.

## 4. Effective-State Consistency & Batch Deadline Reconciliation

- **Admission (`POST /admin/course-assignments/:id/operations/deadline-reconcile`):** Runs inside `rbac.mutateAcademic` (`TenantConfig FOR UPDATE`), verifies `course_assignment:update`, checks idempotency, active rule reservation, and `expectedRevision` CAS **without** mutating `CourseAssignmentRule` or scanning `Enrollment` rows, creates `AssignmentOperation` (`status = 'PENDING'`, `manifestSealed = false`, `authorizedById = actor.id`), and records `AuditLog` (`COURSE_ASSIGNMENT_OPERATION.CREATE`).
- **Bounded manifest materialization (`prepareOperationManifest`):** `AssignmentOperationsWorker` claims `PENDING` operations and materializes `AssignmentOperationItem` rows in bounded `2,000`-row keyset chunks outside `TenantConfig FOR UPDATE`, sealing `manifestSealed = true` before batch execution.
- **Release 1 `PATCH` boundary preserved:** Synchronous `PATCH /admin/course-assignments/:id` retains its 500-row cap (`422 ASSIGNMENT_DEADLINE_LIMIT`) and rejects (`409 ASSIGNMENT_OPERATION_ACTIVE`) if an active operation reserves the rule.
- **Pair-level effective resolution & bounded-batch execution:** `processOperationBatch` processes `1,000` items per short transaction (`10s` timeout) **without** `TenantConfig FOR UPDATE`, linearizing actor authorization (`User FOR SHARE`) immediately before `Enrollment` updates, locking only the batch's `Enrollment` rows in `ORDER BY "userId" ASC, "courseId" ASC FOR UPDATE` order, and recomputing effective `Enrollment.dueAt = LEAST(independentDueAt, min_rule_due_at)` using pair-level resolution (`APPLIED` item -> `proposedConfig.dueAt`, otherwise `CourseAssignmentRule.dueAt`) consistently with `mandatoryDeadlines`, `LearnerDashboardService`, and `recalculateEnrollmentDeadlinesForCourses`. `finalizeOperationInTx` swaps `CourseAssignmentRule` (`dueAt`, `note`, `revision + 1`) and marks `COMPLETED` atomically.
- **Drift & permission checks:** Before applying each batch and at finalization, the worker verifies `CourseAssignmentRule.revision === ruleRevision` and that `authorizedById ?? actorId` remains `active` with active `'default-academic'` membership and `course_assignment:update`. Divergence pauses the operation as `NEEDS_REVIEW`.

## 5. Durable HR Reconciliation Recovery

`EnterpriseUsersService` (`create`, `update` including deactivation, `transferAdmin`), `LeaveDateService` (`suspendDeparted`), `OrgUnitTransferService` (`syncInTransaction`, `create`), and `OrgUnitsService` (`create`, `update` subtree move in-tx, `import`) enqueue `AssignmentReconciliationRequest` inside the HR mutation transaction (`enqueueReconciliation`), then attempt immediate post-commit flush (`flushPendingReconciliationsForUsers`). `EnrollmentTargetsService.reconcileAutoEnrollForUser` enforces lease/fence validation (`ReconciliationFencedError`) and `COMPLETED` transition inside the same transaction as `TenantConfig FOR SHARE` and `Enrollment` updates.

## 6. Authorized Operation APIs

`AssignmentOperationsController` (`backend/src/admin/assignments/assignment-operations.controller.ts`) exposes:

- `POST /admin/course-assignments/:id/operations/deadline-reconcile` (`course_assignment:update`, requires timezone-qualified ISO-8601 `dueAt` when non-null)
- `GET /admin/assignment-operations/:id` (`course_assignment:view`, scoped to `default-academic`, returns progress without employee PII)
- `GET /admin/assignment-operations/:id/items` (`course_assignment:view`, paginated item outcomes)
- `POST /admin/assignment-operations/:id/retry` (`course_assignment:update`, resumes `NEEDS_REVIEW`/`RETRY_PENDING`)
- `POST /admin/assignment-operations/:id/cancel` (`course_assignment:update`, permitted only before effects, transitions `PENDING`/`READY`/`RETRY_PENDING`/`NEEDS_REVIEW` operations with zero effects to `CANCELLED` without modifying `CourseAssignmentRule`)
