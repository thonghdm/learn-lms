# FL-11 — Tải lên và xóa chứng chỉ bên ngoài

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**Màn hình** [S-18](../PROJECT_OVERVIEW.md#s-18). **Phát hiện** —.

## Điều kiện và kết quả

- **Đầu vào** Có phiên, tệp và ngày hợp lệ.
- **Đầu ra** Chứng chỉ nguồn ngoài hiển thị cho đúng chủ sở hữu hoặc được xóa.

```mermaid
sequenceDiagram
  actor U as Học viên
  participant A as LearnerCertificatesService
  participant F as Media storage
  participant D as PostgreSQL
  U->>A: Gửi hồ sơ và ảnh
  alt Hồ sơ hợp lệ
    A->>F: Lưu tệp
    A->>D: Tạo Certificate nguồn ngoài
    A-->>U: Kết quả
  else Hồ sơ hoặc tệp lỗi
    A-->>U: Lỗi để sửa input
  end
  U->>A: Xem tệp hoặc xóa
  A->>D: Kiểm nguồn và owner
  A->>F: Đọc hoặc xóa theo yêu cầu
```

## Các bước và nhánh lỗi

| Bước | Xử lý | Nhánh lỗi và việc cần đối soát | Bằng chứng |
| --- | --- | --- | --- |
| 1 | Nhập metadata và chọn tệp | Kiểm loại/tệp, khoảng ngày và báo lỗi form. | `frontend/components/learner/CertificatesCenterView.tsx:58` |
| 2 | Lưu record và tệp | Rà lỗi upload, DB và định dạng. | `backend/src/learner/learner-certificates.service.ts:128` |
| 3 | Chỉ lấy tệp của actor theo điều kiện | Lỗi thiếu bản ghi/nguồn không phù hợp. | `backend/src/learner/learner-certificates.service.ts:199` |
| 4 | Xóa chứng chỉ nguồn ngoài | Rà lỗi tệp và kho lưu trữ. | `backend/src/learner/learner-certificates.service.ts:238` |

**Dữ liệu biên** Không có ảnh, loại MIME không khớp, ngày hết hạn trước ngày cấp.

## Trạng thái tải ở màn học viên

Tại trung tâm chứng chỉ đã đăng nhập, tìm kiếm có độ trễ và lọc giữ danh sách trong lúc cập nhật. Hộp tải chứng chỉ khóa đóng khi gửi. Thanh tiến độ hiển thị phần trăm nếu có số liệu. Mỗi nút xem hoặc xóa có trạng thái chờ riêng.

## Phase 2.5 · Bố cục mobile và nhãn dùng chung

Bố cục mobile từng ảnh hưởng cả desktop. Thử các bước dưới đây ở 767px. Tại 768px và 1280px, so sánh bố cục và thao tác với e6a2505. Trên cả hai phiên bản, kiểm tra [nhãn](../../DESIGN.md) đậm vừa, không bị cắt hoặc lẫn với mô tả. Từ 48rem giữ bố cục cũ.

Chọn chứng chỉ ngoài trong /dashboard/certificates bằng bộ chọn nguồn. Nhãn trong biểu mẫu nhập chứng chỉ được nhấn đậm.

## Checklist QA

- [ ] Thử lọc ngoài, mở rồi đóng biểu mẫu, kiểm tra nhãn ngày và tệp. Đối chiếu chờ duyệt, từ chối, lý do và tải tệp.

- [ ] **B4** — Đổi trang hoặc bộ lọc ở trung tâm chứng chỉ rồi mở PDF chứng chỉ ngoài. Trước đây dashboard tải lại theo danh sách và URL PDF không được thu hồi. Giờ dashboard có tài nguyên riêng, được tải lại sau khi thêm hoặc xóa chứng chỉ ngoài. Kiểm tra hai nhóm yêu cầu trong Network và xác nhận `openBlobInNewTab` thu hồi URL mặc định sau 60 giây.
- [ ] **B10** — Mở `CertificatesCenterView` trên mạng chậm rồi đổi đầu vào truy vấn hoặc rời màn hình. Trước đây lần đọc được khởi động qua timer 0 ms. Giờ vòng đời đọc khởi động trực tiếp và dọn yêu cầu đang chạy qua AbortSignal. Kiểm tra trong Network rằng yêu cầu cũ bị hủy và phản hồi trễ không cập nhật màn hình mới.

- [ ] Tải tệp trên mạng chậm, thử đóng bằng phím Escape và bấm gửi lần hai. Kiểm tra nút xem hoặc xóa trên thẻ khác vẫn có trạng thái độc lập. Cho tìm kiếm thất bại và kiểm tra trường tìm vẫn giữ từ khóa khi thử lại.

- [ ] **Tiến độ tải chứng chỉ** — Khi gọi helper với callback, kiểm tra tỷ lệ từ số byte do Axios báo. Nếu tổng số byte chưa biết, helper không báo phần trăm.

- [ ] **Happy path** — Thêm/xem/xóa ảnh.
- [ ] **Validation** — Thiếu tệp metadata sai/quá dài.
- [ ] **Mất mạng hoặc timeout** — Timeout phía upload.
- [ ] **Phân quyền** — Tài khoản khác không tải tệp.
- [ ] **Thao tác lặp** — Double-click thêm/xóa.
- [ ] **Dữ liệu cũ hoặc rỗng** — Danh sách rỗng hoặc asset mất.
- [ ] **Ca đặc thù** — Kiểm chứng chỉ nội bộ không xóa qua flow upload ngoài.
