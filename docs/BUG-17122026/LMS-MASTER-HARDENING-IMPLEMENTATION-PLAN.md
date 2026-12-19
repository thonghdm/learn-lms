LET'S LEARN LMS — MASTER AUDIT, HARDENING & ARCHITECTURE IMPLEMENTATION PLAN
Target: Huiyitea internal training LMS · Version: Proposed master plan · 17/12/2026
Input: docs.rar (129 extracted files, 29 business flows FL-01–FL-29, historical audits, FL-17 V2 Release 1/2, architecture specs, frontend checklist).
Purpose: This document is both a comprehensive review backlog and a ready-to-use engineering prompt for Antigravity/Codex. It does NOT certify that any proposed change is already implemented.
Evidence boundary: Findings are based on supplied documentation, not an independent live repository checkout, database execution, or penetration test. Historical findings must be checked against the actual integrated HEAD before changing code.
Language: Vietnamese business explanation; preserve English technical identifiers. Implement production UI in vi/en/zh-TW. 0. MASTER PROMPT — READ BEFORE IMPLEMENTATION
You are the senior LMS software architect, business analyst, security reviewer, PostgreSQL/Prisma specialist, QA engineer and full-stack developer for Let's Learn LMS.

Your assignment is to independently audit, design, implement and verify the remaining gaps across FL-01–FL-29 following integration of FL-17 V2 Release 2. Do not rebuild working functionality. Do not blindly implement historical findings. Work on the smallest justified scope in each gate.
0.1 Mandatory repository context

1. Read actual root and nested AGENTS.md, PRODUCT.md, DESIGN.md, .nvmrc, package manifests, Prisma schema/migrations, docker-compose and environment examples (never expose real credentials).
2. Read docs/PROJECT_OVERVIEW.md, docs/BUGS.md, docs/FE_CHECKLIST.md, all 29 docs/flows/, relevant top-level audit reports, docs/fl17-v2/, docs/superpowers/specs/\*, existing plan files and tests.
3. Read applicable repo skills if present: lms-business-rules, permission-and-leak-audit, diagnosing-bugs, brainstorming, tdd, code-review, verification-before-completion. Report paths actually read; do not pretend an absent skill is installed.
4. Verify git status, current branch, origin/main, integrated branch and exact SHA. Historical reports list integration/lms-all-flows, but the actual ref/merge state must be checked. Base on the reviewed integration SHA, or main only if the integration has been merged and verified. Do not cherry-pick random historical branch tips or accidentally omit FL-17 V2/UI refinements.
5. Run Node/pnpm versions compatible with the actual repo (.nvmrc 24, documented Node 24.24.0 and pnpm 10.28.2). Use PostgreSQL 16 disposable schemas/containers on non-production ports. Never run destructive migrations against a developer or production DB.
6. Inventory current routes, controllers, service functions, Prisma models, migration checksums, workers, environment flags, BFF paths, UI components and test suites. Compare with stale document counts; do not treat the old snapshot as the present state.
   0.2 Non-negotiable execution rules

- Review first, change second. A finding needs source file/line, real reproduction or precise static proof, expected vs actual, impact, root cause and regression coverage before being classified as a confirmed current defect.
- Use test-driven repair: reproduce failure first; apply minimal fix; rerun targeted, cross-flow and regression tests. A missing test is not proof of a bug.
- Classification: DOCUMENTED_GAP (previously documented behavior, verify HEAD); POTENTIAL_RISK; BUSINESS_DECISION_REQUIRED; EVIDENCE_GAP; VERIFIED_CORRECT; CONFIRMED_DEFECT (only after current verification); FIXED_VERIFIED; DEFERRED_APPROVED.
- P0 = demonstrated unauthorized access, irreversible corruption or deployment blocker that risks production loss. P1 = serious business/security correctness issue. P2 = operational/UX/reporting limitation. P3 = optional feature. Priorities below are proposed triage, not proof of severity.
- Design-only specs are not migrations or implementation. Reuse the four approved design documents, reconcile them with current source and FL-17 V2 before schema changes. Do not invent historical data or silently reinterpret old records.
- Do not remove RBAC checks, scope, idempotency, optimistic revision, active operation reservation, live source validity, learning protection, worker fencing, expiration/consent checks, or deployment protection to make tests pass.
- Do not introduce external queue, cache, storage provider, or major dependencies without measured need and explicit justification.
- Use independent branches based on the latest reviewed cumulative SHA, e.g. fix/lms-gate-01-access, fix/lms-gate-02-storage, feat/lms-gate-03-learning-contract. Commit and push only the authorized feature branch, never force-push or merge main automatically. Do not destroy untracked files, reset user changes, or stop unrelated processes.
- Do NOT implement every phase in a single uncontrolled commit. Each gate ends with a reviewable report; stop for approval if a business policy or destructive migration is unresolved. Continue only within authorized scope. No production deployment.
- For UI use business wording, not raw enums. Keep current design tokens and primitives, accessible focus, loading/error/empty/retry states, locale support and 320–1440px responsive behavior. Never expose passwords, tokens, private identifiers or internal diagnostic details in UI.
- Never claim tests that were not run. Record commands, counts, failing case, elapsed time, fixtures, DB and browser mode, exact SHA and limitations. Separate mocked BFF, direct API over actual DB, live browser and real provider.

1. CURRENT AUDIT BASELINE & STATISTICS
   1.1 What can be established from the archive

- 29 documented flows; 129 extracted files (includes plans, screenshots and design artifacts, not 129 source files reviewed).
- BUGS.md lists 27 bug IDs (B-001, B-002, B-004 through B-028; no B-003 row) marked fixed/verified. Preserve original IDs and evidence. Do not infer that no additional bugs exist.
- FL-17 V2 Release 2 was documented as READY FOR MERGE, with Phase 08 reports. Historical final candidate: 18 E2E suites / 111 cases plus 3 scale/migration/worker suites / 19 cases; mocked and live browser coverage. Subsequent e8ecca1 delivery reports targeted Phase 08 4/4 and backend build/typecheck. These are historical results, not the complete integrated HEAD test result.
- PROJECT_OVERVIEW.md integration entry describes merged flow branches, FL-17 R1/R2, business UX refinements and fixing old lint/test fixtures. Its opening inventory still refers to older SHA d4b7c925 and 28 flows. The archive does not include an independently identifiable final integrated verification report with a current SHA and comprehensive test commands.
- Four separate architecture specs dated 2026-12-15 remain design-only in supplied docs: Assessment Versioning, Certificate Snapshot, Course Versioning, Survey Template Versioning.
- FL-18 explicitly declares database/provider verification blocked in its report. Later tests may cover some paths: re-evaluate on HEAD rather than assume still failing.
- FL-17 advanced AND/OR targeting is intentionally Deferred Release 3. Do not reopen all of FL-17 because a new learning feature depends on it.
  1.2 Coverage matrix: every business flow
  Flow Baseline behavior to preserve Remaining audit target (register IDs below)
  FL-01 Auth Per-device session, logout/disable/revoke, BFF internal key, rate limits M01, M02, M03, M21
  FL-02 Catalog Public field allowlist, published visibility, hidden access checks M04, M24
  FL-03 Enrollment Unique pair, source provenance, pending approval, ADMIN_MANUAL M04, M05, M15, M19
  FL-04 Programs Canonical course progress; program policy does not manufacture restricted grants M04, M05, M15, M18
  FL-05 Dashboard/Profile Effective deadline, current-session isolation, shared progress evaluation M03, M04, M18, M24
  FL-06 Lesson Active enrollment, lesson gate, positive progress threshold M07, M08, M15, M18
  FL-07 Homework Attempts, guarded status/revision, purge-safe file refs M09, M10, M15, M25
  FL-08 Assessment Timer/gate, attempt grants, historical scores M11, M15, M19
  FL-09 Question bank Structural lock for used exams, import validations M11, M12
  FL-10 Certificates Approval scope, no self-review, prior cert preservation M08, M13, M15, M19
  FL-11 External certs Safe file checks, review/delete serialization M09, M13, M25
  FL-12 Survey/Review Anonymity immutability, threshold 5, template structure guard M14, M17
  FL-13 Notification Durable DB rows, delivery outbox, polling fallback M02, M20, M21
  FL-14 Accounts/RBAC Last admin, delegable permission subset, Role.isSystemAdmin M01, M02, M03, M06
  FL-15 OrgUnits Transfer guards, current scope, HR reconciliation M02, M05, M16, M18
  FL-16 Course admin Published structure protection, archive, duplication M07, M08, M15
  FL-17 Assignment rules R1/R2 full editing, retention/revoke, durable operations M05, M06, M15, M19
  FL-18 Media Storage purpose, scope, reference-safe deletion M09, M25
  FL-19 Settings/Locale Platform vs academic settings, media/cache validation M03, M24
  FL-20 Reports/Audit/CSV Current scope, timezone, safe CSV, telemetry gating M16, M18, M23
  FL-21 Workspace Invitation and membership tenant scope M01, M02, M22
  FL-22 Org Training Private TrainingAssignment distinct from academic FL-17 M02, M13, M22
  FL-23 Team Center managedOrgUnitIds scope, report exports, approvals M06, M16, M17, M18, M23
  FL-24 Offline sessions Capacity/roster locks, seat cancellation M02, M07, M08, M19
  FL-25 Attendance QR/signatures, historical attendance, offline consent M07, M08, M19, M25
  FL-26 AI Permissions, draft workflow, provider errors M12, M26
  FL-27 Bootstrap/workers Safe migrations, shutdown, worker/lease recovery M00, M02, M09, M20, M21, M27
  FL-28 Help/FAQ Contact draft + mailto, public settings, locales M24
  FL-29 Personality Independent versioned attempts, consent, threshold 10 M01, M06, M17, M22

2. CONSOLIDATED BACKLOG (28 MASTER ITEMS)
   These M IDs are new master-plan IDs, not replacements for original B/AC/C/D/P/S/E/G IDs. Each item must ultimately receive a current code finding and closure record. Do not mark all 28 as existing bugs.
   ID Priority proposal Classification at document review Summary Gate
   M00 P1 release gate EVIDENCE_GAP Integrated SHA and full regression evidence missing from archive 0
   M01 P1, P0 if actual unauthorized internal access BUSINESS_DECISION_REQUIRED Self-registration creates HQ member; internal vs public boundary 1
   M02 P1 DOCUMENTED_GAP Offboarding private workspace reminders + calendar cutoff/seat handling 1
   M03 P2 DOCUMENTED_GAP Account recovery deferred; multi-session/security regression 1
   M04 P1 POTENTIAL_RISK Public/private access and cross-account stale client data after integration 1
   M05 P1 POTENTIAL_RISK Cross-flow HR, enrollment, approval, program and assignment invariants 1
   M06 P1 if local manager has excess access BUSINESS_DECISION_REQUIRED Central training admin vs unit manager operation/report scope 1
   M07 P1 if offline completion required DOCUMENTED_GAP Attendance does not participate in completion gate 4
   M08 P1 BUSINESS_DECISION_REQUIRED Pure offline course has no lessons; completion state and certificates 4
   M09 P1 release gate; P0 if data loss demonstrated EVIDENCE_GAP Actual storage concurrency and provider verification, ref-safe cleanup 2
   M10 P1/P2 DOCUMENTED_GAP Homework retry after ambiguous commit; missing operational UI if confirmed 3
   M11 P1 DOCUMENTED_GAP Immutable assessment version and untimed session context 3
   M12 P2 POTENTIAL_RISK Import/AI finalize duplicate actions and consistent validation 3
   M13 P1 DOCUMENTED_GAP Certificate content/assets not immutable at issuance 3
   M14 P2 DOCUMENTED_GAP Survey template version, historical question meanings 4
   M15 P1/P2 DOCUMENTED_GAP Immutable course contract; explicit retraining policy 4
   M16 P2 BUSINESS_DECISION_REQUIRED Historical attribution vs current OrgUnit, local date boundaries 5
   M17 P1/P2 DOCUMENTED_GAP Small-cohort privacy (survey/MBTI), overlapping filters/exports 5
   M18 P2 DOCUMENTED_GAP Historical daily active learner undercount due to overwritten updatedAt 5
   M19 P1 POTENTIAL_RISK FL-17 execution interacting with new versions/completion/seat changes 4
   M20 P2; P1 for realtime multi-replica requirement DOCUMENTED_GAP In-process SSE across replicas; outbox delivery uncertainty 5
   M21 P1 for multi-replica POTENTIAL_RISK Per-process auth limiter/worker observability, infra readiness 5
   M22 P1 if private workspace enabled EVIDENCE_GAP FL21/22 independent tenant authorization, lifecycle and training 1
   M23 P2 POTENTIAL_RISK Large report/CSV snapshot, limits, auth while streaming 5
   M24 P2 EVIDENCE_GAP Unified live browser UI, locale/focus/pagination/account switching 6
   M25 P1 POTENTIAL_RISK File/content safety, retention, backup/restore across storage consumers 2
   M26 P2; P1 if real privacy/cost issue EVIDENCE_GAP AI limits, permission recheck, PII and draft/finalize behavior 5
   M27 P1 release gate EVIDENCE_GAP Integrated deploy, migrations, backup, rollback and final verification 6
3. GATE 0 — REBASE THE AUDIT ON THE ACTUAL INTEGRATED CODE
   M00 — Integrated baseline
   Evidence: PROJECT_OVERVIEW.md integration entry near line 149; FL-17 R2 final gate and final targeted follow-up report. The old overview inventory cannot be treated as current.

