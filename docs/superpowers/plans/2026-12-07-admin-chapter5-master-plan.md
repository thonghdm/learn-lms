# Chapter 5 — Enterprise Admin Console Redesign & Full Feature Master Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan phase-by-phase and task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Read `AGENTS.md` before modifying any file.

**Goal:** Redesign the entire Admin Console (`/admin/*`) of Let's Learn LMS into the full bilingual (`vi` / `zh-TW`) Enterprise Admin Console specified in Chapter 5 (`5.1`–`5.7`, Figures `5.1`–`5.34`) of `TRAINING_SYSTEM_DETAILED_DOCUMENTATION.docx`, backed by real PostgreSQL + Prisma schemas, NestJS REST APIs, and zero mock data.

**Architecture:** Replace the legacy 4-link left-sidebar admin shell with the two-tier top navigation architecture observed in Figures `5.1`–`5.34` (Tier 1 workspace switcher: Learning Center / Group Center / Admin Console + language switcher + notifications + user badge; Tier 2 scrollable 14-module Admin Console bar). Organize backend functionality into focused NestJS feature modules under `backend/src/admin/` (or dedicated modules) sharing PostgreSQL via Prisma Migrate, an `AuditInterceptor` for automatic audit logging, a `PermissionGuard` enforcing 6-level hierarchical RBAC, and a pluggable `StorageService` (S3-compatible with local-disk dev fallback).

**Tech Stack:** Next.js 16 (App Router, Turbopack), React 19, TypeScript 6, Tailwind CSS 4, Radix UI, Sonner, Recharts (or lightweight SVG charts), NestJS 12, Prisma 6.19, PostgreSQL 16, `class-validator`, `nodemailer`, OpenRouter API (AI Wizard/Questions).

**Spec:** `c:\Users\Hoang\Downloads\TRAINING_SYSTEM_DETAILED_DOCUMENTATION.docx` — Chapter 5 (`5.1`–`5.7`, Figures `5.1`–`5.34`).

---

## Global Constraints

1. **Database:** PostgreSQL 16 + Prisma Migrate (`backend/prisma/schema.prisma`) exclusively. Every schema change ships as an idempotent Prisma migration in `backend/prisma/migrations/`. Never reintroduce SQLite.
2. **UUID Identifiers:** Every entity ID is `String @id @default(uuid())`. Frontend types use `string` everywhere (never `number`).
3. **Existing Invariants Preserved:** Keep `'default-academic'` workspace bootstrap, keep `LegacyAccessInterceptor` isolating private multi-tenant `Organization` courses (`404`), keep `Course.status` (`DRAFT` | `PUBLISHED` | `ARCHIVED`) synchronized with `isPublic`, and preserve backward-compatible `GET /admin/courses` unpaginated array for `/admin/lessons`.
4. **Bilingual First (`vi` / `zh-TW`):** Zero hardcoded UI strings in new components. All labels, tabs, placeholders, validation messages, dialogs, toasts, and empty/error states live in modular dictionaries under `frontend/lib/i18n/` supporting `vi` (Vietnamese) and `zh-TW` (Traditional Chinese). User-authored multi-language entities (Tags, OrgUnits, Roles, Certificate/Survey Templates) use JSON `nameI18n: { vi?: string; 'zh-TW'?: string; en?: string }` with fallback to the first non-empty locale.
5. **No Fake Controls / No Mock Data:** Every button, switch, filter, export, and chart connects to a real NestJS endpoint + PostgreSQL query. External integrations (S3, SMTP, OpenRouter AI) degrade gracefully with clear configuration banners and local fallbacks in development.
6. **RBAC Security Invariant:** A lower-privilege user (`role.level > target.level`) MUST NEVER create, edit, suspend, delete, or elevate a user or role of equal/higher privilege (`403 Forbidden`). Exactly one active System Admin (Level 1) must always exist; admin transfer executes atomically in a Prisma `$transaction`.
7. **Verification Gate:** After every task, run `pnpm --filter lets-learn build`, `tsc --noEmit` in `backend/`, `pnpm --filter lets-learn-web-frontend lint`, `tsc --noEmit` in `frontend/`, `pnpm --filter lets-learn-web-frontend build`, and live PostgreSQL API verification on an isolated schema (`?schema=e2e_<random>`). Note: host runs Node 22 while Jest 30 ESM requires Node `>=24.9` (`.nvmrc`); write Jest specs AND verify live with isolated schema runner scripts.

## Review Focus

1. **Privilege escalation & last-admin lockout:** Lower-level role attempting to edit a higher-level user/role, self-assigning Level 1, or suspending/deleting the sole System Admin must be rejected (`403`/`409`) server-side even if bypassed via direct HTTP call.
2. **Quota & leave-date enforcement:** Creating or reactivating a non-admin user when `activeNonAdminCount >= maxActiveUsers` (default 100) must return `409 Conflict`, while System Admin accounts are excluded from quota counting.
3. **Assessment publish integrity:** Publishing an assessment whose sum of linked question points is strictly less than `passScore` must fail validation (`400 Bad Request`) both in the UI warning banner and on the server.
4. **Bulk Excel/CSV question import safety:** Files exceeding 2,000 rows or 10 MB, missing required columns (`type`, `prompt`, `correctAnswer`), or containing malformed options/XSS formulas must be rejected/sanitized cleanly during preview before writing to PostgreSQL.
5. **Media deletion & course data integrity:** Deleting a course with active enrollments/assignments stays blocked (`409`); deleting an unused course schedules associated media assets for cleanup after 7 days (`scheduledDeleteAt`) rather than breaking shared media assets referenced by other courses (`usageCount > 0`).

---

## Visual Design System & Pixel-Exact UI Specification (Derived from Figures 5.1–5.34)

Every implementing AI MUST follow these exact visual tokens and screen layouts so the redesigned Admin Console matches the Word screenshots 100%:

### Design Tokens & Visual Language
- **Canvas & Surfaces:** Light slate canvas (`#F8FAFC` / `bg-slate-50`), pure white cards (`#FFFFFF` / `bg-white`), crisp 1px borders (`#E2E8F0` / `border-slate-200`), border radius `rounded-xl` (12px) for cards/tables and `rounded-lg` (8px) for inputs/buttons.
- **Primary Brand Accent:** Corporate Ocean Blue (`#1976D2` / `#1D7AD9`, hover `#1565C0`) for primary CTAs (`+ Tạo khóa học`, `+ Thêm bài kiểm tra`, `+ Thêm đơn vị`, `Lưu cài đặt`), active tab bottom underlines (`2px`), active pagination button, and ON switch track.
- **Status & Semantic Pills (Restrained Pastel Style):**
  - Published / Active / Delivered / Success: `bg-emerald-50 text-emerald-700 border-emerald-100` with leading `6px` emerald dot `●`
  - Course-linked / Pending / Warning: `bg-amber-50 text-amber-700 border-amber-200`
  - Assigned-only / Manual / Language tag (`Tiếng Việt`, `中文`) / Untested MBTI: `bg-slate-100 text-slate-600`
  - Single-choice / Linked-course pill (`Liên kết N`) / Active Sub-Nav pill: `bg-sky-50 text-sky-700`
  - Multiple-choice / System Admin role chip: `bg-purple-50 text-purple-700`
  - Header Role Badge (`★ Quản trị viên`): compact rounded gold/amber pill (`bg-amber-600 text-white text-[11px]`) next to the user's display name.
- **Tables & Pagination:** Soft header bar (`bg-slate-50/80 text-xs font-medium text-slate-500`), single-line truncation with tooltips on long titles, circular outline icon action buttons (`size-8 rounded-full border border-slate-200`) where shown in screenshots, and unified footer bar (`Mỗi trang [10 / trang ▾] · 1-10 trên N` on left; `← [1] [2] [3] ... →` on right).
- **Info & Warning Banners:**
  - Info notice (Site Settings, Media 7-day delete): `bg-sky-50 border border-sky-200 text-sky-800 rounded-xl px-4 py-2.5 text-sm`
  - Warning notice (Unvectorized chapters, `totalPoints < passScore`, Email delivery note): `bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-4 py-2.5 text-sm`
  - Danger / Quota exceeded alert (100/100 user quota, Bulk import warning): `bg-rose-50 border border-rose-200 text-rose-700 rounded-xl px-4 py-3 text-sm`

### Screen-by-Screen Exact UI Fidelity Checklist
- **5.1 Admin Overview (`/admin` — `Hình 5.1`–`5.2`):**
  - Eyebrow `TOÀN CÔNG TY · X NHÂN VIÊN · Y ĐƠN VỊ`, heading `Bảng tổng quan`.
  - Stacked white cards in exact vertical order:
    1. `Mức dùng AI Token` (`1 điểm = 10,000 tokens` badge + `Xem chi tiết >`) with 3 inner light-gray cards (`Mức dùng tenant` semicircle gauge, `Thành phần hạn mức` donut, `Xu hướng sử dụng 7 ngày` line chart).
    2. `Dung lượng thư viện media` (total GB + limit text + 4-color stacked horizontal bar + 2×2 legend: `Thư viện media / tệp khóa học`, `Chuyển mã video`, `Bài tập & chữ ký`, `Tệp xuất`).
    3. `Thời lượng xem video` (total minutes + period range + 3 inline counters: `Video`, `Âm thanh`, `Đang xem`).
    4. 3-column Security row (`Đăng nhập thất bại 24h`, `Nguồn đăng nhập thất bại 24h (IP)`, `Hoạt động ghi 7d`), each with top-right link `Nhật ký thao tác →`.
    5. `Báo cáo học tập` card with 5 underline tabs (`Tiến độ xem`, `Thống kê bài kiểm tra`, `Thống kê theo đơn vị`, `Thống kê xem`, `Mức độ hài lòng sau khóa học`). Inside `Tiến độ xem`: top light-gray KPI box (`Tỷ lệ hoàn thành đào tạo X%` + `Cần xem / Đã hoàn thành / Chưa hoàn thành`), 2-row filter bar (`Theo khóa học | Theo chương` segmented switch, `Tất cả đơn vị`, `Tất cả khóa học`, `Chọn khóa học trước`, `Tất cả hình thức`, `Đang làm`, `Tất cả trạng thái`, `Tất cả đăng ký`, search input, `⬇ Xuất tiến độ xem`), 12-column progress table with horizontal green/blue `%` bars.
    6. Bottom 2-column grid: Left `Ảnh chụp cơ cấu tổ chức` (`PHÂN BỐ VAI TRÒ` + `ĐƠN VỊ` horizontal bars + 5 bottom totals `Tổng nhân viên`, `Đơn vị`, `Vai trò`, `Đang làm việc`, `Đã đình chỉ`); Right `Người dùng hoạt động` (`Ngày | Tuần | Tháng` switcher + bar chart).
