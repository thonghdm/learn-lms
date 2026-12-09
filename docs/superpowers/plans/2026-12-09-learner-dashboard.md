# Learner Learning Center Implementation Plan

> **For agentic workers:** This plan is executed natively in the current session; no commit is created.

**Goal:** Build the complete learner Learning Center dashboard at `/dashboard`,
including a batched PostgreSQL aggregate API, shared six-tab learner shell,
responsive 2-column card layout, and complete `vi`/`en`/`zh-TW` localization.

**Architecture:** Add a dedicated `LearnerModule` with one authenticated
`GET /learner/dashboard` response. Resolve the learner's organization/role
scope and all dashboard sections through fixed batch queries, then compose the
typed frontend from `LearningCenterShell` and focused card components.

**Tech Stack:** NestJS, Prisma/PostgreSQL, Next.js App Router, TypeScript,
existing Radix UI primitives, semantic theme tokens, `CourseCover`, and the
existing i18n/useLocale system.

**Spec:** `docs/superpowers/specs/2026-12-09-learner-dashboard-design.md` and
the pasted learner dashboard specification.

## Global Constraints

- Keep every learner query scoped to `default-academic` and the authenticated
  user; do not weaken `LegacyAccessInterceptor` or public course rules.
- Preserve UUID identifiers as frontend/backend `string` values.
- Use one aggregate API from the dashboard. No frontend per-course progress,
  homework or assessment requests and no query-in-loop in the aggregate service.
- Use `CourseAssignmentRule`/`LearningProgramCourse` as the source for
  mandatory learning; match direct users, roles and org-unit ancestors.
- Keep all new user-facing copy, aria labels, filters, statuses, date labels,
  loading/error/empty states and toasts typed and translated in `vi.ts`,
  `en.ts`, and `zh-TW.ts`.
- Reuse semantic classes and existing UI primitives for Light/Dark mode; do not
  introduce hard-coded light-only colors or nested page scroll containers.
- Preserve unrelated worktree changes and do not commit.

## Review Focus

- A learner with no org unit/roles still receives a valid dashboard and no
  mandatory courses.
- A program containing the same course as another rule is deduped, while the
  earliest due date and all relevant source groups remain correct.
- Org-unit matching includes the current unit and all ancestors without
  accidentally including sibling units.
- Homework excludes submitted/approved/failed items, includes returned items,
  and sorts returned before due-soon work.
- Assessment assignment matching respects direct, role and org-unit targets;
  published course links are included without duplicates; latest/best attempts
  produce correct statuses.
- Empty lists, long multilingual labels, narrow mobile widths, keyboard focus,
  Light/Dark mode and six-tab anchor behavior remain usable.
- Backend query shape remains batch-oriented and frontend network activity is a
  single dashboard request.

### Task 1: Add typed learner dashboard aggregate contract

**Files:**
- Create: `backend/src/learner/learner-dashboard.types.ts`
- Create: `frontend/types/learner-dashboard.ts`
- Modify: `frontend/lib/i18n/types.ts`
- Modify: `frontend/lib/i18n/locales/vi.ts`
- Modify: `frontend/lib/i18n/locales/en.ts`
- Modify: `frontend/lib/i18n/locales/zh-TW.ts`

**Interfaces:**
- Define the exact payload sections, item unions, multilingual JSON shape and
  typed dashboard message group.
- Keep API dates serializable and status literals explicit.

- [ ] Add reusable `MultiLangValue`-compatible types without creating numeric
  ids or untyped `any` escape hatches.
- [ ] Add translations for nav, greeting, date/time, KPI labels, filters,
  statuses, urgency, pagination, accessibility, empty/error/loading and card
  copy in all three locales.

### Task 2: Implement the batched learner dashboard service and route

**Files:**
- Create: `backend/src/learner/learner-dashboard.service.ts`
- Create: `backend/src/learner/learner-dashboard.controller.ts`
- Create: `backend/src/learner/learner.module.ts`
- Modify: `backend/src/app.module.ts`
- Reuse: `backend/src/admin/assignments/enrollment-targets.service.ts` logic
  only where it remains scoped and query-batched