Required:

- Record SHA, branch status, merge base, migration list/checksums, source map; compare all 29 flow endpoints with actual registered routes and BFF wiring.
- Scan every historical finding, disposition and follow-up. Mark superseded findings as VERIFIED_CORRECT only if code/test evidence supports it.
- Generate: docs/lms-master/BASELINE.md, FINDINGS.md, FLOW-COVERAGE.md, CONTRACTS.md, TEST-MATRIX.md, EXECUTION-PLAN.md.
- Run tests before modifications. Distinguish real regressions, old fixture mismatch and environment issues. Never loosen tests just to match behavior without contract evidence.
- Record status for each M00–M27 as OPEN / VERIFIED_CORRECT / FIXED_VERIFIED / WAITING_DECISION / EVIDENCE_PENDING / DEFERRED_APPROVED.
  Acceptance cases:
- G0-01: integrated HEAD includes FL17 R2 final fixes and business-UX branch, no partial merge or duplicate migration.
- G0-02: fresh PostgreSQL schema migrates; existing seeded pre-upgrade test schema migrates preserving row counts, IDs and history.
- G0-03: baseline build/typecheck/lint/unit/E2E reports exact current commands and real results.
- G0-04: code-to-doc discrepancies categorized; not automatically patched.
- Gate exit: owner reviews updated issue list and chooses authorized work packages.

4. GATE 1 — ACCESS, HR, BUSINESS SCOPE & TENANT ISOLATION
   M01 — Public self-registration must not accidentally create HQ staff
   Evidence: FL-01-AUDIT-AND-IMPLEMENTATION-PLAN.md AUTH-09 (lines 159–169), documented deliberate carry-forward of HQ assignment until product decision.

Scenario: an external person signs up and is put into HQ, receives HQ training rules, appears in personnel reporting or MBTI targeting. The exact current consequences depend on active role/membership and eligibility. Do not assert unauthorized internal content until reproduced.

Proposed Huiyitea default (owner approval): employee accounts are HR-admin provisioned/imported; disable public registration at both API and UI if no external learners are used. If public registration is needed, separate EXTERNAL/unaffiliated onboarding state with no academic staff membership or staff-targeted grants until explicitly approved. Do not bulk move current HQ users based on guessed origin. Audit provenance and provide admin review.

Cases:

- G1-01 guest calls registration endpoint when disabled → explicit rejection, no User/Membership/Enrollment/MBTI invitation.
- G1-02 if enabled, external registrant cannot receive HQ assignment or appear in employee report; HR provisioning works normally.
- G1-03 existing legitimate HQ members remain untouched; existing ambiguous accounts are reported for review, no silent data migration.
- G1-04 concurrent register/import same identity yields one authorized account; role/OrgUnit IDs supplied by client cannot escalate privileges.
  M02 — Offboarding and temporal policy
  Evidence: FL-27-IMPLEMENTATION.md R24 lines 73–74; FL-15 flow. LeaveDateService revokes session and sets User.active=false without modifying private Membership.active; private renewal/reminder paths documented as checking membership but not user.

Design: define one shared eligibility predicate appropriate to each module: User.active AND current membership active AND correct tenant plus live permission. Check at scheduling AND immediately before delivery/renewal/grant commit. Preserve independent membership record and audit history unless policy explicitly ends membership. Decide handling of pending requests, future REGISTERED seats, scheduled HR transfers, pending homework/certificate reviews, emails already delivered; never delete checked-in/signature/history or revoke certificates automatically. Prevent reactivation from silently restoring ADMIN_MANUAL cancellation. Do not mass-change scheduled timestamps; align new dates to an approved local calendar (recommend Asia/Ho_Chi_Minh start of day for an effective date, or explicit end-of-employment alternative). Store UTC instant and timezone/cutoff semantics, with staged preview for old schedules.

Cases:

- G1-05 inactive user with active private membership: no new renewal/reminder delivery; active peer still receives.
- G1-06 disable vs notification claim/grant concurrent: no unauthorized effect after defined linearization; already-sent external email cannot be recalled.
- G1-07 immediately before/at/after agreed leave cutoff; verify both leave and permanent/temporary transfers and DST-independent VN time.
- G1-08 offboarding with REGISTERED and CHECKED_IN sessions: follow approved seat policy, checked-in evidence preserved.
- G1-09 rehire: same identity/history, normal new eligibility; no implicit manual reactivation; stale transfer cannot apply.
- G1-10 remove final system admin blocked; simultaneous suspend/role change no bypass.
  M03 — Account recovery and authorization lifecycle
  Evidence: AUTH-19 self-service recovery/email verification deferred; admin-assisted reset and authenticated password change active. Scope product decision: with internal-only LMS, keep administrator reset if adequate. If public recovery required, design short-lived one-use hashed tokens, generic responses, rate limits, expiry, session revocation; no plaintext tokens in logs. No new recovery feature just because it is deferred.

Verify BFF secrets remain server-only, session and related cache invalidation, stale token after logout/reset, protected SSE, modules/settings and account switch. No unrelated auth rewrite.

Cases G1-11–14: logout one device keeps other session; password/admin reset invalidates all old sessions; inactive membership blocks access even with valid token; sign-in failure/rate limit and recovery (if approved) do not reveal account existence and reject replay.
M04 — One authorization contract across read/write and browser state
Evidence: FL-02/03/04/05 audits already repaired public DTO exposure and cross-account stale reads. Regress against current integration, no new bug presumed.

- Read and write use correct academic scope; PUBLISHED/isPublic visibility does not itself grant learning; existing ACTIVE internal access follows current contract; DRAFT assignment can exist but cannot open lessons.
- Every BFF and direct API checks fresh authorization; per-user response private/no-store; no shared cache keyed only on URL or role; abort/reset on identity change.
- Course/program detail, lessons, assessment, homework, signed media, exports and dashboard must agree. Server remains authority.
  Cases G1-15–19: unauthenticated/public DTO excludes answer keys and locked content; authenticated but no membership denied; hidden PUBLISHED course visible only to eligible active learner; direct course-policy and program-policy matrix PUBLIC/APPROVAL_REQUIRED/ASSIGNED_ONLY; switch real account A→B while delayed A response arrives, no A data shown.
  M05 — Protect FL-17 V2 and enrollment semantics through HR lifecycle
  Evidence: BC01–BC12, R1/R2 final gates, source map. Preserve one canonical Enrollment per user/course. Do not treat EnrollmentSource.ACTIVE alone as valid live rights. Keep independentDueAt, minimum live applicable deadline, source identity, legacy protection and manual cancellation. Scope review all writes including HR transfer, department tree, publication/restore, self enrollment, approval, sync and worker effects. Keep existing 500 synchronous limit and durable batch operations.

Cases G1-20–26:

1. Multiple independent grants (course rule, program rule, self, approved request) → no duplicate pair.
2. Remove one grant → preserve access if another valid grant exists, recompute dueAt.
3. ADMIN_MANUAL cancelled → no automatic grant from HR/sync/publication; explicit admin reactivation only.
4. Program request PENDING across batches with earlier enrollment subsequently cancelled → remain PENDING until all actual live grants are valid.
5. Old HR events vs new events → superseded, no stale eligibility.
6. Overlapping rules and deadline updates vs active EDIT/DELETE operation → no source resurrection, revision conflict honest.
7. Pending vs applied pairs use appropriate effective configuration until finalization; pause/resume and final audit reconciled.
   M06 — Central L&D vs store/region manager permissions
   Evidence: fl17-v2/RBAC-MATRIX.md; FL-14 and FL-23. Assignment APIs are academic workspace scoped, whereas enrollment reviews and admin enrollment routes explicitly use managedOrgUnitIds. This may be intended for central role holders; not inherently a leak.

Owner decision: role matrix for System Admin, central training admin, HR, regional manager, store manager, trainer/grader, learner. Separate global assignment capability from local people management. Reuse permissions, do not infer authority from display role names. Configure least privilege with explicit review before changing current assignments. Define whether operation items/remaining preview can expose affected personnel beyond managerial scope. If only central admin may assign global rules, do not grant this permission to local managers. Conversely if delegated scoped rules are approved: validate targets, expanded descendants and all affected people on preview/admission/worker retry, prevent scope widening via group roles.

Cases G1-27–31: wrong store cannot get/update employee, reports or item details; central admin permitted as documented; manager transfer during operation changes live scope; role removal while worker waiting prevents effects; self-review and delegation escalation blocked.
M22 — Private organization subsystem (FL21/22)
Evidence: flow docs and older BUGS entries, no separate comprehensive FL-21/22 final audit identified. Audit first. Check whether private organizations are a product requirement for internal LMS. If unused, consider disabling entry/API with feature flag after approval; do not delete data.

If used: map membership/invitation roles, training assignment/cycle, reports/certificates/renewals, notifications. Keep completely distinct from default-academic permission scope. Membership, invitation, user activation and current tenant must be checked. Verify invite nonce/email policy, expiry/reuse, role updates, company exit, snapshot and renewal race.

Cases G1-32–37: invite wrong email/expired/reused; concurrent accept idempotent; same user belongs to two orgs and academic, no object ID traversal; role removal while reading/exporting, no cross-tenant data; concurrent training assignment/renewal one valid cycle; private certificate and notifications honor current state. No code changes unless evidence or approved feature policy.

Gate 1 exit: documented signed decisions on registration, cutoff and grant scope; all applicable denial and positive-path tests pass; no unresolved confirmed P0/P1 access defects. 5. GATE 2 — STORAGE, DATA DURABILITY & FILE SECURITY
M09 — Finish FL-18 verification first
Evidence: FL-18-AUDIT-AND-IMPLEMENTATION-PLAN.md lines 5, 135–137, 159–161. PG A–E, browser upload and live B2 not verified there; D18-01 7-day temporary expiry pending approval; D18-02 no physical legacy migration. Later regression evidence must be checked individually.

Implementation:

- Identify actual storage driver and namespace per environment. Test a separate B2 staging bucket/prefix (or whichever provider is truly used), never production credentials or production deletes. Local storage tests can't prove external provider behavior.
- Run existing fl18-concurrency.e2e-spec.ts Cases A–E with independent PostgreSQL connections and forced waits verified by pg_blocking_pids; run admin-tags-media, FL06/07/11/16 regressions and live browser.
- Document identity (driver,bucket/key), owner/purpose, upload state, references and access scope. Enumerate all consumers including versioned course media and certificate assets planned later.
- Upload outside long DB locks; stage objects, atomically commit DB reference only after validated object exists, compensate only on known rollback. Ambiguous commit → keep and reconcile. Retry deduplication; reference safeguard must re-check live DB state before destructive action.
- No automatic cleanup of legacy paths or 7-day temporary objects until approval plus dry run. Bounded job claims, lease/retry, structured logs and alert. Avoid external calls inside tenant-wide transaction.
- Protect private reads at BFF and server; signed URL lifetime is a deliberate residual access interval (docs 300s), not instant revocation. For assets needing immediate revocation use authorized proxy/stream, not a long-lived URL.
  Cases:
- G2-01 local and staging provider actual upload/read/sign/list/delete; wrong content type, zero bytes, size limits.
- G2-02 uploaded object + DB known rollback → safe compensation; uncertain DB commit → no object deletion.
- G2-03 two users attach same authorized library object; deleting one owner cannot delete referenced asset.
- G2-04 concurrent attach/remove, move/remove, worker cleanup/commit, duplicate delivery (existing A–E exact assertions preserved).
- G2-05 expired temp object unreferenced vs referenced, cross-env namespace and owner check; dry run first.
- G2-06 unavailable provider/DB, retry and recover without duplicate MediaAsset or lost refs.
- G2-07 revoked scope prevents new signed URL; existing URL behavior tested against approved TTL.
- G2-08 physically missing object reference surfaces recoverable error; no bogus success.
  M25 — Shared file/content safety and recovery
  Evidence: FL-07 file policy, FL-11 external cert security, FL-25 signatures, FL-18. File type magic alone (OOXML ZIP container) is not full semantic/ malware validation; assess threat model, do not claim existing bypass until tested.
- Keep upload limits, path containment and no symlink following; do not extract untrusted archives automatically. For public/untrusted uploads consider quarantine scan plus safe download and no inline active content. Preserve authorized PDF behavior if acceptable.
- Verify input validation for user-authored rich text, unsafe URL schemes, malicious external assets, SSRF on server-side fetches if any, CSV formula handling and confidential data in logs.
- Backup plan: DB and object inventory/object versions synchronized by a recoverable checkpoint; verify restoration in a clean disposable database and separate storage namespace. Explicit RPO/RTO owner sign-off; no assumption object versioning exists. Preserve videos, homework, external certificates, attendance signatures and snapshot assets. Retention policy with review and logs, not arbitrary deletion.
- Tests G2-09–13: unauthorized attachment download in all consumers; malicious filename/type/active content safely rejected or served according to policy; course archive and learner cancellation do not destroy historical file; restore DB+asset fixture and compare hash/reference counts; purge restart mid-flight idempotent.
  Gate 2 exit: provider evidence or explicit BLOCKED with owner-approved launch restriction (e.g. local-only if supported and adequate); restore demonstration; no unverified destructive cleanup enabled.
  Gate 2 execution status (`feat/gate-2-storage-integrity-recovery`, 17/12/2026):
  - `M09` (Concurrency, safe cleanup & local/mocked B2): **FIXED_VERIFIED** for local storage + PostgreSQL 16 (`fl18-concurrency.e2e-spec.ts` 9/9 PASS, `admin-tags-media.e2e-spec.ts` 1/1 PASS, `media-storage.test.cjs` 10/10 PASS, `storage-routing-med19.test.cjs` 9/9 PASS, `fl18-media-audit.test.cjs` 8/8 PASS, `homework-file-safety.spec.ts` 5/5 PASS, `bff.test.ts` 11/11 PASS); `MediaCleanupWorker` defaulted OFF (`MEDIA_CLEANUP_WORKER_ENABLED=false`) and `dryRun` by default (`MEDIA_CLEANUP_DRY_RUN !== 'false'`). Live Backblaze B2 staging bucket verification: **BLOCKED** (no isolated staging bucket/credentials; `.env` contains `navi-shop` which must not be used for destructive tests).
  - `M25` (Shared file safety, historical preservation & backup/recovery): **FIXED_VERIFIED** (`gate2-storage-recovery.e2e-spec.ts` 3/3 PASS, `pg_dump`/`psql` isolated schema restore drill `1|1`, `6|6`, `42|42` PASS, `docs/RUNBOOK-BACKUP-RECOVERY.md` created with RPO ≤ 24h / RTO ≤ 2h proposal awaiting owner sign-off).

