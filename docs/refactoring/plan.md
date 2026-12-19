# Scoped clean-code refactoring implementation plan

**Goal** — make policy easier to understand and test while retaining Gate 6 behavior.

**Architecture** — keep Nest facades, DI and React state owners. Extract in-process calculations and projections with no new adapters, providers, barrels or forwardRef. No changes to AI, data structures, flags, migrations, UI meaning or deferred features.

**Stack** — TypeScript, NestJS, Prisma, PostgreSQL 16, Next.js, Jest and Playwright. One agent. [Audit](audit.md) · [Baseline sizes](inventory.md) · [Graph](graph.md).

**Approval state** — Waves 1, 2, 3, 4, 5, and 6 approved, implemented, and closed on `refactor/clean-code-modularity` (Wave 5 implementation tip `f73537bc35a342e5ea825975b67732272427cf50`; see [Wave 1](wave-1.md), [Wave 2](wave-2.md), [Wave 3](wave-3.md), [Wave 4](wave-4.md), [Wave 5](wave-5.md), and [Wave 6](wave-6.md) for checks, storage-isolation procedure, and limitations). Wave 7 awaits approval. Each wave requires explicit approval against its own starting SHA. Wave 1 starts at `6e86e0c611861983715d7a335cd5cc49595af958`. For subsequent waves use the last approved remote tip and confirm no drift. Scope below is a maximum. Each wave stands alone and requires no imports from a previous extraction. Recheck line references after earlier changes.

## Common procedure for each approved wave

- [ ] Record HEAD, branch, remote, untracked state, byte/line sizes, largest affected functions and importers. Reject unrelated changes. Keep uploads untracked. Run baseline unit, E2E and browser selections below before edits.
- [ ] Add the listed characterization cases to the existing public test seam first. Run against unchanged implementation. Record failures and reproduce discrepancies against baseline. Never adjust fixtures to hide failures.
- [ ] Move one calculation at a time, retain names exported to callers and run focused tests after each move. Add direct cases only where they clarify the new domain interface. Keep raw queries, transaction clients, locks, retries, budgets, errors, permissions, audit payloads and effect order in place.
- [ ] Compare identical fixture requests including denial paths, status, body, headers, errors, ordering, defaults, pagination, persisted rows, jobs and audit events. Compare CSV bytes and UI keyboard flow where applicable. Check cross-tenant 404, managed sibling denial, unauthorized fields and proctor isolation wherever reachable. Run the command set again.
- [ ] Review Standards against AGENTS and DESIGN, then Spec against the approved scope and Gate 6. Record test commands, baseline failures, unresolved checks, size and dependency deltas, constants, duplicates and remaining risks in `docs/refactoring/wave-N.md` with N replaced by wave number. No behavior change is expected. If overview or flow docs need correction, identify exact files for owner scope review. Keep defect changes separate.
- [ ] Before every commit: inspect the entire staging area (`git status --short`, `git diff --cached --name-only`), reject unexpected pre-staged files without silently unstaging unrelated user-owned work, never use broad staging commands (`git add .` or `git add -A`), stage only explicitly approved paths, verify staged paths against the approved allowlist (rejecting uploads, secrets, generated assets, and unrelated changes), inspect the staged diff (`git diff --cached`), commit, verify the resulting commit's actual file list (`git show --stat HEAD`) before pushing, push without force to the dedicated branch, verify remote parity, and stop for approval. No protected branch updates, merge or deployment.

## Wave 1 · Report calculations

[FL-20](../flows/FL-20-admin-reports.md) · [FL-12](../flows/FL-12-feedback.md) · [FL-23](../flows/FL-23-team.md)

~~~text
backend/
  src/admin/overview/
    report-data.service.ts                 edit
    satisfaction-metrics.ts                new
    satisfaction-metrics.spec.ts           new
  test/fl20-remediation-round2.e2e-spec.ts edit
~~~

- [x] Characterize rating-only, scale-only, both and neither through satisfaction list and CSV. Assert scale wins even at zero, categories at 6/7/8/9 and 3/4/5, no leaked anonymous identifiers, summary eligibility at 4/5 distinct users, course/template suppression, search, scoped manager, invalid filters and export denial. Compare null suppressed summary with numeric zero when the calculator receives no rows.
- [x] Replace only local hasFilter L93 with existing filterValue L33 after checking undefined, empty, ALL, whitespace and ordinary values. Keep has and DTO validation unchanged.
- [x] Move scaleValue L559, category rules L25–28 and satisfactionSummary L810 into the metrics module. Use a local typed category vocabulary. Preserve finite numeric values, trimmed signed integer strings, safe-integer checks on strings, first valid SCALE, exact rating equality, string-category denominator and rounding. Exercise mixed and malformed answers directly.
- [x] Leave toEntry identity masking, score source selection, grouping, row ordering, visibility, suppression, pagination and CSV in ReportDataService. Accept only already selected rows for summary. No controller, query, privacy, guard or transaction edits.

