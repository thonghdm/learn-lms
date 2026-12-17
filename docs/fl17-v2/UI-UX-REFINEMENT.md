# FL-17 V2 — Business-Oriented UI/UX Refinement & Pagination Fix

**Branch:** `fix/fl-17-v2-business-ux-refinement`  
**Baseline Commit:** `e8ecca19c7abf80fae2f293f64c097b9ee8951c9` (`feat/fl-17-v2-edit-smart-revoke`)  
**Runtime Verified:** Node `v24.24.0` (matches `.nvmrc` `24`), `pnpm 10.28.2`, disposable PostgreSQL 16 (`postgres:16-alpine` on `127.0.0.1:55499`, isolated schemas via `backend/test/postgres-test-db.ts`)

---

## 1. Root Cause Analysis

### 1.1 Pagination Defect (`Mỗi trang 1 · Hiển thị 7–7 trên 10 bản ghi`, Page 7 active)

- **Root cause:** In `backend/src/admin/courses/course-builder.helpers.ts:61`, the shared helper signature is:
  `pagination(page = 1, pageSize = 10, total = 0)`
- In `backend/src/admin/assignments/assignment-preview.service.ts` (`listPreviewItems`, lines `336` and `410`), the method called:
  - `pagination(0, page, pageSize)` (empty search branch)
  - `pagination(total, page, pageSize)` (main branch)
- When `total = 7`, `page = 1`, `pageSize = 10`, `pagination(7, 1, 10)` returned `{ page: 7, pageSize: 1, total: 10, totalPages: 10 }` while the Prisma query itself used `skip: 0, take: 10` and returned all 7 rows.
- **Secondary frontend hardening:** `AssignmentPreviewPanel.tsx` did not clamp `page` when `totalPages` shrank after data refresh, and `EnterprisePagination` used a generic `"bản ghi"` label instead of `"ghi danh"`.

### 1.2 Summary Counter Consistency (`Bảo vệ LEGACY_UNKNOWN: 0` vs Table Rows Showing Legacy Protection)

- **Investigation:** In `backend/src/admin/assignments/assignment-preview.service.ts` (lines `1554–1631`):
  - `summary.pairs.protectedByLegacyUnknown` (and `protectedByOtherValidSource`, `protectedByLearning`) intentionally count **only** pairs where `isLosingRuleGrant === true && enrollment?.status === 'ACTIVE'` (enrollments losing access from the current rule and protected from revocation).
  - `summary.protectionBreakdown` counts **all** affected pairs having a `primaryProtectionCategory` (counted once per pair by `PROTECTION_PRECEDENCE`, with no double-counting), including `DEADLINE_CHANGE` or `UNCHANGED` pairs that are **not** losing the rule grant.
- **Resolution:** Preserved the authoritative backend calculation semantics without altering business contracts. Refined the UI (`Section C — Bảo vệ quyền học tập`) to:
  - Clearly label revocation-scope protection counts (`protectionRevokeScopeNote`).
  - Display non-zero `summary.protectionBreakdown` badges with `protectionAllAffectedNote` so operators see historical/learning factors across all affected enrollments without double-counting or contradiction.
  - Use progressive disclosure (`Xem tất cả hạng mục bảo vệ` / `Thu gọn hạng mục bằng 0`) to avoid clutter from zero-valued metrics, and show `noRevocableHint` when `potentiallyRevocable === 0` without claiming execution is guaranteed to have zero revocations.

---

## 2. Actual Changes

### Backend
- `backend/src/admin/assignments/assignment-preview.service.ts`:
  - Fixed `pagination(0, page, pageSize)` -> `pagination(page, pageSize, 0)` and `pagination(total, page, pageSize)` -> `pagination(page, pageSize, total)`.
  - Aligned fallback `pageSize` default from `20` to `10` to match `PageQueryDto`.
- `backend/test/fl17-v2-phase05b.e2e-spec.ts`:
  - Added regression assertions verifying `GET /admin/assignment-previews/:previewId/items?page=1&pageSize=10` (`{ page: 1, pageSize: 10, total: 24, totalPages: 3 }`) and empty search pagination (`{ page: 2, pageSize: 10, total: 0, totalPages: 1 }`).

