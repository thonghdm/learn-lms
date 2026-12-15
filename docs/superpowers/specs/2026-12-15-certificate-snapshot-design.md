# Thiết kế kiến trúc Snapshot Chứng chỉ Bất biến (D10-05)

- **Ngày lập**: 2026-12-15
- **Phạm vi**: Thiết kế tách riêng cho pha sau; **không** thêm migration hay thay đổi Prisma schema trong FL-10.
- **Trạng thái**: Chờ phê duyệt kiến trúc trước khi triển khai migration.

---

## 1. Mục tiêu và Phi mục tiêu

### Mục tiêu
1. Bảo toàn toàn vẹn lịch sử cả **nội dung** lẫn **hình ảnh/bố cục** của chứng chỉ `APPROVED` tại thời điểm cấp tự động (`reconcileEnrollment`) hoặc phê duyệt thủ công (`review`).
2. Ngăn chặn việc sửa hồ sơ học viên (`firstName`, `lastName`, `employeeCode`), đổi tên/chuyển `OrgUnit`, đổi tên khóa học, đổi giảng viên hoặc chỉnh sửa/xóa mẫu chứng chỉ (`CertificateTemplate`) và tệp media làm sai lệch các chứng chỉ đã cấp trước đó.
3. Đảm bảo kết xuất màn hình, xuất PNG (`html2canvas`) và in trình duyệt (`window.print`) tái hiện chính xác chứng chỉ lịch sử.

### Phi mục tiêu (trong FL-10)
- Không triển khai migration `CertificateSnapshot` hoặc `CertificateTemplateVersion` trong FL-10.
- Không tự động cấp lại, ghi đè hoặc thu hồi các chứng chỉ `APPROVED` hiện có.
- Không bịa đặt hoặc suy diễn dữ liệu lịch sử không tồn tại cho chứng chỉ được cấp trước khi có snapshot.

---

## 2. Dữ liệu Snapshot cần chụp tại thời điểm cấp/duyệt

Khi chứng chỉ chuyển sang trạng thái `APPROVED` (tự động tại `CourseCompletionService.reconcileEnrollment` hoặc thủ công tại `CertificatesAdminService.review`), hệ thống chụp một bản ghi JSON bất biến (`snapshotJson`) và tham chiếu tài sản bất biến (`snapshotAssets`):

| Nhóm trường | Trường cụ thể | Nguồn tại thời điểm chụp |
| --- | --- | --- |
| Định danh chứng chỉ | `certificateId`, `source`, `organizationId`, `schemaVersion` | `Certificate.id`, `source`, `organizationId` |
| Học viên | `learnerDisplayName`, `username`, `employeeCode` | `User.firstName` + `lastName` (fallback `username`), `employeeCode` |
| Đơn vị tổ chức | `orgUnitId`, `orgUnitCode`, `orgUnitNameI18n` | `User.orgUnit` hiện tại tại thời điểm cấp/duyệt |
| Khóa học | `courseId`, `courseTitle`, `courseCode`, `trainingHours`, `instructorName` | `Course` + `Course.author.username` |
| Mốc thời gian | `completedAt`, `issuedAt`, `expiresAt`, `reviewedAt` | Mốc hoàn thành khóa, cấp chứng chỉ, hết hạn và duyệt |
| Người duyệt | `approvedById`, `approvedByDisplayName`, `reviewNote` | `Actor` thực hiện duyệt (hoặc `null` nếu cấp tự động) |
| Mẫu & bố cục | `templateId`, `templateNameI18n`, `layoutConfig` (`elements`, `border`, kích thước) | `Course.certificateTemplateId` hoặc mẫu mặc định `ACTIVE` tại thời điểm cấp |

---

## 3. Chiến lược Tài sản Bất biến (Không phụ thuộc URL Media có thể thay đổi)

- **Vấn đề hiện tại**: `CertificateTemplate.backgroundUrl` và phần tử `image` trong `configJson.elements` lưu URL hoặc đường dẫn `/api/media/...` có thể bị ghi đè, xóa hoặc thu hồi quyền truy cập sau này.
- **Giải pháp mục tiêu**:
  1. Lưu bản sao bất biến theo hash nội dung (**content-addressed blob**, ví dụ SHA-256 trên `media-storage` ở thư mục/prefix riêng `certificate-snapshots/<sha256>.<ext>` không cho phép xóa/ghi đè qua thư viện media quản trị).
  2. Mỗi tài sản trong `snapshotAssets` lưu `{ assetHash, mimeType, width, height, frozenStorageKey }`.
  3. Phông chữ chuẩn cho bản in/PNG (`Geist`, CJK fallback, `serif`/`mono`) đóng gói cục bộ trong bundle frontend thay vì phụ thuộc CDN bên ngoài.
  4. Endpoint đọc chứng chỉ học viên phục vụ tài sản snapshot thông qua route được kiểm quyền sở hữu (`Cache-Control: private, max-age=31536000, immutable` gắn theo `certificateId` + `assetHash` không đoán được, hoặc `private, no-store` qua BFF).

