# Course Assignment Studio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add fast, batch course/program assignment APIs and an inline assignment studio that estimates unique learners while preserving existing callers.

**Architecture:** Extend the existing NestJS assignment controller, DTO, service, and target resolver; keep the Prisma schema unchanged. Add one combined options endpoint and batch target resolution, then build the course/program studio around the existing picker with an optional preloaded-options path so assessment assignment remains unchanged.

**Tech Stack:** NestJS 12, Prisma 6, PostgreSQL, Next.js 16, React 19, TypeScript, Radix UI, Tailwind CSS 4, Jest, and the existing per-locale i18n system.

**Spec:** `docs/superpowers/specs/2026-12-08-course-assignment-studio-design.md`

## Global Constraints

- Keep all course and linked-program course queries isolated to `organizationId = 'default-academic'`.
- Use the existing `AssignmentPolicy` values; display `SELF_ENROLL` as open self-enrollment.
- Keep assignment creation in one Prisma transaction and preserve legacy `rule` and `enrolledCount` response behavior for single-item requests.
- Keep `AssignmentTargetsPicker` compatible with `AssessmentAssignmentsTab`; do not change assessment-assignment behavior.
- Add no database migration or content-language fields.
- Add no hardcoded user-facing text in `.tsx`; provide typed Vietnamese, English, and Traditional Chinese translations.
- Avoid nested scroll containers; use existing shared UI primitives and semantic light/dark classes.
- Run backend Jest under Node `>=24.9`.
- Do not commit any changes.

## Review Focus

- Invalid mixtures of `courseId`, `courseIds`, `programId`, and `programIds` must fail before any rule or enrollment is written. Test in Task 2.
- A program containing a course outside `default-academic` must be absent from options and rejected at create time. Test in Task 1 and Task 2.
- Overlapping org-unit descendants, roles, and direct user IDs must count each active learner once; inactive users retain list labels but do not count as matched. Test in Task 2.
- An org-unit ancestor with no direct members but active descendants must remain selectable; test subtree counts in Task 1.
- Empty programs and non-published content remain eligible when they satisfy the existing workspace-only create rules; test options/create parity in Task 1.

---

### Task 1: Add the combined assignment-options endpoint

**Files:**
- Modify: `backend/src/admin/assignments/assignment.dto.ts`
- Modify: `backend/src/admin/assignments/assignments.controller.ts`
- Modify: `backend/src/admin/assignments/assignments.service.ts`
- Test: `backend/test/admin-phase3.scenarios.cjs`
- Test: `backend/test/admin-phase3.e2e-spec.ts`

**Interfaces:**
- Produces `GET /admin/course-assignments/options?type=course|program`, guarded by `@RequirePermission('course_assignment', 'view')`; omitted `type` defaults to `course`.
- Produces `{ orgUnits, roles, users, courses }` in course mode and `{ orgUnits, roles, users, programs }` in program mode.
- `orgUnits`: `{ id, code, nameI18n, parentId, memberCount }`, with active-member subtree counts.
- `roles`: `{ id, code, nameI18n, level, memberCount }`.
- `users`: `{ id, username, firstName, lastName, employeeCode, orgUnitId, roleIds }` for active users.
- `courses`: `{ id, code: string | null, title, coverUrl: string | null, status: CourseStatus, lessonCount, tags: { id, nameI18n }[] }` for all statuses in `default-academic`.
- `programs`: `{ id, code: string | null, title, coverUrl: string | null, status: CourseStatus, enrollmentMode: EnrollmentMode, courseCount }` for all statuses when all linked courses are in `default-academic`; empty programs are eligible.

- [ ] **Step 1: Add failing isolated-PostgreSQL scenario assertions**

Extend `verifyPhase3` to verify that:
- A viewer receives `403` for `GET /admin/course-assignments/options`.
- Course mode returns default-academic courses only and includes each course status.
- Program mode returns all eligible statuses, includes empty programs, and excludes programs linked to private courses.
- Inactive users are excluded; returned users expose employee code, org-unit ID, and role IDs.
- Org-unit and role counts include active learners only, and an ancestor with zero direct members remains visible with its descendant count.

- [ ] **Step 2: Run the focused e2e test and confirm the new assertions fail**

Run from `backend`:
`node --experimental-vm-modules node_modules/jest/bin/jest.js --config ./test/jest-e2e.json --runInBand test/admin-phase3.e2e-spec.ts`

