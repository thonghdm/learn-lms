# Thiết kế kiến trúc Snapshot Chứng chỉ Bất biến (D10-05)

- **Ngày lập**: 2026-12-15
- **Phạm vi**: Thiết kế tách riêng (**Design-Only**); **không** triển khai migration, không sửa schema Prisma và không cài đặt code snapshot trong FL-10.
- **Trạng thái**: `APPROVED — DESIGN ONLY` (chờ phê duyệt mở pha triển khai riêng sau FL-10).

---

## 1. Mục tiêu và Phi mục tiêu

### Mục tiêu
1. Bảo toàn toàn vẹn lịch sử **nội dung** chứng chỉ `APPROVED` tại thời điểm cấp tự động (`reconcileEnrollment`) hoặc phê duyệt thủ công (`review`).
2. Ngăn chặn việc sửa hồ sơ học viên (`firstName`, `lastName`, `employeeCode`), đổi tên/chuyển `OrgUnit`, đổi tên khóa học, đổi giảng viên hoặc chỉnh sửa/xóa mẫu chứng chỉ (`CertificateTemplate`) và tệp media làm sai lệch các chứng chỉ đã cấp trước đó.
3. Đảm bảo kết xuất màn hình, xuất PNG (`html2canvas`) và in trình duyệt (`window.print`) đọc từ hợp đồng kết xuất có phiên bản (`renderContractVersion`) và tài sản đã đóng băng.

### Phi mục tiêu (trong FL-10)
- Không triển khai migration `CertificateSnapshot` hoặc `CertificateTemplateVersion` trong FL-10.
- Không tự động cấp lại, ghi đè hoặc thu hồi các chứng chỉ `APPROVED` hiện có.
- Không bịa đặt hoặc suy diễn dữ liệu lịch sử không tồn tại cho chứng chỉ được cấp trước khi có snapshot.

---

## 2. Dữ liệu Snapshot và Hợp đồng Kết xuất (`renderContractVersion`)

Khi chứng chỉ chuyển sang trạng thái `APPROVED`, hệ thống chụp một bản ghi bất biến (`snapshotJson`) gắn chặt với `renderContractVersion` và danh sách tài sản bất biến (`snapshotAssets`):

| Nhóm trường | Trường cụ thể | Nguồn tại thời điểm chụp |
| --- | --- | --- |
| Hợp đồng kết xuất | `schemaVersion`, `renderContractVersion`, `pinnedFonts` | Phiên bản hợp đồng layout + danh sách phông cố định (`family`, `weight`, `subset`, `fontHash`) |
| Định danh chứng chỉ | `certificateId`, `source`, `organizationId` | `Certificate.id`, `source`, `organizationId` |
| Học viên | `learnerDisplayName`, `username`, `employeeCode` | `User.firstName` + `lastName` (fallback `username`), `employeeCode` |
| Đơn vị tổ chức | `orgUnitId`, `orgUnitCode`, `orgUnitNameI18n` | `User.orgUnit` hiện tại tại thời điểm cấp/duyệt |
| Khóa học | `courseId`, `courseTitle`, `courseCode`, `trainingHours`, `instructorName` | `Course` + `Course.author.username` |
| Mốc thời gian | `completedAt`, `issuedAt`, `expiresAt`, `reviewedAt` | Mốc hoàn thành khóa, cấp chứng chỉ, hết hạn và duyệt |
| Người duyệt | `approvedById`, `approvedByDisplayName`, `reviewNote` | `Actor` thực hiện duyệt (hoặc `null` nếu cấp tự động) |
| Mẫu & bố cục | `templateId`, `templateNameI18n`, `layoutConfig` (`elements`, `border`, kích thước) | `Course.certificateTemplateId` hoặc mẫu mặc định `ACTIVE` tại thời điểm cấp |

### Phân biệt Nội dung Bất biến vs. Kết xuất Giống hệt Từng Điểm ảnh (Pixel-Identical)
- `snapshotJson` + tài sản đã đóng băng + phông chữ ghim phiên bản (`pinnedFonts`) bảo đảm **nội dung và cấu trúc bố cục bất biến** nhưng không thể bảo đảm 100% giống hệt từng điểm ảnh (pixel-identical) giữa mọi trình duyệt, hệ điều hành và bộ dựng font phía client (`html2canvas`).
- Nếu nghiệp vụ yêu cầu **lưu trữ bản chứng chỉ chính thức giống hệt từng điểm ảnh** (ví dụ phục vụ đối soát pháp lý/kiểm toán hình ảnh), kiến trúc pha sau cần bổ sung **tạo tác kết xuất chính thức bất biến** (immutable official rendered artifact — PNG/PDF kết xuất phía server tại thời điểm cấp/duyệt, lưu kèm `artifactStorageKey` và `artifactSha256`).

