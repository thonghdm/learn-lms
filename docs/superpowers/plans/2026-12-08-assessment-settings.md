# Assessment Settings Tab Implementation Plan

> **For agentic workers:** This plan is executed natively in the current session; no commit is created.

**Goal:** Build the complete in-course assessment settings tab with isolated backend APIs, inline linking/creation/editing, ordering, and complete vi/en/zh-TW localization.

**Architecture:** Course builder owns course-scoped read/reorder APIs and validates `academicCourse`; assessment service keeps existing create/update/link/unlink APIs. The frontend composes one course-scoped resource with three placement sections, a multi-select picker modal, and the existing `AssessmentEditDrawer`.

**Tech Stack:** NestJS, Prisma/PostgreSQL, Next.js client components, TypeScript, Radix UI primitives, existing admin hooks and i18n.

**Spec:** `docs/superpowers/specs/2026-12-08-assessment-settings-design.md` and the pasted user specification.

## Global Constraints

- Keep `academicCourse` on every `/admin/courses/:id/assessment-links*` operation.
- Preserve `CourseAssessmentLink` placement values `PRE_COURSE`, `CHAPTER`, `POST_COURSE`.
- Use UUID ids as `string` in frontend types.
- Keep all user-facing TSX copy in `vi.ts`, `en.ts`, and `zh-TW.ts`.
- Support Light/Dark mode through existing semantic classes and avoid nested scrolling in the main tab.
- Do not run the normal frontend build; use `.next-verify` as requested.
- Do not commit.

## Review Focus

- A course with no chapters: render an actionable empty state and make no chapter link request; test in Task 3.
- A duplicate assessment at the same placement: picker disables it and backend still returns 409; test in Tasks 1 and 3.
- Reorder ids from another placement or incomplete ids: reject without partial updates; test in Task 1.
- Draft or zero-question assessment: show warning and preserve status/point metadata; test in Task 3.
- New assessment creation followed by auto-link failure: keep the drawer result visible and surface the API error; test in Task 3.

### Task 1: Course-scoped assessment link API

**Files:**
- Modify: `backend/src/admin/courses/course-builder.controller.ts`
- Modify: `backend/src/admin/courses/course-builder.service.ts`
- Modify: `backend/src/admin/courses/course-builder.dto.ts`
- Test: existing backend assessment verification path or focused service test if available

**Interfaces:**
- `GET /admin/courses/:id/assessment-links` returns `{ links, counts }` with assessment summary and grouped total points.
- `PUT /admin/courses/:id/assessment-links/reorder` accepts `{ placement, chapterId?: string | null, orderedLinkIds: string[] }` and returns `{ orderedLinkIds }`.

- [ ] Add DTO validation for placement, nullable chapterId, and non-empty unique ordered ids.
- [ ] Add controller routes with `quiz.view` and `quiz.update` permissions.
- [ ] Implement a course guard through `academicCourse`; fetch links ordered by placement/order/id and aggregate question points once with `groupBy`.
- [ ] Implement transactional reorder that validates all ids belong to the same course/placement/chapter before updating order.
- [ ] Preserve `chapterId = null` for pre/post placements and reject mismatched chapter ids.

### Task 2: Assessment link ordering consistency

**Files:**
- Modify: `backend/src/admin/assessments/assessments.service.ts`

**Interfaces:**
- Existing `addCourseLink` remains the link creation API; its generated order must be scoped to `{ courseId, placement, chapterId }`.

- [ ] Change the max-order aggregate to the target course placement group so newly linked items append in the visible group.
- [ ] Keep existing academic-course and duplicate-link checks intact.

### Task 3: Frontend course tab and picker

**Files:**
- Modify: `frontend/app/admin/courses/[id]/page.tsx`
- Modify: `frontend/components/admin/courses/builder/AssessmentsLinkTab.tsx`
- Create: `frontend/components/admin/courses/builder/CourseAssessmentPickerModal.tsx`
- Modify: `frontend/types/admin-assessments.ts`

**Interfaces:**
- `AssessmentsLinkTab({ course, onSaved }: { course: CourseBuilderDetail; onSaved?: () => void })`.
- `CourseAssessmentPickerModal({ open, courseId, placement, chapterId, chapterTitle?, linkedIds, onClose, onLinked, onCreateNew })`.

- [ ] Add course assessment link response types and pass `course` into the tab.
- [ ] Fetch the course-scoped payload once; group links by placement/chapter and derive count pills.
- [ ] Render the three ordered sections, chapter blocks, responsive cards, reorder controls, inline drawer opening, and unlink confirmation.
- [ ] Add local formatting for status, scheduled availability, scoring, question/time metadata, and warnings using `useLocale`.
- [ ] Implement picker search/status filtering, multi-select, same-position disabled state, create-new action, and batch POST linking with reload after success.
- [ ] On create-new drawer save, link the returned assessment id to the requested position; reload after link success.
- [ ] Use existing `ConfirmActionDialog`, `EnterpriseState`, `Button`, `Badge`, `Input`, and semantic classes; keep main tab free of nested scroll containers.

### Task 4: Reusable drawer creation callback

**Files:**
- Modify: `frontend/components/admin/assessments/AssessmentEditDrawer.tsx`

**Interfaces:**
- Add optional `onCreated?: (assessmentId: string) => void` without changing existing callers.

- [ ] Invoke `onCreated` when the basic form creates an assessment, then preserve current tab transition behavior.
- [ ] Keep `onSaved` behavior for existing callers and existing drawer tabs.

### Task 5: i18n and type completeness

**Files:**
- Modify: `frontend/lib/i18n/types.ts`
- Modify: `frontend/lib/i18n/locales/vi.ts`
- Modify: `frontend/lib/i18n/locales/en.ts`
- Modify: `frontend/lib/i18n/locales/zh-TW.ts`

- [ ] Add a typed `courseBuilder.assessmentSettings` message group covering headings, section copy, actions, statuses, metadata, warnings, picker, reorder, link/unlink, errors, and aria labels.
- [ ] Supply complete translations in all three locale files with matching function signatures.
- [ ] Remove any new hardcoded user-facing text from the TSX implementation.

### Task 6: Verification

**Files:**
- Modify only if verification exposes issues.

- [ ] Run `Push-Location backend; npx tsc --noEmit; Pop-Location`.
- [ ] Run `Push-Location frontend; npx tsc --noEmit; Pop-Location`.
- [ ] Run eslint on every added/modified frontend file.
- [ ] Run frontend build with `$env:NEXT_BUILD_DIR = '.next-verify'; pnpm --filter lets-learn-web-frontend build`; remove `frontend/.next-verify` and restore `frontend/tsconfig.json` if changed.
- [ ] Run live API checks for GET, PRE/CHAPTER/POST linking, reorder, and unlink against isolated PostgreSQL data when credentials/server are available.
- [ ] Inspect `git diff` and `git status`; report exact command results and any unverified live gap without committing.
