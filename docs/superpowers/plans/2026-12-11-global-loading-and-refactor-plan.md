# Global Loading State System + Cleanup + useEffect Fixes — Executable Plan

Audience: an AI coding agent. Read sections 0–3 fully before touching code, then execute tasks in order. Human-facing summaries may be Vietnamese; this file is English for precision. UI strings still ship in vi / zh-TW / en.

- Date: 2026-12-11
- Repo: `d:\HUIYI\lets-learn-lms` (pnpm workspace: `frontend/` Next.js, `backend/` NestJS+Prisma)
- Stack (verified): Next.js 16.4.6, React 19.3.1, TypeScript 6.0.3, Tailwind 4.3.5, Radix UI, lucide-react, axios, sonner, next-auth 4. No TanStack Query/SWR.
- Env seen: Node v22.16.0 (`.nvmrc` = 24), pnpm 10.28.2. Record both in the final report.
- Scope: frontend only. Backend/DB/API contracts are read-only.

## 0. Hard Rules (violating any = task failed)

1. No new dependencies.
2. No changes to backend, Prisma schema, API contracts, or business logic.
3. No code comments, docstrings, TODOs, or commented-out code in source or tests (repo rule in `AGENTS.md`).
4. No hardcoded user-facing text in `.tsx`. Add typed keys to `frontend/lib/i18n/types.ts` and translate in all of `frontend/lib/i18n/locales/{vi,zh-TW,en}.ts`; consume via `const { t } = useLocale()`.
5. Entity IDs are `string` (UUID). Never `number`.
6. Windows PowerShell 5.1: chain with `;`, never `&&`/`||`. No `grep`/`head`/`tail`/`rm -rf`; use `Select-String`, `Select-Object -First`, `Remove-Item`.
7. Reuse existing primitives (`frontend/components/ui/*`, `frontend/components/admin/*`). Do not duplicate.
8. Report PASS only for commands actually run after the last edit. Anything not run is reported as "chưa kiểm chứng". Never invent numbers.
9. Mandatory docs update at the end (`docs/PROJECT_OVERVIEW.md` + affected `docs/flows/FL-*.md`) — Task T-37.
10. Do not refactor unrelated code. Phase 7 (monolith splitting) is optional and only on explicit request.

## 1. Verified Baseline

### 1.1 Existing loading primitives (do not recreate; extend)
| File | Current state |
|---|---|
| `frontend/components/ui/spinner.tsx` | `Spinner({className,label})`, Loader2, fragment, no size prop, no `role=status` wrapper |
| `frontend/components/ui/skeleton.tsx` | `Skeleton` (animate-pulse, aria-hidden) + `LoadingRegion` (role=status, aria-busy). Hardcoded EN default label `"Loading"`. Used by Server Component `app/loading.tsx` → MUST stay server-safe (no `"use client"`, no hooks) |
| `frontend/components/ui/progress.tsx` | determinate only |
| `frontend/components/ui/button.tsx` | cva Button, no loading support |
| `frontend/components/ui/error-state.tsx` | hardcoded EN defaults, no retrying state |
| `frontend/components/ui/pagination-bar.tsx` | no disabled prop |
| `frontend/components/admin/admin-ui.tsx` | exports `TableSkeleton`, `RowActions`, `getErrorMessage` (hardcoded EN) |
| `frontend/components/admin/shared/EnterpriseUI.tsx` | `EnterpriseState` always renders 5-col `TableSkeleton` |
| `frontend/components/team-center/team-shared.tsx` | `TeamState` shows `d.emptyHint` instead of real error |
| `frontend/hooks/useAdminResource.ts` | AbortController + sequence guard + `keepPreviousData`; returns `{data,error,loading,reload,reloadFresh}`; also exports `useDebouncedValue` |
| `frontend/components/team-center/use-team-resource.ts` | boolean `active` guard only, no AbortController, no keepPreviousData |
| `frontend/hooks/useCourseBuilder.ts` | `useBuilderMutation` has `busy` guard; many callers ignore `busy` |
| `frontend/app/globals.css:211-220` | reduced-motion rule sets animation-duration 0.01ms on everything (freezes spinners/bars) |
| `frontend/lib/api.ts` | axios, 30s timeout, `retryRequest` retries ALL errors incl. 4xx/abort, wrappers accept no `signal`/`onUploadProgress` |
| i18n | `Messages.common` at `types.ts:1031`; no `common.loading` yet. `loadingAdmin` key at locales vi:2161, zh-TW:1957, en:2160 |

### 1.2 Backend idempotency (verified in `backend/src/`) — drives UX rules
| Endpoint | Idempotent? | Frontend rule |
|---|---|---|
| `POST /learner/assessments/:id/submit` (no `sessionId`) | NO – new attempt per call | blocking overlay, no retry, ambiguous-outcome message |
| `POST /learner/assessments/:id/submit` (with `sessionId`) | yes | still block double-click |
| `POST /learner/assessments/:id/start` | yes while session active | block double-click, no blind retry |
| `POST /organizations/invitations/accept` | NO – single-use, race `P2002` | blocking overlay, keep locked through `router.push`, no retry |
| `POST /admin/courses/ai-wizard/finalize` | NO – duplicates course if no `code`/`usageLogIds` | blocking overlay, no retry |
| `POST /admin/users/:id/transfer-admin` | NO – one-shot | block, no retry |
| `POST /admin/users/import` | NO – non-atomic, per-row bcrypt | block, "do not close" notice, no retry |
| `POST /admin/org-units/import` | upsert by code, non-atomic | block, no retry |
| `POST /admin/questions/import/commit` | idempotent only with `skipDuplicates=true` | block, no retry |
| `POST /enrollments` | semi (409 on PUBLIC replay) | block double-click |
| `POST .../certificates/:id/approve|reject` | 409 on replay | block double-click |
| `POST /learner/programs/:id/enroll`, `POST /learner/attendance/submit` | yes | block double-click |

Rule: "ambiguous outcome" = timeout or no-response on a non-idempotent call. Show `t.common.loading.ambiguousOutcome`, never auto-retry, never show it as a plain failure.

