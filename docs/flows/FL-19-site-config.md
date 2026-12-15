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

- [x] Làm chậm tải cấu hình và tải logo, sau đó kiểm tra bố cục khi các trường xuất hiện (Playwright `fl19-site-settings.spec.ts`).
- [x] **Happy path** — Đổi cấu hình hiển thị/banner và áp dụng (`verify-live-site-settings.cjs`, `fl19-site-settings.e2e-spec.ts`, `fl19-site-settings.spec.ts`).
- [x] **Validation** — URL/kích thước/copy rỗng sai quá dài (`verify-live-site-settings.cjs`, `fl19-site-settings.test.cjs`).
- [x] **Mất mạng hoặc timeout** — Timeout khi lưu hoặc đọc public (`fl19-site-settings.spec.ts` kiểm `ambiguousOutcome` và giữ nguyên cấu hình hợp lệ).
- [x] **Phân quyền** — Người không có quyền hoặc thiếu membership `'default-academic'` không `PATCH`/reset (`fl19-site-settings.e2e-spec.ts`, `verify-live-site-settings.cjs`, `fl19-site-settings.spec.ts`).
- [x] **Thao tác lặp** — Reset/lưu đồng thời & cập nhật chứng chỉ đồng thời (`fl19-site-settings.e2e-spec.ts` `Promise.all` -> `409 SITE_SETTINGS_CONFLICT` và bảo toàn `autoIssueCertificates`).
- [x] **Dữ liệu cũ hoặc rỗng** — Settings cũ/default & fallback ảnh watermark/bìa lỗi (`fl19-site-settings.e2e-spec.ts`, `fl19-site-settings.spec.ts`).
- [x] **Ca đặc thù** — Kiểm tab mở trước khi thay đổi (`BroadcastChannel` + `storage` fallback), watermark, bản dịch `vi`/`zh-TW`/`en`, mobile `390×844`, và tạo/sửa bài legacy B-027 (`fl19-site-settings.spec.ts`, `fl19-site-settings.e2e-spec.ts`).

### Ca hồi quy đã chạy trên worktree

- [x] **PASS (PostgreSQL 16 E2E)** · `backend/test/fl19-site-settings.e2e-spec.ts` (4/4 trên PostgreSQL cổng `5439`, schema tạm): kiểm membership `'default-academic'`, RBAC `capabilities`, projection public 16 trường, `expectedUpdatedAt` thiếu/sai/cũ, đua `Promise.all` PATCH/reset/certificate, bảo toàn `autoIssueCertificates` (`D19-02`), rollback tệp tạm khi lỗi `400`, chốt tệp tạm cả 4 trường ảnh, bảo vệ xóa `409`, `MediaService.forViewer`, và V19-03 B-027 `POST /admin/lessons` + `PATCH /admin/lessons/:id` với UUID `courseId` & `content`.
- [x] **PASS (PostgreSQL 16 E2E)** · `node backend/scripts/verify-live-site-settings.cjs` (133/133 checks trên PostgreSQL cổng `5439`, schema tạm). (`verify-phase5.cjs` đạt toàn bộ phần cài đặt/media/mẫu/duyệt chứng chỉ, dừng ở bước thông báo FL-13 cuối tệp do `ConfigService` giữ `EMAIL_ENABLED=false` từ lúc khởi động).
- [x] **PASS (Unit & Helper)** · `backend/test/fl19-site-settings.test.cjs` (9/9), `backend/test/fl18-media-audit.test.cjs` (8/8), `frontend/scripts/verify-site-settings.mjs` (30/30), `frontend/lib/bff.test.ts` (11/11), `tsc --noEmit` (BE & FE), build BE & FE.
- [x] **PASS (Playwright, mocked BFF/session)** · `frontend/tests/fl19-site-settings.spec.ts` (8/8 trên desktop & mobile: B-018/B-019, `storage` fallback khi thiếu `BroadcastChannel`, giữ tab đã chọn khi refresh nền, ẩn watermark `IMAGE`-only lỗi, và V19-03 B-027 tạo/sửa bài legacy với UUID `courseId` & `content`).
- [x] **PASS (ESLint có phạm vi)** · `npx eslint` trên cả 13 tệp frontend FL-19 (0 lỗi, 0 cảnh báo). Toàn repo `pnpm --filter lets-learn-web-frontend lint` chỉ còn 2 lỗi `react-hooks/refs` và 4 cảnh báo `react-hooks/set-state-in-effect` có sẵn từ baseline `0f243fd` ở các tệp không thuộc FL-19 (`CreateLessonModal.tsx`, `EditLessonModal.tsx`, `admin/courses/[id]/page.tsx`, `theme-toggle.tsx`).
