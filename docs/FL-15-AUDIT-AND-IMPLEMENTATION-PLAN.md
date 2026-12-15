# FL-15 Audit and Implementation Plan — Organizational Tree and Employee Transfers

**Branch:** `fix/fl-15-org-units-transfers`
**Baseline:** `def469de17b137845b33a287afcb9ac9d9e04a22` (`fix/fl-14-users-roles-rbac`)
**Status:** `NEEDS BUSINESS APPROVAL` (5 pending business decisions `D15-01`..`D15-05`; all independently actionable security & integrity fixes implemented and verified).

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
| `F15-11` | INFO | **NEEDS BUSINESS DECISION** | ORG-02, ORG-05, ORG-06, ORG-09, ORG-11, ORG-12, ORG-15 | Cross-module | Five policy questions (`D15-01`..`D15-05`) require Product Owner sign-off (listed in Section 3). |

---

## 2. Canonical Reference Tables

### Table 1 — OrgUnit Permissions & Management Authority
| Operation | Route | Required Permission | Additional Authority / Scope Rule |
| --- | --- | --- | --- |
| List tree & counts | `GET /admin/org-units` | `org_unit:view` | Active `'default-academic'` membership; `private, no-store` |
| Unit members & MBTI | `GET /admin/org-units/:id/members` | `org_unit:view` | Active `'default-academic'` membership; `private, no-store` |
| Create unit | `POST /admin/org-units` | `org_unit:create` | `managerAccount` also requires `employee:create` (+ managed parent if non-admin); `managerUserId` requires `employee:update` + managed parent + `assertBelow` |
| Update / move / assign manager | `PATCH /admin/org-units/:id` | `org_unit:update` | Changing `managerUserId` requires `employee:update`, non-self, `assertBelow`, and `targetUnitId in managedOrgUnitIds` for non-admin |
| Reorder siblings | `PATCH /admin/org-units/:id/reorder` | `org_unit:update` | Revalidated inside `RbacService.mutate` |
| Import CSV/rows | `POST /admin/org-units/import` | `org_unit:create` (route) + `org_unit:update` (existing code) | Per-row transaction inside `RbacService.mutate` |
| Delete unit | `DELETE /admin/org-units/:id` | `org_unit:delete` | Blocked `409` if children, users, or transfer history exist |
| Create transfer | `POST /admin/org-units/transfers` | `org_unit:update` + `employee:update` | `assertBelow` + `assertCanControl` + active academic membership on actor & employee |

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
| Partial vs Atomic | Per-row transaction (`RbacService.mutate` per row); valid rows commit, invalid rows return sanitized error |
| Archive (`active: false`) | Allowed; preserves users, historical transfers, enrollments, and certificates |
| Hard Delete (`DELETE /admin/org-units/:id`) | Blocked `409` if `children > 0`, `users > 0`, `incomingTransfers > 0`, or `outgoingTransfers > 0` |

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
| `SCHEDULED` | `startDate <= today` & eligible | `ACTIVE` | `move()`, `fromOrgUnitId` confirmed, `AuditLog` (`SYSTEM`) |
| `SCHEDULED` | `startDate <= today` & ineligible (`INACTIVE_DESTINATION`, `INACTIVE_USER`, `ALREADY_IN_DESTINATION`, `STALE_SOURCE_UNIT`, `ACTOR_UNAUTHORIZED`) | `CANCELLED` | Preserves original `fromOrgUnitId`, `AuditLog` (`SYSTEM`, `reason`) |
| `ACTIVE` | `endDate < today` | `COMPLETED` | Returns to `fromOrgUnitId` only if origin active, user active, and `user.orgUnitId === toOrgUnitId`; else logs `returnSkippedReason` |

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

## 3. Business Decisions Requiring Approval (`NEEDS BUSINESS DECISION`)

1. **`D15-01` — Scoped vs Global `org_unit.*` Administration:** Currently `org_unit:create/update/delete` is global for `hr` and `hq_manager` (except manager assignment, which is now scoped to `managedOrgUnitIds` for non-System Admins). Confirm whether non-admin roles with `org_unit:*` should also be restricted to their `managedOrgUnitIds` for unit CRUD and subtree moves, or remain global for central HR.
2. **`D15-02` — Archiving Units with Active Children / Employees / Pending Transfers:** Currently `active: false` is permitted on any unit without cascading to children, users, or pending transfers (pending transfers to an archived destination auto-cancel at execution time). Confirm whether archiving a parent should be blocked or cascaded when active children or employees exist.
3. **`D15-03` — Scheduled Transfer Cancellation & Rescheduling API:** Currently there is no `DELETE /admin/org-units/transfers/:id` or `PATCH /admin/org-units/transfers/:id` endpoint to cancel or reschedule a `SCHEDULED` transfer before its `startDate`. Confirm whether to add explicit cancel/reschedule endpoints.
4. **`D15-04` — Coupled Manager Authority on Transfer:** Currently `move()` clears `managerUserId` only on `fromOrgUnitId` (the unit the user is leaving), leaving any other managed units intact. Confirm whether transferring a manager should clear all `managedOrgUnitIds` or only `fromOrgUnitId`.
5. **`D15-05` — Automatic `AUTO_ENROLL` Reconciliation on Transfer:** Currently new OrgUnit mandatory rules appear immediately on learner dashboard read, without a background worker auto-creating `Enrollment` rows on transfer. Confirm whether lazy read-time visibility + manual assignment sync is sufficient.

---

## 4. Verification Summary

- **Backend TypeScript (`tsc --noEmit`):** PASS
- **Backend Build (`pnpm --filter lets-learn build`):** PASS
- **Backend Isolated PostgreSQL E2E:**
  - `test/admin-org-rbac.e2e-spec.ts`: PASS
  - `test/org-unit-transfers.e2e-spec.ts`: PASS
  - `test/fl15-org-units-security.e2e-spec.ts`: PASS (4/4 test groups including real overlapping PostgreSQL transactions Cases A, B, C, D and live cross-flow scope)
- **Frontend TypeScript (`tsc --noEmit`):** PASS
- **Frontend Build (`pnpm --filter lets-learn-web-frontend build`):** PASS (verified below)
- **Frontend Lint (`pnpm --filter lets-learn-web-frontend lint`):** FAIL (pre-existing environment missing `eslint-plugin-import`)
- **Frontend Playwright (`frontend/tests/fl15-org-units.spec.ts`):** Created; mocked-API browser smoke test (requires running Next.js server).
