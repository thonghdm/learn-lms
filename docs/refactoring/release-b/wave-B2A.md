# Release B — Wave B2A Report: Certificate Center Frontend Modularity, Shared Logic & Lifecycle Safety

**Branch:** `refactor/release-b-deep-architecture`  
**Starting Baseline (Wave B1 HEAD):** `7da8e93488c15aa82dd40feb85d7fecc97f58158`  
**Release A Frozen Acceptance Base:** `3d7de6b2153b4ba277fe2c0dc0f09ac8fd68763c`  
**Frozen Gate 6 Ancestor:** `6e86e0c611861983715d7a335cd5cc49595af958`  
**Toolchain:** Node `v24.24.0` (matches `.nvmrc` `24`), `pnpm 10.28.2`, PostgreSQL `16` (`postgres:16-alpine` on disposable loopback port `55451`, never `5432`)  
**Status:** **WAVE B2A — DONE / READY FOR REVIEW** (B2B–B2E not started)

---

## 1. Phase A — Wave B1 Evidence Closure

1. **Backend unit test count:** Re-executed the entire backend unit suite in an isolated `cwd` + `MEDIA_LOCAL_DIR` (`<ArtifactDir>/scratch/b2a-iso-unit/backend`). Actual executed count is **25 suites, 126 tests** (including `business-timezone.spec.ts` `7/7` added in B1). The `wave-B1.md` metrics table previously overstated `26 BE (133)` by double-counting `+1 suite / +7 tests` on top of the already post-B1 `25 (126)` total; `wave-B1.md` has been reconciled to `24 (119) -> 25 (126)`.
2. **Wave 4 changed-line formatting findings:** Audited `git diff 6e86e0c6..9046daa5 -U0` and ESLint on `HEAD`:
   - `backend/src/homework/homework.service.ts:144-145` (1 changed line / 2 ESLint `prettier/prettier` messages) was resolved in Wave B1-C (`10 -> 8` total findings).
   - `backend/test/gate3-learning-data-integrity.e2e-spec.ts:743, 745, 815` (`3` Wave 4 changed-line `prettier/prettier` findings inside hunk `@@ -683,0 +684,471 @@`) remain unresolved in `HEAD` (`wave-B1.md` B1-C did not audit `gate3-learning-data-integrity.e2e-spec.ts`). Left untouched in B2A per backend-prohibition and no-unrelated-formatting rules; reconciled in `wave-B1.md` and `OPEN-RISKS.md`.
3. **Storage isolation incident (`B1-AC21`):** Reclassified honestly. During B1 E2E (`fl20-remediation-round2`), `process.cwd()` pointed to `backend/` without `cwd` isolation, causing a synthetic 9-byte PDF to be written into `backend/uploads/external-certificates/` and subsequently deleted to restore `uploads_count: 0`. This was a **test storage isolation breach** (not uninterrupted isolation), **distinct from user data loss** (`backend/uploads/` contained `0` real user files prior to B1, and no real user data was lost).

---

## 2. Phase B — Desktop / Mobile Equivalence Audit

Both views are conditionally mounted by `MobileLayout` (`frontend/components/layout/mobile-layout.tsx`, `useSyncExternalStore` on `window.matchMedia("(width < 48rem)")`), never simultaneously mounted. Both outer wrappers (`CertificatesCenterView`) redirect `unauthenticated` users to `/auth/signin` and mount `*CertificatesCenterContent` with `key={sessionUserId ?? 'anonymous'}` so all state resets on logout or account switch.

| Responsibility | Desktop (`CertificatesCenterView.tsx`) | Mobile (`mobile/CertificatesCenterView.tsx`) | Equivalent? | Owner After B2A |
|---|---|---|---|---|
| Auth redirect & `key={sessionUserId ?? 'anonymous'}` | `useRouter`, `useSession`, redirect `/auth/signin` | Identical | **Yes** | `useCertificatesCenterSession` |
| Query, debounce (`220ms`), source filter, pagination (`12`) | `useState` + `useDebouncedValue(query.trim(), 220)` | Identical | **Yes** | `useCertificatesCenter` |
| Data fetching (`fetchLearnerCertificates`, `fetchLearnerDashboard`) | `useAsyncResource` with `enabled`, `keepPreviousData`, `preserveDataOnError` | Identical | **Yes** | `useCertificatesCenter` |
| Upload modal state, `submitLock`, `EXTERNAL_CERTIFICATE_MAX_BYTES` (`10 MB`), validation | Exact same 6-step validation, `FormData`, `isUncertainOutcome` handling | Identical | **Yes** | `useCertificatesCenter` + `validateExternalCertificateForm` |
| External file preview (`ImageLightbox` blob vs `openBlobInNewTab` PDF) & `AbortController` cleanup | `viewControllers` ref + `useKeyedBusy` (`view:<id>`) + `URL.revokeObjectURL` | Identical | **Yes** | `useCertificatesCenter` |
| External certificate deletion & `ConfirmDialog` state | `deleteTarget` + `useKeyedBusy` (`delete:<id>`) + list/dashboard reload | Identical | **Yes** | `useCertificatesCenter` |
| Status badge mapping | Inline ternary on `approvalStatus` | Identical | **Yes** | `getCertificateStatusBadge` |
| Header & filter/search layout | Search with `<Search>` icon + `SegmentedControl` (`surface='card'`) below header | `SegmentedControl` (`surface='line'`) in header + standalone `<Input>` below | **No (legitimate)** | Preserved in respective views |
| Empty state padding & card grid gap | `py-16`, `gap-5` | `py-8`, `gap-3 sm:gap-5` | **No (legitimate)** | Preserved in respective views |
| In-progress courses section | `<Card>` with `<Progress>` + `<Play>` link | Collapsible `<details>` / `<summary>` with `<CourseListRow compact />` | **No (legitimate)** | Preserved in respective views |

