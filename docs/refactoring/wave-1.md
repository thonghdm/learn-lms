# Wave 1 · Reporting calculations

[Seven-wave plan](plan.md) · [FL-20](../flows/FL-20-admin-reports.md) · [FL-12](../flows/FL-12-feedback.md) · [FL-23](../flows/FL-23-team.md) · [FL-29](../flows/FL-29-personality-assessment.md)

Only Wave 1 of Release A was authorized. Waves 2–7 and Release B remain unstarted. No feature or policy change. The overview and flow contracts still describe the runtime behavior.

## Baseline and source audit

The local target `refactor/clean-code-modularity` was at Gate 6 `6e86e0c611861983715d7a335cd5cc49595af958` with no remote target. Ancestry check exited 0. Phase 0 had left uploads and docs/refactoring untracked. The plan is first tracked here. Its Phase 0 reference files are local only. Audit, graph and inventory remain local Phase 0 files. No uploads were staged. The existing backend unit suite writes a nine-byte test PDF under uploads, so directory contents are not a clean-tree assertion.

Original locations in [ReportDataService](../../backend/src/admin/overview/report-data.service.ts) refer to Gate 6. All four moved functions are synchronous, free of side effects and use only JavaScript inputs. The service keeps the privileged selection of inputs.

| Original location | Input → output and edge cases | Boundary and evidence |
|---|---|---|
| 559–572 | Unknown JSON → first valid SCALE or null. Finite numbers include fractional and unsafe integers. Trimmed strings require optional minus, digits and safe integer. | scaleValue, direct invalid/mixed cases and HTTP survey fixture |
| 25–28 | Number → typed NPS category. SCALE uses ≥9 / ≥7. Rating uses ≥5 / exactly 4. | scaleNpsCategory and ratingNpsCategory, direct tables and CSV |
| 810–831 | Already selected rows → averageRating, npsScore, totalResponses. Only numeric ratings enter the mean. Every string category enters the denominator. Every row counts. | satisfactionSummary, direct rounding cases and HTTP summary |
| 33, 92–93 | Optional string → active filter. Undefined, empty and ALL are inactive. Whitespace is active before DTO normalization. Null also evaluates false at runtime. | Seven validation calls use existing filterValue. Keep has because ALL and null count as present there. Direct validation, combined HTTP filters and invalid requests. |

AdminOverviewController resolves dashboard access and current managed units, checks requested units and rechecks scope after export. Team Center uses the same report service. Academic filters, user search, matching review and survey privacy, survey-before-review SCALE fallback, scale-before-rating choice, identity masking, sorting by timestamp and ID, pagination and CSV serialization stay in the service. The export path still owns RepeatableRead with a 30,000 ms timeout. No SQL, lock, audit, worker or provider changed. ReportQueryDto has no date range. FL-20 audit boundary and dashboard period tests and FL-29 monthly coverage exercise the separate time rules.

## Behavioral evidence

| Fixture | Gate 6 | Wave 1 |
|---|---|---|
| No rows | 0 average, 0 NPS, 0 responses | same |
| Four anonymous users and overlapping survey | three null summary fields | same |
| Five eligible users | 4.8 average, 80 NPS, 5 responses, empty list and header-only CSV | same |
| Mixed eligible and small cohort | suppressed anonymous total | same |
| Survey invalid then 0 then 9, review SCALE 10 and rating 5 | 0 DETRACTOR | same |
| SCALE 6, 7, 8, 9 | DETRACTOR, PASSIVE, PASSIVE, PROMOTER | same |
| Ratings 3, 4, 4.5, 5 | DETRACTOR, PASSIVE, DETRACTOR, PROMOTER | same |
| Nine identified rows with one unanswered | 4.25 average, −12 NPS from −12.5, 9 responses | same |
| Ratings 0, 4, 4 and OTHER, PASSIVE, DETRACTOR | 2.67 average, −33 NPS | same |
| Moved learner and sibling manager | removed from former unit list and CSV, sibling request 403 | same |

The baseline public tests ran before service edits. The database stores integer ratings. For fractional and malformed inputs a Node stdin probe read the original functions using git show and node:module stripTypeScriptTypes, then compared the built module with deepStrictEqual. The additional 1,384 comparisons passed. Reproduce at repository root after backend build with the following stdin script.