### 1.3 Dead code (verified 0 importers outside the dead set)
Delete: `frontend/lib/api-client.ts`, `frontend/components/courses/course-grid.tsx`, `frontend/components/courses/filter-sidebar.tsx`, `frontend/components/admin/{CreateCourseModal,EditCourseModal,CreateUserModal,UserTable,EditUserModal,Header,Sidebar,DashboardCard}.tsx`, `frontend/components/admin/shared/AdminModuleRoadmap.tsx`. Also dead: export `userRoles` (`admin-ui.tsx:23-27`), `console.log` at `lib/api.ts:28`, and the 5s `GET /health` probe in `registerUser` catch (`lib/api.ts:409-418`) which keeps the signup button stuck loading.
Re-verify each with `Select-String` before deleting.

### 1.4 Duplicates to consolidate
| Duplicate | Where | Target |
|---|---|---|
| blob download via `createObjectURL`+`<a>.click()` (9×) + `extractFilename` (2×) | `lib/admin-enterprise.ts:57`, `lib/team-center.ts:21`, `lib/api.ts:560`, `app/admin/audit-logs/page.tsx:202`, `app/admin/personality/questions/excel-import.tsx:50`, `app/organizations/[id]/page.tsx:297`, `QuestionImportClient.tsx:46,120`, `BatchChaptersModal.tsx:40,128`, `components/courses/certificate.tsx:154` | `lib/blob-utils.ts` |
| protected blob preview + revoke (5×) | `CourseHomeworkPanel.tsx`, `HomeworkReviewDrawer.tsx`, `CertificatesCenterView.tsx`, `AttendanceSignatureModal.tsx`, `AttendanceSheetPreview.tsx` | `hooks/useBlobUrl.ts` |
| file-size formatter (4×) | `lib/admin-media.ts`, `LessonLearningSections.tsx`, `CourseHomeworkPanel.tsx`, `HomeworkReviewDrawer.tsx` | `formatBytes` in `lib/utils.ts` |
| error formatting (5×) | `enterpriseError`, `mediaError`, `getErrorMessage`, `wizardError`, `resolveQuestionError` | `lib/api-error.ts` |
| confirm dialogs (3×) | `admin/shared/ConfirmActionDialog.tsx`, `organizations/confirm-action.tsx` (hardcoded EN, closes on error), `RowActions` in `admin-ui.tsx` (hardcoded EN, closes on error) | `components/ui/confirm-dialog.tsx` |
| resource state (2×) | `EnterpriseState`, `TeamState` | `components/ui/resource-state.tsx` |
| drag-drop zone (6×) | `QuestionImportClient`, `BatchChaptersModal`, `CourseCoverInput`, `CompactMediaPicker`, `CourseHomeworkPanel`, `CertificatesCenterView` | `components/ui/file-dropzone.tsx` |
| debounce (hook + 4 hand-rolled) | `MyCoursesView`, `RegistrationCenterView`, `AssessmentsCenterView`, `NotificationsCenterView` | `hooks/useDebouncedValue.ts` |
| date presets (2×) | `HomeworkSettingsStudio.tsx:66-94`, `AssessmentEditDrawer.tsx:46-63` | `lib/date-presets.ts` |

### 1.5 useEffect / composition bugs (verified)
| ID | Location | Defect | Fix task |
|---|---|---|---|
| B1 | `components/learner/NotificationsCenterView.tsx:~136` | `setUnreadCount` (provider state) called inside a `setData` updater | T-10 |
| B2 | `components/courses/LessonLearningSections.tsx:386-396` + `CourseHomeworkPanel.tsx:687-704` | N+1: VideoPlayer already fetched homework; each panel refetches `GET /courses/:id/homework` | T-10 |
| B3 | `components/learner/AssessmentTakerView.tsx:289-303` | `nowMs` (1s tick) in deps of draft-persist effect → `localStorage.setItem` every second | T-11 |
| B4 | `components/learner/CertificatesCenterView.tsx:95-116,192` | dashboard refetched on every page/filter change; PDF blob URL never revoked | T-11 |
| B5 | `components/learner/AssessmentsCenterView.tsx:92-175` | inactive tab fetched on every keystroke; URL parsed in effect + `setTimeout(0)` | T-11 |
| B6 | `app/organizations/[id]/page.tsx:173-186` | whole `data` object in deps → any mutation refetches reports; on error stuck on skeleton forever | T-12, T-24 |
| B7 | `components/learner/NotificationRealtimeProvider.tsx:~279` | `session` object in SSE effect deps (reconnects needlessly); infinite retry on 401/403 | T-12 |
| B8 | `components/learner/LearnerDashboardView.tsx:42-50` | 60s interval at dashboard root re-renders all cards | T-12 |
| B9 | `attendance-qr-modal.tsx:28-44`, `team-attendance-panel.tsx:36-39`, `OfflineSessionsTab.tsx:57-60`, `app/admin/personality/reports/page.tsx:123-126` | pollers ignore `document.hidden`; reload wipes live UI to skeleton/ErrorState (QR disappears every 45s); 1s clock ticks after expiry; focus refetch has no cooldown | T-13, T-26, T-28 |
| B10 | 14 call sites | `window.setTimeout(() => void load(), 0)` hack to dodge `react-hooks/set-state-in-effect`, no AbortController | T-08, T-17+ |
| B11 | `app/admin/layout.tsx:64-66` | `useEffect(()=>setMobileMenuOpen(false),[pathname])`; `components/layout/main-nav.tsx:35-36` shows the effect-free pattern (`openPath === pathname`) | T-12 |

### 1.6 Monoliths (Phase 7, optional)
`components/courses/video-player.tsx` 1813L · `admin/.../HomeworkSettingsStudio.tsx` 1129L · `learner/AssessmentTakerView.tsx` 1088L · `app/organizations/[id]/page.tsx` 992L · `learner/AssessmentsCenterView.tsx` 954L · `courses/CourseHomeworkPanel.tsx` 828L.

## 2. Target Architecture & Contracts

Loading type → mechanism:
| Type | Mechanism |
|---|---|
| Initial data | `PageLoading` / `SectionLoading` / `TableSkeleton` / `CardSkeleton` shaped like real content (no layout shift) |
| Mutation | `ButtonLoading`; disable synchronously via `useRef` lock (0 ms), fixed width, status text ("Saving…") |
| Background (search/filter/page/refetch/poll) | keep previous data, `InlineLoading` (200 ms delayed), `aria-busy`, AbortController + sequence guard, debounced search |
| Critical non-idempotent | `ButtonLoading` + `LoadingOverlay blocking` + no retry + ambiguous-outcome handling |
| Long-running (upload/import/export/bulk/AI) | `ProgressLoading`: real % only when real data exists, else indeterminate |

