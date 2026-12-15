# FL-19 — Cài đặt hiển thị và locale

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**Màn hình** [S-44](../PROJECT_OVERVIEW.md#s-44), [S-20](../PROJECT_OVERVIEW.md#s-20), [S-11](../PROJECT_OVERVIEW.md#s-11). **Phát hiện** [B-018](../BUGS.md#b-018), [B-019](../BUGS.md#b-019), [B-027](../BUGS.md#b-027).

## Điều kiện và kết quả

- **Đầu vào** Có quyền settings để ghi, learner/khách đọc cấu hình công khai.
- **Đầu ra** Cấu hình lưu và client áp dụng branding/watermark theo code.

```mermaid
flowchart TD
  A["Bắt đầu"] --> B["Kiểm tra điều kiện"]
  B --> C{"Điều kiện phù hợp?"}
  C -->|Có| D["Thực hiện các bước ghi bên dưới"]
  S1["Quản trị lấy, cập nhật hoặc reset"]
  S2["Cấp projection public"]
  S3["Client fetch và dùng thiết lập khi render"]
  S4["Áp dụng lớp bảo vệ nội dung hiển thị"]
  C -->|Có| S1
  C -->|Không| E["Trả trạng thái lỗi hoặc rỗng"]
  S1 --> S2
  S2 --> S3
  S3 --> S4
  S4 --> F["Hiển thị hoặc lưu kết quả"]
```

## Các bước và nhánh lỗi

| Bước | Xử lý | Nhánh lỗi và việc cần đối soát | Bằng chứng |
| --- | --- | --- | --- |
| 1 | Quản trị lấy, cập nhật hoặc reset | `@AcademicAccess()`, `ValidationPipe({ forbidNonWhitelisted: true })`, bắt buộc `expectedUpdatedAt` ISO-8601 (`400` khi thiếu/sai định dạng, `409 SITE_SETTINGS_CONFLICT` khi lệch phiên), `rbac.mutateAcademic`, giữ nguyên `autoIssueCertificates` khi reset (`D19-02`), `companySubdomain` chỉ là metadata (`D19-01`), kiểm tra `image/*` trước khi chốt tệp tạm & `ownerCourseId === null` cho mọi URL ảnh, audit `SITESETTINGS.RESET_DEFAULTS`. | `backend/src/admin/settings/site-settings.controller.ts:18`, `backend/src/admin/settings/site-settings.service.ts:44` |
| 2 | Cấp projection public | Allowlist tường minh 16 trường hiển thị công khai (loại trừ `autoIssueCertificates`, metadata quản trị và capability), `Cache-Control: no-store`, đọc trước không ghi DB khi đã có bản ghi; `MediaService.forViewer` chỉ mở công khai tài sản `ownerCourseId === null && image/*` được `SiteSettings` tham chiếu. | `backend/src/admin/settings/site-settings.controller.ts:52`, `backend/src/admin/settings/site-settings.service.ts:69`, `backend/src/admin/media/media.service.ts:233` |
| 3 | Client fetch và dùng thiết lập khi render | Timeout 10s (`AbortController`), hủy request cũ khi unmount hoặc có bản lưu/đồng bộ mới, giữ nguyên cấu hình hợp lệ khi fetch lỗi, đồng bộ đa tab (`BroadcastChannel` + `storage` fallback có chống lặp `senderId`/`id`) và làm mới theo `focus`/`visibilitychange` (cooldown 60s), `MyCoursesView` khởi tạo từ `myCoursesDefaultTab` và giữ lựa chọn tab của học viên khi settings làm mới nền, form quản trị tôn trọng `capabilities.update` + `useSafeMutation` + `ambiguousOutcome`. | `frontend/lib/site-settings-context.tsx:33`, `frontend/app/admin/settings/page.tsx:37`, `frontend/components/learner/MyCoursesView.tsx:40` |
| 4 | Áp dụng lớp bảo vệ nội dung hiển thị | Hiển thị watermark theo danh tính phiên hiện tại, ẩn ảnh watermark lỗi (`onError`, riêng kiểu `IMAGE` không có text sẽ ẩn hoàn toàn lớp ảnh mà không làm lỗi trình phát), `CourseCover` fallback từ bìa riêng sang bìa mặc định rồi icon, toggle fullscreen hai chiều. | `frontend/hooks/useCourseLessonPlayer.ts`, `frontend/components/learning/WatermarkLayer.tsx:26`, `frontend/components/courses/course-cover.tsx:27` |

**Dữ liệu biên** Brand asset mất, locale vi/zh-TW/en, màn hình nhỏ.

## Hành vi trên worktree

HTML lang theo locale vi, zh-TW hoặc en. Tên thương hiệu có thể cập nhật phần hậu tố title, còn tiêu đề trang giữ metadata riêng. [B-018](../BUGS.md#b-018), [B-019](../BUGS.md#b-019).

## Trạng thái tải ở màn hình quản trị

Cài đặt trang và thông báo dùng skeleton biểu mẫu. Bộ chọn ảnh hiển thị tiến độ tải lên trong vùng điều khiển. [Trạng thái tải và lỗi dùng chung ở frontend](../PROJECT_OVERVIEW.md#trạng-thái-tải-và-lỗi-dùng-chung-ở-frontend).

## Checklist QA

- [ ] Làm chậm tải cấu hình và tải logo, sau đó kiểm tra bố cục khi các trường xuất hiện.

- [ ] **Happy path** — Đổi banner và áp dụng.
- [ ] **Validation** — URL/kích thước/copy rỗng sai quá dài.
- [ ] **Mất mạng hoặc timeout** — Timeout khi lưu hoặc đọc public.
- [ ] **Phân quyền** — Người không có quyền không PATCH.
- [ ] **Thao tác lặp** — Reset/lưu đồng thời.
- [ ] **Dữ liệu cũ hoặc rỗng** — Settings cũ/default.
- [ ] **Ca đặc thù** — Kiểm tab mở trước khi thay đổi, watermark, bản dịch và mobile.

### Ca hồi quy đã chạy trên worktree

- [x] **PASS** · B-018/B-019 · Playwright đổi locale (`vi`, `zh-TW`, `en`), cập nhật `html[lang]`, giữ tiêu đề khóa kèm hậu tố thương hiệu (`frontend/tests/fl19-site-settings.spec.ts`).
- [x] **PASS** · Backend unit tests (`backend/test/fl19-site-settings.test.cjs` — 9/9; `backend/test/fl18-media-audit.test.cjs` — 8/8) & build/`tsc --noEmit`.
- [x] **PASS** · Frontend Playwright (`frontend/tests/fl19-site-settings.spec.ts` — 7/7 trên desktop & mobile, gồm `storage` fallback khi thiếu `BroadcastChannel`, giữ tab đã chọn khi refresh nền, và ẩn watermark `IMAGE`-only lỗi), `verify-site-settings.mjs` (30/30), `bff.test.ts` (11/11), ESLint trên các tệp FL-19 (0 lỗi), `tsc --noEmit` & `next build`.
- [ ] **BLOCKED / Chưa kiểm chứng** · E2E PostgreSQL trực tiếp (`admin-phase5.scenarios.cjs`, `live-site-settings.scenarios.cjs` — Docker Desktop / PostgreSQL ngoài cổng 5432 chưa khả dụng trong môi trường hiện tại). Xem [Báo cáo kiểm toán FL-19](../FL-19-AUDIT-AND-IMPLEMENTATION-PLAN.md).