---

## 3. Bảo mật Truy cập, Tài sản Đóng băng và Phối hợp DB / Object Storage

### 3.1 Kiểm quyền & Cache cho Tài sản Bảo vệ
- **Mặc định `Cache-Control: private, no-store`**: Toàn bộ endpoint đọc `snapshotJson` và tài sản snapshot (`background`, logo, chữ ký, tạo tác kết xuất nếu có) bắt buộc trả `Cache-Control: private, no-store` và `Vary: Cookie, Authorization`.
- **Content hash không phải thông tin xác thực**: `assetHash` (SHA-256) chỉ là **định danh nội dung**, tuyệt đối không dùng làm token hoặc đường dẫn công khai miễn kiểm tra quyền.
- **Tái kiểm tra quyền tại mọi lần đọc lịch sử**: Mỗi yêu cầu đọc snapshot hoặc tài sản snapshot phải xác thực lại phiên `AuthSession` hiện tại, trạng thái tài khoản (`User.active`), quyền sở hữu (`certificate.userId === actor.id`) hoặc phạm vi quản trị hiện hành (`Role.isSystemAdmin` hoặc `managedOrgUnitIds` sống trên Team Center/Admin Console).

### 3.2 Phối hợp DB / Object Storage, Staging, Rollback & Dọn rác (Orphan Cleanup)
1. **Không tải tài sản từ xa khi đang giữ khóa DB**: Tuyệt đối không thực hiện HTTP fetch hoặc tải tài sản từ xa trong khi đang giữ khóa giao dịch (`TenantConfig`, `Enrollment`, `Certificate FOR UPDATE`).
2. **Quy trình Staging trước Transaction**:
   - **Bước 1 (Ngoài transaction)**: Xác định tài sản cần thiết của template, kiểm tra nguồn hợp lệ, tải/đọc vào vùng staging tạm theo `assetHash`, tính SHA-256 và kiểm tra kích thước/MIME thực tế.
   - **Bước 2 (Trong transaction ngắn)**: Mở giao dịch giữ khóa theo thứ tự chuẩn (`TenantConfig` → `Enrollment` → `Certificate`), đánh giá điều kiện hợp lệ (`reconcileEnrollment` hoặc `D10-04`), rồi ghi `snapshotJson` + bản ghi tham chiếu `FrozenAsset` (chỉ tăng `refCount` hoặc chèn liên kết `CertificateSnapshotAsset`).
   - **Bước 3 (Sau commit / Rollback)**: Nếu transaction rollback (ví dụ `409 Conflict` hoặc chưa đủ điều kiện), không gắn tham chiếu vào DB; tệp đã stage nhưng không có bản ghi DB trỏ tới được dọn bởi tác vụ **Orphan Cleanup** định kỳ (chỉ xóa blob ở trạng thái `STAGED` quá ngưỡng TTL an toàn và không có tham chiếu trong DB).
3. **Chống xóa / ghi đè tài sản đã tham chiếu**:
   - Tài sản đóng băng lưu dưới prefix chỉ ghi nối (`certificate-snapshots/<sha256>.<ext>`), cấm ghi đè tại chỗ (`PUT` overwrite) và từ chối mọi yêu cầu xóa (`409 Conflict`) khi còn bất kỳ chứng chỉ đã cấp nào tham chiếu tới `assetHash` đó.
   - Việc sửa hoặc xóa `CertificateTemplate` / `MediaAsset` thông thường trong thư viện quản trị không được phép ảnh hưởng tới bản sao đã đóng băng.

### 3.3 Bảo vệ Nhập Tài sản Từ xa (SSRF, MIME, Dung lượng)
Mọi quá trình ingest URL tài sản mẫu/nền từ xa trước khi đóng băng phải áp dụng:
- **Chống SSRF**: Chỉ cho phép `https://` (hoặc `/images/...` nội bộ đã xác thực); phân giải DNS trước khi kết nối và từ chối mọi IP private, loopback (`127.0.0.0/8`, `::1`), link-local (`169.254.0.0/16`, `fe80::/10`), multicast/reserved hoặc metadata cloud; tắt tự động theo dõi redirect (`redirect: 'error'` hoặc kiểm tra lại IP đích ở mỗi hop); áp đặt timeout chặt.
- **Allowlist MIME & Magic Bytes**: Chỉ chấp nhận định dạng ảnh an toàn (`image/png`, `image/jpeg`, `image/webp`) được xác minh qua **magic bytes** thực tế của buffer (không tin `Content-Type` hay đuôi tệp; từ chối SVG chưa làm sạch hoặc HTML/script).
- **Giới hạn dung lượng & kích thước**: Giới hạn kích thước tải xuống tối đa (ví dụ `<= 10 MB`), kiểm tra `Content-Length` + đếm byte khi stream, và giới hạn độ phân giải ảnh trước khi lưu.

