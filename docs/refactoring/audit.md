# Gate 6 maintainability audit

**Decision requested** — approve only [Wave 1](plan.md). Start with report scoring and filter semantics. The 5,701-line assignment module has the largest maintenance burden, but its 1,067-line edit batch combines database effects with decisions about existing enrollments. A first extraction there would require much more evidence.

## Baseline and evidence

Origin and local `feat/gate-6-final-integration` matched `6e86e0c611861983715d7a335cd5cc49595af958`. Only `?? backend/uploads/` preceded the scan. The new local branch is `refactor/clean-code-modularity`. No application edits, migrations, pushes, runtime tests or production access in Phase 0.

- [Ranked inventory](inventory.md) covers all 47 files over 600 lines. [Dependency graph](graph.md) lists inbound modules, dependencies, cycles and direct transaction sites. Use rank for size and the table below for priority.
- Input was `git ls-files backend/src frontend` filtered to TS, TSX, JS, JSX, MJS, CJS and CSS, excluding scripts, tests, specs, public assets, generated directories, config files and next-env. 746 files. TypeScript 6.0.3 parsed source, including declarations. Physical LOC includes blanks and comments through the last nonblank line. Checkout bytes can vary with CRLF. Imports resolve relative paths and frontend @/ including index files. The graph cannot prove runtime reachability or cover computed imports, CSS imports, DI or HTTP. Pages can have zero inbound imports.
- Source authorities include [AGENTS](../../AGENTS.md), [product](../../PRODUCT.md), [design](../../DESIGN.md), [overview](../PROJECT_OVERVIEW.md), [master plan](../BUG-17122026/LMS-MASTER-HARDENING-IMPLEMENTATION-PLAN.md), [acceptance matrix](../lms-master/GATE-6-ACCEPTANCE-MATRIX.md) and [final evidence](../lms-master/FINAL-GATE.md). Use final evidence for later reruns of earlier matrix failures. These are historical results.
- Applied local architecture and deepening guidance, domain modeling, brainstorming, writing plans, Git safety, LMS rules, permission audit, diagnosis, TDD, review and verification guidance within the single-agent documentation scope. Dedicated database-concurrency-audit and cross-flow-regression skills were absent from repository and user skill searches. Their checks are mapped to the transaction inventory, Gate 6 and per-wave suites below. No duplicate skills installed.

## Priority and exclusions

Wave | Benefit and seam | Coupling and regression exposure | Existing evidence to extend
---|---|---|---
1 | High leverage from one filter definition and one satisfaction calculator | Low computational coupling, high consequence if cohort selection moves | FL-20 round 2 has 4/5-person cases. Add exact score and fallback assertions
2 | Separate filter presentation from a 547-line ReportContent | Medium, URL state, translations and focus | FL-20 mocked reports and full-stack smoke
3 | Isolate variable-column CSV formatting shared across report types | Medium, byte and error contract | gate5.spec.ts tests row limit and formula handling
4 | Separate homework CSV row projection and reconcile identical array readers | High, grader access and audit timing | homework and Gate 3 E2E, add mixed JSON and multi-page cases
5 | Keep template URL collection and layout replacement together | High, immutable certificate references | Gate 3 and 4, add ordered asset fixtures
6 | Localize operation permission decisions | Very high, HR, worker and preview callers | FL-17 V2 including scale, add action combinations
7 | Recheck integrated SHA | Cross-flow effects | Full final matrix

**Hold** the locale files and type contract (ranks 2–5), AI wizard and AI paths in shared files. Large data tables have little executable complexity. Defer media routing, announcement dispatch, attendance writes, assessment grading, completion, exam timers, rich text, shared transport and dashboard queries. Their size alone does not justify moving I/O, authorization, timers or hooks. Media routing at L638 depends on purpose and actor. Announcement date validation at L299 is short and depends on scheduling time. Splitting either without a second stable consumer or stronger fixtures offers limited leverage. Keep existing facades and DI. Removing a proposed module should force meaningful policy back into its caller. Drop any extraction that only forwards arguments.

## Hardcoding and type inventory

Counts are lexical matches across the scan including excluded-from-change paths. They identify review sites, not violations.

Category | Evidence | Disposition
---|---|---
Operational | assignment-operations.service.ts L70–74 has separate 30,000 ms leases, 1,000 batch, 2,000 manifest chunk, 15 min cap. media.service.ts L39 has 7-day temp TTL | Already named. Preserve independent clocks, retry and expiry semantics
Business | feedback-privacy.ts minimum 5, report-data.service.ts L25–28 scale 9/7 vs rating ≥5 and exactly 4, L34 export 10,000 | Keep privacy and export limits in their domains. Name category codes locally. Preserve rating 4.5 as detractor
Domain | 151 quoted default-academic occurrences in 59 files, 14 ADMIN_MANUAL in 11. HOMEWORK.SUBMISSIONS_EXPORTED at homework.service.ts L2234 area | Preserve provenance, audit identifiers and Prisma types. A shared academic ID does not imply the same membership test
i18n | 343 useLocale calls in 281 files. LearningReportsPanel maps enrollment codes through d. Homework CSV uses fixed English headings | Keep vi, en and zh-TW keys and exact CSV bytes. Avoid translating wire values
Styling | globals.css tokens, components/ui primitives, app/admin/page.tsx Button and EnterpriseSelect. Narrow scan for numeric red/blue/slate/gray/green/amber/zinc bg/text/border classes found zero | No broad style compliance inference. Preserve responsive variants and focus behavior
Configuration | 69 process.env references in 28 files. NEXT_PUBLIC_SUPPORT_EMAIL required for verified build setup. LMS_TEST_WEB_URL used by tests | Retain flags, defaults and existing config sources
Types | 25 TypeScript AnyKeyword nodes. admin.service.ts L1092 updateLesson input, users.controller.ts L62 body and auth strategies need separate contract evidence | Avoid changing decorator metadata, transformation or validation. Use narrow structural data inputs for new pure functions. Keep IDs strings

