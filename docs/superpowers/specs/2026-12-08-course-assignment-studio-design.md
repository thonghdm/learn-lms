# Course assignment studio design

## Intent

Make course and program assignment easier to create and review from `/admin/courses`, while reducing option-loading requests and removing per-rule target lookups from assignment lists. Administrators should be able to select multiple courses or programs, define one audience and policy for the batch, estimate unique recipients, and inspect compact assignment rules.

## Goals

- Add one permission-guarded `GET /admin/course-assignments/options?type=course|program` endpoint for the selected content type and shared target options.
- Support up to 100 unique course IDs or program IDs in one create request while preserving `courseId` and `programId`.
- Keep every selected course and every course linked to a selected program in `default-academic`.
- Enforce `GROUP` targets using at least one org unit or role and `INDIVIDUAL` targets using at least one user.
- Resolve target labels and matched-user counts for a list page with a bounded set of database queries rather than per-rule calls.
- Replace the course/program assignment modal with an inline two-column assignment studio and a separate compact assigned-rules view.
- Preserve `AssignmentTargetsPicker` behavior for `AssessmentAssignmentsTab`.
- Keep all UI text typed and translated into Vietnamese, English, and Traditional Chinese.

## Non-goals

- No schema migration or new content-language fields.
- No changes to assessment-assignment behavior or the shared permission model.
- No new assignment policy enum value. Keep the existing Prisma `SELF_ENROLL` value and label it as open self-enrollment in the UI.
- No redesign of unrelated course, program, or enrollment-request screens.

## Constraints and existing-model adaptations

- `CourseAssignmentRule` stores one optional `courseId` or `programId`, so bulk requests create one rule per selected content item in a single transaction.
- `AssignmentPolicy` is currently `AUTO_ENROLL`, `SELF_ENROLL`, or `APPROVAL_REQUIRED`; map the requested open-enrollment copy to `SELF_ENROLL` without renaming the database enum.
- `LearningProgram.title` is a string, not `titleI18n`; return `title` from options. `Course` stores its image as `imageUrl`; expose it as `coverUrl` in the course-options response.
- Programs have no organization column. Only expose programs whose linked courses are all in `default-academic`, matching the existing target-course validation.
- Preserve the existing `enrolledCount` meaning (enrollment upsert operations) and existing `rule` property for single-item callers. Add `rules`, `createdCount`, and `matchedUserCount` (distinct active learners in the selected audience); use the distinct count for the UI summary/toast.
- Use the existing RBAC decorators, Prisma transaction helper, target hierarchy semantics, localized name resolver, and admin UI primitives.
- Do not call transfer synchronization in the read-only options endpoint.

## Approaches

1. **Extend the existing assignments module and add an option-aware picker path (selected).** Add the options route, bulk-create support, and batched list resolution to the existing controller/services. Keep `AssignmentTargetsPicker`'s current API-loading behavior as its default for assessment assignment, and allow the course-assignment studio to pass the combined options payload. This shares selection semantics without changing the assessment screen.
2. **Replace the shared picker and assessment assignments at the same time.** This would make the course screen simpler but expands scope and risks changing assessment assignment behavior that was not requested.
3. **Keep the existing independent option requests and only restyle the form.** This leaves the multi-request waterfall and per-rule N+1 list work in place, contrary to the request.

Approach 1 preserves compatibility and addresses the specified API and UX costs without introducing a second assignment subsystem.

## Design

### Options API

- Add a typed optional `type` query (`course` by default) and `GET options` route guarded by `course_assignment:view`.
- Return `orgUnits`, `roles`, and active `users` on every response. Return `courses` for course mode or `programs` for program mode.
- Course options include every status in `default-academic`, matching current create-time eligibility: `id`, `title`, `code`, `imageUrl` exposed as `coverUrl`, lesson count, status, and tag names.
- Program options include every status, selecting ID, string `title`, enrollment mode, and course count; omit programs that link to courses outside `default-academic`. Empty programs remain eligible, matching current create behavior.
- Active org units include hierarchy, display order, and active-member counts for the unit plus descendants. Roles include active-member counts. Users include ID, username, names, employee code, org-unit ID, and role IDs.
- Compute direct org-unit and role member counts with grouped queries; aggregate org-unit subtree counts in memory so a zero-direct-member ancestor remains visible when descendants have members. Fetch independent option groups concurrently. Do not query per unit, role, or user.
- The frontend makes one options request for its mode and uses the returned users' org-unit/role membership for a live unique-recipient estimate.

### Create and list APIs

