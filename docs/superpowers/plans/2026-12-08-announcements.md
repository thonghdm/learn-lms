# Announcement Management Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver fast, complete announcement management at `/admin/announcements`, including scheduled publishing, expiration, audience selection, and lifecycle actions.

**Architecture:** Extend the current Prisma model, `AnnouncementsService`, and guarded admin controller; preserve existing RBAC transactions and HTML sanitization. Add one bulk target-options endpoint and batch list-label resolution, then build the editor/list/preview on existing admin UI primitives and i18n.

**Tech Stack:** NestJS 12, Prisma 6, PostgreSQL 16, Next.js 16, React 19, Tailwind CSS 4, Radix UI, TypeScript, Jest/Supertest.

**Spec:** `docs/superpowers/specs/2026-12-08-announcements-design.md`

## Global Constraints

- PostgreSQL only; make schema changes through a forward-only Prisma migration.
- `AnnouncementStatus` is `DRAFT | SCHEDULED | PUBLISHED | UNPUBLISHED`.
- Keep `EMAIL_ENABLED === 'true'` and `notificationSettings.announcementPublished` as required email gates in addition to `sendEmail`.
- Target options return active org units and users, all roles, and no more than 500 users; `?search=` narrows the active-user query.
- The target-options request must not run transfer synchronization or unnecessary joins.
- Resolve page target labels with exactly three batched `findMany({ where: { id: { in: [...] } } })` queries, not per-announcement lookups.
- Keep all user-facing `.tsx` strings in typed locale dictionaries for `vi`, `en`, and `zh-TW`.
- Keep learner/admin rendered announcement HTML sourced from `sanitizeAnnouncementHtml`.
- Preserve existing permission checks and workspace boundaries; use `announcement:view`, `announcement:create`, `announcement:update`, and `announcement:delete` as specified.
- On Windows, use PowerShell-compatible commands. Run the isolated PostgreSQL test only against a generated `e2e_*` schema and drop it in teardown.

## Review Focus

1. A custom audience with no target IDs must fail, while mixed org-unit, role, and user IDs remain valid — assert in the announcements e2e test.
2. A schedule at or before now and an expiry at/before the effective publish time must be rejected; a valid future schedule must transition exactly once when due — assert in the lifecycle e2e test.
3. Inactive users/org units and users outside a supplied search must not leak into target options; result size is capped at 500 — assert in the target-options e2e test.
4. An expired announcement must be absent from learner notification results while unexpired announcements and other notification kinds remain visible — assert in the learner-notification e2e test.
5. Unsafe HTML must remain sanitized in stored/returned content, and toggling a published item's status must not create duplicate in-app notifications — assert in lifecycle tests.

---

### Task 1: Persist lifecycle fields and validate announcement inputs

**Files:**
- Modify: `backend/prisma/schema.prisma`
- Create: `backend/prisma/migrations/20261208130000_announcements_lifecycle/migration.sql`
- Modify: `backend/src/admin/announcements/announcement.dto.ts`

**Interfaces:**
- Produces the Prisma fields `scheduledAt: DateTime?`, `expiresAt: DateTime?`, `pinned: Boolean @default(false)`, and `sendEmail: Boolean @default(false)`.
- Produces DTO fields `scheduledAt?: string | null`, `expiresAt?: string | null`, `pinned?: boolean`, and `sendEmail?: boolean`; add status query support for all four enum values.

- [ ] **Step 1: Extend the Prisma schema**

Add `SCHEDULED` and `UNPUBLISHED` to `AnnouncementStatus`, the four requested columns, and `@@index([status, scheduledAt])` plus `@@index([pinned, publishedAt])`. Preserve defaults so existing rows migrate without data changes.

- [ ] **Step 2: Create the forward-only PostgreSQL migration**

Add the two enum values, columns with nullable/default-compatible definitions, and the two named indexes. Do not edit historical migrations.

- [ ] **Step 3: Update the announcement DTOs**

Validate optional timestamp strings with `IsDateString`, nullable clear operations on update, booleans, and status query values. Keep `publishNow` optional.

- [ ] **Step 4: Validate Prisma schema and generate the client**

Run: `Push-Location backend; npx prisma validate; npx prisma generate; Pop-Location`
Expected: Prisma schema validates and the generated client exposes all four statuses and new fields.

### Task 2: Batch list resolution and add target options

**Files:**
- Modify: `backend/src/admin/announcements/announcements.service.ts`
- Modify: `backend/src/admin/announcements/announcements.controller.ts`
- Modify: `backend/src/admin/announcements/announcement.dto.ts`
- Create: `backend/test/announcements.scenarios.cjs`
- Create: `backend/scripts/verify-announcements.cjs`

