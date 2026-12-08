# Learning program management design

## Intent

Make `/admin`'s learning-program list and editor practical for programs with dozens of courses. Administrators need to search and compare programs, maintain their course order and configuration, and control learner-facing ordering without loading course-builder data unnecessarily.

## Goals

- Add backward-compatible program configuration for staged mode, elective threshold, pinning, and learner order.
- Keep all program and course operations within the `default-academic` workspace.
- Make program search include course titles and return status counts and per-program course summaries.
- Add light course options, pin, reorder, and duplicate APIs with existing RBAC and transaction patterns.
- Redesign the admin list and editor for large course collections, using existing sortable, expand-toggle, media-picker, and Radix patterns.
- Localize all UI strings in Vietnamese, English, and Traditional Chinese; retain semantic light/dark styling.

## Non-goals

- Do not add content-language selectors or fields to the database.
- Do not implement learner-facing staged unlock/completion behavior in this change. The repository currently has no learner-facing learning-program API or UI; `staged` and `electiveCreditsRequired` will be persisted and editable as admin configuration only.
- Do not change unrelated course lifecycle, assignment, or enrollment behavior.
- Do not render every course in the list table or add a raw vertical-scroll treatment.

## Constraints

- Use a forward-only Prisma migration and preserve existing programs through defaults.
- Preserve `CourseStatus`, `CourseEnrollmentMode`, current pagination response compatibility, and `default-academic` isolation.
- Validate course IDs and certificate-template references server-side; keep writes inside the existing RBAC mutation transaction.
- Keep UI copy out of `.tsx` and provide complete typed translations in all three locale files.
- Reuse existing primitives and avoid new dependencies.

## Approaches

1. **Extend the existing program service and admin surfaces (selected).** Add fields and routes to the current Prisma model, controller, and service; adapt the current list/form/picker and add a focused learner-order modal. Reuse existing transactions, permission decorators, API hooks, sorting, expansion, media, and locale conventions.
2. **Replace the program module with a new subsystem.** This would duplicate current service and UI patterns without a need for a new domain boundary.
3. **Implement list behavior in the frontend only.** This would retain heavy course loading, fail to provide database-backed relation search/counts, and cannot safely implement pinning, ordering, or duplication.

The existing architecture and requested contracts make approach 1 the smallest coherent fit.

## Design

### Persistence and API

- Add `staged Boolean @default(false)`, `electiveCreditsRequired Int @default(0)`, `pinned Boolean @default(false)`, and `learnerOrder Int @default(0)` to `LearningProgram`; add the `[pinned, learnerOrder, updatedAt]` index.
- Extend program DTO validation with `electiveCreditsRequired` in the range 0–500 and validate a non-null `certificateTemplateId` against the database before saving.
- Build list predicates from search and status. Search title, code, or a related course title. Return status counts for all programs matching the search (independent of the selected status filter), and pagination totals scoped to the selected status and search. Sort by pinned descending, learner order ascending, updated time descending, then ID ascending.
- Return each program's `requiredCount`, `electiveCount`, `totalCourses`, and reduced ordered course rows containing `courseId`, `order`, `isRequired`, and `course: { id, title, status }`. Keep page size capped at 100.
- Add `GET /admin/programs/course-options` with `course:view`; select only default-academic courses' `id`, `code`, `title`, `status`, and tag identifiers/names. Cache the resolved options and in-flight request in the frontend module so opening the picker does not refetch.
- Add `PATCH /admin/programs/:id/pin` with `course:update`, accepting the desired `pinned` boolean; add `PATCH /admin/programs/reorder` with `course:update`, validating the supplied IDs and assigning zero-based `learnerOrder` values in one transaction.
- Add `POST /admin/programs/:id/duplicate` with `course:create`. Copy title, descriptive/cover fields, enrollment mode, certificate template, staged/elective settings, pin state, and ordered course links including `isRequired`; create a `DRAFT` with a null code and `learnerOrder = 0`. The administrator can then assign a unique code such as G2.
- The learner-order modal includes every program, independent of list filters or pagination. It fetches all pages in batches up to 100. Reorder validates that the unique submitted IDs exactly cover the current program set before assigning zero-based positions, so omitted or stale rows cannot silently retain conflicting order.
- Keep static controller routes (`course-options`, `reorder`) ahead of parameterized routes.

### Admin interface

- Replace the current program table's course dump with three searchable status cards, a course-aware search field, an optional clear-filter action, a learner-order button, and a create action.
- Render a compact program row with cover, title/code, pin/certificate indicators, course counts, staged-mode indicator, enrollment mode, status, update date, and consistent pin/duplicate/edit/delete actions.
- Expand rows with at most 12 ordered course cards and a localized “show more” action; do not make a long course list overflow the table cell.
- Use a modal for learner ordering with `AdminSortableList`; save all ordered IDs through the reorder endpoint.
- Reshape the form as a fixed header/footer with a smooth scrollable body. Use `CompactMediaPicker`, status/enrollment controls, staged and certificate switches, and lazy-load active certificate templates with the default template identified.
- Replace the picker data source with cached course options. Show a searchable/status/tag-filtered available list capped at 30 visible rows and a sortable selected list with required/elective toggles and a 0–500 elective threshold.
- Always show the compact elective-threshold field; changing staged mode does not clear or alter it. The threshold is stored configuration in this admin-only scope.
- “Show more” reveals the remaining ordered courses in the expanded row itself, without a nested vertical scrollbar.
- Add all new visible labels, descriptions, errors, badges, and actions to `ProgramsMessages` and each locale dictionary. Use semantic light/dark styles and accessible controls.

### Implementation calls

- `CertificateTemplate` has no organization-scope field in the current schema. Validate that a non-null ID exists; the picker offers only active templates and marks the default template.
- Keep staged/elective values independent in storage. No learner gating or completion semantics are changed until learner-facing program routes are in scope.
- The duplicate keeps the source title and pin setting, but clears the unique code and resets publication status and learner order as described above.

## Review focus

- Search by a course title while a status filter is active: course-title matches appear and status counts remain search-scoped.
- Programs containing no courses or only elective courses: all three course-count values remain consistent.
- A duplicate of a uniquely coded, pinned/staged program: the duplicate has a null code, `DRAFT` status, copied settings and ordered required/elective links, and learner order zero.
- Reorder input with duplicate or nonexistent IDs: reject it without partially updating order values.
- A course or certificate template outside the expected scope, or a nonexistent template: reject or exclude it without leaking private workspace data.

## Verification

- Extend `backend/test/admin-phase3.scenarios.cjs` to cover the new routes, validation, relation search/counts, reduced response shape, and default-academic isolation using the existing isolated PostgreSQL scenario harness.
- Run backend and frontend TypeScript checks, frontend lint, and the production build with the isolated `.next-verify` output directory requested.
- Review the migration and confirm existing program rows receive defaults without data loss.
