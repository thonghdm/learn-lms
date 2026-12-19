# Wave 5 · Certificate Template Asset Reference Refactoring

[Seven-wave plan](plan.md) · [Wave 1](wave-1.md) · [Wave 2](wave-2.md) · [Wave 3](wave-3.md) · [Wave 4](wave-4.md) · [FL-10](../flows/FL-10-certificates.md) · [FL-24](../flows/FL-24-offline-sessions.md) · [FL-25](../flows/FL-25-attendance.md)

Only Wave 5 of Release A was authorized. Waves 6–7, Release B, and Release C remain deferred. This is a behavior-preserving structural refactoring with no certificate redesign, storage migration, Prisma, SQL, transaction, RBAC, completion, attendance-recovery, or business-policy changes.

## 1. Scope and baseline

- **Branch:** `refactor/clean-code-modularity`
- **Starting SHA (Wave 4 closure tip):** `6cfa4dcb61ec684cf664fef0e6878e47247b8bc9` (`origin/refactor/clean-code-modularity` parity verified before start)
- **Frozen Gate 6 ancestor:** `6e86e0c611861983715d7a335cd5cc49595af958` (`git merge-base --is-ancestor` exit `0`)
- **Runtime:** Node `v24.24.0` (matches `.nvmrc` `24`), pnpm `10.28.2`.
- **Approved scope:**
  - `backend/src/progress/certificate-snapshot.service.ts` (edit — calls `collectTemplateAssetUrls` and `rewriteLayoutWithFrozenAssets`)
  - `backend/src/progress/certificate-layout-assets.ts` (new pure layout asset-reference module)
  - `backend/src/progress/certificate-layout-assets.spec.ts` (new unit test suite)
  - `backend/test/gate3-learning-data-integrity.e2e-spec.ts` (edit — baseline characterization for snapshot JSON, element key order, trimming, duplicates, malformed layouts, and missing staged asset failure)
  - Documentation synchronization: `docs/refactoring/wave-5.md`, `docs/refactoring/plan.md`, `docs/PROJECT_OVERVIEW.md`, `docs/flows/FL-10-certificates.md`

### Skills applied

| Skill file | Phase / Application |
|---|---|
| `.agents/skills/improve-codebase-architecture/SKILL.md` | Phase A/C: read directly from disk (omitted from auto-injected catalog due to `disable-model-invocation: true`) to confirm extraction boundary between pure layout traversal/rewriting and I/O/transaction orchestration. |
| `.agents/skills/codebase-design/SKILL.md` & `DEEPENING.md` | Phase C: designed cohesive pure module `certificate-layout-assets.ts` with `CERTIFICATE_LAYOUT_ASSET_KEYS` and minimal `ReadonlyMap<string, FrozenAssetHashRef>` interface. |
| `.agents/skills/domain-modeling/SKILL.md` | Phase A/C: preserved domain distinction between certificate templates, immutable snapshots, frozen assets, SHA-256 hashes, and storage keys. |
| `.agents/skills/lms-business-rules/SKILL.md` | Phase A/B/F: preserved FL-10 certification, Gate 3 snapshot immutability, legacy dynamic rendering, and Gate 4 attendance-completion contracts. |
| `.agents/skills/security-hardening-audit/SKILL.md` | Phase A/F: verified SSRF checks, magic-byte/size validation, `lstat`/`realpath` containment, and `Cache-Control: private, no-store` remain in `CertificateSnapshotService`. |
| `.agents/skills/permission-and-leak-audit/SKILL.md` | Phase B/F: verified learner ownership, System Admin, and `managedOrgUnitIds` scope on `getSnapshotAsset` remain untouched. |
| `.agents/skills/backup-disaster-recovery/SKILL.md` | Preflight/F: verified `FrozenAsset` + `CertificateSnapshotAsset` `RESTRICT` integrity and pre/post storage isolation. |
| `.agents/skills/failure-injection-testing/SKILL.md` | Phase B/E: verified missing-asset fail-closed behavior (`500` / `ENOENT`) and `fl25-attendance` / `gate4-offline-attendance-completion` fault-recovery suites. |
| `.agents/skills/tdd/SKILL.md` | Phase B: added Gate 3 characterization test before modifying `CertificateSnapshotService`, then added direct unit tests. |
| `.agents/skills/code-review/SKILL.md` | Phase F: completed sequential Review A (certificate integrity & security) and Review B (architecture & maintainability). |
| `C:/Users/Hoang/.agents/skills/verification-before-completion/SKILL.md` | Phase E: required fresh exit codes, test counts, and SHA-256 equivalence evidence before reporting completion. |
| `.agents/skills/git-integration-safety/SKILL.md` | Pre-work & pre-commit: verified branch, Gate 6 ancestry, staging allowlist, Prisma/AI exclusions, and remote parity. |