---

## 3. Metrics & Duplication Removed

| File | LOC Before | LOC After | Bytes Before | Bytes After | `useState` (Before -> After) | `useEffect` (Before -> After) |
|---|---:|---:|---:|---:|---:|---:|
| `frontend/components/learner/CertificatesCenterView.tsx` | 701 | 549 | 28,721 | 22,110 | 16 -> 0 | 4 -> 0 |
| `frontend/components/learner/mobile/CertificatesCenterView.tsx` | 661 | 508 | 26,826 | 20,168 | 16 -> 0 | 4 -> 0 |
| `frontend/components/learner/useCertificatesCenter.ts` | 0 | 374 | 0 | 11,383 | 0 -> 16 | 0 -> 4 |
| **Total production** | **1,362** | **1,431** | **55,547** | **53,661** | **32 -> 16** | **8 -> 4** |
| `frontend/components/learner/useCertificatesCenter.test.ts` (test) | 0 | 132 | 0 | 3,349 | — | — |
| `frontend/tests/certificates-center-b2a.spec.ts` (test) | 0 | 475 | — | — | — | — |

- **Duplication eliminated:** `16` duplicate `useState` declarations, `4` duplicate `useEffect` blocks (auth redirect, `previewImage` blob URL revocation, `viewControllers` abort on unmount), duplicate `MAX_FILE_BYTES`, duplicate `validateExternalCertificateForm`, duplicate `handleSubmitExternal`, `handleViewExternalFile`, `handleConfirmDelete`, `resetModal`, `getCertificateStatusBadge`, and duplicate `useAsyncResource` wiring.
- **Dependencies & cycles:** `0` new packages; `0` runtime import cycles across `813` scanned TS/TSX files (`backend/src` + `frontend`).
- **API request count:** Identical per component instance (`1` `fetchLearnerCertificates` + `1` `fetchLearnerDashboard` on mount, `1` `fetchLearnerCertificates` per filter/page change, `1` `POST`/`DELETE` per mutation).

---

## 4. Verification Ledger

| Check | Command / Environment | Result | Status |
|---|---|---|---|
| Baseline characterization Playwright (pre-edit, port `3168`) | `certificates-center-b2a.spec.ts` (3), `fl10-certificates.spec.ts` (4), `fl11-external-certificates.spec.ts` (1) | `8/8` passed | **PASS** |
| Backend unit tests (isolated `cwd` + `MEDIA_LOCAL_DIR`) | `node --experimental-vm-modules .../jest.js --config .../jest.config.json --runInBand` | `25/25` suites, `126/126` tests passed | **PASS** |
| Frontend `tsc --noEmit` | `pnpm --dir frontend exec tsc --noEmit` | Exit `0` | **PASS** |
| Frontend changed-file ESLint | `pnpm --dir frontend exec eslint components/learner/useCertificatesCenter.ts components/learner/useCertificatesCenter.test.ts components/learner/CertificatesCenterView.tsx components/learner/mobile/CertificatesCenterView.tsx tests/certificates-center-b2a.spec.ts` | Exit `0` (`0` errors, `0` warnings) | **PASS** |
| Frontend full lint | `pnpm --filter lets-learn-web-frontend lint` | Exit `0` (`0` errors, `4` pre-existing warnings) | **PASS** |
| Frontend production build | `NEXT_PUBLIC_SUPPORT_EMAIL=support@example.invalid pnpm --filter lets-learn-web-frontend build` | Exit `0` (`46/46` routes) | **PASS** |
| Git whitespace check | `git diff --check` | Exit `0` | **PASS** |
| Runtime import cycle scan (`813` files) | TS AST SCC scan over `backend/src` + `frontend` | `0` runtime cycles | **PASS** |
| Hook helper unit tests (`jiti`) | `useCertificatesCenter.test.ts` | `2/2` passed | **PASS** |
| Post-refactor mocked Playwright (`36` tests, port `3169`) | `certificates-center-b2a` (3), `fl10-certificates` (4), `fl11-external-certificates` (1), `dashboard-layout` (19), `mobile-layout` (8 passed, 1 pre-existing skip) | `35/35` active passed (`1` pre-existing skip) | **PASS** |
| Responsive/theme/locale matrix (port `3169`) | `certificates-center-b2a.spec.ts` (`320px/390px/768px/1440px` × `light/dark` × `vi/en/zh-TW`) | `27/27` passed (`0` horizontal overflow) | **PASS** |
| PG16 certificate E2E compatibility (`127.0.0.1:55451`, isolated `cwd`) | `gate3-learning-data-integrity.e2e-spec.ts` | `5/5` passed | **PASS** |
| Live full-stack certificate smoke (`55451` / `3170` / `3171`) | Disposable `b2a_alice` & `b2a_bob`: issued `COURSE` cert visible, external PNG upload, `ImageLightbox` `blob:` preview + Escape revoke, delete confirm, account switch, cross-account `/file` check | `LIVE_SMOKE_PASS` (`crossAccountStatus: 403`) | **PASS** |
| Original storage inventory (`backend/uploads/`) | Checked before and after all unit/E2E/live runs | `0` files before and after; isolated test files (`9`-byte PDF, `68`-byte PNG) stayed in scratch | **PASS** |