### Frontend & Localization
- `frontend/lib/i18n/types.ts`, `frontend/lib/i18n/locales/vi.ts`, `frontend/lib/i18n/locales/en.ts`, `frontend/lib/i18n/locales/zh-TW.ts`:
  - Standardized all FL-17 preview, confirmation, execution status, filter, table column, deadline direction, and `EnrollmentsTab` copy across `vi`, `en`, and `zh-TW` with zero raw enum names.
- `frontend/components/admin/shared/EnterpriseUI.tsx`:
  - Added optional `summaryFormatter` prop to `EnterprisePagination` so `AssignmentPreviewPanel` renders `"Hiển thị 1–7 trên 7 ghi danh"` (and localized equivalents).
- `frontend/components/admin/courses/AssignmentPreviewPanel.tsx`:
  - Redesigned summary into **Section A (Training Audience)** with before/after comparison, **Section B (Affected Enrollments)** with employee-vs-enrollment helper explanation, and **Section C (Learning Access Protection)** with progressive disclosure and `protectionBreakdown` clarification.
  - Updated validation/refresh buttons (`Kiểm tra thay đổi mới`, `Cập nhật bản xem trước`), responsive search & outcome filter (`w-full sm:w-72`), table columns, multi-reason protection display, neutral `"—"` instead of `"Chưa chọn"`, deadline direction badges (`Gia hạn` / `Rút ngắn` / `Thêm hạn mới` / `Gỡ bỏ hạn`) with before/after dates, and page clamping when `totalPages` shrinks.
- `frontend/components/admin/courses/EditAssignmentExecutionSection.tsx` & `DeleteAssignmentExecutionSection.tsx`:
  - Updated confirmation heading (`Xác nhận thay đổi phân công`), safe default retention radio card (`Giữ quyền học hiện tại`), conditional revocation radio card (`Thu hồi quyền học có điều kiện`), hiding redundant removal-mode radios when no removal candidates or offline seats exist, localized `operationStatuses` badges (`PENDING`..`CANCELLED`), and batch partial-execution notice (`operationPartialNotice`).
- `frontend/components/admin/courses/EnrollmentsTab.tsx`:
  - Replaced raw `item.status` (`ACTIVE`/`CANCELLED`) and `src.sourceType` (`COURSE_ASSIGNMENT`, `LEGACY_UNKNOWN`, `ADMIN_MANUAL`, etc.) badges with localized business labels.
- `frontend/tests/fl17-v2-phase05b-preview.spec.ts`, `fl17-v2-phase06-smart-revoke.spec.ts`, `fl17-v2-phase07-live.spec.ts`, `fl17-v2-ux-pagination.spec.ts`:
  - Updated selectors for business-oriented copy and added `fl17-v2-ux-pagination.spec.ts` covering 7-of-7 pagination, empty search, stale async response protection, zero raw enums, counter consistency, and `320px–1440px` light/dark viewports.

---

## 3. Terminology Mapping (`vi` / `en` / `zh-TW`)

| Concept | Vietnamese (`vi`) | English (`en`) | Traditional Chinese (`zh-TW`) |
|---|---|---|---|
| Edit preview title | Xem trước thay đổi phân công | Assignment Change Preview | 指派變更預覽 |
| Edit preview subtitle | Kiểm tra tác động trước khi cập nhật phân công. | Review the impact before updating this assignment. | 在更新此指派前先檢視影響範圍。 |
| Audience section | Đối tượng đào tạo | Training Audience | 培訓對象 |
| Before / After | Trước thay đổi / Sau thay đổi | Before change / After change | 變更前 / 變更後 |
| Removed from assignment | Loại khỏi phân công | Removed | 移出指派 |
| Affected enrollments section | Ghi danh bị ảnh hưởng | Affected Enrollments | 受影響修課紀錄 |
| Total / Unique employees | Tổng số ghi danh bị ảnh hưởng / Số nhân viên bị ảnh hưởng | Total affected enrollments / Affected employees | 受影響修課總數 / 受影響人員數 |
| New / Revocable / Active | Dự kiến ghi danh mới / Có thể thu hồi quyền học / Đang có quyền học | Expected new enrollments / Eligible for revocation / Currently enrolled | 預計新增修課 / 可撤銷學習權限 / 目前具學習權限 |
| Deadline change / Pending req | Thay đổi hạn hoàn thành / Yêu cầu đăng ký chờ duyệt bị ảnh hưởng | Deadline changes / Affected pending requests | 完成期限變更 / 受影響待審核申請 |
| Validate / Refresh actions | Kiểm tra thay đổi mới / Cập nhật bản xem trước | Check for new changes / Update preview | 檢查最新變動 / 更新預覽 |
| Confirm heading | Xác nhận thay đổi phân công | Confirm assignment changes | 確認指派變更 |
| Keep / Conditional revoke | Giữ quyền học hiện tại / Thu hồi quyền học có điều kiện | Keep current learning access / Conditionally revoke learning access | 保留目前學習權限 / 有條件撤銷學習權限 |
| Primary confirm button | Xác nhận cập nhật phân công | Confirm assignment update | 確認更新指派 |
| Operation statuses (`PENDING`..`CANCELLED`) | Đang chuẩn bị, Chờ xử lý, Đang cập nhật phân công, Đang chờ thử lại, Cần xem xét lại, Đã hoàn tất, Xử lý không thành công, Đã hủy thao tác | Preparing, Queued, Updating assignment, Waiting to retry, Needs review, Completed, Failed, Cancelled | 準備中, 等待處理, 正在更新指派, 等待重試, 需要覆核, 已完成, 處理失敗, 已取消 |

