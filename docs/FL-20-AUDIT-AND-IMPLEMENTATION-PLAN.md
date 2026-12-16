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
| `GET /admin/audit-logs` & `export.csv` | `JwtAuthGuard`, `PermissionsGuard`, `@AcademicAccess()`, `audit_log:view` | `SysAdmin`: toàn cục (`PLATFORM`, `ACADEMIC`, `ORG`, lịch sử `NULL`); Academic Auditor (`audit_log:view`): chỉ `ACADEMIC` (`default-academic`) (`D20-07`) | `private, no-store` |

## 6. Existing Business Rules
- Workspace isolation (`default-academic` vs private tenants) via `@AcademicAccess()` and `organizationId = 'default-academic'`.
- FL-03: `Role.isSystemAdmin` grants global scope; non-System-Admin managers require RBAC permission + non-empty `managedOrgUnitIds` (`403` otherwise); `summary` returns `0` for `pendingEnrollments`/`pendingCertificates`/`totalAttempts` when actor lacks scope.
- FL-06: Courses with `0` lessons keep historical `enrollment.progress` (`100%` displays as `IN_PROGRESS`) and are excluded from completion totals/rates.
- Completion gates: A course enrollment is `COMPLETED` only when `lessons.length > 0`, `VideoProgress` covers all lessons (`completed = true`), all required published `HomeworkAssignment`s are `APPROVED`, and all required published `CourseAssessmentLink`s are `passed` (`canonicalCompletedEnrollmentSql` + `CourseProgressBatchService`).
- Business reporting timezone (`D20-03`): `Asia/Ho_Chi_Minh` (`UTC+7`) for dashboard daily/weekly/monthly buckets, `startDate`/`endDate` inclusive-start / exclusive-next-day-end boundaries, UI business timestamps, and explicit `Business Time (Asia/Ho_Chi_Minh)` / `submittedAtBusiness` CSV columns; UTC storage and UTC ISO-8601 transport preserved.
- Audit log scope (`D20-07`): `AuditScope` (`PLATFORM` | `ACADEMIC` | `ORG`) + `organizationId`; unclassified historical rows (`NULL`) remain restricted to `Role.isSystemAdmin`.
- Operational telemetry (`D20-08`): Restricted to `Role.isSystemAdmin` via `capabilities.viewOperationalTelemetry`; hidden from unauthorized users.
- Active learners KPI (`RPT-R11`): Derived from real learning activity (`VideoProgress`, `AssessmentAttempt`, `HomeworkSubmissionAttempt`) within effective scope and `Asia/Ho_Chi_Minh` day/week/month buckets, excluding login-only and administrative events.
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
| `RPT-09` | Low | `admin-overview.service.ts:364-453` | `buildSummary()` ran 17 concurrent DB queries in one `Promise.all` and `aiTrend` used `date_trunc('day', a."createdAt")` without `'UTC'`. | Connection pool burst and session-timezone sensitivity on `aiTrend`. | Split into 3 sequential batches of ~5-6 queries and normalized `aiTrend` to `AT TIME ZONE 'UTC'` in Round 1 (subsequently updated in Section 18 `D20-03` to bucket in `Asia/Ho_Chi_Minh` while preserving UTC storage and API transport). |
| `RPT-10` | Medium | `audit.service.ts:104-177`, `audit-logs-query.dto.ts`, `overview.dto.ts`, `program.dto.ts` | Missing date-range reversal validation, non-deterministic `createdAt` tie-break, unvalidated `ReportQueryDto.status` enum, and missing `@MaxLength` on search/filter strings. | `startDate > endDate` returned empty instead of `400`; tied timestamps could shift across pages; invalid `status=BOGUS` silently mapped to `passed: false`. | Added `400` on invalid/reversed dates, `[{ createdAt: 'desc' }, { id: 'desc' }]` tie-breaker, `@IsIn` on `ReportQueryDto.status`, and `@MaxLength` limits. |
| `RPT-14` | High | `frontend/app/admin/audit-logs/page.tsx:168-197`, `OverviewPrimitives.tsx:76-93` | `audit-logs` CSV export passed `pageSize=5000` (failing backend `@Max(100)` with `400`), did not check `content-type`, and ignored `Content-Disposition` filename; `handleApply` allowed `startDate > endDate`. | Audit log CSV export failed with 400; non-CSV error responses could be downloaded as CSV. | Omitted `page`/`pageSize` from CSV export, added 60s timeout, verified `text/csv` content-type, used `extractFilename`, handled `413` with i18n toast, and validated `startDate <= endDate` on submit. |