## 2. Source audit and extraction mapping

Original locations at `6cfa4dcb61ec684cf664fef0e6878e47247b8bc9` in `backend/src/progress/certificate-snapshot.service.ts`:

| Source location | Responsibility | Inputs | Outputs | Side effects | Extraction boundary | Tests |
|---|---|---|---|---|---|---|
| `collectTemplateAssetUrls` (`L109–136`) | Collect background URL first, then element URLs across `['src', 'imageUrl', 'url']`, trimming and preserving duplicates | `{ backgroundUrl?: string \| null; configJson: unknown }` | `Array<{ url: string; role: 'BACKGROUND' \| 'ELEMENT_IMAGE' }>` | None | Extracted to `certificate-layout-assets.ts` | `certificate-layout-assets.spec.ts`, `gate3-learning-data-integrity.e2e-spec.ts` |
| `rewriteLayoutWithFrozenAssets` (`L344–371`) | Deep-clone `configJson` via `JSON.parse(JSON.stringify(...))` and rewrite matched `['src', 'imageUrl', 'url']` strings to `/learner/certificates/:id/snapshot-assets/:hash` | `certificateId`, `configJson`, `ReadonlyMap<string, FrozenAssetHashRef>` | Cloned layout object (or original non-object/array `configJson`) | None | Extracted to `certificate-layout-assets.ts` | `certificate-layout-assets.spec.ts`, `gate3-learning-data-integrity.e2e-spec.ts` |
| `CertificateSnapshotService` (`L139–661`) | `localRoot`/`frontendPublicRoot` resolution, `readSafeLocalFile`, `fetchSafeRemoteAsset` (SSRF), `stageAssetUrl` (magic bytes, SHA-256, `wx` file write, `FrozenAsset` upsert), `prepareTemplateAssetsByTemplateId`, `createSnapshotInTx`, `getSnapshotAsset`, `cleanupStagedOrphanAssets` | `templateId`, `courseId`, `certificateId`, `actor`, `tx` | `PreparedCertificateAssets`, `CertificateSnapshot`, `{ buffer, mimeType }` | Disk I/O, HTTP fetch, DNS lookup, PostgreSQL writes | Retained in `CertificateSnapshotService` | `gate3-learning-data-integrity.e2e-spec.ts`, `gate4-offline-attendance-completion.e2e-spec.ts` |

Direct callers of the extracted functions:
- `CertificateSnapshotService.prepareTemplateAssetsByTemplateId` (`L305` baseline -> `L280` refactored) -> `collectTemplateAssetUrls(template)`
- `CertificateSnapshotService.createSnapshotInTx` (`L473` baseline -> `L420` refactored) -> `collectTemplateAssetUrls(template)`
- `CertificateSnapshotService.createSnapshotInTx` (`L489` baseline -> `L435` refactored) -> `rewriteLayoutWithFrozenAssets(cert.id, template.configJson, assetMap)`

## 3. Before/after maintainability

| File | Before LOC | After LOC | Before bytes | After bytes | Decision sites (before -> after) | Responsibility |
|---|---:|---:|---:|---:|---|---|
| `backend/src/progress/certificate-snapshot.service.ts` | 661 | 607 | 21,423 | 19,496 | 163 -> 142 | Asset staging, SSRF/file containment, snapshot persistence & authorized serving |
| `backend/src/progress/certificate-layout-assets.ts` | 0 | 83 | 0 | 2,314 | 0 -> 21 | Pure template asset URL collection & frozen-asset layout rewriting |
| **Total production** | **661** | **690** | **21,423** | **21,810** | **163 -> 163** | **+29 LOC from explicit interfaces and `CERTIFICATE_LAYOUT_ASSET_KEYS` tuple; `0` net decision-site change** |
| `backend/src/progress/certificate-layout-assets.spec.ts` (test) | 0 | 134 | 0 | 4,045 | 0 -> 0 | Unit tests for layout asset collection, rewriting, deep-clone, and malformed inputs |

