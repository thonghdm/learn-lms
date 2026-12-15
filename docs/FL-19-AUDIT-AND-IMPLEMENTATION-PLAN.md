# FL-19 — Site Settings & Locale: Full Source Code Audit & Implementation Plan

[Luồng FL-19](flows/FL-19-site-config.md) · [Tổng quan hệ thống](PROJECT_OVERVIEW.md) · [Bảng phát hiện QA](BUGS.md)

---

## 1. Baseline Branch, Commit SHA & Environment

- **Dedicated branch:** `fix/fl-19-site-config`
- **Integration baseline:** `fix/fl-18-media-storage-cleanup` @ `0f243fd420d8c7e2b740b92b06d209e797470d52` (includes FL-17 `91c17e6` and `origin/main` `71ab8eb`; FL-18 already merged into this baseline).
- **Toolchain:** Node `v24.24.0` (matches `.nvmrc` = `24`), pnpm `10.28.2`.
- **Prisma schema changes:** None required (`SiteSettings` singleton model already exists in `backend/prisma/schema.prisma:1139-1159`).

---

## 2. Files and Dependencies Inspected

### Backend
- `backend/src/admin/settings/site-settings.controller.ts`
- `backend/src/admin/settings/site-settings.service.ts`
- `backend/src/admin/settings/settings.dto.ts`
- `backend/src/admin/settings/notification-settings.controller.ts`
- `backend/src/admin/settings/notification-settings.service.ts`
- `backend/src/admin/certificates/certificates-admin.controller.ts`
- `backend/src/admin/media/media.service.ts`
- `backend/src/admin/media/media-finalization.helper.ts`
- `backend/src/admin/media/storage-inventory.service.ts`
- `backend/src/admin/org-units/org-units.service.ts`
- `backend/src/audit/audit.interceptor.ts`
- `backend/src/rbac/rbac.constants.ts`
- `backend/src/rbac/rbac.service.ts`
- `backend/src/rbac/permissions.guard.ts`
- `backend/src/progress/course-completion.service.ts`
- `backend/src/users/users.service.ts`
- `backend/src/main.ts`
- `backend/prisma/schema.prisma`

### Frontend & BFF
- `frontend/app/layout.tsx`
- `frontend/app/admin/layout.tsx`
- `frontend/app/admin/settings/page.tsx`
- `frontend/app/auth/signin/page.tsx`
- `frontend/app/dashboard/courses/page.tsx`
- `frontend/app/profile/page.tsx` & `frontend/app/profile/mobile-profile.tsx`
- `frontend/components/admin/settings/BrandingSettings.tsx`
- `frontend/components/admin/settings/ProtectionSettings.tsx`
- `frontend/components/admin/settings/CompactMediaPicker.tsx`
- `frontend/components/admin/settings/WatermarkPreview.tsx`
- `frontend/components/admin/settings/SettingRow.tsx`
- `frontend/components/admin/CreateLessonModal.tsx` & `EditLessonModal.tsx`
- `frontend/components/courses/course-cover.tsx`
- `frontend/components/courses/video-player.tsx`
- `frontend/components/layout/main-nav.tsx`
- `frontend/components/layout/site-brand.tsx`
- `frontend/components/learning/ContentWatermarkOverlay.tsx`
- `frontend/components/learning/WatermarkLayer.tsx`
- `frontend/components/learning/LessonMedia.tsx`
- `frontend/components/learner/MyCoursesView.tsx` & `frontend/components/learner/mobile/MyCoursesView.tsx`
- `frontend/hooks/useCourseLessonPlayer.ts`
- `frontend/hooks/useVideoInactivity.ts`
- `frontend/hooks/useWorkspaceNav.ts`
- `frontend/hooks/useAdminResource.ts`
- `frontend/lib/site-settings.ts`
- `frontend/lib/site-settings-context.tsx`
- `frontend/lib/bff.ts` & `frontend/app/api/bff/[...path]/route.ts`
- `frontend/lib/admin-enterprise.ts`
- `frontend/lib/i18n/index.ts`, `use-locale.ts`, `types.ts`, `locales/vi.ts`, `locales/zh-TW.ts`, `locales/en.ts`
- `frontend/types/admin-settings.ts`

### Existing Tests & Scripts
- `backend/test/live-site-settings.scenarios.cjs`
- `backend/test/admin-phase5.scenarios.cjs`
- `frontend/scripts/verify-site-settings.mjs`