## 8. Unconfirmed Audit Candidates (Historical Round 1 — Superseded by Final Decisions)
- **RPT-04 (Audit Log Scope):** Finalized in `D20-07` (Section 18): `AuditScope` (`PLATFORM` | `ACADEMIC` | `ORG`) + `organizationId` separates platform, academic, private-org, and historical (`NULL`) records across list, count, `distinctActions`, filters, and CSV export.
- **RPT-07 (AuditInterceptor NestJS lifecycle):** Clarified and verified in `RPT-R12` (Section 18): Guards run BEFORE interceptors (so `401`/`403` guard rejections do not enter `AuditInterceptor`), while `ValidationPipe` runs AFTER entering the interceptor chain (so authenticated & authorized `400` DTO rejections ARE recorded as `AuditStatus.FAILED` by `AuditInterceptor`).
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

## 11. Finalized Owner Decisions
- **D20-01 (Report view vs export permission):** Unified under `dashboard:view` / `audit_log:view`.
- **D20-02 (Export current page vs all filtered results):** Exports all filtered results (up to synchronous cap).
- **D20-03 (Business reporting timezone — FINALIZED):** Approved `Asia/Ho_Chi_Minh` (`UTC+7`) for dashboard daily/weekly/monthly buckets, `startDate`/`endDate` inclusive-start / exclusive-next-day-end boundaries, UI business timestamps, and explicit `Business Time (Asia/Ho_Chi_Minh)` / `submittedAtBusiness` CSV columns; UTC database storage and UTC API transport preserved.
- **D20-04 (Audit write failure policy):** `AuditService.record()` is fail-open; `recordInTransaction()` is atomic with domain writes.
- **D20-05 (Historical reporting after OrgUnit changes):** Uses current `User.orgUnitId` per `lms-business-rules`.
- **D20-06 (Large export limits & async export):** Synchronous caps (`10_000` for learning reports, `5_000` for audit logs) return `413 Payload Too Large`.
- **D20-07 (Audit log visibility scope — FINALIZED):** Non-destructive `AuditScope` enum (`PLATFORM` | `ACADEMIC` | `ORG`) + nullable `organizationId`. `Role.isSystemAdmin` sees all records including historical `NULL`; academic auditors (`audit_log:view`) see only `ACADEMIC` (`default-academic`); private orgs are isolated to `ORG` + `organizationId`.
- **D20-08 (Operational telemetry — FINALIZED):** Restricted to `Role.isSystemAdmin`, exposed via `capabilities.viewOperationalTelemetry`, and hidden in UI from unauthorized users.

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

---

## 17. Round 2 Independent Review Remediation (`RPT-R01` – `RPT-R10`)

- **Reviewed baseline commit:** `e8a4da70d66089c63d01629854f5dffc5d9b22d6`
- **Node.js / pnpm:** `v24.24.0` (matches `.nvmrc` = `24`) / `10.28.2`
- **PostgreSQL 16 verification:** Isolated container `postgres:16-alpine` on `127.0.0.1:55439` with temporary schemas dropped on teardown (port `5432` untouched).

### 17.1 Findings Matrix (`RPT-R01` – `RPT-R10`)