## Wave 2 · Report filter presentation

~~~text
frontend/
  components/admin/overview/
    LearningReportsPanel.tsx              edit
    report-filter-chips.ts                new
  tests/fl20-reports-audit.spec.ts        edit
~~~

- [x] Capture all five tabs, draft vs applied filters, clearing one chip, reset, page reset, delayed lookups and CSV query parameters. Check keyboard focus, mobile width, loading, error and empty states in vi/en/zh-TW.
- [x] Move only L220–302 label lookup and chip/count derivation into one typed projection. Keep current order, raw ID fallback and tab differences. Satisfaction can show a course chip even though the secondary count excludes course. Preserve this distinction. Keep hooks, requests, translations, DOM, keys and handlers in ReportContent. No new state or effects.

## Wave 3 · Admin CSV serialization

~~~text
backend/src/admin/overview/
  report-data.service.ts                  edit
  report-csv.ts                           new
  gate5.spec.ts                           edit
~~~

- [x] Characterize reportCsv via existing import with empty headings, heterogeneous object keys, Unicode, formulas, object values, Date and explicit submittedAtBusiness, 10,000 and 10,001 rows.
- [x] Move L45–82 and the existing limit together. Re-export both existing names from the facade. Preserve first-seen order, BOM, CRLF, csvCell, date conversion and distinct caller-specific 413 messages. Keep scope recheck, transaction and data fetch unchanged. Media and notification I/O remain deferred per audit.

## Wave 4 · Homework exports and learner targeting

[FL-07](../flows/FL-07-homework.md) · [FL-08](../flows/FL-08-assessment.md)

~~~text
backend/
  src/homework/homework.service.ts        edit
  src/homework/submission-csv-rows.ts     new
  src/homework/submission-csv-rows.spec.ts new
  src/learner/learner-work.service.ts     edit
  src/common/string-ids.ts                new
  src/common/string-ids.spec.ts           new
  test/homework.e2e-spec.ts               edit
  test/gate3-learning-data-integrity.e2e-spec.ts edit
~~~

- [x] Pin legacy-default grader access, assignment visibility for user, role and ancestor unit, denied users, attempt history, optional fields, 101-row export, exact ten headings, quoting and audit metadata.
- [x] Move only the row array construction L2204 area into a typed projection. Preserve 100-row sequential reads, Date versus string handling and audit before final escaping. No changes to upload, purge, attempt grants or review.
- [x] Compare both stringIds implementations with null, mixed arrays, duplicates and empty strings. Replace only these two identical filters with a dependency-free reader if shared use justifies the extra file. Keep target interpretation, sorting, scoring and access checks local.

## Wave 5 · Certificate template references

[FL-10](../flows/FL-10-certificates.md) · [FL-24](../flows/FL-24-offline-sessions.md) · [FL-25](../flows/FL-25-attendance.md)

~~~text
backend/
  src/progress/certificate-snapshot.service.ts edit
  src/progress/certificate-layout-assets.ts new
  src/progress/certificate-layout-assets.spec.ts new
  test/gate3-learning-data-integrity.e2e-spec.ts edit
~~~

- [x] Pin stored snapshot JSON, hash references, old certificate reads after template edits, malformed layouts, repeated URLs, blank values and missing staged assets.
- [x] Move collectTemplateAssetUrls and rewriteLayoutWithFrozenAssets together. Share only the ordered src/imageUrl/url key tuple. Keep background first, trimming, duplicates, deep clone and exact snapshot path. Use a minimal read-only map view with assetHash. Leave remote safety, staging, createSnapshotInTx, completion, attendance recovery and grading untouched.

## Wave 6 · Assignment operation actions

[FL-17](../flows/FL-17-training-rules.md) · [FL-27](../flows/FL-27-startup-jobs.md)

~~~text
backend/
  src/admin/assignments/assignment-operations.service.ts edit
  src/admin/assignments/operation-actions.ts new
  src/admin/assignments/operation-actions.spec.ts new
  test/fl17-v2-phase08-gate.e2e-spec.ts    edit
~~~

- [x] Pin permission changes between request and execution, denied operations, retries, audit outcomes, Smart Revoke and ADMIN_MANUAL survival. Cover both delete variants, edit with create/delete flags, actionMode and config removalMode, null config and fallback update. Preserve update/create/delete order and truthiness.
- [x] Move only isDeleteOperation L150 and requiredActionsForOperation L4223 using existing Prisma types. Leave permission enforcement, actor reload, preview hashes, HR reconciliation, batch methods, SQL, locks, fencing and worker lifecycle verbatim. No worker edits.
- [x] Repeat Gate 6 scale, two-process stale fencing, shutdown/resume and backlog checks. Compare final operation items, sources and audits. Stop on any unexplained delta.