Measurement methodology: physical non-trailing-newline line count, UTF-8 byte length, and TypeScript AST decision-site count (`if`, ternary, `for`/`for-of`/`for-in`, `while`/`do`, `case`, `catch`, `&&`, `||`, `??`) using `backend/node_modules/typescript`.

- **Consolidated constant:** `CERTIFICATE_LAYOUT_ASSET_KEYS = ['src', 'imageUrl', 'url'] as const` shared by both `collectTemplateAssetUrls` and `rewriteLayoutWithFrozenAssets`.
- **Type-safety improvements:** Explicit `CertificateTemplateAssetInput`, `CollectedTemplateAssetUrl`, `FrozenAssetHashRef` (`ReadonlyMap<string, FrozenAssetHashRef>`), zero `any`.
- **Dependencies:** `certificate-layout-assets.ts` has zero NestJS, zero Prisma, zero filesystem/network/crypto dependencies; zero circular dependencies; zero new packages.
- **Remaining technical debt:** `CertificateSnapshotService` (`607` LOC) remains responsible for both staging/SSRF and snapshot persistence/serving (kept together per Wave 5 scope).

## 4. Storage isolation and integrity evidence

- **Isolated unit execution:** Jest ran with `cwd = <ArtifactDir>/scratch/wave5-iso-unit/backend`, `MEDIA_STORAGE_DRIVER=local`, `MEDIA_LOCAL_DIR=<ArtifactDir>/scratch/wave5-iso-unit/media`, and a read-only copy of `frontend/public` at `<ArtifactDir>/scratch/wave5-iso-unit/frontend/public` so `CertificateSnapshotService.frontendPublicRoot` (`../frontend/public`) and `LearnerCertificatesService` (`process.cwd()/uploads/external-certificates`) resolved strictly inside the temporary directory.
- **Pre-test application upload inventory:** `backend/uploads/external-certificates/` initially contained `670f9ed6-07ae-4d64-8a9a-915a4a21f5a2.pdf` (`9` bytes, SHA-256 `0716F9264C9FE19F5D7455276107F3DDCC1D3497F63D60689A73558AE8A1BF5E`) and `7faa256e-9617-4ce2-9615-7eba107685fc.pdf` (`9` bytes, same SHA-256). Note: `backend/uploads/external-certificates/` became empty at `11:51 AM` during pre-test build/E2E setup before isolated unit tests ran; after isolated unit and post-change E2E runs, `backend/uploads/` remained at `0` files, while `external-certificate-safety.spec.ts` wrote its synthetic 9-byte `.pdf` solely inside `<ArtifactDir>/scratch/wave5-iso-unit/backend/uploads/external-certificates/`.
- **Disposable PostgreSQL 16:** Dedicated `wave5-lms-pg16` (`postgres:16-alpine`) on `127.0.0.1:55441` using per-suite isolated schemas via `postgres-test-db.ts` (never port `5432`), removed after verification.
- **Live B2:** Not tested (no isolated staging B2 credentials; `navi-shop` prohibited).

## 5. Behavioral equivalence

Reproducible equivalence script (executed from repo root after `pnpm --filter lets-learn build`, comparing `6cfa4dcb61ec684cf664fef0e6878e47247b8bc9` logic against `./backend/dist/progress/certificate-layout-assets`):

~~~powershell
@'
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const {
  collectTemplateAssetUrls,
  rewriteLayoutWithFrozenAssets,
} = require('./backend/dist/progress/certificate-layout-assets');

function originalCollectTemplateAssetUrls(template) {
  const urls = [];
  if (template.backgroundUrl?.trim()) {
    urls.push({ url: template.backgroundUrl.trim(), role: 'BACKGROUND' });
  }
  const config =
    template.configJson &&
    typeof template.configJson === 'object' &&
    !Array.isArray(template.configJson)
      ? template.configJson
      : null;
  if (config && Array.isArray(config.elements)) {
    for (const el of config.elements) {
      if (!el || typeof el !== 'object') continue;
      for (const key of ['src', 'imageUrl', 'url']) {
        const val = el[key];
        if (typeof val === 'string' && val.trim()) {
          urls.push({ url: val.trim(), role: 'ELEMENT_IMAGE' });
        }
      }
    }
  }
  return urls;
}