Lifecycle: idle → pending → success | error | cancelled. Always release in `finally` (except `keepPendingOnSuccess` while navigating). Never one global boolean; never full-page loading for every request; no fake delays; polling/prefetch never shows visible loading.

### 2.1 Contracts (TypeScript signatures; implement exactly, without comments)

`lib/api-error.ts`
```ts
export function isCanceledError(error: unknown): boolean
export type ApiErrorKind = "canceled"|"timeout"|"network"|"unauthorized"|"forbidden"|"not_found"|"conflict"|"validation"|"server"|"unknown"
export function classifyApiError(error: unknown): { kind: ApiErrorKind; status?: number; serverMessage?: string; isUncertainOutcome: boolean }
export function getLocalizedApiError(error: unknown, t: Messages, options?: { fallback?: string; isCriticalNonIdempotent?: boolean }): string
```
`isUncertainOutcome` = kind is `timeout` or `network`. With `isCriticalNonIdempotent` and uncertain → return `t.common.loading.ambiguousOutcome`.

`lib/blob-utils.ts`: `extractFilename(contentDisposition?: string|null, fallback?: string): string` (supports `filename*=UTF-8''`), `downloadBlob(blob: Blob, filename: string): void` (revoke after 1000 ms), `openBlobInNewTab(blob: Blob, revokeAfterMs?: number): void` (default 60000).

`hooks/useBlobUrl.ts`: `useBlobUrl(): { url: string|null; loading: boolean; error: unknown; load(fetcher: (signal: AbortSignal) => Promise<Blob>): Promise<void>; clear(): void }` — aborts previous load, revokes previous URL, cleans up on unmount.

`hooks/useAsyncLifecycle.ts`
```ts
export function useDelayedLoading(active: boolean, delayMs?: number): boolean   // default 200; false immediately when active=false
export function useSafeMutation<A extends unknown[], R>(fn: (...a: A) => Promise<R>, options?: { keepPendingOnSuccess?: boolean }): { status: "idle"|"pending"|"success"|"error"; pending: boolean; error: unknown; run: (...a: A) => Promise<R|undefined>; reset(): void }
export function useKeyedBusy(): { isBusy(key: string): boolean; hasAnyBusy: boolean; runKeyed<R>(key: string, fn: () => Promise<R>): Promise<R|undefined> }
```
`run`/`runKeyed` must lock synchronously via ref before any await; release in `finally`; `keepPendingOnSuccess` leaves pending true after success (caller navigates).

`hooks/usePolling.ts`: `usePolling(callback: () => void, intervalMs: number, options?: { enabled?: boolean; pauseWhenHidden?: boolean /*default true*/; refetchOnFocus?: boolean; focusCooldownMs?: number /*default 15000*/ }): void`

`hooks/useAsyncResource.ts`: `useAsyncResource<T>(fetcher: (signal: AbortSignal) => Promise<T>, deps: readonly unknown[], options?: { enabled?: boolean; keepPreviousData?: boolean; preserveDataOnError?: boolean }): { data: T|null; error: unknown; backgroundError: unknown; loading: boolean; isInitialLoading: boolean; isRefreshing: boolean; status: "idle"|"pending"|"success"|"error"; reload(): void }`. AbortController + monotonic sequence guard; ignore `isCanceledError`; no `setTimeout(0)` tricks.

`hooks/useAdminResource.ts` (extend, keep old keys): options add `preserveDataOnError?: boolean`; returns add `isInitialLoading`, `isRefreshing`, `backgroundError`, `status`. With `keepPreviousData`, data persists across URL change and `reload()`. With `preserveDataOnError`, a failed refetch keeps `data` and sets `backgroundError` instead of wiping.

`hooks/useDebouncedValue.ts`: move `useDebouncedValue(value, delay=300)`; re-export from `useAdminResource.ts` for compatibility.

`components/ui/button.tsx`: add `loading?: boolean`, `loadingText?: React.ReactNode`, `preserveWidth?: boolean`. Rules: when `asChild` is true, pass `children` straight to `Slot` (single child) and ignore loading visuals. Else when `loading`: `disabled`, `aria-busy="true"`, `data-loading="true"`. Zero width shift: if `preserveWidth` or size is `icon`/`icon-sm`, render `inline-grid place-items-center` with original children `invisible` in `[grid-area:1/1]` and `<Spinner size="sm"/>` in `[grid-area:1/1]`; otherwise render Spinner + `loadingText ?? children`. Export `ButtonLoading` (thin alias requiring `loading`).

`components/ui/spinner.tsx`: `size?: "xs"|"sm"|"md"|"lg"` → `size-3|size-3.5|size-4|size-6`. With `label`, wrap in `<span role="status" aria-live="polite" class="inline-flex items-center">` + `sr-only` label; without, bare `Loader2 aria-hidden`.

`components/ui/progress.tsx`: `indeterminate?: boolean` → omit `aria-valuenow`/`aria-valuetext`, fill uses `.animate-progress-indeterminate`.

`app/globals.css`: add `@keyframes progress-indeterminate` (translateX) + `.animate-progress-indeterminate`; inside `@media (prefers-reduced-motion: reduce)` give it a static, clearly visible fill (full width, striped/tinted) so it does not look like 0%.

`components/ui/loading.tsx` (`"use client"`), exports:
- re-exports `Spinner`, `Skeleton`, `LoadingRegion`, `ButtonLoading`
- `PageLoading({variant?: "catalog"|"detail"|"dashboard"|"table"|"form"; label?; className?})`
- `SectionLoading({variant?: "cards"|"list"|"form"|"stats"|"detail"|"media"; count?; label?; className?})`
- `InlineLoading({active?; label?; delayMs?=200; size?: "xs"|"sm"|"md"; className?})` (uses `useDelayedLoading`, `role=status aria-live=polite`, default label `t.common.loading.refreshing`)
- `LoadingOverlay({open; scope?: "section"|"fullscreen"; blocking?; label?; description?; delayMs?; className?})` (blocking: `delayMs` 0, `aria-live=assertive`, blocks pointer events, default description `t.common.loading.doNotClose`)
- `TableSkeleton({columns?; rows?; showHeader?; label?; className?})` (match `TableSurface`: header `h-11`, row vertical padding ≈ `py-3`)
- `CardSkeleton({count?; variant?: "course"|"stat"|"compact"|"detail"; columns?: 1|2|3|4; label?; className?})`
- `ProgressLoading({value?: number|null; indeterminate?; current?; total?; label?; detail?; className?})` — show percent only if `value` is a finite number or `total > 0` (`current/total`); else `<Progress indeterminate/>`.
Default labels come from `t.common.loading.*`. `admin-ui.tsx` re-exports `TableSkeleton` (same signature superset) so existing imports keep working.