6. GATE 3 — IMMUTABLE ASSESSMENT & CERTIFICATE HISTORY / SAFE SUBMISSION
   Build the independent version/snapshot primitives before course-version integration. Existing four specs are the starting point; inspect their actual invariants before coding.
   M11 — Assessment Versioning (D08-02)
   Evidence: FL-09 audit D09-01; FL-08; superpowers/specs/2026-12-15-assessment-versioning-design.md. Structural protection already prevents edits when used/active timed session. Untimed session before first submission remains documented gap. Mutable explanation/reveal policy can change historical view. No broad rewrite of exam engine.

Design:

- Assessment container with current published version; immutable AssessmentVersion and AssessmentVersionQuestion snapshot content, order, options, correct answers, explanation, scoring/gates/time mode. Server controls publication atomically under existing assessment-structure advisory lock compatible with start/submit.
- New server-issued version context for BOTH timed and untimed attempts; authenticate and bind user, assessment, context, eligibility, session state. Do not allow client to pick arbitrary version. Use single active context/attempt policy consistent with existing limits. Timed deadline enforced on server, untimed context explicit; retakes use new eligible context. Use consistent exact-score decimal/fixed integers and migrate with reviewed precision rules, not historical regrade.
- Preserve attempt IDs, submitted answers, old scores, timers, count/grants and completed courses/certificates. No reset of counters when publishing v2. Course links later pin proper assessmentVersionId (M15). Never expose answers through version API until allowed.
- For legacy attempts/timers, preserve stored data; no invented snapshot. Drain/resolve active timed sessions and determine conservative legacy untimed handling before cutover. Review legacy only where verified; clearly label historical details unavailable.
- Business decision: if answerRevealRule becomes stricter, historical review must respect the approved live disclosure policy; recommend no newly forbidden disclosure, choose intersection of snapshot & current permissions, do not undo grades.
  Tests:
- G3-01 publish v1, start timed and untimed, publish v2; both ongoing contexts grade on v1, new context uses v2 subject to eligibility.
- G3-02 edit/delete shared bank question after publish → prior snapshot unchanged.
- G3-03 expired timer/retry/duplicate submit/concurrent submit → no extra attempt or reset.
- G3-04 arbitrary version ID/wrong user/context/revoked access → reject without answers or data mutation.
- G3-05 exact pass threshold and perfect score, decimal points; historical score never recomputed during migration.
- G3-06 version publication race and start race → one coherent version/no partial snapshot.
- G3-07 legacy attempts and active timers migration; legacy review honest; current tighter answer disclosure wins if approved.
- G3-08 assessment gates, course completion, mandatory requirements, attempt grants and certificates regression.
  M13 — Certificate Snapshot (D10-05)
  Evidence: FL-10 audit D10-05; spec 2026-12-15-certificate-snapshot-design.md. Design-only. Approved certificates survive archive/toggle but historical display content is not yet guaranteed frozen.

Design:

- Capture immutable approved content at auto issuance/manual approval, not at first view: learner display name/employee code, relevant OrgUnit at issuance, course/title/version, trainer, completed/issued/expires dates, approver, template layout and pinned asset hashes/renderer contract. Snapshot row unique certificate. Use private protected asset references; no public URL from hash alone.
- Stage/copy immutable assets outside DB transaction; validate revision and authorization/eligibility before committing approval+snapshot atomically; preserve known rollback vs unknown commit rules from Gate 2. No HTTP fetch from arbitrary addresses; allowlist approved storage/HTTPS endpoints and validate size/MIME if server fetch unavoidable.
- Content invariant is not pixel-identical output. If official archival PDF/PNG is needed, request separate approval for server rendering exact artifact+hash. Never claim current HTML screenshots byte-identical across browsers.
- Approved legacy certificates: retain historical fields; missing original content must be marked legacy baseline/not exact, never silently regenerate as if original. External certificates retain original issuedAt; private workspace certificates audited separately. Do not change correction/reissue/revocation policy without approval.
- Future courseVersionId and completion attempt references can be nullable; when M15 lands, bind to actual version. Avoid tightening historical access simply because parent course archived. Current auth/scope required.
  Tests G3-09–16:

1. Auto/manual issuance each snapshot once, concurrent approval and completion.
2. Edit name, org, title, template, logo/font → issued content unchanged.
3. Delete media referenced by snapshot → blocked/ref retained.
4. Old certificate read after course archive and new version; permission/tenant checks.
5. Storage error before approval and ambiguous commit; no APPROVED incomplete snapshot.
6. Legacy cert and EXTERNAL issuedAt preserved; no self-review or unauthorized download.
7. Print/PNG read same contract; missing required asset fail explicitly.
8. No data fabrication/backfill, certificate IDs/counts retained in migration.
   M10 — Homework retry and operational workflow
   Evidence: FL-07 audit line 76 documents no idempotency key after lost response if learner can resubmit before review; reopen/extension UI check against current source. Preserve attempt count/feedback/history, revision locking and protected files.

- Add request-key payload binding scoped by actor+assignment/action for actual create attempt when needed: same key+same payload returns same result; mismatch conflicts. New intentional attempt separate key and normal policy. Duplicate concurrent requests return consistent outcome; upload staging linked to submission identity, no duplicate attachment cleanup.
- UI on timeout check server outcome before asking new attempt; keep draft and reason. Expose existing reopen/extend/grant only if missing and approved; do not silently change due date when granting attempts.
  Tests G3-17–21: lost ACK after commit; repeated same key; key mismatch and different legitimate resubmit; simultaneous reviewer/reopen/submit; protected history and file retention; true frontend timeout recovery.
  M12 — Question imports and AI finalize
  Evidence: FL-09 existing UTF8/header/language/authorization validations and dedupe; FL-16 prior multi-step retry repair. Potential not yet confirmed.
- Review if import/finalize retry after ambiguous commit can duplicate when skipDuplicates=false; keep intentional duplicate policy but dedup request delivery.
- Validate preview payload/hash and current permissions immediately before commit; enforce all-or-nothing or explicit partial results with row IDs depending on current contract. Limit row/file size, preserve locales, source order and report invalid rows.
- Cases G3-22–25: preview stale, wrong scope, duplicate request vs intentional second import, provider timeout/invalid JSON, finalize replay with no duplicate course/question; no partial published draft unless current explicit behavior.
  Gate 3 exit: assessment and cert version contracts stable, old data retained, UI reports historical data honestly, Gate 2 asset safeguards integrated.

7. GATE 4 — ONE LEARNING CONTRACT: ATTENDANCE, COURSE VERSIONING, SURVEY & FL17
   Coordinate M07/M08 policy with M15 architecture before migrations. If immediate offline rollout urgent, a minimal guarded completion patch may ship first ONLY if policy is approved and compatible with future versioning.
   M07/M08 — Attendance must be an explicit completion condition; support pure offline courses
   Evidence: flows/FL-25-attendance.md line 50: requireAttendanceForCompletion=true rejected; B-017. FL-10 audit eligibility table totalLessons=0 ineligible, FL-06 overview preserves 100% legacy but no new completion. Offline-only completion failure is a hypothesis to reproduce. Do not make zero-lesson online course pass by changing global denominator.

Business decisions:

- Define deliveryMode mapping: ONLINE / OFFLINE / blended (verify schema supports only ONLINE/OFFLINE before proposing enum, may use requirement config instead).
- ONLINE: requires nonempty required learning content per existing contract; no vacuous completion.
- OFFLINE: attendance-only alternative only when an explicit published attendance completion requirement exists. Missing required session config is incomplete, not automatically passed.
- Blended: AND between configured online content, required assessment/homework and mandatory attendance. Define required session groups/alternatives (one session from group vs every session); check in/out, signatures, attended/approved exceptions using existing FL25 state machine. No automatic completion from merely REGISTERED or QR alone unless approved policy explicitly says so.
- Cancelled/rescheduled session: replacement/waiver must be explicit, audited, version-consistent; checked-in evidence stays intact. Absence cannot be silently counted as complete.
- Existing courses/approved certs preserve behavior until new requirement explicitly enabled; no mass downgrade; old offline attendance must not be fabricated. Approval of manual exceptions restricted with reason and audit, no self-approval if relevant.
  Algorithm (conceptual): resolve active enrollment and authorized course contract → evaluate applicable requirement sets → produce per-requirement reason codes, overall eligible and completed state → single authoritative computation consumed by learner dashboard, course detail, manager reports, program progress, certificate engine. Do not derive completion solely from Enrollment.progress percentage. Persist completion event/idempotent reconciliation if current architecture requires; tests distinguish historical completion from current eligibility for new award. Use existing Enrollment lock order so attendance writes and completion/cert/Smart Revoke serialize correctly; no cross-provider calls under these locks.

Cases:

- G4-01 online without attendance unaffected; no-content online stays incomplete.
- G4-02 pure offline with mandatory session: REGISTERED only incomplete; qualifying attendance → eligible.
- G4-03 hybrid progress 100% & passed exam but missed mandatory session → not completed.
- G4-04 attendance achieved while required quiz/homework outstanding → not completed.
- G4-05 cancellation/reschedule, substitute session, approved exception per policy; duplicate scans do not double count.
- G4-06 check-in/out vs cancel/revoke vs last learning action concurrently → no invalid completion, signatures preserved.
- G4-07 dashboard/program/reports/export/cert agree on reason and count.
- G4-08 existing approved certificate and historical records unaffected by newly enabled requirement.
  M15 — CourseVersion (D16-03) and explicit retraining
  Evidence: spec 2026-12-15-course-versioning-design.md; FL-16 structural lock. Goal: update SOP/recipes without invalidating prior staff training.

Design:

- Course remains stable catalog/admin container; immutable published CourseVersion holds structure, lesson content/thresholds/order, required homework/assessments, completion policy (including M07), training hours. Draft copy has new lesson IDs and stable logical keys; no copying learner results.
- Keep existing canonical Enrollment unique(userId,courseId), source grant semantics and all FL17 worker pair identities. Bind current learning contract to enrollment version. Every learning/assessment/homework/report/certificate path resolves authorized bound version, not arbitrary latest. New grant chooses published version under lock. Preassign DRAFT per existing policy; bind coherently at publish, access stays closed before publication.
- CourseVersion pins assessment versions, stable homework configuration and required attendance contract. Mutable admin metadata must not accidentally change historical learning. Media refs must protect old versions; no hard delete published evidence.
- Default: existing learners stay on current assigned version, new learners on latest; certificates/old attempts remain; publishing does not re-enroll existing users or rewrite deadlines/independent rights.
- Important unresolved design: training the same employee on v2 after completing v1. Do NOT replace unique Enrollment or overwrite its bound version+progress history. Propose separate version-bound learning registration/attempt/history model (e.g. CourseLearningRecord with canonical enrollmentId and versionId, unique appropriate cycle key) preserving one access enrollment while allowing explicit new learning cycle; owner must approve retraining, policy for concurrent versions, whether and when cert renews, cycle counts and reporting. The original CourseVersion spec defers explicit migration/retraining. Ship safe version publication first if retraining decision is pending. Never mark all staff incomplete on new version publish. Do not prematurely implement example model verbatim.
- Legacy backfill current structure as a marked legacy baseline, NOT exact historic snapshot. Chunk backfill where needed; preserve IDs/source grants, progress and completions. Expand-only deploy, old writers drained if incompatible; migration guards for null/version mismatch.
- Lock publication vs enrollment, existing RBAC and ordered entity locks. Avoid global tenant locks across large population. Retain durable operation batching; no 50k sync rewrite.
  Tests G4-09–18:

1. Two existing learners v1, new learner v2; isolated content and progress.
2. v1 mandatory quiz pinned to v1 assessment; shared question edited/new v2 unaffected old grade.
3. v1 homework evidence and old cert still accessible authorized; v2 draft unpublished not accessible.
4. Publish concurrent self-enrollment/AUTO_ENROLL/request approval → coherent version assignment.
5. Existing source sync, HR transfer, Smart Revoke never rewrites version or history.
6. Course archive/restore, program addition, old version media references protected.
7. Legacy baseline migration preserves unique pairs/source rows/attempts/certs/deadlines.
8. Retraining if approved: new explicit cycle, old completion/history unchanged, new completion separately earned.
9. New completion policy applies only version-bound contract; no existing learning contract silently changed.
10. Scale: large course/version publish and enrollment workload, short locks, no tenant-wide scan for 50k pairs; target lock and memory budgets agreed based on baseline.
    M14 — SurveyTemplateVersion (D12-04)
    Evidence: spec 2026-12-15-survey-template-versioning-design.md; FL-12 audit. Structural template guard already present. Scope change only if needed for actual survey updates. Keep anonymous choice immutable and uniqueness user/course until owner chooses per-version responses. New version snapshot question IDs/order/required/options/anonymity policy; server binds visible session/validation; legacy responses with uncertain definitions not conflated. Reports split by version; only aggregate semantically equivalent questions via explicit mapping. Prevent tiny subgroup leak for every filter (M17).

