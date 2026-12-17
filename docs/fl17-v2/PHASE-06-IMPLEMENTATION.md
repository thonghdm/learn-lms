# FL-17 V2 — Phase 06 Implementation (Smart Revoke & Learning Data Protection)

## 1. Scope & Non-Goals

Phase 06 enables safe, durable Smart Revoke execution for deleting course and program `CourseAssignmentRule` records on top of Release 1 enrollment provenance, Phase 05A durable `AssignmentOperation` infrastructure, and Phase 05B Diff Preview snapshots.

**Explicitly excluded in Phase 06:** General target/policy mutation execution (`EDIT` previews remain read-only), explicit administrative enrollment cancellation/reactivation endpoints, and advanced AND/OR targeting.

## 2. Schema & Expand-Only Migration (`20270102100000_fl17_v2_phase06_smart_revoke`)

- **`AssignmentOperationType`:** Added `DELETE_RULE_KEEP_ENROLLMENTS` and `DELETE_RULE_REVOKE_ELIGIBLE`.
- **`AssignmentOperation`:** Added `targetRuleId` (preserved after `CourseAssignmentRule` deletion sets `ruleId` to `NULL`), `previewId`, `previewHash`, `actionMode`, and `offlineSeatConsent` (`@default(false)`).
- **`AssignmentOperationItem`:** Added `actionTaken` (`RETAINED_BY_OTHER_SOURCE`, `CREATED_MANUAL_RETENTION`, `REVOKED_SMART_REVOKE`, `PROTECTED_LEARNING`, `PROTECTED_LEGACY_UNKNOWN`, `PROTECTED_OFFLINE_SEAT`, `PROTECTED_ADMIN_MANUAL`, `SKIPPED_NOT_ACTIVE`) and `offlineSeatsReleased` (`@default(0)`).
- **`AssignmentChangePreview`:** Added `operationId` (`@@index([operationId])`) so consumed previews are never purged by expired preview cleanup.

## 3. Preview Handoff Safety & Shared Decision Engine

- **Shared engine (`backend/src/admin/assignments/smart-revoke-decision.ts`):** Centralizes `isSourceAuthoritativelyValid`, `evaluateSmartRevokePairDecision`, `PROTECTION_PRECEDENCE`, `expandOrgUnitTree`, and `matchesRuleAudienceForUser` for both `AssignmentPreviewService` and `AssignmentOperationsService`. Evaluates all protection categories rather than relying solely on `primaryProtectionCategory`.
- **Resource & concurrency limits (`backend/src/admin/assignments/assignment-preview.service.ts`):**
  - Per-actor (`2`) and per-tenant (`6`) concurrent preview build slots (`429 PREVIEW_CONCURRENCY_LIMIT`).
  - Per-actor unconsumed preview cap (`5`), pruning oldest unconsumed previews on new preview creation.
  - Bounded `cleanupExpiredPreviews` (`LIMIT 100`, `expiresAt < now - 5m`) skipping any preview with `consumedAt IS NOT NULL`, `operationId IS NOT NULL`, or referenced by `AssignmentOperation.previewId`, without holding `TenantConfig FOR UPDATE`.
  - `validatePreview` rejects consumed previews (`409 PREVIEW_ALREADY_CONSUMED`).

## 4. Confirmation Admission & Legacy API Protection

- **Confirmation endpoint (`POST /admin/course-assignments/:id/operations/delete`):**
  - Requires `course_assignment:delete`, `previewId`, `previewHash`, `expectedRevision`, `actionMode` (`DELETE_RULE_KEEP_ENROLLMENTS` default or `DELETE_RULE_REVOKE_ELIGIBLE`), `idempotencyKey`, and `offlineSeatConsent` when registered offline seats exist in `DELETE_RULE_REVOKE_ELIGIBLE` mode (`400 OFFLINE_SEAT_CONSENT_REQUIRED`).
  - Performs bounded drift checks outside `TenantConfig FOR UPDATE`, then inside `rbac.mutateAcademic`: checks idempotency (`IDEMPOTENCY_KEY_CONFLICT` on payload mismatch), locks `CourseAssignmentRule FOR UPDATE`, checks `assertNoActiveRuleOperation`, locks `AssignmentChangePreview FOR UPDATE`, persists `AssignmentOperation`, marks the preview consumed, and writes `COURSE_ASSIGNMENT_OPERATION.CREATE` `AuditLog`.