Expected: FAIL because the options route and response do not exist yet.

- [ ] **Step 3: Implement typed options resolution**

Add an options query DTO and controller handler. Implement `AssignmentsService.options(type: 'course' | 'program')` using parallel Prisma queries and grouped user counts; aggregate org-unit subtree counts in memory. Do not call transfer synchronization or issue per-unit, per-role, or per-user queries. Keep workspace and status eligibility identical between options and create.

- [ ] **Step 4: Run the focused e2e test**

Run the same Jest command from Step 2.

Expected: PASS, including permission denial and workspace/active-member assertions.

### Task 2: Add bulk creation and batch list-target resolution

**Files:**
- Modify: `backend/src/admin/assignments/assignment.dto.ts`
- Modify: `backend/src/admin/assignments/assignments.service.ts`
- Modify: `backend/src/admin/assignments/enrollment-targets.service.ts`
- Create: `backend/src/admin/assignments/enrollment-targets.service.spec.ts`
- Test: `backend/test/admin-phase3.scenarios.cjs`
- Test: `backend/test/admin-phase3.e2e-spec.ts`

**Interfaces:**
- `CreateAssignmentDto` accepts existing `courseId`/`programId` and new `courseIds?: string[]`/`programIds?: string[]`; each new array is unique and capped at 100.
- Reject course/program mixtures and singular-plus-plural ambiguity with `400`.
- `POST /admin/course-assignments` returns `{ rule?, rules, createdCount, matchedUserCount, enrolledCount }`, where each rule has `{ id, courseId, programId, course: { id, title, code } | null, program: { id, title, code } | null }`. `rule` remains present for a single selected item; `enrolledCount` remains enrollment upsert operations; `matchedUserCount` is the distinct active audience size.
- `EnrollmentTargetsService.resolveListTargets(db, rules: readonly (Targets & { id: string })[])` returns `Map<string, { targets: { orgUnits, roles, users }, matchedUserCount }>` with one summary per rule ID and bounded query count.
- For any non-empty list page, `resolveListTargets` makes one org-unit query, one role-label query, one user-label query, and one active-user candidate query, independent of the number of rules.
- Existing list pagination, search, labels, and remove behavior remain compatible.

- [ ] **Step 1: Add failing scenario assertions for validation and multi-create**

Extend `verifyPhase3` to verify:
- Mixed course/program selections, duplicate plural IDs, singular-plus-plural inputs, arrays over 100 items, invalid target IDs, `GROUP` with no org unit/role, and `INDIVIDUAL` with no user are rejected with `400`.
- Creating two courses with one valid audience creates exactly two rules in one request and reports `createdCount === 2`, a unique matched-user count, and the expected legacy `enrolledCount`.
- A legacy single-item request still returns `rule.id` and the existing `enrolledCount`.
- A program with any linked course outside `default-academic` is rejected before creating rules.
- A list page containing multiple rules returns accurate target labels and distinct matched counts; overlapping unit descendants, roles, and direct users do not inflate the count, and inactive direct users remain labeled but do not count.

Add `EnrollmentTargetsService.resolveListTargetsUsesFixedBatchQueriesForMultipleRules` in `enrollment-targets.service.spec.ts`. Invoke the resolver with one rule and with ten rules; assert each call uses exactly one `orgUnit.findMany`, one `role.findMany`, and two `user.findMany` calls.

- [ ] **Step 2: Run the focused e2e test and confirm the new assertions fail**

Run from `backend`:
`node --experimental-vm-modules node_modules/jest/bin/jest.js --config ./test/jest-e2e.json --runInBand test/admin-phase3.e2e-spec.ts`

Expected: FAIL on plural input, validation, or batch-list assertions.

Run the unit test from `backend`:
`node --experimental-vm-modules node_modules/jest/bin/jest.js --runInBand admin/assignments/enrollment-targets.service.spec.ts`

Expected: FAIL because the batch resolver does not exist yet.

- [ ] **Step 3: Implement bulk creation and batched target summaries**

Validate selection shape before writes; resolve selected courses/programs in batched workspace-scoped queries; preserve existing target union semantics; create one rule per selected content item inside `rbac.mutate`; resolve the active audience once for enrollments; return the compatible response shape. In `list()`, replace per-rule `labels()`/`users()` calls with one `resolveListTargets` call that batch-loads target labels, org hierarchy, and relevant active users.

