# Learning Program Management Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade `/admin` learning-program management for searchable programs with large ordered course sets, full program configuration, and learner-facing list ordering.

**Architecture:** Extend the existing Prisma model and `ProgramsService`/`ProgramsController` contracts, retaining the current RBAC mutation and `default-academic` checks. Update the existing admin list, form, and course picker using the shared sortable, expand-toggle, media, Radix, and i18n patterns.

**Tech Stack:** NestJS 12, Prisma 6, PostgreSQL, Next.js 16, React 19, Tailwind CSS 4, Radix UI, TypeScript.

**Spec:** [../specs/2026-12-09-learning-program-management-design.md](../specs/2026-12-09-learning-program-management-design.md)

## Global Constraints

- Scope course options and linked-course validation to `organizationId = 'default-academic'`; `LearningProgram` has no organization field, so do not add one in this change.
- Use Prisma Migrate for schema changes; keep existing rows compatible with defaults.
- Keep program list `pageSize` at or below 100 and preserve the existing paginated response shape while adding `counts`.
- Add no content-language database fields or selectors.
- Add no hardcoded user-facing strings in `.tsx`; provide typed `vi`, `en`, and `zh-TW` translations.
- Use semantic light/dark styling and avoid raw nested vertical-scroll bars.
- `staged` and `electiveCreditsRequired` are admin configuration only; do not change learner unlocking or completion behavior.
- Run Jest/PostgreSQL integration tests on Node `>=24 <25`; do not clear or overwrite unrelated worktree changes.

## Review Focus

- Search by a related course title while a status filter is active; return matching programs and counts across all statuses matching that search.
- Reject reorder requests containing duplicate, unknown, missing, or stale IDs without partially changing any learner order.
- Duplicate a coded program with ordered required/elective courses; create a `DRAFT` with a null code, copied settings, and learner order zero.
- Reject nonexistent certificate templates and elective thresholds outside the inclusive `0–500` integer range; accept boundary values.
- Exclude private-organization courses from course options and reject them when supplied to a program save.

---

### Task 1: Add program configuration and validation

**Files:**
- Modify: `backend/prisma/schema.prisma`
- Create: `backend/prisma/migrations/20261209100000_learning_program_management/migration.sql`
- Modify: `backend/src/admin/programs/program.dto.ts`
- Modify: `backend/src/admin/programs/programs.service.ts`
- Test: `backend/test/admin-phase3.scenarios.cjs`

**Interfaces:**
- Produces `LearningProgram.staged: boolean`, `electiveCreditsRequired: number`, `pinned: boolean`, and `learnerOrder: number`.
- Produces DTO fields `staged?: boolean` and `electiveCreditsRequired?: number`; the latter accepts only integers from 0 through 500.
- `ProgramsService.save(dto, id?)` rejects a non-null `certificateTemplateId` that does not exist and retains the existing workspace validation for course IDs.

- [ ] **Step 1: Add API scenario assertions for program configuration**

In `verifyPhase3`, create a program with `staged: true` and `electiveCreditsRequired: 3`; assert both values round-trip. Assert a `-1`, `501`, and fractional threshold each return 400, and an unknown certificate-template ID returns 400.

- [ ] **Step 2: Run the focused isolated PostgreSQL scenario and confirm the new assertions fail**

Run from the repository root:
`Push-Location backend; pnpm test:e2e -- --runInBand test/admin-phase3.e2e-spec.ts; Pop-Location`

Expected: the existing scenario fails on the new fields/validation while its isolated schema is cleaned up.

- [ ] **Step 3: Add the additive Prisma fields and index**

Add the four fields with the approved defaults to `LearningProgram` and `@@index([pinned, learnerOrder, updatedAt])`. Generate the forward-only migration at `backend/prisma/migrations/20261209100000_learning_program_management/migration.sql`; ensure it adds non-null fields with defaults and preserves existing rows.

- [ ] **Step 4: Validate and persist configuration**

Add `staged` boolean and `electiveCreditsRequired` integer/range validation to `CreateProgramDto` (inherited by update). In `ProgramsService.save`, check non-null certificate-template IDs using the mutation transaction's database client before create/update.

- [ ] **Step 5: Generate Prisma Client and rerun the focused scenario**

Run `pnpm --filter lets-learn db:generate`, then rerun the Task 1 scenario command. Expected: configuration values round-trip; invalid thresholds and template IDs are rejected.

### Task 2: Implement efficient program APIs

