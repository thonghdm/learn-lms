# FL-17 V2 — Phase 07 Implementation (Full Assignment Editing, Policy Transitions & Administrative Enrollment Management)

## 1. Scope & Architecture Reuse

Phase 07 completes the remaining functional Release 2 scope of FL-17 V2 by reusing Release 1 `EnrollmentSource` provenance, Phase 05A durable `AssignmentOperation` infrastructure, Phase 05B Diff Preview snapshots, and Phase 06 Smart Revoke & learning protection.

**Deferred to Release 3:** Advanced AND/OR targeting remains excluded.

## 2. Schema & Expand-Only Migration (`20270103100000_fl17_v2_phase07_edit_policy_admin_enroll`)

- **`AssignmentOperationType`:** Added `EDIT_RULE`.
- **`AssignmentOperation`:** Added `consentedOfflineSeats` (`Json?`) to bind offline-seat consent to specific `(userId, courseId, sessionIds)` identities rather than relying solely on a global boolean.
- **`AssignmentOperationItem`:** Added `pairOutcome` (`String?`) and `pendingRequestsResolved` (`Int @default(0)`).
- **`AssignmentPreviewSlot`:** Added PostgreSQL-backed preview concurrency slot table (`organizationId`, `actorId`, `expiresAt`) so per-actor (`2`) and per-tenant (`6`) preview build limits hold across independent backend processes without holding `TenantConfig FOR UPDATE`.

## 3. Phase 06 Handoff Verification & Fixes

1. **Bound offline-seat consent (`AssignmentOperationsService`):** `buildConsentedOfflineSeatsSnapshot` captures `{ userId, courseId, sessionIds }` from `OFFLINE_REGISTERED_SEAT` preview items at admission. Both `processDeleteRuleBatchInTx` and `processEditRuleBatchInTx` verify every live `REGISTERED` offline session for the pair is in `consentedOfflineSeats`; newly added offline registrations pause the operation in `NEEDS_REVIEW` (`OFFLINE_SEAT_CONSENT_REQUIRED`).
2. **Remaining-impact preview & safe retry:** Added `GET /admin/assignment-operations/:id/remaining-preview` (computing `remainingPreviewHash` and `newlyAddedOfflineSeats` over unresolved items) and updated `POST /admin/assignment-operations/:id/retry` (`RetryAssignmentOperationDto`) to require `remainingPreviewHash` and `renewedOfflineSeatConsent: true` when `OFFLINE_SEAT_CONSENT_REQUIRED` occurred, merging only newly consented pairs without expanding original destructive consent.
3. **Cross-process preview concurrency:** Replaced in-memory maps in `AssignmentPreviewService.acquirePreviewBuildSlot` with `AssignmentPreviewSlot` guarded by `pg_advisory_xact_lock(hashtext('preview_slot:default-academic'))`.
4. **Withdrawn-source resurrection & duplicate rules:** Filtered `withdrawnPairs` in `reconcileGrants` (`!allowed` branch) and `syncRulePage`, extended withdrawn/override awareness to `EDIT_RULE`, and enforced `DUPLICATE_ASSIGNMENT_RULE` (`409`) in `AssignmentPreviewService.canonicalizeEditPayload`, `createEditRuleOperation`, and `finalizeOperationInTx`.
5. **Phase 06 S31 documentation reconciliation:** `frontend/tests/fl17-v2-phase06-live.spec.ts` covered end-to-end Smart Revoke (`DELETE_RULE_REVOKE_ELIGIBLE`) in Chromium, while offline-seat consent, `PREVIEW_STALE`, and `NEEDS_REVIEW` browser flows were covered in mocked Playwright (`fl17-v2-phase06-smart-revoke.spec.ts`) and backend E2E (`fl17-v2-phase06.e2e-spec.ts`).

## 4. Full Assignment Editing, Policy Transitions & Versioned Effective State

