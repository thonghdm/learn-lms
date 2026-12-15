# FL-15 Audit and Implementation Plan — Organizational Tree and Employee Transfers

**Branch:** `fix/fl-15-org-units-transfers`
**Baseline:** `def469de17b137845b33a287afcb9ac9d9e04a22` (`fix/fl-14-users-roles-rbac`)
**Continuation Commit:** `eeedd03b2d45ef5611d510d4e0de1830c51da4a9`
**Status:** `COMPLETED — READY FOR MERGE` (`D15-01`..`D15-05` and all focused technical follow-ups implemented and verified; no Prisma migrations introduced).

---

## 1. Findings Register

| ID | Severity | Status | ORG Checklist | Source | Summary |
| --- | --- | --- | --- | --- | --- |
| `F15-01` | CRITICAL | **CONFIRMED & FIXED** | ORG-06, ORG-02 | `backend/src/admin/org-units/org-units.service.ts` (`create`, `update`) | `OrgUnit.create` and `OrgUnit.update` accepted `managerUserId` without checking `employee:update`, self-assignment (`managerUserId === actorId`), managed subtree scope, target hierarchy level (`assertBelow`), or whether the candidate manager is active with an active `'default-academic'` membership. A scoped actor with `org_unit:update` could assign themselves or a subordinate as manager of any OrgUnit, escalating Team Center, FL-03, FL-07, FL-08, FL-09, FL-10, FL-12, and FL-13 scope. |
| `F15-02` | HIGH | **CONFIRMED & FIXED** | ORG-01, ORG-02, ORG-16 | `backend/src/admin/org-units/org-units.controller.ts`, `org-units.service.ts` | `update`, `reorder`, and `remove` did not receive `actorId`, did not revalidate actor permissions/active academic membership inside `RbacService.mutate` (`TenantConfig FOR UPDATE`), and wrote no `AuditLog` entries. |
| `F15-03` | HIGH | **CONFIRMED & FIXED** | ORG-10, ORG-11, ORG-12 | `backend/src/admin/org-units/org-unit-transfer.service.ts` (`create`, `syncInTransaction`) | `create` checked `employee:update` and `assertBelow` only, omitting `org_unit:update`, `assertCanControl`, and active academic membership checks on actor and target employee. `syncInTransaction` blindly overwrote `fromOrgUnitId = user.orgUnitId` even when cancelling due to `STALE_SOURCE_UNIT`, did not revalidate `createdById` authority (`ACTOR_UNAUTHORIZED`), and did not verify origin unit `active` status on temporary return. |
| `F15-04` | HIGH | **CONFIRMED & FIXED** | ORG-03, ORG-04, ORG-05 | `backend/src/admin/org-units/dto/org-unit.dto.ts`, `org-units.service.ts` (`checkParent`, `update`) | `UpdateOrgUnitDto` lacked `@MaxLength` bounds on `code`/`address`/`phone` and rejected `parentId: null` / `managerUserId: null` (preventing moving a unit to root or clearing a manager). `checkParent` did not reject creating/activating a unit under an inactive parent. |
| `F15-05` | MEDIUM | **CONFIRMED & FIXED** | ORG-08 | `backend/src/admin/org-units/org-units.service.ts` (`import`) | `import()` ran lookup outside `RbacService.mutate`, checked `org_unit:update` outside the transaction, and returned raw `error.message` (risking Prisma internals leakage). |
| `F15-06` | MEDIUM | **CONFIRMED & FIXED** | ORG-09 | `backend/src/admin/org-units/org-units.service.ts` (`remove`) | `remove()` checked `_count.children` and `_count.users` but ignored `outgoingTransfers` (which uses `onDelete: SetNull`, silently erasing `fromOrgUnitId` historical references). Now blocks `409` if `incomingTransfers > 0 || outgoingTransfers > 0`. |
| `F15-07` | MEDIUM | **CONFIRMED & FIXED** | ORG-01, ORG-07 | `backend/src/admin/org-units/org-units.controller.ts`, `org-units.service.ts` (`list`, `members`) | `GET /admin/org-units` and `GET /admin/org-units/:id/members` lacked `Cache-Control: private, no-store`. `list` `memberCount` and `members()` did not filter by active `'default-academic'` membership, and `list` lacked cycle guards (`visited` / `depth < 50`) for corrupted DB rows. |
| `F15-08` | MEDIUM | **CONFIRMED & FIXED** | ORG-10, ORG-16 | `backend/src/admin/enterprise-users/enterprise-users.service.ts` | Direct `orgUnitId` changes via `POST /admin/users` or `PATCH /admin/users/:id` did not validate `OrgUnit.active` and did not write `USER_ORG_UNIT_CHANGE` `AuditLog`. |
| `F15-09` | MEDIUM | **CONFIRMED & FIXED** | ORG-17 | `frontend/app/admin/org-units/page.tsx`, `OrgUnitMembers.tsx`, `TransferEmployeeModal.tsx`, `OrgUnitModal.tsx` | `OrgUnitsPage` issued a duplicate initial fetch when `search === ''` and did not reset state on account switch; `OrgUnitMembers` flashed skeleton on refresh; `TransferEmployeeModal` and `OrgUnitModal` did not distinguish uncertain timeout/network outcomes (`isUncertainOutcome`) to refresh authoritative state. |
| `F15-10` | LOW | **VERIFIED AS-IS** | ORG-04, ORG-13 | `backend/src/rbac/rbac.service.ts`, `org-unit-transfer.service.ts` | `RbacService.mutate` serializes all tree and transfer mutations via `SELECT "id" FROM "TenantConfig" WHERE "id" = 'default' FOR UPDATE`, preventing reciprocal tree cycles (Case A) and duplicate transfer execution (Case B). |
| `F15-11` | INFO | **COMPLETED (`D15-01`..`D15-05`)** | ORG-02, ORG-05, ORG-06, ORG-09, ORG-11, ORG-12, ORG-15 | Cross-module | All five business decisions (`D15-01`..`D15-05`) and five focused technical follow-ups implemented and verified (Section 3). |

