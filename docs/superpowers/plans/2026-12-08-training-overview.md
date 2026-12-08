# Training Overview Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `/admin` a fast, training-first overview with trustworthy workspace-scoped KPIs, actionable alerts, learning reports, and compact resource telemetry.

**Architecture:** Keep the existing NestJS overview and report endpoints, replacing bulk log reads with Prisma aggregation and PostgreSQL date buckets. Add a 30-second per-period in-memory summary cache with a refresh bypass. Recompose the existing Next.js overview components around training KPIs, activity and unit comparisons, lazy reports, and a compact resource row; retain the current API fields and add typed multilingual copy.

**Tech Stack:** NestJS 12, Prisma 6, PostgreSQL 16, Next.js 16, React 19, Tailwind CSS 4, Radix UI, TypeScript.

**Spec:** User-provided task specification in the 2026-12-08 conversation.

## Global Constraints

- Keep all organization-scoped training data within `organizationId = 'default-academic'` and its workspace memberships.
- Preserve existing summary response fields and report routes/CSV format; add fields without renaming existing ones.
- Use 30-second in-memory summary caching keyed by `days`; `?refresh=true` bypasses the cached value.
- Continue to support existing `days=14` callers while the dashboard offers 7, 30, and 90 days.
- Keep all visible `.tsx` strings in typed `vi`, `en`, and `zh-TW` locale dictionaries.
- Use semantic Tailwind colors that work in light and dark themes; retain keyboard and screen-reader access.
- Do not add a satisfaction-response model: the current schema has survey templates but no response records, so retain the existing empty report and guide admins to `/admin/certificates`.
- Run live API checks only in a generated `e2e_*` PostgreSQL schema and drop it in `finally`.

## File Map

- Backend: `backend/src/admin/overview/admin-overview.service.ts` owns scoped aggregation, training KPIs, alerts, and cache; `admin-overview.controller.ts` and `overview.dto.ts` expose refresh; `report-data.service.ts` owns report search and row shape.
- Backend verification: extend `backend/test/admin-phase6.scenarios.cjs`; add `backend/scripts/verify-overview.cjs` to load the current TypeScript app on an isolated schema without rebuilding or deleting a dev server's `dist`.
- Frontend contracts/copy: update `frontend/types/admin-overview-logs.ts`, `frontend/lib/i18n/types.ts`, and all three overview locale entries.
- Frontend data continuity: add opt-in previous-data retention to `frontend/hooks/useAdminResource.ts`, leaving default behavior unchanged for other screens.
- Frontend composition: update `frontend/app/admin/page.tsx`, `frontend/components/admin/overview/OrgAndActivitySection.tsx`, `ResourceTelemetryCards.tsx`, `LearningReportsPanel.tsx`, and `OverviewPrimitives.tsx`; add `TrainingKpiCards.tsx` for the four first-fold KPIs.

## Review Focus

1. Activity and alerts must not include another organization's members or logins — assert private-workspace users/logs are excluded in the phase-6 scenario.
2. Empty enrollment/attempt/unit datasets must produce zero rates and stable empty arrays, not `NaN` or divide-by-zero output — assert in summary scenario.
3. Day/week/month activity windows must have exactly 7/8/12 buckets and count distinct actors per bucket — seed repeated same-day activity and assert chart counts.
4. Report search must match `employeeCode` without widening results beyond the default workspace — assert a code-only search and a private-user exclusion.
5. Every exported CSV must retain its UTF-8 BOM while including employee and unit columns for learner reports — assert the first character and headers in phase-6 scenario.

---

### Task 1: Aggregate and cache the workspace overview

**Files:**
- Modify: `backend/src/admin/overview/admin-overview.service.ts`
- Modify: `backend/src/admin/overview/admin-overview.controller.ts`
- Modify: `backend/src/admin/overview/overview.dto.ts`
- Create: `backend/scripts/verify-overview.cjs`
- Test: `backend/test/admin-phase6.scenarios.cjs`