| ID | Severity | Classification | Status | Root Cause & Business Impact | Resolution & Changed Files | Regression Coverage | Remaining Limitations |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `RPT-R01` | P1 | CONFIRMED | **FIXED AND VERIFIED** | `admin-overview.service.ts` and `report-data.service.ts` checked `e.progress >= 100` instead of actual `VideoProgress` lesson completion, and omitted `Course.homeworkEnabled`; `fl20-reports-audit.e2e-spec.ts` had an invalid fixture expecting `learnerB` completed without `VideoProgress`. | Exported `canonicalCompletedEnrollmentSql()` and added `course: { homeworkEnabled: true }` in `course-progress-batch.service.ts`; refactored `report-data.service.ts` (`rows('progress')`) to evaluate via `CourseProgressBatchService` in 1,000-row chunks; replaced SQL predicate in `admin-overview.service.ts`. | `fl20-reports-audit.e2e-spec.ts` (6/6), `fl20-remediation-round2.e2e-spec.ts` (12-case matrix), `course-gates-completion.verify.cjs` (9/9) | None |
| `RPT-R02` | P1 | CONFIRMED | **FIXED AND VERIFIED** | `AdminOverviewService` cached `OverviewSummary` keyed only by `days`, leaking `totalEnrollments`, `completedEnrollments`, `topUnits`, `orgSnapshot`, `activeUsersChart`, and global operational telemetry across OrgUnit scopes and to non-System-Admin managers / `noUnitUser`. | Keyed cache by `${scopeKey}:${days}` (`GLOBAL:<days>`, `EMPTY:<days>`, `UNITS:<sorted-unique-orgUnitIds>:<days>`, TTL `30s`, max 200 entries); scoped `orgHeadline`, `orgSnapshot`, `activeUsersChart`, `trainingKpis`, and `topUnits` to active academic users in `unitIds`; zeroed `aiTokens`, `mediaStorage`, `videoStreaming`, `security`, and `failedLogins24h` for non-System-Admin viewers (`admin-overview.service.ts`). | `fl20-remediation-round2.e2e-spec.ts` (SysAdmin, Parent, Child1, Child2, Overlap, `noUnitUser`, non-academic 403, reverse cache-warm order) | Resolved in Section 18 (`D20-08`: `capabilities.viewOperationalTelemetry` restricted to `Role.isSystemAdmin` and hidden in UI). |
| `RPT-R03` | P1 | CONFIRMED + `D20-07` | **FIXED AND VERIFIED** (finalized in Section 18) | `AuditLog` schema lacks `organizationId` / scope columns, so `audit_log:view` exposes platform-wide records within `'default-academic'`; historical rows inserted prior to Round 1 could also hold unsanitized `errorMessage`/`metadataJson`. | Added read-time `sanitizeRow()` in `audit.service.ts` for `query()` and `exportCsv()` + strict calendar date validation (`parseDateFilter` -> `400`). Schema-level `AuditScope` (`PLATFORM`/`ACADEMIC`/`ORG`) + nullable `organizationId` finalized in Section 18 (`D20-07`). | `fl20-remediation-round2.e2e-spec.ts` (`HISTORICAL.LEAK` read & CSV redaction + `2026-02-31` -> `400`), `fl20-final-remediation.e2e-spec.ts` | Historical `NULL` rows remain restricted to `Role.isSystemAdmin`. |
| `RPT-R04` | P1 | CONFIRMED | **FIXED AND VERIFIED** | `satisfactionReport` applied `take: REPORT_CSV_MAX_ROWS + 1` before `search`, review+survey merge, and anonymity checks, risking silent truncation/missed `413`; anonymous cohort check omitted `surveyTemplateId`. | Pushed privacy-safe `search` into Prisma `where`, replaced `take` with deterministic cursor pagination (`orderBy: { id: 'asc' }`, batch `2,000`), grouped anonymous cohorts by `(courseId, surveyTemplateId)`, sorted deterministically, and preserved `413` over 10,000 rows (`report-data.service.ts`). | `fl20-remediation-round2.e2e-spec.ts` (4 vs 5 anon, multi-submission dedupe, multi-template, >10k source records, 413), `team-reports.verify.cjs` (7/7) | None |
| `RPT-R05` | P2 | CONFIRMED | **FIXED AND VERIFIED** | `backend/test/unit-tree-report.verify.cjs` expected 0-lesson `courseB` (`progress=100`) to be `COMPLETED` (failing at step 3/6 under FL-06). | Updated `courseB` assertions to FL-06 (`completed=0`, `overdue=2`, `averageProgress=50`) and added positive control `courseC` (1 lesson + `VideoProgress` -> `completed=1`, `overdue=1`). | `unit-tree-report.verify.cjs` (6/6 PASS) | None |
| `RPT-R06` | P2 | CONFIRMED | **FIXED AND VERIFIED** | Previous FL-20 E2E lacked full 5-report + audit CSV reconciliation, BOM/header/filename checks, and multi-org/multi-template matrix coverage. | Added `fl20-remediation-round2.e2e-spec.ts` covering all 5 reports (`progress`, `assessments`, `units`, `repeat-views`, `satisfaction`) + `audit-logs` JSON/CSV reconciliation, BOM, `Content-Disposition`, special chars, and `vi`/`zh-TW` text. | `fl20-reports-audit.e2e-spec.ts` (6/6), `fl20-remediation-round2.e2e-spec.ts` (3/3) | None |
| `RPT-R07` | P2 | CONFIRMED | **FIXED AND VERIFIED** | `ReportQueryDto` allowed incompatible filters across report types (`status=PASS` on `progress`, `status=COMPLETED` on `assessments`, `mode`/`minViews` everywhere) and `LearningReportsPanel.tsx` sent `mode`/`minViews` on all tabs. | Removed DTO defaults on `mode`/`minViews`, added `validateReportQuery(name, q, true)` in `admin-overview.controller.ts` & `team-center.controller.ts` (`400` on list + CSV), and filtered `LearningReportsPanel.tsx` per-tab allowed keys. | `fl20-remediation-round2.e2e-spec.ts`, `fl20-reports-audit.spec.ts` (4/4 Playwright mocked UI) | None |
| `RPT-R08` | P2 | CONFIRMED | **FIXED AND VERIFIED** | `reports/progress` loaded all enrollments unboundedly; `reports/units` CSV lacked `413` guard; `satisfactionReport` truncated at 10,001. | Added cursor-batched `progress` & `satisfaction` loading with early `413` abort (`REPORT_CSV_MAX_ROWS = 10_000`) and added `413` guard on `unitsReport` CSV (`report-data.service.ts`). | `fl20-remediation-round2.e2e-spec.ts`, `team-reports.verify.cjs` | None |
| `RPT-R09` | P2 | CONFIRMED + `D20-03` | **FIXED AND VERIFIED** (finalized in Section 18) | UTC vs `Asia/Ho_Chi_Minh` boundary semantics and `activeLearnersToday` source (`AuditLog` `status='SUCCESS'` in Round 2) needed policy finalization and real learning-activity alignment. | Verified `00:00:00.000Z` UTC boundary in Round 2, then finalized `Asia/Ho_Chi_Minh` (`UTC+7`) boundaries (`D20-03`) and real learning-activity `activeLearnersToday` (`RPT-R11`) in Section 18 while preserving UTC storage and API transport. | `fl20-remediation-round2.e2e-spec.ts`, `fl20-final-remediation.e2e-spec.ts` | `VideoProgress.updatedAt` overwrite limitation tracked separately in Section 18.3. |
| `RPT-R10` | P2 | CONFIRMED | **FIXED AND VERIFIED** (full-stack smoke completed in Section 18) | `FL-20-admin-reports.md` Mermaid diagram was inaccurate (`S1->S2->S3->S4`); Playwright missed `LearningReportsPanel` tab-reset, error/403/413/500, and dark-theme checks. | Corrected Mermaid diagram and QA checklist in `FL-20-admin-reports.md`; expanded `frontend/tests/fl20-reports-audit.spec.ts` (mocked UI) and executed real full-stack browser smoke (`fl20-fullstack-smoke.spec.ts`, 6 scenarios) in Section 18. | `frontend/tests/fl20-reports-audit.spec.ts` (5/5 mocked UI), `frontend/tests/fl20-fullstack-smoke.spec.ts` (2/2 specs, 6 scenarios, no API mocks) | None |

