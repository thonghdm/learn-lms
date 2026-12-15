# FL-12 — Comprehensive Audit & Implementation Plan: Course Reviews, Survey Responses, Reporting and Anonymity

- **Flow:** [FL-12 — Đánh giá khóa và trả lời khảo sát](flows/FL-12-feedback.md)
- **Baseline:** `b8cb961e34e3ce9a0976891507cc13655e6a205a` (`fix/fl-11-external-certificates`)
- **Branch:** `fix/fl-12-course-review-survey`
- **Merge order:** `FL-02 → FL-03 → FL-04 → FL-05 → FL-06 → FL-07 → FL-08 → FL-09 → FL-10 → FL-11 → FL-12`
- **Status:** `NEEDS BUSINESS APPROVAL` (code fixes & verification completed; policy decisions `D12-01`–`D12-04` pending business sign-off)

---

## 1. Executive Summary & Findings

| ID | Severity | Status | Classification | SRV IDs | Summary |
| --- | --- | --- | --- | --- | --- |
| `F12-01` | 🔴 High | Fixed | `CONFIRMED` | SRV-10, SRV-14 | `satisfaction` report & CSV leaked `orgUnitName` on anonymous rows and allowed `q.search` to match hidden PII (`username`, `email`, `employeeCode`, `firstName`, `lastName`) on anonymous users in `satisfactionRows` |
| `F12-02` | 🟠 High | Fixed | `CONFIRMED` | SRV-06, SRV-07, SRV-15 | `TemplatesService.remove('survey', id)` did not check `CourseSurveyResponse` or `CourseReview` references; `ON DELETE CASCADE` could silently destroy historical responses |
| `F12-03` | 🟠 High | Fixed | `CONFIRMED` | SRV-07, SRV-12, SRV-13 | `getAdminCourseSurveyReport` aggregated `questionStats` across all `CourseSurveyResponse` rows for the course without filtering by `surveyTemplateId` or matching `question.type`, mixing incompatible historical template versions |
| `F12-04` | 🟠 High | Fixed | `CONFIRMED` | SRV-05, SRV-07, SRV-09 | `upsertLearnerSurveyResponse` silently ignored unknown/stale `questionId`s, lacked `surveyTemplateId` stale-form conflict detection, and lacked transactional advisory locks (`course-review`, `course-survey`, `survey-template`) |
| `F12-05` | 🟡 Medium | Fixed | `CONFIRMED` | SRV-02, SRV-04, SRV-06 | `UpsertCourseReviewDto` `@Type(() => Number)` coerced booleans (`true`/`false`) to `1`/`0`; `upsertLearnerReview` allowed deactivated (`INACTIVE_USER`) learners to edit existing reviews; `validateSurveyQuestions` allowed choice questions without `options`; `AdminService` allowed attaching `ARCHIVED` survey templates to courses |
| `F12-06` | 🟡 Medium | Fixed | `CONFIRMED` | SRV-14, SRV-16, SRV-17, SRV-18 | Missing `Cache-Control: private, no-store` on satisfaction CSV endpoints; frontend dialogs lacked `Escape`/outside-click lock during submission, uncertain-timeout `ambiguousOutcome` recovery, and `SURVEY_TEMPLATE_CHANGED` refresh; admin/team pagination only checked `loading` instead of `loading || isRefreshing`; `CourseSurveyTab` option labels risked mobile horizontal overflow |
| `F12-07` | 🔵 Info | Open | `NEEDS BUSINESS DECISION` | SRV-10, SRV-11 | Anonymous cohort/small-cell suppression, OrgUnit scoping for `/admin/courses/:id/reviews` & `/admin/overview/reports/satisfaction`, and immutable template versioning (`D12-01`–`D12-04`) |
| `F12-08` | 🟢 Low | Verified | `VERIFIED AS-IS` | SRV-01, SRV-03, SRV-04, SRV-14 | JWT + `AuthSession` + `default-academic` isolation (`404` on private-org courses), optional survey non-blocking for completion/certificates, React text escaping (no `dangerouslySetInnerHTML`), and `csvCell` formula neutralization |