**Files:**
- Modify: `backend/src/admin/programs/program.dto.ts`
- Modify: `backend/src/admin/programs/programs.controller.ts`
- Modify: `backend/src/admin/programs/programs.service.ts`
- Test: `backend/test/admin-phase3.scenarios.cjs`

**Interfaces:**
- `ProgramsService.list(query)` returns `{ items, pagination, counts }`, where `counts` always contains `{ DRAFT, PUBLISHED, ARCHIVED, total }`, including zero-valued statuses.
- `ProgramsService.courseOptions()` returns default-academic course options with `{ id, code, title, status, tags: [{ id, nameI18n }] }`.
- `ProgramsService.pin(id: string, pinned: boolean)` sets the requested pin state.
- `ProgramsService.reorder(orderedIds: string[])` atomically assigns zero-based `learnerOrder` across the complete current set of programs.
- `ProgramsService.duplicate(id: string)` copies approved program settings and ordered course links into a new `DRAFT` with `code: null` and `learnerOrder: 0`.

- [ ] **Step 1: Add failing API assertions for list/search/counts and course options**

Extend `verifyPhase3` to assert course-title search, pinned/learner-order sorting, per-program required/elective/total counts, search-scoped status counts, reduced course fields, and that course options include only default-academic courses and minimal tag data.

- [ ] **Step 2: Add failing API assertions for pin, reorder, and duplicate**

Assert pin updates the requested boolean; reorder writes the submitted order; duplicate clears code, sets `DRAFT` and learner order zero, and copies title, pin/staged/elective settings, enrollment/certificate/cover configuration, and ordered course links with `isRequired`. Assert duplicate and incomplete reorder ID lists return 400, unknown IDs return 404, and each failure leaves stored order unchanged.

- [ ] **Step 3: Add typed request DTOs and permission-guarded routes**

Add `ProgramPinDto` and `ProgramReorderDto`. Add static `GET course-options` (`course:view`) and `PATCH reorder` (`course:update`) routes before `:id` routes; add `PATCH :id/pin` (`course:update`) and `POST :id/duplicate` (`course:create`).

- [ ] **Step 4: Batch list, options, and mutation behavior in `ProgramsService`**

Search `title`, `code`, and related course title. Compute list items, selected-status pagination total, and search-only `groupBy(status)` counts in one transaction. Order by pinned descending, learner order ascending, updated time descending, and ID ascending. Return reduced ordered course rows plus required/elective/total counts. Implement minimal scoped course options, transactional pin/reorder with exact-set validation, and duplicate semantics from the design.

- [ ] **Step 5: Run the focused isolated PostgreSQL scenario**

Run `Push-Location backend; pnpm test:e2e -- --runInBand test/admin-phase3.e2e-spec.ts; Pop-Location` on Node `>=24 <25`. Expected: all new API assertions pass, including workspace isolation and atomic rejection paths.

### Task 3: Redesign the program list and learner-order modal

**Files:**
- Modify: `frontend/types/admin-course-builder.ts`
- Modify: `frontend/lib/i18n/types.ts`
- Modify: `frontend/lib/i18n/locales/vi.ts`
- Modify: `frontend/lib/i18n/locales/en.ts`
- Modify: `frontend/lib/i18n/locales/zh-TW.ts`
- Modify: `frontend/components/admin/courses/ProgramsTab.tsx`
- Create: `frontend/components/admin/courses/ProgramLearnerOrderModal.tsx`

**Interfaces:**
- `ProgramCourse.course` is reduced to `Pick<AdminCourseItem, "id" | "title" | "status">`.
- `LearningProgram` includes staged/elective/pinned/learnerOrder and `requiredCount`, `electiveCount`, `totalCourses`; `ProgramPayload` includes staged/elective settings.
- `ProgramStatusCounts` is `Record<CourseStatus, number> & { total: number }`; the list response adds `counts`.
- `ProgramLearnerOrderModal` accepts `onClose()` and `onSaved()` callbacks and uses the existing sortable item IDs.

- [ ] **Step 1: Extend program types and typed localized messages**

Update the shared types for the API response, course options, request payload, and all newly visible list/modal copy. Add matching complete translations in all three locale files.

- [ ] **Step 2: Replace the list's status dropdown and full course dump**

Build the three clickable status cards, course-aware search field, conditional clear-filter control, compact table, actions, and loading state (`resource.loading && !resource.data`). Use `ExpandToggleButton`; show at most 12 courses in the expanded row and reveal the rest in place.

