# Release B — Domain Boundaries & Deep Module Seams (Phase B0-B & B0-C)

Every proposed extraction follows `codebase-design` & `DEEPENING.md`:
- **Deep module:** small interface, substantial behavior behind the seam.
- **No shallow wrappers:** no 10–20-line pass-through modules; no speculative repositories/adapters.
- **Explicit transaction context:** helpers participating in a caller's transaction accept `tx: Prisma.TransactionClient` (or `Db`) explicitly; the caller retains `commit`/`rollback` and lock ordering.

---

## 1. Backend God Service Decompositions

### 1.1 `AssignmentOperationsService` (`5,669` LOC) & Related Assignment Modules (Waves B7A–B7D)

Current responsibilities are tangled across admission, preview canonicalization (duplicated with `AssignmentPreviewService`), manifest preparation, lease/fence management, batch execution (`processDeleteRuleBatchInTx` `764` LOC, `processEditRuleBatchInTx` `1,067` LOC), finalization, and HR reconciliation.

| Proposed Deep Module | Owns | Explicitly Does Not Own | Public Interface & TX Context | Callers |
|---|---|---|---|---|
| `assignment-edit-canonicalizer.ts` (B7A) | `canonicalizeEditPayload`, `sortedStringList`, `resolveRuleContent` (eliminating duplication between `AssignmentOperationsService` L4226 & `AssignmentPreviewService` L706) | Admission, `TenantConfig` locks, preview storage | `canonicalizeAssignmentEdit(db: Db, rule, dto): Promise<CanonicalEdit>` (read-only on `db`/`tx`) | `AssignmentOperationsService`, `AssignmentPreviewService` |
| `assignment-offline-consent.ts` (B7A) | `buildConsentedOfflineSeatsSnapshot`, `parseConsentedOfflineSeats`, `buildConsentedOfflineMap`, `hasBoundSeatConsent` | Seat deletion, `OfflineSession` locking | Pure parsing/matching + `loadConsentedSeatsSnapshot(db: Db, ...)` | `AssignmentOperationsService` |
| `assignment-batch-planner.ts` (B7A) | Pure per-pair decision planning for `EDIT_RULE` and `DELETE_RULE` (combining `smart-revoke-decision`, `effective-rule-state`, `operation-actions`, and `consentedOfflineSeats` checks into deterministic item outcomes) | Prisma queries, `Enrollment` writes, `AuditLog` | `planEditBatchItems(input)` / `planDeleteBatchItems(input)` (pure, no DB) | `assignment-batch-executor.ts`, unit tests |
| `assignment-manifest.service.ts` or helper (B7B) | Keyset-paginated `prepareOperationManifest` (`408` LOC), `computeRemainingImpactPreview` (`147` LOC), and `EnrollmentTargetsService` audience resolution seams | `TenantConfig FOR UPDATE` admission, batch execution | `prepareOperationManifest(db, opId, workerId, hooks)` (preserves `AssignmentOperation FOR UPDATE -> User FOR SHARE`) | `AssignmentOperationsService`, `AssignmentOperationsWorker` |
| `assignment-batch-executor.ts` (B7C) | `processOperationBatch`, `processDeleteRuleBatchInTx`, `processEditRuleBatchInTx` split into bounded sub-steps: (1) load batch context, (2) apply `assignment-batch-planner`, (3) execute enrollment/source/pending-request/offline-seat writes in canonical lock order | Admission, lease claiming, finalization, HR queue | `executeOperationBatch(db, opId, workerId, hooks)` (preserves `Enrollment (userId, courseId) FOR UPDATE -> OfflineSession (id ASC) FOR UPDATE`) | `AssignmentOperationsService`, `AssignmentOperationsWorker` |
| `assignment-operation-lifecycle.ts` (B7D) | `claimNextOperation`, `verifyAndLockAuthorizingActor`, `assertLeaseStillValidInTx`, `pauseForReviewInTx`, `finalizeOperationInTx`, `releaseLeaseOnShutdown`, `retryOperation`, `cancelOperation` | Batch item diffing, preview computation | `claimNextOperation`, `finalizeOperationInTx(tx, ...)`, `releaseLeaseOnShutdown` | `AssignmentOperationsService`, `AssignmentOperationsWorker` |