---

## 2. Detailed Findings

### `F12-01` — Anonymous `orgUnitName` & PII Search Leak in Satisfaction Report / CSV
- **Severity:** 🔴 High · **Classification:** `CONFIRMED` · **SRV:** SRV-10, SRV-14
- **Files:** `backend/src/admin/overview/report-data.service.ts:293-322`, `backend/src/admin/overview/report-data.service.ts:438-566`
- **Root Cause:** `satisfactionPage` returned `org_unit_name AS "orgUnitName"` unconditionally even when `anonymous = true`. `satisfactionRows` (used by CSV export) also passed `q.search` into `this.users(q, scope)` before redacting fields, allowing an attacker/admin to search by a specific user's `email`, `username`, or `employeeCode` and confirm their anonymous rating/comment in the CSV output, and also set `orgUnitName` unconditionally. `satisfactionCte` also cast `(a.value->>'value')::int` without regex validation and used `s."createdAt"` instead of `s."updatedAt"` for survey-only rows.
- **Actual vs Expected:** Previously, anonymous rows exposed `orgUnitName` and matched PII `search` queries in CSV exports. Expected: `orgUnitName` must be `null` when `anonymous = true`, and `search` must only match PII fields on non-anonymous rows (plus `courseTitle` on all rows).
- **Implemented Fix:**
  - `satisfactionPage`: `CASE WHEN anonymous THEN NULL ELSE org_unit_name END AS "orgUnitName"`.
  - `satisfactionCte`: guarded `::int` cast with `~ '^-?[0-9]+$'` and used `s."updatedAt"`.
  - `satisfactionRows`: called `this.users({ ...q, search: undefined }, scope)`, set `orgUnitName: anonymous ? null : (user.orgUnit?.nameI18n ?? null)`, used `s.updatedAt`, and filtered `search` in memory using `searchFields` (`[course.title]` when anonymous; user PII + `course.title` when non-anonymous).
- **Verification:** `backend/test/fl12-review-survey.verify.cjs` (PASS on real PostgreSQL: anonymous `orgUnitName === null` in JSON & CSV, searching anonymous email returns 0 rows in JSON & CSV, searching `courseTitle` returns rows with PII/orgUnit redacted).
- **Remaining Limitations:** Free-text `comment` or `TEXT` survey answers may still contain voluntarily typed PII; timestamps (`updatedAt`) and `courseId` remain visible.

### `F12-02` — Survey Template Deletion Could Cascade-Destroy Historical Responses
- **Severity:** 🟠 High · **Classification:** `CONFIRMED` · **SRV:** SRV-06, SRV-07, SRV-15
- **Files:** `backend/src/admin/certificates/templates.service.ts:146-169`, `backend/prisma/schema.prisma:1224`
- **Root Cause:** `CourseSurveyResponse.surveyTemplate` has `onDelete: Cascade`. `TemplatesService.remove('survey', id)` only checked `db.course.count({ where: { surveyTemplateId: id } })` and did not check `CourseSurveyResponse` or `CourseReview` counts. Unlinking a template from a course and deleting it would cascade-delete all historical `CourseSurveyResponse` records.
- **Implemented Fix:** Added `lockTransactionKey(db, 'survey-template', id)` in `update`, `archive`, and `remove` for `kind === 'survey'`, and blocked `remove('survey', id)` with `409 ConflictException` when `courseSurveyResponse.count > 0 || courseReview.count > 0`.
- **Verification:** `backend/test/fl12-review-survey.verify.cjs` (PASS: `templates.remove('survey', tpl1.id)` throws `409` after unlinking `tpl1` from course, preserving both historical responses).