- [ ] **Step 3: Add the learner-order modal and connect list actions**

Load every program by fetching `/admin/programs` pages of up to 100 without list filters. Reorder with `AdminSortableList`, save `{ orderedIds }` to `/admin/programs/reorder`, and reload the list after save. Wire pin and duplicate actions to their new routes and preserve existing edit/delete behavior.

- [ ] **Step 4: Run frontend typecheck and lint**

Run `Push-Location frontend; npx tsc --noEmit; Pop-Location`, then `pnpm --filter lets-learn-web-frontend lint`. Expected: no type errors or lint warnings in changed files.

### Task 4: Upgrade the program editor and course picker

**Files:**
- Modify: `frontend/components/admin/courses/ProgramForm.tsx`
- Modify: `frontend/components/admin/courses/ProgramCoursesPicker.tsx`
- Modify: `frontend/types/admin-course-builder.ts`
- Modify: `frontend/lib/i18n/types.ts`
- Modify: `frontend/lib/i18n/locales/vi.ts`
- Modify: `frontend/lib/i18n/locales/en.ts`
- Modify: `frontend/lib/i18n/locales/zh-TW.ts`

**Interfaces:**
- `ProgramCourseOption` contains `{ id, code, title, status, tags: { id, nameI18n }[] }`.
- The picker accepts the current ordered `{ courseId, order, isRequired }[]` and returns the same shape with updated order/required flags.
- The program form submits staged/elective values through the `ProgramPayload`; pinning remains controlled by the list pin action.

- [ ] **Step 1: Add the picker cache and minimal course-option request**

Replace `/admin/courses` with `/admin/programs/course-options`. Cache both resolved data and the in-flight promise at module scope; clear the in-flight promise on failure so a later attempt can retry.

- [ ] **Step 2: Implement searchable available and sortable selected course columns**

Add title/code search, status/tag filters, and a 30-row visible cap to available courses. Render selected courses with `AdminSortableList`, required/elective toggle, remove action, required/elective summary, and an always-visible 0–500 elective threshold field.

- [ ] **Step 3: Add the fixed-frame program form and template picker**

Use a fixed dialog header/footer and scrollable body, `CompactMediaPicker`, status/enrollment controls, staged switch, elective threshold, and certificate switch. Fetch certificate templates only when enabled; offer ACTIVE templates and identify the default. Do not add a content-language selector.

- [ ] **Step 4: Run frontend typecheck and lint**

Run `Push-Location frontend; npx tsc --noEmit; Pop-Location`, then `pnpm --filter lets-learn-web-frontend lint`. Expected: no type errors or lint warnings in changed files.

### Task 5: Verify migration, API integration, and production build

**Files:**
- Verify: `backend/prisma/migrations/20261209100000_learning_program_management/migration.sql`
- Verify: all files listed in Tasks 1–4
- Test: `backend/test/admin-phase3.e2e-spec.ts` through `admin-phase3.scenarios.cjs`

**Interfaces:**
- Consumes the endpoint and frontend contracts from Tasks 1–4.
- Produces verified isolated-PostgreSQL CRUD/list/options/pin/reorder/duplicate behavior and a successful frontend production build.

- [ ] **Step 1: Run the isolated PostgreSQL program scenarios**

Run `Push-Location backend; pnpm test:e2e -- --runInBand test/admin-phase3.e2e-spec.ts; Pop-Location` on Node `>=24 <25`. Confirm the harness drops its isolated schema and leaves the configured development database unchanged.

- [ ] **Step 2: Run backend TypeScript validation**

Run `Push-Location backend; npx tsc --noEmit; Pop-Location`. Expected: exit code 0.

- [ ] **Step 3: Run frontend TypeScript validation and lint**

Run `Push-Location frontend; npx tsc --noEmit; Pop-Location`, then `pnpm --filter lets-learn-web-frontend lint`. Expected: exit code 0 and no new warnings in changed files.

- [ ] **Step 4: Run the production build with an isolated output directory**

Set `$env:NEXT_BUILD_DIR = '.next-verify'` and run `pnpm --filter lets-learn-web-frontend build`. Expected: build succeeds; remove only the generated `frontend/.next-verify` directory and inspect/restore only build-generated configuration changes, preserving unrelated worktree edits.

- [ ] **Step 5: Review the final diff**

Run `git diff --check` and inspect the changed-file list. Confirm the migration is additive, there are no new hardcoded `.tsx` strings, no content-language controls, and no unrelated files were reverted.