---

## 4. Before / After Screenshots

- **Before:** User-supplied screenshots showed `Mỗi trang 1`, `Hiển thị 7–7 trên 10 bản ghi`, page `7` active, raw `LEGACY_UNKNOWN` / `ADMIN_MANUAL` / `ACTIVE` / `PENDING` labels, and `"Chưa chọn"` for empty protection reasons.
- **After (verified in Chromium against built Next.js 16 production server):**
  - Desktop Light (`1440×900`): `docs/fl17-v2/screenshots/after-desktop-light.png`
  - Desktop Dark (`1440×900`): `docs/fl17-v2/screenshots/after-desktop-dark.png`
  - Mobile Light (`360×800`): `docs/fl17-v2/screenshots/after-mobile-360.png`

---

## 5. Acceptance Matrix (UX01–UX20)

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| UX01 | No raw technical enum values in business-facing FL-17 UI | **PASS** | Verified in `AssignmentPreviewPanel.tsx`, `EditAssignmentExecutionSection.tsx`, `DeleteAssignmentExecutionSection.tsx`, `EnrollmentsTab.tsx`, and DOM assertion in `fl17-v2-ux-pagination.spec.ts` |
| UX02 | Summary clearly distinguishes employees from enrollment counts | **PASS** | `Section B` displays both counts + `pairsHelper` example (`after-desktop-light.png`) |
| UX03 | Before/after audience changes are understandable | **PASS** | `Section A` displays `Trước thay đổi → Sau thay đổi` + added/unchanged/removed cards |
| UX04 | Protection categories contain clear business explanations | **PASS** | `Section C` `protectionHelper`, `protectionRevokeScopeNote`, `noRevocableHint`, and `p.protections` |
| UX05 | Preview counters are accurate and consistent with documented meaning | **PASS** | Backend `protectedBy*` (revocation-scope) vs `protectionBreakdown` (all affected) verified in `fl17-v2-phase05b.e2e-spec.ts` and `fl17-v2-ux-pagination.spec.ts` |
| UX06 | Pagination page size matches visible rows | **PASS** | Fixed `pagination(page, pageSize, total)` in `assignment-preview.service.ts`; verified in `fl17-v2-phase05b.e2e-spec.ts` & `fl17-v2-ux-pagination.spec.ts` |
| UX07 | Pagination range and total counts are accurate | **PASS** | Verified `"Hiển thị 1–7 trên 7 ghi danh"` and `"Showing 1–10 of 24 enrollments"` |
| UX08 | Search, filtering, page changes, and empty results work correctly | **PASS** | Verified in `fl17-v2-ux-pagination.spec.ts` and `fl17-v2-phase05b.e2e-spec.ts` |
| UX09 | Stale async responses cannot corrupt pagination state | **PASS** | `useAdminResource` sequence/AbortController + delayed page-1 test in `fl17-v2-ux-pagination.spec.ts` |
| UX10 | Result badges and filters use consistent terminology | **PASS** | Both use `p.outcomes` across `vi`/`en`/`zh-TW` |
| UX11 | Deadline changes display accurate before/after values | **PASS** | `Gia hạn` / `Rút ngắn` / `Thêm hạn mới` / `Gỡ bỏ hạn` + `Trước:` / `Mới:` in `AssignmentPreviewPanel.tsx` |
| UX12 | Retaining existing learning access remains the default | **PASS** | `RETAIN_ENROLLMENTS` / `DELETE_RULE_KEEP_ENROLLMENTS` default verified in `fl17-v2-phase06-smart-revoke.spec.ts` |
| UX13 | Destructive actions clearly explained and explicitly confirmed | **PASS** | Radio cards + `destructive` button variant + offline seat consent checkbox |
| UX14 | Offline consent and all existing protection rules remain enforced | **PASS** | Backend logic untouched; verified in `fl17-v2-phase08-gate.e2e-spec.ts` & `fl17-v2-phase06-smart-revoke.spec.ts` |
| UX15 | Preview validation and stale recovery remain functional | **PASS** | Verified in `fl17-v2-phase05b-preview.spec.ts` and `fl17-v2-phase06-smart-revoke.spec.ts` |
| UX16 | Operation progress and recovery messages are business-friendly | **PASS** | `operationStatuses`, `operationPartialNotice`, and `operationNeedsReviewBanner` verified in `fl17-v2-phase06-smart-revoke.spec.ts` |
| UX17 | Vietnamese, English, and Traditional Chinese are complete | **PASS** | `frontend tsc --noEmit` enforces `CourseAssignmentsMessages` across `vi.ts`, `en.ts`, `zh-TW.ts` |
| UX18 | Mobile, tablet, desktop, light, and dark layouts pass verification | **PASS** | Checked `320`, `360`, `390`, `768`, `1024`, `1440` + light/dark in `fl17-v2-ux-pagination.spec.ts` & screenshots |
| UX19 | Accessibility, keyboard navigation, and focus management preserved | **PASS** | Semantic `role="dialog"`, `role="alert"`, `role="status"`, `aria-label`, Escape key verified in `fl17-v2-phase05b-preview.spec.ts` |
| UX20 | Relevant existing FL-17 regression tests, builds, and type checks pass | **PASS** | Backend build/tsc, frontend build/tsc/eslint, 3 PG16 E2E suites (8/8), 4 mocked Playwright suites (6/6) |