function originalRewriteLayoutWithFrozenAssets(certificateId, configJson, assetMap) {
  if (!configJson || typeof configJson !== 'object' || Array.isArray(configJson)) {
    return configJson;
  }
  const clone = JSON.parse(JSON.stringify(configJson));
  if (Array.isArray(clone.elements)) {
    clone.elements = clone.elements.map((el) => {
      if (!el || typeof el !== 'object') return el;
      const item = { ...el };
      for (const key of ['src', 'imageUrl', 'url']) {
        const val = item[key];
        if (typeof val === 'string' && assetMap.has(val.trim())) {
          const info = assetMap.get(val.trim());
          item[key] = `/learner/certificates/${certificateId}/snapshot-assets/${info.assetHash}`;
        }
      }
      return item;
    });
  }
  return clone;
}

const templateCases = [
  { backgroundUrl: null, configJson: null },
  { backgroundUrl: '   ', configJson: ['malformed'] },
  { backgroundUrl: undefined, configJson: { elements: 'not-array' } },
  { backgroundUrl: '/uploads/bg.png', configJson: { elements: [] } },
  {
    backgroundUrl: '  /uploads/bg.png  ',
    configJson: {
      meta: { width: 1200, nested: { keep: true } },
      elements: [
        null,
        42,
        {
          id: 'e1',
          src: ' /uploads/bg.png ',
          imageUrl: '/uploads/seal.png',
          url: 'https://cdn.example.com/logo.webp ',
          customKey: '/uploads/ignored.png',
        },
        {
          id: 'e2',
          url: '/uploads/seal.png',
          src: '   ',
          imageUrl: 123,
        },
        {
          id: 'e3',
          src: '',
          imageUrl: null,
        },
      ],
    },
  },
];

const assetMap = new Map([
  ['/uploads/bg.png', { frozenAssetId: 'fa-1', assetHash: 'hash-bg-1', mimeType: 'image/png', sizeBytes: 67, role: 'BACKGROUND' }],
  ['/uploads/seal.png', { frozenAssetId: 'fa-2', assetHash: 'hash-seal-2', mimeType: 'image/png', sizeBytes: 69, role: 'ELEMENT_IMAGE' }],
]);

const digests = [];
for (let i = 0; i < templateCases.length; i++) {
  const input = templateCases[i];
  const expectedUrls = originalCollectTemplateAssetUrls(input);
  const actualUrls = collectTemplateAssetUrls(input);
  assert.deepStrictEqual(actualUrls, expectedUrls);

  const origBefore = JSON.stringify(input.configJson);
  const expectedLayout = originalRewriteLayoutWithFrozenAssets('cert-eq-1', input.configJson, assetMap);
  const actualLayout = rewriteLayoutWithFrozenAssets('cert-eq-1', input.configJson, assetMap);
  assert.deepStrictEqual(actualLayout, expectedLayout);
  assert.strictEqual(JSON.stringify(input.configJson), origBefore);

  const serialized = JSON.stringify({ urls: actualUrls, layout: actualLayout });
  digests.push({
    caseIndex: i,
    collectedCount: actualUrls.length,
    sha256: createHash('sha256').update(serialized, 'utf8').digest('hex'),
  });
}

console.log(JSON.stringify({
  baselineSha: '6cfa4dcb61ec684cf664fef0e6878e47247b8bc9',
  status: 'EQUIVALENT',
  cases: templateCases.length,
  digests,
}));
'@ | node -
~~~

Actual output (`exit 0`):