---

## 5. Skills Applied

- `improve-codebase-architecture`, `codebase-design` + `DEEPENING.md`, `domain-modeling`: Extracted `useCertificatesCenter.ts` as a single cohesive hook + pure certificate validation/status helpers without creating shallow wrappers or generic CRUD abstractions.
- `vercel-react-best-practices`, `web-design-guidelines`, `impeccable`: Derived view data during render, preserved `useAsyncResource`, `useKeyedBusy`, `AbortController` cleanup, `URL.revokeObjectURL` ownership, keyboard/Escape/alertdialog accessibility, and `320px`–`1440px` light/dark `vi`/`en`/`zh-TW` layouts.
- `lms-business-rules`, `permission-and-leak-audit`, `security-hardening-audit`: Preserved `key={sessionUserId ?? 'anonymous'}` account isolation, `isUncertainOutcome` non-retry handling, `D11-01`/`D11-02` UI constraints, and verified cross-account `403` protection live.
- `tdd`, `diagnosing-bugs`, `seed-and-fixtures`, `verification-before-completion`: Executed Playwright characterization before edits, diagnosed HTML5 `max={todayUtc}` and mobile `<details>` collapsed behavior, and verified all post-edit claims with fresh outputs.
- `code-review`, `git-integration-safety`: Completed 3 sequential review passes (Architecture/State Ownership, Security/Lifecycle/Accessibility/Behavior, Testing/Scope) and enforced explicit staging allowlists.

---

## 6. Acceptance Criteria (`B2A-AC01` – `B2A-AC25`)

| ID | Requirement | Status |
|---|---|---|
| B2A-AC01 | Verified B1 baseline (`7da8e93488c15aa82dd40feb85d7fecc97f58158`) and protected branch parity | **PASS** |
| B2A-AC02 | B1 evidence discrepancies reconciled (unit count, 4 Wave 4 lint findings, B1-AC21 isolation breach) | **PASS** |
| B2A-AC03 | Verified test and storage isolation (`cwd` + `MEDIA_LOCAL_DIR` + PG16 `55451`) | **PASS** |
| B2A-AC04 | Desktop/mobile equivalence audit completed | **PASS** |
| B2A-AC05 | Characterization tests passed on original implementation (`8/8`) | **PASS** |
| B2A-AC06 | Shared certificate logic extracted (`useCertificatesCenter.ts`) | **PASS** |
| B2A-AC07 | Legitimate desktop/mobile differences preserved | **PASS** |
| B2A-AC08 | Existing UI layout and styling preserved | **PASS** |
| B2A-AC09 | Search, filter, sort, pagination preserved | **PASS** |
| B2A-AC10 | Upload and validation behavior preserved | **PASS** |
| B2A-AC11 | Delete and confirmation behavior preserved | **PASS** |
| B2A-AC12 | Preview/download/print behavior preserved | **PASS** |
| B2A-AC13 | Object URL lifecycle preserved | **PASS** |
| B2A-AC14 | No newly introduced duplicate requests or mutations | **PASS** |
| B2A-AC15 | No cross-account certificate data leakage | **PASS** |
| B2A-AC16 | Historical certificate rendering preserved | **PASS** |
| B2A-AC17 | No backend, schema, or API changes | **PASS** |
| B2A-AC18 | Frontend TypeScript/build/lint verification | **PASS** |
| B2A-AC19 | Relevant mocked Playwright verification (`35` active + `24` matrix) | **PASS** |
| B2A-AC20 | Live full-stack certificate verification (`LIVE_SMOKE_PASS`, `403` cross-account) | **PASS** |
| B2A-AC21 | Relevant certificate API regression verification (`gate3-learning-data-integrity` `5/5`) | **PASS** |
| B2A-AC22 | Zero new runtime dependency cycles (`0/813`) | **PASS** |
| B2A-AC23 | Original storage inventory unchanged throughout verification (`0` files) | **PASS** |
| B2A-AC24 | Flow and `PROJECT_OVERVIEW` documentation synchronized | **PASS** |
| B2A-AC25 | Explicit staging allowlist and remote SHA parity | **PASS** |