**Interfaces:**
- `AnnouncementsService.list(query)` returns `{ items, pagination, counts }`, with `counts` containing each status and search-scoped `total`.
- `AnnouncementsService.targetOptions(search?: string)` returns `orgUnits`, `roles`, and `users` with only the exact requested fields.
- `GET /admin/announcements/target-options?search=` is guarded by `announcement:view`.

- [ ] **Step 1: Add target-options and list response assertions to the isolated PostgreSQL scenario script**

Follow the existing `verify-live-site-settings.cjs` pattern to create an isolated PostgreSQL schema, bootstrap `AppModule` from TypeScript, execute the shared scenario, and always drop the schema in `finally`. Assert exact target-options key shapes, active filtering/search/cap behavior, RBAC denial, four search-scoped counts plus `counts.total`, and target labels for a custom audience.

- [ ] **Step 2: Run the focused e2e test to establish the missing behavior**

Run: `Push-Location backend; node scripts\verify-announcements.cjs; Pop-Location`
Expected: FAIL because the target-options route and status counts are not implemented.

- [ ] **Step 3: Implement the target-options query**

In `targetOptions(search?: string)`, execute exactly three `findMany` calls in one `Promise.all`: active org units selecting `id`, `code`, `nameI18n`, `parentId`; roles selecting `id`, `code`, `nameI18n`, `level`; active users selecting `id`, `username`, `firstName`, `lastName`, `employeeCode`, with optional case-insensitive search and `take: 500`.

- [ ] **Step 4: Implement batched target labels and list counts**

At the start of `list()`, safely sync due announcements. Query page rows, filtered pagination total, and `groupBy({ by: ['status'], where: searchOnlyWhere, _count: { _all: true } })` in the same Prisma transaction. Collect unique target IDs for the page and issue the three target-label `findMany` calls concurrently; map labels and creators in memory. Order by `pinned desc`, `createdAt desc`, `id asc`. Return four status counts plus `counts.total` (sum across search-matched statuses); keep `pagination.total` scoped to the selected status and search.

- [ ] **Step 5: Pass the list and target-options e2e tests**

Run the focused PostgreSQL scenario command above.
Expected: PASS with no per-row target-label queries, exact selected fields, search-scoped counts, and correct pagination/filter behavior.

### Task 3: Implement draft, scheduled, publish, unpublish, and duplicate lifecycle

**Files:**
- Modify: `backend/src/admin/announcements/announcements.service.ts`
- Modify: `backend/src/admin/announcements/announcements.controller.ts`
- Modify: `backend/test/announcements.e2e-spec.ts`

**Interfaces:**
- `AnnouncementsService.syncScheduled(): Promise<void>` safely publishes all due scheduled announcements.
- Add `POST /admin/announcements/:id/unpublish` (`announcement:update`) and `POST /admin/announcements/:id/duplicate` (`announcement:create`).

- [ ] **Step 1: Add lifecycle assertions to the e2e test**

Assert creating without `publishNow` and without a schedule yields `DRAFT`; a valid future `scheduledAt` yields `SCHEDULED`; a date at/before now or expiry at/before effective publish time returns 400. Force a scheduled row due in the database, call `app.get(AnnouncementsService).syncScheduled()`, and assert it becomes `PUBLISHED` with notifications created once. Cover immediate publish, editing `DRAFT`/`SCHEDULED`/`UNPUBLISHED`, rejection of published edits, unpublishing `PUBLISHED` and `SCHEDULED`, cancellation of pending emails, and duplicate field preservation/reset behavior.

- [ ] **Step 2: Run the focused e2e test and confirm lifecycle failures**

Run: `Push-Location backend; node scripts\verify-announcements.cjs; Pop-Location`
Expected: FAIL for lifecycle cases not yet implemented.

- [ ] **Step 3: Add date validation and consistent create/update state transitions**

Validate `scheduledAt > now` when supplied and `expiresAt > (scheduledAt ?? now)` when supplied. `publishNow=true` publishes immediately and clears `scheduledAt`; otherwise a non-null schedule sets `SCHEDULED`, and no schedule sets `DRAFT`. Preserve omitted fields on partial updates, accept explicit `null` to clear timestamps, sanitize edited HTML, and allow every non-`PUBLISHED` status to be edited.

- [ ] **Step 4: Implement idempotent scheduled synchronization**

Implement `syncScheduled()` with a re-entry guard. Select due `SCHEDULED` rows in stable order and process each through `publishInTransaction`. Add an unref'd 60-second timer in `onModuleInit`, skip it only when `ANNOUNCEMENT_WORKER_ENABLED === 'false'`, clear it in `onModuleDestroy`, and log worker failures. A list call also awaits a safe sync.

- [ ] **Step 5: Gate announcement email and implement unpublish/duplicate**