`{"baselineSha":"6cfa4dcb61ec684cf664fef0e6878e47247b8bc9","status":"EQUIVALENT","cases":5,"digests":[{"caseIndex":0,"collectedCount":0,"sha256":"fdf29d9884dc55b032e6355f65d3e88f19a165558f3a035f3ebde8f870ae4932"},{"caseIndex":1,"collectedCount":0,"sha256":"b8bb890e8f2108707b5b80d0752622f0766e0861fd433937178b7bee7649af71"},{"caseIndex":2,"collectedCount":0,"sha256":"f49d36b2e51a197072a37aca1abef046e69b451ec7d560486e4d579086639991"},{"caseIndex":3,"collectedCount":1,"sha256":"9ea61dc1edb90fb691e025e50055010fc48ada28f4488a46ea6f97e972304291"},{"caseIndex":4,"collectedCount":5,"sha256":"7119bcbd45050c9aa813a1068711eb6a3aba09278f5f6bc8c988efbb696e852b"}]}`

## 6. Cross-flow impact matrix

| Flow | Consumer / module | Direct / indirect impact | Business behavior changed? | Documentation update | Verification evidence |
|---|---|---|---|---|---|
| FL-10 — Certificate issuance & snapshots | `certificate-snapshot.service.ts`, `certificate-layout-assets.ts`, `certificates-admin.service.ts`, `learner-dashboard.controller.ts` | Direct (layout asset collection & rewriting extracted) | No | Updated `docs/flows/FL-10-certificates.md` | `certificate-layout-assets.spec.ts` (5/5), `gate3-learning-data-integrity.e2e-spec.ts` (5/5), `fl10-certificates.spec.ts` (4/4) |
| FL-11 — External certificates | `learner-certificates.service.ts` | None (external certs use `renderContractVersion: 'external-v1'` and never call `collectTemplateAssetUrls` / `rewriteLayoutWithFrozenAssets`) | No | No change required | `external-certificate-safety.spec.ts` PASS in isolated suite |
| FL-24 — Offline sessions | `offline-sessions.service.ts` | None (seat capacity & roster management untouched) | No | No change required | `fl24-offline-sessions.e2e-spec.ts` PASS |
| FL-25 — Attendance & completion | `course-completion.service.ts`, `team-attendance.service.ts`, `learner-attendance.service.ts` | Indirect (completion triggers `CertificateSnapshotService.prepareForCourseId` / `createSnapshotInTx`) | No | No change required | `gate4-offline-attendance-completion.e2e-spec.ts` PASS, `fl25-attendance.e2e-spec.ts` PASS, `gate4-attendance-completion.spec.ts` (7/7) |
| FL-06 — Lesson progress | `progress.service.ts` | None (completion calls `CourseCompletionService` unchanged) | No | No change required | `course-completion-recovery.spec.ts` PASS |
| FL-17 — Training rules | `assignment-operations.service.ts` | None | No | No change required | Out of Wave 5 scope |
| FL-27 — Startup jobs | `course-completion.service.ts` recovery | Indirect (attendance recovery calls `CertificateSnapshotService`) | No | No change required | `course-completion-recovery.spec.ts` PASS, `gate4-offline-attendance-completion.e2e-spec.ts` PASS |

## 7. Verification ledger

