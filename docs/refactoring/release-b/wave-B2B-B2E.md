# Release B — Wave B2B–B2E Consolidated Frontend Report

**Branch:** `refactor/release-b-deep-architecture`  
**Starting Baseline (Wave B2A HEAD):** `f83b6f310ab80df8ba178224b4bbda6a856ebe2e`  
**Toolchain:** Node `v24.24.0` (matches `.nvmrc` `24`), `pnpm 10.28.2`  
**Status:** **WAVE B2B–B2E — DONE / READY FOR REVIEW** (B3 not started)

---

## 1. Sub-Wave Records

### Wave B2B — `AssignmentStudioTargetsPicker` (`b6cbd78`)

- **Changed files:**
  - `frontend/components/admin/courses/AssignmentStudioTargetsPicker.tsx`
  - `frontend/components/admin/courses/useAssignmentTargetsPicker.ts` (new)
  - `frontend/components/admin/courses/TargetOrgUnitSection.tsx` (new)
  - `frontend/components/admin/courses/TargetRoleUserSection.tsx` (new)
  - `frontend/components/admin/courses/useAssignmentTargetsPicker.test.ts` (new, test)
- **Extracted responsibilities:**
  - `useAssignmentTargetsPicker.ts`: `estimateAssignmentRecipients`, `computeGroupAudienceCounts`, `buildVisibleUnits`, `filterRoles`, `filterUsers`, and state/selection/pagination hook `useAssignmentTargetsPicker`.
  - `TargetOrgUnitSection.tsx`: OrgUnit search, empty-unit switch, expand/collapse controls, `SelectedTargetChips`, and hierarchical tree list with inheritance badges.
  - `TargetRoleUserSection.tsx`: `TargetRoleSection` (role search + grid) and `TargetUserSection` (user search, orgUnit filter, select-all/selected-only/clear controls, `SelectedTargetChips`, and `USER_RENDER_BATCH = 50` pagination).
- **Duplication eliminated:** Shared `SelectedTargetChips` component (`MAX_CHIPS = 6` + overflow `+N` badge) replacing duplicate chip rendering between OrgUnits and Users.
- **Before/after LOC:** `AssignmentStudioTargetsPicker.tsx` `882 -> 183` LOC; extracted production files `453 + 263 + 337 = 1,053` LOC (`+178` LOC unit test).
- **Focused verification:** `useAssignmentTargetsPicker.test.ts` `4/4` PASS; changed-file ESLint `0` errors; `tsc --noEmit` PASS; Playwright `fl17-v2-edit-assignment` + `fl17-v2-ux-pagination` `4/4` PASS.

### Wave B2C — `LearningReportsPanel` (`d472cd0`)

- **Changed files:**
  - `frontend/components/admin/overview/LearningReportsPanel.tsx`
  - `frontend/components/admin/overview/ReportFilterBar.tsx` (new)
  - `frontend/components/admin/overview/ReportResultsTable.tsx` (new)
  - `frontend/components/admin/overview/ReportResultsTable.test.ts` (new, test)
- **Extracted responsibilities:**
  - `ReportFilterBar.tsx`: search/course lookup toolbar, progress mode `SegmentedControl`, desktop collapsible filter panel, mobile bottom `Sheet`, active filter chips, and `ExportButton`.
  - `ReportResultsTable.tsx`: `REPORT_COLUMNS`, `getVisibleReportColumns`, `EnterpriseState`, satisfaction privacy suppression banner, summary `Metric` cards, `DataTable` / empty state, and `EnterprisePagination`.
- **Duplication eliminated:** Separated filter-bar/sheet rendering and table/metric/empty-state rendering from `ReportContent` data-fetching and filter state orchestration.
- **Before/after LOC:** `LearningReportsPanel.tsx` `651 -> 223` LOC; extracted production files `397 + 158 = 555` LOC (`+26` LOC unit test).
- **Focused verification:** `ReportResultsTable.test.ts` `3/3` PASS; changed-file ESLint `0` errors; `tsc --noEmit` PASS; Playwright `fl20-reports-audit.spec.ts` `8/8` PASS.