~~~js
const {stripTypeScriptTypes:strip}=require('node:module');
const lines=require('child_process').execSync('git show 6e86e0c:backend/src/admin/overview/report-data.service.ts',{encoding:'utf8'}).split(/\r?\n/);
const part=(a,b)=>lines.slice(a-1,b).join('\n');
const src=part(25,28)+part(559,572)+'\n'+part(810,831).replace('private ','function ');
const original=new Function(strip(src)+';return {scaleValue,scaleNpsCategory,ratingNpsCategory,satisfactionSummary}')();
function run(m){
const scale=value=>({type:'SCALE',value});
return [
[null,{},[],[null,{},scale(NaN),scale(Infinity),scale('+7'),scale('7.1'),scale('9007199254740992'),scale(' -2 '),scale(9)],[scale(0),scale(8)],[scale(7.5)]].map(m.scaleValue),
[0,3,4,4.5,5,6].map(m.ratingNpsCategory),
[6,6.99,7,8,8.99,9].map(m.scaleNpsCategory),
[[],[{}, {rating:null}],[{rating:0,npsCategory:'OTHER'},{rating:4,npsCategory:'PASSIVE'},{rating:4,npsCategory:'DETRACTOR'}]].map(m.satisfactionSummary)]}
const current=require('./backend/dist/admin/overview/satisfaction-metrics'),assert=require('node:assert/strict');
assert.deepEqual(run(current),run(original));
const values=[undefined,null,{},false,'',' ',0,-0,NaN,Infinity,-Infinity,3,4,4.5,5,6,6.99,7,8,8.99,9,' -2 ','+9','7.5','9007199254740992',9007199254740992];
let checks=0;
for(const value of values){
if(typeof value==='number')for(const key of ['scaleNpsCategory','ratingNpsCategory']){assert.deepEqual(current[key](value),original[key](value));checks++}
for(const next of values){
const answers=[null,{}, {type:'TEXT',value:8},{type:'SCALE',value},{type:'SCALE',value:next}];
assert.deepEqual(current.scaleValue(answers),original.scaleValue(answers));checks++;
const rows=[{}, {rating:value,npsCategory:next},{rating:next,npsCategory:'PROMOTER'},{rating:0,npsCategory:'DETRACTOR'}];
assert.deepEqual(current.satisfactionSummary(rows),original.satisfactionSummary(rows));checks++;
}}
console.log({checks})
~~~

## Maintainability

| Path under backend | Before LOC / bytes | After LOC / bytes | Decision sites | Responsibility |
|---|---:|---:|---:|---|
| src/admin/overview/report-data.service.ts | 1083 / 35658 | 1080 / 34540 | 201 → 186 | Selection, authorization inputs and delivery |
| src/admin/overview/satisfaction-metrics.ts | 0 | 62 / 1844 | 0 → 14 | Parsing, classification and aggregation |
| src/admin/overview/satisfaction-metrics.spec.ts | 0 | 101 / 2848 | 0 → 0 | Direct numerical tests |
| test/fl20-remediation-round2.e2e-spec.ts | 725 / 25861 | 1196 / 34009 | 15 → 25 | Added HTTP, CSV and validation coverage |

Production 1083 → 1142 lines. Tests 725 → 1297. Prettier alone expands the two original files to 1116 and 1021 lines. The TypeScript AST count includes if, conditional expressions, for, for-of, while, case, catch, &&, || and ?? including nested functions. It measures decision sites, not paths. satisfactionReport remains oversized at 288 → 294 lines with 60 → 52 decisions. No full reporting decomposition. Four pure exports, one duplicate predicate removed, one dependency from the service to a leaf with zero imports. Constants are SCALE_PROMOTER_MIN, SCALE_PASSIVE_MIN, RATING_PROMOTER_MIN and RATING_PASSIVE. Existing importers in admin overview, logs and Team Center need no edits.

## Skills applied

Repository paths relative to D:/HUIYI/lets-learn-lms unless absolute.