---

## 3. Current End-to-End Architecture

1. **Persistence (`SiteSettings`):** Singleton row (`id = 'default'`) in PostgreSQL via Prisma (`backend/prisma/schema.prisma:1139-1159`), storing branding (`siteName`, `companySubdomain`, `showLogo`, `logoUrl`, `defaultCourseCoverUrl`, `defaultProgramCoverUrl`), feature toggles (`showLegacyOrganizationsNav`, `mbtiEnabled`, `myCoursesDefaultTab`, `autoIssueCertificates`), video idle timeout (`videoIdleTimeoutSeconds`), and content watermark settings (`watermarkEnabled`, `watermarkStyle`, `watermarkOpacity`, `watermarkFields`, `watermarkCustomText`, `watermarkImageUrl`).
2. **Backend API:**
   - `GET /admin/settings` (`site_settings:view`), `PATCH /admin/settings` (`site_settings:update`), `POST /admin/settings/reset-defaults` (`site_settings:update`).
   - `GET /site-settings/public` (public unauthenticated projection).
   - `GET/PATCH /admin/certificates/settings` (`certificate:view` / `certificate:create`) reads/updates `autoIssueCertificates` on the same `SiteSettings` row.
   - `AuditInterceptor` logs mutations under `/admin/settings*` to `AuditLog`.
3. **Next.js BFF (`/api/bff/[...path]`):** Proxies `site-settings` and `admin/settings` with `X-Internal-API-Key`, NextAuth JWT forwarding, and same-origin mutation checks.
4. **Frontend Context (`SiteSettingsProvider`):** Mounted in `frontend/app/layout.tsx`, fetches `/api/bff/site-settings/public`, syncs `document.documentElement.lang` from `useLocale()`, and synchronizes `document.title` branding suffix.
5. **Consumers:** `SiteBrand`, `CourseCover`, `useWorkspaceNav`, `ContentWatermarkOverlay`/`WatermarkLayer`, `LessonMedia` (`useVideoInactivity`), `useCourseLessonPlayer`, `profile` & `admin/users` (`mbtiEnabled`), and `MyCoursesView` (`myCoursesDefaultTab`).

---

## 4. Existing Business Rules

- **FL-01 (BFF & Auth):** Browser calls `/api/bff/*`; Next.js BFF injects `X-Internal-API-Key` and Bearer JWT, enforces same-origin mutations.
- **FL-06 (Lesson Playback & Watermark):** Watermark identity (`employeeCode`, `firstName`, `lastName`, `username`) comes from `/users/profile` of the authenticated user; `VideoPlayer` keys `LessonSession` by `[userId, courseId, lessonId]` so account switching resets state.
- **FL-10 (Certificates):** `autoIssueCertificates` is managed under `certificate:view` / `certificate:create` at `/admin/certificates/settings` and consumed by `CourseCompletionService` (`backend/src/progress/course-completion.service.ts:325-339`).
- **FL-14 (RBAC & Academic Membership):** Admin console modules for `'default-academic'` require active user + active `'default-academic'` membership (`@AcademicAccess()`).
- **FL-18 (Media Ownership & Cleanup):** `MediaService.inUse` and `usedAssetIds` check `SiteSettings` image URLs so referenced assets cannot be deleted (`409`); `finalizeTemporaryMediaAssets` locks and clears `scheduledDeleteAt` on save; `MediaService.forViewer` exposes `SiteSettings`-referenced `MEDIA` assets publicly.
- **FL-29 (Personality Assessment vs Legacy MBTI):** `SiteSettings.mbtiEnabled` controls only the legacy self-reported `User.mbtiType` field in profile/employee views (`UsersService.updateProfile` enforces `403` when `mbtiEnabled === false`); FL-29 `PersonalityAssessment` has its own `PersonalitySettings` model.

---

## 5. Confirmed Findings (`CFG-01` .. `CFG-09`)