- **Legacy `DELETE /admin/course-assignments/:id` (`AssignmentsService.remove`):**
  - Enforces `academicRules` (`404` cross-org) and `assertNoActiveRuleOperation` (`409 ASSIGNMENT_OPERATION_ACTIVE`).
  - Rejects rules affecting `> 500` active enrollments (`422 ASSIGNMENT_DELETE_PREVIEW_REQUIRED`).
  - Strictly non-destructive (`DELETE_RULE_KEEP_ENROLLMENTS` semantics): revokes the rule's `EnrollmentSource` rows (`RULE_DELETED_KEEP_ENROLLMENTS`), creates idempotent `MANUAL_RETENTION` sources where no other valid source or `LEGACY_UNKNOWN` exists, deletes the rule, recalculates `Enrollment.dueAt`, and writes `COURSE_ASSIGNMENT.DELETE` `AuditLog`.

## 5. Durable Smart Revoke Execution & Concurrency Safeguards

- **Worker batch execution (`AssignmentOperationsService.processDeleteRuleBatchInTx`):**
  - Locks batch `Enrollment` rows (`ORDER BY userId, courseId FOR UPDATE`), verifies `leaseExpiresAt > clock_timestamp()` and `verifyAndLockAuthorizingActor` (`course_assignment:delete`).
  - Rechecks live `EnrollmentSource` validity, `Certificate(APPROVED)` / `progress >= 100`, `VideoProgress`, `HomeworkSubmission`, `AssessmentAttempt`, `AssessmentTimer`, `OfflineAttendance`/`OfflineSession`, `LEGACY_UNKNOWN`, and `ADMIN_MANUAL`.
  - Pauses in `NEEDS_REVIEW` (`OFFLINE_SEAT_CONSENT_REQUIRED` or `OFFLINE_ATTENDANCE_DRIFT`) if new offline seat registrations or check-ins appear after preview without matching consent.
  - Conservatively retains (`MANUAL_RETENTION`, `OUTSIDE_APPROVED_PREVIEW_SCOPE`) any newly discovered pair outside the approved `REVOKE_CANDIDATE` / consented `OFFLINE_REGISTERED_SEAT` preview scope.
  - Cancels eligible enrollments with `status = 'CANCELLED'`, `cancellationReason = 'SMART_REVOKE'` (preserving `Enrollment.id` and all learning/attendance/certificate history), releases only `REGISTERED` seats under `Enrollment FOR UPDATE -> OfflineSession FOR UPDATE`, recomputes remaining effective deadlines (`recalculateEnrollmentDeadlinesForCourses`), and deletes `CourseAssignmentRule` atomically at `finalizeOperationInTx` after reconciling any newly created enrollments.
- **Cross-path protection:** `reconcileLockedUser` (HR), `reconcileGrants` (publication/program restore), `mandatoryDeadlines`, `recalculateEnrollmentDeadlinesForCourses`, and `LearnerDashboardService` skip rules whose pair items are already withdrawn by an active `DELETE_RULE_*` operation.

## 6. Frontend Smart Revoke UX (`vi` / `en` / `zh-TW`)

- **`DeleteAssignmentExecutionSection.tsx` & `CourseAssignmentsTab.tsx`:** Defaults to `DELETE_RULE_KEEP_ENROLLMENTS`, provides explicit `DELETE_RULE_REVOKE_ELIGIBLE` selection with required offline seat consent checkbox, preserves mode/consent draft on `409 PREVIEW_STALE`, and polls `GET /admin/assignment-operations/:id` through `PENDING` / `PROCESSING` / `NEEDS_REVIEW` (with Retry & Cancel) to `COMPLETED`.
