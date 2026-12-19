# Gate 6 — Controlled Deployment & Rollback Runbook

Follows [Release 2 Deployment Runbook](../fl17-v2/RELEASE-2-DEPLOYMENT-RUNBOOK.md) and [Backup & Recovery Runbook](../RUNBOOK-BACKUP-RECOVERY.md). Zero-downtime rolling compatibility across incompatible schema/worker versions is **not** supported; controlled drain is mandatory.

## 1. Pre-Deploy Checks & Safe Defaults
- Confirm Node matches `.nvmrc` (`24`, verified `v24.24.0`) and `pnpm 10.28.2`.
- Verify production `.env` keeps kill-switches and safety flags intact:
  - `PUBLIC_REGISTRATION_ENABLED=false` (`BIZ-01`)
  - `PRIVATE_ORGANIZATIONS_ENABLED=false` / `NEXT_PUBLIC_PRIVATE_ORGANIZATIONS_ENABLED=false` (`BIZ-14`)
  - `MEDIA_CLEANUP_WORKER_ENABLED=false` and `MEDIA_CLEANUP_DRY_RUN=true` (`M09`)
  - `JWT_SECRET`, `NEXTAUTH_SECRET`, and `INTERNAL_API_KEY` distinct and `>= 32` bytes.
  - AI features (`FL-26` / `M26`) excluded from Go-Live scope.

## 2. Controlled Drain & Deployment Sequence
1. **Drain Old Writers & Workers:** Stop all old backend API instances and background workers (`AssignmentOperationsWorker`, `TrainingService`, `OrgUnitTransferService`, `AnnouncementsService`, `MediaCleanupWorker`, `CourseCompletionService` recovery).
2. **Consistent Backup:** Run `pg_dump --format=custom --no-owner --no-privileges` on PostgreSQL and archive `MEDIA_LOCAL_DIR`, `uploads/external-certificates/`, and offline signatures with a SHA-256 manifest (`checksums_<ts>.sha256`).
3. **Database Migration:** Run `pnpm --filter lets-learn exec prisma migrate deploy` and verify `pnpm --filter lets-learn exec prisma migrate status` reports zero pending migrations.
4. **Build & Start:** Run `prisma generate`, backend `nest build`, and frontend `next build` (with `NEXT_PUBLIC_SUPPORT_EMAIL` if support form is enabled). Start backend (`AUTO_MIGRATE=false` on secondary replicas) and frontend BFF. Note: single-instance SSE (`GET /learner/notifications/stream`) requires sticky sessions or `pg` `LISTEN/NOTIFY` before horizontal multi-instance scaling (`OR-02`); keep `MEDIA_STORAGE_DRIVER=local` until an isolated B2 staging bucket is verified (`OR-01`).
5. **Smoke Verification & Graceful Drain:** Verify `/health`, `/ready`, real login, BFF CSRF rejection, and worker readiness before opening traffic. On shutdown, send `SIGTERM` so `AssignmentOperationsWorker` and `CourseCompletionService` drain in-flight batches and release leases cleanly (verified on Linux Node `v24.24.0`).

## 3. Rollback Procedure
- **Clean Target Database Only:** Never run `pg_restore --clean` in-place over a migrated database that may retain new-only tables, enums, or `_prisma_migrations` rows.
- Restore the pre-upgrade `pg_dump` into a **fresh empty** PostgreSQL 16 database and restore the matching physical media/certificate/signature archive to a clean directory, verifying `sha256sum` parity before booting the prior application version.
- **Data-Loss Warning:** Rolling back to a pre-upgrade snapshot discards writes committed after the backup timestamp; prefer compatible forward recovery whenever safe.