| File | Use |
|---|---|
| .agents/skills/improve-codebase-architecture/SKILL.md | Trace repeated predicates and isolate calculation boundaries within owner scope |
| .agents/skills/codebase-design/SKILL.md and .agents/skills/codebase-design/DEEPENING.md | Test in-process computations without adapters |
| .agents/skills/domain-modeling/SKILL.md | Separate response, participant, rating, scale and category |
| .agents/skills/lms-business-rules/SKILL.md | Check FL-12 and FL-20 invariants |
| .agents/skills/permission-and-leak-audit/SKILL.md | Check sibling denial, transfers, identified-only CSV and suppression |
| .agents/skills/tdd/SKILL.md | Public characterization first, then red and green module tests |
| .agents/skills/code-review/SKILL.md | Sequential spec and standards passes per single-agent instruction |
| C:/Users/Hoang/.agents/skills/verification-before-completion/SKILL.md | Check exit codes, counts and actual environment |
| .agents/skills/git-integration-safety/SKILL.md | Verify branch, frozen tips, paths and remote parity |
| .agents/skills/diagnosing-bugs/SKILL.md | Trace failed sign-in to server configuration and isolate browser fixtures |

## Verification ledger

Node 24.24.0 matches .nvmrc major 24. pnpm 10.28.2. PowerShell from repository root. Both database variables targeted the same disposable PostgreSQL 16.15 on loopback port 55439 with schema e2e_smoke_wave1. Per-suite random schemas and teardown were checked. A preliminary empty container on 55481 was stopped before testing because seed-fl20-smoke requires 55439. No host port 5432 access. API 3148, web 3149, BACKEND_INTERNAL_URL, FRONTEND_URL and LMS_TEST_WEB_URL pointed to those loopback servers. A local INTERNAL_API_KEY was shared, NEXT_PUBLIC_SUPPORT_EMAIL was support@example.invalid. Live web used a temporary random NEXTAUTH_SECRET and NEXTAUTH_URL matching the web origin.

All successful commands below exited 0. Server processes were stopped after use.

| Command | Evidence |
|---|---|
| `docker run --rm -d --name wave1-lms-smoke -e POSTGRES_HOST_AUTH_METHOD=trust -p 127.0.0.1:55439:5432 postgres:16-alpine` | Disposable local instance |
| `docker exec wave1-lms-smoke psql -U postgres -Atc 'show server_version'` | 16.15 |
| `pnpm --filter lets-learn build` and `pnpm --filter lets-learn-web-frontend build` | Both before and after |
| `pnpm --dir backend run test --runInBand` | 80/80 in 19 suites → 96/96 in 20 |
| `pnpm --dir backend run test --runInBand --testPathPatterns=satisfaction-metrics` | Expected red TS2307 exit 1 before module, then 16/16 twice |
| `pnpm --dir backend run test:e2e --runInBand --testPathPatterns="fl20-remediation-round2"` | 5/5 before service changes, included again below |
| `pnpm --dir backend run test:e2e --runInBand --testPathPatterns="fl20\|fl29\|personality\|fl12"` | 33/33 → 35/35 in five suites including FL-29 and personality |
| `node backend/test/fl12-review-survey.verify.cjs` | Separate compiled-service PostgreSQL runner, 12/12 twice |
| `node backend/scripts/seed-fl20-smoke.cjs` | Fresh smoke fixture twice |
| `cd backend` then `node dist/main` and separately `cd frontend` then `node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3149` | Local API and production Next build. Training worker and email disabled for API smoke |
| `pnpm --dir frontend exec playwright test tests/fl20-reports-audit.spec.ts --workers=1` | Mock configuration 5/5 twice |
| `pnpm --dir frontend exec playwright test tests/fl20-fullstack-smoke.spec.ts --workers=1` | Live BFF with actual sign-in, scoped reporting and downloads 2/2 twice |
| `pnpm --dir backend exec tsc --noEmit` and `pnpm --dir frontend exec tsc --noEmit` | Both passed |
| `pnpm --dir backend exec tsc --ignoreConfig --noEmit --strict --skipLibCheck --target es2023 --module commonjs src/admin/overview/satisfaction-metrics.ts` | Strict standalone passed after TS5112 exit 1 without --ignoreConfig |
| `pnpm --filter lets-learn-web-frontend lint` | 0 errors and 4 existing warnings |
| `pnpm --dir backend exec eslint src/admin/overview/report-data.service.ts test/fl20-remediation-round2.e2e-spec.ts` | Baseline exit 1, 81 Prettier errors |
| `pnpm --dir backend exec prettier --write src/admin/overview/report-data.service.ts src/admin/overview/satisfaction-metrics.ts src/admin/overview/satisfaction-metrics.spec.ts test/fl20-remediation-round2.e2e-spec.ts` | Four approved paths only |
| `pnpm --dir backend exec eslint src/admin/overview/report-data.service.ts src/admin/overview/satisfaction-metrics.ts src/admin/overview/satisfaction-metrics.spec.ts test/fl20-remediation-round2.e2e-spec.ts` | Passed |