### 17.2 Dashboard Summary Field-Level Scope Matrix (`GET /admin/overview/summary`)

Cache key structure (`admin-overview.service.ts:139-149,251-266`): `GLOBAL:<days>` (when `Role.isSystemAdmin`), `UNITS:<sorted-unique-orgUnitIds>:<days>` (effective deduplicated sorted `managedOrgUnitIds` + selected `days` period), and `EMPTY:<days>` (no scope); TTL `30s`, max `200` entries.

| Field Group | Business Meaning | Required Permission | Effective Scope | Global Cache Permitted? | Viewer-Specific Calculation? |
| --- | --- | --- | --- | --- | --- |
| `orgHeadline`, `orgSnapshot` | Active/total users, units, roles in viewer's tree | `dashboard:view` + `@AcademicAccess()` | `SysAdmin`: `'default-academic'`; Manager: `managedOrgUnitIds`; No units: `0`/`[]` | Per `(scopeKey, days)` (`GLOBAL:<days>`, `UNITS:<sorted-ids>:<days>`, `EMPTY:<days>`) | Scoped by `scopeKey` |
| `trainingKpis.totalEnrollments`, `completedEnrollments`, `completionRate`, `topUnits` | Canonical `VideoProgress` + homework + assessment completion | `dashboard:view` + `@AcademicAccess()` | `SysAdmin`: `'default-academic'`; Manager: `managedOrgUnitIds`; No units: `0`/`[]` | Per `(scopeKey, days)` | Scoped by `scopeKey` |
| `activeUsersChart`, `trainingKpis.activeLearnersToday` | Distinct active academic learners with real learning activity (`VideoProgress.updatedAt`, `AssessmentAttempt.submittedAt`, `HomeworkSubmissionAttempt.submittedAt`) per `Asia/Ho_Chi_Minh` bucket | `dashboard:view` + `@AcademicAccess()` | `SysAdmin`: `'default-academic'`; Manager: `managedOrgUnitIds`; No units: `0` | Per `(scopeKey, days)` | Scoped by `scopeKey` |
| `trainingKpis.totalAttempts`, `passedAttempts`, `passRate`, `averageScore` | Academic assessment attempt stats | `dashboard:view` + `@AcademicAccess()` | `resultScope(..., 'view', 'dashboard')` | No (computed per viewer) | Yes (`examScope`) |
| `actionAlerts.pendingEnrollments` | Pending enrollment requests | `course_assignment:view` (via `reviewScope`) | `reviewScope(actorId, 'view')` | No | Yes |
| `actionAlerts.pendingCertificates` | Pending certificate approvals | `certificate:view` + `managedOrgUnitIds` | `SysAdmin`: global; Manager: `managedOrgUnitIds` | No | Yes |
| `aiTokens`, `mediaStorage`, `videoStreaming`, `security`, `actionAlerts.failedLogins24h`, `capabilities.viewOperationalTelemetry` | Platform operational telemetry & security counters | `Role.isSystemAdmin` (`D20-08`) | `SysAdmin`: `'default-academic'` (`viewOperationalTelemetry: true`); Non-System-Admin: zeroed (`0` / `[]`, `viewOperationalTelemetry: false`, hidden in UI) | Per `GLOBAL:<days>` only | Yes (hidden from non-SysAdmin) |