---

## 6. Test Commands and Actual Results

| Check | Command | Result |
|---|---|---|
| Backend TypeScript & build | `pnpm -C backend exec tsc --noEmit; pnpm --filter lets-learn build` | **PASS** (exit 0) |
| Frontend TypeScript | `pnpm -C frontend exec tsc --noEmit` | **PASS** (exit 0) |
| Frontend changed-file ESLint | `pnpm -C frontend exec eslint components/admin/courses/*.tsx components/admin/shared/EnterpriseUI.tsx lib/i18n/types.ts lib/i18n/locales/*.ts tests/fl17-v2*.ts` | **PASS** (0 errors, 0 warnings) |
| Frontend production build | `pnpm --filter lets-learn-web-frontend build` | **PASS** (exit 0, 46 routes) |
| Backend E2E (isolated PG16 on `127.0.0.1:55499`) | `pnpm --filter lets-learn test:e2e --runInBand fl17-v2-phase05b fl17-v2-phase08-gate` | **PASS** (3/3 suites: `fl17-v2-phase05b`, `fl17-v2-phase05b-scale`, `fl17-v2-phase08-gate`; 8/8 tests) |
| Playwright FL-17 UI suites (`next start -p 3100`) | `pnpm -C frontend exec playwright test tests/fl17-v2-edit-assignment.spec.ts tests/fl17-v2-phase05b-preview.spec.ts tests/fl17-v2-phase06-smart-revoke.spec.ts tests/fl17-v2-ux-pagination.spec.ts` | **PASS** (4/4 suites, 6/6 tests) |

---

## 7. Known Limitations

- `fl17-v2-phase06-live.spec.ts` and `fl17-v2-phase07-live.spec.ts` (full-stack live backend+frontend Playwright runs) were updated for the new button/status copy, but were **not** executed live in this refinement pass (their mocked counterparts and backend E2E suites passed; marked as `chưa kiểm chứng` for live full-stack re-run).
- Full-repo `pnpm --filter lets-learn-web-frontend lint` and `pnpm --filter lets-learn test` have pre-existing baseline failures outside FL-17 scope as documented in `RELEASE-2-FINAL-GATE.md`.