---

## 4. Xử lý theo từng nguồn chứng chỉ

### 4.1 Chứng chỉ khóa học Academic (`source = 'COURSE'`, `default-academic`)
- **Cấp tự động (`autoIssueCertificates = true`)**: chụp snapshot ngay trong `reconcileEnrollment` bên trong giao dịch giữ khóa `Enrollment FOR UPDATE`.
- **Cấp qua duyệt (`autoIssueCertificates = false`)**: bản ghi `PENDING` chưa đóng băng `issuedAt`/snapshot cuối; khi chuyển `PENDING -> APPROVED` trong `CertificatesAdminService.review`, chụp snapshot theo dữ liệu hợp lệ hiện hành ngay sau khi xác nhận hoàn thành (`D10-04`).

### 4.2 Chứng chỉ bên ngoài (`source = 'EXTERNAL'`)
- **Bảo toàn ngày cấp gốc (`issuedAt`)**: Chứng chỉ bên ngoài do học viên khai báo có `issuedAt` là ngày tổ chức ngoài cấp bằng gốc, **khác** với `reviewedAt` (ngày nội bộ phê duyệt).
- **Ghi nhận lỗi đã phát hiện & xử lý trong FL-10**: Trước FL-10, `CertificatesAdminService.review` ghi đè `issuedAt = new Date()` khi duyệt mọi chứng chỉ, làm mất ngày cấp gốc của chứng chỉ `EXTERNAL`. FL-10 đã sửa để chỉ đặt `issuedAt = new Date()` khi `source === 'COURSE'` và giữ nguyên `certificate.issuedAt` cho `EXTERNAL` (trong khi `reviewedAt` ghi nhận thời điểm phê duyệt).
- Thiết kế snapshot cho `EXTERNAL` giữ nguyên tệp gốc (`fileStorageKey`) ở chế độ chỉ đọc sau khi `APPROVED` cùng `issuedAt` gốc, `issuerName`, `expiresAt` và `reviewedAt`.

### 4.3 Chứng chỉ tổ chức riêng (`/organizations` — hệ cũ)
- Hệ thống `/organizations` đã có `TrainingCycle.snapshot` lưu cấu trúc khóa tại thời điểm giao bài (`CourseSnapshot`).
- Nếu nâng cấp hệ cũ trong tương lai, giữ nguyên tách biệt tenant `organizationId` và không trộn với `CertificateTemplate` của `default-academic`.

---

## 5. Hiển thị, Xuất PNG, In ấn và Chiến lược Di trú An toàn

### Hiển thị, Xuất PNG & In
- Với chứng chỉ có `snapshotJson`, cả màn hình xem chi tiết, xuất PNG (`html2canvas`) và `window.print` đọc 100% từ `snapshotJson` + `snapshotAssets` thay vì gọi lại `Course` hay `CertificateTemplate` hiện hành.
- Đảm bảo không làm thay đổi bảng màu Ocean Blue hiện tại của chứng chỉ khóa học khi xuất PNG.

### Di trú & Fallback cho chứng chỉ cũ (Pre-snapshot)
1. **Không bịa đặt dữ liệu lịch sử**: Không chạy script điền ngược `snapshotJson` bằng suy đoán cho các chứng chỉ `APPROVED` trước ngày phát hành snapshot nếu dữ liệu gốc (tên cũ, mẫu cũ) không còn.
2. **Đánh dấu tường minh**: Trường `snapshotVersion` (`null` cho chứng chỉ pre-snapshot, `>= 1` cho chứng chỉ có snapshot).
3. **Fallback an toàn**: Khi `snapshotJson === null`, UI và API tiếp tục dùng luồng render động hiện hành (FL-10) và gắn cờ `isDynamicLegacyRender = true` để kiểm toán viên phân biệt rõ chứng chỉ render động với chứng chỉ có snapshot bất biến.

---

## 6. Chính sách Sửa sai, Cấp lại và Thu hồi trong tương lai (Cần phê duyệt riêng)

1. **Sửa lỗi đánh máy / đổi tên pháp lý sau cấp**: Không ghi đè trực tiếp `snapshotJson` cũ. Nếu nghiệp vụ cho phép, phát hành **phiên bản tái cấp (`reissuedFromId`)** hoặc phụ lục đính chính kèm `AuditLog` bắt buộc lý do và người phê duyệt cấp System Admin.
2. **Thu hồi tường minh (`REVOKED`)**: Không xóa bản ghi; giữ nguyên `snapshotJson`, thêm `revokedAt`, `revokedById`, `revocationReason` và chặn tải/xuất bản hợp lệ ở endpoint học viên (yêu cầu phê duyệt nghiệp vụ riêng trước khi thêm enum state mới).