### 17.3 Historical Round 2 Proposals (Finalized & Implemented in Sections 11 & 18)

- **`D20-07` (Audit Log Multi-Tenant Scope — FINALIZED):** Implemented via non-destructive migration `20261226100000_audit_log_scope` (`AuditScope` enum + nullable `organizationId`); historical `NULL` rows remain restricted to `Role.isSystemAdmin`.
- **`D20-08` (Operational Telemetry on `/admin/overview/summary` — FINALIZED):** Restricted to `Role.isSystemAdmin` via `capabilities.viewOperationalTelemetry` and hidden in UI for non-System-Admin users.
- **`D20-03` (Reporting Timezone — FINALIZED):** Switched business reporting boundaries and dashboard buckets to `Asia/Ho_Chi_Minh` (`UTC+7`) while preserving UTC database storage and UTC ISO-8601 API transport (see Section 18.1).

### 17.4 Round 2 Verification Results

| Check | Command | Environment / Scope | Result |
| --- | --- | --- | --- |
| Backend build & typecheck | `pnpm --filter lets-learn build` & `pnpm exec tsc --noEmit` (in `backend/`) | Node `v24.24.0`, pnpm `10.28.2` | **PASS** (0 errors) |
| FL-20 PostgreSQL 16 E2E (Round 1 + Round 2) | `$env:TEST_DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:55439/fl20_test"; pnpm --filter lets-learn test:e2e -- fl20-reports-audit.e2e-spec.ts fl20-remediation-round2.e2e-spec.ts` | Real PostgreSQL 16 (`127.0.0.1:55439`, isolated schemas dropped on teardown) | **PASS** (9/9 tests: 6/6 + 3/3) |
| Unit-tree report verification | `$env:TEST_DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:55439/fl20_test"; node backend/test/unit-tree-report.verify.cjs` | Real PostgreSQL 16 (`55439`) | **PASS** (6/6 checks) |
| Team-reports verification | `$env:TEST_DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:55439/fl20_test"; node backend/test/team-reports.verify.cjs` | Real PostgreSQL 16 (`55439`) | **PASS** (7/7 checks) |
| Course-gates completion verification | `$env:TEST_DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:55439/fl20_test"; node backend/test/course-gates-completion.verify.cjs` | Real PostgreSQL 16 (`55439`) | **PASS** (9/9 checks) |
| Frontend scoped lint & typecheck | `pnpm exec eslint components/admin/overview/LearningReportsPanel.tsx tests/fl20-reports-audit.spec.ts` & `pnpm exec tsc --noEmit` (in `frontend/`) | Scoped to Round 2 changed files | **PASS** (0 errors, 0 warnings) |
| Frontend full lint (baseline) | `pnpm --filter lets-learn-web-frontend lint` | Entire `frontend/` workspace (checked in Round 1) | **BASELINE FAILURE** (2 pre-existing `react-hooks/refs` errors in `CreateLessonModal.tsx:118` & `EditLessonModal.tsx:125`) |
| Frontend production build | `pnpm --filter lets-learn-web-frontend build` | Next.js 16.4.6 (Turbopack) | **PASS** |
| FL-20 Playwright UI | `LMS_TEST_WEB_URL="http://127.0.0.1:3102" pnpm exec playwright test tests/fl20-reports-audit.spec.ts` | Next.js production server (`127.0.0.1:3102`) with **mocked API** | **PASS** (4/4 tests) |
| Full-stack browser smoke test | — | Live Next.js + NestJS + PostgreSQL in browser | **NOT EXECUTED** (resolved in Section 18) |