*Retained in `AssignmentOperationsService` facade:* Public NestJS DI facade (`createDeleteRuleOperation`, `createEditRuleOperation`, `createDeadlineReconcileOperation`, `getOperation`, `listOperationItems`, `enqueueReconciliation`, `claimNextReconciliation`, `processReconciliation`, `flushPendingReconciliationsForUsers`).

---

### 1.2 `HomeworkService` (`2,803` LOC) — Wave B4

| Proposed Deep Module | Owns | Explicitly Does Not Own | Public Interface & TX Context | Callers |
|---|---|---|---|---|
| `homework-review-policy.ts` | Revision-matched state transitions (`reviewSubmission`, `reopenSubmission`, `extendSubmissionDeadline`, `grantAttempts` validation & state rules) | Prisma transactions, notifications, file I/O | Pure policy functions + `tx`-scoped state assertions | `HomeworkService` |
| `homework-file-retention.ts` | `isSubmissionPurgePending`, `isAttachmentPurgePending`, `isPurgePending`, `removeUnreferenced`, `isAmbiguousTransactionOutcome` | Grader RBAC, submission grading, CSV export | `cleanupUnreferencedFiles(storage, db, keys)` (runs post-commit; preserves `COMMIT_OUTCOME_UNCERTAIN` guard) | `HomeworkService` |
| `homework-submission-validator.ts` | `assertCanSubmit`, `assertValidSchedule`, `validateLesson`, `validateGraders`, `hideAssignmentContent` | Idempotency DB writes, `CourseCompletionService` | Pure + read-only `Db` validators | `HomeworkService` |

*Retained in `HomeworkService`:* All 7 `$transaction` owners (`submit` with `Idempotency-Key`, `reviewSubmission`, `reopenSubmission`, `extendSubmissionDeadline`, `grantAttempts`, `deleteSubmission`, `updateLegacySettings`), `exportSubmissionCsv`, `bulkSubmissionFiles`, and controller-facing methods.

---

### 1.3 `LearnerWorkService` (`1,520` LOC) — Wave B3

| Proposed Deep Module | Owns | Explicitly Does Not Own | Public Interface & TX Context | Callers |
|---|---|---|---|---|
| `assessment-visibility-policy.ts` | Target matching (`USER`/`ROLE`/`ORG_UNIT` + `ancestorIds`), `availableFrom`/`dueAt` window checks, attempt quota & `additionalAttemptsGranted` eligibility, `shouldRevealAnswers` (`ALWAYS`/`AFTER_PASS`/`AFTER_PERFECT`/`NEVER` intersection) | Prisma queries, `AssessmentTimer` writes, `CourseCompletionService` | Pure functions: `isAssessmentTargetMatch`, `evaluateAttemptEligibility`, `resolveAnswerReveal` | `LearnerWorkService`, unit tests |
| `assessment-grading.ts` | Pure scoring (`Decimal` raw score calculation, `formatResultItems`, `normalizeIndices`) | `AssessmentAttempt` DB persistence, `CourseCompletionService` | `scoreAssessmentAttempt(questions, answers, passScore)` (pure) | `LearnerWorkService` |

*Retained in `LearnerWorkService`:* All 3 `$transaction` owners (`startAssessment`, `submitAssessment` / `gradeAssessment`, `listAssessments`, `listHomework`, `getAttemptReview`, `loadAccessibleAssessment`).

---

### 1.4 `ReportDataService` (`1,050` LOC) — Wave B5

| Proposed Deep Module | Owns | Explicitly Does Not Own | Public Interface & TX Context | Callers |
|---|---|---|---|---|
| `satisfaction-cohort-grouping.ts` | Cohort grouping by course/template, `<5` distinct anonymous learner suppression (`BIZ-12` / `D12-01` — returning `null`, never `0`), PII masking (`id`, `userId`, `username`, `email`, `employeeCode`, `orgUnitName`, timestamps), and `search` PII exclusion | `RepeatableRead` transaction, `OrgUnit` scope resolution, CSV byte serialization | `projectSatisfactionReport(reviews, surveys, options)` (pure; treats suppression as a mandatory security boundary) | `ReportDataService.satisfactionReport` |