## Equivalence decisions

- **Same expression** in report-data.service.ts L33 and L93, `!!v && v !== 'ALL'`. Both accept optional strings. Keep the public filterValue. The neighboring has predicate accepts ALL and non-string values, so retain it.
- **Same runtime projection** in homework.service.ts L112 and learner-work.service.ts L1520. Both return [] for non-arrays and filter solely on string type, retaining empty strings, duplicates and order. Input types differ. Assignment operations L4251 also deduplicates and sorts. Learner index normalization L1494 coerces numbers. Neither can use the same semantics.
- **Shared escaping, distinct exports** in report-data.service.ts L45 and homework.service.ts L2185. Both already import csvCell. Report columns depend on first appearance and business time. Homework has ten fixed columns, ISO conversion, sequential page reads and an audit. Keep separate.
- **Similar interfaces, distinct disclosures** in [FL-12](../flows/FL-12-feedback.md), [FL-20](../flows/FL-20-admin-reports.md) and [FL-23](../flows/FL-23-team.md). Eligible anonymous answers can affect summaries while list, pagination and CSV use identified rows. Scoped users, searches and exports restrict anonymity. Do not merge summary and list inputs.
- Desktop and mobile certificate views share a subject and many imports. Matching layout, local state and event behavior are unproven. Keep both render paths.

## Ownership and dependencies

~~~mermaid
flowchart LR
  Page["/admin"] --> Panel[LearningReportsPanel]
  Panel -->|HTTP| Admin[AdminOverviewController]
  Team[TeamCenterController] --> Report[ReportDataService]
  Admin --> Report
  Report --> Privacy[feedback-privacy]
  Report --> Tree[UnitTreeReportService]
  Report --> Batch[CourseProgressBatchService]
  Worker[AssignmentOperationsWorker] --> Ops[AssignmentOperationsService]
  HR[Leave dates and unit transfers] --> Ops
  Ops --> Targets[EnrollmentTargetsService]
  Ops --> Revoke[Smart Revoke decision]
  Ops --> PG[(PostgreSQL)]
  Report --> PG
~~~

The graph contains two type-only return edges, reconciliation → enrollment targets and catalog-page → learner catalog. Preserve import type. A runtime import cycle goes auth-client → team-center → api → auth-client. Do not introduce eager reads or new dependencies on these modules. No backend forwardRef call found. No cycle remediation proposed.

88 direct $transaction calls across 37 modules. Zero direct calls can still mean participation in caller-owned transactions. The [call-site register](graph.md#direct-transaction-calls) complements the following review points.

- ReportQueryDto and PermissionsGuard stay ahead of reporting. AdminOverviewController resolves scope before export and checks for narrowing afterwards. ReportDataService.report L209–215 reads ordinary lists directly and creates transaction-bound collaborators for exports under RepeatableRead with timeout 30000. Retain active academic checks, managed-unit unions, strict filters and private cache headers.
- Homework has seven direct transaction calls. Keep file cleanup, ambiguous commit handling, purge and review side effects with their owners. OfflineSessionsService owns seat writes and lock helpers. CertificateSnapshotService.createSnapshotInTx consumes a caller transaction. Keep staging before persistence and cleanup separate.
- Assignment operations L1142, L2191 and L2614 own direct transactions. Claim SQL L1731 uses FOR UPDATE SKIP LOCKED and increments fenceToken. Actor and lease checks at L1751–1858, pause/audit and batch execution stay in place. Preserve advisory and row lock order, timeouts, retries, worker drain, reconciliation, consent, source protection and historical records. Never migrate these into a calculator.
- LegacyAccessInterceptor retains public workspace filtering, private 404s and lifecycle boundaries. Scope denial, audit, hidden personal fields and unaltered ordering are observable behavior.

## Owner register and reusable guidance

No new defect confirmed by static review. Record any future discrepancy separately with frozen SHA, reproduction, expected and actual evidence, and owner disposition. Historical limitations remain isolated live B2 blocked, physical mobile verification outstanding, BIZ-14 skipped and FL-24 learner S-10 dependent on SSR backend data. No shared bucket use.

**Proposed skill only** — `behavior-preserving-refactoring` would coordinate existing skills where none owns the full handoff. Input is a frozen SHA and owner-approved file list. Output is a before/after contract ledger, dependency and transaction diff, test evidence at both SHAs, defect register, remote parity and next approval gate. Delegate policy to existing checklists. Stop on scope drift or unexplained differences. No skill files created.