## Verification commands

PowerShell at repository root. Run both builds and both TypeScript checks for each wave. Use Node 24.24.0 and pnpm 10.28.2 as observed. Supply existing build configuration including NEXT_PUBLIC_SUPPORT_EMAIL. Before DB tests require an explicitly isolated local PG16 instance with no production access. Set existing TEST_DATABASE_URL and DATABASE_URL to the same disposable instance, never 5432. Confirm its version and check each selected suite uses isolated schemas and cleanup per [helper](../../backend/test/postgres-test-db.ts). Do not log URLs or secrets.

~~~powershell
git branch --show-current
git status --short
git rev-parse HEAD
git ls-remote origin refs/heads/feat/gate-6-final-integration refs/heads/refactor/clean-code-modularity
$base = git rev-parse HEAD
node -v
pnpm -v
pnpm --filter lets-learn build
pnpm --dir backend exec tsc --noEmit
pnpm --filter lets-learn-web-frontend lint
pnpm --dir frontend exec tsc --noEmit
pnpm --filter lets-learn-web-frontend build
pnpm --dir backend run test --runInBand # Isolate external-certificate-safety.spec.ts with temp cwd + MEDIA_LOCAL_DIR per wave-4.md
~~~

For each wave set the two regex variables as quoted strings from the rendered table (for example, $dbPattern = 'fl20' and $webPattern = 'fl20-reports-audit') and run the following. Use the existing isolated test web server for mocked specs. Run live suites separately with their documented local fixture accounts and BFF. Verify the environment before pointing tests at it. Skipped live checks are unverified.

Wave | $dbPattern | $webPattern
---|---|---
1–3 | fl20 | fl20-reports-audit
4 | homework\|gate3-learning-data-integrity\|lesson-fl06 | gate3-workflows
5 | gate3-learning-data-integrity\|gate4-offline-attendance-completion\|fl24-offline-sessions\|fl25-attendance | fl10-certificates\|gate4-attendance-completion
6 | fl17\|org-unit-transfers\|fl27-bootstrap-workers | fl17-v2
7 | . | .

~~~powershell
$uri = [uri]$env:TEST_DATABASE_URL
if (!$uri.IsLoopback -or $uri.Port -le 0 -or $uri.Port -eq 5432 -or $env:DATABASE_URL -ne $env:TEST_DATABASE_URL) { throw 'Unsafe database target' }
pnpm --dir backend run test:e2e --runInBand --testPathPatterns="$dbPattern"
pnpm --dir frontend exec playwright test "tests[\\/]($webPattern).*\.spec\.ts" --workers=1
~~~

For waves 1–3 also run `pnpm --dir frontend exec playwright test tests/fl20-fullstack-smoke.spec.ts --workers=1` with isolated full-stack data. For wave 6 confirm both FL17 live specs ran. After staging approved paths only, before commit, then after push check parity.

~~~powershell
git diff --check
git diff --cached --check
git diff --cached --stat
git diff --cached --name-only
foreach ($dir in 'backend','frontend') {
  $paths = @(git diff --cached --name-only --diff-filter=ACMR -- $dir | Where-Object { $_ -match '\.tsx?$' } | ForEach-Object { $_.Substring($dir.Length + 1) })
  if ($paths.Count) { pnpm --dir $dir exec eslint @paths }
}
git diff $base -- backend/prisma
~~~

After approved commit and normal push run `git rev-parse HEAD`, `git ls-remote origin refs/heads/refactor/clean-code-modularity`, `git diff --check "$base..HEAD"` and `git status --short`. Record actual results outside the tested commit if necessary to avoid changing the verified SHA.

## Wave 7 · Integrated acceptance

Only `docs/refactoring/wave-7.md` may change. Freeze the candidate including that record before final verification. Report final results against the same SHA in the handoff.

- [ ] Repeat the full command set and [Gate 6 matrix](../lms-master/GATE-6-ACCEPTANCE-MATRIX.md) on one SHA. Separate mocked and live runs where fixtures differ. Include fresh/seeded migrations, all scale suites, BFF account switch and SSE, worker fencing, Linux SIGTERM drain, attendance recovery, local backup/restore and mobile checks per [final gate](../lms-master/FINAL-GATE.md).
- [ ] Preserve isolated live B2 and physical-device blockers, documented skips and SSR dependency. Never access shared production resources. Compare failures against baseline with evidence. Use REFACTOR READY FOR REVIEW only for supported review readiness, otherwise NEEDS CHANGES. No claim of complete equivalence or deployment authorization.