*Retained in `ReportDataService`:* `report()` `RepeatableRead` transaction (`timeout: 30_000`), `readReport()`, `assessmentsPage()`, `repeatViewsPage()`, `unitsReport()`, `rows()`, `validateReportQuery()`, and compatibility re-exports (`reportCsv`, `REPORT_CSV_MAX_ROWS`).

---

### 1.5 `CertificateSnapshotService` (`607` LOC) — Wave B6

| Proposed Deep Module | Owns | Explicitly Does Not Own | Public Interface & TX Context | Callers |
|---|---|---|---|---|
| `certificate-asset-staging.ts` | `isPrivateOrReservedIp` (SSRF guard), `detectImageMagicBytes`, `readSafeLocalFile`, `fetchSafeRemoteAsset`, `stageAssetUrl`, `prepareTemplateAssetsByTemplateId`, `cleanupStagedOrphanAssets` | `CertificateSnapshot` DB creation, `CourseCompletionService` | `CertificateAssetStaging` (no TX locks; external I/O strictly outside DB locks) | `CertificateSnapshotService` |
| `certificate-snapshot-payload.ts` | Pure snapshot JSON builders (`external-v1` and course template v1 payload construction, `formatDisplayName`) | `CertificateSnapshot` persistence, `FrozenAsset` file serving | `buildExternalSnapshotPayload`, `buildCourseSnapshotPayload` (pure) | `CertificateSnapshotService.createSnapshotInTx` |

*Retained in `CertificateSnapshotService`:* `prepareForCourseId`, `prepareForCertificateId`, `createSnapshotInTx(tx: Db, ...)`, `getSnapshotAsset` (`lstat`/`realpath` containment + fail-closed).

---

## 2. Frontend Architecture Decompositions (Wave B2)

All decompositions preserve existing DOM structure, `vi`/`en`/`zh-TW` i18n keys, Brand v2 CSS tokens, responsive breakpoints, keyboard focus, and accessibility attributes.

| Target | Current LOC | Proposed Seam | State & Effect Boundary |
|---|---:|---|---|
| `CertificatesCenterView.tsx` (Desktop `701 -> 549` LOC) & `mobile/CertificatesCenterView.tsx` (`661 -> 508` LOC) | 1,362 -> 1,431 (with `useCertificatesCenter.ts` `374` LOC) | **DONE (Wave B2A):** Extracted `frontend/components/learner/useCertificatesCenter.ts` (shared state, fetch, filter, pagination, upload/delete mutations, blob/lightbox, pure validation & badge helpers) | Both views keep their distinct desktop/mobile JSX & layout; `16` duplicate `useState` + `4` duplicate `useEffect` consolidated into `1` hook |
| `AssignmentStudioTargetsPicker.tsx` | 882 | Extract `useAssignmentTargetsPicker.ts` (audience filtering, selection state, counts) + `TargetOrgUnitSection.tsx` / `TargetRoleUserSection.tsx` | Keeps `AssignmentStudioTargetsPicker` as thin coordinator; preserves all 15 `useMemo` derived projections without new effects |
| `LearningReportsPanel.tsx` | 651 | Extract `ReportFilterBar.tsx` + `ReportResultsTable.tsx` (using existing `report-filter-chips.ts`) | `ReportContent` retains `useAdminResource` & URL/filter state; presentational sub-components receive props |
| `AssessmentEditDrawer.tsx` | 765 | Extract `AssessmentBasicSettingsForm.tsx` (`L133-563`, `431` LOC) into its own file | Drawer shell retains sheet state & mutation handlers |
| `useCourseLessonPlayer.ts` | 760 | Split into `useLessonPlaybackSync.ts` (watch-time monotonic sync) + `useLessonNavigation.ts` (gate & curriculum navigation), composed by `useCourseLessonPlayer.ts` | Preserves public hook return contract for all 8 consumer components |
| `useExamSession.ts` | 691 | Split into `useExamTimer.ts` (server `expiresAt` countdown) + `useExamDraft.ts` (account-scoped `localStorage` draft), composed by `useExamSession.ts` | Preserves `B-004` & `M11` session contracts |
| `course-detail-content.tsx` | 721 | Extract `CourseDetailHeader.tsx` + `CourseCurriculumSection.tsx` | `CourseDetailSession` retains enrollment/review/survey state |