- **5.2 Course Management (`/admin/courses*` — `Hình 5.3`–`5.11`):**
  - `/admin/courses` (`Hình 5.3`, `5.5`): 5 underline sub-tabs (`Danh sách khóa học`, `Danh sách chương trình`, `Phân công khóa học`, `Phân công chương trình`, `Đơn đăng ký`); `[+ Tạo khóa học]` dropdown with 2 rich items (`Khóa học do AI tạo` + subtitle, `Tạo khóa học thủ công` + subtitle); filter bar (`Tìm tên khóa học, thẻ, chương...`, `Thẻ`, `Ngôn ngữ`, `Trạng thái`, right button `⇅ Thứ tự cho học viên`); table columns: `[checkbox]`, `Tên khóa học` (with small people icon for OFFLINE courses), `Ngôn ngữ`, `Thẻ khóa học`, `Số chương`, `Phương thức tạo` (`Tạo thủ công` / `Tạo bằng AI`), `Trạng thái`, `Ngày xuất bản`, `Cập nhật gần nhất`, `Thao tác` (**3 circular icon buttons**: `👁` Quick View Modal, `✎` Edit page `/admin/courses/[id]`, `⋮` More menu).
  - Quick View Modal (`Hình 5.4`): Centered dialog with full-bleed Ocean Blue header banner (`#1976D2`) containing status pill, followed by title, 3-column summary (`Chương`, `Ngày xuất bản`, `Cập nhật gần nhất`), `Giới thiệu khóa học`, `Chương khóa học` list, footer `Đóng` + `✎ Chỉnh sửa khóa học`.
  - Course Detail Editor (`/admin/courses/[id]` — `Hình 5.8`–`5.11`): Top breadcrumb `← Quay lại danh sách khóa học` + right monospace `ID khóa học: <uuid>`; 5 tabs: `Cài đặt cơ bản`, **`Cài đặt chương & tài liệu` (for `ONLINE`) OR `Quản lý buổi học` (for `OFFLINE`)**, `Cài đặt bài kiểm tra`, `Bài tập`, `Mức sử dụng AI`.
- **5.3 Assessments & Question Bank (`/admin/assessments*` — `Hình 5.12`–`5.20`):**
  - Header buttons: `↻ Làm mới` + `+ Thêm bài kiểm tra`; 4 underline tabs (`Bài kiểm tra`, `Ngân hàng câu hỏi`, `Tạo câu hỏi bằng AI`, `Phân công bài kiểm tra`).
  - Table rows (`Hình 5.12`): expandable `▸` chevron + blue `Liên kết N` pill + language pill, right actions `✎` (opens 4-tab right-side Edit Drawer) + `⋮`.
  - `Phân công bài kiểm tra` (`Hình 5.17`): 2-column Master-Detail layout — left card list `Bài kiểm tra hạn chế`, right panel with `Theo nhóm | Cá nhân`, unit search + toggle `Hiện đơn vị 0 người (Đã ẩn X đơn vị 0 người)` + `Mở rộng tất cả / Thu gọn tất cả`, 3-column Role selector cards with live headcounts, Deadline + Note + top-right `✓ Phân công (N)` button.
- **5.4 Media & Tags (`/admin/media`, `/admin/tags` — `Hình 5.21`–`5.22`):**
  - Media explorer (`Hình 5.21`): blue 7-day auto-delete notice banner, top icon toolbar (`←`, `→`, `↻`, new folder, upload, delete, copy, cut, paste, preview) + list/grid view toggle, `S3 · Thư viện phương tiện` path bar, lock icon on system folders, blue `Đang dùng` badge on referenced files.
  - Tags (`Hình 5.22`): expandable accordion rows showing `Tình hình sử dụng: [Khóa học N] [Câu hỏi M]`, modal `Thêm thẻ mới` with `MultiLangInput`.
- **5.5 Org Units & Enterprise Accounts (`/admin/org-units`, `/admin/users*` — `Hình 5.23`–`5.26`):**
  - Org Units (`Hình 5.23`): clicking `▸` expands inline employee list with in-place unit reassignment; row actions: `↑`, `↓`, `✎`, `🗑`; top-right `↑ Nhập` + `+ Thêm đơn vị`.
  - Users (`Hình 5.25`–`5.26`): red quota alert card when full (`Đã dùng 100 / giới hạn 100`), MBTI E/I ratio bar (`Đã kiểm tra X · Chưa kiểm tra Y`), 3 filters (`Đơn vị trực thuộc`, `Trạng thái tài khoản`, `Ngôn ngữ nội dung`), row actions: stacked pill buttons `Chỉnh sửa` + `Đình chỉ` / `Kích hoạt`; Edit page `/admin/users/[id]` includes `Quyền vào Bảng điều khiển (Bật/Tắt)`, `Ngày nghỉ việc`, status toggle cards (`● Đã kích hoạt | ○ Đã đình chỉ`), read-only username + new password card, and `Chuyển giao Admin` card.
- **5.6 RBAC Matrix (`/admin/roles*` — `Hình 5.27`–`5.28`):**
  - 6 ordered rows with lock icon on Level 1 (`Quản trị hệ thống`) and drag grip `⋮⋮` on Levels 2–6; `Vai trò mặc định` blue pill on default role + `Đặt làm mặc định` button on other non-admin roles; footnote explaining hierarchy & default-role rules.
- **5.7 Settings, Notification Rules, Audit/Email Logs, Certs & Announcements (`Hình 5.29`–`5.34`):**
  - Site Settings (`Hình 5.29`): blue scope notice banner, 2-column cards, subdomain input with dedicated `Thay đổi` button, live Watermark preview box below watermark controls.
  - Email Logs (`Hình 5.32`): yellow info banner explaining `"Đã gửi"` vs `"Kết quả gửi đến"`, 4 KPI tiles (`Đã gửi`, `Thất bại`, `Đã gửi đến`, `Trả lại / báo cáo`), monospace SMTP response code (`250 2.0.0 OK ...`).

---

## Codebase Audit & Gap Analysis (Current State vs Chapter 5)

| Area | Current State in `lets-learn-lms` | Gap to Chapter 5 Spec |
|---|---|---|
| **Admin Shell** | 4-item left sidebar (`Dashboard`, `Users`, `Courses`, `Lessons`) in `frontend/components/admin/Sidebar.tsx` & `Header.tsx`, English-only | Needs 2-tier top header (`Trung tâm học tập` / `Trung tâm nhóm` / `Bảng điều khiển`), 14-item Admin sub-nav bar, global `VI`/`繁中` switcher, notification bell, profile badge with role pill |
| **5.1 Admin Overview (`/admin`)** | 4 simple count cards (`users`, `courses`, `lessons`, `enrollments`) in `frontend/app/admin/page.tsx` | Needs AI Token usage widget, Media S3 storage breakdown bar, Video streaming duration, 24h failed logins/IP/7d write activity cards, 5-tab Learning Reports with Excel/CSV export, Org Snapshot & Active Users charts |
| **5.2 Courses (`/admin/courses`)** | **Upgraded:** `Course.status` (`DRAFT`/`PUBLISHED`/`ARCHIVED`), `code`, search/filter/sort/pagination, Quick-View Drawer, Duplicate, safe Archive/Delete, `vi`/`zh-TW` i18n | Needs 5 sub-tabs (`Courses`, `Programs`, `Course Assignments`, `Program Assignments`, `Enrollment Requests`), `+ Create` menu (AI Wizard 5-step vs Manual 2-step), Full Course Editor `/admin/courses/[id]` with 5 tabs (`Basic`, `Chapters & Materials + Vectorize`, `Assessments`, `Homework`, `AI Usage`), Delivery mode (`ONLINE`/`OFFLINE`), Tag/Language filters, Learner ordering modal |
| **5.3 Assessments & Question Bank** | Simple inline `Course.quizJson` only inside `/organizations/:orgId` | Needs dedicated `/admin/assessments` (4 tabs: `Assessments`, `Question Bank`, `AI Question Generator`, `Assessment Assignments`), 4-tab right-side Edit Drawer, reusable `Question` bank (`SINGLE`/`MULTIPLE`/`BOOLEAN`), Course placement links (`PRE`/`CHAPTER`/`POST`), Excel/CSV bulk import with preview |
| **5.4 Media Library & Tags** | Local `/images/courses/*` URL string only; no `Tag` or `MediaAsset` models | Needs `/admin/media` (S3/local explorer, folder tree, copy/cut/paste, preview, `In use` badge, 7-day auto-delete policy, reusable `<MediaPickerModal />`) and `/admin/tags` (multi-lang tags with Course/Question usage counts) |
| **5.5 Org Tree & Accounts** | Flat `Department`/`Team` inside `Organization`; basic `/admin/users` CRUD (`id`, `username`, `email`, `role`) | Needs `/admin/org-units` (hierarchical parent-child tree, `DEPARTMENT`/`BRANCH`, `code`, CSV import, auto-create unit manager) and upgraded `/admin/users` (100-user quota banner, MBTI E/I bar, multi-role assignment, employee profile fields, leave-date auto-suspend, **Transfer System Admin**) |
| **5.6 6-Tier RBAC Matrix** | Hardcoded string `User.role` (`admin`/`instructor`/`student`) + `@Roles('admin')` | Needs `/admin/roles` (6 ordered tiers Level 1–6, drag reorder, Set Default, per-module `View/Create/Update/Delete` matrix) + server-side `@RequirePermission(module, action)` guard |
| **5.7 Settings, Audit & Email Logs, Certs, Announcements** | Env-only SMTP (`NotificationsService`), basic `Certificate` table; no `SiteSettings`, `AuditLog`, `Announcement`, `SurveyTemplate` | Needs `/admin/settings` (Brand + live Watermark preview + MBTI + Video idle timeout), `/admin/notification-settings` (7 email event toggles + reminder days + BCC), `/admin/audit-logs`, `/admin/email-logs` (SMTP `250 OK` log + retry + CSV), `/admin/certificates` (Templates + Auto-issue + Approval queue + Surveys), `/admin/announcements` (Rich text + targeted audience) |

---

## Complete Navigation & Route Architecture (Target Admin Console)

### Tier 1 — Global Top Header (`frontend/components/admin/AdminTopHeader.tsx`)
- **Left:** Site logo + Site name (from `GET /admin/settings/public`) + 3 Workspace tabs (visibility gated by role/permissions):
  - `Trung tâm học tập` (`學習中心`) → `/dashboard`
  - `Trung tâm nhóm` (`群組中心`) → `/organizations`
  - `Bảng điều khiển` (`控制台`) → `/admin` (active when pathname starts with `/admin`)
- **Right:** Global Language Selector (`Tiếng Việt` / `繁體中文`) + Notification Bell popover + User Avatar/Name + Gold Role Pill + Unit/Title subtitle + Sign out menu.