Always persist in-app notification rows for published announcements. Set each notification's `emailStatus` to `pending` only when `sendEmail`, `notificationSettings.announcementPublished`, and `EMAIL_ENABLED === 'true'`; otherwise use `disabled`. Unpublish only `PUBLISHED`/`SCHEDULED`, set `UNPUBLISHED`, and cancel pending email rows. Duplicate title/content/audience/`pinned`/`sendEmail` into a fresh `DRAFT`, clear schedule/expiry/publication timestamps, and set the requesting actor as creator.

- [ ] **Step 6: Pass lifecycle e2e assertions**

Run the focused PostgreSQL scenario command above.
Expected: PASS for state, dates, email gating, endpoint permissions, sanitization, scheduled synchronization, and notification deduplication.

### Task 4: Hide expired announcements from learner notifications

**Files:**
- Modify: `backend/src/organizations/organizations.controller.ts`
- Modify: `backend/test/announcements.e2e-spec.ts`

**Interfaces:**
- The existing `GET /organizations/:orgId/notifications` response omits announcement notifications if their linked announcement has `expiresAt <= now`; unrelated notifications retain their existing behavior.

- [ ] **Step 1: Add learner notification expiration assertions**

Create one expired announcement notification, one unexpired announcement notification, and one non-announcement notification. Assert only the expired announcement is omitted from `/organizations/default-academic/notifications`.

- [ ] **Step 2: Run the focused e2e test and verify the expiration assertion fails**

Run: `Push-Location backend; node scripts\verify-announcements.cjs; Pop-Location`
Expected: FAIL only for expired announcements appearing in the existing learner notification list.

- [ ] **Step 3: Filter expired announcement notices in one bulk lookup**

For `default-academic` notification results, extract announcement IDs from `dedupeKey`, query expired announcement IDs in one `findMany`, and filter those notification rows in memory. Keep non-announcement rows and other organizations unchanged; do not introduce per-notification queries.

- [ ] **Step 4: Pass the learner notification e2e assertions**

Run the focused PostgreSQL scenario command above.
Expected: PASS; no expired announcement notification is returned.

### Task 5: Define frontend contracts and complete locale messages

**Files:**
- Modify: `frontend/types/admin-settings.ts`
- Modify: `frontend/lib/i18n/types.ts`
- Modify: `frontend/lib/i18n/locales/vi.ts`
- Modify: `frontend/lib/i18n/locales/en.ts`
- Modify: `frontend/lib/i18n/locales/zh-TW.ts`

**Interfaces:**
- `AnnouncementStatus` and `ANNOUNCEMENT_STATUSES` contain all four states.
- `AnnouncementItem` includes `scheduledAt`, `expiresAt`, `pinned`, and `sendEmail`.
- `AnnouncementsResponse` includes `counts: Record<AnnouncementStatus, number> & { total: number }`.
- Add typed `AnnouncementTargetOptions` and full typed message keys for list, preview, picker, scheduling, controls, actions, errors, and help text.

- [ ] **Step 1: Update status, item, response, and target-options types**

Use the backend field names and nullable timestamp shapes (`string | null`). Add the `target-options` response type with exactly the minimal selected fields.

- [ ] **Step 2: Expand the typed announcement locale contract**

Add all needed message keys once to `AnnouncementsAdminMessages`, including labels and accessible names for every new control/action.

- [ ] **Step 3: Supply complete Vietnamese, English, and Traditional Chinese translations**

Translate every new key in each locale; do not add visible fallback strings in `.tsx`.

- [ ] **Step 4: Run frontend TypeScript validation**

Run: `Push-Location frontend; npx tsc --noEmit; Pop-Location`
Expected: PASS with locale dictionaries satisfying the complete typed contract.

### Task 6: Build the lazy custom-audience picker and complete editor

**Files:**
- Create: `frontend/components/admin/announcements/AnnouncementTargetsPicker.tsx`
- Modify: `frontend/components/admin/announcements/AnnouncementModal.tsx`
- Modify: `frontend/types/admin-settings.ts`
- Modify: `frontend/lib/i18n/types.ts`
- Modify: `frontend/lib/i18n/locales/vi.ts`
- Modify: `frontend/lib/i18n/locales/en.ts`
- Modify: `frontend/lib/i18n/locales/zh-TW.ts`

**Interfaces:**
- `AnnouncementTargetsPicker` consumes the selected ID arrays and emits updated arrays; it requests `/admin/announcements/target-options` only when custom targeting is selected.
- `AnnouncementModal` sends `AnnouncementPayload` with nullable schedule/expiry fields and `pinned`/`sendEmail`.

- [ ] **Step 1: Replace generic assignment picker with the announcement-specific picker**