- [ ] **Step 4: Run the focused e2e test**

Run the same Jest command from Step 2.

Expected: PASS with no partial rules on invalid inputs and unchanged legacy single-item assertions.

Run the unit test from Step 2.

Expected: PASS with identical target-query counts for one-rule and ten-rule inputs.

### Task 3: Add frontend API types, localized copy, and the preloaded target-picker path

**Files:**
- Modify: `frontend/types/admin-course-builder.ts`
- Modify: `frontend/lib/i18n/types.ts`
- Modify: `frontend/lib/i18n/locales/vi.ts`
- Modify: `frontend/lib/i18n/locales/en.ts`
- Modify: `frontend/lib/i18n/locales/zh-TW.ts`
- Modify: `frontend/components/admin/courses/AssignmentTargetsPicker.tsx`
- Create: `frontend/components/admin/courses/AssignmentStudioTargetsPicker.tsx`
- Regression check only: `frontend/components/admin/assessments/AssessmentAssignmentsTab.tsx`

**Interfaces:**
- Add types matching the options and create responses from Tasks 1–2: `AssignmentCourseOption`, `AssignmentProgramOption`, `AssignmentOrgUnitOption`, `AssignmentRoleOption`, `AssignmentUserOption`, `CourseAssignmentOptions`, `CreatedAssignmentRule`, and `AssignmentCreateResponse`. `AssignmentCreateResponse` has `rules: CreatedAssignmentRule[]`, `createdCount`, `matchedUserCount`, and `enrolledCount`, plus optional `rule` for one item.
- `CourseAssignmentOptions` has common `orgUnits`, `roles`, and `users` arrays plus the mode-specific optional `courses` or `programs` array. The common option fields match Task 1.
- Extend `AssignmentPayload` with optional `courseIds` and `programIds`.
- Add the studio copy to `CourseAssignmentsMessages`; translate every key in all three locale files.
- Add optional `options?: CourseAssignmentOptions` to `AssignmentTargetsPicker`. When omitted, retain the current loader and markup used by assessment assignment; when present, delegate to `AssignmentStudioTargetsPicker({ value, onChange, options })`.

- [ ] **Step 1: Add the typed response/payload shapes and complete locale keys**

Define the exact option and result interfaces from Tasks 1–2; add typed copy for view tabs, content selection, filters, target modes, counts, validation, empty states, policy descriptions, due date, actions, and result summary in all locales.

- [ ] **Step 2: Implement the studio picker while preserving the legacy path**

Implement `AssignmentStudioTargetsPicker` for preloaded options: searchable unit tree and role chips with selected-count badges; hide units with no active subtree members while retaining useful ancestors; add expand-all/collapse-all controls and reveal units after the first 12; search users by name, username, and employee code; filter users by unit; paginate 15 users at a time; show at most six selected-user chips plus a remainder count; and calculate a live distinct active-learner estimate. Switching target type clears stale selections, and each mode emits only its relevant target fields. Keep the existing `exclusiveGroup` and `hint` behavior unchanged when the `options` prop is omitted.

- [ ] **Step 3: Run frontend typecheck and targeted lint**

Run from `frontend`:
`npx tsc --noEmit`

Run from the repository root:
`pnpm --filter lets-learn-web-frontend lint`

Expected: both commands pass; `AssessmentAssignmentsTab` continues to compile against the unchanged default picker path.

### Task 4: Replace the assignment modal with the inline multi-item studio

**Files:**
- Modify: `frontend/components/admin/courses/AssignmentForm.tsx`
- Create: `frontend/components/admin/courses/AssignmentContentPicker.tsx`
- Reuse: `frontend/components/admin/courses/AssignmentTargetsPicker.tsx`
- Reuse: `frontend/components/admin/courses/builder/BuilderUI.tsx`

**Interfaces:**
- `AssignmentForm({ mode, onSaved })` renders inline and posts to `/admin/course-assignments`.
- `onSaved(result: AssignmentCreateResponse)` lets the parent refresh the list and offer the list-mode action.
- Load one `CourseAssignmentOptions` resource from `/admin/course-assignments/options?type=${mode}`; do not load `/admin/courses`, `/admin/programs`, org units, roles, or users separately.
- `AssignmentContentPicker({ mode, options, selectedIds, onChange })` renders searchable content, selected chips, six initial results, and an explicit show-more action without an inner scroll area; `onChange` receives the next selected ID array.
- Submit `courseIds` or `programIds`, the existing target payload, policy, optional ISO `dueAt`, and note.
- The form uses a 12-column 2:1 picker/summary layout, wraps option loading in the shared loading/error/retry state, and uses no nested scroll area.