**Interfaces:**
- `summary(days = 7, refresh = false)` returns all existing fields plus `trainingKpis` and `actionAlerts`.
- `GET /admin/overview/summary?days=&refresh=true` bypasses the 30-second cache for that `days` key.
- `activeUsersChart.day`, `.week`, and `.month` contain 7, 8, and 12 distinct-actor date buckets.

- [x] **Step 1: Extend the phase-6 scenario with scoped summary assertions**

Seed default-academic and private-workspace users, courses, enrollments, attempts, pending certificates/requests, and audit events. Assert legacy response fields remain, rates/averages round to one decimal, `topUnits` is limited and ordered, private data is excluded, activity buckets count distinct actors at the requested lengths, and a `refresh=true` request sees a seeded change while the cached request does not.

- [x] **Step 2: Implement aggregate summary queries and training KPIs**

Use `aiUsageLog.groupBy({ by: ['feature'], _sum: { points: true, totalTokens: true } })`, a date-grouped SQL aggregate for `trend7d`, and PostgreSQL `date_trunc` plus `COUNT(DISTINCT "actorId")` for day/week/month activity. Replace the nested course query with a parallel course-ID lookup. Add enrollment/attempt aggregates, active-today count, top-five unit completion aggregation, and default-academic pending certificate/request and failed-login counts. Preserve existing response keys.

- [x] **Step 3: Add cached refresh behavior**

Accept `refresh?: string` in `OverviewQueryDto`, preserving existing day values including 14. Cache successful summary results for 30 seconds per day key; a `refresh=true` request recomputes and replaces the entry.

- [x] **Step 4: Run isolated phase-6 API checks**

Run: `Push-Location backend; node scripts\verify-overview.cjs; Pop-Location`
Expected: all legacy and new summary assertions pass and the script reports its generated schema dropped.

### Task 2: Add employee and unit identity to learning reports

**Files:**
- Modify: `backend/src/admin/overview/report-data.service.ts`
- Modify: `backend/test/admin-phase6.scenarios.cjs`

**Interfaces:**
- `ReportDataService.users(q)` searches `username`, `email`, `firstName`, `lastName`, and `employeeCode` within the default academic workspace.
- Learner report rows include `employeeCode` and localized `orgUnitName`; unit rows continue to carry their unit name.
- Every CSV export remains BOM-prefixed and retains CSV formula escaping.

- [x] **Step 1: Add code-only search and report-shape assertions**

Give an academic learner an employee code and org unit; assert progress, assessment, and repeat-view rows expose those values, and `?search=<employeeCode>` finds that learner while excluding a private-workspace learner. Assert all five CSV routes begin with `\ufeff`.

- [x] **Step 2: Implement scoped identity selection and search**

Extend report user selects with `employeeCode` and the org-unit localized name, add `employeeCode` to the search OR, and map these values into progress, assessment, and repeat-view rows. Preserve the aggregate unit report semantics and current empty satisfaction response because no survey-response model exists.

- [x] **Step 3: Verify report routes and CSV**

Run: `Push-Location backend; node scripts\verify-overview.cjs; Pop-Location`
Expected: all report identity, filtering, CSV, and existing report assertions pass.

### Task 3: Build the training-first overview and comparisons

**Files:**
- Modify: `frontend/app/admin/page.tsx`
- Create: `frontend/components/admin/overview/TrainingKpiCards.tsx`
- Modify: `frontend/components/admin/overview/OrgAndActivitySection.tsx`
- Modify: `frontend/hooks/useAdminResource.ts`
- Modify: `frontend/types/admin-overview-logs.ts`
- Modify: `frontend/lib/i18n/types.ts`
- Modify: `frontend/lib/i18n/locales/vi.ts`
- Modify: `frontend/lib/i18n/locales/en.ts`
- Modify: `frontend/lib/i18n/locales/zh-TW.ts`