### 3.4 Xử lý An toàn khi Tài sản Bắt buộc bị Thiếu hoặc Hỏng
- Trước khi phục vụ hoặc kết xuất snapshot, kiểm tra sự tồn tại và toàn vẹn (`sha256` khớp nếu cấu hình) của các tài sản bắt buộc.
- Nếu tài sản đóng băng bị thiếu hoặc hỏng: **fail closed** — trả mã lỗi rõ ràng (`404`/`500` có thông điệp phục vụ vận hành và ghi log cảnh báo), **không** âm thầm kết xuất chứng chỉ trống sai lệch thông tin, **không** tự thay bằng ảnh nền mặc định khác làm giả mạo chứng từ đã cấp, và **không** tự mở khóa xuất PNG thành công giả.

---

## 4. Xử lý theo từng nguồn chứng chỉ

### 4.1 Chứng chỉ khóa học Academic (`source = 'COURSE'`, `default-academic`)
- **Cấp tự động (`autoIssueCertificates = true`)**: chụp snapshot trong `reconcileEnrollment` (sau khi đã stage tài sản ngoài transaction) dưới khóa `Enrollment FOR UPDATE`.
- **Cấp qua duyệt (`autoIssueCertificates = false`)**: bản ghi `PENDING` chưa đóng băng `issuedAt`/snapshot cuối; khi chuyển `PENDING → APPROVED` trong `CertificatesAdminService.review`, chụp snapshot theo dữ liệu hợp lệ hiện hành ngay sau khi xác nhận hoàn thành (`D10-04`).

### 4.2 Chứng chỉ bên ngoài (`source = 'EXTERNAL'`)
- **Bảo toàn ngày cấp gốc (`issuedAt`)**: Chứng chỉ bên ngoài do học viên khai báo có `issuedAt` là ngày tổ chức ngoài cấp bằng gốc, **khác** với `reviewedAt` (ngày nội bộ phê duyệt).
- **Đã khắc phục trong FL-10**: `CertificatesAdminService.review` chỉ đặt `issuedAt = new Date()` khi `source === 'COURSE'`, và giữ nguyên `certificate.issuedAt` cho `EXTERNAL` (trong khi `reviewedAt` ghi nhận thời điểm phê duyệt).
- Thiết kế snapshot cho `EXTERNAL` khóa nguyên tệp gốc (`fileStorageKey`) ở chế độ chỉ đọc sau khi `APPROVED` cùng `issuedAt` gốc, `issuerName`, `expiresAt` và `reviewedAt`.

### 4.3 Chứng chỉ tổ chức riêng (`/organizations` — hệ cũ)
- Hệ thống `/organizations` đã có `TrainingCycle.snapshot` lưu cấu trúc khóa tại thời điểm giao bài (`CourseSnapshot`).
- Nếu nâng cấp hệ cũ trong tương lai, giữ nguyên tách biệt tenant `organizationId` và không trộn với `CertificateTemplate` của `default-academic`.

---

## 5. Hiển thị, Xuất PNG, In ấn và Chiến lược Di trú An toàn

- Với chứng chỉ có `snapshotJson`, cả màn hình xem chi tiết, xuất PNG (`html2canvas`) và `window.print` đọc 100% từ `snapshotJson` + tài sản đóng băng + `pinnedFonts` cục bộ theo `renderContractVersion`.
- **Không bịa đặt dữ liệu lịch sử**: Không điền ngược `snapshotJson` bằng suy đoán cho các chứng chỉ `APPROVED` trước khi triển khai snapshot.
- **Đánh dấu & Fallback**: Dùng `snapshotVersion` (`null` cho chứng chỉ pre-snapshot, `>= 1` cho chứng chỉ có snapshot). Khi `snapshotJson === null`, giữ nguyên luồng render động hiện hành (FL-10) và gắn cờ `isDynamicLegacyRender = true`.

---

## 6. Chính sách Sửa sai, Cấp lại và Thu hồi trong tương lai (Cần phê duyệt riêng)

1. **Sửa lỗi đánh máy / đổi tên pháp lý sau cấp**: Không ghi đè trực tiếp `snapshotJson` cũ. Nếu nghiệp vụ cho phép, phát hành **phiên bản tái cấp (`reissuedFromId`)** kèm `AuditLog` bắt buộc lý do và người phê duyệt cấp System Admin.
2. **Thu hồi tường minh (`REVOKED`)**: Không xóa bản ghi; giữ nguyên `snapshotJson`, thêm `revokedAt`, `revokedById`, `revocationReason` và chặn tải/xuất bản hợp lệ ở endpoint học viên (yêu cầu phê duyệt nghiệp vụ riêng trước khi thêm enum state mới).