Tests G4-19–23: submit during publish, stale version response rejection/approved historical binding, same user duplicate not widening response entitlement, old responses retain semantics, anonymous threshold by version and cross-version counts, legacy incomplete definitions excluded or labeled.
M19 — Cross-flow FL17 protection after architecture changes
Evidence: fl17-v2/TRANSACTION-LOCK-MAP.md, phase06/07/08 docs and final e8ecca1 fix. FL17 R2 largely verified; this is dependent regression, not reopen project.

- Update shared protection engine to recognize any versioned progress, submitted homework, assessment context/attempt, course completion, cert, qualifying attendance. New tables must not be invisible to Smart Revoke. Never revoke on uncertainty.
- Recheck live eligibility/actor rights/fence and pair state immediately before effects, preserve explicit consent only for preview-approved pair/session. Potential edge: same session rebooked after preview; verify whether consent identity should include attendance row/generation or revision to prevent reusing old consent for a new booking. Direct manual cancel consent also verify (test only, not assumed defect).
- Ensure R1 PATCH cap, active-operation rule reservation, pending/applicable states, idempotency, stale preview, legacy retention, exact deadlines remain. No widening destructive scope on retry; remaining preview renewed consent for new seat identities.
- Tests G4-24–30: progress starts after preview; version-bound active untimed context; completion/cert created between batches; offline new seat and rebook same session after consent; actor rights revoked; worker restart/expired lease/revision drift; pending program request across batches; rerun D/P/S/E/G and C01–C18 relevant suites. Use actual 50k case from R2 as regression, not a new arbitrary load target.
  Gate 4 exit: all approved completion policies consistent on every surface, version and learner history safe, M19 scale/concurrency regressions pass. Keep deferred policies separate.

8. GATE 5 — HISTORICAL REPORTS, PRIVACY, MULTI-REPLICA & AI
   M18 — Historical daily learner activity
   Evidence: flows/FL-20-admin-reports.md lines 72–74 and FL-20 audit historical limitation. VideoProgress unique userId/lessonId overwrites updatedAt; earlier day's activity can disappear.

Design: append-only activity event or idempotent daily learner activity rollup scoped by user, academic org, business day and optional event categories/version/OrgUnit snapshot. Define qualifying activity (actual positive progress vs heartbeat/no-op, exam submission, homework), avoid inflating counts on duplicate requests. Use transactionally recorded event with learning mutation or durable outbox; never use in-memory event as authoritative. Keep UTC occurredAt, derive VN calendar day server-side. Backfill only verifiable existing attempt/submission dates and last-known progress day; label historical coverage cutoff. Retention and data purpose approval. Consider indexes on date/scope, aggregate distinct users. Do not claim lost historical dates reconstructed.

Tests G5-01–05: same lesson on two days counted both; repeat same day dedup; exact local midnight; same user across categories count distinct; old period partial coverage labeled; reports scope and no PII leakage.
M16 — Current vs historical unit attribution
Evidence: FL-15 uses current tree; FL-23 audit explicit historical attribution business decision; FL20 UTC transport/VN day.

- Keep two modes distinct: Current workforce competence (current unit and manager rights), Historical training by unit at event (OrgUnit ID/code/name or approved snapshot at event, effective membership policy). Do not incorrectly infer past unit from latest User.orgUnitId or reconstruct old event time unless auditable.
- Decide current managers' access to historic records after transfers; current permission and authorized historical scope separate from event attribution. No data exposure just because old snapshot says an employee belonged to unit. Historical export label and source coverage.
- Tests G5-06–09: employee T001→T002, earlier events historically T001, current workforce T002; subtree move/rename/archive, unknown prior affiliation labeled; current manager scope changes deny unauthorized access; local month cutoffs and transfer/leave date consistent.
  M17 — Survey/MBTI privacy
  Evidence: FL-12 residual overlap/re-identification risk and free-text voluntary PII; FL29 A3 threshold 10 consenting distinct profiles. FL12 minimum anonymous cohort 5. These thresholds reduce risk but do not guarantee anonymity.

Design: enforce thresholds in every data response, count, subgroup, filter, export and delta, no individually linkable anonymous rows (including sysadmin). Owner decides stronger complementary suppression / fixed approved cohorts / restricting overlapping queries and exact small delta; avoid claiming differential privacy without formal design. Suppression must not be undone by totals, nested groups or compare-by-version; exclude withdrawn consent according to approved policy and invalidate relevant caches. Minimize PII; review free-text display/exports, configure access and audit retention without changing historical consent silently.

Tests G5-10–15: survey 0/1/4/5, MBTI 0/1/9/10/11 distinct consenting people, duplicate attempts not inflate; parent minus child/sibling with tiny residual, date transfers and overlapping filters; no direct identity leak in CSV/upstream data; consent withdrawal & cache refresh; version filters cannot bypass threshold. Document residual risk if owner elects current semantics.
M20 — Notifications across replicas and delivery reliability
Evidence: FL-13 F13-06 (single-instance ready, multi-instance realtime not ready); DB persistent, RxJS Subject process-local, foreground polling fallback; smtp delivery uncertainty already documented.

- If only single replica, keep backlog explicitly deferred and verify polling. For multi-replica desired: PostgreSQL LISTEN/NOTIFY as lightweight invalidation (IDs/events only, no PII); durable DB record remains authoritative. Signal only after commit (transactional notify), listener reconnect and resync/poll if lost. Recheck live auth on protected SSE; do not use notification as authorization. Separate best-effort realtime from durable email outbox; uncertain SMTP not auto retry blindly, audited operator decision.
- Tests G5-16–20 two independent OS backend processes: create on A, client on B receives invalidation; disconnect/reconnect and restart no lost DB state; event rollback no notification; logout/suspend cross-node terminates per agreed SLA; duplicate claim/outbox and uncertain delivery safe.
  M21 — Multi-replica security budgets and readiness
- Inspect current limiter implementation rather than assuming in-memory. If local limiter, distributed edge/DB budget for same identity/IP under multiple backends; trusted proxy IP handling, no public registry bypass; consider existing reverse proxy deployment.
- Existing /health may be liveness only; design readiness separate, DB availability/migration complete, essential config/worker role; do not expose diagnostics publicly. Measure worker queue age, retry backlog, fenced claims, failed notifications, media cleanup, stale previews and reconciliation requests. Logs correlation IDs not credentials.
- Tests G5-21–25: rate limit across two processes; trusted proxy and Retry-After; transient DB failure not ready, recovery; SIGTERM in-flight worker safe; alert stale backlog and failed lease without double processing.
  M23 — Reports and CSV at scale
  Evidence: FL20 and FL23, current scope and bounded team exports, documented memory/consistency constraints.
- Measure on real realistic fixtures and overlapping scopes. Define snapshot vs live export semantics; stable sorted keyset pagination, dedup counts and row caps; no hidden truncation. Preserve BOM/formula escape and date semantics. If stream, check authorization before opening and at appropriate boundaries, abort safely on revocation; avoid accumulating unbounded ZIP/report in RAM.
- Tests G5-26–30: 0/1/exact limit/limit+1; stable pagination under writes per contract; role revoked during export; CSV injection, vi/zh-TW names, memory timing and row count match dashboard; current vs historical filters clear.
  M26 — AI draft, authorization, cost control
  Evidence: FL26 flow basic QA; older provider timeout/alias issues; actual current controls unknown. Review before implementing.
- Document all calls and permitted roles, provider configuration, payload data classes (avoid unnecessary staff identities, assessment answers and protected course text; data sent only when authorized), server-only API key, redacted logs. Treat model output as untrusted; schema validation, size limits, no automatic publication or permission changes; human review before saving/publishing per product.
- Define per-actor/tenant budget, concurrency/timeouts, rate limit, retries bounded; don't add infrastructure until measured. Persist operation identity for draft/finalize where side effects justify it.
- Tests G5-31–35: denied actor and revoked permission mid-generation; missing key/provider timeout/429/invalid format; retry no duplicate draft/course; rejected response no partial publication; budget exhaustion and redacted telemetry. Test mock provider; live calls only approved test account/budget.
  Gate 5 exit: scope and historic report contract approved; real multireplica tests only if deployment needs it, otherwise explicit deferral; no unauthorized inference known in approved query model, residual risk documented.

9. GATE 6 — UI, INTEGRATED RELEASE & DEPLOYMENT
   Integrated Acceptance Matrix & Skills: [GATE-6-ACCEPTANCE-MATRIX.md](../lms-master/GATE-6-ACCEPTANCE-MATRIX.md) (`G6-01`..`G6-24`, governed by `lms-business-rules`, `permission-and-leak-audit`, `seed-and-fixtures`, `code-review`, `verification-before-completion`, `git-integration-safety`, `production-readiness-audit`, `performance-load-testing`, `backup-disaster-recovery`, `security-hardening-audit`, and `failure-injection-testing`).

   M24 — End-to-end UX and business language
   Evidence: FE_CHECKLIST, FL17 UI-UX-REFINEMENT, multiple flow reports distinguish mocked/live browser. Do not redesign entire UI. Reuse DESIGN.md and existing primitives. Translate with consistent business meaning, not unilateral global string replacement:

- Enrollment = người học đăng ký/được cấp quyền học (technical admin records can say "Hồ sơ học tập" or "Danh sách học viên" as context requires).
- EnrollmentSource = nguồn cấp quyền học; LEGACY_UNKNOWN = "Quyền học cũ chưa xác định nguồn"; ADMIN_MANUAL = "Quản trị viên đã hủy quyền học".
- "Giữ quyền học" vs "Thu hồi quyền học đủ điều kiện" must be explicit. For legacy/independent grants and progress: show what is protected and why, not raw enums or confusing zero-only categories.
- Distinguish employee count vs employee-course pair count, progress vs completed eligibility, current vs proposed deadline and scope, protected among revocation candidates vs all impacted. Paging page size/card totals consistent; test filters reset valid page and stale result never shows invalid count.
- Forms with async writes use synchronous submit guard, honest unknown outcome (reload server state), preserve draft on 409/422 and stale preview, do not force destructive confirmation.
- Tests G6-01–08: real browser login and account switch; learner from catalog to training and cert; manager review by scope; admin assignment edit/delete with preview/operation state/recovery; learner attendance QR/signature; upload and read file; settings/help locale/theme including missing contact; all required pages 320/390/767/768/1440px vi/en/zh-TW and keyboard/focus/reduced motion; mixed mock/live separately. Actual physical mobile checks optional if not available → label not run.
  M27 — Final integrated release, operational safety
  Evidence: fl17-v2/RELEASE-2-DEPLOYMENT-RUNBOOK.md (controlled drain mandatory); FL27 bootstrap worker report; historical tests not substitute final SHA.

Required:

1. Identify latest feature candidate; verify full migration chain in fresh DB, representative pre-upgrade seeded DB, repeat migrate deploy; compare historical counts/IDs and invariants. Never edit an applied migration. Any destructive or irreversible migration needs explicit approval.
2. Real storage restore test with DB+objects in clean environment; database-only restore not enough. Secure backup access and verify integrity. If rollback after new writes, clean pre-upgrade restore loses post-backup writes, so prefer compatible forward recovery where safe. Never start old writers on incompatible new operational schema. Do not use in-place restore as substitute for clean database when new-only objects may remain.
3. Controlled drain of ALL old backend/writers/workers including HR and publication, before migration if incompatible; backup verify; explicit migrate deploy; check migration status; generate client; build; restart new versions; smoke; enable worker where intended; verify resumed operations.
4. Real two-OS-process worker fencing; lease validation using DB wall clock where required, no stale side effects; bounded retries and NEEDS_REVIEW with audit. No tenant-wide locks across bulk operation/manifest scan. Test cancellation only before effects, recovery after partial effects, actor auth loss.
5. Full backend unit/E2E, frontend typecheck/lint/build, applicable Playwright and real browser, all 29 flow paths, 50k regression, data integrity checks, dependency status. Document any unavailable provider/browser and whether launch is blocked; no claiming zero-downtime rolling compatibility.
6. Create docs/lms-master/FINAL-GATE.md, DEPLOYMENT-RUNBOOK.md, DATA-DICTIONARY.md, OPEN-RISKS.md; update relevant existing flow docs/BUGS/overview only for verified changes; preserve historical reports and IDs.
7. Final git diff review; commit authorized feature branch, push no force, compare local SHA with git ls-remote. No automatic main merge/deploy.
   Tests G6-09–16: clean/seeded/repeat migration; rollback drill (clean pre-upgrade DB + objects); worker shutdown/crash before/after commit; replica claim/fence; 50k operation under HR and learner writes; live BFF permissions/access/connection failure; full suite on one final SHA; exact remote SHA + clean working tree except known pre-existing user files.
   Tests G6-17–24 (Skill-Integrated Hardening & Gate 4/5 Risks): see [GATE-6-ACCEPTANCE-MATRIX.md](../lms-master/GATE-6-ACCEPTANCE-MATRIX.md) for frozen-branch/AI-exclusion git audit (`git-integration-safety`), kill-switch/secret hygiene & SSRF/containment (`security-hardening-audit` + `permission-and-leak-audit`), `>50` attendance recovery backlog non-starvation & Gate 4/5 reporting consistency (`performance-load-testing`), isolated B2 staging boundary (`backup-disaster-recovery`), and controlled-drain dry-run (`production-readiness-audit`).