- [ ] **Step 1: Implement the searchable multi-content picker**

Build the selected-chip area, search by title/code/tag, status/tag filters, and show-more behavior from the combined options payload. Include all existing content statuses in the picker.

- [ ] **Step 2: Implement the inline assignment form**

Replace the dialog/select workflow with the studio layout. Add `GROUP`/`INDIVIDUAL` mode, pass the preloaded options to the target picker, show policy choices, due date and note, disable submit until content and required target fields are present, display the live unique-recipient estimate, and submit the plural API shape. Reset after success, then show a localized count summary with an action to switch to the assigned-rules view.

- [ ] **Step 3: Verify form/type behavior**

Run from `frontend`:
`npx tsc --noEmit`

Expected: PASS with no direct options fetches outside the combined endpoint and no new hardcoded UI strings.

### Task 5: Integrate create/list modes and retain delete/pagination behavior

**Files:**
- Modify: `frontend/components/admin/courses/CourseAssignmentsTab.tsx`
- Modify if required for new assignment text only: `frontend/lib/i18n/types.ts`
- Modify if required for new assignment text only: `frontend/lib/i18n/locales/vi.ts`
- Modify if required for new assignment text only: `frontend/lib/i18n/locales/en.ts`
- Modify if required for new assignment text only: `frontend/lib/i18n/locales/zh-TW.ts`

**Interfaces:**
- `CourseAssignmentsTab({ mode: 'course' | 'program' })` has create/list modes, with create selected by default.
- The list continues to query `/admin/course-assignments?type=${mode}&search=...&page=...&pageSize=...`.
- List resource uses `keepPreviousData` to avoid white flashes when searching or paging.
- On success, reset the studio, refresh the list, and show the selected-item and unique-learner counts.

- [ ] **Step 1: Add the create/list mode switch and inline form**

Render the new form in create mode and the existing paginated rule table in list mode. Load the rules resource in either mode so the switch can display `pagination.total`; retain debounced search, pagination, and delete confirmation. Use `keepPreviousData` while search or page changes.

- [ ] **Step 2: Compact rule targets and policy display**

Limit displayed target labels to three plus a remainder count; show matched learners, localized policy, due date, and note without changing the deletion workflow.

- [ ] **Step 3: Run frontend typecheck and lint**

Run:
- From `frontend`: `npx tsc --noEmit`
- From repository root: `pnpm --filter lets-learn-web-frontend lint`

Expected: both pass; no new lint warning in assignment files.

### Task 6: Run integrated verification and inspect the final diff

**Files:**
- Review all assignment files changed by Tasks 1–5; do not revert unrelated worktree changes.

- [ ] **Step 1: Run isolated PostgreSQL assignment scenarios**

Run from `backend`:
`node --experimental-vm-modules node_modules/jest/bin/jest.js --config ./test/jest-e2e.json --runInBand test/admin-phase3.e2e-spec.ts`

Expected: PASS; the test harness drops its isolated PostgreSQL schema during teardown.

- [ ] **Step 2: Run backend TypeScript/build verification**

Run from `backend`:
- `npx tsc --noEmit`

Run from the repository root only if no development server is using `backend/dist`:
- `pnpm --filter lets-learn build`

Expected: both completed commands exit 0.

- [ ] **Step 3: Run frontend typecheck, lint, and production build**

Run:
- From `frontend`: `npx tsc --noEmit`
- From repository root: `pnpm --filter lets-learn-web-frontend lint`
- In PowerShell: `$env:NEXT_BUILD_DIR = '.next-verify'; pnpm --filter lets-learn-web-frontend build`

Expected: all commands exit 0. Remove only `frontend/.next-verify` if generated; restore only files changed by the build itself, never pre-existing user changes.

- [ ] **Step 4: Inspect final diff**

Run `git diff --check` and inspect `git status --short` plus the assignment-file diff. Confirm all three locale files are complete, no unrelated worktree changes were overwritten, and no commit was created.