## Sequential self-review

**A · Behavior.** Compared the complete service diff with Gate 6 after applying the same Prettier settings to the original in memory. The only semantic hunks import the new module, remove four local calculations and one duplicate predicate, redirect seven filter calls and call the imported summary. The raw syntax-tree digest experiment was inconclusive because the source file node contains the entire source text. The normalized diff resolves the formatting noise. The E2E diff after normalization has added assertions and imports only. No removed expectation. Review found no product regression. A rating between 4 and 5 remains a detractor. The identified list stays separate from eligible anonymous aggregates.

**B · Engineering.** Reviewed the module imports, signatures, local category union, counts and call graph. No framework dependency, configuration, injected collaborator or cycle. The public methods remain unchanged. Selection precedence is tested through the HTTP service because it depends on matching rows and privacy. Direct module tests cover the parser, independent classifiers and aggregation. No artificial selection wrapper was added. Remaining complexity is concentrated in fetching, grouping and rendering. Broader changes require separate approval.

| Severity | Location and reproduction | Resolution |
|---|---|---|
| Low | Original service and round 2 test, run the two-file lint command | 81 formatting findings resolved within scope. Review normalized hunks separately. |
| Environment | Live test without NEXTAUTH_SECRET, 0/2 exit 1. Mock run against live-configured server, 4/5 exit 1 with redirect to sign-in at fl20-reports-audit.spec.ts line 388 | Run mocked suite on its baseline Next server without the live auth overrides. Run live separately with the temporary secret. Both passed. Mock coverage alone says nothing about real auth. |
| Timing | fl20-final-remediation.e2e-spec.ts line 274, first post-change run during other checks exceeded the fixed 120 s migration timeout, 34/35 exit 1 | Repeated full database command alone with unchanged test, migration history and timeout. |
| Low | Existing external-certificate-safety.spec.ts exercises a real upload on lost commit acknowledgement | No manual cleanup or staging of uploads. The folder was briefly empty between test runs. Initial git status recorded directory only. Original file-level parity cannot be certified. |

## Acceptance ledger

| Criterion | Result and evidence |
|---|---|
| W1-AC01 | PASS · branch and Gate 6 SHA verified locally and against origin |
| W1-AC02 | PASS · paths and applications above |
| W1-AC03 | PASS · original suites, direct probe and expanded round 2 before production edits |
| W1-AC04 | PASS · one independent metrics module |
| W1-AC05 | PASS · original and built outputs, rating equality and rounding tables |
| W1-AC06 | PASS · empty, suppressed, missing, zero, invalid and nonfinite inputs |
| W1-AC07 | PASS · one identical predicate removed, has retained |
| W1-AC08 | PASS · manager denial, transfers, dashboard scopes and export recheck |
| W1-AC09 | PASS · FL-12 and personality suites, anonymous minimum 5 and MBTI minimum 10. Current shareAggregates, small complements and withdrawal preserved |
| W1-AC10 | PASS · anonymous user sets per cohort and overall unchanged. MBTI counts contributors once per user separately from finished attempts |
| W1-AC11 | PASS · header, BOM, row sequence, numeric cells, pagination, overflow, CSV snapshot and live download |
| W1-AC12 | PASS · normalized diff excludes SQL and transaction changes |
| W1-AC13 | PASS · no Prisma paths in diff |
| W1-AC14 | PASS · 96 unit tests including 16 new |
| W1-AC15 | PASS · isolated database rerun plus FL-12 |
| W1-AC16 | PASS · 5 mocked and 2 live under respective configurations |
| W1-AC17 | PASS · both builds, typechecks and lint checks, existing frontend warnings |
| W1-AC18 | PASS · leaf module without imports, public service interface retained |
| W1-AC19 | PASS · size, decision counts, comparisons and plan recorded |
| W1-AC20 | Post-commit check · actual push and SHA result recorded in the handoff to avoid changing the verified commit |

Final Git checks use `git diff --check`, `git diff --cached --check`, `git diff --cached --stat`, `git diff --cached --name-only`, `git diff --cached -- backend/prisma`, `git rev-parse HEAD`, `git ls-remote origin refs/heads/refactor/clean-code-modularity`, `git diff --check 6e86e0c..HEAD` and `git status --short`. No changes authorized for protected refs, AI, frontend, schema or migrations. No deployment.