`components/ui/error-state.tsx`: defaults from `useLocale()` (`errorTitle`, `errorFallback`, `retry`); add `retrying?: boolean` → retry button `loading`.
`components/ui/pagination-bar.tsx`: add `disabled?: boolean`.

`components/ui/resource-state.tsx`: props `{ loading; isRefreshing?; error; empty?; retry?; retrying?; skeleton?; skeletonVariant?: "table"|"cards"|"form"|"detail"|"list"; columns?; errorTitle?; errorMessage?; emptyTitle?; emptyDescription?; emptyAction?; className?; children }`. Order: initial loading → skeleton; error (and no data) → `ErrorState` with real message; `isRefreshing` → render children + `InlineLoading` + `aria-busy` + slight opacity; empty only when not loading/refreshing/error. Never show EmptyState while loading.

`components/ui/confirm-dialog.tsx`: controlled (`open`,`onOpenChange`) or uncontrolled via `trigger`; ref lock + `ButtonLoading`; keeps dialog open if `onConfirm` throws; blocks close while pending; all text via props/i18n. `admin/shared/ConfirmActionDialog.tsx` becomes a thin wrapper (61 usages must keep working).

`components/ui/file-dropzone.tsx`: props `{ accept?; maxBytes?; disabled?; uploading?; uploadProgress?: number|null; onFileSelect(file: File): void; onReject?(reason): void; children?; className? }` with i18n labels passed in.

API layer (`lib/api.ts`, `lib/attendance.ts`, `lib/team-center.ts`, `lib/auth.ts`):
- `retryRequest` must not retry `isCanceledError` or 4xx; accept `signal`.
- Add optional trailing `signal?: AbortSignal` to all `fetch*`/`check*`/`get*` reads and blob fetchers in `api.ts`, `attendance.ts`, `team-center.ts`.
- Add `onUploadProgress?: (percent: number) => void` to `uploadExternalCertificate`, `submitCourseHomework`, `saveProctorSignature`, `submitAttendance`; call only when `event.total > 0`: `Math.round(event.loaded*100/event.total)`.
- `lib/auth.ts:39`: add `timeout: 15_000` to the login `axios.post`.
- Do not count the SSE stream or background polling as visible loading.

### 2.2 i18n: add `common.loading` (types.ts near L1031 + 3 locales)
Keys: `default, page, section, refreshing, saving, submitting, processing, confirming, deleting, uploading, downloading, exporting, importing, signingOut, starting, doNotClose, timeoutError, networkError, ambiguousOutcome, errorTitle, errorFallback, retry, progressPercent(percent:number), progressCount(done:number,total:number)`.

| key | vi | zh-TW | en |
|---|---|---|---|
| default | Đang tải dữ liệu... | 正在載入資料... | Loading... |
| page | Đang tải trang... | 正在載入頁面... | Loading page... |
| section | Đang tải nội dung... | 正在載入內容... | Loading content... |
| refreshing | Đang cập nhật... | 正在更新... | Updating... |
| saving | Đang lưu... | 正在儲存... | Saving... |
| submitting | Đang gửi... | 正在提交... | Submitting... |
| processing | Đang xử lý... | 正在處理... | Processing... |
| confirming | Đang xác nhận... | 正在確認... | Confirming... |
| deleting | Đang xóa... | 正在刪除... | Deleting... |
| uploading | Đang tải lên... | 正在上傳... | Uploading... |
| downloading | Đang tải xuống... | 正在下載... | Downloading... |
| exporting | Đang xuất dữ liệu... | 正在匯出資料... | Exporting... |
| importing | Đang nhập dữ liệu... | 正在匯入資料... | Importing... |
| signingOut | Đang đăng xuất... | 正在登出... | Signing out... |
| starting | Đang khởi tạo... | 正在啟動... | Starting... |
| doNotClose | Vui lòng không đóng hoặc tải lại trang trong khi hệ thống đang xử lý. | 系統處理期間，請勿關閉或重新整理頁面。 | Please do not close or refresh this page while processing. |
| timeoutError | Yêu cầu quá thời gian chờ. Vui lòng thử lại. | 請求逾時，請再試一次。 | Request timed out. Please try again. |
| networkError | Không thể kết nối đến máy chủ. Vui lòng kiểm tra mạng và thử lại. | 無法連線至伺服器，請檢查網路後再試。 | Unable to reach the server. Check your connection and try again. |
| ambiguousOutcome | Không xác định được kết quả xử lý do mất kết nối hoặc quá thời gian chờ. Hãy kiểm tra trạng thái hiện tại trước khi gửi lại. | 因連線中斷或逾時而無法確認處理結果。請先確認目前狀態，再決定是否重新提交。 | The outcome could not be confirmed due to a timeout or connection issue. Check the current status before trying again. |
| errorTitle | Không thể tải dữ liệu | 無法載入資料 | Something went wrong |
| errorFallback | Đã xảy ra lỗi khi tải nội dung. Vui lòng kiểm tra kết nối và thử lại. | 載入內容時發生錯誤，請檢查連線後再試。 | We couldn't load this content. Check your connection and try again. |
| retry | Thử lại | 重試 | Try again |
| progressPercent | `${p}%` | `${p}%` | `${p}%` |
| progressCount | `Đã xử lý ${done}/${total}` | `已處理 ${done}/${total}` | `Processed ${done} of ${total}` |

## 3. Task Specs

Execution order override: run T-04 (i18n keys) BEFORE T-03, because T-03 references `t.common.loading.*`. Also run T-08 (hooks) BEFORE T-06, because `InlineLoading` uses `useDelayedLoading`. Order for Phases 0-1: T-01, T-02, T-04, T-03, T-05, T-08, T-06, T-07, T-09.

Format: ID · files · steps · acceptance. "Verify TS" = `Set-Location frontend; npx tsc --noEmit`.