### `F12-03` — Cross-Version & Cross-Type Contamination in `questionStats`
- **Severity:** 🟠 High · **Classification:** `CONFIRMED` · **SRV:** SRV-07, SRV-12, SRV-13
- **Files:** `backend/src/learner/course-survey.service.ts:438-574`
- **Root Cause:** `getAdminCourseSurveyReport` iterated over all `CourseSurveyResponse` rows for `courseId` regardless of `surveyTemplateId` and matched solely by `a.questionId === q.id` without checking `a.type === q.type`. Reusing a `questionId` across different templates or changing a question's type mixed incompatible scales/options into `averageScore` and `optionCounts`.
- **Implemented Fix:** Filtered `questionStats` aggregation to `resp.surveyTemplateId === normalizedTemplate.id` and `a.questionId === q.id && a.type === q.type`, validating stored value types per question type before incrementing `answerCount`. Added `currentTemplateResponses` and `historicalTemplateResponses` to `summary` while preserving `totalResponses` and `anonymousCount`. Removed the redundant `courseSurveyResponse.count` query.
- **Verification:** `backend/test/fl12-review-survey.verify.cjs` (PASS: cross-template and cross-type responses are isolated; zero-response stats return `averageScore: null`, `answerCount: 0`; optional unanswered questions count only answered rows in `answerCount`).
- **Remaining Limitations:** Editing questions in-place on the same `SurveyTemplate` ID without creating a new template row still shares the same `surveyTemplateId` (immutable template versioning requires a separate schema design decision `D12-04`).

### `F12-04` — Stale Template Submission, Unknown `questionId`s, and Transaction Concurrency
- **Severity:** 🟠 High · **Classification:** `CONFIRMED` · **SRV:** SRV-05, SRV-07, SRV-08, SRV-09
- **Files:** `backend/src/learner/course-survey.service.ts:119-436`, `backend/src/learner/course-review.service.ts:87-143`, `backend/src/learner/course-review.dto.ts:57-64`
- **Root Cause:**
  1. `validateAndBuildAnswers` silently skipped unknown `questionId`s and overwrote duplicate `questionId`s in a `Map`.
  2. `UpsertCourseSurveyDto` did not accept `surveyTemplateId`, so a learner who opened a survey before an admin swapped the course's template could submit answers against the wrong template without a `409` conflict.
  3. Neither `upsertLearnerReview` nor `upsertLearnerSurveyResponse` ran inside a transaction with advisory locks (`lockTransactionKey` / `lockTransactionKeyShared`), allowing concurrent requests to race on `upsert` (`P2002`) or race with enrollment/template mutations.
- **Implemented Fix:**
  - Added optional `surveyTemplateId` and `@ArrayMaxSize(100)` to `UpsertCourseSurveyDto`.
  - `validateAndBuildAnswers` rejects non-object entries, blank `questionId`, duplicate `questionId` (`400`), and unknown `questionId` (`400 SURVEY_TEMPLATE_CHANGED`).
  - Wrapped `upsertLearnerReview` in `$transaction` with `lockTransactionKey(tx, 'course-review', userId, courseId)` and re-evaluated `course` + `evaluateCourseCompletion(tx, userId, courseId)` inside `tx`.
  - Wrapped `upsertLearnerSurveyResponse` in `$transaction` with `lockTransactionKey(tx, 'course-survey', userId, courseId)` and `lockTransactionKeyShared(tx, 'survey-template', course.surveyTemplateId)` (when attached), returning `409 SURVEY_TEMPLATE_CHANGED` if `dto.surveyTemplateId !== surveyTemplate.id`.
- **Verification:** `backend/test/fl12-review-survey.verify.cjs` (PASS: concurrent `Promise.all` review and survey upserts produce exactly 1 row each; mismatched `surveyTemplateId` -> `409`; unknown/duplicate `questionId` -> `400`).