---

## 2. Canonical Reference Tables

### Table 1 — OrgUnit Permissions & Management Authority
| Operation | Route | Required Permission | Additional Authority / Scope Rule |
| --- | --- | --- | --- |
| List tree & counts | `GET /admin/org-units` | `org_unit:view` | Active `'default-academic'` membership; `private, no-store` |
| Unit members & MBTI | `GET /admin/org-units/:id/members` | `org_unit:view` | Active `'default-academic'` membership; `private, no-store` |
| Create unit | `POST /admin/org-units` | `org_unit:create` | `managerAccount` also requires `employee:create` (+ managed parent if non-admin); `managerUserId` requires `employee:update` + managed parent + `assertBelow` + `assertCanControl`; `active: false` requires System Admin |
| Update / metadata / move / archive | `PATCH /admin/org-units/:id` | `org_unit:update` | Metadata (`nameI18n`, `code`, `address`, `phone`, `type`) is global for `org_unit:update`; changing `parentId` (incl. `null`) or `active` requires System Admin (`403`); changing/clearing `managerUserId` requires `employee:update`, non-self, `assertBelow`, `assertCanControl`, and `targetUnitId in managedOrgUnitIds` for non-admin |
| Reorder siblings | `PATCH /admin/org-units/:id/reorder` | `org_unit:update` | Revalidated inside `RbacService.mutate`; does not change `parentId` |
| Import CSV/rows | `POST /admin/org-units/import` | `org_unit:create` (route) + `org_unit:update` (existing code) | **Per-row transaction** inside `RbacService.mutate` (valid rows commit independently; failed rows return sanitized error); enforces identical `D15-01` structural/manager rules |
| Delete unit | `DELETE /admin/org-units/:id` | `org_unit:delete` | Blocked `409 ORG_UNIT_IN_USE` if children, users, transfer history, `CourseAssignmentRule`, `AssessmentAssignment`, `Announcement`, or `PersonalitySettings` references exist |
| Create transfer | `POST /admin/org-units/transfers` | `org_unit:update` + `employee:update` | `assertBelow` + `assertCanControl` + active academic membership on actor & employee |
| Cancel scheduled transfer | `POST /admin/org-units/transfers/:id/cancel` | `org_unit:update` + `employee:update` | `RbacService.mutate` (`TenantConfig FOR UPDATE`), `assertBelow` + `assertCanControl`, `status === 'SCHEDULED'` and `startDate > today` (UTC), transitions to `CANCELLED`, writes `ORG_UNIT_TRANSFER_CANCEL` `AuditLog`; does not require active destination |