### Tier 2 — Admin Console Sub-Navigation (`frontend/components/admin/AdminSubNav.tsx`)
14 horizontal tabs (scrollable on tablet, collapsible drawer on mobile):

| # | Route | Vietnamese (`vi`) | Traditional Chinese (`zh-TW`) | RBAC Module Key | Spec Ref |
|---|---|---|---|---|---|
| 1 | `/admin` | Bảng tổng quan | 總覽 | `dashboard` | 5.1 (`Hình 5.1`–`5.2`) |
| 2 | `/admin/courses` | Quản lý khóa học | 課程管理 | `course` | 5.2 (`Hình 5.3`–`5.11`) |
| 3 | `/admin/assessments` | Quản lý bài kiểm tra | 測驗管理 | `quiz` | 5.3 (`Hình 5.12`–`5.20`) |
| 4 | `/admin/tags` | Quản lý thẻ | 標籤管理 | `tag` | 5.4 (`Hình 5.22`) |
| 5 | `/admin/media` | Thư viện media | 媒體庫 | `media` | 5.4 (`Hình 5.21`) |
| 6 | `/admin/users` | Quản lý tài khoản | 帳號管理 | `employee` | 5.5 (`Hình 5.25`–`5.26`) |
| 7 | `/admin/org-units` | Quản lý tổ chức | 組織管理 | `org_unit` | 5.5 (`Hình 5.23`–`5.24`) |
| 8 | `/admin/roles` | Quản lý quyền | 權限管理 | `role` | 5.6 (`Hình 5.27`–`5.28`) |
| 9 | `/admin/settings` | Cài đặt trang | 網站設定 | `site_settings` | 5.7 (`Hình 5.29`) |
| 10 | `/admin/notification-settings` | Cài đặt thông báo | 通知設定 | `notification_settings` | 5.7 (`Hình 5.30`) |
| 11 | `/admin/audit-logs` | Nhật ký thao tác | 操作紀錄 | `audit_log` | 5.7 (`Hình 5.31`) |
| 12 | `/admin/email-logs` | Nhật ký gửi email | 寄信紀錄 | `email_log` | 5.7 (`Hình 5.32`) |
| 13 | `/admin/certificates` | Chứng chỉ & khảo sát | 證書與問卷 | `certificate` | 5.7 (`Hình 5.33`) |
| 14 | `/admin/announcements` | Quản lý thông báo | 公告管理 | `announcement` | 5.7 (`Hình 5.34`) |

*(Legacy `/admin/lessons` stays reachable as a fallback/redirect link from Quick View until Phase 3 Chapter Builder fully supersedes it.)*

---

## Execution Roadmap (7 Shippable Phases, 18 Tasks)

```mermaid
flowchart TD
  P0["Phase 0: Admin 2-Tier Shell, Global i18n, Audit Foundation (Tasks 1-3)"]
  P1["Phase 1: Org Tree, Enterprise Users & 6-Tier RBAC Matrix (Tasks 4-6)"]
  P2["Phase 2: Multi-lang Tags & Media Library S3/Local (Tasks 7-8)"]
  P3["Phase 3: Full Course Builder 5-Tab, Programs, Assignments & AI Wizard (Tasks 9-12)"]
  P4["Phase 4: Assessments, Question Bank & Bulk Excel/CSV Import (Tasks 13-14)"]
  P5["Phase 5: Site Settings/Watermark, Notification Rules, Certs/Surveys, Announcements (Tasks 15-16)"]
  P6["Phase 6: Admin Overview Telemetry, 5-Tab Learning Reports, Audit & Email Logs (Tasks 17-18)"]

  P0 --> P1
  P0 --> P2
  P1 --> P3
  P2 --> P3
  P1 --> P4
  P2 --> P4
  P3 --> P4
  P1 --> P5
  P2 --> P5
  P3 --> P6
  P4 --> P6
  P5 --> P6
```

---

## Phase 0 — Admin 2-Tier Shell, Global i18n & Audit Foundation

### Task 1: Shared UI Primitives & Global Bilingual i18n (`vi` / `zh-TW`)

**Files:**
- Create: `frontend/components/ui/switch.tsx`
- Create: `frontend/components/admin/shared/MultiLangInput.tsx`
- Create: `frontend/components/admin/shared/AdminPagination.tsx`
- Create: `frontend/components/admin/shared/ConfirmActionDialog.tsx`
- Create: `frontend/lib/i18n/admin-shell.ts`
- Modify: `frontend/lib/i18n/use-locale.ts`

**Interfaces:**
- Produces:
  - `Switch` Radix/button toggle component (`checked`, `onCheckedChange`, `disabled`, `id`, `aria-label`).
  - `MultiLangValue = { vi?: string; 'zh-TW'?: string; en?: string }`.
  - `MultiLangInput({ value, onChange, primaryLocale, label, placeholder, required, error })`: shows primary language input + collapsible `Ngôn ngữ khác (Đã điền X/3)` matching Figures `5.22`, `5.24`, `5.28`, `5.33`.
  - `AdminPagination({ page, pageSize, total, totalPages, onPageChange, onPageSizeChange, pageSizeOptions })` reusable across all 14 admin pages.
  - `adminShellDictionary: Record<Locale, AdminShellDictionary>` containing all Tier 1 workspace names, Tier 2 14-module labels, common buttons, and error strings.

- [x] **Step 1:** Create `frontend/components/ui/switch.tsx` (accessible `role="switch"` button using Tailwind semantic tokens, zero new npm packages).
- [x] **Step 2:** Create `frontend/components/admin/shared/MultiLangInput.tsx` matching Figure `5.22` (primary field + expandable secondary locales with filled count badge `Đã điền X/3` / `已填 X/3`).
- [x] **Step 3:** Create `frontend/components/admin/shared/AdminPagination.tsx` and `ConfirmActionDialog.tsx` (generalizing `CoursePagination` and `CourseTable` confirmation dialog for reuse across all modules).
- [x] **Step 4:** Create `frontend/lib/i18n/admin-shell.ts` with complete `vi` and `zh-TW` entries for all 14 admin nav items, workspace switcher, and common actions.
- [x] **Step 5:** Verify `tsc --noEmit` in `frontend/` and `pnpm --filter lets-learn-web-frontend lint` pass with 0 errors.

### Task 2: Redesign Admin Layout Shell (Two-Tier Top Header + 14-Tab Sub-Nav)

**Files:**
- Create: `frontend/components/admin/AdminTopHeader.tsx`
- Create: `frontend/components/admin/AdminSubNav.tsx`
- Modify: `frontend/app/admin/layout.tsx`
- Modify: `frontend/app/admin/courses/page.tsx` (remove local duplicate language toggle once global header provides it)

**Interfaces:**
- Consumes: `useLocale()`, `adminShellDictionary`, `useAuth()`.
- Produces: `AdminLayout` rendering Tier 1 `AdminTopHeader` (sticky `h-14`) + Tier 2 `AdminSubNav` (sticky `top-14 h-12`, horizontally scrollable with chevron scroll controls on desktop and drawer on mobile) + centered `max-w-7xl` content container matching Figures `5.1`–`5.34`.

- [x] **Step 1:** Implement `AdminTopHeader.tsx` with Brand Logo/Title, 3 Workspace tabs (`Trung tâm học tập`, `Trung tâm nhóm`, `Bảng điều khiển`), Language selector dropdown (`Tiếng Việt` / `繁體中文`), Notification bell button, and User profile badge (`Name`, gold role pill, `Unit · Title`, sign-out menu).
- [x] **Step 2:** Implement `AdminSubNav.tsx` rendering all 14 navigation tabs with active blue pill highlight (`bg-primary/10 text-primary`), keyboard navigation, horizontal overflow scroll buttons, and mobile drawer menu.
- [x] **Step 3:** Update `frontend/app/admin/layout.tsx` to replace the legacy `w-64` left `Sidebar` with `AdminTopHeader` + `AdminSubNav` while preserving auth/role gating (`user.role === 'admin'` or `canAccessConsole` once Phase 1 lands).
- [x] **Step 4:** Run `pnpm --filter lets-learn-web-frontend build` and confirm `/admin`, `/admin/courses`, `/admin/users`, `/admin/lessons` render cleanly with 0 errors.

### Task 3: Audit Log Schema, Service & Automatic HTTP Audit Interceptor

**Files:**
- Modify: `backend/prisma/schema.prisma` (add `AuditLog` model + `AuditSource` & `AuditStatus` enums)
- Create: `backend/prisma/migrations/<timestamp>_add_audit_logs/migration.sql`
- Create: `backend/src/audit/audit.module.ts`
- Create: `backend/src/audit/audit.service.ts`
- Create: `backend/src/audit/audit.interceptor.ts`
- Modify: `backend/src/app.module.ts` (register `AuditModule` and global `APP_INTERCEPTOR` `AuditInterceptor`)
- Modify: `backend/src/auth/auth.controller.ts` (record failed/succeeded login attempts with IP + `ANONYMOUS` source on failure)
- Test: `backend/test/audit-logs.e2e-spec.ts`

**Interfaces:**
- Prisma `AuditLog`: `id`, `actorId?`, `actorEmail?`, `action` (e.g. `COURSE.CREATE`, `USER.UPDATE`, `AUTH.LOGIN_FAILED`), `resourceType` (`Course`, `Employee`, `Role`, `OrgUnit`, ...), `resourceId?`, `resourceName?`, `source` (`HTTP` | `ANONYMOUS` | `SYSTEM`), `httpMethod?`, `path?`, `ipAddress?`, `status` (`SUCCESS` | `FAILED`), `errorMessage?`, `metadataJson?`, `createdAt`. Index on `[createdAt]`, `[actorEmail]`, `[resourceType, createdAt]`, `[action, status, createdAt]`.
- Produces: `AuditService.record(entry)` and `AuditService.query(filterDto)`.

- [x] **Step 1:** Add `AuditLog` model to `backend/prisma/schema.prisma` and create migration via `prisma migrate diff`. Run `pnpm db:generate` and `pnpm db:migrate`.
- [x] **Step 2:** Implement `AuditService.record()` (never throws into request path; catches and logs DB failures) and `AuditService.query()` (date range, `action`, `status`, `actorEmail`, `source`, `resourceType`, `resourceName`, global `search` defaulting to last 7 days when `startDate` omitted — matching Figure `5.31` hint text).
- [x] **Step 3:** Implement `AuditInterceptor` capturing all non-GET `/admin/*` requests + auth login attempts, extracting client IP (`x-forwarded-for` / `req.ip`), HTTP method, status (`SUCCESS` / `FAILED`), and resource metadata.
- [x] **Step 4:** Write `backend/test/audit-logs.e2e-spec.ts` asserting write requests create `SUCCESS` rows and invalid login creates `ANONYMOUS` + `FAILED` rows with IP.
- [x] **Step 5:** Verify `pnpm --filter lets-learn build`, `tsc --noEmit`, and live isolated-schema API test.

