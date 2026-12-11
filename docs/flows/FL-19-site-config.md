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
| 1 | Quản trị lấy, cập nhật hoặc reset | Guard, DTO và lỗi lưu. | `backend/src/admin/settings/site-settings.controller.ts:18` |
| 2 | Cấp projection public | Kiểm các trường public và không expose trạng thái nội bộ. | `backend/src/admin/settings/site-settings.controller.ts:38` |
| 3 | Client fetch và dùng thiết lập khi render | Kiểm lỗi fetch và thời điểm làm mới. | `frontend/lib/site-settings-context.tsx:47` |
| 4 | Áp dụng lớp bảo vệ nội dung hiển thị | Kiểm cài đặt thay đổi trong phiên. | `frontend/components/courses/video-player.tsx:79` |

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

- [x] **PASS** · B-018/B-019 · Playwright đổi locale và lang HTML, mở form dịch và đọc title từng khóa.