### Table 2 — Tree Structure, CRUD & Validation
| Field | Validation / Constraint | Source |
| --- | --- | --- |
| `code` | Trimmed, non-empty, `MaxLength(64)`, unique (`409`) | `org-unit.dto.ts`, `org-units.service.ts` |
| `nameI18n` | Object with `vi`/`zh-TW`/`en` strings, >= 1 non-empty | `roles.service.ts` (`validateName`) |
| `type` | `'DEPARTMENT' | 'BRANCH'` | `org-unit.dto.ts` |
| `parentId` | `string | null`, must exist, acyclic, active if unit active | `org-units.service.ts` (`checkParent`) |
| `address` / `phone` | Optional string, `MaxLength(255)` / `MaxLength(50)` | `org-unit.dto.ts` |
| `active` / `sortOrder` | Boolean / Int | `org-unit.dto.ts` |
| `managerUserId` | `string | null`, active `'default-academic'` user | `org-units.service.ts` (`validateManagerAssignment`) |

### Table 3 — Parent Changes & Subtree Movement
| Case | Behavior |
| --- | --- |
| Self-parent (`parentId === id`) | Rejected `400 Circular org-unit ancestry` |
| Descendant-parent (`A -> B -> C`, set `A.parentId = C`) | Rejected `400 Circular org-unit ancestry` |
| Move to root (`parentId: null`) | Allowed (`UpdateOrgUnitDto` accepts `null`) |
| Move under inactive parent (while unit active) | Rejected `400 Parent unit must be active` |
| Reciprocal concurrent move (`X->Y` vs `Y->X`) | Serialized by `TenantConfig FOR UPDATE`; one `200`, one `400` |
| Sibling reorder (`up`/`down`) | Swaps `sortOrder` among siblings; does not change `parentId` or managers |

### Table 4 — Manager Assignment & Scope Escalation Protection
| Attack / Edge Case | Protection |
| --- | --- |
| Self-assignment (`managerUserId === actor.id`) by non-admin | Rejected `403` |
| Assigning manager to unit outside `managedOrgUnitIds` by non-admin | Rejected `403` |
| Assigning manager without `employee:update` by non-admin | Rejected `403` |
| Assigning peer/higher-level user as manager by non-admin | Rejected `403` (`assertBelow`) |
| Assigning inactive or non-academic user as manager | Rejected `400` |
| Manager transferred out of unit (`move()`) | Clears `managerUserId = null` on `fromOrgUnitId` if they managed it |

### Table 5 — Member-List & Reporting Scope
| Surface | Scope & Filtering |
| --- | --- |
| `GET /admin/org-units` | `memberCount` counts `users` with active `'default-academic'` membership |
| `GET /admin/org-units/:id/members` | Filters `orgUnitId = id` + active `'default-academic'` membership; `private, no-store` |
| `GET /team-center/*` | Uses `TeamScopeService.getManagedOrgUnitIds(userId)` (active `OrgUnit` + active `User` + active `'default-academic'` membership, recursive CTE `depth < 20`) |
| `GET /admin/overview/reports/*` | `Role.isSystemAdmin` global in `'default-academic'`; others require `managedOrgUnitIds` |