### `F12-05` — DTO Rating Coercion, Inactive User Review Edits, Choice Validation & Archived Template Attachment
- **Severity:** 🟡 Medium · **Classification:** `CONFIRMED` · **SRV:** SRV-02, SRV-04, SRV-06
- **Files:** `backend/src/learner/course-review.dto.ts:18-24`, `backend/src/learner/course-review.service.ts:111-118`, `backend/src/admin/certificates/template-validation.ts:104-150`, `backend/src/admin/admin.service.ts:293-395`
- **Implemented Fix:**
  - Replaced `@Type(() => Number)` on `UpsertCourseReviewDto.rating` with `@Transform(({ value }) => (typeof value === 'string' && value.trim() !== '' ? Number(value) : value))` so booleans (`true`/`false`), `null`, and `""` are rejected by `@IsInt()`.
  - Blocked `evaluation.reason === 'INACTIVE_USER'` with `403 INACTIVE_USER` in `upsertLearnerReview` even when `existingReview` exists.
  - Updated `validateSurveyQuestions` to reject whitespace-only `id`s and require `Array.isArray(entry.options) && entry.options.length >= 2` for `CHOICE`, `SINGLE_CHOICE`, and `MULTIPLE_CHOICE` even when `options` is omitted.
  - Added `AdminService.validateActiveSurveyTemplate` to reject missing (`404`) or `ARCHIVED` (`400`) `surveyTemplateId` on `createCourse` and `updateCourse` (when changed).
- **Verification:** `backend/test/fl12-review-survey.verify.cjs` (PASS).

### `F12-06` — CSV Cache Headers, Dialog Submission Locks, Error Recovery, Pagination & Responsive Fix
- **Severity:** 🟡 Medium · **Classification:** `CONFIRMED` · **SRV:** SRV-14, SRV-16, SRV-17, SRV-18
- **Files:**
  - `backend/src/admin/overview/admin-overview.controller.ts:84-89`, `backend/src/team-center/team-center.controller.ts:110-116`
  - `frontend/components/courses/CourseReviewDialog.tsx`, `frontend/components/courses/CourseSurveyDialog.tsx`, `frontend/components/courses/course-detail-content.tsx`, `frontend/hooks/useCourseLessonPlayer.ts`, `frontend/components/courses/player/LessonFeedbackDialogs.tsx`
  - `frontend/lib/i18n/types.ts`, `frontend/lib/i18n/locales/{vi,zh-TW,en}.ts`, `frontend/types/course-review.ts`
  - `frontend/components/admin/courses/builder/CourseReviewsTab.tsx`, `frontend/components/admin/courses/builder/CourseSurveyTab.tsx`, `frontend/components/team-center/team-satisfaction-tab.tsx`, `frontend/components/admin/overview/LearningReportsPanel.tsx`
- **Implemented Fix:**
  - Added `@Header('Cache-Control', 'private, no-store')` to both `satisfactionCsv` endpoints.
  - Added `onEscapeKeyDown` and `onPointerDownOutside` locks during submission in `CourseReviewDialog` and `CourseSurveyDialog`, client-side comment max-length check (`commentTooLongError`), `surveyTemplateId` in survey submit payload, `classifyApiError(error).isUncertainOutcome` handling (`t.common.loading.ambiguousOutcome` + `onRefreshState`), and `SURVEY_TEMPLATE_CHANGED` / `ENROLLMENT_REQUIRED` / `SURVEY_NOT_ATTACHED` localized messages (`vi`, `zh-TW`, `en`).
  - Updated `disabled={resource.loading || resource.isRefreshing}` on pagination controls in all 4 report components, and changed `w-40 shrink-0` to `min-w-0 max-w-40 shrink-0 sm:w-40` in `CourseSurveyTab.tsx`.
- **Verification:** Frontend `tsc --noEmit`, `eslint` (0 errors), `next build` PASS; controller metadata verified in `fl12-review-survey.verify.cjs`. Playwright runtime smoke test: **chưa kiểm chứng**.

---

## 3. Canonical Reference Tables