### Phase 0 — Cleanup & shared utilities
**T-01** Delete dead code (§1.3). Re-verify zero importers first. Remove `userRoles`, `console.log`, `/health` probe. Accept: Verify TS clean.
**T-02** Create `lib/blob-utils.ts`, `hooks/useBlobUrl.ts`; add `formatBytes` to `lib/utils.ts`; make `admin-media.ts` (`formatMediaSize`), `admin-enterprise.ts` (`downloadCsv`), `team-center.ts` (`exportTeamReportCsv`), `api.ts` (`downloadCourseHomeworkFile`) use them. Other call sites are migrated in their feature tasks. Accept: Verify TS clean.
**T-03** Create `lib/api-error.ts`, `lib/date-presets.ts` (move `toLocalDateTimeInput`, `buildOpenPreset`; update both importers), `hooks/useDebouncedValue.ts` (re-export from `useAdminResource.ts`). Update `enterpriseError` to map timeout → `t.common.loading.timeoutError`, network → `networkError` (before generic `failed`). Make `admin-ui.tsx` `getErrorMessage` delegate to `classifyApiError`/i18n (no hardcoded EN) — its callers (`audit-logs`, `lessons`) must supply `t`; adjust signatures accordingly. Accept: Verify TS clean.

### Phase 1 — Core system
**T-04** i18n `common.loading` per §2.2 in `types.ts` + 3 locales. Accept: Verify TS clean (all 3 locales complete).
**T-05** CSS per §2.1. Accept: indeterminate bar visibly distinct in both themes and under reduced motion.
**T-06** Update `spinner.tsx`, `progress.tsx`, `button.tsx`, `error-state.tsx`, `pagination-bar.tsx`; keep `skeleton.tsx` server-safe (only add visuals if needed, no hooks/i18n); create `loading.tsx`. Accept: existing `Button asChild` usages (DialogTrigger, DropdownMenuTrigger, AlertDialogTrigger, Link) still compile and render one child; Verify TS clean.
**T-07** Create `resource-state.tsx`, `confirm-dialog.tsx`, `file-dropzone.tsx`; rewire `EnterpriseState` (`EnterpriseUI.tsx`) and `ConfirmActionDialog` to delegate; replace `organizations/confirm-action.tsx` internals with `ConfirmDialog` (fix hardcoded "Keep as is" via i18n) and `RowActions` in `admin-ui.tsx` likewise. Accept: all 61 `ConfirmActionDialog` usages unchanged at call sites; Verify TS clean.
**T-08** Create `useAsyncLifecycle.ts`, `usePolling.ts`, `useAsyncResource.ts`; extend `useAdminResource.ts` per §2.1. Accept: old return keys intact; Verify TS clean.
**T-09** API layer changes per §2.1. Accept: existing callers compile (new params optional); Verify TS clean.
Checkpoint after T-09: `pnpm --filter lets-learn-web-frontend lint` + Verify TS.

### Phase 2 — useEffect bug fixes
**T-10** (B1, B2) `NotificationsCenterView.tsx`: compute next unread count outside the `setData` updater, call `setUnreadCount` after. `video-player.tsx` → `LessonLearningSections.tsx` (`ChapterHomeworkSection`) → `CourseHomeworkPanel.tsx`: add optional `initialData` prop (the already-fetched homework response); when provided, skip fetching; standalone usage still fetches (with AbortController). Accept: opening a lesson with N assignments issues 1 homework request.
**T-11** (B3–B5) `AssessmentTakerView.tsx`: remove `nowMs` from the draft effect deps; stamp `updatedAt` at write time using the existing server-offset ref. `CertificatesCenterView.tsx`: fetch dashboard once on mount and after external-cert create/delete; certificates list effect independent; open PDFs with `openBlobInNewTab`. `AssessmentsCenterView.tsx`: fetch only the active tab on filter/search/page change; load the other tab's count once (and after drawer-close mutations); derive initial tab from `useSearchParams`/lazy init instead of effect+timeout. Accept: no per-second storage writes; no inactive-tab request per keystroke.
**T-12** (B6–B8, B11) `NotificationRealtimeProvider.tsx`: depend on `accessToken` string; stop retry on 401/403. `LearnerDashboardView.tsx`: extract `LiveGreetingClock` (own interval, paused when hidden). `organizations/[id]/page.tsx`: `const hasReports = Boolean(data?.org.modules.includes('reports'))` as dep instead of `data`. `app/admin/layout.tsx`: replace effect with derived `openPath === pathname`. Accept: Verify TS + lint clean.
**T-13** (B9) Convert pollers to `usePolling` with `pauseWhenHidden`: `attendance-qr-modal.tsx` (45s reload; stop the 1s clock when expired), `team-attendance-panel.tsx` (30s), `OfflineSessionsTab.tsx` (30s), `personality/reports/page.tsx` (`refetchOnFocus`, 15s cooldown). Resource flags (`keepPreviousData`, `preserveDataOnError`) are applied in T-26/T-28.

### Phase 3 — Shell & auth
**T-14** Create `app/courses/[id]/loading.tsx` (server component; hero + curriculum + sidebar skeleton). `main-nav.tsx`: wrap desktop skeleton in `LoadingRegion`, add loading branch to mobile drawer (no Sign-in flash), Sign Out → `useSafeMutation(..., {keepPendingOnSuccess:true})` + `ButtonLoading` (`signingOut`). `hero-section.tsx`: render guest CTA only if `!isLoading && !user`. `featured-courses.tsx`: `useAsyncResource` + `CardSkeleton`, `ErrorState retrying`.
**T-15** `sign-in-form.tsx`, `sign-up-form.tsx`: `useSafeMutation(..., {keepPendingOnSuccess:true})` (button stays locked through redirect; released only on error), `ButtonLoading`, inputs preserved on error, errors via `getLocalizedApiError`. `personality-invitation.tsx`: abort check request on unmount; per-action loading (`later`|`decline`); block dialog close while busy.
**T-16** Review `app/loading.tsx` (keep server-safe) and `app/error.tsx` (localized, retry feedback if cheap).