### Table 6 — CSV Import & Organizational Lifecycle
| Aspect | Behavior |
| --- | --- |
| Format & Limits | `csv` (`MaxLength(2,000,000)`) or `rows` (`ArrayMaxSize(1000)`), UTF-8 BOM stripped, duplicate headers rejected |
| Partial vs Atomic | **Per-row transaction** (`RbacService.mutate` per row): valid rows commit independently and invalid rows return sanitized errors without rolling back earlier rows |
| Archive (`active: false`) | System Admin only; non-cascading; blocked `409 ORG_UNIT_ARCHIVE_BLOCKED` inside `TenantConfig FOR UPDATE` if subtree has active descendants, active academic employees, `SCHEDULED` transfers, or `ACTIVE` temporary transfers (`endDate != null`). Completed/active permanent transfers (`endDate: null`) do not block archival |
| Restore (`active: true`) | System Admin only; requires active acyclic ancestor chain (`checkParent`) and revalidates retained `managerUserId` (`400 ORG_UNIT_INVALID_MANAGER` if inactive/non-academic); never silently restores employee roles |
| Hard Delete (`DELETE /admin/org-units/:id`) | Blocked `409 ORG_UNIT_IN_USE` if `children > 0`, `users > 0`, `incomingTransfers > 0`, `outgoingTransfers > 0`, `CourseAssignmentRule.orgUnitIds`, `AssessmentAssignment.orgUnitIds`, `Announcement.targetOrgUnitIds`, or `PersonalitySettings.targetOrgUnitIds` reference the unit |

### Table 7 — Immediate & Scheduled Transfer Eligibility
| Rule | Enforcement |
| --- | --- |
| Actor | Active user, active `'default-academic'` membership, `org_unit:update` + `employee:update`, `assertBelow` + `assertCanControl` |
| Employee | Active user, active `'default-academic'` membership (`400 TRANSFER_INACTIVE_USER`) |
| Destination | Exists (`404`), `active === true` (`400 TRANSFER_INACTIVE_DESTINATION`), `!== current.orgUnitId` (`400 TRANSFER_SAME_UNIT`) |
| Dates | `YYYY-MM-DD` UTC calendar day; `endDate >= today` (`TRANSFER_END_DATE_PAST`), `endDate >= startDate` (`TRANSFER_INVALID_DATES`) |
| Overlap | Blocks overlapping `SCHEDULED` / `ACTIVE` transfers (`409 TRANSFER_OVERLAP`) |

### Table 8 — Transfer States & Allowed Transitions
| From Status | Event | To Status | Side Effects |
| --- | --- | --- | --- |
| *(new)* | `startDate <= today` | `ACTIVE` | Immediate `move()`, `AuditLog` (`HTTP`) |
| *(new)* | `startDate > today` | `SCHEDULED` | `AuditLog` (`HTTP`), `User.orgUnitId` unchanged |
| `SCHEDULED` | `startDate <= today` & `endDate < today` | `CANCELLED` | Expired never-applied window (`reason: 'TRANSFER_WINDOW_EXPIRED'`); no `User.orgUnitId` move or manager removal |
| `SCHEDULED` | `startDate <= today` & eligible | `ACTIVE` | `moveUserOrgUnit()`, `fromOrgUnitId` confirmed, `AuditLog` (`SYSTEM`), post-commit `AUTO_ENROLL` reconciliation |
| `SCHEDULED` | `startDate <= today` & ineligible (`INACTIVE_DESTINATION`, `INACTIVE_USER`, `ALREADY_IN_DESTINATION`, `STALE_SOURCE_UNIT`, `ACTOR_UNAUTHORIZED`) | `CANCELLED` | Preserves original `fromOrgUnitId`, `AuditLog` (`SYSTEM`, `reason`) |
| `SCHEDULED` | `POST /admin/org-units/transfers/:id/cancel` (`startDate > today`) | `CANCELLED` | Preserves `fromOrgUnitId`, `toOrgUnitId`, dates, creator; `User.orgUnitId` unchanged; `ORG_UNIT_TRANSFER_CANCEL` `AuditLog` |
| `ACTIVE` | `endDate < today` | `COMPLETED` | Returns to `fromOrgUnitId` only if full origin ancestry active (`hasActiveOrgUnitAncestry`), user active with academic membership, and `user.orgUnitId === toOrgUnitId`; else logs `returnSkippedReason` |

### Table 9 — Worker Timing, Recovery & Concurrency
| Parameter / Case | Actual Behavior |
| --- | --- |
| Worker flag & interval | `ORG_UNIT_TRANSFER_WORKER_ENABLED !== 'false'`, `60_000ms` interval + startup tick, in-process `running` guard + DB `TenantConfig FOR UPDATE` |
| Timezone | UTC calendar day (`transferToday()` = `YYYY-MM-DDT00:00:00.000Z`) |
| Missed boundaries | `syncInTransaction` sorts all due starts and returns chronologically (`at`, `start`, `id`) |
| Multi-worker / race | Serialized via `RbacService.mutate` (`TenantConfig FOR UPDATE`) |