### Table 1: Course-Review Eligibility
| Condition | `GET /learner/courses/:id/review` | `PUT /learner/courses/:id/review` | Notes |
| --- | --- | --- | --- |
| Course missing, `DRAFT`, `ARCHIVED`, or private-org | `404 Not Found` | `404 Not Found` | Isolated to `default-academic` + `PUBLISHED` |
| Active learner, course completed (`lessons + required homework + required assessments`) | `eligible: true, courseCompleted: true` | `200 OK` (create or update) | Independent of `certificationEnabled` |
| Active learner, course NOT completed, no existing review | `eligible: false, reason` | `403 COURSE_NOT_COMPLETED` | No minimum progress shortcut |
| Active learner, course NOT completed (e.g. new lesson added), HAS existing review | `eligible: true` | `200 OK` (update allowed) | Preserves editability of existing review |
| Inactive user or revoked `default-academic` membership | `eligible: false, reason: 'INACTIVE_USER'` | `403 INACTIVE_USER` | Blocks even existing review edits |

### Table 2: Course-Survey Eligibility
| Condition | `GET /learner/courses/:id/survey` | `PUT /learner/courses/:id/survey` | Notes |
| --- | --- | --- | --- |
| Course missing, `DRAFT`, `ARCHIVED`, or private-org | `404 Not Found` | `404 Not Found` | Isolated to `default-academic` + `PUBLISHED` |
| No `surveyTemplateId` or template `ARCHIVED` or 0 questions | `attached: false, eligible: false` | `400 SURVEY_NOT_ATTACHED` | Never falls back to `isDefault` |
| Active enrollment + active user + active membership + active attached template | `attached: true, eligible: true` | `200 OK` | Optional; never blocks completion or certificate |
| Cancelled/missing enrollment or inactive user/membership | `eligible: false` | `403 ENROLLMENT_REQUIRED` | Re-checked inside transaction |
| Client `surveyTemplateId` differs from current attached template | N/A | `409 SURVEY_TEMPLATE_CHANGED` | Triggers client state refresh |

### Table 3: Review & Survey Answer Validation Rules
| Target | Rule | Error |
| --- | --- | --- |
| `UpsertCourseReviewDto.rating` | Integer `1..5` (rejects booleans, floats, strings not integer, `null`) | `400 Bad Request` |
| `UpsertCourseReviewDto.comment` | Optional string, trimmed, max `2000` chars; whitespace-only -> `null` | `400 Bad Request` |
| `UpsertCourseReviewDto.anonymous` | Optional boolean (defaults `false`) | `400 Bad Request` |
| `UpsertCourseSurveyDto.answers` | Array, max `100` entries; each entry `{ questionId, value }`, no duplicate/unknown `questionId` | `400 Bad Request` (`SURVEY_TEMPLATE_CHANGED` for unknown `questionId`) |
| `RATING` answer | Integer `1..5` | `400 Bad Request` |
| `SCALE` / `NPS` answer | Integer `1..10` | `400 Bad Request` |
| `SINGLE_CHOICE` / `CHOICE` answer | String matching one of `question.options` | `400 Bad Request` |
| `MULTIPLE_CHOICE` answer | Array of unique strings, each in `question.options` (non-empty if `required`) | `400 Bad Request` |
| `TEXT` answer | Trimmed string <= `2000` chars (non-empty if `required`) | `400 Bad Request` |
| Optional unanswered question | Omitted from `StoredSurveyAnswer[]` | Accepted |

### Table 4: Template Lifecycle & Version Behavior
| Aspect | Current Verified Behavior |
| --- | --- |
| States | `ACTIVE` \| `ARCHIVED` (`TemplateStatus`) |
| Validation | `nameI18n` required; `<= 100` questions; unique non-blank `id`; `CHOICE`/`SINGLE_CHOICE`/`MULTIPLE_CHOICE` require `2..20` unique non-blank options (`<= 200` chars) |
| Course attachment | Only `ACTIVE` templates may be newly attached in `createCourse`/`updateCourse` (`400` if `ARCHIVED`, `404` if missing) |
| Archive | Allowed if `!isDefault` (`409` if default); archived templates stop accepting new survey submissions (`400 SURVEY_NOT_ATTACHED`) |
| Delete | Blocked (`409`) if `isDefault`, attached to any `Course`, or referenced by any `CourseSurveyResponse` / `CourseReview` |
| Versioning | No immutable `SurveyTemplateVersion` table yet (`D12-04`); `answersJson` snapshots `{ questionId, prompt, type, value }` at submission time |

