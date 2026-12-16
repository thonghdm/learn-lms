# FL-20 — Audit Findings and Implementation Plan

## 1. Baseline Branch and Commit
- **Target branch:** `fix/fl-20-admin-reports-audit-csv`
- **Integration baseline:** `fix/fl-19-site-config` at commit `9953c3c03292e04fee97471d396120c8f17e8377` (`origin/fix/fl-19-site-config`)
- **Ancestry:** `origin/main` (`71ab8eb`, PR #8 FL-16) → `fix/fl-17-programs-tags-assignments` (`91c17e6`) → `fix/fl-18-media-storage-cleanup` (`0f243fd`) → `fix/fl-19-site-config` (`9953c3c`) → `fix/fl-20-admin-reports-audit-csv`

## 2. Toolchain and Environment
- **Node.js:** `v24.24.0` (matches `.nvmrc` = `24`)
- **pnpm:** `10.28.2`
- **Database:** PostgreSQL 16 (`postgres:16-alpine` isolated container on `127.0.0.1:55439`, per-suite isolated schema `e2e_fl20_reports_audit_*` dropped on teardown; port `5432` never touched)
- **OS:** Windows

## 3. Files Inspected
- **Backend:**
  - `backend/src/admin/overview/admin-overview.controller.ts`
  - `backend/src/admin/overview/admin-overview.service.ts`
  - `backend/src/admin/overview/report-data.service.ts`
  - `backend/src/admin/overview/unit-tree-report.service.ts`
  - `backend/src/admin/overview/course-progress-batch.service.ts`
  - `backend/src/admin/overview/overview.dto.ts`
  - `backend/src/admin/programs/program.dto.ts`
  - `backend/src/admin/assessments/result-scope.ts`
  - `backend/src/admin/assignments/review-scope.ts`
  - `backend/src/admin/logs/admin-logs.controller.ts`
  - `backend/src/admin/logs/admin-logs.service.ts`
  - `backend/src/audit/audit.controller.ts`
  - `backend/src/audit/audit.service.ts`
  - `backend/src/audit/audit.interceptor.ts`
  - `backend/src/audit/dto/audit-logs-query.dto.ts`
  - `backend/src/organizations/training-policy.ts`
  - `backend/src/rbac/permissions.guard.ts`, `permissions.decorator.ts`, `rbac.constants.ts`, `rbac.service.ts`
  - `backend/src/app.module.ts`, `backend/src/main.ts`
  - `backend/src/learner/learning-progress.util.ts`
  - `backend/prisma/schema.prisma`
- **Frontend:**
  - `frontend/app/admin/layout.tsx`, `frontend/app/admin/page.tsx`, `frontend/app/admin/audit-logs/page.tsx`, `frontend/app/admin/email-logs/page.tsx`
  - `frontend/components/admin/overview/LearningReportsPanel.tsx`, `OverviewPrimitives.tsx`, `TrainingKpiCards.tsx`, `OrgAndActivitySection.tsx`, `ResourceTelemetryCards.tsx`
  - `frontend/hooks/useAdminResource.ts`, `frontend/lib/blob-utils.ts`, `frontend/lib/admin-enterprise.ts`, `frontend/app/api/bff/[...path]/route.ts`
  - `frontend/types/admin-overview-logs.ts`, `frontend/lib/i18n/types.ts`, `vi.ts`, `zh-TW.ts`, `en.ts`
- **Tests:**
  - `backend/test/audit-logs.e2e-spec.ts`, `admin-phase6.scenarios.cjs`, `unit-tree-report.verify.cjs`, `postgres-test-db.ts`

## 4. End-to-End Architecture
- **Frontend (Next.js App Router):**
  - S-27 (`/admin`): `AdminDashboard` (`useAdminResource('/admin/overview/summary?days=...')`) renders `TrainingKpiCards`, `OrgAndActivitySection`, `LearningReportsPanel` (5 report tabs + CSV export via `ExportButton`), and `ResourceTelemetryCards`.
  - S-36 (`/admin/audit-logs`): `AuditLogTable` (`useAsyncResource('/admin/audit-logs')`) renders filter form, paginated `TableSurface`, and `handleExportCsv`.
  - Requests pass through Next.js BFF (`/api/bff/[...path]/route.ts`), which forwards `Authorization`, `X-Internal-API-Key`, and `content-type` / `content-disposition` / `cache-control` response headers.
- **Backend (NestJS + Prisma + PostgreSQL 16):**
  - Global `InternalApiKeyGuard`, `LegacyAccessInterceptor`, `AuditInterceptor` (records `/admin/*` `POST`/`PUT`/`PATCH`/`DELETE` requests), and `ValidationPipe({ whitelist: true, transform: true })`.
  - `AdminOverviewController` (`dashboard:view` + `@AcademicAccess()`) serves `/admin/overview/summary` and 5 reports + CSV exports (`progress`, `assessments`, `units`, `repeat-views`, `satisfaction`).
  - `AuditController` (`audit_log:view` + `@AcademicAccess()`) serves `/admin/audit-logs` and `/admin/audit-logs/export.csv`.

## 5. Endpoint and Permission Inventory

| Method & Path | Permission & Guards | Scope | Cache-Control |
| --- | --- | --- | --- |
| `GET /admin/overview/summary` | `JwtAuthGuard`, `PermissionsGuard`, `@AcademicAccess()`, `dashboard:view` | `reviewScope` (`pendingEnrollments`), `resultScope` (`totalAttempts`/`passedAttempts`/`averageScore`), `certificate:view` + `managedOrgUnitIds` (`pendingCertificates`) | `private, no-store` |
| `GET /admin/overview/reports/progress` & `export.csv` | `dashboard:view` + `@AcademicAccess()` | `resultScope(..., 'view', 'dashboard')` + `orgUnitId` validated against `allowedOrgUnitIds` (`403` outside scope) | `private, no-store` |
| `GET /admin/overview/reports/assessments` & `export.csv` | `dashboard:view` + `@AcademicAccess()` | `resultScope(..., 'view', 'dashboard')` + `orgUnitId` validated (`403` outside scope) | `private, no-store` |
| `GET /admin/overview/reports/units` & `export.csv` | `dashboard:view` + `@AcademicAccess()` | `resultScope(..., 'view', 'dashboard')` + `orgUnitId` validated (`403` outside scope) | `private, no-store` |
| `GET /admin/overview/reports/repeat-views` & `export.csv` | `dashboard:view` + `@AcademicAccess()` | `resultScope(..., 'view', 'dashboard')` + `orgUnitId` validated (`403` outside scope) | `private, no-store` |
| `GET /admin/overview/reports/satisfaction` & `export.csv` | `dashboard:view` + `@AcademicAccess()` | `resultScope(..., 'view', 'dashboard')` + `orgUnitId` validated (`403` outside scope) + `MIN_ANONYMOUS_COHORT = 5` | `private, no-store` |
| `GET /admin/audit-logs` & `export.csv` | `JwtAuthGuard`, `PermissionsGuard`, `@AcademicAccess()`, `audit_log:view` | Global `'default-academic'` for `audit_log:view` holders (`D20-07`) | `private, no-store` |

## 6. Existing Business Rules
- Workspace isolation (`default-academic` vs private tenants) via `@AcademicAccess()` and `organizationId = 'default-academic'`.
- FL-03: `Role.isSystemAdmin` grants global scope; non-System-Admin managers require RBAC permission + non-empty `managedOrgUnitIds` (`403` otherwise); `summary` returns `0` for `pendingEnrollments`/`pendingCertificates`/`totalAttempts` when actor lacks scope.
- FL-06: Courses with `0` lessons keep historical `enrollment.progress` (`100%` displays as `IN_PROGRESS`) and are excluded from completion totals/rates.
- Completion gates: A course enrollment is `COMPLETED` only when `lessons.length > 0`, `progress >= 100`, all required published `HomeworkAssignment`s are `APPROVED`, and all required published `CourseAssessmentLink`s are `passed`.
- FL-12: `satisfaction` report enforces `MIN_ANONYMOUS_COHORT = 5` and `Cache-Control: private, no-store`.
- FL-19: `POST /admin/settings/reset-defaults` maps to `SITESETTINGS.RESET_DEFAULTS`.

## 7. Confirmed Findings

| ID | Severity | File:Line | Root Cause | Expected vs Actual | Fix Implemented |
| --- | --- | --- | --- | --- | --- |
| `RPT-01` | High | `admin-overview.controller.ts:20-81`, `audit.controller.ts:11-14` | Missing `@AcademicAccess()` and missing `resultScope` on `progress`, `units`, `repeat-views` (list + CSV). | Non-System-Admin manager could read all OrgUnits on `progress`/`units`/`repeat-views`; non-academic users lacked membership check. | Added `@AcademicAccess()`, `resolveReportScope(req.user.id, q.orgUnitId)` (`403` outside scope), and `Cache-Control: private, no-store` on all overview/report/audit endpoints. |
| `RPT-02` | High | `admin-overview.service.ts:446-451,575-579` | `pendingCertificates` was computed globally inside `buildSummary()` and stored in the 30s shared cache. | Scoped manager saw global `pendingCertificates` count in `actionAlerts`. | Moved `pendingCertificates` out of `buildSummary()` into per-actor `scopedPendingCertificates(actorId)` using `certificate:view` + `managedOrgUnitIds`. |
| `RPT-03` | High | `admin-overview.service.ts:315-318,439-445`, `report-data.service.ts:541-626` | `completedEnrollmentCount`, `topUnitsQuery`, and `reports/progress` only checked `progress >= 100` & `lessons > 0`, ignoring required homework/assessment gates and `CANCELLED` enrollments in `reports/progress`. | Enrollments with unapproved required homework or `CANCELLED` status were counted as `COMPLETED`. | Added required published homework (`APPROVED`) and required published assessment (`passed`) checks in both `admin-overview.service.ts` and `report-data.service.ts`, and filtered `reports/progress` to `status: 'ACTIVE'`. |
| `RPT-05` | High | `training-policy.ts:41-45` | `csvCell` only checked `/^[=+\-@\t\r\n]/`, missing leading spaces/control chars (e.g. `"  =1+1"`, `"\u0000=1+1"`) and corrupting negative numbers (`-25` → `'-25`). | Leading whitespace/control chars before formula triggers bypassed sanitization; negative numbers became strings. | Updated `csvCell` to preserve finite `number`s and prefix `/^[\s\u0000-\u001f]*[=+\-@]|^[\t\r\n]/` with `'`. |
| `RPT-06` | High | `audit.service.ts:49-102` | `record()` and `recordInTransaction()` persisted `metadataJson` and `errorMessage` without redacting secrets. | Sensitive keys (`password`, `token`, `smtpPass`, etc.) or `Bearer` tokens in errors could be stored in `AuditLog`. | Added `audit-sanitize.ts` (`sanitizeAuditMetadata` recursive redaction + `sanitizeAuditErrorMessage`) applied in both `record()` and `recordInTransaction()`. |
| `RPT-08` | Medium | `report-data.service.ts:118-148,670-739`, `audit.service.ts:198-205` | `assessments` loaded all users then all attempts in memory; `progress` used O(N*M) `progress.filter` and had no CSV row cap; `audit.service.ts` silently truncated CSV at 5000 rows and used `\n`. | Unbounded memory/truncation risk on large exports. | Added DB-paginated `assessmentsPage`, `Map`-based `watchTime` lookup, `REPORT_CSV_MAX_ROWS` (`10_000`) `413` guard on `progress` & `assessments`, `AUDIT_CSV_MAX_ROWS` (`5_000`) `413` guard + `\r\n` on `audit-logs/export.csv`. |
| `RPT-09` | Low | `admin-overview.service.ts:364-453` | `buildSummary()` ran 17 concurrent DB queries in one `Promise.all` and `aiTrend` used `date_trunc('day', a."createdAt")` without `'UTC'`. | Connection pool burst and session-timezone sensitivity on `aiTrend`. | Split into 3 sequential batches of ~5-6 queries and normalized `aiTrend` to `AT TIME ZONE 'UTC'`. |
| `RPT-10` | Medium | `audit.service.ts:104-177`, `audit-logs-query.dto.ts`, `overview.dto.ts`, `program.dto.ts` | Missing date-range reversal validation, non-deterministic `createdAt` tie-break, unvalidated `ReportQueryDto.status` enum, and missing `@MaxLength` on search/filter strings. | `startDate > endDate` returned empty instead of `400`; tied timestamps could shift across pages; invalid `status=BOGUS` silently mapped to `passed: false`. | Added `400` on invalid/reversed dates, `[{ createdAt: 'desc' }, { id: 'desc' }]` tie-breaker, `@IsIn` on `ReportQueryDto.status`, and `@MaxLength` limits. |
| `RPT-14` | High | `frontend/app/admin/audit-logs/page.tsx:168-197`, `OverviewPrimitives.tsx:76-93` | `audit-logs` CSV export passed `pageSize=5000` (failing backend `@Max(100)` with `400`), did not check `content-type`, and ignored `Content-Disposition` filename; `handleApply` allowed `startDate > endDate`. | Audit log CSV export failed with 400; non-CSV error responses could be downloaded as CSV. | Omitted `page`/`pageSize` from CSV export, added 60s timeout, verified `text/csv` content-type, used `extractFilename`, handled `413` with i18n toast, and validated `startDate <= endDate` on submit. |

## 8. Unconfirmed Audit Candidates
- **RPT-04 (Audit Log OrgUnit Scoping):** Audit logs are global within `'default-academic'` for `audit_log:view` holders (`D20-07`), not OrgUnit-scoped. Preserved per existing policy.
- **RPT-07 (AuditInterceptor pre-guard failures):** NestJS guards/pipes execute before `AuditInterceptor`, so `401`/`403`/`400` guard/pipe rejections are not logged by `AuditInterceptor` (only auth failures explicitly recorded by `AuthService` / `AuthRateLimitGuard` are logged). Preserved as standard NestJS lifecycle.
- **RPT-11, RPT-12, RPT-13, RPT-15, RPT-16:** `useAsyncResource` and `useAdminResource` already implement `AbortController` cancellation, sequence guards against out-of-order responses, `keepPreviousData`, and `ExportButton` uses a `useRef` lock against duplicate clicks; Brand v2 (`globals.css` global tokens, no `admin-console-theme`) is already applied.

## 9. Findings Already Resolved
- `SITESETTINGS.RESET_DEFAULTS` mapping in `audit.interceptor.ts:27-32` (resolved in FL-19).
- `pendingEnrollments` and `trainingKpis.totalAttempts` per-actor scoping in `admin-overview.service.ts:108-145` (resolved in FL-03/FL-08).
- `MIN_ANONYMOUS_COHORT = 5` suppression in `report-data.service.ts:386-452` (resolved in FL-12).

## 10. Cross-Flow Regression Risks
- **FL-03:** `summary` `pendingEnrollments` and `pendingCertificates` verified for cross-OrgUnit isolation and cache-warming order independence.
- **FL-06:** Empty-course (`0` lessons) `progress = 100` verified as `IN_PROGRESS` in `reports/progress` and excluded from `completedEnrollments`/`completionRate`.
- **FL-07 / FL-08:** Required published homework/assessment gates aligned between `summary` and `reports/progress`.
- **FL-12:** `satisfaction` report retains `MIN_ANONYMOUS_COHORT = 5` and `Cache-Control: private, no-store`.
- **FL-19:** `SITESETTINGS.RESET_DEFAULTS` audit action verified with `expectedUpdatedAt`.

## 11. Required Owner Decisions
- **D20-01 (Report view vs export permission):** Currently `dashboard:view` / `audit_log:view` covers both view and CSV export. Option: keep unified or add `:export` RBAC action. *Recommended:* Keep unified until RBAC matrix expansion is scheduled.
- **D20-02 (Export current page vs all filtered results):** Currently exports all filtered results (up to cap). *Recommended:* Keep all filtered results.
- **D20-03 (Business reporting timezone):** Backend SQL buckets use `UTC`; frontend formats timestamps in browser local time. *Recommended:* Keep UTC storage/buckets + client local display unless a single tenant timezone is mandated.
- **D20-04 (Audit write failure policy):** `AuditService.record()` is fail-open (logs warning, does not abort HTTP request); `recordInTransaction()` is atomic with domain writes. *Recommended:* Preserve current hybrid policy.
- **D20-05 (Historical reporting after OrgUnit changes):** Uses current `User.orgUnitId` per `lms-business-rules`. *Recommended:* Preserve.
- **D20-06 (Large export limits & async export):** Synchronous caps (`10_000` for learning reports, `5_000` for audit logs) return `413 Payload Too Large`. *Recommended:* Keep synchronous caps until async job queue is approved.
- **D20-07 (Audit log visibility scope):** `audit_log:view` is global within `'default-academic'`. *Recommended:* Preserve.

## 12. Implementation Phases
- Phase 1: Controller `@AcademicAccess()`, `resolveReportScope`, `Cache-Control: private, no-store`, `pendingCertificates` cache isolation.
- Phase 2: Completion gate alignment (`summary` + `reports/progress`), `assessmentsPage` DB pagination, `REPORT_CSV_MAX_ROWS` / `AUDIT_CSV_MAX_ROWS` `413` caps, `aiTrend` UTC fix, query batching.
- Phase 3: `csvCell` formula-injection hardening, `audit-sanitize.ts` metadata/error redaction, date/status/length validation, deterministic `AuditLog` ordering.
- Phase 4: Frontend `audit-logs` CSV export fix (no `pageSize=5000`, `text/csv` check, `extractFilename`, `413` + date range i18n) and `OverviewPrimitives` `ExportButton` hardening.
- Phase 5: Focused PostgreSQL 16 E2E + Playwright UI verification + documentation.

## 13. Focused Test Matrix
- `backend/test/fl20-reports-audit.e2e-spec.ts` (real PostgreSQL 16 on port `55439`, isolated schema)
- `frontend/tests/fl20-reports-audit.spec.ts` (Playwright UI with mocked API against Next.js production build)

## 14. Actual Verification Results

| Check | Command | Environment / Scope | Result |
| --- | --- | --- | --- |
| Backend build & typecheck | `pnpm --filter lets-learn build` & `pnpm exec tsc --noEmit` (in `backend/`) | Node `v24.24.0`, pnpm `10.28.2` | **PASS** (0 errors) |
| FL-20 PostgreSQL 16 E2E | `$env:TEST_DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:55439/fl20_test"; pnpm --filter lets-learn test:e2e -- fl20-reports-audit.e2e-spec.ts` | Real PostgreSQL 16 (`postgres:16-alpine` on `55439`, isolated schema `e2e_fl20_reports_audit_*`) | **PASS** (6/6 tests) |
| Unit-tree report script | `$env:TEST_DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:55439/fl20_test"; node backend/test/unit-tree-report.verify.cjs` | Real PostgreSQL 16 (`55439`) | **FAIL (pre-existing FL-06 fixture drift)** — 2/6 checks passed, failed at line 135 (`courseB` with 0 lessons expecting `completedEnrollments === 1`) |
| Frontend scoped lint & typecheck | `pnpm exec eslint app/admin/audit-logs/page.tsx components/admin/overview/OverviewPrimitives.tsx lib/i18n/types.ts lib/i18n/locales/vi.ts lib/i18n/locales/zh-TW.ts lib/i18n/locales/en.ts` & `pnpm exec tsc --noEmit` (in `frontend/`) | Scoped to FL-20 changed files | **PASS** (0 errors, 0 warnings) |
| Frontend full lint | `pnpm --filter lets-learn-web-frontend lint` | Entire `frontend/` workspace | **FAIL (pre-existing baseline)** — 2 errors in `CreateLessonModal.tsx:118` & `EditLessonModal.tsx:125` (`react-hooks/refs`) |
| Frontend production build | `pnpm --filter lets-learn-web-frontend build` | Next.js 16.4.6 (Turbopack) | **PASS** |
| FL-20 Playwright UI | `$env:LMS_TEST_WEB_URL="http://127.0.0.1:3102"; pnpm --filter lets-learn-web-frontend exec playwright test tests/fl20-reports-audit.spec.ts` | Next.js production server (`127.0.0.1:3102`) with **mocked API** (not full-stack E2E) | **PASS** (2/2 tests) |

## 15. Remaining Risks
- **Upstream unmerged branches:** FL-17, FL-18, and FL-19 are not yet merged to `main`.
- **Pre-existing upstream baseline issues:**
  - `frontend` full `eslint .` fails on 2 pre-existing `react-hooks/refs` errors in `CreateLessonModal.tsx:118` and `EditLessonModal.tsx:125` (documented in `docs/BUGS.md`).
  - `backend/test/unit-tree-report.verify.cjs:135` fails on an outdated pre-FL-06 fixture (`courseB` with `0` lessons expecting `completedEnrollments === 1`).
  - Inherited FL-18 media concurrency / FL-13 test-harness issues remain upstream.

## 16. Git Delivery and Merge Dependencies
- Branch: `fix/fl-20-admin-reports-audit-csv`
- Required merge order: `fix/fl-17-programs-tags-assignments` → `fix/fl-18-media-storage-cleanup` → `fix/fl-19-site-config` → `fix/fl-20-admin-reports-audit-csv`.