### Table 10 — Live Authorization Before & After Transfers
| Change | Immediate Effect (Existing Sessions) |
| --- | --- |
| Employee transferred `Unit A -> Unit B` | Manager A loses Team Center / FL-07 / FL-10 / FL-12 / FL-13 scope for employee; Manager B gains scope if RBAC + `managedOrgUnitIds` match |
| Subtree moved `Parent A -> Parent B` | Ancestor scope updates immediately via `managedOrgUnitIds` CTE |
| Last managed unit removed (`managerUserId: null`) | Former manager receives `403` on Team Center and scoped admin routes |
| HR (`employee.*` only) | Retains global employee CRUD (`D14-01`), denied `403` on `/team-center/*` |

### Table 11 — Course/Program Assignment & Historical-Data Effects
| Data / Rule | Behavior on Transfer |
| --- | --- |
| `Enrollment`, `VideoProgress`, `HomeworkSubmission`, `AssessmentAttempt`, `Certificate` | Preserved intact (never deleted or reset) |
| OrgUnit-targeted `CourseAssignmentRule` / `AssessmentAssignment` | Evaluated dynamically against current `User.orgUnitId` + `ancestorIdsFor()` on read (`learner-dashboard.service.ts`, `mandatory-course.ts`) |
| `AUTO_ENROLL` existing `ACTIVE` enrollments | Preserved (independent entitlement per FL-03/FL-04) |

### Table 12 — Transaction Locking, Audit & Error Recovery
| Aspect | Implementation |
| --- | --- |
| Lock | `RbacService.mutate`: `SELECT "id" FROM "TenantConfig" WHERE "id" = 'default' FOR UPDATE` (20s timeout) |
| Audit actions | `ORG_UNIT_CREATE`, `ORG_UNIT_UPDATE`, `ORG_UNIT_REORDER`, `ORG_UNIT_DELETE`, `ORG_UNIT_TRANSFER`, `USER_ORG_UNIT_CHANGE` |
| FE uncertain outcome | `classifyApiError(err).isUncertainOutcome` shows `ambiguousOutcome` message and calls `onSaved()` to refresh without auto-retrying |

---

## 3. Approved Business Decisions (`D15-01`..`D15-05`) & Technical Semantics

1. **`D15-01` — Global Administrative Ops vs Protected Structural & Authority Mutations:**
   - Central academic admins with `org_unit:*` retain global administrative CRUD in `'default-academic'` (view tree/members, create ordinary units, edit metadata, reorder siblings, delete empty unreferenced units).
   - Only `Role.isSystemAdmin` may change `parentId` (including moving to root `null`), archive (`active: false`), or reactivate (`active: true`), enforced identically on `PATCH`, `POST` (`active: false`), and `POST /admin/org-units/import`.
   - Manager assignment and removal (`managerUserId`, including `null`) require `employee:update`, non-self, `managedOrgUnitIds` scope, `assertBelow`, and `assertCanControl` on both candidate and any replaced/cleared existing manager.
   - Global employee transfers (`org_unit:update` + `employee:update` + `assertBelow` + `assertCanControl`) remain intentional HR workflows and intentionally update current `TeamScopeService` learner reporting scope without expanding MBTI/FL-29 visibility.
2. **`D15-02` — Safe Archiving, Restoration & Hard Deletion:**
   - Archiving is non-cascading and rejected with `409 ORG_UNIT_ARCHIVE_BLOCKED` inside `TenantConfig FOR UPDATE` when the unit or subtree has active descendants, active academic employees, `SCHEDULED` transfers, or `ACTIVE` temporary transfers (`endDate != null`). Permanent transfers (`endDate: null`) do not block archival.
   - Reactivation requires active acyclic ancestry and revalidates retained `managerUserId` (`400 ORG_UNIT_INVALID_MANAGER` if invalid).
   - Hard deletion returns `409 ORG_UNIT_IN_USE` for child units, users, incoming/outgoing transfers, `CourseAssignmentRule.orgUnitIds`, `AssessmentAssignment.orgUnitIds`, `Announcement.targetOrgUnitIds`, and `PersonalitySettings.targetOrgUnitIds`.
