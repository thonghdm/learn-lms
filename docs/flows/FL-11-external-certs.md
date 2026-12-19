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

## Kiểm toán và khắc phục FL-11 ngày 15/12/2026

Xem chi tiết phát hiện, 8 bảng chuẩn hóa và bằng chứng kiểm thử tại [Báo cáo kiểm toán FL-11](../FL-11-AUDIT-AND-IMPLEMENTATION-PLAN.md).

- **Bảo mật tệp, định dạng và đường dẫn (`FL11-01`, `FL11-02`, `FL11-04`)**: `external-certificate-file.policy.ts` giới hạn tối đa `10 MB`, `files: 1`, `fields: 20`, `fieldSize: 32 KiB`; từ chối tệp 0 byte; đối chiếu đồng thời phần mở rộng, MIME khai báo và magic bytes (`%PDF-`, JPEG `FF D8 FF`, PNG `89 50 4E 47 0D 0A 1A 0A`); `GET /learner/certificates/:id/file` chỉ trả nguồn `EXTERNAL` thuộc `default-academic` theo chính sách sở hữu/`isSystemAdmin`/`managedOrgUnitIds` (`D10-01`), kiểm tra containment + `lstat` không symlink, gắn `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff` (được BFF chuyển tiếp) và `Content-Disposition` an toàn.
- **Nhất quán giao dịch, xóa an toàn và đồng thời (`FL11-03`, `FL11-05`, `FL11-06`)**: `CreateExternalCertificateDto` cắt khoảng trắng hai đầu cho `title`/`issuerName` và `parseStrictCalendarDate` chặn ngày lịch không tồn tại (ví dụ `2025-02-30`). `createExternal` tái kiểm tra phiên + membership học thuật trong transaction và dùng cờ `commitPending` để chỉ xóa bù tệp khi rollback chắc chắn, giữ nguyên tệp nếu kết quả commit không rõ. `removeExternal` chạy trong `rbac.mutate` với thứ tự khóa `TenantConfig -> Certificate FOR UPDATE` (tương thích `CertificatesAdminService.review`), chỉ xóa `PENDING`/`REJECTED`, ghi `AuditLog`, và chỉ xóa tệp vật lý sau commit khi `certificate.count === 0`.
- **Giao diện & vòng đời yêu cầu (`FL11-07`)**: Desktop và mobile `CertificatesCenterView` tách `key={sessionUserId ?? 'anonymous'}` để xóa sạch state/draft khi đổi tài khoản, khóa đóng hộp thoại (`Escape` / click ngoài) khi đang upload, xử lý lỗi không rõ kết quả (`isUncertainOutcome`) bằng làm mới danh sách/dashboard không tự gửi lại, thêm `ConfirmDialog` trước khi xóa, hiển thị ngày `EXTERNAL` theo UTC để tránh lệch ngày, và thu hồi Blob URL an toàn (`openBlobInNewTab`).
- **Quyết định nghiệp vụ đã chốt (`D11-01`, `D11-02`)**:
  - `D11-01`: Ngày cấp `issuedAt` của chứng chỉ `EXTERNAL` không được lớn hơn ngày lịch UTC hiện tại phía server (`400 Bad Request` khi tải lên mới; đồng bộ chặn trên UI). Bản ghi `PENDING` lịch sử có `issuedAt` tương lai bị chặn duyệt (`409 Conflict`, giữ `PENDING`), vẫn cho phép từ chối hoặc duyệt lại khi đến ngày hợp lệ; bản ghi `APPROVED` lịch sử giữ nguyên.
  - `D11-02`: Khi tắt module `certifications` trên `default-academic`, chặn tải lên mới (`409 Conflict` trước khi ghi tệp và tái kiểm tra trong transaction) và chặn duyệt `PENDING -> APPROVED` (`409 Conflict` sau khóa giao dịch); vẫn bảo toàn bản ghi/tệp lịch sử, quyền xem tệp gốc, quyền từ chối `PENDING` và quyền chủ sở hữu xóa `PENDING`/`REJECTED` (`APPROVED` vẫn chặn `403`).
  - Rà soát an toàn cuối: chỉ dọn tệp ghi dở khi không phải `EEXIST`, giữ tệp khi kết quả commit DB không rõ (trạng thái DB là *chưa xác định*), kiểm tra `lstat` + `realpath` chống symlink ở thư mục cha, và kiểm chứng cả 2 nhánh tuần tự duyệt-vs-xóa trên PostgreSQL thật.

## Cập nhật Wave B2A (Hợp nhất logic frontend chứng chỉ bên ngoài)

1. **Vị trí triển khai trước đây:** Logic biểu mẫu tải lên (`MAX_FILE_BYTES`, kiểm tra metadata/ngày/tệp), `submitLock`, xử lý `isUncertainOutcome`, xem tệp (`ImageLightbox` / `openBlobInNewTab`) và xóa (`ConfirmDialog`) bị nhân đôi giữa [`frontend/components/learner/CertificatesCenterView.tsx`](../../frontend/components/learner/CertificatesCenterView.tsx) (`701` LOC) và [`frontend/components/learner/mobile/CertificatesCenterView.tsx`](../../frontend/components/learner/mobile/CertificatesCenterView.tsx) (`661` LOC).
2. **Vị trí triển khai mới:** Hợp nhất vào [`frontend/components/learner/useCertificatesCenter.ts`](../../frontend/components/learner/useCertificatesCenter.ts) (`374` LOC) gồm `validateExternalCertificateForm`, `EXTERNAL_CERTIFICATE_MAX_BYTES`, `EXTERNAL_CERTIFICATE_ACCEPT` và `useCertificatesCenter`.
3. **Trách nhiệm đã tách:** Quản lý state modal tải lên, kiểm tra hợp lệ biểu mẫu chứng chỉ ngoài, khóa chống gửi trùng (`submitLock`), `useKeyedBusy` (`view:<id>`, `delete:<id>`), hủy `AbortController` khi unmount và thu hồi Blob URL (`URL.revokeObjectURL`).
4. **Logic trùng lặp đã loại bỏ:** Toàn bộ state, effect, validation và mutation handlers trùng lặp giữa desktop và mobile; giữ nguyên hằng số `10 * 1024 * 1024` trong phạm vi chứng chỉ ngoài (không gộp với giới hạn CSV/câu hỏi/snapshot).
5. **Hành vi hiện có được bảo toàn:** Giữ nguyên thứ tự kiểm tra (`title`/`issuerName` → `issuedAt > todayUtc` → `file` → `0` byte → `> 10 MB` → `expiresAt < issuedAt`), khóa đóng hộp thoại khi đang tải lên, xử lý `isUncertainOutcome`, và khóa nút xóa khi `APPROVED`.
6. **Ranh giới bảo mật & quyền sở hữu:** Giữ nguyên `key={sessionUserId ?? 'anonymous'}`, tách biệt phiên theo tài khoản; không thay đổi backend/storage/BFF.
7. **Bằng chứng hồi quy:** `useCertificatesCenter.test.ts` (`2/2`), `fl11-external-certificates.spec.ts` (`1/1`), `certificates-center-b2a.spec.ts` (`27/27`), và live smoke (`LIVE_SMOKE_PASS`, `crossAccountStatus: 403` trên `/api/bff/learner/certificates/:id/file`, `backend/uploads/` giữ nguyên `0` tệp). Xem [Báo cáo Wave B2A](../refactoring/release-b/wave-B2A.md).
8. **Hạn chế còn lại:** Live Backblaze B2 staging tiếp tục bị chặn ngoài phạm vi B2A (xem [FL-18](FL-18-media.md)).
