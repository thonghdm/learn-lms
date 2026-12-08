# Training Overview Demo Data Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Populate every `/admin` training-overview metric and supported report with realistic, repeatable local demo data.

**Architecture:** Extend the existing idempotent `backend/scripts/seed-demo.cjs` using the existing demo users, courses, and organizations. Add stable fixtures for the overview's missing assessment, AI, audit, alert, repeat-view, and storage sources; do not introduce a second seed command or database migration.

**Tech Stack:** Node.js, Prisma 6, PostgreSQL 16, NestJS 12.

**Spec:** `docs/superpowers/specs/2026-12-08-training-overview-demo-data-design.md`

## Global Constraints

- Run the seed only against the user-confirmed local/development database.
- Do not delete, truncate, or reset existing records.
- Use deterministic `demo-overview-*` identifiers and upserts so reruns are safe.
- Keep academic examples in `default-academic`; retain organization fixtures in `demo-org-acme`.
- Use only schema-supported models; satisfaction remains empty because no survey-response model exists.
- Seed media metadata only; do not upload files or call remote storage.
- Do not print passwords, tokens, or database credentials.

## Review Focus

1. Repeated seed runs must not duplicate alert, telemetry, audit, or assessment rows — verify scoped fixture counts remain stable after two runs.
2. Relative timestamps must populate every day/week/month activity bucket, the 7-day AI chart, and 24-hour/7-day security metrics — assert every bucket and alert is non-zero.
3. Academic KPIs and reports must exclude `demo-org-acme` data — assert summary enrollment/attempt totals and report rows are scoped to `default-academic`.
4. Assessment rows must have valid user/assessment references and include both passed and failed attempts — assert the report contains both outcomes.
5. Storage samples must be metadata-only and all four supported categories must contribute to storage totals — assert category totals are positive without relying on uploaded objects.

---

### Task 1: Complete the overview demo fixtures

**Files:**
- Modify: `backend/scripts/seed-demo.cjs`
- Create: `backend/scripts/verify-training-overview-seed.cjs`

**Interfaces:**
- Consumes: the existing demo `USERS`, `PUBLIC_COURSES`, `db`, and `now` fixtures.
- Produces: stable `demo-overview-*` rows that `AdminOverviewService.summary(days, refresh)` and `ReportDataService.report(name, query, exportCsv)` read without schema or endpoint changes.

- [x] **Step 1: Write the failing local seed verifier**

Create `verify-training-overview-seed.cjs` to assert exact counts for 3 assessment attempts, 7 AI logs, 32 audit logs, 1 pending certificate, 1 pending enrollment request, and 4 media assets with fixed `demo-overview-*` IDs. Call `AdminOverviewService.summary(7, true)` and the existing assessment, repeat-view, progress, units, and satisfaction reports. Assert non-zero supported metrics, exact activity bucket lengths (7/8/12) with every bucket populated, both assessment outcomes, and an intentionally empty satisfaction report.

- [x] **Step 2: Run the verifier to confirm it fails before seeding**

Run: `Push-Location backend; node scripts\verify-training-overview-seed.cjs; Pop-Location`
Expected: FAIL because the overview fixture IDs and supported sample metrics do not exist yet.

- [x] **Step 3: Seed assessment and attempt fixtures**

Upsert one published academic assessment and exactly three `AssessmentAttempt` rows for demo academic members, with two passed and one failed result. Use stable IDs and submitted timestamps within the recent report window.

- [x] **Step 4: Seed AI, audit, alert, and repeat-view fixtures**

Upsert exactly 7 `AiUsageLog` rows, one per day over the last seven days; 7 successful activity rows covering those days, 8 weekly rows covering the last 8 weeks, and 12 monthly rows covering the last 12 months; 2 successful write events; 3 failed-login events with distinct IPs in the last 24 hours; one pending academic certificate; one pending academic enrollment request; and 3 repeated `VideoProgress` rows with `viewCount >= 2`. Set foreign keys and workspace membership to existing demo academic users/courses.

- [x] **Step 5: Seed storage category metadata**

Upsert exactly 4 metadata-only `MediaAsset` rows, one for each of `MEDIA`, `VIDEO_TRANSCODE`, `HOMEWORK_SIGNATURE`, and `EXPORT`, using unique storage keys and academic ownership where applicable.

- [x] **Step 6: Run the seed twice and verify stable fixtures**

Run `pnpm db:seed` twice, then run `Push-Location backend; node scripts\verify-training-overview-seed.cjs; Pop-Location`. Expected: exact fixture counts remain stable, overview metrics and supported reports contain samples, and satisfaction remains empty by design.

- [x] **Step 7: Run existing overview regression checks and backend typecheck**

Run `Push-Location backend; node scripts\verify-overview.cjs; Pop-Location` and `Push-Location backend; npx tsc --noEmit; Pop-Location`. Expected: isolated API assertions pass, its generated schema is dropped, and backend typecheck exits 0.