---

## 18. Final Remediation & Policy Finalization (`D20-03`, `D20-07`, `D20-08`, `RPT-R11`–`RPT-R13`)

- **Node.js / pnpm:** `v24.24.0` (matches `.nvmrc` = `24`) / `10.28.2`
- **PostgreSQL 16 verification:** Isolated container `postgres:16-alpine` on `127.0.0.1:55439` with per-suite temporary schemas dropped on teardown (port `5432` untouched).

### 18.1 Finalized Decisions & Remediations

- **`D20-07` (Audit Log Scope):** Added `enum AuditScope { PLATFORM ACADEMIC ORG }` and nullable `auditScope`, `organizationId` + indexes via non-destructive migration `backend/prisma/migrations/20261226100000_audit_log_scope/migration.sql`. Historical rows remain `NULL` (unclassified, accessible only to `Role.isSystemAdmin`). Updated `AuditService` (`resolveAuditClassification`, `buildAuditScopeWhere`, `resolveAuditViewerScope`), `AuditController`, `AuditInterceptor`, and all transactional/non-transactional writers across auth, users, admin, homework, learner, and team-center. Enforced identical scope across `list`, `count`, `distinctActions`, filters, and CSV export.
- **`D20-08` (Operational Telemetry):** Added `capabilities.viewOperationalTelemetry` (`true` for `Role.isSystemAdmin`, `false` otherwise) to `OverviewSummary`. Server keeps telemetry zeroed for unauthorized users and skips telemetry queries; UI (`frontend/app/admin/page.tsx`, `TrainingKpiCards.tsx`) hides `ResourceTelemetryCards` and `failedLogins24h` alert completely when `viewOperationalTelemetry` is `false`.
- **`D20-03` (Business Reporting Timezone):** Standardized on `Asia/Ho_Chi_Minh` (`UTC+7`) via `backend/src/common/business-timezone.ts` and `frontend/lib/business-timezone.ts`. Applied inclusive start (`17:00:00.000Z` prior UTC day) and exclusive next-day end (`17:00:00.000Z` target UTC day) to `AuditService`, `AdminLogsService`, and `AdminOverviewService` (`aiTokens.trend7d`, `activeUsersChart`). Preserved UTC storage/transport and added explicit `Business Time (Asia/Ho_Chi_Minh)` / `submittedAtBusiness` (`+07:00`) CSV columns.
- **`RPT-R11` (Active Learners KPI):** Refactored `activeUsersChart` and `trainingKpis.activeLearnersToday` in `AdminOverviewService` to count distinct active academic learners in effective scope across real learning activity (`VideoProgress.updatedAt`, `AssessmentAttempt.submittedAt`, `HomeworkSubmissionAttempt.submittedAt`), excluding login-only and administrative mutations.
- **Dashboard Summary Cache Key (`AdminOverviewService.scopeCacheKey`):** Cache entries (`TTL = 30s`, `MAX_CACHE_ENTRIES = 200`) are keyed by `GLOBAL:<days>` (for `Role.isSystemAdmin`), `UNITS:<sorted-unique-orgUnitIds>:<days>` (effective deduplicated sorted `managedOrgUnitIds` + reporting `days`), or `EMPTY:<days>` (no scope), while viewer-specific `pendingEnrollments`, `pendingCertificates`, and `AssessmentAttempt` aggregates are always computed outside the shared cache.
- **`RPT-R12` (NestJS Request Lifecycle):** Verified actual execution order: Guards (`JwtAuthGuard`, `PermissionsGuard`) run BEFORE `AuditInterceptor` (`403` guard rejections are NOT logged by `AuditInterceptor`), while `ValidationPipe` runs AFTER entering `AuditInterceptor` (authenticated/authorized `400` DTO rejections ARE logged as `AuditStatus.FAILED`, as are service failures).