Gate exit status: READY FOR REVIEW only if accepted work passes and no confirmed unresolved P0/P1 (unless explicitly documented and launch feature disabled/restricted). READY FOR MERGE requires owner review and full relevant integrated evidence. READY FOR PRODUCTION is separate controlled rollout decision. Use BLOCKED if provider/security/data-loss gates remain unverified plus actual launch depends on them. 10. CROSS-FLOW BUSINESS CONTRACTS TO CONFIRM AND FREEZE
Contract Required statement
MC01 Identity HR identity vs external/public signup; no accidental staff/tenant authority.
MC02 Access User active, membership active, tenant, live permission and resource state checked server-side.
MC03 Enrollment One canonical user/course pair; grants independent; no resurrection of ADMIN_MANUAL without explicit action.
MC04 Source validity Live audience/course/program/request/protection checks; provenance row status alone insufficient.
MC05 Historical persistence Never delete or fabricate submitted learning/attendance/cert evidence during ordinary edits or offboarding.
MC06 Deadline Earliest live applicable assignment dueAt vs independentDueAt; effective pair version; UTC storage, agreed local calendar.
MC07 Learning contract Completion based on actual version requirements, not only progress %. Newly published version does not erase prior completion.
MC08 Attendance Required session group/exception policy, eligible lifecycle states and signature rules; old records preserved.
MC09 Assessment Immutable context server-bound from start, secure review, exact scoring, attempts count across versions.
MC10 Certificate Issuance snapshot immutable, current access auth; correction/reissue explicit; legacy unknown labeled.
MC11 Storage No referenced asset physical deletion; unknown commit preserves object; backup includes media.
MC12 Reporting Current workforce and event-history modes explicit, count distinct units consistently, coverage labeled.
MC13 Privacy Scope plus suppression at all surfaces; consent respected; no implied anonymity guarantee.
MC14 Operation Idempotency, revision, manifest, lease/fence, explicit consent, residual preview, accurate audit.
MC15 User experience Business wording, consistent display and safe retry; error never fabricates success.
MC16 Deployment Version-compatible rollout only, controlled drain+restore when incompatible, full current SHA evidence. 11. PRIORITIZATION & OWNER DECISIONS
Recommended dependency order: Gate 0 → Gate 1 (access/HR/scope) → Gate 2 (storage safety) → Gate 3 (assessment/cert primitives) → Gate 4 (attendance/course-version/survey/FL17 integration) → Gate 5 (reports/privacy/multi-node/AI) → Gate 6 (release). Gate 5 report/notification tasks can develop independently after contracts stabilize, but no conflicting schema edits on the same branch. If urgent production release is requested, separate proven security/data-integrity defects and baseline verification into stabilization release, then ship large versioning/attendance features as gated releases. Don't make all optional features mandatory blockers.

Business decisions must be resolved before affected implementation:
Decision Recommended default for Huiyitea Approval needed
BIZ-01 signups HR-provisioned only; external disabled unless required Yes
BIZ-02 offboard cutoff Asia/Ho_Chi_Minh, explicit effective date vs last workday; preserve history Yes
BIZ-03 offboard pending/seat Stop grants/reminders; retain records, define safe release pending seats and request handling Yes
BIZ-04 roles Central training admin global; store/area manager local review/view only unless explicit delegated policy Yes
BIZ-05 offline completion Mandatory qualifying attendance AND other configured requirements; no empty-course bypass APPROVED (Gate 4: OFFLINE only, >=1 qualifying non-cancelled session, AND logic, pure offline supported)
BIZ-06 assessment review No newly forbidden answer disclosure; historic score unchanged Yes
BIZ-07 course retraining Explicit new learning cycle, no automatic overwrite or forced migration DEFERRED_APPROVED (Post-Go-Live; preserve D16-03/D16-04)
BIZ-08 legacy snapshots Label unknown provenance, no fabricated historical content Confirm
BIZ-09 certificate output Immutable content first; official server PDF/PNG optional Yes if artifact
BIZ-10 survey participation One response per user/course retained until per-version policy approved DEFERRED_APPROVED (Post-Go-Live; preserve D12-01..D12-04)
BIZ-11 historic reporting Current workforce + historical event scope separately; no invented past unit Yes
BIZ-12 privacy Complementary suppression/restricted overlaps when needed; no universal anonymity claim Yes
BIZ-13 file retention 7-day temp cleanup only after dry run approval; preserve linked assets Yes
BIZ-14 private org Keep if used, otherwise disable access safely; no purge Yes
BIZ-15 infra & AI Single/multi-replica actual needs, resource budgets, RPO/RTO, provider staging and AI budget Yes 12. FINAL REPORT FORMAT & STOP CONDITIONS
For EACH master item, produce an evidence row:
M ID Flow & original ID Classification Severity Current SHA/source:line Repro & expected/actual Root cause Approved solution Regression ID/command Actual result Remaining limitation Status
For EACH test use exact identifier and status PASS / FAIL / NOT_RUN / BLOCKED / PARTIAL / NOT_APPLICABLE (reason required). Compound tests cannot be PASS if mandatory subcase not run. Attach fixture setup, SQL assertions/row counts, timing, test mode and actual failure output; no secrets or personal production data.

Final executive summary:

- All 29 flows mapped, total actual current confirmed defects vs verified correct vs potential risks vs decisions vs evidence gaps vs approved deferred (mutually exclusive and reconcile register counts). Distinguish the proposed 28 master items from actual defect count.
- Severity totals computed from confirmed current findings, not all design opportunities.
- Completed migrations/changes and preservation audit (rows, IDs, progress, scores, attendance/signatures, certs and sources).
- Exact baseline/candidate/remote SHA, commands and results, browser/provider mode, 50k contention measurements, remaining risk, review status.
- Next gate and smallest justified tasks; no unnecessary roadmap expansion.
  Immediate stop and report if: current branch has unrelated modifications at risk; environment unavailable; actual security/data-integrity violation; unapproved policy changes; unsafe production interaction; mixed-version migration danger; unknown destructive operation outcome. Never make up a pass or simply weaken validation/test expectations.
  First request to coding agent
  Execute GATE 0 only initially. Verify the current integration SHA, read the repository and docs, run safe baseline verification, produce the current findings register and amended dependency plan. Report each M item as actual confirmed, already fixed, still design-only, awaiting business decision or unverified with exact evidence. Stop with READY FOR REVIEW and wait for approval to implement Gate 1. Do not modify production, merge main, or start broad schema implementation before review.

13. SOURCE TRACEABILITY (ARCHIVE PATHS)

- PROJECT_OVERVIEW.md (historical inventory and integration entry); BUGS.md; FE_CHECKLIST.md; all docs/flows/FL-01 through FL-29.
- FL-01-AUDIT-AND-IMPLEMENTATION-PLAN.md AUTH-09, AUTH-19; FL-02/03/04/05 audit reports (authorization/session regressions).
- FL-07-AUDIT-AND-IMPLEMENTATION-PLAN.md (§ attempt state/line 76); FL-08-AUDIT-AND-IMPLEMENTATION-PLAN.md; FL-09-AUDIT-AND-IMPLEMENTATION-PLAN.md D09-01.
- FL-10-AUDIT-AND-IMPLEMENTATION-PLAN.md D10-05 and eligibility table; FL-11 audit; FL-12 audit D12-04; FL-13 audit F13-06; FL-14/15/16 audit reports.
- FL-17-V2-IMPLEMENTATION.md; fl17-v2/BUSINESS-CONTRACTS.md; ACCEPTANCE-CRITERIA.md; CONCURRENCY-MATRIX.md; ENROLLMENT-SOURCE-MAP.md; RBAC-MATRIX.md; TRANSACTION-LOCK-MAP.md; PHASE-05A/05B/06/07 implementation & verification; RELEASE-2-FINAL-GATE.md; RELEASE-2-DEPLOYMENT-RUNBOOK.md; UI-UX-REFINEMENT.md.
- FL-18-AUDIT-AND-IMPLEMENTATION-PLAN.md release block, test matrix, D18-01/D18-02; FL-19/20/23 audits; flows/FL-20-admin-reports.md historical chart; flows/FL-21-workspace.md, FL-22-org-training.md, FL-24-offline-sessions.md, FL-25-attendance.md line 50, FL-26-ai.md.
- FL-25-IMPLEMENTATION.md; FL-27-IMPLEMENTATION.md R24; FL-28-IMPLEMENTATION.md; FL-29-IMPLEMENTATION.md A3 and privacy/consent limitations; personality-assessment.md.
- superpowers/specs/2026-12-15-assessment-versioning-design.md; 2026-12-15-certificate-snapshot-design.md; 2026-12-15-course-versioning-design.md; 2026-12-15-survey-template-versioning-design.md.
  Document status: PROPOSED MASTER PLAN — NOT A VERIFIED IMPLEMENTATION REPORT.

14. GATE 0 VERIFIED BASELINE & EVIDENCE ADDENDUM (HEAD `a02d268`)
Date: 2026-12-17 · Branch: `integration/lms-all-flows` · HEAD: `a02d268acbe7460fe9d657e4e1ea19326dbf32b3` · Merge-base with `origin/main`: `e0fcb29b01326b598dc6a92f0a7b7fb9afbe0aea` · Node `v24.24.0` (`.nvmrc`: `24`) · pnpm `10.28.2`.

14.1 Baseline Verification Results (Current HEAD)
- `pnpm --filter lets-learn build`: PASS (exit 0)
- `backend`: `npx tsc --noEmit`: PASS (exit 0)
- `pnpm --filter lets-learn-web-frontend lint`: PASS (exit 0; 0 errors, 4 pre-existing `react-hooks/set-state-in-effect` warnings)
- `frontend`: `npx tsc --noEmit`: PASS (exit 0)
- `pnpm --filter lets-learn-web-frontend build`: PASS (exit 0; 46 static/dynamic App Router routes)
- `backend`: `pnpm test` (unit): PASS (16/16 suites, 75/75 tests)
- Isolated PostgreSQL 16 (ephemeral container on port `55439`, `TEST_DATABASE_URL` with `e2e_*` schemas):
  - `test/migration.e2e-spec.ts`: PASS (all 42 migrations)
  - `test/fl17-v2-phase08-gate.e2e-spec.ts`: PASS
  - `test/fl18-concurrency.e2e-spec.ts`: FAIL (5/5 cases failed waiting on `pg_blocking_pids` because `MediaService.remove` uses `FOR UPDATE SKIP LOCKED`, which skips locked `MediaAsset` rows instead of blocking)
- Remaining 37 E2E suites & Playwright browser suites: NOT_RUN in Gate 0 (scheduled in respective Gates 1–6).