3. **`D15-03` — Scheduled Transfer Cancellation (`POST /admin/org-units/transfers/:id/cancel`):**
   - Serialized via `RbacService.mutate` (`TenantConfig FOR UPDATE`) against worker execution; requires `org_unit:update` + `employee:update` + `assertBelow` + `assertCanControl`.
   - Allowed only while `status === 'SCHEDULED'` and `startDate > transferToday()` (UTC); does not require active destination; preserves `fromOrgUnitId`, `toOrgUnitId`, dates, and creator; transitions to `CANCELLED` and writes `ORG_UNIT_TRANSFER_CANCEL` `AuditLog`. No direct rescheduling endpoint (cancel + create new).
4. **`D15-04` — Manager Authority During Employee Movement (`moveUserOrgUnit`):**
   - Every applied movement (immediate transfer, scheduled transfer, temporary return, and direct `PATCH /admin/users/:id` `orgUnitId` update) clears `managerUserId` only on the actual departing unit (`fromOrgUnitId`), preserves other managed units, never grants destination management, never restores removed authority on return, and is a no-op when `orgUnitId` has not changed.
5. **`D15-05` — Post-Commit `AUTO_ENROLL` Reconciliation & Guarantees:**
   - Runs **after commit** (outside `TenantConfig FOR UPDATE`) via `EnrollmentTargetsService.reconcileAutoEnrollForUsers` on committed placement: immediate transfers, scheduled/worker moves, temporary returns, direct `PATCH /admin/users/:id` `orgUnitId` changes, and System Admin subtree `parentId` moves (bounded synchronously to `MAX_SUBTREE_RECONCILE_USERS = 100` active academic users; larger subtrees log a warning and rely on manual assignment sync / read-time visibility).
   - Re-reads committed `User.orgUnitId` and ancestor chain, evaluates `AUTO_ENROLL` course and published program rules (`PUBLISHED` `'default-academic'` courses only), reuses `EnrollmentTargetsService.enroll()` (`skipDuplicates`), never touches `SELF_ENROLL`, never rolls back committed transfers on sync error (eventual-consistency window if post-commit sync fails), and never deletes/resets historical `Enrollment`, `VideoProgress`, `HomeworkSubmission`, `AssessmentAttempt`, or `APPROVED` `Certificate`.
6. **UTC & Tree Depth Semantics:**
   - Worker runs every `60s`; `startDate` and `endDate` are inclusive UTC calendar days (`00:00 UTC = 07:00 Vietnam`); temporary return runs after `endDate`. DTO + `parseUtcCalendarDate` reject impossible calendar dates (`2026-02-30`).
   - `managedOrgUnitIds` and `OrgUnitsService.list()` remove artificial depth caps (`depth < 20` / `depth >= 50`) while preserving cycle guards (`NOT (o.id = ANY(tree.path))` / `visited`).

---

## 4. Verification Summary

- **Runtime:** Node `v24.24.0` (matches `.nvmrc` `24`), pnpm `10.28.2`.
- **Backend TypeScript (`backend/` `npx tsc --noEmit`):** PASS
- **Frontend TypeScript (`frontend/` `npx tsc --noEmit`):** PASS
- **Backend Unit (`enrollment-targets.service.spec.ts`):** PASS (`1/1`)
- **Backend Isolated PostgreSQL E2E (`InternalApiKeyGuard` enabled, temp schemas):**
  - `test/admin-org-rbac.e2e-spec.ts`: PASS (`2/2`)
  - `test/org-unit-transfers.e2e-spec.ts`: PASS (`1/1`)
  - `test/fl15-org-units-security.e2e-spec.ts`: PASS (`8/8`, covering Cases A/B/C/D, `D15-01`..`D15-05`, `cancel` vs `sync` race, expired windows, and 23-level deep tree)
- **Frontend Lint (`pnpm --filter lets-learn-web-frontend lint`):** FAIL (pre-existing environment missing `eslint-plugin-import`; not re-run)
- **Frontend Playwright (`frontend/tests/fl15-org-units.spec.ts`):** Not re-run live in this session (pre-existing mocked-API browser smoke test).
