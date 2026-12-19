---
name: production-readiness-audit
description: Use for Gate 6 M27 release-candidate auditing: runtime/env parity, controlled drain compatibility, migration safety, worker lifecycle, and release documentation completeness.
---

# Production Readiness Audit

Reuse global `verification-before-completion` for evidence discipline (`NO COMPLETION CLAIMS WITHOUT FRESH VERIFICATION EVIDENCE`), `lms-business-rules` for domain invariants, and `git-integration-safety` for SHA/branch hygiene. Follow `docs/fl17-v2/RELEASE-2-DEPLOYMENT-RUNBOOK.md` and `docs/BUG-17122026/LMS-MASTER-HARDENING-IMPLEMENTATION-PLAN.md` (§9 M27).

## Mandatory Checks

1. **Runtime & Toolchain Parity:** Confirm Node matches `.nvmrc` (`24`, e.g., `v24.24.0`) and `pnpm` version is recorded; verify `backend` `tsc --noEmit` + `nest build` and `frontend` `lint` + `tsc --noEmit` + `next build` pass on the final candidate SHA.
2. **Migration Chain Verification:** Verify `prisma migrate deploy` succeeds on (a) an empty PostgreSQL 16 schema, (b) a representative pre-upgrade seeded schema, and (c) repeat `prisma migrate deploy` (idempotent no-op), with historical row counts/IDs preserved.
3. **Controlled Drain & Mixed-Version Policy:** Confirm deployment runbook enforces draining ALL old backend/writers/workers (including HR sync and publication) before incompatible migrations; never claim zero-downtime rolling compatibility.
4. **Environment & Kill-Switch Defaults:** Verify safe defaults in `backend/.env.example` / `frontend/.env.example`:
   - `PUBLIC_REGISTRATION_ENABLED` default off (`BIZ-01`)
   - `PRIVATE_ORGANIZATIONS_ENABLED` / `NEXT_PUBLIC_PRIVATE_ORGANIZATIONS_ENABLED` default off (`BIZ-14`)
   - `MEDIA_CLEANUP_WORKER_ENABLED=false` and `MEDIA_CLEANUP_DRY_RUN !== 'false'` (`M09`)
   - AI features (`FL-26` / `M26`) excluded or disabled from Go-Live scope
   - `JWT_SECRET`, `NEXTAUTH_SECRET`, `INTERNAL_API_KEY` >= 32 bytes and distinct
5. **Worker Readiness & Graceful Drain:** Verify `AssignmentOperationsWorker`, `CourseCompletionService.recoverPendingAttendanceCompletions`, `LeaveDateService`, `AuthSessionCleanupService`, and `MediaCleanupWorker` respect `NODE_ENV=test` / disable flags, drain in-flight work on `SIGTERM`/`SIGINT`, and report readiness accurately.
6. **Release Artifact Completeness:** Confirm `docs/lms-master/FINAL-GATE.md`, `DEPLOYMENT-RUNBOOK.md`, `DATA-DICTIONARY.md`, `OPEN-RISKS.md`, and updated `docs/PROJECT_OVERVIEW.md` / `docs/flows/FL-*.md` match the final verified SHA.

## Practical Test Procedures

1. Record toolchain versions and run full static/build checks on the final SHA:
   ```powershell
   node -v; Get-Content .nvmrc; pnpm -v
   pnpm --filter lets-learn exec tsc --noEmit
   pnpm --filter lets-learn build
   pnpm --filter lets-learn-web-frontend lint
   pnpm --filter lets-learn-web-frontend exec tsc --noEmit
   pnpm --filter lets-learn-web-frontend build
   ```
2. Run migration verification against isolated PostgreSQL 16 (never port 5432):
   ```powershell
   pnpm --filter lets-learn exec jest --config ./test/jest-e2e.json test/migration.e2e-spec.ts
   pnpm --filter lets-learn exec jest --config ./test/jest-e2e.json test/fl27-bootstrap-workers.e2e-spec.ts
   ```
3. Audit `.env.example` and runtime guards to confirm `PUBLIC_REGISTRATION_DISABLED`, `PRIVATE_ORGANIZATIONS_ENABLED=false`, `MEDIA_CLEANUP_WORKER_ENABLED=false`, and AI exclusion.
4. Verify full E2E and Playwright suites on the single final candidate SHA (separating mocked vs live full-stack runs).

## Evidence Requirements

- Recorded Node (`node -v` vs `.nvmrc`), `pnpm -v`, PostgreSQL version, and final candidate `HEAD` SHA.
- Fresh exit-0 outputs for backend `tsc`/`build`, frontend `lint`/`tsc`/`build`, `migration.e2e-spec.ts`, and `fl27-bootstrap-workers.e2e-spec.ts`.
- Explicit status (`PASS` / `FAIL` / `NOT_RUN` / `BLOCKED`) for every item in `docs/lms-master/GATE-6-ACCEPTANCE-MATRIX.md`; mark `BLOCKED` if live B2 staging or external provider remains unavailable.

## Failure Criteria

- Any P0/P1 defect unresolved or unmitigated, or any `tsc`/build/migration failure on the final SHA.
- Historical test runs from an earlier SHA substituted for final-SHA verification.
- Missing controlled-drain procedure or false claim of zero-downtime rolling compatibility.
- Production/live `.env` secrets or unsafe worker defaults (`MEDIA_CLEANUP_DRY_RUN=false` by default).

## Safety Boundaries

- **Never** run verification against port 5432 or production databases; use disposable PostgreSQL 16 containers/schemas (`backend/test/postgres-test-db.ts`) dropped on teardown.
- **Never** deploy to production, merge `main`, or enable AI features (`FL-26`, `M26`) as part of the audit.
- **Never** declare `READY FOR PRODUCTION` when backup/restore or security gates are `BLOCKED` or `NOT_RUN`.
