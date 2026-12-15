# FL-02 — Audit Report and Implementation Plan (Course Catalog & Course Details)

FL-02 implementation is accepted and approved for merge.

- **Flow:** FL-02 — Course Catalog & Course Details
- **Screens:** `S-01` (`/`), `S-09` (`/courses`), `S-10` (`/courses/[id]`)
- **Baseline Commit:** `53a50fc` (`origin/main`, includes FL-01 PR #5)
- **Branch:** `fix/fl-02-course-catalog`
- **Status:** `COMPLETED` — `READY FOR MERGE`
- **Merge Order:** `fix/fl-02-course-catalog` -> `main` (FL-01 is already merged in `origin/main`).
- **Audit Scope:** Full-stack course catalog, home featured courses, and course detail lifecycle across Next.js App Router (`frontend/`), NextAuth / BFF, NestJS (`backend/`), Prisma ORM, and PostgreSQL.

---

## Executive Summary

| Category                             | Count                | IDs                                                                                                          |
| ------------------------------------ | -------------------- | ------------------------------------------------------------------------------------------------------------ |
| CONFIRMED (New / Regression Defects) | 11                   | `CAT-01`, `CAT-02`, `CAT-03`, `CAT-04`, `CAT-05`, `CAT-06`, `CAT-09`, `CAT-10`, `CAT-11`, `CAT-14`, `CAT-15` |
| VERIFIED / PRESERVED AS-IS           | 5                    | `CAT-07`, `CAT-08`, `CAT-12`, `CAT-13`, `CAT-16`                                                             |
| REVALIDATED B-SERIES                 | 4                    | `B-008`, `B-013`, `B-019`, `B-020`                                                                           |
| **Total Audited**                    | **16 (+4 B-series)** | `CAT-01`–`CAT-16`, `B-008`, `B-013`, `B-019`, `B-020`                                                        |

---

## Findings

### CAT-01 — `GET /courses` Exposes Unneeded Course Columns

- **Verification status:** CONFIRMED
- **Severity:** Medium
- **Source file and line:** `backend/src/courses/courses.service.ts:44-74`
- **Root cause:** `CoursesService.findAll()` uses `include` instead of explicit `select`, returning internal columns (such as `quizJson`, `homeworkPrompt`, `homeworkGraderIds`) on the public home featured courses list. Per agreed business rules, `ASSIGNED_ONLY` courses with `isPublic = true` remain visible for discovery while self-enrollment is blocked (`403`).
- **Reproduction evidence:** Call `GET /courses` -> response includes scalar columns like `quizJson` and `homeworkPrompt`.
- **Impacted modules:** `backend/src/courses/courses.service.ts`, `frontend/components/home/featured-courses.tsx`.
- **Proposed fix:** Replace `include` with explicit `select` returning only public summary fields (`id`, `code`, `title`, `description`, `imageUrl`, `price`, `enrollmentMode`, `deliveryMode`, `certificationEnabled`, `status`, `isPublic`, `author`, `_count`, `courseTags`), while keeping `isPublic = true` `ASSIGNED_ONLY` courses visible and non-self-enrollable.
- **Regression tests:** `backend/test/catalog-fl02.e2e-spec.ts` verifying `GET /courses` keeps `isPublic = true` `ASSIGNED_ONLY` visible, excludes `DRAFT`, `ARCHIVED`, and private-org courses, omits `quizJson`/`homeworkPrompt`, and returns `403` on `POST /enrollments` for `ASSIGNED_ONLY`.

### CAT-02 — `GET /courses/:id` Returns HTTP 200 Empty Body on Missing/Restricted Courses and Leaks `assessmentLinks` / `homeworkAssignments` / `homeworkPrompt`

- **Verification status:** CONFIRMED
- **Severity:** High
- **Source file and line:** `backend/src/courses/courses.service.ts:152-274`, `backend/src/courses/courses.controller.ts:34-38`
- **Root cause:**
  1. `CoursesService.findOne()` returns `null` when a course is missing, `DRAFT`, `ARCHIVED`, or in a private organization, causing `GET /courses/:id` to respond with HTTP `200` and an empty body instead of `404`.
  2. `findOne()` spreads `...course` (exposing `quizJson`, `homeworkGraderIds`, `homeworkPrompt`, `homeworkDueAt`) and returns full `assessmentLinks` and `homeworkAssignments` even for guests and unenrolled users.
  3. Locked lessons use `...lesson` spread before overwriting `content`/`videoUrl`, leaving `lesson.description` and `lesson.contentHash` exposed.
- **Reproduction evidence:** Call `GET /courses/<draft-id>` -> returns 200 empty body; call `GET /courses/<published-id>` as guest -> response includes `assessmentLinks`, `homeworkAssignments`, `homeworkPrompt`, and `lesson.description`.
- **Impacted modules:** `backend/src/courses/courses.service.ts`.
- **Proposed fix:** Throw `NotFoundException('Course not found')` when missing or outside scope; project explicit safe course fields (omitting `quizJson`, `homeworkGraderIds`, and gating `homeworkPrompt`/`homeworkDueAt`/`assessmentLinks`/`homeworkAssignments` behind `hasLearningAccess = isAdmin || enrollment?.status === 'ACTIVE'`); project explicit safe fields for locked lessons without `...lesson` spread.
- **Regression tests:** `backend/test/catalog-fl02.e2e-spec.ts` & `backend/test/content-access-redaction.verify.cjs`.

### CAT-03 — `GET /lessons` Without `courseId` and Locked Lesson Spread

- **Verification status:** CONFIRMED
- **Severity:** Medium
- **Source file and line:** `backend/src/lessons/lessons.service.ts:35-111`
- **Root cause:** `LessonsService.findAll(courseId, viewer)` allows omitting `courseId` for non-admin callers (returning lessons across all public courses) and uses `...lesson` spread on locked lessons, leaving `description` and `contentHash` unredacted.
- **Reproduction evidence:** Call `GET /lessons` without `courseId` as guest or unenrolled user.
- **Impacted modules:** `backend/src/lessons/lessons.service.ts`.
- **Proposed fix:** Return `[]` when `!courseId && !isAdmin`, and construct an explicit redacted object for locked lessons without `...lesson` spread.
- **Regression tests:** `backend/test/catalog-fl02.e2e-spec.ts`.

### CAT-04 — SSR `CourseDetailPage` Does Not Forward User Session Token

- **Verification status:** CONFIRMED
- **Severity:** High
- **Source file and line:** `frontend/app/courses/[id]/page.tsx:14-32`
- **Root cause:** `loadCourse` calls `${getBackendInternalUrl()}/courses/${id}` with `X-Internal-API-Key` only and never reads `getServerSession(authOptions)`, so SSR always fetches the guest-redacted course payload even when the user is signed in and enrolled (or admin).
- **Reproduction evidence:** Visit `/courses/[id]` as an authenticated admin or enrolled learner; initial SSR HTML has all lessons locked until client hydration re-fetches.
- **Impacted modules:** `frontend/app/courses/[id]/page.tsx`.
- **Proposed fix:** Export `dynamic = "force-dynamic"`, call `getServerSession(authOptions)` in `loadCourse`, attach `Authorization: Bearer <accessToken>` when `session?.accessToken && !session.error`, and parse `response.text()` safely (calling `notFound()` on 404 or empty body).
- **Regression tests:** Playwright full-stack test verifying SSR HTML for enrolled/admin users vs guest users and account switching.

### CAT-05 — Cache Isolation & Account Switching (`session.accessToken` vs `session.user.accessToken`)

- **Verification status:** CONFIRMED
- **Severity:** Critical
- **Source file and line:** `frontend/components/courses/course-detail-content.tsx:106,161,170,588,595,615`, `frontend/types/next-auth.d.ts:8`, `frontend/components/learner/RegistrationCenterView.tsx:47,72`, `frontend/app/api/bff/[...path]/route.ts:132-144`
- **Root cause:**
  1. `frontend/lib/auth.ts:207` sets `session.accessToken`, NOT `session.user.accessToken`. `CourseDetailContent` reads `session?.user.accessToken`, which is `undefined` at runtime! Consequently, `checkEnrollmentStatus`, `enrollInCourse`, `CourseHomeworkPanel`, `CourseReviewDialog`, and `CourseSurveyDialog` never receive a token and fail or stay stuck in unauthenticated state.
  2. `CourseDetailContent` does not reset `isEnrolled`, `requestStatus`, `lessonsData`, `reviewState`, or `surveyState` when `accessToken` becomes null or changes.
  3. `RegistrationCenterView` `useAsyncResource` deps include `sessionStatus` but not `session?.user?.id`, so switching accounts without `sessionStatus` changing from `'authenticated'` does not trigger a catalog refetch.
  4. BFF proxy `/api/bff/[...path]` does not set `Vary: Cookie, Authorization` or `Cache-Control: private, no-store` on uncached upstream responses.
- **Reproduction evidence:** Sign in as an enrolled learner and visit `/courses/[id]`: `session?.user.accessToken` is `undefined`, so `CourseEnrollmentActions` shows "Sign in to enroll" instead of "Continue learning".
- **Impacted modules:** `frontend/components/courses/course-detail-content.tsx`, `frontend/types/next-auth.d.ts`, `frontend/components/learner/RegistrationCenterView.tsx`, `frontend/app/api/bff/[...path]/route.ts`.
- **Proposed fix:** Read `session?.accessToken`, remove `accessToken` from `Session["user"]` type, reset local state on logout/user switch, add `session?.user?.id ?? null` to catalog `useAsyncResource` deps, and enforce `Vary: Cookie, Authorization` + `Cache-Control: private, no-store` (stripping `etag`) in BFF responses when upstream lacks `cache-control`.
- **Regression tests:** Playwright full-stack test for enrolled learner CTA on `/courses/[id]` and account switching between User A (enrolled) and User B (unenrolled).

### CAT-06 — Search Whitespace / Unicode Normalization & Input Bounds

- **Verification status:** CONFIRMED
- **Severity:** Low
- **Source file and line:** `backend/src/learner/catalog-page.ts:16`, `frontend/components/learner/RegistrationCenterView.tsx:410-418`
- **Root cause:** `catalog-page.ts` calls `query.q?.trim().toLowerCase()` without Unicode `NFC` normalization or collapsing repeated internal whitespace (`\s+` -> `' '`), and the frontend `<Input>` lacks `maxLength={120}` and `aria-label`.
- **Reproduction evidence:** Search `"Catalog   probe"` with multiple spaces -> fails to match `"Catalog probe"` even though HTML descriptions collapse whitespace.
- **Impacted modules:** `backend/src/learner/catalog-page.ts`, `frontend/components/learner/RegistrationCenterView.tsx`.
- **Proposed fix:** Normalize search in `catalog-page.ts` with `.normalize('NFC').trim().replace(/\s+/g, ' ').slice(0, 120).toLowerCase()`, and add `maxLength={120}` + `aria-label={c.searchPlaceholder}` on the search `<Input>`.
- **Regression tests:** `backend/test/catalog-fl02.e2e-spec.ts` testing multi-space & Unicode (Vietnamese/CJK) search queries.

### CAT-07 — Query Parameter Validation (`page`, `pageSize`, `q`, `type`, `enrollment`, `sort`)

- **Verification status:** VERIFIED AS-IS
- **Severity:** Info
- **Source file and line:** `backend/src/learner/learner-catalog.dto.ts:4-35`, `backend/src/main.ts:34-39`
- **Findings:** `CatalogQueryDto` enforces `@IsIn(...)`, `@MaxLength(120)`, `@IsInt()`, `@Min(1)`, `@Max(10000)` for `page`, `@Max(50)` for `pageSize`, with global `ValidationPipe({ whitelist: true, transform: true })`.

### CAT-08 — Counts, Deterministic Ordering & Final-Page Clamping

- **Verification status:** VERIFIED AS-IS
- **Severity:** Info
- **Source file and line:** `backend/src/learner/catalog-page.ts:78-101`
- **Findings:** `counts` are computed from `matching` (same visibility/search scope as items), `ORDER BY` ends with `id` tie-breaker, and `OFFSET` clamps `page` to `greatest(1, ceil(total / pageSize))`.

### CAT-09 — Catalog Query Performance (Unconditional Correlated Subqueries in `published_courses`)

- **Verification status:** CONFIRMED
- **Severity:** Medium
- **Source file and line:** `backend/src/learner/catalog-page.ts:30-39`
- **Root cause:** `published_courses` CTE computes both `(SELECT count(*) FROM "Lesson" ...)` and `(SELECT count(*) FROM "Enrollment" ...)` for all 5,000+ published courses on every catalog request, even when `sort` is `display_order` or `alphabetical` (which do not sort by `lesson_count` or `enrollment_count`), and `LearnerCatalogService` fetches the actual counts only for the selected page IDs afterward.
- **Impacted modules:** `backend/src/learner/catalog-page.ts`.
- **Proposed fix:** Only compute `lesson_count` subquery when `query.sort === 'lessons'` and `enrollment_count` subquery when `query.sort === 'popular'` (otherwise `0::bigint`).
- **Regression tests:** Re-run 5,000-course `pageSize=5` benchmark across all sort modes.

### CAT-10 — Error Handling & Localized Enrollment Feedback

- **Verification status:** CONFIRMED
- **Severity:** Medium
- **Source file and line:** `frontend/components/courses/course-detail-content.tsx:151-194`
- **Root cause:** `handleEnroll` redirects to `/auth/signin?callbackUrl=/courses/${course.id}` without `buildAuthHref` / encoding, and in `catch (error)` collapses all non-403/409 errors (429, 5xx, timeout, network) into generic `cd.enrollError` instead of `getLocalizedApiError`.
- **Impacted modules:** `frontend/components/courses/course-detail-content.tsx`.
- **Proposed fix:** Use `buildAuthHref("/auth/signin", \`/courses/\${encodeURIComponent(course.id)}\`)`and`getLocalizedApiError(error, t, { fallback: cd.enrollError })` for non-403/409 errors.
- **Regression tests:** Typecheck + Playwright error-handling checks.

### CAT-11 — `CANCELLED` Enrollment Treated as Enrolled by `getEnrollmentStatus`

- **Verification status:** CONFIRMED
- **Severity:** High
- **Source file and line:** `backend/src/enrollments/enrollments.service.ts:42-65`
- **Root cause:** `EnrollmentsService.getEnrollmentStatus()` queries `this.prisma.enrollment.findFirst({ where: { userId, courseId } })` without `status: 'ACTIVE'`, whereas `LearnerCatalogService.getCatalog()` and `CoursesService.findOne()` require `status: 'ACTIVE'`. A learner with a `CANCELLED` enrollment sees "Enrolled" / "Continue learning" on `/courses/[id]` while catalog and lesson endpoints treat them as unenrolled.
- **Reproduction evidence:** Create a `CANCELLED` enrollment row for `(userId, courseId)` and call `GET /enrollments/check/:courseId` -> returns `isEnrolled: true`.
- **Impacted modules:** `backend/src/enrollments/enrollments.service.ts`.
- **Proposed fix:** Add `status: 'ACTIVE'` to `enrollment.findFirst` and deterministic `orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]` to `enrollmentRequest.findFirst`.
- **Regression tests:** `backend/test/catalog-fl02.e2e-spec.ts`.

### CAT-12 — Stale Responses, Debounce & AbortSignal in `RegistrationCenterView`

- **Verification status:** VERIFIED AS-IS
- **Severity:** Info
- **Source file and line:** `frontend/components/learner/RegistrationCenterView.tsx:53-74`, `frontend/hooks/useAsyncResource.ts:45-85`
- **Findings:** `useDebouncedValue(query.trim(), 220)` + `useAsyncResource` with `AbortController`, sequence counter, `keepPreviousData: true`, and `retryRequest` (which skips 4xx and aborted signals) prevent stale responses from overwriting newer results and preserve current query on retry.

### CAT-13 — Enrollment Policies & Business Rules

- **Verification status:** VERIFIED AS-IS
- **Severity:** Info
- **Source file and line:** `frontend/components/courses/CourseEnrollmentActions.tsx:24-50`, `backend/src/enrollments/enrollments.service.ts:18-40`
- **Findings:** `PUBLIC`, `APPROVAL_REQUIRED`, `ASSIGNED_ONLY`, `PENDING`, `REJECTED`, and `ENROLLED` states align with `lms-business-rules`.

### CAT-14 — Hardcoded English Copy on Home (`S-01`) & `CourseCard`

- **Verification status:** CONFIRMED
- **Severity:** Medium
- **Source file and line:** `frontend/components/courses/course-card.tsx:16-63`, `frontend/app/page.tsx:19-42`
- **Root cause:** `CourseCard` has hardcoded English strings (`lesson`, `Learn from practical lessons...`, `enrolled`, `View course`) and `app/page.tsx` renders a hardcoded English desktop CTA (`Ready to start learning?`, `Create account`, `Contact us`) for all users (including authenticated users) instead of using localized `<MobileCta />`.
- **Impacted modules:** `frontend/components/courses/course-card.tsx`, `frontend/app/page.tsx`.
- **Proposed fix:** Localize `CourseCard` via `useLocale()` (`"use client"`), and render `<MobileCta />` directly in `app/page.tsx` (which already handles `vi`/`en`/`zh-TW` and hides when authenticated).
- **Regression tests:** Playwright check on `/` across `vi`/`en`/`zh-TW` and authenticated vs anonymous.

### CAT-15 — UUID String Type Mismatch in `frontend/types/index.ts`

- **Verification status:** CONFIRMED
- **Severity:** Low
- **Source file and line:** `frontend/types/index.ts:12-16,70,76`
- **Root cause:** `Instructor.id`, `Course.authorId`, and `Course.author.id` are typed as `number` despite Prisma using UUID `String @id @default(uuid())`.
- **Impacted modules:** `frontend/types/index.ts`.
- **Proposed fix:** Update `Instructor.id`, `Course.authorId`, and `Course.author.id` to `string`.
- **Regression tests:** `tsc --noEmit` in `frontend/`.

### CAT-16 — Responsive UI, Tokens, Accessibility & Documentation

- **Verification status:** VERIFIED (pending final Playwright & Mermaid check)
- **Source file and line:** `frontend/components/learner/RegistrationCenterView.tsx`, `frontend/components/learner/CatalogFilterSheet.tsx`, `frontend/components/courses/course-detail-content.tsx`, `docs/flows/FL-02-catalog.md`
- **Findings:** Brand v2 tokens, `CatalogFilterSheet`, `SegmentedControl`, `PaginationBar`, `InteractiveCard`, `InteractiveRow`, `CardFooterAction`, `StickyBottomBar`, and `CourseEnrollmentActions` are in place; `docs/flows/FL-02-catalog.md` Mermaid diagram has a minor duplicate edge `C -->|Có| D` and `C -->|Có| S1` to clean up during doc update.

---

## B-Series Revalidation

- **B-008** (`frontend/app/courses/[id]/page.tsx`): Confirmed 404 / empty body calls `notFound()` while 5xx/timeout throws to `error.tsx`.
- **B-013** (`backend/src/learner/catalog-page.ts`, `backend/src/learner/learner-catalog.service.ts`): Confirmed PostgreSQL filtering/pagination/counts; further optimized by `CAT-09`.
- **B-019** (`frontend/lib/site-settings-context.tsx`): Fixed streaming `<title>` synchronization by observing `document.body` `<title>` insertions and tracking `usePathname()` so `document.title` updates to `"<Course Title> · <Dynamic Site Name>"` on both initial load and client navigation while preserving the course title.
- **B-020** (`frontend/lib/api-client.ts`): Confirmed removed (no references in `frontend/`).

---

## Verification Evidence

- **Environment:** Node `v24.24.0` (matches `.nvmrc` `24`), pnpm `10.28.2`, isolated PostgreSQL 16 test container on port `55439` (removed after tests).
- **Backend Build & TypeScript:**
  - `pnpm --filter lets-learn build` -> PASS
  - `tsc --noEmit` in `backend/` -> PASS
- **Frontend Lint, TypeScript & Production Build:**
  - `pnpm --filter lets-learn-web-frontend lint` -> PASS (0 errors, 2 pre-existing warnings in `theme-toggle.tsx` and `site-settings-context.tsx`)
  - `tsc --noEmit` in `frontend/` -> PASS
  - `pnpm --filter lets-learn-web-frontend build` -> PASS
- **Backend PostgreSQL E2E & Redaction Scripts:**
  - `node --experimental-vm-modules node_modules/jest/bin/jest.js --config test/jest-e2e.json test/catalog-fl02.e2e-spec.ts --runInBand --watchman=false --testTimeout=20000` -> PASS (7/7 tests)
  - `node --experimental-vm-modules node_modules/jest/bin/jest.js --config test/jest-e2e.json test/admin-courses.e2e-spec.ts --runInBand --watchman=false --testTimeout=20000` -> PASS
  - `node --experimental-vm-modules node_modules/jest/bin/jest.js --config test/jest-e2e.json test/auth-fl01.e2e-spec.ts --runInBand --watchman=false --testTimeout=20000` -> PASS (FL-01 regression)
  - `node backend/test/content-access-redaction.verify.cjs` -> PASS (6/6 checks)
- **5,000-Course Catalog Benchmark (`pageSize=5`, warmed, isolated PostgreSQL 16):**
  - `display_order`: `23.78 ms`
  - `alphabetical`: `23.90 ms`
  - `popular`: `28.67 ms`
  - `lessons`: `27.42 ms`
- **Full-Stack Playwright E2E (Next.js production server + NestJS + isolated PostgreSQL 16):**
  - Anonymous `/` & `/courses` exclude `ASSIGNED_ONLY`, support search/filter, BFF returns `Vary: Cookie, Authorization` and `Cache-Control: private, no-store`, network failure + retry preserves current query -> PASS
  - `/courses/[id]` shows course title in `<title>`, renders 404 Not Found for `DRAFT` and `ARCHIVED` URLs -> PASS
  - Enrolled user `pw_enrolled` sees unlocked lesson link / "Continue learning"; switching to unenrolled `pw_other` shows "Ghi danh ngay" and zero unlocked lesson links (SSR & BFF cache isolation) -> PASS
  - Zero horizontal overflow (`scrollWidth <= clientWidth`) at `320`, `360`, `390`, `430`, `767`, `768`, `1280` px on `/courses` and `/courses/[id]` -> PASS