- Accept legacy `courseId`/`programId` or plural `courseIds`/`programIds`; plural arrays are unique and capped at 100. Reject mixed course/program inputs and ambiguous singular-plus-plural input.
- Validate selected IDs and workspace membership in the transaction. Apply the same target, policy, due date, and note to each selected item.
- Validate the requested minimum by type: `GROUP` needs at least one org unit or role; `INDIVIDUAL` needs at least one user. For compatibility, do not make target fields mutually exclusive: existing matching unions every populated target array regardless of `targetType`. The new UI emits only fields relevant to its selected type, and server-side matched-user calculations mirror the existing union semantics for direct API callers.
- Create each `CourseAssignmentRule` and perform `AUTO_ENROLL` synchronization in the same transaction. Return the compatible single `rule` property for a single result plus the new batch summary fields.
- In `list()`, fetch the current rules and page total, batch-load the distinct unit/role/user labels for the page, load the org hierarchy and the relevant active users once, and compute each rule's unique matched-user count in memory. Keep the current response shape and search/pagination behavior.
- Keep removal validation and retention of existing enrollments unchanged.

### Admin interface

The page has two internal modes, with creation open by default:

```text
[ Tạo phân công ] [ Danh sách đã phân công (N) ]

[ Course/program selection and audience controls (2/3) ] [ Live summary (1/3, sticky) ]
[ Assignment policy, due date, note                ] [ Unique recipients and submit ]
```

- The content picker shows selected chips and a searchable list with six initial results and an in-place “show more” action; no small nested scrolling list.
- Group mode shows a searchable org-unit tree (hide zero-member units by default, expandable/collapsible, reveal more after 12), then compact role cards.
- Individual mode searches name/employee code, filters by org unit, shows selected chips (up to six plus a remainder count), and paginates 15 users at a time.
- Estimate the audience as distinct active users matching any populated user-ID, selected-unit-or-descendant, or selected-role criterion; do not count overlapping criteria twice. The UI emits only unit/role criteria for `GROUP` and only user IDs for `INDIVIDUAL`.
- Display policy cards using semantic colors: emerald for `AUTO_ENROLL`, sky for `SELF_ENROLL`, and amber for `APPROVAL_REQUIRED`. Keep due date and note in the form.
- On submit, reset the form, refresh the rules, show selected-item count and distinct matched-user count, and offer a direct switch to the assigned-rules view.
- The rules view searches by content title or note, caps target-label chips at three plus a remainder chip, displays policy/matched count/due date, and retains delete confirmation and pagination.
- `AssignmentForm` becomes the inline studio. `AssignmentTargetsPicker` accepts optional combined options for this studio; when omitted, it retains the existing fetch-and-render behavior required by `AssessmentAssignmentsTab`.
- Use existing design tokens and type scale, a 2:1 information/workspace split, tabular recipient counts, semantic light/dark colors, visible keyboard focus, and the global thin-scroll treatment only for the outer form where necessary.
- Add all new visible copy, errors, empty states, summaries, and accessible names to `CourseAssignmentsMessages` and all three locale files.

### Visual direction

- Foundations: existing `--background`, `--card`, `--foreground`, and `--muted` tokens.
- Semantic accents: emerald `#059669` (automatic enrollment), sky `#0284C7` (open enrollment), amber `#D97706` (approval), violet `#7C3AED` (roles), and slate `#64748B` (neutral metadata).
- Typography: retain the application sans-serif; use sentence-case labels, clear heading/body hierarchy, and tabular numerals for member counts.
- Alignment: left-align workflow labels and content; align counts to the right in rows; keep the summary's values aligned consistently.
- Visual distinction comes from the actual assignment sequence, required target choice, and live recipient count; avoid decorative card repetition and nested scrollers.

## Review focus

- Request with `courseIds` plus `programIds`, duplicate IDs, or singular plus plural input: reject before creating partial rules.
- Group with unit and role overlap, including descendant units: estimate and persist distinct learners once. A direct API request with extra target arrays retains the legacy union behavior, and the estimate must match it.
- `INDIVIDUAL` with no users or `GROUP` with no org units/roles: reject; other populated arrays remain additive for legacy compatibility.
- Draft/published/archived courses, all program statuses, and empty programs: options and create-time validation use the same existing workspace-only eligibility rules.
- Multiple course/program rules with `AUTO_ENROLL`: preserve legacy `enrolledCount`, return the distinct audience count, and keep upserts transactional.
- Rules with inactive directly selected users: retain labels in list responses while excluding inactive users from matched/enrolled counts.

## Verification

- Extend `backend/test/admin-phase3.scenarios.cjs` and run `backend/test/admin-phase3.e2e-spec.ts` using its isolated PostgreSQL schema. Cover options for both types, permission checks, single and multi create, target validation, unique estimates, list shape/batch behavior, and delete.
- Run backend and frontend TypeScript checks, frontend lint, and the frontend production build with `NEXT_BUILD_DIR=.next-verify`.
- Confirm the isolated test schema is dropped. Remove only generated `.next-verify` output and restore only build-generated `frontend/tsconfig.json` changes.
