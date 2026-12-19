---
name: backup-disaster-recovery
description: Use for Gate 6 M25/M27 backup, clean-database restore, DB+object storage reconciliation, and pre-upgrade rollback drills in isolated environments.
---

# Backup & Disaster Recovery

Follow `docs/RUNBOOK-BACKUP-RECOVERY.md` and `docs/fl17-v2/RELEASE-2-DEPLOYMENT-RUNBOOK.md` (§4). Database-only restore is insufficient; backups and restores MUST cover both PostgreSQL and referenced media/certificate/signature objects.

## Mandatory Checks

1. **Consistent DB + Object Backup:** Verify `pg_dump --format=custom --no-owner --no-privileges` plus local storage archive (`MEDIA_LOCAL_DIR`, `uploads/external-certificates/`, offline signature assets) and SHA-256 checksum manifest (`checksums_<ts>.sha256`).
2. **Clean-Database Restore (No In-Place `--clean`):** Verify restore into a **clean target database/schema** (never `pg_restore --clean` over a migrated DB that may retain new-only tables/enums/migrations).
3. **Post-Restore Row & Asset Integrity:** Reconcile row counts/IDs (`_prisma_migrations`, `Role`, `Course`, `Enrollment`, `EnrollmentSource`, `HomeworkSubmissionAttempt`, `Certificate`, `CertificateSnapshot`, `FrozenAsset`, `OfflineAttendance`, `MediaAsset`) and verify SHA-256 hashes of all referenced physical files.
4. **Storage Inventory & Missing-Asset Detection:** Verify `GET /admin/media/storage/inventory` (System Admin, read-only) detects zero orphan/missing references after restore, and `gate2-storage-recovery.e2e-spec.ts` passes.
5. **Pre-Upgrade Rollback Drill:** Verify restoring a pre-upgrade backup into a clean DB + object store allows clean boot of the prior version (and explicitly document that post-backup writes are discarded on rollback).
6. **Remote Object Storage (B2) Staging Isolation:** Verify Backblaze B2 backup/restore tests run ONLY against an isolated staging bucket; if unavailable, mark **BLOCKED** (never test destructive operations on production/shared `navi-shop`).

## Practical Test Procedures

1. Run storage recovery E2E tests on isolated PostgreSQL 16:
   ```powershell
   pnpm --filter lets-learn exec jest --config ./test/jest-e2e.json test/gate2-storage-recovery.e2e-spec.ts
   ```
2. Execute a clean DB + object restore drill using disposable schemas/containers (`gate6_backup_src` -> `gate6_backup_dst`, never port 5432):
   - Seed representative courses, enrollments, homework submissions, external certificates, certificate snapshots, `FrozenAsset`s, and offline attendance signatures.
   - Dump DB (`pg_dump --format=custom --no-owner --no-privileges`) and archive storage directory + compute SHA-256 checksums.
   - Verify `sha256sum -c` / `Get-FileHash`, restore into a **fresh empty** DB/schema (`pg_restore`), extract storage to a clean directory, point `MEDIA_LOCAL_DIR` at it, and query row counts + file SHA-256 parity + `/admin/media/storage/inventory`.
3. Verify `MEDIA_CLEANUP_WORKER_ENABLED=false` and `MEDIA_CLEANUP_DRY_RUN !== 'false'` defaults remain intact.

## Evidence Requirements

- Exact `pg_dump` / `pg_restore` and storage archive/checksum verification commands and outputs.
- Pre-restore vs post-restore table row counts and physical file SHA-256 match results (`100%` match).
- `gate2-storage-recovery.e2e-spec.ts` fresh pass output on the final candidate SHA.
- Explicit `BLOCKED` status if isolated B2 staging credentials/bucket are unavailable.

## Failure Criteria

- Database-only restore without matching physical media/certificates/snapshots/signatures.
- Any missing referenced file, SHA-256 mismatch, or `_prisma_migrations` discrepancy after restore.
- Using `pg_restore --clean` in-place as a substitute for a clean target database during rollback.
- Any test write/delete against production/shared Backblaze B2 (`navi-shop`) or port 5432.

## Safety Boundaries

- **Never** run restore commands against production, staging, or port 5432.
- **Never** touch the shared/production `navi-shop` B2 bucket for destructive or write tests.
- **Never** enable `MEDIA_CLEANUP_DRY_RUN=false` without an audited dry-run candidate log.