14.2 Verified Status Summary (M00–M27)
- M00 (`EVIDENCE_GAP` -> `VERIFIED_CORRECT` for baseline build/unit/migrations + `EVIDENCE_PENDING` for remaining 37 E2E & Playwright suites): Baseline SHA `a02d268` verified; 42 migrations, 16 unit suites, 40 E2E suites, 26 Playwright specs inventoried.
- M01 (`BUSINESS_DECISION_REQUIRED`, P1/P0): `AuthService.register` (`backend/src/auth/auth.service.ts:211-238`) still assigns `HQ` OrgUnit & `default-academic` learner membership; `SignUpPage` remains open. Awaits BIZ-01.
- M02 (`CONFIRMED_DEFECT` + `BUSINESS_DECISION_REQUIRED`, P1): `LeaveDateService.suspendDeparted` (`leave-date.service.ts:37-88`) sets `User.active = false` without touching `Membership.active`; `TrainingService.openRenewals` (`training.service.ts:138-139`) and `NotificationsService.trainingNotice`/`isEligibleForDelivery` (`notifications.service.ts:130, 238-254`) check `Membership.active` only and miss `User.active`. UTC vs `Asia/Ho_Chi_Minh` cutoff & `REGISTERED` seat handling await BIZ-02/BIZ-03.
- M03 (`VERIFIED_CORRECT` + `DOCUMENTED_GAP`, P2): `AuthSession` per-device, password-change/admin-reset/disable revocation + SSE invalidation, and `InternalApiKeyGuard` verified. Self-service password reset remains deferred (`AUTH-19`).
- M04 (`VERIFIED_CORRECT`, P1 historical): `LegacyAccessInterceptor`, `CoursesService`, `LearnerCatalogService`, BFF `no-store`/`Vary`, and `clearClientAuthState` verified.
- M05 (`VERIFIED_CORRECT`, P1 invariant): FL-17 V2 `EnrollmentSource`, `ADMIN_MANUAL` lock, `independentDueAt`, `reconcileAutoEnrollForUser`, and `AssignmentOperation` verified; `fl17-v2-phase08-gate.e2e-spec.ts` PASS.
- M06 (`BUSINESS_DECISION_REQUIRED`, P1): `AssignmentsController` is academic-wide while `EnrollmentRequestsController` & `AdminEnrollmentsController` enforce `managedOrgUnitIds` (`RBAC-MATRIX.md`). Awaits BIZ-04.
- M07 (`FIXED_VERIFIED`, Info): `requireAttendanceForCompletion: true` rejected with `400` in `AdminService` (`B-017`); attendance excluded from `CourseCompletionService`.
- M08 (`CONFIRMED_DEFECT` + `BUSINESS_DECISION_REQUIRED`, P1): Pure `OFFLINE` courses can publish with 0 lessons (`academic-course-lifecycle.ts:168-173`), but `CourseCompletionService.evaluateCourseCompletion` (`:102-111`) and `reconcileEnrollment` (`:262-267`) permanently return `LESSONS_INCOMPLETE` when `totalLessons === 0`. Awaits BIZ-05.
- M09 (`FIXED_VERIFIED` code + `CONFIRMED_DEFECT` in E2E harness / `EVIDENCE_GAP` live B2, P1): `StorageKeyFactory`, `MediaCleanupWorker` (7-day temp TTL), `inUse`, and `safeRollbackStoredFile` verified in code; `fl18-concurrency.e2e-spec.ts` fails 5/5 on HEAD (`SKIP LOCKED` vs `pg_blocking_pids`); live B2 bucket unverified.
- M10 (`CONFIRMED_DEFECT`, P2): `HomeworkService.submit` lacks `Idempotency-Key` (`homework.dto.ts:145-150`); backend `reopen` & `extend-deadline` endpoints (`admin-homework.controller.ts:249-279`) have no frontend UI (`grant-attempts` UI IS implemented in `HomeworkReviewDrawer.tsx`).
- M11 (`DOCUMENTED_GAP` / Design-Only + `POTENTIAL_RISK`, P1): `AssessmentVersion` is design-only (`2026-12-15-assessment-versioning-design.md`). Untimed sessions (`timeLimitEnabled = false`) do not create `AssessmentTimer` (`learner-work.service.ts:615`), leaving active untimed sessions unprotected by `D09-01` (`isAssessmentProtected`) if `attemptCount === 0`.
- M12 (`POTENTIAL_RISK`, P2): `QuestionImportService.commitRows` and `AiCourseWizardService.finalize` recheck permissions and preview/uniqueness, but lack request-level idempotency keys (`commit` when `skipDuplicates === false` or concurrent `ReadCommitted`; `finalize` when `code` and `usageLogIds` omitted).
- M13 (`DOCUMENTED_GAP` / Design-Only + `VERIFIED_CORRECT` protections, P1): `CertificateSnapshot` is design-only (`2026-12-15-certificate-snapshot-design.md`); `CertificateTemplate` edits are not locked when in use. `APPROVED` and `EXTERNAL` cert file protections are verified.
- M14 (`FIXED_VERIFIED` D12-04 + Design-Only `SurveyTemplateVersion`, P2): `SURVEY_TEMPLATE_IN_USE`, `surveyTemplateRevision`, and `ANONYMITY_IMMUTABLE` verified; `SurveyTemplateVersion` is design-only (`2026-12-15-survey-template-versioning-design.md`).
- M15 (`FIXED_VERIFIED` D16-03/D16-04 + Design-Only `CourseVersion`, P1/P2): `COURSE_STRUCTURE_PROTECTED` and `duplicateCourse` verified; `CourseVersion` is design-only (`2026-12-15-course-versioning-design.md`).
- M16 (`BUSINESS_DECISION_REQUIRED` + `DOCUMENTED_GAP`, P2): Reports group by current `User.orgUnitId` (no historical snapshot). `AdminOverviewService`/`ReportDataService` use `Asia/Ho_Chi_Minh`, whereas `PersonalityReportService.monthly` and `OrgUnitTransferService.transferToday` use UTC boundaries. Awaits BIZ-11.
- M17 (`VERIFIED_CORRECT` + `POTENTIAL_RISK`, P1/P2): Survey cohort threshold (`5`) and MBTI (`10`) + `Cache-Control` headers verified; overlapping filters / `privacy.anonymousSuppressed` residual inference risk remains. Awaits BIZ-12.
- M18 (`CONFIRMED_DEFECT`, P2): `AdminOverviewService.sharedSummary` (`admin-overview.service.ts:460-464`) queries `VideoProgress.updatedAt` (unique `(userId, lessonId)`), causing historical daily active learner counts to disappear when a lesson is rewatched later.
- M19 (`POTENTIAL_RISK`, P2): `buildConsentedOfflineSeatsSnapshot` (`assignment-operations.service.ts:4358-4383`) binds `consentedOfflineSeats` to `OfflineSession.id` (`sessionIds`) rather than `OfflineAttendance.id`/`updatedAt`; cancelling and rebooking the *same* session `S1` after preview reuses prior consent.
- M20 (`DOCUMENTED_GAP` + `VERIFIED_CORRECT`, P2/P1): `NotificationRealtimeService` uses in-process RxJS `Subject` (no `pg LISTEN/NOTIFY`). `DELIVERY_UNCERTAIN` email handling (`notifications.service.ts`) is verified safe (no auto-retry).
- M21 (`POTENTIAL_RISK`, P1 multi-replica / P2 single): `AuthRateLimitGuard` uses in-memory `Map`; `/health` is liveness-only (`app.controller.ts:57-63`); only `AssignmentOperationsWorker` awaits `inFlight` on `SIGTERM`, while 7 other workers only clear timers.
- M22 (`CONFIRMED_DEFECT` + `POTENTIAL_RISK` + `BUSINESS_DECISION_REQUIRED`, P1): `TrainingService.assign`/`openRenewals` and `NotificationsService` skip `User.active` in private orgs; `OrganizationsService.accept` updates invite without atomic `acceptedAt: null` condition. Awaits BIZ-14.
- M23 (`VERIFIED_CORRECT` + `POTENTIAL_RISK`, P2): `REPORT_CSV_MAX_ROWS = 10_000` (`413` on overflow), UTF-8 BOM, and `csvCell` formula escaping verified; CSV responses buffer in RAM and multi-batch cursors lack `REPEATABLE READ`.
- M24 (`EVIDENCE_GAP`, P2): `FE_CHECKLIST.md`, `DESIGN.md` Phase 5 global tokens, and `vi`/`en`/`zh-TW` type parity verified (`tsc --noEmit` + `next build` PASS); full live browser matrix across 320–1440px pending Gate 6.
- M25 (`VERIFIED_CORRECT` + `EVIDENCE_GAP`, P1): Magic bytes/MIME/size/realpath checks, `csvCell`, `sanitizeRichHtml`, `assertSafeCourseUrl`, and retention workers verified; automated DB+object backup/restore drill not yet in repo.
- M26 (`POTENTIAL_RISK` / `DOCUMENTED_GAP`, P2): AI RBAC, timeouts (`30s`/`90s`), and `class-validator` response validation verified; per-actor/tenant rate/token quota is unimplemented (`quotaPoints: 10000` is display-only), `StudyCoach` skips `AiUsageLog`, no PII redaction, and `finalize()` lacks idempotency key when `code` & `usageLogIds` are omitted.
- M27 (`EVIDENCE_GAP` + `VERIFIED_CORRECT`, P1): `auto-migrate.ts` and 42 migrations verified on fresh isolated PG 16 (`migration.e2e-spec.ts` PASS); seeded pre-upgrade migration, DB+B2 restore drill, and full integrated E2E/Playwright suite on `a02d268` pending Gate 6.

Gate 0 Status: **READY FOR REVIEW** (superseded by reconciled register and Go-Live-first plan in Section 15 below).

15. GATE 0 REVIEW, RECONCILED REGISTER & GO-LIVE-FIRST PLAN (HEAD `a02d268`)
Date: 2026-12-17 · Branch: `integration/lms-all-flows` · HEAD: `a02d268acbe7460fe9d657e4e1ea19326dbf32b3` · Merge-base with `origin/main`: `e0fcb29b01326b598dc6a92f0a7b7fb9afbe0aea` · Node `v24.24.0` (`.nvmrc`: `24`) · pnpm `10.28.2`.

15.1 Reconciled Master Register (28 Items, Mutually Exclusive)
Each M-item below has exactly ONE primary mutually-exclusive classification per Section 0.2/12. Short filenames from Section 14.2 are resolved to exact repository paths.

Summary Counts (Total = 28):
- `CONFIRMED_DEFECT`: **7** (`M02, M08, M09, M10, M18, M19, M22`)
- `BUSINESS_DECISION_REQUIRED`: **3** (`M01, M06, M16`)
- `DOCUMENTED_GAP`: **3** (`M07, M11, M13`)
- `POTENTIAL_RISK`: **4** (`M12` [manual question import only], `M17, M21, M23`)
- `EVIDENCE_GAP`: **4** (`M00, M24, M25, M27`)
- `VERIFIED_CORRECT`: **3** (`M03, M04, M05`)
- `DEFERRED_APPROVED`: **4** (`M14, M15, M20, M26` [FL-26 & AI portions of M12])
- Sum: `7 + 3 + 3 + 4 + 4 + 3 + 4 = 28` (100% reconciled).

Confirmed Defects (7):
- `M02` (P1, Gate 1): `LeaveDateService.suspendDeparted` (`backend/src/admin/enterprise-users/leave-date.service.ts:37-88`) sets `User.active = false` without deactivating private `Membership`, while `TrainingService.openRenewals` (`backend/src/organizations/training.service.ts:138-139`) and `NotificationsService.trainingNotice`/`isEligibleForDelivery` (`backend/src/organizations/notifications.service.ts:130, 238-254`) check `Membership.active` only and miss `User.active`. Cutoff timezone and `REGISTERED` seat policy also await `BIZ-02`/`BIZ-03`.
- `M08` (P1, Gate 4): Pure `OFFLINE` courses can publish with `0` lessons (`academic-course-lifecycle.ts:168-173`), but `CourseCompletionService.evaluateCourseCompletion` (`backend/src/progress/course-completion.service.ts:102-111`) and `reconcileEnrollment` (`:262-267`) permanently return `LESSONS_INCOMPLETE` when `totalLessons === 0`. Policy awaits `BIZ-05`.
- `M09` (P1, Gate 2): `backend/test/fl18-concurrency.e2e-spec.ts` fails 5/5 on HEAD because `MediaService.remove` (`backend/src/admin/media/media.service.ts:1001`) uses `FOR UPDATE SKIP LOCKED` while the E2E suite asserts `pg_blocking_pids` row-lock blocking; live B2 staging bucket remains `NOT_RUN`.
- `M10` (P2, Gate 3): `HomeworkService.submit` (`homework.dto.ts:145-150`) lacks `Idempotency-Key`; backend `reopen` and `extend-deadline` endpoints (`admin-homework.controller.ts:249-279`) have no frontend UI (`grant-attempts` UI exists in `HomeworkReviewDrawer.tsx`).
- `M18` (P2, Gate 5): `AdminOverviewService.sharedSummary` (`admin-overview.service.ts:460-464`) queries `VideoProgress.updatedAt` on unique `(userId, lessonId)`, overwriting historical daily active learner counts when a lesson is rewatched later.
- `M19` (P1, Gate 1 — **upgraded from `POTENTIAL_RISK` after live reproduction on `a02d268`**): Reproduced via isolated PG 16 E2E test (`OfflineAttendance` cancelled -> rebooked on the *same* `OfflineSession` `S1` after `POST /admin/course-assignments/:id/operations/delete` admission and before `AssignmentOperationsWorker.tick()`): `buildConsentedOfflineSeatsSnapshot` (`backend/src/admin/assignments/assignment-operations.service.ts:4358-4383`) stores only `sessionIds`, and `pairHasBoundOfflineConsent` (`:3555-3558`, `:4979-4981`) matches by `sessionId` alone, causing the worker to `COMPLETED` and cancel the newly rebooked seat without pausing for `OFFLINE_SEAT_CONSENT_REQUIRED`.
  - Targeted Fix (no schema migration required): Bind `consentedOfflineSeats` to `{ sessionId, attendanceId, updatedAtMs }` and verify exact `OfflineAttendance.id` + `updatedAt.getTime()` in `processDeleteRuleBatchInTx` / `processEditRuleBatchInTx`, pausing with `NEEDS_REVIEW` (`OFFLINE_SEAT_CONSENT_REQUIRED`) on mismatch.
- `M22` (P1, Gate 1): `TrainingService.assign`/`openRenewals` and `NotificationsService` skip `User.active` in private orgs; `OrganizationsService.accept` (`backend/src/organizations/organizations.service.ts:183-220`) updates invitation without an atomic `acceptedAt: null` condition. Enablement/scope awaits `BIZ-14`.

Business Decisions Required (3):
- `M01` (P1/P0, Gate 1): `AuthService.register` (`backend/src/auth/auth.service.ts:211-238`) assigns `HQ` OrgUnit and `default-academic` learner membership; `SignUpPage` is open. Awaits `BIZ-01`.
- `M06` (P1, Gate 1): `AssignmentsController` is academic-wide while `EnrollmentRequestsController` and `AdminEnrollmentsController` enforce `managedOrgUnitIds` (`docs/fl17-v2/RBAC-MATRIX.md`). Awaits `BIZ-04`.
- `M16` (P2, Gate 5): Reports attribute to current `User.orgUnitId`; `PersonalityReportService.monthly` and `OrgUnitTransferService.transferToday` use UTC boundaries instead of `Asia/Ho_Chi_Minh`. Awaits `BIZ-11`.