**Interfaces:**
- `OverviewSummary` includes typed `trainingKpis`, `actionAlerts`, expanded org headline, and 7/8/12 activity buckets.
- `useAdminResource<T>(url, { keepPreviousData: true })` retains the last successful data while the next URL loads; existing calls keep their current default.
- The dashboard period controls use 7, 30, or 90 days and refresh calls append `refresh=true`.

- [x] **Step 1: Extend typed summary and locale contracts**

Add exact API fields for enrollment/attempt rates, active learners, top units, action alerts, and total roles. Add all new heading, KPI, comparison, tooltip, and refresh strings to the typed contract and the three locale files.

- [x] **Step 2: Add four first-fold training KPI cards**

Create responsive cards for completion rate, assessment pass rate/average score, active staff/today activity, and action alerts. Use the specified semantic accents, `tabular-nums`, a mini completion bar, and links to certificates and audit logs.

- [x] **Step 3: Recompose the admin page header and organization/activity layer**

Place the dynamic organization subtitle, 7/30/90 selector, and refresh action above KPIs. Put activity and organization comparisons in a 7/5-column layout; add accessible day/week/month vertical bars with useful hover details and a role/unit versus top-five-units tab.

- [x] **Step 4: Preserve rendered data while dashboard requests refresh**

Add the opt-in `keepPreviousData` behavior to the resource hook and use it for the overview summary. Keep errors surfaced and show an initial loading state only before any data exists.

- [x] **Step 5: Run frontend typecheck**

Run: `Push-Location frontend; npx tsc --noEmit; Pop-Location`
Expected: summary contracts, all three locale dictionaries, and new components type-check.

### Task 4: Refine reports and compact resource telemetry

**Files:**
- Modify: `frontend/components/admin/overview/LearningReportsPanel.tsx`
- Modify: `frontend/components/admin/overview/OverviewPrimitives.tsx`
- Modify: `frontend/components/admin/overview/ResourceTelemetryCards.tsx`
- Modify: `frontend/lib/i18n/types.ts`
- Modify: `frontend/lib/i18n/locales/vi.ts`
- Modify: `frontend/lib/i18n/locales/en.ts`
- Modify: `frontend/lib/i18n/locales/zh-TW.ts`

**Interfaces:**
- Reports remain lazy-loaded by active tab and retain old rows while filters load.
- `DataTable` renders localized org-unit names, semantic progress bars, and clear passed/failed badges.
- Resource telemetry is a final three-card row for media allocation, viewing/AI usage, and security/audit.

- [x] **Step 1: Improve report filters, rows, and empty states**

Use previous-data retention for report requests; show employee code and org unit in learner reports; add threshold-colored progress and pass/fail badges; align CSV export as the primary toolbar action. On empty satisfaction results, show a localized invitation and link to `/admin/certificates`.

- [x] **Step 2: Replace the spread-out telemetry section**

Render exactly three responsive cards at the end of the page: media storage allocation, total view minutes with AI points/sparkline, and security counts with an audit-log link. Keep all existing telemetry values represented.

- [x] **Step 3: Run frontend lint and production build**

Run `pnpm --filter lets-learn-web-frontend lint`, `Push-Location frontend; npx tsc --noEmit; Pop-Location`, then build with `$env:NEXT_BUILD_DIR = '.next-verify'`. Confirm no new warnings in changed files and remove only `frontend/.next-verify`; restore `frontend/tsconfig.json` only if Next.js modified it.

### Task 5: Final verification

**Files:**
- No additional source files.

- [x] **Step 1: Run the isolated PostgreSQL scenario and backend typecheck**

Run `Push-Location backend; node scripts\verify-overview.cjs; Pop-Location` and `Push-Location backend; npx tsc --noEmit; Pop-Location`.

- [x] **Step 2: Inspect final diff and report gaps**

Run `git diff --check`; confirm generated test/build artifacts are absent. Report exact commands and note any environment limitation without claiming unverified results.