---

## Phase 1 — Org Tree, Enterprise Accounts & 6-Tier RBAC Matrix (Sections 5.5 & 5.6)

### Task 4: Prisma Schema & Seed for `OrgUnit`, 6-Tier `Role` RBAC, `User` Enterprise Fields & `TenantQuota`

**Files:**
- Modify: `backend/prisma/schema.prisma`
- Create: `backend/prisma/migrations/<timestamp>_enterprise_org_rbac_users/migration.sql`
- Create: `backend/src/rbac/rbac.constants.ts`
- Create: `backend/src/rbac/permissions.decorator.ts`
- Create: `backend/src/rbac/permissions.guard.ts`
- Modify: `backend/scripts/seed-demo.cjs`

**Interfaces:**
- Prisma Models:
  - `OrgUnit`: `id`, `code String @unique`, `nameI18n Json`, `type OrgUnitType` (`DEPARTMENT` | `BRANCH`), `parentId String?`, `address String?`, `phone String?`, `active Boolean @default(true)`, `sortOrder Int @default(0)`, `managerUserId String?`, `createdAt`, `updatedAt`. Self-relation `parent` / `children`.
  - `Role`: `id`, `code String @unique`, `nameI18n Json`, `level Int` (1 = System Admin pinned, 2..N ordered), `isSystemAdmin Boolean @default(false)`, `isDefault Boolean @default(false)`, `permissions Json` (`Record<RbacModuleKey, { view?: boolean; create?: boolean; update?: boolean; delete?: boolean }>`), `createdAt`, `updatedAt`.
  - `UserRole`: `userId`, `roleId` (`@@id([userId, roleId])`).
  - `User` additions: `employeeCode String? @unique`, `jobTitle String?`, `phone String?`, `hireDate DateTime?`, `birthDate DateTime?`, `leaveDate DateTime?`, `contentLanguage String @default("ALL")` (`ALL` | `vi` | `zh-TW`), `mbtiType String?`, `canAccessConsole Boolean @default(false)`, `active Boolean @default(true)`, `notes String?`, `orgUnitId String?`.
  - `TenantConfig`: `id String @id @default("default")`, `maxActiveUsers Int @default(100)`.
- Default 6 seeded Roles in migration (matching Figure `5.27`):
  1. Level 1: `system_admin` — `Quản trị viên` / `系統管理員` (`isSystemAdmin: true`, all permissions `true`, cannot delete/reorder)
  2. Level 2: `hq_manager` — `Quản lý trụ sở` / `總部主管`
  3. Level 3: `hr` — `Nhân sự` / `人資`
  4. Level 4: `franchise_manager` — `Quản lý nhượng quyền` / `加盟主管`
  5. Level 5: `store_manager` — `Quản lý` / `門市主管`
  6. Level 6: `employee` — `Nhân viên` / `員工` (`isDefault: true`, cannot delete/disable)
- Produces: `@RequirePermission(module: RbacModuleKey, action: 'view' | 'create' | 'update' | 'delete')`, `PermissionsGuard`, and helper `getUserHighestRoleLevel(userId): Promise<number>` (1 is highest).

- [ ] **Step 1:** Update `backend/prisma/schema.prisma` with `OrgUnit`, `Role`, `UserRole`, `TenantConfig`, and `User` enterprise fields. Generate migration SQL including idempotent seed of the 6 default roles + root HQ `OrgUnit` (`code: 'HQ'`, `nameI18n: { vi: 'Trụ sở chính', 'zh-TW': '總部' }`) and linking existing `role = 'admin'` users to `system_admin` and others to `employee`.
- [ ] **Step 2:** Create `backend/src/rbac/rbac.constants.ts` defining the canonical module list matching Figure `5.28` (`employee`, `org_unit`, `role`, `course`, `course_assignment`, `course_homework`, `quiz`, `quiz_assignment`, `tag`, `media`, `site_settings`, `notification_settings`, `audit_log`, `email_log`, `certificate`, `announcement`, `dashboard`) and which CRUD actions each module supports (e.g. `course_homework` has `view` & `update` only; `quiz_assignment` has `view`, `create`, `delete`).
- [ ] **Step 3:** Implement `PermissionsGuard` checking: (a) System Admin (`isSystemAdmin` or legacy `user.role === 'admin'`) bypasses all module checks, (b) otherwise validates user's aggregated `Role.permissions[module][action] === true`, returning `403 Forbidden` if missing.
- [ ] **Step 4:** Update `backend/scripts/seed-demo.cjs` to seed sample org tree (`Trụ sở chính`, `HQ Văn phòng / 辦公室`, `HQ MKT / 行銷部`, stores `T002`, `T003`, `T006`), assign roles & MBTI types (`INTJ`, `INTP`, `INFP`) to demo accounts.
- [ ] **Step 5:** Run `pnpm db:generate`, `pnpm db:migrate`, `pnpm db:seed`, and `pnpm --filter lets-learn build`.

### Task 5: Backend APIs for Org Units, Enterprise Users (Quota + Admin Transfer) & Roles Matrix

**Files:**
- Create: `backend/src/admin/org-units/org-units.controller.ts`
- Create: `backend/src/admin/org-units/org-units.service.ts`
- Create: `backend/src/admin/org-units/dto/org-unit.dto.ts`
- Create: `backend/src/admin/roles/roles.controller.ts`
- Create: `backend/src/admin/roles/roles.service.ts`
- Create: `backend/src/admin/roles/dto/role.dto.ts`
- Modify: `backend/src/admin/admin.controller.ts` & `backend/src/admin/admin.service.ts` (upgrade `/admin/users*` endpoints)
- Create: `backend/src/users/dto/update-user.dto.ts` (fix missing `class-validator` decorators!)
- Test: `backend/test/admin-org-rbac.e2e-spec.ts`

**Interfaces:**
- Org Units API (`/admin/org-units`):
  - `GET /admin/org-units?search=&page=&pageSize=` → hierarchical tree + flat list with `memberCount` and `manager` summary.
  - `POST /admin/org-units` → creates unit (`nameI18n`, `type`, `code`, `parentId`, `address`, `phone`, `active`); if optional `managerAccount` (`fullName`, `username`, `jobTitle`, `email?`, `password`) is provided, atomically creates the manager user (enforcing quota + unique username) and links `managerUserId` inside `$transaction` (matching Figure `5.24`).
  - `PATCH /admin/org-units/:id` → update unit; prevents circular `parentId` ancestry (`400`).
  - `PATCH /admin/org-units/:id/reorder` → swap `sortOrder` up/down among siblings (`Hình 5.23` up/down arrow buttons).
  - `DELETE /admin/org-units/:id` → blocks (`409`) if unit has child units or assigned users.
  - `POST /admin/org-units/import` → CSV bulk import units.
- Roles API (`/admin/roles`):
  - `GET /admin/roles` → ordered by `level ASC` with `userCount`.
  - `POST /admin/roles` & `PATCH /admin/roles/:id` → enforces actor's highest level `< target.level`; blocks editing `isSystemAdmin` permissions.
  - `PATCH /admin/roles/reorder` → reorders non-admin roles (`level 2..N`, keeping Level 1 pinned).
  - `PATCH /admin/roles/:id/set-default` → sets `isDefault = true` on target and `false` on all others inside `$transaction`.
  - `DELETE /admin/roles/:id` → blocks (`409`) if `isSystemAdmin`, `isDefault`, or assigned to any user.