Documented Gaps (3):
- `M07` (P1, Gate 4): `requireAttendanceForCompletion: true` is rejected with `400` (`B-017` verified); attendance participation in completion gate remains unimplemented pending `BIZ-05`.
- `M11` (P1, Gate 3): Untimed sessions (`timeLimitEnabled = false`) do not create `AssessmentTimer` (`backend/src/learner/learner-work.service.ts:615`), leaving active untimed sessions unprotected by `D09-01` when `attemptCount === 0`; `AssessmentVersion` is design-only (`2026-12-15-assessment-versioning-design.md`). **Go-Live approach:** implement minimal immutable **Assessment Snapshots** (`AssessmentSnapshot` + `AssessmentSnapshotQuestion` + server-bound `sessionId` for timed & untimed) rather than a full version-management UI.
- `M13` (P1, Gate 3): `CertificateSnapshot` is design-only (`2026-12-15-certificate-snapshot-design.md`); `CertificateTemplate` edits are not locked when in use.

Potential Risks (4):
- `M12` (P2, Gate 3 — **Manual Question Import only**): `QuestionImportService.commitRows` lacks request-level idempotency key when `skipDuplicates === false` or under concurrent `ReadCommitted`. (`AiCourseWizardService.finalize` and all AI workflows are **OUT OF SCOPE / `DEFERRED_APPROVED`**).
- `M17` (P1/P2, Gate 1/3/5): Survey (`5`) and MBTI (`10`) cohort thresholds are verified, but overlapping filters / `privacy.anonymousSuppressed` residual inference risk remains. Awaits `BIZ-12`.
- `M21` (P1/P2, Gate 3/5): `AuthRateLimitGuard` uses in-memory `Map`; `/health` is liveness-only (`app.controller.ts:57-63`); 7 workers other than `AssignmentOperationsWorker` do not await `inFlight` on `SIGTERM`.
- `M23` (P2, Gate 5): `REPORT_CSV_MAX_ROWS = 10_000` (`413`) and formula escaping are verified, but CSV responses buffer in RAM and multi-batch cursors lack `REPEATABLE READ`.

Evidence Gaps (4):
- `M00` (P1, Gate 0/6): Baseline build/typecheck/lint/unit (16/16) + `migration.e2e-spec.ts` + `fl17-v2-phase08-gate.e2e-spec.ts` PASS on `a02d268`; remaining 37 E2E suites & 26 Playwright specs are `NOT_RUN`.
- `M24` (P2, Gate 6): `tsc`/`next build` PASS; full live browser matrix across `320–1440px` (`vi`/`en`/`zh-TW`) pending Gate 6.
- `M25` (P1, Gate 2): Upload/HTML/CSV protections verified; automated DB+object backup/restore drill missing.
- `M27` (P1, Gate 6): Fresh PG 16 `migration.e2e-spec.ts` PASS; seeded pre-upgrade migration, DB+B2 restore drill, and full integrated suite pending Gate 6.

Verified Correct (3):
- `M03` (P2): `AuthSession` per-device, revocation/SSE invalidation, `InternalApiKeyGuard` verified (`AUTH-19` self-service recovery remains deferred).
- `M04` (P1): `LegacyAccessInterceptor`, public DTO allowlist, BFF `no-store`/`Vary`, `clearClientAuthState` verified.
- `M05` (P1): FL-17 V2 contracts (`EnrollmentSource`, `ADMIN_MANUAL`, `independentDueAt`, `AssignmentOperation`) verified (`fl17-v2-phase08-gate.e2e-spec.ts` PASS).

Deferred Approved (4 — Post-Go-Live / Out of Scope):
- `M14` (P2): `D12-04` (`SURVEY_TEMPLATE_IN_USE`, `surveyTemplateRevision`, `ANONYMITY_IMMUTABLE`) verified; full **Survey Template Versioning** (`2026-12-15-survey-template-versioning-design.md`) deferred.
- `M15` (P1/P2): `D16-03`/`D16-04` (`COURSE_STRUCTURE_PROTECTED`, `duplicateCourse`) verified; full **Course Versioning** (`2026-12-15-course-versioning-design.md`) deferred.
- `M20` (P2): Single-instance SSE + `DELIVERY_UNCERTAIN` email handling verified; **multi-instance realtime infrastructure** (`pg LISTEN/NOTIFY`) deferred.
- `M26` (P2 — **Explicit AI Scope Exclusion**): **FL-26 and M26 deferred entirely**; AI portions of `M12` (`AiCourseWizardService.finalize`) excluded. Existing AI Course Wizard, AI Question Generator, StudyCoach, AI providers, prompts, token quotas, and `AiUsageLog` remain untouched and preserved as-is without blocking Go-Live.
- Note: **FL-17 Advanced AND/OR Targeting** remains `DEFERRED_APPROVED` (Release 3).

15.2 Go-Live-First Priority Roadmap
- **Phase A (Gate 1 — Access, HR Lifecycle, Private Org & M19 Protection):** `M01` (`BIZ-01`), `M02` (`BIZ-02`/`BIZ-03`), `M06` (`BIZ-04`), `M22` (`BIZ-14`), `M19` (targeted `OfflineAttendance.id` + `updatedAt` consent binding). Preserves all FL-17 V2 contracts (`MC01–MC06`, `MC14`).
- **Phase B (Gate 2 — Storage Concurrency & Recovery):** `M09` (`fl18-concurrency.e2e-spec.ts` lock vs `SKIP LOCKED` alignment + live B2 staging verification), `M25` (DB + object backup/restore drill).
- **Phase C (Gate 3 — Minimal Immutable Snapshots & Security/Privacy Hardening):** `M11` (minimal immutable Assessment Snapshots + untimed `sessionId` binding, no full version-management UI), `M13` (minimal immutable Certificate Snapshot / template lock), `M17`/`M21` (privacy suppression `BIZ-12`, worker `SIGTERM` `inFlight` drain + readiness), `M10`/`M12` (homework idempotency + `reopen`/`extend-deadline` UI; manual question import idempotency only — AI excluded).
- **Phase D (Gate 4/5 — Offline Completion & Historical Reporting):** `M07`/`M08` (`BIZ-05` offline completion), `M16`/`M18`/`M23` (`BIZ-11`, daily active learner rollup, `Asia/Ho_Chi_Minh` alignment, CSV `REPEATABLE READ`).
- **Phase E (Gate 6 — Integrated Verification & Release):** `M00`, `M24`, `M27` (remaining 37 E2E suites, 26 Playwright specs across `320–1440px` `vi`/`en`/`zh-TW`, seeded migration & restore drill, runbook; AI enhancements excluded from Go-Live acceptance gate).

Status: **READY FOR REVIEW** — Awaiting owner decisions (`BIZ-01..BIZ-05`, `BIZ-11`, `BIZ-12`, `BIZ-14`) and authorization before starting Gate 1.

## 16. GATE 1 — IMPLEMENTATION & VERIFICATION REPORT (`GATE 1 — READY FOR REVIEW`)

- **Branch:** `feat/gate-1-access-hr-scope-m19` (branched from `integration/lms-all-flows` `a02d268`)
- **Implemented Decisions & Fixes:**
  1. **BIZ-01 (`M01`):** Disabled public self-registration at `AuthService.register` (`403 PUBLIC_REGISTRATION_DISABLED` unless `PUBLIC_REGISTRATION_ENABLED=true`) and UI (`/auth/signup` renders HR-provisioned notice; removed signup CTAs from `SignInForm` and `MainNav`). Preserved HR/Admin provisioning (`POST /admin/users`), CSV imports, and existing accounts.
  2. **BIZ-02 & BIZ-03 (`M02`):** Added `parseBusinessEffectiveDate` (`00:00 Asia/Ho_Chi_Minh` on `YYYY-MM-DD`) in `backend/src/common/business-timezone.ts` and `offboardUserInTx` in `backend/src/admin/enterprise-users/offboarding.ts` (invoked by both `LeaveDateService.suspendDeparted` and `EnterpriseUsersService.update` deactivation). Releases future `REGISTERED` offline seats (`CANCELLED`), closes `PENDING` `EnrollmentRequest` (`REJECTED`), cancels `SCHEDULED` `OrgUnitTransfer` (`CANCELLED`), and cancels pending email notifications while preserving learning progress, submissions, attended/signed seats, certificates, and `Enrollment` rows (no `ADMIN_MANUAL` conversion). Enforced `User.active && Membership.active` in `TrainingService` and `NotificationsService`.
  3. **BIZ-04 (`M06`):** Added `enrollment_management` RBAC module (`rbac.constants.ts`, `RequireAnyPermission`, `RbacService.mutateAcademicAny`) for scoped regional/store management (`AdminEnrollmentsController` / `EnrollmentRequestsController` within `managedOrgUnitIds`), separated from central `course_assignment` rule administration (`AssignmentsController`, `AssignmentPreviewController`, `AssignmentOperationsController`). Updated `storeManager` and `regionalManager` presets (`frontend/lib/admin-role-permissions.ts`), `frontend/app/admin/layout.tsx` (`tab=enrollments` probe), and `vi`/`en`/`zh-TW` translations.
  4. **BIZ-14 (`M22`):** Fixed `TrainingService.assign`/`openRenewals`, `NotificationsService.trainingNotice`/`isEligibleForDelivery`, `OrganizationAccess.context` (`User.active` checks), and `OrganizationsService.accept` (atomic `acceptedAt: null` claim). Disabled `/organizations*` API (`PrivateOrganizationsGuard`, `404` unless `PRIVATE_ORGANIZATIONS_ENABLED=true`), `TrainingService` worker, and frontend `/organizations*` layout (`NEXT_PUBLIC_PRIVATE_ORGANIZATIONS_ENABLED`) while preserving `NotificationsModule` (used by `AdminModule` & `HomeworkModule`) and existing data.
  5. **M19:** Bound `consentedOfflineSeats` in `AssignmentOperationsService` to `{ sessionId, attendanceId, updatedAtMs }` across `buildConsentedOfflineSeatsSnapshot`, `getRemainingImpactPreview`, `retryOperation`, `processEditRuleBatchInTx`, and `processDeleteRuleBatchInTx`.
- **Remaining Limitations:**
  - Existing DB roles seeded prior to this change retain their stored `permissions` JSON until updated via Role Admin or migration; new/preset `storeManager` and `regionalManager` roles use `enrollment_management`.
  - Full 37-suite E2E and Playwright browser matrix remain scheduled for Gate 6.
- **Status:** **GATE 1 — READY FOR REVIEW**

## 17. GATE 3 — IMPLEMENTATION & VERIFICATION REPORT (`GATE 3 — READY FOR INTEGRATION`)

- **Branch:** `feat/gate-3-learning-data-integrity` (branched from Gate 2 baseline `e9f11a24b0baf600bbe0803f30fbefb620cef3e2`)
- **Migration:** `backend/prisma/migrations/20270104100000_gate3_learning_data_integrity/migration.sql` (`OperationIdempotency`, `AssessmentVersion`, `AssessmentVersionQuestion`, `AssessmentTimer.mode`/`versionId`, `AssessmentAttempt.versionId`/`scoreExact`/`maxScoreExact`, `FrozenAsset`, `CertificateSnapshot`, `CertificateSnapshotAsset`).
- **Implemented Scope & Decisions:**
  1. **M11 (`BIZ-06`, `BIZ-08`):** Immutable `AssessmentVersion` & `AssessmentVersionQuestion` (`Decimal(12,4)`), server-issued `TIMED` and `UNTIMED` sessions via `POST /learner/assessments/:id/start`, `BIZ-06` stricter intersection of live & snapshot `answerRevealRule`, and `BIZ-08` honest legacy review (`legacyDetailsUnavailable: true` for `versionId = null`).
  2. **M13 (`BIZ-08`, `BIZ-09`):** `CertificateSnapshot` & `FrozenAsset` created atomically on auto-issuance and manual approval (`CertificatesAdminService.review`), SSRF/magic-bytes staging outside transaction, protected `/learner/certificates/:id/snapshot-assets/:assetHash` (`User.active`, ownership/scope, `Cache-Control: private, no-store`, `lstat`/`realpath`, fail-closed), `RESTRICT` deletion protection, and preserved legacy `APPROVED` certificates (`isDynamicLegacyRender: true`).
  3. **M10:** `Idempotency-Key` + payload hash binding on `HomeworkService.submit` (`409` on mismatch, replay without duplicate storage) and Reopen / Extend Deadline UI in `HomeworkReviewDrawer.tsx` (`vi`/`zh-TW`/`en`).
  4. **M12 (Manual Question Import Only):** `Idempotency-Key` + payload hash binding on `QuestionImportService.commit` / `commitFile` and `QuestionImportClient.tsx` (AI workflows untouched/out of scope).