### Wave B2D — `AssessmentEditDrawer` & `CourseDetailContent` (`f96ccda`)

- **Changed files:**
  - `frontend/components/admin/assessments/AssessmentEditDrawer.tsx`
  - `frontend/components/admin/assessments/AssessmentBasicSettingsForm.tsx` (new)
  - `frontend/components/admin/assessments/AssessmentBasicSettingsForm.test.ts` (new, test)
  - `frontend/components/courses/course-detail-content.tsx`
  - `frontend/components/courses/CourseDetailHeader.tsx` (new)
  - `frontend/components/courses/CourseCurriculumSection.tsx` (new)
- **Extracted responsibilities:**
  - `AssessmentBasicSettingsForm.tsx`: `initialBasicForm`, `SwitchRowCard`, and `AssessmentBasicSettingsForm` (form state, publish-block guards, `POST`/`PATCH /admin/assessments`).
  - `CourseDetailHeader.tsx`: course cover, enrolled badge, title, and 4 metadata chips.
  - `CourseCurriculumSection.tsx`: `overview`/`curriculum` tabs, `SafeRichText`, and ordered lesson list with lock/video/duration indicators.
- **Duplication eliminated:** Replaced 4 repeated `isNew ? <SaveRequiredNotice ... /> : <EnterpriseState ...>` tab blocks in `AssessmentEditDrawer.tsx` with `DetailTabPanel`.
- **Before/after LOC:** `AssessmentEditDrawer.tsx` `765 -> 287` LOC (`AssessmentBasicSettingsForm.tsx` `517` LOC, `+17` LOC unit test); `course-detail-content.tsx` `721 -> 501` LOC (`CourseDetailHeader.tsx` `90` LOC, `CourseCurriculumSection.tsx` `190` LOC).
- **Focused verification:** `AssessmentBasicSettingsForm.test.ts` `1/1` PASS; changed-file ESLint `0` errors; `tsc --noEmit` PASS; Playwright `fl06-player.spec.ts` `1/1` PASS.

### Wave B2E — `useCourseLessonPlayer` & `useExamSession` (`2ab96c8`)

- **Changed files:**
  - `frontend/hooks/useCourseLessonPlayer.ts`
  - `frontend/hooks/useLessonPlaybackSync.ts` (new)
  - `frontend/hooks/useLessonNavigation.ts` (new)
  - `frontend/hooks/useCourseLessonPlayer.test.ts` (new, test)
  - `frontend/components/learner/assessment/useExamSession.ts`
  - `frontend/components/learner/assessment/useExamTimer.ts` (new)
  - `frontend/components/learner/assessment/useExamDraft.ts` (new)
  - `frontend/components/learner/assessment/useExamSession.test.ts` (new, test)
- **Extracted responsibilities:**
  - `useLessonPlaybackSync.ts`: `pendingWatch`, `recordWatch`, `useStudyClock` integration, `15_000 ms` heartbeat (`visibilitychange`, `pagehide`, cleanup flush), `IntersectionObserver` scroll-end tracking, and threshold auto-completion.
  - `useLessonNavigation.ts`: `isTargetLessonLocked` and `handleNavigateToLesson` / `handleProceedNext` with completion gates, review auto-prompt, and certificate redirect.
  - `useExamTimer.ts`: `computeRemainingSeconds`, `computeLiveElapsedSeconds`, server time offset sync, 1s tick, 5m/1m warnings, and server-based expiry callback.
  - `useExamDraft.ts`: `isDraftCompatibleWithDetail`, account-scoped draft auto-save/restore/leave snapshot, and option/flag handlers.