| ID | Severity | File:Line | Summary & Root Cause | Reproduction & Impact | Proposed Solution |
| --- | --- | --- | --- | --- | --- |
| **CFG-01** | **High** | `backend/src/admin/settings/site-settings.service.ts:26-35`, `backend/src/admin/media/media.service.ts:233` | `SiteSettingsService.update` only calls `finalizeTemporaryMediaAssets` when `'logoUrl' in dto`, and does not verify `ownerCourseId === null` or `mimeType.startsWith('image/')`. Meanwhile `MediaService.forViewer` grants public access if `hasOtherReference(url, db, true)` matches `SiteSettings`, even if `asset.ownerCourseId !== null`. | Partial PATCH updating only `defaultCourseCoverUrl` or `watermarkImageUrl` leaves temporary uploads with `scheduledDeleteAt != null` (deleted after 7 days by `MediaCleanupWorker`). Linking a course-owned asset in `SiteSettings` could expose it publicly. | Always extract URLs from all 4 image fields, pass `{ courseId: null }` to `finalizeTemporaryMediaAssets`, reject non-`image/*` assets (`400`), and require `asset.ownerCourseId === null` for public `SiteSettings` references in `MediaService.forViewer`. |
| **CFG-02** | **High** | `backend/src/admin/settings/site-settings.service.ts:43-47` | `SiteSettingsService.reset()` executes `deleteMany` + `create({ data: { id: 'default' } })`, which resets `autoIssueCertificates` (owned by `certificate:create`, not `site_settings:update`) back to `true` and temporarily removes the row. | Admin with `site_settings:update` (without `certificate:create`) clicks Reset Defaults; `autoIssueCertificates = false` is silently overwritten to `true`. | Update only `SITE_SETTINGS_DISPLAY_DEFAULTS` via `upsert` inside `rbac.mutateAcademic`, preserving `autoIssueCertificates`. |
| **CFG-03** | **High** | `backend/src/admin/settings/site-settings.controller.ts:18-45`, `site-settings.service.ts:12-48`, `settings.dto.ts:23-68` | `SiteSettingsController` lacks `@AcademicAccess()`, `forbidNonWhitelisted: true`, `capabilities` on `GET /admin/settings`, and `Cache-Control: no-store`. `SiteSettingsService.update/reset` did not use `rbac.mutateAcademic` (no live session/membership/permission recheck under lock) and lacked optimistic concurrency (`expectedUpdatedAt`) + watermark combination validation. `SettingsDto` lacked `@MaxLength(2048)` on URL fields. `publicSettings()` used exclusion destructuring instead of explicit allowlist, and `get()` ran `upsert` write on every public read. | Non-academic or revoked-session actor, stale concurrent PATCH/reset overwriting newer settings, unexpected fields silently ignored, or `watermarkStyle: 'IMAGE'` saved without `watermarkImageUrl`. | Add `@AcademicAccess()`, `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`, `Cache-Control` headers, `capabilities` in `GET`, `rbac.mutateAcademic`, `expectedUpdatedAt` `409 SITE_SETTINGS_CONFLICT`, read-first `get()`, explicit `publicSettings()` allowlist, `@MaxLength(2048)` on URLs, and watermark combination checks. |
| **CFG-04** | **Medium** | `frontend/app/admin/settings/page.tsx:35-262` | Admin settings form does not check `capabilities.update` (read-only `site_settings:view` users see active Save/Reset buttons), does not send `expectedUpdatedAt`, uses manual `saving` boolean instead of `useSafeMutation`, and does not distinguish ambiguous timeout/network errors (`ambiguousOutcome`) or `409` conflicts. Also duplicates `t.attendance.showLegacyNav` as both label and description. | Read-only admin tries to save and gets 403; concurrent edits silently overwrite each other; timeout shows generic error instead of `ambiguousOutcome`. | Enforce `capabilities.update`, use `useSafeMutation`, track & send `expectedUpdatedAt`, handle `409` and `ambiguousOutcome` cleanly while preserving unsaved form state, validate watermark combinations client-side, and add dedicated `showLegacyNavHint` i18n key. |
| **CFG-05** | **Medium** | `frontend/components/learner/MyCoursesView.tsx:50`, `frontend/components/learner/mobile/MyCoursesView.tsx:51` | Both desktop and mobile `MyCoursesView` hardcode `useState<Kind>('course')` and ignore `settings.myCoursesDefaultTab` (`PROGRAMS` | `COURSES`). | Admin sets `myCoursesDefaultTab = 'PROGRAMS'`, learner opens `/dashboard/courses`, and still lands on `Courses` tab. | Read `useSiteSettings()`, default `kind` from `settings.myCoursesDefaultTab` once `settingsLoaded` is true, and gate initial `useMyCourses` fetch on `settingsLoaded`. |
| **CFG-06** | **Medium** | `frontend/lib/site-settings-context.tsx:27-124` | `SiteSettingsProvider` fetches `/api/bff/site-settings/public` without a timeout, never refreshes on focus/visibility or cross-tab updates, and recreates the context value object on every render (including every `pathname` change). | Hung BFF request leaves `loaded = false` indefinitely; open tabs/lesson players never pick up admin branding/watermark/timeout changes; consumers re-render on every navigation. | Add 10s `AbortController` timeout, `BroadcastChannel` + `storage` cross-tab sync, 60s-cooldown focus/visibility refresh, and `useMemo` for the context value, while preserving valid settings on fetch failure. |
| **CFG-07** | **Low** | `frontend/app/admin/settings/page.tsx:190-191`, `frontend/lib/i18n/*` | `SettingRow` for `showLegacyOrganizationsNav` uses `t.attendance.showLegacyNav` as both `label` and `description`. | Duplicated identical text in UI. | Add localized `showLegacyNavHint` to `types.ts`, `vi.ts`, `zh-TW.ts`, and `en.ts`. |
| **CFG-08** | **Low** | `backend/src/audit/audit.interceptor.ts:26,54-60` | `deriveActionAndResource('POST', '/admin/settings/reset-defaults')` reads `segments[2]` (`undefined`) instead of `segments[1]` (`'reset-defaults'`), logging `SITESETTINGS.CREATE` instead of `SITESETTINGS.RESET_DEFAULTS`. | Audit log mislabels reset-defaults as `SITESETTINGS.CREATE`. | Map `rawEntity === 'settings' && segments[1] === 'reset-defaults'` to `SITESETTINGS.RESET_DEFAULTS`. |
| **CFG-09** | **Low** | `frontend/components/learning/WatermarkLayer.tsx:36`, `frontend/components/courses/course-cover.tsx:33-49`, `frontend/components/learning/LessonMedia.tsx:177` | `WatermarkLayer` has no `onError` handler for deleted/broken watermark images; `CourseCover` does not fall back to `defaultCourseCoverUrl`/`defaultProgramCoverUrl` when a course's own `imageUrl` fails to load; `LessonMedia` fullscreen button only calls `requestFullscreen()` and cannot toggle exit fullscreen. | Broken `<img>` icon over video when watermark asset is missing; broken cover when course image 404s despite valid default cover; fullscreen button cannot exit fullscreen. | Track failed image URLs in `WatermarkLayer` and `CourseCover` (with cascading fallback to default cover then placeholder icon), and toggle `exitFullscreen()` in `LessonMedia`. |