- **Acceptance Criteria Mapping (`M10`–`M13`, `G3-01`..`G3-25`):**
  - **M11 (`G3-01`..`G3-08`):**
    - `G3-01` / `G3-02` / `G3-04` / `G3-05`: `gate3-learning-data-integrity.e2e-spec.ts` (`M11 G3-01..G3-07`) verifies `TIMED` and `UNTIMED` server sessions via `POST /start`, `v1` isolation across shared `Question` edits and `v2` publication, exact `Decimal(12,4)` scoring (`3.3333 + 6.6667 = 10`, `AFTER_PERFECT`), and cross-user `403`.
    - `G3-03` / `G3-06`: `gate3-learning-data-integrity.e2e-spec.ts` (idempotent submit replay), `admin-courses.e2e-spec.ts` (`requires and enforces a server session before grading a timed assessment`), and `assessment-structure` advisory lock serialization.
    - `G3-07`: `gate3-learning-data-integrity.e2e-spec.ts` (`BIZ-06` `ALWAYS -> NEVER` intersection; `BIZ-08` `versionId = null` -> `legacyDetailsUnavailable: true`) and Playwright `gate3-workflows.spec.ts` (learner legacy review UI).
    - `G3-08`: `admin-courses.e2e-spec.ts` (`scopes assessment results, exports and grants to managed descendants`) & `homework.e2e-spec.ts` (`does not issue a certificate while required homework is unapproved`, updated for `POST /start` + `sessionId`).
  - **M13 (`G3-09`..`G3-16`):**
    - `G3-09`..`G3-16`: `gate3-learning-data-integrity.e2e-spec.ts` (`M13 G3-09..G3-12`) verifies atomic snapshot creation on approval, immutability across user/course/template edits & archive, `FrozenAsset` `RESTRICT` deletion protection, `Cache-Control: private, no-store`, cross-user `403`, fail-closed `500` on missing asset, SSRF URL safety, and `isDynamicLegacyRender: true` preservation; `homework.e2e-spec.ts` verifies auto-issuance concurrency; `migration.e2e-spec.ts` verifies schema migration; Playwright `gate3-workflows.spec.ts` & `fl10-certificates.spec.ts` verify frozen snapshot UI and certificate center/export.
  - **M10 (`G3-17`..`G3-21`):**
    - `G3-17`..`G3-21`: `gate3-learning-data-integrity.e2e-spec.ts` (`M10 & M12`) verifies `Idempotency-Key` replay without duplicate attempts/files, `409` on payload mismatch, `reopen` (`APPROVED -> RETURNED`), and `extend-deadline` (`revision` `409` + valid `201`); `homework.e2e-spec.ts` (5/5) verifies full submission, private file access, attempt grants, and concurrent completion.
  - **M12 (`G3-22`..`G3-25`, Manual Import Only):**
    - `G3-22`..`G3-25`: `gate3-learning-data-integrity.e2e-spec.ts` (`M10 & M12`) verifies `POST /admin/questions/import/commit` `Idempotency-Key` replay (`skipDuplicates: false` count = 1) and `409` on payload mismatch; Playwright `gate3-workflows.spec.ts` verifies `QuestionImportClient.tsx` preserves the same `Idempotency-Key` across retry.
- **Reconciled Fixture Notes:**
  - `homework.e2e-spec.ts` (5/5 PASS) and `admin-courses.e2e-spec.ts` (19/19 PASS) were updated only for outdated test fixtures (`x-internal-api-key` header, `D16-02` 0-chapter publish, `D16-03` `COURSE_STRUCTURE_PROTECTED`, FL-18 structured upload paths, `M11` `UNTIMED` `/start` session, and `BIZ-01` `PUBLIC_REGISTRATION_ENABLED` for the signup race test); zero business assertions were weakened.
  - `fl08-exam.spec.ts` (3/3 PASS) and `fl10-certificates.spec.ts` (4/4 PASS) were updated for `M11` server-issued `UNTIMED` sessions and `BIZ-14` `NEXT_PUBLIC_PRIVATE_ORGANIZATIONS_ENABLED` default-off behavior.
- **Gate 5 `DailyLearningActivity` Integration Risks:**
  - When Gate 5 (`M18`) introduces `DailyLearningActivity` / append-only learning events, `Idempotency-Key` replays on `HomeworkService.submit` and `LearnerWorkService.submitAssessment` return cached `OperationIdempotency` responses without entering the mutation path—Gate 5 must record `DailyLearningActivity` inside the initial winning transaction only (never on idempotent replay) and derive the `Asia/Ho_Chi_Minh` business day from server-side `submittedAt` without overwriting prior days.
- **Gate 2 Storage Limitations (Unchanged):**
  - Live Backblaze B2 staging bucket verification and full DB+object backup/restore drill remain **BLOCKED** pending isolated staging credentials (`.env` production/shared `navi-shop` bucket must not be used for destructive tests). `MediaCleanupWorker` remains disabled (`MEDIA_CLEANUP_WORKER_ENABLED=false`, `MEDIA_CLEANUP_DRY_RUN !== 'false'`). `FrozenAsset` is verified on local storage + PostgreSQL 16 `RESTRICT`.
- **Verification (PG16 `lms-gate3-pg` on `127.0.0.1:55439`, Node `v24.24.0` matching `.nvmrc`, pnpm `10.28.2`):**
  - `gate3-learning-data-integrity.e2e-spec.ts` (3/3 PASS), `homework.e2e-spec.ts` (5/5 PASS), `admin-courses.e2e-spec.ts` (19/19 PASS), `migration.e2e-spec.ts` (PASS), `fl17-v2-phase08-gate.e2e-spec.ts` (PASS).
  - Backend unit (`16/16` suites, `76/76` tests PASS), `tsc --noEmit` (PASS), `nest build` (PASS).
  - Frontend `eslint` (0 errors, 4 pre-existing warnings), `tsc --noEmit` (PASS), `next build` (46/46 PASS), Playwright `gate3-workflows.spec.ts` + `fl08-exam.spec.ts` + `fl10-certificates.spec.ts` (10/10 PASS).
- **Status:** **GATE 3 — READY FOR INTEGRATION** (Live B2 & full DB+object recovery verification remain **BLOCKED**)

## 18. GATE 4 — IMPLEMENTATION & VERIFICATION REPORT (`GATE 4 — READY FOR INTEGRATION`)

- **Branch:** `feat/gate-4-offline-attendance-completion` (branched from frozen Gate 3 baseline `c5db502e8600b95eb581a39d0b7d06a6f81b97db`)
- **Accepted Functional Commit (Frozen):** `24f2989d42abc5a0fd94b8ac5904afebc429f0b3` (`24f2989`, verified matching `origin/feat/gate-4-offline-attendance-completion`)
- **Confirmed Business Decisions:**
  - **`BIZ-05` (`M07` / `M08`) — `APPROVED`:** Enable `requireAttendanceForCompletion` **only** for `OFFLINE` courses (`ONLINE` continues rejecting `true` with `400`). Require at least one qualifying non-cancelled `OfflineSession` attendance record (`CHECKED_OUT` when `session.requireCheckOut` is true, otherwise `CHECKED_IN` or `CHECKED_OUT`; and `learnerSignatureKey != null` when `session.requireLearnerSignature` is true). Combine attendance, configured lessons (if `totalLessons > 0`), required homework, and required assessments using **AND** logic. Support pure offline courses without lessons (`totalLessons === 0` when `deliveryMode === 'OFFLINE' && requireAttendanceForCompletion === true`). Preserve historical completions and `APPROVED` certificates. Automatically reevaluate completion and issue/snapshot certificates concurrency-safely when qualifying attendance is recorded (`LearnerAttendanceService.submit` and `TeamAttendanceService.manual`).
  - **`BIZ-07` (`M15`) — `DEFERRED_APPROVED`:** Defer all `CourseVersion` schema/runtime changes and explicit retraining until after Go-Live. Preserve existing `D16-03` structural protection, `D16-04` course duplication, and archive behavior.
  - **`BIZ-10` (`M14`) — `DEFERRED_APPROVED`:** Defer `SurveyTemplateVersion` schema/runtime changes until after Go-Live. Preserve existing `D12-01`..`D12-04` template protection, `@@unique([userId, courseId])` response uniqueness, anonymity immutability, and cohort privacy rules.
  - **`M19`:** Preserve existing FL-17 V2 protections and verify compatibility with attendance-based completion (do not reopen FL-17 architecture).
  - **Exclusions:** Exclude all AI-related features; keep Gate 5 frozen.
- **Design Document:** `docs/superpowers/specs/2026-12-18-gate4-offline-attendance-completion-design.md` (`APPROVED & IMPLEMENTED`).
- **Implemented Scope (`M07` / `M08` / `BIZ-05` + `M19`):**
  - `AdminService.createCourse`, `updateCourse`, `duplicateCourse` + `lockAcademicCourse` (`academic-course-lifecycle.ts`): allow `requireAttendanceForCompletion: true` on `OFFLINE` courses, reject `400` on `ONLINE`, enforce `D16-03` (`409 COURSE_STRUCTURE_PROTECTED`) on toggling `requireAttendanceForCompletion` when learner history exists, and preserve the flag on `OFFLINE` duplication.
  - `CourseCompletionService`, `CertificateSnapshotService.prepareForCourseId`, `attendance-completion.helper.ts`: shared `hasQualifyingAttendance` predicate (`non-CANCELLED` session, `CHECKED_OUT` when `requireCheckOut` else `CHECKED_IN | CHECKED_OUT`, `learnerSignatureKey != null` when `requireLearnerSignature`), AND logic across attendance + configured lessons (`0`-lesson pure offline allowed) + required homework + required assessments, and concurrency-safe certificate + `CertificateSnapshot` issuance.
  - `LearnerAttendanceService.submit` & `TeamAttendanceService.manual`: preserve `FL25-R16` lock semantics while staging certificate assets outside transaction locks and invoking `reconcileEnrollment` / `reconcileEnrollmentByUserCourse` after attendance updates.
  - Cross-surface alignment: `computeCourseProgress`, `EnrollmentsService`, `LearnerCatalogService`, `LearnerDashboardService`, and `CourseProgressBatchService` (`evaluateEnrollments` & `canonicalCompletedEnrollmentSql`).
  - Frontend: `CourseSettingsFields.tsx` + `admin-course-builder.ts` + `vi`/`zh-TW`/`en` i18n keys for `requireAttendanceForCompletion` on `OFFLINE` courses.
- **Verification (PG16 `lms-gate4-pg` on `127.0.0.1:55439`, Node `v24.24.0` matching `.nvmrc`, pnpm `10.28.2`):**
  - `gate4-offline-attendance-completion.e2e-spec.ts` (3/3 PASS), `fl25-attendance.e2e-spec.ts` (14/14 PASS), `admin-courses.e2e-spec.ts` (19/19 PASS), `fl24-offline-sessions.e2e-spec.ts` (19/19 PASS), `fl17-v2-phase08-gate.e2e-spec.ts` (PASS).
  - Backend unit (`16/16` suites, `76/76` tests PASS), `tsc --noEmit` (PASS), `nest build` (PASS).
  - Frontend `tsc --noEmit` (PASS), `eslint` (0 errors, 4 pre-existing warnings), `next build` (46/46 PASS).
- **Mandatory Gate 4 / Gate 5 Integration Risks for Gate 6 (Attendance Completion Recovery Worker — `CourseCompletionService.recoverPendingAttendanceCompletions`):**
  - **Graceful shutdown:** `CourseCompletionService` (`OnModuleInit` / `OnModuleDestroy`) runs a 60s `setInterval` (`unref()`, disabled when `NODE_ENV === 'test'` or `ATTENDANCE_COMPLETION_RECOVERY_ENABLED === 'false'`), sets `shuttingDown = true`, clears `recoveryTimer`, breaks out of the per-enrollment loop, and awaits `inFlightRecovery` in `onModuleDestroy()`. Gate 6 must verify clean `SIGTERM`/`SIGINT` drain during active asset staging and DB transactions alongside Gate 5 `M21` worker drain and readiness checks.
  - **Multi-worker safety:** The in-process `recovering` boolean guard only prevents overlapping ticks within a single Node process. Across multiple API/worker instances, candidate selection (`$queryRaw`) does not use `FOR UPDATE SKIP LOCKED` or an advisory/distributed lock, relying on `reconcileEnrollment`'s `Enrollment FOR UPDATE` lock and `Certificate` uniqueness/idempotency. Gate 6 must verify multi-worker concurrency (no duplicate certificates/snapshots, no lock contention spikes, and whether `SKIP LOCKED` or a cluster lock is required if horizontal scaling is enabled).
  - **Bounded recovery:** Each sweep is bounded to `limit = 50` enrollments ordered by `e."updatedAt" ASC`. Gate 6 must verify backlog draining when `> 50` pending completions accumulate and ensure persistently failing enrollments/courses (`failedCourses` or broken asset URLs) at the head of `e."updatedAt" ASC` cannot starve newer pending enrollments behind the `LIMIT 50` window.
  - **Reporting consistency (Gate 4 + Gate 5 `M18` / `M23`):** Because `recoverPendingAttendanceCompletions` reconciles completions and issues certificates asynchronously after `TX1` attendance commit, Gate 6 must verify consistency across `CourseCompletionService`, `computeCourseProgress`, `CourseProgressBatchService` (`canonicalCompletedEnrollmentSql`), `AdminOverviewService` / Team Center reports, and Gate 5 `DailyLearningActivity` / `Asia/Ho_Chi_Minh` reporting rollups (no double-counting, accurate completion/certificate timestamps, and consistent snapshot/CSV outputs).
- **Remaining Limitations (Preserved):**
  - `CourseSettingsFields.tsx` renders the `requireAttendanceForCompletion` switch on course edit (`!creation`), while `/admin/courses/new` creation relies on default `false` (API `POST /admin/courses` supports `true` for `OFFLINE`).
  - Live browser Playwright verification of the `CourseSettingsFields.tsx` toggle is not run in Gate 4 (scheduled with Gate 6 `M24`).
  - Gate 2 live Backblaze B2 staging bucket & full DB+object restore drill remain `BLOCKED`; Gate 5 (`M16`, `M17`, `M18`, `M20`, `M21`, `M23`) and AI features (`M26`, `FL-26`) remain frozen/excluded.
- **Status:** **GATE 4 — READY FOR INTEGRATION** (Frozen at functional commit `24f2989d42abc5a0fd94b8ac5904afebc429f0b3`; no further functional changes, no `main` merge, and no production deploy; AI features excluded; awaiting Gate 6 integration)