### Table 5: Submission Uniqueness & Permitted Updates
| Entity | DB Uniqueness Key | Update Policy |
| --- | --- | --- |
| `CourseReview` | `@@unique([userId, courseId])` | Upsert by `(userId, courseId)`; learner may update rating, comment, and `anonymous` flag while active |
| `CourseSurveyResponse` | `@@unique([userId, courseId])` | Upsert by `(userId, courseId)`; learner may update answers and `anonymous` flag when active template matches; if course switches template, `getLearnerSurveyState` returns `response: null` until re-submitted |

### Table 6: Anonymous vs Identified Data Visibility (Field-Level Matrix)

| Field | Learner (Own `GET`) | Admin Course Reviews (`GET /admin/courses/:id/reviews`) | Admin Course Survey (`GET /admin/courses/:id/survey-responses`) | Admin / Team Satisfaction (`GET .../reports/satisfaction`) | Satisfaction CSV (`.../satisfaction/export.csv`) |
| --- | --- | --- | --- | --- | --- |
| `id` (record UUID) | Returned | Returned | Returned | Returned | Returned (as `id` column) |
| `userId` | Omitted | Omitted (inside `reviewer`) | Omitted (inside `respondent`) | `null` if `anonymous` | Empty if `anonymous` |
| `username` | Omitted | `null` (`reviewer: null`) if `anonymous` | `null` (`respondent: null`) if `anonymous` | `null` if `anonymous` | Empty if `anonymous` |
| `email` | Omitted | `null` (`reviewer: null`) if `anonymous` | `null` (`respondent: null`) if `anonymous` | `null` if `anonymous` | Empty if `anonymous` |
| `firstName` / `lastName` | Omitted | `null` (`reviewer: null`) if `anonymous` | `null` (`respondent: null`) if `anonymous` | Omitted | Omitted |
| `employeeCode` | Omitted | `null` (`reviewer: null`) if `anonymous` | `null` (`respondent: null`) if `anonymous` | `null` if `anonymous` | Empty if `anonymous` |
| `orgUnitName` | Omitted | Omitted | Omitted | `null` if `anonymous` | Empty if `anonymous` |
| `rating` / `comment` / `answers` | Returned | Returned | Returned | Returned (`rating`, `comment`, `npsScore`, `npsCategory`) | Returned (CSV-formula neutralized) |
| `createdAt` / `updatedAt` | Returned | Returned | Returned | Returned (`submittedAt`) | Returned (`submittedAt`) |

### Table 7: Reporting & Export Authorization
| Endpoint | Guard / Permission | Data Scope | Cache Header |
| --- | --- | --- | --- |
| `GET /admin/courses/:id/reviews` | `JwtAuthGuard`, `PermissionsGuard`, `@RequirePermission('course', 'view')` | `default-academic` course (`404` private-org); no OrgUnit filter (`D12-02`) | Default |
| `GET /admin/courses/:id/survey-responses` | `JwtAuthGuard`, `PermissionsGuard`, `@RequirePermission('course', 'view')` | `default-academic` course (`404` private-org); no OrgUnit filter (`D12-02`) | Default |
| `GET /admin/overview/reports/satisfaction` | `JwtAuthGuard`, `PermissionsGuard`, `@RequirePermission('dashboard', 'view')` | `default-academic`; global (`D12-02`) | Default |
| `GET /admin/overview/reports/satisfaction/export.csv` | `JwtAuthGuard`, `PermissionsGuard`, `@RequirePermission('dashboard', 'view')` | `default-academic`; max `10,000` rows (`413`) | `private, no-store` |
| `GET /team-center/reports/satisfaction` | `JwtAuthGuard`, `TeamManagerGuard` | `managedOrgUnitIds` subtree + active academic users (`403` outside scope) | Default |
| `GET /team-center/reports/satisfaction/export.csv` | `JwtAuthGuard`, `TeamManagerGuard` | `managedOrgUnitIds` subtree + active academic users; max `10,000` rows (`413`) | `private, no-store` |