- **Duplication eliminated:** Separated orthogonal playback sync, lesson navigation, exam timer, and exam draft persistence from session/data-loading coordinators.
- **Before/after LOC:** `useCourseLessonPlayer.ts` `760 -> 549` LOC (`useLessonPlaybackSync.ts` `216` LOC, `useLessonNavigation.ts` `162` LOC, `+88` LOC unit test); `useExamSession.ts` `691 -> 522` LOC (`useExamTimer.ts` `156` LOC, `useExamDraft.ts` `219` LOC, `+72` LOC unit test).
- **Focused verification:** `useCourseLessonPlayer.test.ts` + `useExamSession.test.ts` `4/4` PASS; changed-file ESLint `0` errors; `tsc --noEmit` PASS; Playwright `fl06-player.spec.ts` + `fl08-exam.spec.ts` `4/4` PASS.

---

## 2. Cumulative Verification Ledger

| Check | Command / Scope | Result | Status |
|---|---|---|---|
| Wave B2 unit tests (`jiti`, `jsx: true`) | `useCertificatesCenter`, `useAssignmentTargetsPicker`, `ReportResultsTable`, `AssessmentBasicSettingsForm`, `useCourseLessonPlayer`, `useExamSession` | `14/14` passed | **PASS** |
| Frontend TypeScript | `pnpm --dir frontend exec tsc --noEmit` | Exit `0` | **PASS** |
| Frontend full lint | `pnpm --filter lets-learn-web-frontend lint` | Exit `0` (`0` errors, `4` pre-existing warnings) | **PASS** |
| Frontend production build | `NEXT_PUBLIC_SUPPORT_EMAIL=support@example.invalid pnpm --filter lets-learn-web-frontend build` | Exit `0` (`46/46` routes) | **PASS** |
| Runtime import-cycle scan | TS AST SCC scan across `backend/src` + `frontend` (`830` files) | `0` runtime cycles | **PASS** |
| Cumulative Playwright regression (`http://localhost:3172`) | `dashboard-layout` (19), `fl06-player` (1), `fl08-exam` (3), `fl10-certificates` (4), `fl17-v2-edit-assignment` (2), `fl17-v2-ux-pagination` (2), `fl20-reports-audit` (8) | `39/39` passed | **PASS** |
| Git whitespace check | `git diff --check` | Exit `0` | **PASS** |

---

## 3. Remaining Limitations & Carried-Forward Debt

- **Historical B1 formatting debt:** `3` Wave 4 changed-line `prettier/prettier` findings in `backend/test/gate3-learning-data-integrity.e2e-spec.ts:743,745,815` and baseline ESLint findings (`221` prettier, `5` `no-unused-vars` in `backend`, `4` pre-existing `react-hooks/set-state-in-effect` warnings in `frontend`) remain untouched per Release B scope rules.
- **B2 staging blocker (`OR-01`):** Live Backblaze B2 staging remains `BLOCKED` pending isolated staging bucket credentials.
- **Physical mobile devices (`OR-05`):** Headless Chromium responsive matrix passed; physical iOS/Android device verification remains `NOT_RUN` until Release B sign-off.
- **Backend & live full-stack:** Backend was not rebuilt or re-tested in this frontend-only batch (`backend/**` untouched).

---

## 4. Cross-Flow Documentation Updates

- [`docs/flows/FL-17-training-rules.md`](../../flows/FL-17-training-rules.md) (B2B)
- [`docs/flows/FL-20-admin-reports.md`](../../flows/FL-20-admin-reports.md) (B2C)
- [`docs/flows/FL-02-catalog.md`](../../flows/FL-02-catalog.md) (B2D `CourseDetailContent`)
- [`docs/flows/FL-06-lesson.md`](../../flows/FL-06-lesson.md) (B2E `useCourseLessonPlayer`)
- [`docs/flows/FL-08-assessment.md`](../../flows/FL-08-assessment.md) (B2D `AssessmentEditDrawer` + B2E `useExamSession`)
- [`docs/PROJECT_OVERVIEW.md`](../../PROJECT_OVERVIEW.md)