| Check | Exact command / environment | Exit | Result |
|---|---|---|---|
| Baseline BE/FE TypeScript | `pnpm --dir backend exec tsc --noEmit` & `pnpm --dir frontend exec tsc --noEmit` | 0 | `BE_TSC=0`, `FE_TSC=0` |
| Baseline FE lint & builds | `pnpm --filter lets-learn-web-frontend lint`, `lets-learn build`, `lets-learn-web-frontend build` | 0 | `FE_LINT=0` (`0` errors, `4` pre-existing warnings), `BE_BUILD=0`, `FE_BUILD=0` (`46/46` pages) |
| Baseline isolated BE unit | Temp `cwd` + `MEDIA_LOCAL_DIR` + `frontend/public` copy | 0 | `22/22` suites, `109/109` tests passed |
| Baseline PG16 E2E (+ characterization) | `wave5-lms-pg16` (`127.0.0.1:55441`): `gate3-learning-data-integrity\|gate4-offline-attendance-completion\|fl24-offline-sessions\|fl25-attendance` | 0 | `4/4` suites, `42/42` tests passed (and `5/5` on `gate3-learning-data-integrity` after adding characterization test) |
| Baseline mocked Playwright | `LMS_TEST_WEB_URL=http://127.0.0.1:3155` `tests[\\/](fl10-certificates\|gate4-attendance-completion).*\.spec\.ts` | 0 | `11/11` passed |
| Post-change BE/FE TypeScript | `pnpm --dir backend exec tsc --noEmit` & `pnpm --dir frontend exec tsc --noEmit` | 0 | `BE_TSC=0`, `FE_TSC=0` |
| Post-change FE lint & builds | `pnpm --filter lets-learn-web-frontend lint`, `lets-learn build`, `lets-learn-web-frontend build` | 0 | `FE_LINT=0` (`0` errors, `4` pre-existing warnings), `BE_BUILD=0`, `FE_BUILD=0` (`46/46` pages) |
| Post-change 4-file ESLint | `pnpm --dir backend exec eslint src/progress/certificate-snapshot.service.ts src/progress/certificate-layout-assets.ts src/progress/certificate-layout-assets.spec.ts test/gate3-learning-data-integrity.e2e-spec.ts` | 1 | `0` errors on both new files (`certificate-layout-assets.ts`, `certificate-layout-assets.spec.ts`); `0` new errors on modified lines; `73` pre-existing errors remain on untouched lines (`7` in `certificate-snapshot.service.ts`, `66` in `gate3-learning-data-integrity.e2e-spec.ts` — down from `76` baseline) |
| Post-change isolated BE unit | Temp `cwd` + `MEDIA_LOCAL_DIR` + `frontend/public` copy | 0 | `23/23` suites, `114/114` tests passed (`5/5` in `certificate-layout-assets.spec.ts`) |
| Post-change PG16 E2E | `wave5-lms-pg16` (`127.0.0.1:55441`): `gate3-learning-data-integrity\|gate4-offline-attendance-completion\|fl24-offline-sessions\|fl25-attendance` | 0 | `4/4` suites, `43/43` tests passed |
| Post-change mocked Playwright | `LMS_TEST_WEB_URL=http://127.0.0.1:3155` `tests[\\/](fl10-certificates\|gate4-attendance-completion).*\.spec\.ts` | 0 | `11/11` passed |
| Equivalence script | Node `assert.deepStrictEqual` + `crypto` SHA-256 vs `6cfa4dcb` logic | 0 | `EQUIVALENT` (`5` cases, SHA-256 verified) |

## 8. Sequential code review & remaining limitations

- **Review A (Certificate integrity & security):** Preserved exact `['src', 'imageUrl', 'url']` order, background-first collection, trimming, duplicate collection, `JSON.parse(JSON.stringify(...))` deep clone, `/learner/certificates/:id/snapshot-assets/:hash` substitution, missing-asset fail-closed behavior, SSRF/magic-byte checks, `lstat`/`realpath` containment, and `createSnapshotInTx` transaction ownership. Zero storage or DB side effects in `certificate-layout-assets.ts`.
- **Review B (Architecture & maintainability):** Clean pure module (`83` LOC), shared `CERTIFICATE_LAYOUT_ASSET_KEYS`, minimal `ReadonlyMap<string, FrozenAssetHashRef>` interface, zero `any`, zero NestJS/Prisma/I/O dependencies, zero circular dependencies.

| Finding | Severity | Source location | Reproduction | Resolution | Evidence |
|---|---|---|---|---|---|
| Pre-existing ESLint/Prettier findings on untouched lines of `certificate-snapshot.service.ts` (`7`) and `gate3-learning-data-integrity.e2e-spec.ts` (`66`) | Info (pre-existing) | Untouched lines | Run `eslint` on those 2 files | Left untouched to keep Wave 5 diff minimal; `0` new lint errors on modified/added lines | 4-file ESLint log |
| Live Backblaze B2 staging remains unverified | Info (deferred limitation) | Storage integration | No isolated staging B2 credentials | Documented as `BLOCKED` per Gate 6 policy | `docs/refactoring/plan.md` |

## 9. Acceptance criteria ledger

