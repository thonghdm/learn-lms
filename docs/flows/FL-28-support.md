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
  S1["Đi từ footer tới trang trợ giúp"]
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
| 1 | Đi từ footer tới trang trợ giúp | Kiểm URL đã thay đổi hoặc link rỗng. | `frontend/components/layout/footer.tsx:35` |
| 2 | Lọc FAQ theo nội dung nhập | Kiểm từ khóa không ra kết quả. | `frontend/app/help/help-content.tsx:15` |
| 3 | Mở soạn thư từ form khi có địa chỉ nhận | Kiểm chưa cấu hình hoặc máy chưa có trình khách email. | `frontend/app/contact/contact-form.tsx:69` |

**Dữ liệu biên** FAQ không khớp, Unicode, supportEmail trống.

## Hành vi trên worktree

Thuộc tính lang của tài liệu đồng bộ sau khi đổi locale ở trình duyệt. [B-018](../BUGS.md#b-018).

## Checklist QA

- [ ] **Happy path** — Mở FAQ và soạn thư.
- [ ] **Validation** — Form thiếu/sai/quá dài.
- [ ] **Mất mạng hoặc timeout** — Mất mạng khi mở route/ứng dụng mail.
- [ ] **Phân quyền** — Khách và người đăng nhập đều thấy trang public.
- [ ] **Thao tác lặp** — Bấm gửi hai lần.
- [ ] **Dữ liệu cũ hoặc rỗng** — Từ khóa rỗng hoặc thông tin cũ.
- [ ] **Ca đặc thù** — Kiểm di động và không có ứng dụng mail mặc định.

### Ca hồi quy đã chạy trên worktree

- [x] **PASS** · B-018 · Playwright kiểm lang HTML cho vi và zh-TW.
