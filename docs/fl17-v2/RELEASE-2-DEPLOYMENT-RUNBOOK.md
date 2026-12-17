# FL-17 V2 — Release 2 Deployment & Recovery Runbook

## 1. Runtime & Build Prerequisites

- **Node.js:** `v24.24.0` (must match `.nvmrc` `24`).
- **Package manager:** `pnpm 10.28.2`.
- **PostgreSQL:** PostgreSQL 16 (`docker-compose.yml` uses `postgres:16-alpine`).
- **Required environment variables:**
  - Backend: `DATABASE_URL`, `JWT_SECRET` (>= 32 bytes, unique), `INTERNAL_API_KEY` (>= 32 bytes), `AUTO_MIGRATE` (`true` default; set `false` when running explicit pre-deploy `prisma migrate deploy`), `ASSIGNMENT_OPERATIONS_WORKER_ENABLED` (`true` default; set `false` on dedicated non-worker API nodes if desired).
  - Frontend: `BACKEND_INTERNAL_URL`, `NEXTAUTH_SECRET` (>= 32 bytes, independent from `JWT_SECRET`), `INTERNAL_API_KEY` (must match backend).
- **Prisma Client generation:**
  - Run `pnpm -C backend exec prisma generate` in a clean environment before building (`pnpm --filter lets-learn build`).
  - **Known Windows local limitation:** If a local IDE/TS server or running Node process holds a lock on `node_modules/.pnpm/@prisma+client.../query_engine-windows.dll.node`, `prisma generate` fails with `EPERM: operation not permitted, rename ...`. Stop the locking process or run in a clean CI/Linux container; do not terminate unrelated developer processes.

## 2. Mixed-Version Compatibility & Rollout Policy

**Rolling mixed-version deployment is UNSUPPORTED.** Do not claim zero-downtime rolling compatibility across Release 1 (or pre-V2) and Release 2 writers:

- **Unsafe old writers:**
  - Pre-V2 / Release 1 `AssignmentsService`, `EnrollmentTargetsService`, `ProgramsService`, and HR reconciliation workers do not consult `AssignmentOperation` / `AssignmentOperationItem` effective state (`effective-rule-state.ts`), `consentedOfflineSeats`, or `withdrawnPairs` (`DELETE_RULE_*` / `EDIT_RULE`).
  - Running old writers concurrently with Release 2 `AssignmentOperationsWorker` can resurrect withdrawn `AUTO_ENROLL` grants, overwrite `Enrollment.dueAt` with stale rule deadlines, or mutate `CourseAssignmentRule.revision` without `AssignmentOperation` reservation.
- **Unsafe rollback:**
  - **Never** restart old Release 1 or pre-V2 binaries against a database that has Release 2 `AssignmentOperation`, `AssignmentOperationItem`, `AssignmentChangePreview`, `AssignmentPreviewSlot`, `MANUAL_RETENTION`, `SMART_REVOKE`, or `ADMIN_MANUAL` source rows.
  - Rollback after Release 2 operational state is written must be **database restore** (from pre-upgrade backup) or **forward-recovery** (hotfix on Release 2).

## 3. Controlled Deployment Procedure

1. **Drain old writers and workers:**
   - Put the application in maintenance mode or stop all old backend instances (including HR/publication callers and background workers) so no old writer holds `TenantConfig` or mutates `Enrollment` / `CourseAssignmentRule`.
2. **Take and verify PostgreSQL backup:**
   - Run `pg_dump --format=custom --file=pre_r2_backup.dump "$DATABASE_URL"`.
   - Verify backup readability (`pg_restore --list pre_r2_backup.dump`) and, in staging/DR, test restore into a disposable database before production cutover.
3. **Apply Prisma migrations (expand-only):**
   - Run `pnpm -C backend exec prisma migrate deploy`.
   - Release 2 migrations on top of Release 1 (`20261229100000`):
     - `20261230100000_fl17_v2_durable_operations`
     - `20261231100000_fl17_v2_phase05a_hardening`
     - `20270101100000_fl17_v2_phase05b_preview`
     - `20270102100000_fl17_v2_phase06_smart_revoke`
     - `20270103100000_fl17_v2_phase07_edit_policy_admin_enroll`
   - Verify `prisma migrate status` reports all 42 migrations applied and no pending/failed migrations.