### Phase 4 — Learner flows
**T-17** `RegistrationCenterView`, `MyCoursesView`, `AssessmentsCenterView`, `CertificatesCenterView`, `NotificationsCenterView`: `useDebouncedValue` + `useAsyncResource` (`keepPreviousData`); first load → `CardSkeleton`/`SectionLoading`; refetch → keep data + `InlineLoading` + `aria-busy`; EmptyState only when not loading; on refetch error render `ErrorState` below the toolbar (toolbar/search stay mounted). `CertificatesCenterView`: upload uses `onUploadProgress` + `ProgressLoading` (indeterminate until progress), dialog cannot close while submitting, sync submit guard, per-card `useKeyedBusy` for view/delete. `NotificationsCenterView`: add `try/catch/finally` + `toast.error(getLocalizedApiError(...))` to mark-read and mark-all; per-row `useKeyedBusy`.
**T-18** Assessment taker (`AssessmentTakerView.tsx`, `assessment/AssessmentLobby.tsx`, `AssessmentResultView.tsx`, `ExamNavigator.tsx`, `SubmitConfirmDialog.tsx`): add React `starting` state alongside `startingRef`; `ButtonLoading` on Start and Retake. Submit: do NOT close the confirm dialog before `await submitLearnerAssessment` resolves; show `LoadingOverlay scope="fullscreen" blocking`; `ButtonLoading` on header, navigator, dialog confirm. Untimed submit timeout/no-response → `ambiguousOutcome`, answers preserved, no retry. AbortController for `load()` and attempt review.
**T-19** `course-detail-content.tsx`: AbortController; if `checkEnrollmentStatus` fails show error + retry (not silent "Enroll"); sync guard + `ButtonLoading` on enroll. `video-player.tsx`: AbortController; `redirecting` state so "Lesson not found" never flashes; `ButtonLoading` on Next/Finish; reset `autoCompletedRef.current=false` in the `markAsCompleted` catch. `LessonMedia.tsx`: `SectionLoading variant="media"` while YouTube API not ready. `certificate.tsx`: AbortController; `redirecting` state; await `canvas.toBlob` via promise; cleanup injected `<style>`/class in `finally`; use `downloadBlob`.
**T-20** `CourseHomeworkPanel.tsx`: `ButtonLoading` + real upload `ProgressLoading` + sync guard on submit; `useKeyedBusy` for every download button; `useBlobUrl` for PDF preview; wrap skeleton in `LoadingRegion`; replace `Loader2` with `Spinner`. `CourseReviewDialog.tsx`, `CourseSurveyDialog.tsx`: block close and disable fields while submitting; `ButtonLoading`. `ProgramDetailView.tsx`: skeleton only when no data yet; post-enroll refresh uses `InlineLoading`; sync guard + `ButtonLoading`. `LearnerOfflineSessions.tsx`: `keepPreviousData` + `InlineLoading`; per-session `useKeyedBusy` + `ButtonLoading`. `useLearnerDashboard.ts`: AbortController on both requests; do not swallow the programs error silently as an empty state.
**T-21** `app/profile/page.tsx`: AbortController for enrollments; placeholder skeleton for the personality column (no layout shift). `profile-account.tsx`: `ButtonLoading` (save, change password). `profile-personality.tsx`: `LoadingRegion` around skeletons; history `keepPreviousData` + `InlineLoading`, disable pager while loading, retry button on error; `Spinner size="xs"` beside consent switch while working; `update()` must rethrow so `ConfirmActionDialog` stays open and `setPage(0)` does not run on failed erase.
**T-22** `attendance/scan/page.tsx`: `<Suspense fallback={<PageLoading variant="detail"/>}>`; layout-matched skeleton; sync guard + `ButtonLoading` + signature upload `ProgressLoading`; surface real server error via `getLocalizedApiError`. `personality/page.tsx`: AbortController; separate `starting` state + `ButtonLoading` on Start (no full-page skeleton); submit → `LoadingOverlay blocking` + `keepPendingOnSuccess` through `router.replace`, inline error/toast on failure (do not replace the quiz with ErrorState); handle `answerChanged` conflict by retrying with refreshed revision. `personality/results/[id]/page.tsx`: render Empty/Error instead of `null`.

### Phase 5 — Organizations & Team Center
**T-23** `organizations/page.tsx`: pass `signal` to `organizationRequest`; sync guard + `ButtonLoading`; disable inputs while creating. `organizations/join/page.tsx`: `useSafeMutation(...,{keepPendingOnSuccess:true})` + `LoadingOverlay blocking` + `getLocalizedApiError(...,{isCriticalNonIdempotent:true})`. `organizations/[id]/certificates/[certificateId]/page.tsx`: AbortController; clear stale data on param change; no endless skeleton when token missing.
**T-24** `organizations/[id]/page.tsx`: reports tab gets its own `reportLoading`/`reportError`; keep previous report while refiltering (`InlineLoading`); `ErrorState` with retry on failure; `exportCsv` with AbortController, 30s timeout, `ButtonLoading`, `downloadBlob`; replace the single page-level `busy` with scoped state (`useKeyedBusy` for per-course enroll and per-notice read; separate flags for assign, coach, export); AI coach shows `ProgressLoading indeterminate` and disables its textarea; handle authenticated-but-no-token. `confirm-action.tsx` → `ConfirmDialog`. `people-panel.tsx`: separate flags for invite / department / team and per-row `useKeyedBusy`; Cancel disabled while saving team. `learner-training.tsx`: separate `completingLesson` (keyed) and `submittingQuiz` (`ButtonLoading` + blocking overlay; show error near the submit button). `course-editor.tsx`, `settings-panel.tsx`: `useSafeMutation` + `ButtonLoading`; lock inputs while saving.
**T-25** `use-team-resource.ts`: AbortController + sequence guard + `keepPreviousData` default; return `isInitialLoading`/`isRefreshing`. `team-shared.tsx`: `TeamState` delegates to `ResourceState`, shows real error via `getLocalizedApiError`; `TeamExport` → `ButtonLoading` (`exporting`) + sync guard. Panels (`team-center/page.tsx`, `team-dashboard-panel`, `team-repeat-views-tab`, `team-satisfaction-tab`, `team-certificates-panel`): pass `TableSkeleton`, `isRefreshing`; pager and table stay mounted during refetch; Refresh button spins; handle authenticated-without-token (no blank `<main>`). `team-certificate-dialog.tsx`: track `"approve"|"reject"` active action, `ButtonLoading` on the active button, specific errors (409/403).
**T-26** `attendance-qr-modal.tsx`: `useAdminResource(url,{keepPreviousData:true,preserveDataOnError:true})`; skeleton only on `isInitialLoading`; QR never unmounts during poll. `team-attendance-panel.tsx` + `attendance/attendance-session-card.tsx`: same flags; poll error → non-blocking toast; per-session `busySessionId`+`busyAction` → `ButtonLoading` on the exact button; block `ConfirmActionDialog` close while busy. `attendance-roster-modal.tsx`: `keepPreviousData`, `InlineLoading`, Refresh disabled+spinning while refreshing, footer Close disabled while `busy`, `ButtonLoading` + sync guard on manual update/cancel. `attendance-signature-modal.tsx`: `useBlobUrl` + `SectionLoading` + inline `ErrorState` retry for GET; `ButtonLoading` + upload `ProgressLoading` for POST.