### Already Resolved / Verified (No Action Needed)
- **B-018 (HTML `lang` & legacy lesson modal i18n):** Verified resolved in `frontend/lib/site-settings-context.tsx:30` (`document.documentElement.lang = locale`), `frontend/app/layout.tsx:51`, and `CreateLessonModal.tsx` / `EditLessonModal.tsx` (using `t.legacyLessons`).
- **B-019 (Dynamic `document.title` branding suffix):** Verified resolved in `frontend/lib/site-settings-context.tsx:72-118` (`MutationObserver` on `head` & `body` + `usePathname()`).
- **B-027 (Legacy lesson modal UUID & `content` field):** Verified resolved in `CreateLessonModal.tsx` & `EditLessonModal.tsx` (string `courseId` UUID, `content` field).
- **Watermark account-switch & logout cleanup:** Verified `VideoPlayer` keys `LessonSession` by `[data?.user?.id, courseId, lessonId]` (`frontend/components/courses/video-player.tsx:29`) and `useCourseLessonPlayer` fetches `/users/profile` only when `settings.watermarkEnabled && session`.
- **FL-18 cleanup protection:** Verified `MediaService.inUse` and `usedAssetIds` include `SiteSettings` (`logoUrl`, `defaultCourseCoverUrl`, `defaultProgramCoverUrl`, `watermarkImageUrl`).
- **FL-29 separation:** Verified `SiteSettings.mbtiEnabled` is scoped strictly to legacy `User.mbtiType` and does not gate `PersonalityAssessment`.

---

## 6. Cross-Flow Regression Risks & Mitigations