4. **Build and deploy Release 2 backend + frontend:**
   - Deploy Release 2 backend (`node dist/main`) and frontend (`next start`).
   - Multiple Release 2 backend replicas are safe: `AssignmentOperationsWorker` uses `FOR UPDATE SKIP LOCKED`, monotonic `fenceToken`, PostgreSQL `clock_timestamp()` leases, and `AssignmentPreviewSlot` (`pg_advisory_xact_lock`) for cross-process coordination.

## 4. Backup, Restore & Migration Recovery

- **Clean-database restoration requirement (do not restore in-place with `--clean`):**
  - `pg_restore --clean --if-exists` against an already-migrated Release 2 database only drops objects present in the pre-upgrade dump and leaves Release 2-only tables, columns, enums, and `_prisma_migrations` entries behind.
  - Always restore `pre_r2_backup.dump` into a **clean target database** (drop and recreate the database or target schema first, then run `pg_restore --dbname="$CLEAN_DATABASE_URL" pre_r2_backup.dump`).
- **Data-loss warning on rollback:**
  - Restoring `pre_r2_backup.dump` **permanently discards all post-backup writes** committed after the backup was taken (including new enrollments, cancellations, assignment operations, completions, and audit logs).
- **If `prisma migrate deploy` fails before any Release 2 traffic:**
  - Inspect `_prisma_migrations` and PostgreSQL logs.
  - Either fix the environmental cause and resolve the failed migration with `prisma migrate resolve --rolled-back <migration_name>` before re-running `prisma migrate deploy`, or restore `pre_r2_backup.dump` into a **clean target database**.
- **If an emergency rollback is required after Release 2 traffic:**
  - Drain Release 2 backend/workers first.
  - Restore `pre_r2_backup.dump` into a **clean target database** before starting Release 1 binaries (accepting loss of post-backup writes, or use forward-recovery with a Release 2 hotfix if post-backup writes must be preserved).

## 5. Worker Lifecycle, Graceful Shutdown & Operational Recovery

- **Worker toggle:** `ASSIGNMENT_OPERATIONS_WORKER_ENABLED=false` disables the 5-second polling interval on startup (`AssignmentOperationsWorker.onModuleInit`). Re-enabling and restarting resumes all `PENDING`, `READY`, and `RETRY_PENDING` operations.
- **Graceful shutdown (`SIGTERM` / `OnModuleDestroy`):**
  - Stops the interval timer, awaits any in-flight batch transaction, and calls `releaseLeaseOnShutdown` so the operation returns to `READY` / `PENDING` with `leaseOwner = NULL` for immediate pickup by another replica.
- **Crashed worker / expired lease:**
  - If a worker process dies mid-batch, the database transaction rolls back automatically. Once `leaseExpiresAt < timezone('UTC', clock_timestamp())`, another worker reclaims the operation via `claimNextOperation`, increments `fenceToken`, and fences out any stale worker (`fenced: true`).
- **`NEEDS_REVIEW` recovery:**
  - Operations paused in `NEEDS_REVIEW` (`OFFLINE_SEAT_CONSENT_REQUIRED`, `OFFLINE_ATTENDANCE_DRIFT`, `ACTOR_PERMISSION_REVOKED`, `REVISION_DRIFT`, `DUPLICATE_ASSIGNMENT_RULE`) preserve all already-committed `APPLIED`/`RETAINED`/`PROTECTED` item outcomes.
  - Operators inspect `GET /admin/assignment-operations/:id/remaining-preview`, resolve the blocking condition (e.g., review newly added offline seats, restore actor permission, or remove the duplicate rule), and call `POST /admin/assignment-operations/:id/retry` (passing `remainingPreviewHash` and `renewedOfflineSeatConsent: true` when offline seat drift occurred).
- **Bounded operational & preview retention policy:**
  - Preview build concurrency is bounded per-actor (`2`) and per-tenant (`6`) via `AssignmentPreviewSlot` with a 2-minute lease (`expiresAt`) cleaned up on subsequent slot acquisitions.
  - Expired unconsumed `AssignmentChangePreview` rows (>5 min past `expiresAt` and not linked to any `AssignmentOperation`) and excess unconsumed previews per actor (`>10`) are pruned in bounded batches of `100` (`cleanupExpiredPreviews`), preserving all consumed previews and `AssignmentOperation` / `AuditLog` recovery evidence.