### Phase 6 — Admin
**T-27** Shared: `admin-ui.tsx` (`RowActions` → `ConfirmDialog`, re-export `TableSkeleton`), `EnterpriseUI.tsx` (`EnterpriseState` delegates to `ResourceState`, new props `isRefreshing`, `skeleton`, `skeletonVariant`, `columns`), `ConfirmActionDialog.tsx`, `CsvImportModal.tsx` (sync guard, `ButtonLoading`, upload `ProgressLoading`, `doNotClose` notice), `AdminRichTextEditor.tsx` (sync `uploadingRef` guard, upload progress, `Spinner` instead of `Loader2`), `courses/builder/BuilderUI.tsx` (`FormActions` → `ButtonLoading`; `OptionsState` → compact `SectionLoading`), `overview/OverviewPrimitives.tsx` (`ExportButton` → `ButtonLoading` `exporting`).
**T-28** `OfflineSessionsTab.tsx` (+`OfflineSessionCard`, `OfflineSessionAssignModal`): `keepPreviousData`+`preserveDataOnError`, per-action `ButtonLoading`. `personality/reports/page.tsx`: `keepPreviousData`+`preserveDataOnError`+`InlineLoading`. `audit-logs/page.tsx`: AbortController+sequence guard, `Suspense fallback={<PageLoading variant="table"/>}`, keep rows while refetching, Refresh/Export `ButtonLoading`, `downloadBlob`. `lessons/page.tsx`: AbortController, `coursesLoading` so wrong "create a course first" CTA never shows, rethrow on delete failure. `CourseSettingsFields.tsx`: skeleton while templates load (no fake "no templates" hint). `LearningReportsPanel.tsx`: skeleton instead of text `<Input>`→`<Select>` swap; pass `isRefreshing`. `AttendanceSheetPreview.tsx`: AbortController on close + `ProgressLoading current/total` for signature batches.
**T-29** `announcements/page.tsx` (keyed busy on duplicate), `ProgramsTab.tsx` (pin/duplicate keyed busy), `HomeworkSettingsStudio.tsx` (keyed busy for attachment delete/download, upload sync guard + progress, save/archive `ButtonLoading`), `HomeworkSubmissionsPanel.tsx` (export CSV / bulk ZIP guard + `ButtonLoading`), `HomeworkReviewDrawer.tsx` (download `ButtonLoading`; per-decision loading; `useBlobUrl`+`SectionLoading`+error fallback for PDF; `Spinner` not `Loader2`), `personality/questions/excel-import.tsx` (template download `ButtonLoading`; preview/commit progress), `personality/assessments/page.tsx` + `AssessmentDraftDialog.tsx` (keyed busy for preview/edit/publish/duplicate; `keepPreviousData`; no plain-text loading), `AssessmentsLinkTab.tsx` (disable reorder while `busyKey`; guard `toggleRequired`), `AssessmentDrawerTabs.tsx` (`DrawerCourseLinksTab`: separate `adding` and keyed `removing`).
**T-30** `MediaBrowser.tsx` (`keepPreviousData`, `ProgressLoading` replacing raw `<progress>`, Refresh spinner, sync guards on upload/paste), `CourseCoverInput.tsx` + `CompactMediaPicker.tsx` (upload progress + overlay), `QuestionImportClient.tsx` + `BatchChaptersModal.tsx` (block drop while busy, disable controls, upload progress, `downloadBlob`/`extractFilename`, no `Loader2`), `AiCourseWizard.tsx` + `WizardBanners.tsx` + `AiQuestionGeneratorTab.tsx` (sync guards on every AI step; `ProgressLoading indeterminate`; `finalize` → `LoadingOverlay blocking` + ambiguous-outcome handling; status-check `InlineLoading`), `QuestionBankTab.tsx` + `BulkQuestionTagsModal.tsx` (real `current/total` progress for sequential bulk loops; call `reload()`/`onSaved()` even on mid-loop failure; no `Loader2`).
**T-31** Enable `keepPreviousData:true` and pass `isRefreshing` (so counters/pagers don't flash to 0 and tables don't blank) in: `app/admin/page.tsx`, `CourseListTab.tsx`, `users/page.tsx` (+export guard/`ButtonLoading`), `tags/page.tsx`, `email-logs/page.tsx` (+Refresh spin, per-row retry `ButtonLoading`), `org-units/page.tsx` (+`if (busy) return` in reorder; surface failure of the full-list request), `CertificateApprovalsPanel.tsx` (+sync guard), `AssessmentsTab.tsx`, `EnrollmentRequestsTab.tsx`, `AssessmentQuestionsPicker.tsx`, `personality/questions/page.tsx` (+guards), `CourseAssignmentsTab.tsx`, `CourseReviewsTab.tsx`, `CourseSurveyTab.tsx`, `users/[id]/page.tsx` (reload after save must not blank the form).
**T-32** Replace misused `TableSkeleton` with matching `skeletonVariant` (`form`/`cards`/`detail`/`list`) in: `notification-settings/page.tsx`, `settings/page.tsx`, `roles/[id]/page.tsx`, `users/[id]/page.tsx`, `personality/settings/page.tsx`, `CreateAccountModal.tsx`, `AssessmentEditDrawer.tsx`, `ProgramForm.tsx`, `courses/[id]/page.tsx`, `CertificateTemplatesPanel.tsx`, `ApprovalCertificatePreview.tsx`, `OrgUnitMembers.tsx`, `AnnouncementTargetsPicker.tsx`.
**T-33** Sync guard + `ButtonLoading` (+ disable inputs where noted) in: `AnnouncementModal`, `OrgUnitModal`, `TransferEmployeeModal`, `RoleEditor`, `TagModal`, `UserProfileEditor`, `CreateAccountModal`, `FolderModal`, `TemplateActions`, `CertificateStudio`, `SurveyEditor`, `DrawerAttemptsTab`, `AssessmentAssignmentsTab` (lock inputs and sidebar switching while busy), `QuestionFormModal`, `courses/new/page.tsx`, `LearnerOrderModal` and `ProgramLearnerOrderModal` (block dialog close and Cancel while busy), `AssignmentForm` (lock inputs while busy), `ChapterEditor`, `ProgramCoursesPicker` (AbortController).