### 18.2 Final Verification Results

| Check | Command | Environment / Scope | Result |
| --- | --- | --- | --- |
| Backend build & typecheck | `pnpm --filter lets-learn build` & `pnpm exec tsc --noEmit` (in `backend/`) | Node `v24.24.0`, pnpm `10.28.2` | **PASS** (0 errors) |
| Touched unit specs | `pnpm --filter lets-learn test -- auth.service.spec.ts users.service.spec.ts` | Jest unit | `users.service.spec.ts` **PASS**; `auth.service.spec.ts` 12/13 (1 pre-existing `AUTH-03` `JwtStrategy` mock missing `userRoles`) |
| FL-20 PostgreSQL 16 E2E (Round 1 + Round 2 + Final) | `$env:TEST_DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:55439/fl20_test"; pnpm --filter lets-learn test:e2e -- fl20-reports-audit.e2e-spec.ts fl20-remediation-round2.e2e-spec.ts fl20-final-remediation.e2e-spec.ts` | Real PostgreSQL 16 (`55439`), isolated schemas + migration compatibility (`20261226100000_audit_log_scope` on empty & pre-seeded schemas) | **PASS** (3/3 suites, 15/15 tests) |
| Report verification scripts | `unit-tree-report.verify.cjs` (6/6), `team-reports.verify.cjs` (7/7), `course-gates-completion.verify.cjs` (9/9) | Real PostgreSQL 16 (`55439`) | **PASS** (22/22 checks) |
| Frontend typecheck & scoped lint | `pnpm exec tsc --noEmit` & scoped `eslint` on changed files (in `frontend/`) | Scoped to FL-20 changed files | **PASS** (0 errors, 0 warnings) |
| Frontend production build | `pnpm --filter lets-learn-web-frontend build` | Next.js 16.4.6 (Turbopack) | **PASS** |
| FL-20 Playwright UI (mocked) | `LMS_TEST_WEB_URL="http://127.0.0.1:3102" pnpm exec playwright test tests/fl20-reports-audit.spec.ts` | `next start` (`127.0.0.1:3102`) with **mocked API** — visual (Light/Dark, desktop/mobile), `vi`/`zh-TW`/`en` i18n, tab filter isolation, duplicate-click guard, and network/`403`/`413`/`500` error handling | **PASS** (5/5 tests) |
| FL-20 Real Full-Stack Browser Smoke | `LMS_TEST_WEB_URL="http://127.0.0.1:3106" pnpm exec playwright test tests/fl20-fullstack-smoke.spec.ts` | Live `next start` (`3106`) + live NestJS `dist/main.js` (`3105`) + real PostgreSQL 16 (`55439`, schema `fl20_fullstack_smoke`), **no API mocks** — 6 verified business scenarios (SysAdmin telemetry & `/admin/audit-logs`, scoped manager KPI & telemetry hiding, scoped `progress.csv` via BFF, dashboard/progress/units completion reconciliation, `Asia/Ho_Chi_Minh` audit date filter, `audit-logs.csv` BOM + `Business Time (Asia/Ho_Chi_Minh)`) | **PASS** (2/2 specs, 6/6 scenarios) |