- **FL-10 (`autoIssueCertificates`):** Preserved in `reset()` and isolated in `updateCertificateSettings()`; `CertificatesAdminController` contract unchanged.
- **FL-18 (`MediaService` & `finalizeTemporaryMediaAssets`):** `SiteSettingsService.update` still finalizes temporary `MEDIA` assets owned by `actorId`, now across all 4 image URL fields and with `courseId: null`. `MediaService.forViewer` still allows public access for `SiteSettings`-referenced library assets (`ownerCourseId === null`).
- **FL-06 (`VideoPlayer` & `LessonMedia`):** Watermark & idle timeout continue to read `useSiteSettings()`, now with live focus/cross-tab refresh and graceful broken-image fallback.
- **FL-01 (`BFF` & `Auth`):** BFF proxy contract and `X-Internal-API-Key` unchanged.

---

## 7. Implementation Plan

1. **Backend:** Update `settings.dto.ts`, `site-settings.controller.ts`, `site-settings.service.ts`, `certificates-admin.controller.ts`, `media.service.ts`, and `audit.interceptor.ts`.
2. **Frontend:** Update `types/admin-settings.ts`, `lib/site-settings-context.tsx`, `app/admin/settings/page.tsx`, `components/learner/MyCoursesView.tsx`, `components/learner/mobile/MyCoursesView.tsx`, `components/learning/WatermarkLayer.tsx`, `components/courses/course-cover.tsx`, `components/learning/LessonMedia.tsx`, and i18n dictionaries (`types.ts`, `vi.ts`, `zh-TW.ts`, `en.ts`).
3. **Tests:** Add `backend/test/fl19-site-settings.test.cjs` and `frontend/tests/fl19-site-settings.spec.ts`.

---

## 8. Test Matrix & Actual Verification Results

| Area | Verification Command / Method | Actual Result |
| --- | --- | --- |
| Backend build & typecheck | `pnpm --filter lets-learn build` & `npx tsc --noEmit` in `backend/` | **PASS** (executed) |
| Backend FL-19 PostgreSQL E2E | `pnpm --filter lets-learn test:e2e -- test/fl19-site-settings.e2e-spec.ts` (isolated PostgreSQL 16 on port 5439, schema `e2e_fl19_e2e_*`) | **PASS** (4/4: academic membership & RBAC, missing/malformed/stale `expectedUpdatedAt` + concurrent `Promise.all` PATCH/reset/certificate updates + `D19-02` preservation, media validation/rollback/finalization/deletion/`forViewer`, V19-03 B-027 UUID `courseId` & `content` persistence) |
| Live PostgreSQL E2E (`live-site-settings`) | `node backend/scripts/verify-live-site-settings.cjs` (isolated PostgreSQL 16 on port 5439, `TS_NODE_COMPILER_OPTIONS='{"module":"commonjs","ignoreDeprecations":"6.0"}'`) | **PASS** (133/133 checks, schema `e2e_live_site_settings_*` dropped cleanly) |
| Live PostgreSQL E2E (`verify-phase5`) | `node backend/scripts/verify-phase5.cjs` (isolated PostgreSQL 16 on port 5439) | **PARTIAL** — all FL-19 site settings, media `inUse`/409, certificate settings, templates, and certificate approvals passed; fails at trailing FL-13 announcement check (`admin-phase5.scenarios.cjs:356`, `ConfigService` caches `EMAIL_ENABLED=false` from startup) |
| Backend FL-19 unit tests (mocked) | `node --test test/fl19-site-settings.test.cjs` | **PASS** (9/9) |
| Backend FL-18 media regression (mocked) | `node --test test/fl18-media-audit.test.cjs` | **PASS** (8/8) |
| Frontend helper & i18n checks | `node frontend/scripts/verify-site-settings.mjs` | **PASS** (30/30) |
| Frontend BFF proxy tests | `node --test frontend/lib/bff.test.ts` | **PASS** (11/11) |
| Frontend ESLint (targeted FL-19 files) | `npx eslint ...` on all 13 changed frontend files | **PASS** (0 errors, 0 warnings) |
| Frontend ESLint (full repo baseline) | `pnpm --filter lets-learn-web-frontend lint` | **PRE-EXISTING FINDINGS ONLY** — 0 errors in FL-19 files; 2 pre-existing `react-hooks/refs` errors (`CreateLessonModal.tsx:118`, `EditLessonModal.tsx:125`) and 4 pre-existing `react-hooks/set-state-in-effect` warnings (`admin/courses/[id]/page.tsx:56`, `CreateLessonModal.tsx:78`, `EditLessonModal.tsx:85`, `theme-toggle.tsx:25`) in files untouched since baseline `0f243fd` |
| Frontend typecheck & build | `npx tsc --noEmit` in `frontend/` & `pnpm --filter lets-learn-web-frontend build` | **PASS** (0 errors) |
| Focused Playwright suite (desktop `1280×800` & mobile `390×844`, mocked BFF/session) | `npx playwright test tests/fl19-site-settings.spec.ts --reporter=list` (against `next start -p 3019`) | **PASS** (8/8, including V19-03 B-027 legacy lesson create/edit UUID `courseId`, `content` field, and localization) |