### Phase 7 — Optional (only on explicit request)
**T-34** Split `video-player.tsx` → `hooks/useCourseLessonPlayer.ts`, `LessonTopBar`, `LessonCurriculumSidebar`, `LessonContentTabs`, `LeaveLessonConfirmDialog`. **T-35** Split `HomeworkSettingsStudio.tsx` and `CourseHomeworkPanel.tsx` (use `FileDropzone`). **T-36** Split `AssessmentTakerView.tsx` (`useExamSession`), `organizations/[id]/page.tsx` (per-tab components), `AssessmentsCenterView.tsx` (tab panels + `HomeworkDetailSheet`). Behavior must be unchanged.

### Phase 8 — Docs & verification
**T-37** Update `docs/PROJECT_OVERVIEW.md` (shared loading system, hooks, cancellation/idempotency conventions, QA checklist rows) and affected flows: `FL-01-auth`, `FL-02-catalog`, `FL-06-lesson`, `FL-07-homework`, `FL-08-assessment`, `FL-13-notifications`, `FL-22-org-training`, `FL-23-team`, `FL-25-attendance`, `FL-26-ai`, `FL-29-personality-assessment`. For each fixed bug: repro condition, correct behavior, regression case. Link back to the overview. Cross-check descriptions against code.
**T-38** Run and record: `node -v; pnpm -v; Get-Content .nvmrc` · `pnpm --filter lets-learn-web-frontend lint` · `Set-Location frontend; npx tsc --noEmit; Set-Location ..` · `pnpm --filter lets-learn-web-frontend build`. Static checks with `Select-String`: no `Loader2` outside `components/ui/spinner.tsx`; no `setTimeout(() => void load(), 0)` in migrated files; no hardcoded loading strings. Final report (9 items): audited modules/flows; total API/async call sites (use verified counts: ~365 across 363 files audited — recount if code changed); locations improved + loading type; files created/modified/deleted; bugs/risks found; not implemented + reason; lint/tsc/build/test results; unverified gaps (browser/slow-network/live-DB runs are "chưa kiểm chứng" unless actually run).

## 4. Progress Checklist
- [x] P0/P1 (run in this order): T-01 T-02 T-04 T-03 T-05 T-08 T-06 T-07 T-09
- [x] P2: T-10 T-11 T-12 T-13
- [x] P3: T-14 T-15 T-16
- [x] P4: T-17 T-18 T-19 T-20 T-21 T-22
- [x] P5: T-23 T-24 T-25 T-26
- [x] P6: T-27 T-28 T-29 T-30 T-31 T-32 T-33
- [ ] P7 (optional): T-34 T-35 T-36
- [x] P8: T-37 T-38

## 5. Handoff Prompts

Use one prompt per fresh AI session. Each starts with the same preamble.

### Preamble (prepend to every prompt)
```
Repo: d:\HUIYI\lets-learn-lms. Windows PowerShell 5.1: chain with ';' (no &&, ||, grep, head, tail).
First read: AGENTS.md (repo root) and docs/superpowers/plans/2026-12-11-global-loading-and-refactor-plan.md (sections 0-3 in full).
Obey section 0 Hard Rules. Re-check the actual files before editing (line numbers in the plan may have drifted). Ground every change in real code; do not guess APIs or files.
Do not commit unless asked. After the batch, run the verify commands listed, then report: files created/modified/deleted, commands run with real pass/fail, and anything unverified ("chưa kiểm chứng").
```

### Prompt B1 — Phase 0 + 1 (T-01 … T-09)
```
Execute tasks in this order: T-01, T-02, T-04, T-03, T-05, T-08, T-06, T-07, T-09. After T-09 run: pnpm --filter lets-learn-web-frontend lint; Set-Location frontend; npx tsc --noEmit
Stop and report if a task contradicts the real code.
```

### Prompt B2 — Phase 2 + 3 (T-10 … T-16)
```
Precondition: T-01..T-09 are done (verify the files/hooks/components exist; if not, stop and say which are missing).
Execute T-10 through T-16. Verify: pnpm --filter lets-learn-web-frontend lint; Set-Location frontend; npx tsc --noEmit
```

### Prompt B3 — Phase 4 (T-17 … T-22)
```
Precondition: Phases 0-1 done. Execute T-17 through T-22. Add any missing i18n keys to types.ts and all three locales. Verify: lint + tsc as in B2.
```

### Prompt B4 — Phase 5 (T-23 … T-26)
```
Precondition: Phases 0-1 done. Execute T-23 through T-26. Verify: lint + tsc as in B2.
```

### Prompt B5 — Phase 6 (T-27 … T-33)
```
Precondition: Phases 0-1 done (ResourceState, ConfirmDialog, useKeyedBusy, ProgressLoading, keepPreviousData/preserveDataOnError available). Execute T-27 through T-33.
Verify: pnpm --filter lets-learn-web-frontend lint; Set-Location frontend; npx tsc --noEmit; Set-Location ..; pnpm --filter lets-learn-web-frontend build
```

### Prompt B6 — Phase 7, optional (T-34 … T-36)
```
Precondition: Phases 0-6 and 8 green. Execute T-34 through T-36 as pure refactors (identical behavior, UI, i18n, loading behavior). Verify with lint + tsc + build.
```

### Prompt B7 — Phase 8 (T-37 … T-38)
```
Execute T-37 then T-38. Docs must match the code actually changed (inspect it). Produce the 9-item final report with real numbers and real command results only.
```

### Prompt A — everything (skip Phase 7)
```
Execute T-01 through T-33, then T-37 and T-38, in order. Run "Set-Location frontend; npx tsc --noEmit" after phases 1, 2, 4, 5 and 6. Finish with the full T-38 verification and the 9-item report.
```