Implement a shared module-level in-flight/result cache for the options request, fetch once lazily on custom selection, and surface loading/errors explicitly. Display searchable org-unit/role/user pill groups with selected counts, check indicators, and accessible toggle behavior. Disallow submit with an empty custom audience.

- [ ] **Step 2: Add schedule, expiry, pin, and email controls**

Initialize values from the edited item, convert ISO timestamps to/from local `datetime-local` values, validate expiry against schedule/current time, and add the two described help notes. Keep existing HTML size, required title/content, and sanitizer-related behavior.

- [ ] **Step 3: Rework dialog structure and save actions**

Use a fixed header and footer with a scrollable body and no excess bottom space. Keep cancel; label the secondary action as draft or scheduled save based on `scheduledAt`; provide the primary publish-now action and localized missing-required-fields reminder. Disable all submission while busy.

- [ ] **Step 4: Verify frontend types and lint for the editor changes**

Run: `Push-Location frontend; npx tsc --noEmit; Pop-Location`
Run: `pnpm --filter lets-learn-web-frontend lint`
Expected: both pass without new warnings in changed files.

### Task 7: Complete the announcement list, actions, and preview

**Files:**
- Modify: `frontend/app/admin/announcements/page.tsx`
- Create: `frontend/components/admin/announcements/AnnouncementPreviewDialog.tsx`
- Modify: `frontend/lib/i18n/types.ts`
- Modify: `frontend/lib/i18n/locales/vi.ts`
- Modify: `frontend/lib/i18n/locales/en.ts`
- Modify: `frontend/lib/i18n/locales/zh-TW.ts`

**Interfaces:**
- The list consumes the expanded `AnnouncementsResponse`; the preview consumes one `AnnouncementItem`.
- Status-card selection toggles between its status and `ALL`.

- [ ] **Step 1: Add compact header, status cards, search, and status filter**

Show search-scoped total; implement four color-semantic clickable status cards and accessible reset-to-all behavior. Add a search icon and a status select with `min-w-48`. Pass `loading={resource.loading && !resource.data}` to preserve prior results during refresh.

- [ ] **Step 2: Build the table and state-specific actions**

Show pin and email indicators, one-line content excerpt, four status badges, scheduled/expiry subtext, and at most three color-coded target chips plus `+N`. Add preview, edit for non-published items, publish for draft/scheduled/unpublished, unpublish for published, duplicate, and delete actions. Keep confirmation/error handling localized and reload list data after mutation.

- [ ] **Step 3: Add sanitized announcement preview**

Render only backend-sanitized `contentHtml`, plus pinned badge, audience summary, and publication/expiry details. Keep dialog semantics and close labels accessible.

- [ ] **Step 4: Run frontend typecheck and lint**

Run: `Push-Location frontend; npx tsc --noEmit; Pop-Location`
Run: `pnpm --filter lets-learn-web-frontend lint`
Expected: PASS with no hardcoded UI strings and no new lint warnings in modified files.

### Task 8: Run full requested verification

**Files:**
- No additional source files; verify the migration, tests, and integrated admin UI.

**Interfaces:**
- Consumes the migration and API/UI contracts from Tasks 1–7.

- [ ] **Step 1: Run isolated PostgreSQL announcement e2e tests**

Run: `Push-Location backend; node scripts\verify-announcements.cjs; Pop-Location`
Expected: PASS; test teardown drops its generated `e2e_announcements_*` schema.

- [ ] **Step 2: Run backend TypeScript checks**

Run: `Push-Location backend; npx tsc --noEmit; Pop-Location`
Expected: exit code 0.

- [ ] **Step 3: Run backend build when no dev server depends on `dist`**

First confirm no backend dev server is using the output directory because the package's `prebuild` removes `dist`. If safe, run: `pnpm --filter lets-learn build`
Expected: build exits 0. If a dev server is running, do not invoke the prebuild; report the build as skipped and retain the TypeScript result.

- [ ] **Step 4: Run frontend TypeScript and lint checks**

Run: `Push-Location frontend; npx tsc --noEmit; Pop-Location`
Run: `pnpm --filter lets-learn-web-frontend lint`
Expected: both pass; no new warnings in files changed for this feature.

- [ ] **Step 5: Build frontend with an isolated output directory**

Set `$env:NEXT_BUILD_DIR = '.next-verify'`, run `pnpm --filter lets-learn-web-frontend build`, then remove only `frontend/.next-verify` after confirming the path. Restore `frontend/tsconfig.json` only if the build modified it, and inspect git diff afterward.
Expected: build exits 0 and no build output or incidental config change remains.

- [ ] **Step 6: Report exact verification results**

List source files changed, describe the list-query reduction (three batch label queries instead of per-row label queries), and report each exact command's result. State clearly if PostgreSQL prerequisites or any command prevented live verification.
