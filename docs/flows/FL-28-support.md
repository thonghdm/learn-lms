# FL-28 — Điều hướng hỗ trợ và liên hệ

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**Màn hình** [S-01](../PROJECT_OVERVIEW.md#s-01), [S-02](../PROJECT_OVERVIEW.md#s-02), [S-03](../PROJECT_OVERVIEW.md#s-03), [S-04](../PROJECT_OVERVIEW.md#s-04), [S-05](../PROJECT_OVERVIEW.md#s-05), [S-06](../PROJECT_OVERVIEW.md#s-06). **Phát hiện** [B-018](../BUGS.md#b-018).

## Điều kiện và kết quả

- **Đầu vào** Có trình duyệt và hỗ trợ mailto nếu muốn soạn email.
- **Đầu ra** Người xem mở trang, lọc FAQ hoặc mở ứng dụng mail khi đủ điều kiện.

```mermaid
flowchart TD
  A["Bắt đầu"] --> B["Kiểm tra điều kiện"]
  B --> C{"Điều kiện phù hợp?"}
  C -->|Có| D["Thực hiện các bước ghi bên dưới"]
  S1["Mở trực tiếp trang trợ giúp"]
  S2["Lọc FAQ theo nội dung nhập"]
  S3["Mở soạn thư từ form khi có địa chỉ nhận"]
  C -->|Có| S1
  C -->|Không| E["Trả trạng thái lỗi hoặc rỗng"]
  S1 --> S2
  S2 --> S3
  S3 --> F["Hiển thị hoặc lưu kết quả"]
```

## Các bước và nhánh lỗi

| Bước | Xử lý | Nhánh lỗi và việc cần đối soát | Bằng chứng |
| --- | --- | --- | --- |
| 1 | Mở trực tiếp trang trợ giúp | Kiểm route `/help` truy cập được. | `frontend/app/help/page.tsx` |
| 2 | Lọc FAQ theo nội dung nhập | Kiểm từ khóa không ra kết quả. | `frontend/app/help/help-content.tsx:15` |
| 3 | Mở soạn thư từ form khi có địa chỉ nhận | Kiểm chưa cấu hình hoặc máy chưa có trình khách email. | `frontend/app/contact/contact-form.tsx:69` |

**Dữ liệu biên** FAQ không khớp, Unicode, supportEmail trống.

## Hành vi trên worktree

Trước đây, cuộn xuống cuối các trang có footer sẽ thấy các cột liên kết Platform, Resources và Legal. Layout gốc hiện dùng flex column (`flex min-h-screen flex-col`) với vùng nội dung `flex-1` để footer luôn nằm sát đáy mà không gây tràn chiều cao trên trang ngắn, hiển thị duy nhất dòng © 2026 Let's Learn. All rights reserved. căn giữa trên mọi trang và tự ẩn khi in (`print:hidden`). Có thể mở trực tiếp `/help` hoặc `/contact`.

Thuộc tính lang của tài liệu đồng bộ sau khi đổi locale ở trình duyệt. [B-018](../BUGS.md#b-018).

## Phase 2.5 · Bố cục mobile và nhãn dùng chung

Bố cục mobile từng ảnh hưởng cả desktop. Thử các bước dưới đây ở 767px. Tại 768px và 1280px, so sánh bố cục và thao tác với e6a2505. Trên cả hai phiên bản, kiểm tra [nhãn](../../DESIGN.md) đậm vừa, không bị cắt hoặc lẫn với mô tả. Từ 48rem giữ bố cục cũ.

Trang /help có tìm kiếm FAQ, danh sách chủ đề và liên kết hỗ trợ. Trang /contact hiển thị kênh email nếu được cấu hình. Nhãn, kiểm tra dữ liệu, trạng thái và nội dung thư soạn sẵn theo vi, zh-TW hoặc en. Không gửi thư tự động. Trang chủ ẩn lời mời đăng ký cuối trang khi đã đăng nhập. Các trang giới thiệu và pháp lý thu khoảng cách mobile, giữ nguyên nội dung pháp lý.

## Checklist QA

- [ ] Thử ba ngôn ngữ, FAQ không khớp, xóa tìm kiếm và liên kết /help#faq. Kiểm tra thiếu email không tạo mailto. Khi có cấu hình, kiểm tra trường bắt buộc và bản nháp, không gửi thật.

- [ ] **Footer** — Kiểm tra trang chủ, danh mục, đăng nhập và trang quản trị ở cả ba locale. Mỗi trang có một footer với đúng dòng bản quyền căn giữa trên desktop và mobile; trang ngắn (như `/auth/signin`) không xuất hiện thanh cuộn dọc thừa; trang in chứng chỉ ẩn footer khi in.
- [ ] **Happy path** — Mở FAQ và soạn thư.
- [ ] **Validation** — Form thiếu/sai/quá dài.
- [ ] **Mất mạng hoặc timeout** — Mất mạng khi mở route/ứng dụng mail.
- [ ] **Phân quyền** — Khách và người đăng nhập đều thấy trang public.
- [ ] **Thao tác lặp** — Bấm gửi hai lần.
- [ ] **Dữ liệu cũ hoặc rỗng** — Từ khóa rỗng hoặc thông tin cũ.
- [ ] **Ca đặc thù** — Kiểm di động và không có ứng dụng mail mặc định.

### Ca hồi quy đã chạy trên worktree

- [x] **PASS** · B-018 · Playwright kiểm lang HTML cho vi và zh-TW.