- Enterprise Users API (`/admin/users`):
  - `GET /admin/users?paginated=true&search=&orgUnitId=&status=&contentLanguage=&page=&pageSize=` → returns `{ items, pagination, quota: { used, limit, activeCount, suspendedCount, totalCount }, mbti: { tested, untested, extrovertCount, introvertCount } }` (preserving array return when unpaginated!).
  - `GET /admin/users/:id`, `POST /admin/users`, `PATCH /admin/users/:id`, `PATCH /admin/users/:id/status` (`active: true/false`), `GET /admin/users/export.csv`, `POST /admin/users/import`.
  - `POST /admin/users/:id/transfer-admin` → System Admin ONLY; atomically moves Level 1 `system_admin` role and `User.role = 'admin'` from current actor to target active user (giving previous admin the tenant's default role if they hold no other role), matching Figure `5.26`.
  - Enforce quota on create/reactivate (`used >= limit` → `409 Conflict`, excluding System Admin) and auto-suspend scheduled check when `leaveDate <= now`.
  - Enforce hierarchy rule: lower-level user cannot create/edit/suspend higher-level user (`403`).

- [ ] **Step 1:** Implement `OrgUnitsService` & `OrgUnitsController` with cycle prevention, sibling reordering, transactional manager account creation, and CSV import.
- [ ] **Step 2:** Implement `RolesService` & `RolesController` with pinned Level 1 guard, default-role atomicity, and full permission matrix persistence.
- [ ] **Step 3:** Upgrade `AdminService` user methods + properly decorated `UpdateUserDto` (`@IsOptional()`, `@IsString()`, etc.) with quota enforcement, MBTI stats aggregation, CSV export/import, hierarchy checks, and transactional `transferAdmin`.
- [ ] **Step 4:** Write `backend/test/admin-org-rbac.e2e-spec.ts` covering: hierarchy block (`403`), quota block (`409`), sole-admin protection (`409`), atomic admin transfer, circular org-unit block (`400`), and default role switching.
- [ ] **Step 5:** Run `pnpm --filter lets-learn build`, `tsc --noEmit`, and live isolated-schema API verification script.

### Task 6: Frontend Pages for Org Tree (`/admin/org-units`), Enterprise Users (`/admin/users`, `/admin/users/[id]`) & RBAC Matrix (`/admin/roles`)

**Files:**
- Create: `frontend/lib/i18n/admin-org-rbac.ts`
- Create: `frontend/app/admin/org-units/page.tsx`
- Create: `frontend/components/admin/org-units/OrgUnitModal.tsx`
- Modify: `frontend/app/admin/users/page.tsx`
- Create: `frontend/app/admin/users/[id]/page.tsx`
- Create: `frontend/app/admin/roles/page.tsx`
- Create: `frontend/app/admin/roles/[id]/page.tsx` (handles both `new` and existing role IDs)

**Interfaces:**
- Consumes: `/admin/org-units`, `/admin/users`, `/admin/roles`, `MultiLangInput`, `AdminPagination`, `ConfirmActionDialog`.
- Visual fidelity to screenshots:
  - `/admin/org-units` (`Hình 5.23`–`5.24`): expandable tree rows showing unit code, member count, manager, active green badge, up/down reorder + edit + delete icons; `Nhập` (CSV) + `+ Thêm đơn vị` modal including optional `Người phụ trách` creation block.
  - `/admin/users` (`Hình 5.25`–`5.26`): red/neutral Quota warning card (`Đã dùng X / giới hạn Y`), MBTI E/I horizontal ratio bar, 3 filter dropdowns (`Đơn vị trực thuộc`, `Trạng thái tài khoản`, `Ngôn ngữ nội dung`), `Xuất danh sách` / `Nhập` / `+ Thêm tài khoản` (disabled when quota full), table with multi-role chips, MBTI badge, inline `Chỉnh sửa` & `Đình chỉ`/`Kích hoạt` buttons; `/admin/users/[id]` edit page with Basic Info card, Login Credentials card (username read-only + reset password), and Danger card `Chuyển giao Admin` with double confirmation.
  - `/admin/roles` (`Hình 5.27`–`5.28`): 6-tier table with lock icon on Level 1, drag/reorder handle on Levels 2+, `Đặt làm mặc định` button, and Role Matrix editor with column-header toggle + row `Chọn tất cả` buttons.

- [ ] **Step 1:** Create `frontend/lib/i18n/admin-org-rbac.ts` with complete `vi` and `zh-TW` dictionaries.
- [ ] **Step 2:** Build `/admin/org-units` page + `OrgUnitModal.tsx` (with expandable child rows, sibling up/down arrows, and optional manager account creation).
- [ ] **Step 3:** Upgrade `/admin/users` (quota banner, MBTI bar, filters, CSV export/import, pagination) and create `/admin/users/[id]` edit + Transfer Admin page.
- [ ] **Step 4:** Build `/admin/roles` list + `/admin/roles/[id]` RBAC matrix editor (supporting both create and edit).
- [ ] **Step 5:** Run `pnpm --filter lets-learn-web-frontend lint`, `tsc --noEmit`, and `next build`.

---

## Phase 2 — Multi-Language Tags & Media Library (Section 5.4)

### Task 7: Backend & Frontend for Multi-Language Tag Management (`/admin/tags`)

**Files:**
- Modify: `backend/prisma/schema.prisma` (add `Tag`, `CourseTag`, `QuestionTag` models)
- Create: `backend/prisma/migrations/<timestamp>_add_tags_and_media/migration.sql` (combined with Task 8 schema or separate)
- Create: `backend/src/admin/tags/tags.controller.ts` & `tags.service.ts` & `dto/tag.dto.ts`
- Create: `frontend/lib/i18n/admin-tags-media.ts`
- Create: `frontend/app/admin/tags/page.tsx`

**Interfaces:**
- API `/admin/tags`:
  - `GET /admin/tags?search=&page=&pageSize=` → `{ items: [{ id, nameI18n, courseCount, questionCount, createdAt }], pagination }`
  - `POST /admin/tags` (`{ nameI18n: { vi?, 'zh-TW'?, en? } }`) — validates at least one non-empty language.
  - `PATCH /admin/tags/:id`, `DELETE /admin/tags/:id` (removes tag relations safely with confirmation showing usage counts).
- UI (`Hình 5.22`): Search input, `+ Thêm thẻ mới` button opening `MultiLangInput` modal, expandable accordion rows showing `Tình hình sử dụng: Khóa học N · Câu hỏi M`, edit/delete icons, pagination.

- [ ] **Step 1:** Add `Tag`, `CourseTag`, `QuestionTag` models to `backend/prisma/schema.prisma`.
- [ ] **Step 2:** Implement `TagsController` & `TagsService` with search across JSON `nameI18n` values, usage counts, and duplicate-name guard.
- [ ] **Step 3:** Build `/admin/tags` matching Figure `5.22` with bilingual labels and expandable usage breakdown.
- [ ] **Step 4:** Verify backend build, frontend lint/type-check, and live CRUD on PostgreSQL.

### Task 8: Media Library Backend (Pluggable S3 / Local Disk + 7-Day Cleanup) & Frontend (`/admin/media` + `<MediaPickerModal />`)

**Files:**
- Modify: `backend/prisma/schema.prisma` (add `MediaFolder`, `MediaAsset`, `MediaCategory` enum)
- Create: `backend/src/storage/storage.service.ts` (interface with `LocalDiskStorageDriver` default + `S3StorageDriver` activated when `S3_BUCKET` & credentials are configured)
- Create: `backend/src/admin/media/media.controller.ts`, `media.service.ts`, `media-cleanup.worker.ts`
- Create: `frontend/app/admin/media/page.tsx`
- Create: `frontend/components/admin/media/MediaPickerModal.tsx`

**Interfaces:**
- Prisma `MediaFolder`: `id`, `name`, `parentId?`, `isLocked Boolean @default(false)`, `createdAt`. Seed locked system folders (`certificates`, `Khóa học`, `共用資料`).
- Prisma `MediaAsset`: `id`, `folderId?`, `originalName`, `storageKey`, `mimeType`, `sizeBytes BigInt`, `category` (`MEDIA` | `VIDEO_TRANSCODE` | `HOMEWORK_SIGNATURE` | `EXPORT`), `url`, `ownerCourseId?`, `scheduledDeleteAt?`, `createdById?`, `createdAt`.
- API `/admin/media`:
  - `GET /admin/media?folderId=&search=&category=` → `{ breadcrumbs, folders, assets (with inUse boolean), storageSummary: { totalBytes, breakdownByCategory } }`
  - `POST /admin/media/folders`, `PATCH /admin/media/folders/:id`, `DELETE /admin/media/folders/:id` (blocks locked/non-empty folders)
  - `POST /admin/media/upload` (multipart file upload with MIME + size validation; serves local files securely via `GET /media/:key`)
  - `POST /admin/media/assets/move` (cut/paste), `POST /admin/media/assets/copy`, `DELETE /admin/media/assets/:id` (warns/blocks if `inUse`).
- Reusable Frontend Component: `<MediaPickerModal open onClose onSelect={(asset) => void} accept={['image/*']} multiple={false} />` — used by Course Cover, Chapter Media/Attachments, Site Logo/Default Covers, Watermark Image, and AI Course Wizard!

- [ ] **Step 1:** Add `MediaFolder` and `MediaAsset` to Prisma schema, create and deploy migration.
- [ ] **Step 2:** Implement `StorageService` (local disk under `backend/uploads/` by default, S3-compatible client when `S3_BUCKET` env vars are provided) + `MediaService` + hourly `MediaCleanupWorker` deleting assets where `scheduledDeleteAt <= now` and not referenced.
- [ ] **Step 3:** Build `/admin/media` matching Figure `5.21` (blue 7-day auto-delete notice banner, explorer toolbar back/forward/refresh/new-folder/upload/delete/copy/cut/paste/preview, list & grid view switcher, `Đang dùng` badge, image/PDF/video preview modal).
- [ ] **Step 4:** Build reusable `<MediaPickerModal />` component and wire it into `CreateCourseModal` / `EditCourseModal` cover image selector.
- [ ] **Step 5:** Verify upload, folder creation, copy/move, delete protection, and storage summary endpoint live against PostgreSQL.

---

## Phase 3 — Full Course Management, 5-Tab Course Builder, Programs, Assignments & AI Wizard (Section 5.2)

### Task 9: Extend Prisma Schema for Chapters, Homework, Learning Programs, Enrollments & AI Jobs

**Files:**
- Modify: `backend/prisma/schema.prisma`
- Create: `backend/prisma/migrations/<timestamp>_course_builder_programs_homework/migration.sql`

**Interfaces:**
- `Course` additions:
  - `deliveryMode CourseDeliveryMode @default(ONLINE)` (`ONLINE` | `OFFLINE`, immutable after create)
  - `enrollmentMode CourseEnrollmentMode @default(PUBLIC)` (`PUBLIC` | `ASSIGNED_ONLY` | `APPROVAL_REQUIRED`)
  - `creationMethod CourseCreationMethod @default(MANUAL)` (`MANUAL` | `AI`)
  - `primaryLanguage String?` (`vi` | `zh-TW` | `en`)
  - `certificateTemplateId String?`, `surveyTemplateId String?`
  - `learnerDisplayOrder Int @default(0)`
  - `publishedAt DateTime?`
  - Homework config fields: `homeworkEnabled Boolean @default(false)`, `homeworkPrompt String?`, `homeworkDueAt DateTime?`, `homeworkRequiredForCompletion Boolean @default(false)`, `homeworkAllowResubmitBeforeReview Boolean @default(true)`, `homeworkResubmitDays Int @default(7)`, `homeworkGraderIds Json @default("[]")`
- `Lesson` (Chapter) additions matching Figure `5.9`:
  - `description String?`, `minReadMinutes Int @default(0)`, `videoCompletionPercent Int @default(100)`, `glossaryJson Json @default("[]")` (`Array<{ term: string; definition: string }>`), `primaryMediaId String?`, `attachmentMediaIds Json @default("[]")`, `vectorizedAt DateTime?`, `contentHash String?`
- New models:
  - `LearningProgram` (`id`, `code?`, `title`, `description?`, `coverUrl?`, `status CourseStatus`, `enrollmentMode`, `certificateTemplateId?`, `createdAt`, `updatedAt`) + `LearningProgramCourse` (`programId`, `courseId`, `order`, `isRequired`)
  - `CourseAssignmentRule` (`id`, `courseId?`, `programId?`, `targetType: GROUP | INDIVIDUAL`, `orgUnitIds Json`, `roleIds Json`, `userIds Json`, `policy: AUTO_ENROLL | SELF_ENROLL | APPROVAL_REQUIRED`, `dueAt?`, `note?`, `createdById`, `createdAt`)
  - `EnrollmentRequest` (`id`, `userId`, `courseId?`, `programId?`, `status: PENDING | APPROVED | REJECTED`, `reason?`, `reviewedById?`, `reviewedAt?`, `reviewNote?`, `createdAt`)
  - `AiUsageLog` (`id`, `userId?`, `courseId?`, `feature: COURSE_WIZARD | QUESTION_GEN | VECTORIZE | STUDY_COACH`, `model`, `promptTokens`, `completionTokens`, `totalTokens`, `points Float`, `createdAt`) — note: spec formula `1 điểm = 10,000 tokens`.

- [ ] **Step 1:** Update `backend/prisma/schema.prisma` with all fields and relations above.
- [ ] **Step 2:** Create migration SQL, run `pnpm db:generate` and `pnpm db:migrate`, verify zero drift via `pnpm db:migrate:status`.

### Task 10: Course Builder 5-Tab Editor (`/admin/courses/new` & `/admin/courses/[id]`)

**Files:**
- Create: `backend/src/admin/courses/course-builder.controller.ts` & `course-builder.service.ts`
- Create: `frontend/app/admin/courses/new/page.tsx` (2-step manual creation wizard — `Hình 5.7`)
- Create: `frontend/app/admin/courses/[id]/page.tsx` (5-tab Course Detail Editor — `Hình 5.8`–`5.11`)
- Create: `frontend/components/admin/courses/builder/BasicSettingsTab.tsx`
- Create: `frontend/components/admin/courses/builder/ChaptersTab.tsx`
- Create: `frontend/components/admin/courses/builder/AssessmentsLinkTab.tsx`
- Create: `frontend/components/admin/courses/builder/HomeworkTab.tsx`
- Create: `frontend/components/admin/courses/builder/AiUsageTab.tsx`

**Interfaces:**
- Backend endpoints:
  - `PUT /admin/courses/:id/chapters/reorder` (`{ orderedIds: string[] }`)
  - `POST /admin/courses/:id/chapters`, `PATCH /admin/courses/:id/chapters/:chapterId`, `DELETE /admin/courses/:id/chapters/:chapterId`
  - `POST /admin/courses/:id/vectorize` (computes normalized text chunks / embeddings metadata and marks `vectorizedAt = now` + logs `AiUsageLog`)
  - `PATCH /admin/courses/:id/homework` (updates homework fields + graders)
  - `GET /admin/courses/:id/ai-usage` (token breakdown from `AiUsageLog`)
- Frontend UI fidelity:
  - `BasicSettingsTab` (`Hình 5.8`): `<MediaPickerModal />` cover 16:9, Title, Description, immutable Delivery Mode pill (`Trực tuyến` / `Trực tiếp`), Publish Status, Enrollment Mode, Primary Language, Auto-certificate switch + Template select, Survey Template, Skill Tags multi-select + inline create.
  - `ChaptersTab` (`Hình 5.9`): Yellow alert banner when any chapter has `!vectorizedAt` with `[+ Phân tích cả khóa học]` button; 2-column split: left drag-and-drop chapter cards (order badge, read time pill, type pill, vectorization status pill, edit/delete); right form (Title, Description, Min read time hours + minutes, Video completion `%`, dynamic Glossary terms rows, Primary media picker PDF/MP4/MP3, Multi-attachments picker, Rich Text editor).
  - `AssessmentsLinkTab` (`Hình 5.10`): Lists linked assessments (Pre/Chapter/Post) with quick link button `Đến Quản lý bài kiểm tra để chỉ định`.
  - `HomeworkTab` (`Hình 5.11`): Switch `Đã bật bài tập`, prompt textarea, deadline datetime, switches `Bài tập phải được duyệt mới hoàn thành khóa học` & `Cho phép nộp lại trước khi duyệt`, resubmit days input (`7`), grader multi-picker `+ Thêm người phụ trách`.

- [ ] **Step 1:** Implement `CourseBuilderController` & `CourseBuilderService` with DTO validation and transactional chapter reordering/vectorization.
- [ ] **Step 2:** Build `/admin/courses/new` (2-step wizard matching Figure `5.7`) and `/admin/courses/[id]` with the 5 tabs matching Figures `5.8`–`5.11`.
- [ ] **Step 3:** Connect Quick-View Drawer's `Chỉnh sửa khóa học` button and Course Table's `Edit` action to navigate cleanly to `/admin/courses/[id]` (keeping quick modal edit optional or superseded by full editor).
- [ ] **Step 4:** Verify creating an ONLINE course, adding & reordering chapters, saving glossary/homework settings, and vectorizing live on PostgreSQL.

### Task 11: Course Sub-Tabs (Programs, Assignments, Enrollment Approval, Learner Order)

**Files:**
- Create: `backend/src/admin/programs/programs.controller.ts` & `programs.service.ts`
- Create: `backend/src/admin/assignments/course-assignments.controller.ts` & `course-assignments.service.ts`
- Modify: `frontend/app/admin/courses/page.tsx` (add 5 sub-tabs matching Figure `5.3`: `Danh sách khóa học`, `Danh sách chương trình`, `Phân công khóa học`, `Phân công chương trình`, `Đơn đăng ký`; add Tag & Language filters + `Thứ tự cho học viên` modal + `[+ Tạo khóa học]` dropdown menu `Hình 5.5`)
- Create: `frontend/components/admin/courses/ProgramsTab.tsx`
- Create: `frontend/components/admin/courses/CourseAssignmentsTab.tsx`
- Create: `frontend/components/admin/courses/EnrollmentRequestsTab.tsx`
- Create: `frontend/components/admin/courses/LearnerOrderModal.tsx`

**Interfaces:**
- APIs:
  - `/admin/programs`: full CRUD + ordered courses list (`GET/POST/PATCH/DELETE`).
  - `/admin/course-assignments`: `GET`, `POST` (expands OrgUnit/Role/User selection into `Enrollment` records when `policy === 'AUTO_ENROLL'`, persists rule so future new hires in selected OrgUnit/Role can inherit assignment), `DELETE`.
  - `/admin/enrollment-requests`: `GET?status=PENDING`, `POST /:id/approve` (creates active `Enrollment` + queues approval email), `POST /:id/reject` (stores `reviewNote` + queues rejection email).
  - `PUT /admin/courses/learner-order` (`{ orderedIds: string[] }`).

- [ ] **Step 1:** Implement `ProgramsService`, `CourseAssignmentsService`, and Enrollment Request approval endpoints.
- [ ] **Step 2:** Upgrade `/admin/courses/page.tsx` with the 5 horizontal sub-tabs, Tag & Language filter dropdowns, Creation Method badge (`Tạo thủ công` / `Tạo bằng AI`), `Thứ tự cho học viên` modal, and `[+ Tạo khóa học]` dropdown (`Khóa học do AI tạo` → `/admin/courses/ai-wizard`, `Tạo khóa học thủ công` → `/admin/courses/new`).
- [ ] **Step 3:** Build `ProgramsTab`, `CourseAssignmentsTab`, `EnrollmentRequestsTab`, and `LearnerOrderModal`.
- [ ] **Step 4:** Verify end-to-end program creation, group assignment, and enrollment approval flows on PostgreSQL.

### Task 12: AI Course Wizard — 5-Step Course Generator (`/admin/courses/ai-wizard`)

**Files:**
- Create: `backend/src/ai/ai-course-wizard.service.ts`
- Create: `backend/src/admin/courses/ai-wizard.controller.ts`
- Create: `frontend/app/admin/courses/ai-wizard/page.tsx`

**Interfaces:**
- Endpoints under `/admin/courses/ai-wizard`:
  - `POST /outline`: accepts `{ topic, sourceText (max 200,000 chars), mediaAssetIds, difficulty, primaryLanguage, additionalLanguages (max 3) }` → calls OpenRouter (`OPENROUTER_API_KEY`, falls back with clear `503` config error if unset), extracts text from attached TXT/DOCX/PDF media files, returns editable chapter outline, logs `AiUsageLog`.
  - `POST /generate-content`: accepts `{ outline, stylePrompt, detailLevel, primaryLanguage }` → generates rich chapter content & glossary terms, logs `AiUsageLog`.
  - `POST /generate-quiz`: generates candidate multiple-choice questions from generated chapters, logs `AiUsageLog`.
  - `POST /finalize`: persists `Course` (`creationMethod: 'AI'`, `status: DRAFT | PUBLISHED`) + `Lesson`s + optional `Assessment` in a single `$transaction`.
- UI (`Hình 5.6`): 5-step horizontal stepper (`1. Nhập nguồn`, `2. Dàn ý chương`, `3. Câu lệnh nội dung`, `4. Tạo bài kiểm tra`, `5. Kết quả tạo`), yellow cost notice pill (`Sử dụng tính năng AI này có thể phát sinh thêm chi phí`), media library file picker for reference docs, difficulty/language dropdowns.

- [ ] **Step 1:** Implement `AiCourseWizardService` using existing OpenRouter config + structured JSON schema parsing + `AiUsageLog` accounting (`points = totalTokens / 10000`).
- [ ] **Step 2:** Implement `AiWizardController` with DTO limits (`MaxLength(200000)` on `sourceText`, max 3 additional languages) and transactional `/finalize`.
- [ ] **Step 3:** Build the 5-step `/admin/courses/ai-wizard` UI matching Figure `5.6` with editable outline/content/quiz preview and clear missing-API-key banner.
- [ ] **Step 4:** Verify `/finalize` transaction and token logging live against PostgreSQL.

---

## Phase 4 — Assessments, Shared Question Bank & Bulk Import (Section 5.3)

### Task 13: Backend Schema & APIs for Assessments, Question Bank, Course Links, Assignments & Excel/CSV Bulk Import

**Files:**
- Modify: `backend/prisma/schema.prisma` (add `Question`, `Assessment`, `AssessmentQuestion`, `CourseAssessmentLink`, `AssessmentAssignment`, `AssessmentAttempt` models)
- Create: `backend/prisma/migrations/<timestamp>_assessments_and_question_bank/migration.sql`
- Create: `backend/src/admin/assessments/assessments.module.ts`
- Create: `backend/src/admin/assessments/questions.controller.ts` & `questions.service.ts`
- Create: `backend/src/admin/assessments/assessments.controller.ts` & `assessments.service.ts`
- Create: `backend/src/admin/assessments/question-import.service.ts` (CSV/XLSX parser — add `exceljs` or pure CSV + zip XLSX parser; max 2,000 rows, max 10 MB, header-name matching regardless of column order matching Figure `5.20`)
- Test: `backend/test/admin-assessments.e2e-spec.ts`

**Interfaces:**
- Question Bank API (`/admin/questions`):
  - `GET /admin/questions?search=&type=&language=&tagId=&page=&pageSize=`
  - `POST /admin/questions` (`type: SINGLE_CHOICE | MULTIPLE_CHOICE | BOOLEAN`, `prompt`, `options: string[]`, `correctIndices: number[]`, `explanation?`, `language?`, `tagIds: string[]`)
  - `PATCH /admin/questions/:id`, `DELETE /admin/questions/:id` (blocks if referenced or detaches with warning)
  - `GET /admin/questions/import-template` (downloads `.csv`/`.xlsx` template)
  - `POST /admin/questions/import/preview` (validates rows, flags errors, optionally detects duplicates against existing bank)
  - `POST /admin/questions/import/commit` (bulk inserts validated rows in `$transaction`)
  - `POST /admin/questions/ai-generate` (generates questions into bank + logs `AiUsageLog`)
- Assessments API (`/admin/assessments`):
  - `GET /admin/assessments?search=&status=&visibility=&language=&page=&pageSize=` (includes `questionCount`, `totalPoints`, `linkedCourseCount`)
  - `GET /admin/assessments/:id`, `POST /admin/assessments`, `PATCH /admin/assessments/:id`, `DELETE /admin/assessments/:id`
  - **Hard validation rule (`Hình 5.13`):** Publishing (`status === 'PUBLISHED'`) when `graded === true` and `sum(questions.points) < passScore` MUST fail with `400 Bad Request` (`Total question points cannot be less than passing score`).
  - `PUT /admin/assessments/:id/questions` (`{ items: [{ questionId, points, order }] }`)
  - `POST /admin/assessments/:id/course-links` (`{ courseId, placement: 'PRE_COURSE' | 'CHAPTER' | 'POST_COURSE', chapterId? }`), `DELETE /admin/assessments/:id/course-links/:linkId`
  - `GET /admin/assessments/:id/assignments`, `POST /admin/assessments/:id/assignments` (by OrgUnit/Role group or User list + `dueAt` + `note`, only for `ASSIGNED_ONLY` or any exam)

- [ ] **Step 1:** Add Assessment & Question Bank models to `schema.prisma`, create & apply migration.
- [ ] **Step 2:** Implement `QuestionsService` + `QuestionImportService` (preview + duplicate-skip + commit, enforcing 2,000-row & 10 MB caps).
- [ ] **Step 3:** Implement `AssessmentsService` enforcing `totalPoints >= passScore` on publish, course placement links (`PRE_COURSE`/`CHAPTER`/`POST_COURSE`), and group/individual assignments.
- [ ] **Step 4:** Write `backend/test/admin-assessments.e2e-spec.ts` covering all rules including `totalPoints < passScore` rejection (`400`) and bulk import preview/commit.
- [ ] **Step 5:** Build, type-check, and run live isolated-schema verification.

### Task 14: Frontend Pages for Assessments (`/admin/assessments`) & Bulk Question Import (`/admin/assessments/import`)

**Files:**
- Create: `frontend/lib/i18n/admin-assessments.ts`
- Create: `frontend/app/admin/assessments/page.tsx` (4 tabs: `Bài kiểm tra`, `Ngân hàng câu hỏi`, `Tạo câu hỏi bằng AI`, `Phân công bài kiểm tra`)
- Create: `frontend/components/admin/assessments/AssessmentEditDrawer.tsx` (4-tab right-side Drawer matching Figures `5.13`–`5.16`)
- Create: `frontend/components/admin/assessments/QuestionBankTab.tsx` + `QuestionFormModal.tsx` (`Hình 5.18`–`5.19`)
- Create: `frontend/components/admin/assessments/AiQuestionGeneratorTab.tsx`
- Create: `frontend/components/admin/assessments/AssessmentAssignmentsTab.tsx` (`Hình 5.17`)
- Create: `frontend/app/admin/assessments/import/page.tsx` (`Hình 5.20`)

**Interfaces:**
- Visual fidelity to screenshots:
  - `AssessmentEditDrawer` (`Hình 5.13`–`5.16`):
    - Tab 1 `Thiết lập cơ bản`: Title, Description, Language, Time limit toggle + minutes, Graded toggle + Passing score + live yellow alert when `totalPoints < passScore` disabling Publish, 4 radio cards for Answer Reveal Rule (`Luôn hiển thị`, `Hiện khi đạt`, `Hiện khi đạt tối đa`, `Không hiển thị`), Allow Retake toggle, Assigned-only visibility toggle, Draft toggle.
    - Tab 2 `Chỉnh sửa câu hỏi`: Summary pill `N câu · Tổng X điểm · Đạt Y điểm`, `+ Thêm từ ngân hàng` picker modal, per-question inline points input & remove button.
    - Tab 3 `Liên kết khóa học`: Course selector + Placement dropdown (`Bài kiểm tra trước khóa`, `Bài kiểm tra chương`, `Bài kiểm tra sau khóa`) + Chapter selector + `+ Thêm liên kết`.
    - Tab 4 `Phân công nhân viên`: Read-only list of assigned learners + shortcut to `Phân công bài kiểm tra` tab.
  - `QuestionFormModal` (`Hình 5.19`): Segmented type picker (`Một đáp án`, `Nhiều đáp án`, `Đúng/Sai`), prompt textarea, clickable check circles marking correct answer(s), `+ Thêm lựa chọn`, Explanation textarea, Language select, Tag multi-select + inline new tag input.
  - `/admin/assessments/import` (`Hình 5.20`): Red warning callout about verifying correct answer column, `Tải mẫu nhập liệu`, drag-and-drop `.csv`/`.xlsx` dropzone, `Đối chiếu với ngân hàng hiện có, bỏ qua câu hỏi trùng` checkbox, preview table before commit.

- [ ] **Step 1:** Create `frontend/lib/i18n/admin-assessments.ts` (`vi` / `zh-TW`).
- [ ] **Step 2:** Build `/admin/assessments/page.tsx` with the 4 tabs + `AssessmentEditDrawer.tsx`.
- [ ] **Step 3:** Build `QuestionBankTab.tsx`, `QuestionFormModal.tsx`, `AiQuestionGeneratorTab.tsx`, `AssessmentAssignmentsTab.tsx`, and `/admin/assessments/import/page.tsx`.
- [ ] **Step 4:** Verify lint, `tsc --noEmit`, and `next build`.

---

## Phase 5 — Site Settings/Watermark, Notification Rules, Certificates/Surveys & Announcements (Section 5.7)

### Task 15: Backend Schema & APIs for Site Settings, Notification Settings, Certificate/Survey Templates & Announcements

**Files:**
- Modify: `backend/prisma/schema.prisma`
- Create: `backend/prisma/migrations/<timestamp>_settings_certs_announcements/migration.sql`
- Create: `backend/src/admin/settings/site-settings.controller.ts` & `site-settings.service.ts`
- Create: `backend/src/admin/settings/notification-settings.controller.ts` & `notification-settings.service.ts`
- Create: `backend/src/admin/certificates/certificates-admin.controller.ts` & `certificates-admin.service.ts`
- Create: `backend/src/admin/announcements/announcements.controller.ts` & `announcements.service.ts`

**Interfaces:**
- `SiteSettings` (singleton `id = "default"`): `siteName`, `companySubdomain`, `showLogo`, `logoUrl`, `defaultCourseCoverUrl`, `defaultProgramCoverUrl`, `mbtiEnabled`, `videoIdleTimeoutSeconds` (default 900), `watermarkEnabled`, `watermarkStyle` (`DIAGONAL_TILE` | `CENTER` | `IMAGE`), `watermarkOpacity` (`LIGHT` | `MEDIUM` | `DARK`), `watermarkFields` (Json array of `employeeCode` | `fullName` | `viewDate` | `image`), `watermarkCustomText` (max 40 chars), `watermarkImageUrl`, `updatedAt`.
  - Endpoints: `GET /admin/settings`, `PATCH /admin/settings`, `POST /admin/settings/reset-defaults`, plus public read `GET /site-settings/public` (for header logo, site name, watermark config in learner player).
- `NotificationSettings` (singleton `id = "default"`): 7 boolean event switches (`courseExpiring`, `certificateExpiring`, `announcementPublished`, `homeworkRejected`, `enrollmentPending`, `enrollmentApproved`, `enrollmentRejected`), `courseReminderDaysBefore` (default 3), `certReminderDaysBefore` (default 30), `bccContactEmailEnabled`, `notificationEmails` (Json `string[]`, max 10 validated emails).
  - Endpoints: `GET /admin/notification-settings`, `PATCH /admin/notification-settings`.
- `CertificateTemplate` (`id`, `nameI18n`, `isDefault`, `status: ACTIVE | ARCHIVED`, `backgroundUrl?`, `configJson`) + `SurveyTemplate` (`id`, `nameI18n`, `isDefault`, `questionsJson`) + `Certificate` (`approvalStatus: PENDING | APPROVED | REJECTED`, `approvedById?`) + `SiteSettings.autoIssueCertificates Boolean @default(true)`.
  - Endpoints: `/admin/certificates/settings`, `/admin/certificates/templates` (CRUD + set default + archive), `/admin/certificates/approvals` (list + approve/reject), `/admin/surveys/templates` (CRUD + set default).
- `Announcement`: `id`, `title`, `contentHtml` (sanitized, max 30,000 chars), `targetType: ALL | CUSTOM`, `targetOrgUnitIds`, `targetRoleIds`, `targetUserIds`, `status: DRAFT | PUBLISHED`, `publishedAt?`, `createdById`, `createdAt`, `updatedAt`.
  - Endpoints: `GET /admin/announcements?search=&status=&page=&pageSize=`, `POST /admin/announcements`, `PATCH /admin/announcements/:id`, `POST /admin/announcements/:id/publish` (creates in-app `Notification` rows + queues emails if `NotificationSettings.announcementPublished === true`), `DELETE /admin/announcements/:id`.

- [ ] **Step 1:** Add `SiteSettings`, `NotificationSettings`, `CertificateTemplate`, `SurveyTemplate`, `Announcement`, and `Certificate.approvalStatus` to `schema.prisma`; create and apply migration.
- [ ] **Step 2:** Implement `SiteSettingsService`, `NotificationSettingsService`, `CertificatesAdminService`, and `AnnouncementsService` (with HTML sanitization on `Announcement.contentHtml` and email notification integration).
- [ ] **Step 3:** Build, type-check, and verify all 4 settings/content API groups live on PostgreSQL.

### Task 16: Frontend Pages for `/admin/settings`, `/admin/notification-settings`, `/admin/certificates` & `/admin/announcements`

**Files:**
- Create: `frontend/lib/i18n/admin-settings.ts`
- Create: `frontend/app/admin/settings/page.tsx` + `frontend/components/admin/settings/WatermarkPreview.tsx` (`Hình 5.29`)
- Create: `frontend/app/admin/notification-settings/page.tsx` (`Hình 5.30`)
- Create: `frontend/app/admin/certificates/page.tsx` (`Hình 5.33`)
- Create: `frontend/app/admin/announcements/page.tsx` + `frontend/components/admin/announcements/AnnouncementModal.tsx` (`Hình 5.34`)

**Interfaces:**
- Visual fidelity to screenshots:
  - `/admin/settings` (`Hình 5.29`): Header with `Khôi phục mặc định` & `Lưu cài đặt`; 2-column grid — Left: `Trang web` (site name, subdomain, logo switch + picker, default course & program cover pickers) & `Tính năng` (MBTI switch); Right: `Video & Khóa học` (idle timeout seconds) & `Hình mờ` (enable toggle, layout dropdown `Lát chéo`, 3-segment opacity `Nhạt | Vừa | Đậm`, checkboxes `Mã nhân viên / Họ tên / Ngày / Hình ảnh`, custom text max 40 chars, watermark image picker, and **live `WatermarkPreview` box** updating instantaneously!).
  - `/admin/notification-settings` (`Hình 5.30`): 3 stacked cards (`Sự kiện email` with 7 switches, `Thời điểm nhắc` with day inputs, `Bản lưu` with BCC toggle & multi-email tag input up to 10 addresses).
  - `/admin/certificates` (`Hình 5.33`): Outer tabs `Chứng chỉ` & `Mẫu khảo sát`; inner tabs under `Chứng chỉ`: `Cài đặt chứng chỉ` (`Tự động cấp` toggle, inline `Thêm mẫu` `MultiLangInput`, templates table with `Mặc định` pill & `Đang dùng`/`Đã lưu trữ` status) & `Duyệt chứng chỉ` queue.
  - `/admin/announcements` (`Hình 5.34`): Search/status filter + `+ Tạo thông báo` modal with Rich Text editor + `0 / 30000 ký tự` counter, `Toàn công ty` / `Chọn đối tượng` pill toggle, searchable pill pickers for `Đơn vị`, `Vai trò`, `Tài khoản`, footer buttons `Huỷ`, `Lưu bản nháp`, `Đăng ngay`.

- [ ] **Step 1:** Create `frontend/lib/i18n/admin-settings.ts` (`vi` / `zh-TW`).
- [ ] **Step 2:** Build `/admin/settings` + live `WatermarkPreview.tsx` (CSS diagonal tile rendering user preview sample `ID-E0001 · Nguyễn Văn A · 2026-12-07 · Tài liệu nội bộ`).
- [ ] **Step 3:** Build `/admin/notification-settings`, `/admin/certificates`, and `/admin/announcements` + `AnnouncementModal.tsx`.
- [ ] **Step 4:** Verify `eslint`, `tsc --noEmit`, and `next build`.

---

## Phase 6 — Admin Overview Telemetry, 5-Tab Learning Reports, Audit & Email Logs (Sections 5.1 & 5.7)

### Task 17: Backend Aggregation APIs for Overview, 5-Tab Learning Reports, Audit Logs & Email Logs

**Files:**
- Modify: `backend/prisma/schema.prisma` (add `smtpResponse String?`, `deliveryStatus String?` on `Notification` for SMTP `250 2.0.0 OK` tracking matching Figure `5.32`, plus `viewCount Int @default(1)` on `VideoProgress` for repeat-view analytics in Report Tab 4!)
- Create: `backend/prisma/migrations/<timestamp>_telemetry_and_email_logs/migration.sql`
- Create: `backend/src/admin/overview/admin-overview.controller.ts` & `admin-overview.service.ts`
- Create: `backend/src/admin/logs/admin-logs.controller.ts` & `admin-logs.service.ts`
- Modify: `backend/src/organizations/notifications.service.ts` (capture SMTP `info.response` into `Notification.smtpResponse`)

**Interfaces:**
- Overview & Reports API (`/admin/overview`):
  - `GET /admin/overview/summary` →
    - `orgHeadline: { totalUsers, totalOrgUnits }`
    - `aiTokens: { usedPoints, quotaPoints, breakdownByFeature, trend7d: [{ date, points }] }`
    - `mediaStorage: { totalBytes, limitBytes, breakdown: { media, videoTranscode, homeworkSignature, export } }`
    - `videoStreaming: { totalMinutes, videoMinutes, audioMinutes, activeViewers, periodStart, periodEnd }`
    - `security: { failedLogins24h, distinctFailedIps24h, writeEvents7d }`
    - `orgSnapshot: { byRole: [{ roleName, count }], byUnit: [{ unitName, count }], totals: { totalUsers, units, roles, activeUsers, suspendedUsers } }`
    - `activeUsersChart: { day: [...], week: [...], month: [...] }`
  - `GET /admin/overview/reports/progress?mode=course|chapter&orgUnitId=&courseId=&enrollmentType=&status=&search=&page=&pageSize=` + `/export.csv` (Tab 1 `Tiến độ xem`)
  - `GET /admin/overview/reports/assessments?...` + `/export.csv` (Tab 2 `Thống kê bài kiểm tra`)
  - `GET /admin/overview/reports/units?...` (Tab 3 `Thống kê theo đơn vị`)
  - `GET /admin/overview/reports/repeat-views?...` (Tab 4 `Thống kê xem` — `viewCount >= 2`)
  - `GET /admin/overview/reports/satisfaction?...` (Tab 5 `Mức độ hài lòng sau khóa học` — NPS + star ratings)
- Logs API (`/admin/audit-logs`, `/admin/email-logs`):
  - `GET /admin/audit-logs` + `GET /admin/audit-logs/export.csv`
  - `GET /admin/email-logs?startDate=&endDate=&kind=&status=&deliveryStatus=&recipient=&page=&pageSize=` → `{ summary: { sent, failed, delivered, bounced }, items, pagination }` + `POST /admin/email-logs/:id/retry` + `GET /admin/email-logs/export.csv`

- [ ] **Step 1:** Add `smtpResponse`, `deliveryStatus`, and `VideoProgress.viewCount` migration; update `NotificationsService` to store SMTP response strings (`250 2.0.0 OK ...`).
- [ ] **Step 2:** Implement `AdminOverviewService` aggregating real PostgreSQL counts/sums/groups with proper CSV formula-injection escaping (`csvCell`).
- [ ] **Step 3:** Implement `AdminLogsController` & `AdminLogsService` serving paginated `/admin/audit-logs` and `/admin/email-logs` + CSV exports + retry failed email.
- [ ] **Step 4:** Build, type-check, and verify all aggregation and CSV endpoints live against PostgreSQL.

### Task 18: Frontend Pages for Admin Overview (`/admin`), Audit Logs (`/admin/audit-logs`) & Email Logs (`/admin/email-logs`)

**Files:**
- Create: `frontend/lib/i18n/admin-overview-logs.ts`
- Modify: `frontend/app/admin/page.tsx` (`Hình 5.1`–`5.2`)
- Create: `frontend/components/admin/overview/ResourceTelemetryCards.tsx` (AI Token card + Media S3 stacked bar + Video Streaming card + 3 Security cards)
- Create: `frontend/components/admin/overview/LearningReportsPanel.tsx` (5 tabs: `Tiến độ xem`, `Thống kê bài kiểm tra`, `Thống kê theo đơn vị`, `Thống kê xem`, `Mức độ hài lòng sau khóa học` + CSV export)
- Create: `frontend/components/admin/overview/OrgAndActivitySection.tsx` (Org Snapshot horizontal bars + Active Users Day/Week/Month bar chart)
- Create: `frontend/app/admin/audit-logs/page.tsx` (`Hình 5.31`)
- Create: `frontend/app/admin/email-logs/page.tsx` (`Hình 5.32`)

**Interfaces:**
- Visual fidelity to screenshots:
  - `/admin` (`Hình 5.1`–`5.2`): Top eyebrow `TOÀN CÔNG TY · X NHÂN VIÊN · Y ĐƠN VỊ`, clean stacked white cards matching the exact order in Figures `5.1` & `5.2` (AI Token → Media Storage → Video Streaming → 3 Security cards linking to `/admin/audit-logs` → 5-Tab Learning Reports with KPI summary box & paginated table → 2-column bottom Org Snapshot + Active Users chart).
  - `/admin/audit-logs` (`Hình 5.31`): Multi-filter form card (`Thời gian bắt đầu/kết thúc`, `Loại thao tác`, `Kết quả`, `Email người thao tác`, `Nguồn`, `Loại tài nguyên`, `Tên tài nguyên`, `Tìm kiếm tổng hợp`, `Xóa` / `Áp dụng bộ lọc`), `Làm mới` + `Xuất CSV`, paginated log table.
  - `/admin/email-logs` (`Hình 5.32`): Yellow info banner explaining `"Đã gửi"` vs `"Kết quả gửi đến"`, filter card, 4 KPI counter tiles (`Đã gửi`, `Thất bại`, `Đã gửi đến`, `Trả lại / báo cáo`), table showing SMTP response codes & retry action.

- [ ] **Step 1:** Create `frontend/lib/i18n/admin-overview-logs.ts` (`vi` / `zh-TW`).
- [ ] **Step 2:** Rebuild `frontend/app/admin/page.tsx` using `ResourceTelemetryCards`, `LearningReportsPanel`, and `OrgAndActivitySection`.
- [ ] **Step 3:** Build `/admin/audit-logs/page.tsx` and `/admin/email-logs/page.tsx` with URL-synced filters and CSV download buttons.
- [ ] **Step 4:** Run full verification across both apps (`backend build`, `backend tsc --noEmit`, `frontend lint`, `frontend tsc --noEmit`, `frontend next build`, and live PostgreSQL smoke test across all 14 admin endpoints).

---

## Self-Review Coverage Matrix (Chapter 5 Spec → Plan Tasks)

| Chapter 5 Section & Figures | Covered By |
|---|---|
| **5.1** Admin Overview, AI Token, S3 Storage, Video Streaming, Login Security, 5-Tab Learning Reports, Org Snapshot & Active Users (`Hình 5.1`–`5.2`) | Tasks 2, 3, 8, 12, 17, 18 |
| **5.2** Course Management, 5 Sub-tabs, Quick View, Create Menu (AI/Manual), AI Course Wizard 5-Step, Manual 2-Step, Course Editor 5-Tab (Basic, Chapters + Vectorize, Assessments, Homework, AI Usage) (`Hình 5.3`–`5.11`) | Tasks 9, 10, 11, 12 *(building on shipped `/admin/courses`)* |
| **5.3** Assessments List, 4-Tab Edit Drawer (Basic + Passing Score Guard, Question Picker, Pre/Chapter/Post Course Link, Assigned List), Group/Individual Assignment, Shared Question Bank, Add Question Modal, Excel/CSV Bulk Import (`Hình 5.12`–`5.20`) | Tasks 13, 14 |
| **5.4** Cloud S3 / Local Media Library + 7-Day Auto-Delete Policy + Multi-Language Tags with Usage Counts (`Hình 5.21`–`5.22`) | Tasks 7, 8 |
| **5.5** Hierarchical Org Tree, Add Unit + Manager Modal, Company Accounts List, 100-User Quota Alert, MBTI Bar, Edit Account + Atomic Admin Transfer (`Hình 5.23`–`5.26`) | Tasks 4, 5, 6 |
| **5.6** 6-Level Role Hierarchy, Drag Reorder, Default Role, Per-Module View/Create/Update/Delete Matrix + Lower-Cannot-Edit-Higher Enforcement (`Hình 5.27`–`5.28`) | Tasks 4, 5, 6 |
| **5.7** Site Branding, Live Watermark Preview, MBTI Toggle, Video Idle Timeout, 7 Email Event Toggles + Reminder Days + BCC, Audit Log, Email SMTP `250 OK` Log, Certificate & Survey Templates, Internal Announcements (`Hình 5.29`–`5.34`) | Tasks 3, 15, 16, 17, 18 |
