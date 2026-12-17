# FL-17 V2 — Phase 05B Implementation (Assignment Diff Preview & Confirmation Foundation)

## 1. Scope & Non-Goals

Phase 05B introduces accurate, revision-bound, read-only assignment change previews (`EDIT` and `DELETE`) for both course and program `CourseAssignmentRule` records, together with deterministic `previewHash` snapshots and `409 PREVIEW_STALE` confirmation contracts.

**Explicitly excluded in Phase 05B:** Smart Revoke execution, destructive enrollment revocation, target/policy mutation execution, and `MANUAL_RETENTION` execution. Previews and snapshot validation never create, cancel, reactivate, revoke, or modify `Enrollment`, `EnrollmentSource`, or `CourseAssignmentRule` records.

## 2. Phase 05A Handoff Hardening

- **Actor authorization linearization (`verifyAndLockAuthorizingActor` in `backend/src/admin/assignments/assignment-operations.service.ts`):** Locks `User FOR SHARE`, academic `Membership FOR SHARE`, `UserRole FOR SHARE`, and `Role FOR SHARE` (`ORDER BY id ASC`) immediately before evaluating `hasPermission`, linearizing shared `Role.permissions` mutations and membership removals with worker batch commits.
- **Transaction-clock lease validation (`assertLeaseStillValidInTx`):** Uses PostgreSQL `clock_timestamp()` (instead of transaction-start `CURRENT_TIMESTAMP`) immediately before `UPDATE "Enrollment"` and `UPDATE "CourseAssignmentRule"` so transactions waiting on locks beyond lease expiry throw `OperationLeaseExpiredError`, roll back cleanly, and return `{ fenced: true }`.
- **Final manifest/rule-swap enrollment race (`finalizeOperationInTx`, `mandatoryDeadlines`, `reconcileLockedUser`):** `mandatoryDeadlines` (`backend/src/enrollments/mandatory-course.ts`) and `reconcileLockedUser` (`backend/src/admin/assignments/enrollment-targets.service.ts`) lock matching `CourseAssignmentRule` rows `FOR SHARE` before reading `dueAt`; `finalizeOperationInTx` re-checks for newly committed `ACTIVE` enrollments on covered courses after locking `CourseAssignmentRule FOR UPDATE`, deferring finalization if any missing items are inserted.
- **Cancellation & documentation:** Verified `cancelOperation` never restores an obsolete rule revision, and corrected `docs/fl17-v2/PHASE-05A-IMPLEMENTATION.md`.

## 3. Schema & Migration (`20270101100000_fl17_v2_phase05b_preview`)

- **`AssignmentPreviewActionType` (`EDIT` | `DELETE`)**
- **`AssignmentChangePreview`:** Server-authoritative expiring snapshot (`15m` TTL) bound to `organizationId` (`default-academic`), `actorId`, `targetRuleId` (`ruleId` nullable with `onDelete: SetNull`), `actionType`, `ruleRevision`, `previewHash`, `proposedPayloadHash`, `proposedPayload`, `beforeSnapshot`, `summaryJson`, `totalPairs`, `expiresAt`, `validatedAt`, and `consumedAt`.
- **`AssignmentChangePreviewItem`:** Distinct `(previewId, userId, courseId)` pair outcomes (`pairOutcome`), deterministic precedence `primaryProtectionCategory`, full `protectionReasons` array, `validOtherSources`, `currentDueAt`, `proposedDueAt`, `effectiveDeadlineChanged`, `pendingRequestIds`, and `offlineSessionIds`.

## 4. Preview APIs & Read-Only Evaluation (`backend/src/admin/assignments/assignment-preview.*`)

- `POST /admin/course-assignments/:id/edit-preview` (`course_assignment:update`, `expectedRevision` CAS, validates `targetType`/`orgUnitIds`/`roleIds`/`userIds`/`policy`/`dueAt`/`note`, rejects `courseId`/`programId`/`organizationId` via `forbidNonWhitelisted`)
- `POST /admin/course-assignments/:id/delete-preview` (`course_assignment:delete`, `expectedRevision` CAS)
- `GET /admin/assignment-previews/:previewId` (`course_assignment:view` + `actorId === actor.id` + `default-academic` isolation)
- `GET /admin/assignment-previews/:previewId/items` (`course_assignment:view` + `actorId === actor.id`, paginated & keyset-capable pair details with search/outcome filters)
- `POST /admin/assignment-previews/:previewId/validate` (`course_assignment:view` guard + `update`/`delete` service check + `actorId` binding, verifies expiration, `previewHash`, `expectedRevision`, `proposedPayloadHash`, and live `RepeatableRead` recomputation; returns `409 PREVIEW_STALE` with `refreshedPreview` on drift)

### Live Source Validity & Protection Precedence
- `AssignmentPreviewService.isSourceAuthoritativelyValid` evaluates `COURSE_ASSIGNMENT`, `PROGRAM_ASSIGNMENT`, `APPROVAL_REQUEST`, `SELF_ENROLLMENT`, `ADMIN_MANUAL`, `MANUAL_RETENTION`, and `LEGACY_UNKNOWN` against live rules, audience membership, published program/course coverage, and approved requests (never treating `EnrollmentSource.status = 'ACTIVE'` alone as sufficient).
- Deterministic protection precedence (zero double-counting):
  1. `COMPLETED_OR_CERTIFIED`
  2. `OFFLINE_ACTIVE_OR_ATTENDED`
  3. `OFFLINE_REGISTERED_SEAT`
  4. `ACTIVE_ASSESSMENT_TIMER`
  5. `ASSESSMENT_ATTEMPT`
  6. `HOMEWORK_SUBMISSION`
  7. `IN_PROGRESS_LEARNING`
  8. `OTHER_ACTIVE_SOURCE`
  9. `LEGACY_UNKNOWN`
  (Plus `ADMIN_MANUAL_EXCLUDED` for `CANCELLED` enrollments with `cancellationReason = 'ADMIN_MANUAL'`.)

## 5. Frontend Preview UI

- **`AssignmentPreviewPanel.tsx`:** Displays current vs proposed audience, added/removed/unchanged counts, distinct pair counts vs unique employees, learning & independent source protection breakdowns, offline seat warnings, pending request & deadline impacts, paginated affected-person table, `Validate preview snapshot`, and `409 PREVIEW_STALE` recovery/refresh.
- **`EditAssignmentDialog.tsx` & `CourseAssignmentsTab.tsx`:** Added Edit Preview (preserving draft on `Back to edit` or `PREVIEW_STALE`) and Delete Preview dialogs without any functional destructive confirmation button before Smart Revoke is implemented. Full `vi` / `en` / `zh-TW` i18n and light/dark responsive support (`320px`–`1440px`).