**Interfaces:**
- `GET /learner/dashboard` with `JwtAuthGuard` returns the complete aggregate
  payload and no pagination query parameters.

- [ ] Load user scope, org-unit ancestors, role names and organization labels.
- [ ] Batch enrolled course/lesson/tag data and `VideoProgress`; derive study
  hours, completed lesson maps, course status and next lesson ids.
- [ ] Batch assignment rules/program expansion, match targets, group mandatory
  courses, dedupe by course id, compute due/overdue/due-soon and KPIs.
- [ ] Batch homework assignments/submissions/latest attempts and derive the
  pending list with returned-first ordering and maximum five rows.
- [ ] Batch assessment assignments, course links and attempts; derive
  published status/best score/pass score and maximum six rows.
- [ ] Batch top five tags and unread notification count.
- [ ] Compute today focus using the fixed priority and seven-day due-soon
  window. Return safe empty structures on empty learner data.
- [ ] Add focused service tests or deterministic helper tests for matching,
  dedupe, due states, status derivation and fixed-query composition.

### Task 3: Add frontend API adapter and learner shell

**Files:**
- Modify: `frontend/lib/api.ts`
- Create: `frontend/components/learner/LearningCenterShell.tsx`
- Create: `frontend/components/learner/LearnerDashboardView.tsx`
- Modify: `frontend/app/dashboard/page.tsx`
- Modify: `frontend/components/layout/main-nav.tsx`

**Interfaces:**
- `fetchLearnerDashboard(): Promise<LearnerDashboard>` uses the existing axios
  auth interceptor and makes exactly one request per dashboard load.
- `LearningCenterShell` owns the six learner destinations and badge.

- [ ] Replace demo dashboard fetches, AI coach/demo tracks and hardcoded English
  with the aggregate resource, localized loading/error/empty states and retry.
- [ ] Render localized greeting/date/time, today-focus urgency, four KPI cards,
  and 8/4 responsive content columns.
- [ ] Make nav destinations real routes/anchors: dashboard, course history,
  assessments, completed-course certificate area, `/courses`, and notification
  summary; ensure no learner tab points to a missing page.
- [ ] Preserve the global theme toggle, responsive mobile navigation and
  keyboard semantics.

### Task 4: Build focused dashboard cards

**Files:**
- Create: `frontend/components/learner/MandatoryCoursesCard.tsx`
- Create: `frontend/components/learner/CourseHistoryCard.tsx`
- Create: `frontend/components/learner/SkillDistributionCard.tsx`
- Create: `frontend/components/learner/LearnerAssessmentsCard.tsx`
- Create: `frontend/components/learner/PendingHomeworkCard.tsx`

- [ ] Mandatory card supports group/due modes, accordion groups, progress and
  six-item pagination.
- [ ] Course history reuses `CourseCover`, has all/in-progress/completed/
  not-started filters and five-item pagination.
- [ ] Skill distribution renders top five or localized empty state.
- [ ] Assessment card renders six items, status badges, score/due metadata and
  pagination.
- [ ] Homework card renders only when nonempty and links to
  `/courses/[courseId]#course-homework-heading`.
- [ ] Use semantic Light/Dark tokens, stable grid alignment, accessible labels
  and no user-facing literal text in TSX.

### Task 5: Verification and cleanup

**Files:**
- Modify only if verification exposes issues.

- [ ] Run `Push-Location backend; npx tsc --noEmit; Pop-Location`.
- [ ] Run `Push-Location frontend; npx tsc --noEmit; Pop-Location`.
- [ ] Run ESLint on every changed frontend file and report warnings/errors.
- [ ] Run isolated frontend build with `$env:NEXT_BUILD_DIR = '.next-verify'`,
  remove `frontend/.next-verify`, and restore any generated `tsconfig` change.
- [ ] Start/use the backend against PostgreSQL and call `GET /learner/dashboard`
  with a real learner token; verify the payload shape and empty/data cases.
- [ ] Inspect `git diff` and `git status`; do not commit.