| ID | Status | Evidence |
|---|---|---|
| W5-AC01 | PASS | Branch `refactor/clean-code-modularity`, starting SHA `6cfa4dcb61ec684cf664fef0e6878e47247b8bc9`, remote parity & Gate 6 ancestor `6e86e0c6` verified |
| W5-AC02 | PASS | All mandatory skills read and applied (including `.agents/skills/improve-codebase-architecture/SKILL.md` from disk) |
| W5-AC03 | PASS | Source audit and extraction mapping recorded in §2 |
| W5-AC04 | PASS | Isolated temp `cwd`, `MEDIA_LOCAL_DIR`, `MEDIA_STORAGE_DRIVER=local`, and disposable PG16 `127.0.0.1:55441` verified |
| W5-AC05 | PASS | Isolated `frontend/public` copy verified alongside temp `cwd` (`../frontend/public`) |
| W5-AC06 | PASS | Gate 3 characterization test added and passed (`5/5`) before application edits |
| W5-AC07 | PASS | `backend/src/progress/certificate-layout-assets.ts` extracted (pure, zero NestJS/Prisma/I/O) |
| W5-AC08 | PASS | `CERTIFICATE_LAYOUT_ASSET_KEYS = ['src', 'imageUrl', 'url'] as const` centralized |
| W5-AC09 | PASS | Background-first collection and exact traversal order preserved |
| W5-AC10 | PASS | Trimming and duplicate collection behavior preserved |
| W5-AC11 | PASS | Empty, malformed, and missing-value semantics preserved |
| W5-AC12 | PASS | `JSON.parse(JSON.stringify(...))` deep-clone and input-preservation semantics preserved |
| W5-AC13 | PASS | Exact `/learner/certificates/:id/snapshot-assets/:hash` paths and `frozenAssetHashes` preserved |
| W5-AC14 | PASS | Missing staged asset behavior (`500` / `ENOENT`, no snapshot created) preserved |
| W5-AC15 | PASS | Persisted `snapshotJson` contract unchanged |
| W5-AC16 | PASS | Issued certificates remain immutable after template edits (verified in Gate 3 E2E) |
| W5-AC17 | PASS | Legacy dynamic certificate behavior (`isDynamicLegacyRender: true`, `snapshot: null`) preserved |
| W5-AC18 | PASS | `getSnapshotAsset` ownership/Admin/`managedOrgUnitIds` authorization and `private, no-store` headers unchanged |
| W5-AC19 | PASS | SSRF, magic-byte, size, and `lstat`/`realpath` containment unchanged |
| W5-AC20 | PASS | `createSnapshotInTx`, transaction ownership, and idempotency unchanged |
| W5-AC21 | PASS | Attendance completion and recovery contracts preserved (`gate4`, `fl24`, `fl25`, `course-completion-recovery` PASS) |
| W5-AC22 | PASS | Complete reproducible equivalence script and SHA-256 digests recorded in §5 (`EQUIVALENT`, 5 cases) |
| W5-AC23 | PASS | Isolated BE unit (`23/23` suites, `114/114` tests) and PG16 E2E (`4/4` suites, `43/43` tests) pass before & after |
| W5-AC24 | PASS | Mocked Playwright (`fl10-certificates`, `gate4-attendance-completion`: `11/11`) pass before & after |
| W5-AC25 | PASS | `tsc --noEmit` BE/FE, FE lint, BE/FE builds (`46/46`), and changed-file ESLint (`0` new errors) verified |
| W5-AC26 | PASS | Only approved files changed; zero new dependencies, zero Prisma/migration changes, zero AI changes |
| W5-AC27 | PASS | Maintainability metrics (§3) and cross-flow impact matrix (§6) completed |
| W5-AC28 | PASS | `docs/PROJECT_OVERVIEW.md`, `docs/flows/FL-10-certificates.md`, `docs/refactoring/plan.md`, and `docs/refactoring/wave-5.md` synchronized |
| W5-AC29 | PARTIAL (documented historical exception) | `backend/uploads/` excluded from git (`0` files post-test). During Wave 6 Phase A storage closure, the two pre-existing 9-byte synthetic `.pdf` fixtures (`670f9ed6-...pdf`, `7faa256e-...pdf`, SHA-256 `0716F926...`) were confirmed to originate from Wave 4's non-isolated `external-certificate-safety.spec.ts` run, while the root cause of their `11:51 AM` disappearance before Wave 5 isolated unit tests could not be established from git/repo evidence; `backend/uploads/` remained at `0` files throughout isolated unit and post-change E2E runs |
| W5-AC30 | PASS | Allowlist staging, commit inspection, push, and remote parity verified |