---

## 9. Approved Owner Decisions

- **D19-01 — Company Subdomain:** `SiteSettings.companySubdomain` remains informational metadata only. It does not configure DNS, alter application routing, change authentication URLs, or establish tenant authorization boundaries.
- **D19-02 — Certificate Settings Ownership:** `autoIssueCertificates` remains owned by `/admin/certificates/settings` (`certificate:view` / `certificate:create`). `POST /admin/settings/reset-defaults` never modifies `autoIssueCertificates`, and `GET /site-settings/public` excludes it.

---

## 10. Follow-Up Code Review (`R19-01` .. `R19-12`)

| Item | Status | Evidence (`file:line` & Verification) |
| --- | --- | --- |
| **R19-01 — Optimistic concurrency contract** | **CONFIRMED AND FIXED** | Required `@IsDefined() @IsISO8601({ strict: true }) expectedUpdatedAt` on `SiteSettingsDto` & `ResetSiteSettingsDto` (`backend/src/admin/settings/settings.dto.ts:70-74`) and required `@Body() dto: ResetSiteSettingsDto` (`site-settings.controller.ts:54`). `assertExpectedVersion` rejects missing (`400 EXPECTED_UPDATED_AT_REQUIRED`), malformed (`400 INVALID_EXPECTED_UPDATED_AT`), and stale/missing-row (`409 SITE_SETTINGS_CONFLICT`) timestamps (`site-settings.service.ts:96-119`). Verified in `fl19-site-settings.test.cjs`. |
| **R19-02 — Transactional media finalization** | **CONFIRMED AND FIXED** | All 4 image URL fields (`logoUrl`, `defaultCourseCoverUrl`, `defaultProgramCoverUrl`, `watermarkImageUrl`) are checked inside `rbac.mutateAcademic` (`site-settings.service.ts:194-224`). Non-image `mimeType` now rejects (`400`) BEFORE `finalizeTemporaryMediaAssets` runs `updateMany`, preventing rejected updates from finalizing temporary media. Verified in `fl19-site-settings.test.cjs` & `fl18-media-audit.test.cjs`. |
| **R19-03 — Certificate concurrency** | **VERIFIED CORRECT** | `updateCertificateSettings` runs under `rbac.mutateAcademic` / `rbac.mutate` (`site-settings.service.ts:226-243`), writes only `autoIssueCertificates`, bumps `updatedAt`, and causes stale site settings PATCH/reset calls to fail with `409 SITE_SETTINGS_CONFLICT`, while `reset()` preserves `autoIssueCertificates` (`site-settings.service.ts:245-262`). Verified in `fl19-site-settings.test.cjs`. |
| **R19-04 — Existing media references** | **CONFIRMED AND FIXED** | `MediaService.forViewer` passes `Boolean(asset.mimeType?.startsWith('image/'))` to `hasOtherReference` (`backend/src/admin/media/media.service.ts:233-242,372-415`) so `SiteSettings` public projection only exposes `ownerCourseId === null && image/*` library assets. Legacy references in `inUse`/`usedAssetIds` remain protected from deletion (`409`) without destructive cleanup. Verified in `fl19-site-settings.test.cjs`. |
| **R19-05 — Public projection & BFF** | **VERIFIED CORRECT** | `publicSettings()` returns an explicit 16-field allowlist excluding `id`, `updatedAt`, `autoIssueCertificates`, and capabilities (`site-settings.service.ts:74-94`), with `@Header('Cache-Control', 'no-store')` (`site-settings.controller.ts:63`). Next.js BFF (`frontend/app/api/bff/[...path]/route.ts:78-116`) enforces `validateBffPath`, `isSameOriginMutation`, and `X-Internal-API-Key`. Verified in `fl19-site-settings.test.cjs` & `bff.test.ts` (11/11). |
| **R19-06 — Settings request lifecycle** | **CONFIRMED AND FIXED** | `SiteSettingsProvider` (`frontend/lib/site-settings-context.tsx:39-145`) tracks `mountedRef`, `sequence`, and `AbortController` (`10s` timeout), aborts superseded in-flight requests on save/sync/unmount, ignores out-of-order responses, and preserves last valid settings on error. Verified in `fl19-site-settings.spec.ts`. |
| **R19-07 — Cross-tab synchronization** | **CONFIRMED AND FIXED** | `SiteSettingsProvider` (`frontend/lib/site-settings-context.tsx:74-185`) includes `senderId` (`tabIdRef`) and `id` (`lastSyncIdRef`) deduplication across `BroadcastChannel` and `localStorage` `storage` fallback, preventing self-echo loops and double-apply, while preserving the `60s` focus/visibility cooldown and cleaning up all listeners/channels on unmount. Verified in `fl19-site-settings.spec.ts` (including `BroadcastChannel` unavailable fallback). |
| **R19-08 — My Courses default tab** | **CONFIRMED AND FIXED** | Desktop and mobile `MyCoursesView` (`frontend/components/learner/MyCoursesView.tsx:40-60`, `frontend/components/learner/mobile/MyCoursesView.tsx:41-61`) initialize `kind` from `myCoursesDefaultTab` once `settingsLoaded` is true (rendering `<CardSkeleton />` until ready), and keep user-selected tabs sticky across background settings refreshes. Settings fetch failure falls back to `DEFAULT_SITE_SETTINGS` (`PROGRAMS`). Verified in `fl19-site-settings.spec.ts` on desktop & mobile. |
| **R19-09 — Watermark & media fallback** | **VERIFIED CORRECT** | Broken watermark images (`WatermarkLayer.tsx:33-42`) set `failedImageUrl` on `onError` and hide the broken `<img>` (rendering text fields if present, or `null` for `IMAGE`-only with broken image) without crashing the lesson player or interrupting progress tracking. `VideoPlayer` (`video-player.tsx:29`) keys `LessonSession` by `[userId, courseId, lessonId]` for account switch/logout isolation; `LessonMedia` (`LessonMedia.tsx:177-182`) toggles fullscreen both ways. Verified in `fl19-site-settings.spec.ts`. |
| **R19-10 — Existing bug regressions** | **VERIFIED** | **B-018** (`html[lang]` sync & `vi`/`zh-TW`/`en` i18n) and **B-019** (dynamic `document.title` branding suffix) verified via executed Playwright tests (`fl19-site-settings.spec.ts`). **B-027** (`CreateLessonModal.tsx`, `EditLessonModal.tsx` UUID `courseId` & `content` field) verified via PostgreSQL E2E (`fl19-site-settings.e2e-spec.ts` `POST /admin/lessons` + `PATCH /admin/lessons/:id` + `GET /admin/lessons`) and Playwright UI test (`fl19-site-settings.spec.ts`). |
| **R19-11 — Existing E2E contract compatibility** | **CONFIRMED AND FIXED** | Updated `backend/test/admin-phase5.scenarios.cjs` and `backend/test/live-site-settings.scenarios.cjs` to send `INTERNAL_API_KEY_HEADER`, provision System Admin `Role` (`isSystemAdmin: true`) + `'default-academic'` `Membership`, supply `expectedUpdatedAt` on all `PATCH`/`reset-defaults` calls, assert `400`/`409` on missing/malformed/stale timestamps, and assert `autoIssueCertificates` preservation across reset. Verified against PostgreSQL 16 on port 5439 (`verify-live-site-settings.cjs` 133/133 PASS). |
| **R19-12 — Integration baseline & PostgreSQL E2E** | **VERIFIED** | `fix/fl-19-site-config` is based on `fix/fl-18-media-storage-cleanup` (`0f243fd`), which includes `FL-17` (`91c17e6`) and `origin/main` (`71ab8eb`). Required merge order: **`FL-17` -> `FL-18` -> `FL-19`**. Live PostgreSQL 16 E2E verified on isolated port `5439` (`fl19-site-settings.e2e-spec.ts` 4/4 PASS, `verify-live-site-settings.cjs` 133/133 PASS). |