- **Confirmation endpoint (`POST /admin/course-assignments/:id/operations/edit`):**
  - Requires `course_assignment:update`, plus `course_assignment:create` when expanding learning grants, plus `course_assignment:delete` when `removalMode === 'REVOKE_ELIGIBLE'`.
  - Validates `previewId`, `previewHash`, `expectedRevision`, canonical `proposedPayload`, `idempotencyKey`, and `offlineSeatConsent` when releasing registered offline seats.
  - Defaults `removalMode` to `RETAIN_ENROLLMENTS`.
- **All 6 policy transitions (`processEditRuleBatchInTx`):**
  - `AUTO_ENROLL -> SELF_ENROLL` and `AUTO_ENROLL -> APPROVAL_REQUIRED`: invalidates rule sources, retains enrollments by default (`MANUAL_RETENTION:<operationId>`), or executes Smart Revoke when `REVOKE_ELIGIBLE` is confirmed; recalculates `Enrollment.dueAt` preserving `independentDueAt`.
  - `SELF_ENROLL -> AUTO_ENROLL` and `APPROVAL_REQUIRED -> AUTO_ENROLL`: grants `ACTIVE` enrollments (excluding `ADMIN_MANUAL`) and rule sources, recalculates deadlines, and resolves eligible `PENDING` `EnrollmentRequest`s **only after** the grant succeeds, with `reviewedById: null`, system `reviewNote`, and **no** `APPROVAL_REQUEST` source.
  - `SELF_ENROLL <-> APPROVAL_REQUIRED`: preserves existing enrollments, `independentDueAt`, and `PENDING` requests without manufacturing access.
- **Versioned effective rule state (`backend/src/admin/assignments/effective-rule-state.ts`):**
  - `mandatoryDeadlines`, `recalculateEnrollmentDeadlinesForCourses`, `reconcileLockedUser`, `reconcileGrants`, `enrollApproved`, and `LearnerDashboardService` consult `AssignmentOperationItem` for active `EDIT_RULE` operations so applied pairs immediately reflect `proposedConfig` while pending pairs continue using the original rule until `finalizeOperationInTx` swaps `CourseAssignmentRule` and increments `revision`.

## 5. Explicit Administrative Enrollment Cancellation & Reactivation (`AdminEnrollmentsController` / `AdminEnrollmentsService`)

- `GET /admin/enrollments` (`course_assignment:view`, scoped to `isSystemAdmin` global or non-empty `managedOrgUnitIds`).
- `POST /admin/enrollments/:id/cancel` (`course_assignment:delete`): requires `reason`, `expectedUpdatedAt` (`409 ENROLLMENT_STALE`), rejects protected learning/attendance (`409 ENROLLMENT_PROTECTED_LEARNING`), requires `offlineSeatConsent` for `REGISTERED` seats (`400 OFFLINE_SEAT_CONSENT_REQUIRED`), revokes active `EnrollmentSource` rows (`ADMIN_MANUAL_CANCEL`), sets `status = 'CANCELLED'` and `cancellationReason = 'ADMIN_MANUAL'`, and logs `ENROLLMENT.ADMIN_CANCEL`.
- `POST /admin/enrollments/:id/reactivate` (`course_assignment:create`): requires `reason`, `expectedUpdatedAt`, active user + academic membership, and `PUBLISHED` course; restores `status = 'ACTIVE'` on the same `Enrollment.id`, records `ADMIN_MANUAL:<actorId>` source without restoring obsolete revoked sources or cancelled offline seats, recalculates deadlines, and logs `ENROLLMENT.ADMIN_REACTIVATE`.

## 6. Frontend UX (`vi` / `en` / `zh-TW`)

- `EditAssignmentDialog.tsx` & `EditAssignmentExecutionSection.tsx`: full target (`AssignmentTargetsPicker`) and policy editing with impact preview, default retention, explicit Smart Revoke + offline-seat consent, polling, and `NEEDS_REVIEW` remaining-impact preview + renewed consent retry.
- `DeleteAssignmentExecutionSection.tsx`: added `NEEDS_REVIEW` remaining-impact preview + renewed consent retry.
- `EnrollmentsTab.tsx` (in `/admin/courses?tab=enrollments`): dedicated administrative enrollment management UI for `ADMIN_MANUAL` cancellation and reactivation.