### 18.3 Closure Review Confirmations & Follow-up Findings

- **Historical Learning Activity Accuracy (`RPT-F01` follow-up limitation):** `activeUsersChart` unions `VideoProgress.updatedAt`, `AssessmentAttempt.submittedAt`, and `HomeworkSubmissionAttempt.submittedAt` (`backend/src/admin/overview/admin-overview.service.ts:458-484`). Because `VideoProgress` enforces `@@unique([userId, lessonId])` (`backend/prisma/schema.prisma:664-679`) and `ProgressService.updateVideoProgress` (`backend/src/progress/progress.service.ts:157-175`) upserts in place (`@updatedAt`), revisiting or updating watch time on the same lesson on a later business day overwrites the earlier `updatedAt` timestamp. Consequently, historical daily/weekly/monthly active-learner counts for earlier buckets can be under-counted when a learner's only activity in an earlier bucket was that lesson; `AssessmentAttempt` and `HomeworkSubmissionAttempt` are append-only and unaffected. FL-20 does not introduce a new tracking table; this is logged as a separate follow-up item.
- **Migration Ordering & Naming (`20261226100000_audit_log_scope`):** Confirmed strictly monotonic after `20261225100000_auth_sessions` and aligned with the repository's sequential synthetic migration timestamp convention (`20261207...` through `20261226...`, `YYYYMMDDHHMMSS_<snake_case>`). Kept unmodified to preserve shared migration history.
- **Pre-existing Baseline Failures:**
  - `AUTH-03` unit test (`backend/src/auth/auth.service.spec.ts:332-372`, `JwtStrategy.validate` 12/13): Confirmed via git history that FL-14 commit `def469de17b137845b33a287afcb9ac9d9e04a22` added `userRoles.some(...)` to `backend/src/auth/jwt.strategy.ts` without updating the unit test mock (`session.user.userRoles`); FL-20 commit `42a0be3` did not touch `jwt.strategy.ts` or `auth.service.spec.ts`.
  - Frontend full `eslint` (`CreateLessonModal.tsx:118`, `EditLessonModal.tsx:125`, `react-hooks/refs`): Pre-existing from `0f243fd`, documented in `docs/BUGS.md`.