### Table 8: Statistical Aggregation & Cross-Version Behavior
| Metric | Formula & Edge-Case Behavior |
| --- | --- |
| Review `averageRating` | DB `AVG(rating)` rounded to 2 decimals; `0` when `totalReviews === 0` |
| Review `distribution` | Count per star `1..5` across all reviews for the course (independent of `rating` filter & pagination) |
| Survey `questionStats` | Computed only over responses where `surveyTemplateId === attachedTemplate.id` and `a.questionId === q.id && a.type === q.type`; `answerCount` counts only valid non-empty answers; `averageScore` is `null` when `answerCount === 0` |
| Survey `summary` | `totalResponses`, `anonymousCount`, `currentTemplateResponses`, `historicalTemplateResponses` |
| Satisfaction `npsScore` | `Math.round(((promoters - detractors) / ratedNps) * 100)` using `SCALE` (`9-10` Promoter, `7-8` Passive, `1-6` Detractor) falling back to `rating` (`5` Promoter, `4` Passive, `1-3` Detractor); `0` when `ratedNps === 0` |

### Table 9: Transaction Concurrency & Error Recovery
| Operation | Concurrency Mechanism | Error Recovery |
| --- | --- | --- |
| `upsertLearnerReview` | `$transaction` + `lockTransactionKey(tx, 'course-review', userId, courseId)` | Frontend locks dialog & Escape/outside-click, preserves input on error, shows `ambiguousOutcome` & refreshes state on timeout without auto-retry |
| `upsertLearnerSurveyResponse` | `$transaction` + `lockTransactionKey(tx, 'course-survey', userId, courseId)` + `lockTransactionKeyShared(tx, 'survey-template', surveyTemplateId)` | Frontend sends `surveyTemplateId`, handles `409 SURVEY_TEMPLATE_CHANGED` / `403 ENROLLMENT_REQUIRED` / `400 SURVEY_NOT_ATTACHED` / timeout by refreshing state and preserving input |
| `TemplatesService` (`update`/`archive`/`remove` survey) | `rbac.mutate` + `lockTransactionKey(db, 'survey-template', id)` | `409` on deleting default, in-use, or response-referenced templates |

---

## 4. Business Decisions Requiring Approval (`NEEDS BUSINESS DECISION`)

| Decision ID | Topic | Current Behavior | Options / Recommendation |
| --- | --- | --- | --- |
| `D12-01` | Small-cohort suppression for anonymous feedback | Anonymous rows strip `userId`, `username`, `email`, `employeeCode`, and `orgUnitName`, but are still returned individually with `createdAt`/`updatedAt` even when `totalResponses < 5` or an OrgUnit has 1–2 learners | **Option A (Recommended):** Keep current behavior for course-level feedback, or **Option B:** Suppress individual anonymous rows / OrgUnit breakdown when cohort size `< N` (e.g. `5`) |
| `D12-02` | OrgUnit scope on `/admin/courses/:id/reviews`, `/admin/courses/:id/survey-responses`, and `/admin/overview/reports/satisfaction` | `course:view` and `dashboard:view` on Admin Console grant global `default-academic` visibility (whereas `/team-center/reports/satisfaction` enforces `managedOrgUnitIds`) | **Option A:** Align `/admin/overview/reports/satisfaction` with FL-08 `resultScope` (`isSystemAdmin` global, others scoped to `managedOrgUnitIds`), keeping course-builder tabs course-scoped; or **Option B:** Keep Admin Console reports global |
| `D12-03` | Editing submitted survey responses & changing `anonymous` flag | Learners can update their `CourseReview` and `CourseSurveyResponse` indefinitely (including toggling `anonymous` true ↔ false) | Confirm whether post-submission editing and anonymity toggling should remain permitted |
| `D12-04` | Immutable `SurveyTemplateVersion` | `SurveyTemplate` questions are stored in mutable `questionsJson`; editing a template in place without creating a new template row alters `questionStats` matching for existing responses | Separate schema/migration design required if admins need in-place editing with immutable historical versions |
