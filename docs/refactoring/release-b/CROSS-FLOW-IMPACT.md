# Release B — Cross-Flow Impact & Documentation Synchronization

Every future implementation wave (B1–B8) must update:
1. Its dedicated Wave report (`docs/refactoring/release-b/wave-B*.md`)
2. `docs/refactoring/release-b/MASTER-PLAN.md`
3. `docs/PROJECT_OVERVIEW.md`
4. All directly affected `docs/flows/FL-*.md` (recording previous location, new location, responsibility moved, preserved behavior, security/TX boundaries, regression evidence, and remaining limitations).

---

## Cross-Flow Impact Matrix

| Wave | Primary Module(s) | Directly Affected Flows | Indirect Cross-Flow Impact |
|---|---|---|---|
| **B1** | `auth-client.ts`, `team-center.ts`, `team-nav-scope-cache.ts`, `admin-overview.service.ts`, `activity-retention.service.ts`, `audit.service.ts` | `FL-01`, `FL-20`, `FL-23` | All authenticated frontend routes using `api.ts` (session sign-out & 401 redirect); `FL-20` audit log timezone consistency |
| **B2A** | `CertificatesCenterView.tsx` (desktop/mobile), `useCertificatesCenter.ts` | `FL-10`, `FL-11` | `FL-01` (auth redirect + `key={sessionUserId ?? 'anonymous'}` account switch isolation), `FL-18` (external cert storage untouched; `backend/uploads/` `0` delta) |
| **B2B–B2E** | `AssignmentStudioTargetsPicker`, `LearningReportsPanel`, `AssessmentEditDrawer`, `useCourseLessonPlayer`, `useExamSession`, `course-detail-content` | `FL-02`, `FL-06`, `FL-08`, `FL-09`, `FL-17`, `FL-20`, `FL-23` | `FL-07` (lesson player homework tab), `FL-12` (course detail review/survey dialogs), `FL-24` (course detail offline sessions) |
| **B3** | `LearnerWorkService` -> `assessment-visibility-policy.ts`, `assessment-grading.ts` | `FL-08` | `FL-09` (authoring `AssessmentVersion` consumption), `FL-10` (course completion trigger on pass) |
| **B4** | `HomeworkService` -> `homework-review-policy.ts`, `homework-file-retention.ts`, `homework-submission-validator.ts` | `FL-07` | `FL-06` (lesson homework gate), `FL-10` (course completion trigger on `APPROVED`), `FL-18` (media storage cleanup) |
| **B5** | `ReportDataService` -> `satisfaction-cohort-grouping.ts` | `FL-12`, `FL-20`, `FL-23` | `FL-29` (shared privacy suppression discipline check) |
| **B6** | `CertificateSnapshotService` -> `certificate-asset-staging.ts`, `certificate-snapshot-payload.ts` | `FL-10`, `FL-11` | `FL-25` (`CourseCompletionService` attendance completion & recovery invoking `prepareForCourseId` / `createSnapshotInTx`) |
| **B7A–D** | `AssignmentOperationsService`, `AssignmentPreviewService`, `EnrollmentTargetsService` | `FL-17`, `FL-27` | `FL-03` (`Enrollment` / `EnrollmentSource` / `ADMIN_MANUAL`), `FL-04` (program assignments), `FL-15` (HR transfer reconciliation), `FL-24` (`consentedOfflineSeats`) |
