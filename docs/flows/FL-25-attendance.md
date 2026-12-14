# FL-25 — Check-in/check-out, chữ ký và hủy điểm danh

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**Màn hình** [S-25](../PROJECT_OVERVIEW.md#s-25), [S-26](../PROJECT_OVERVIEW.md#s-26), [S-31](../PROJECT_OVERVIEW.md#s-31). **Phát hiện** [B-017](../BUGS.md#b-017).

## Điều kiện và kết quả

- **Đầu vào** Buổi có roster theo chính sách, actor đúng quyền hoặc learner có QR còn hạn.
- **Đầu ra** Pha buổi và biên nhận điểm danh được lưu, audit lý do khi hủy.

```mermaid
sequenceDiagram
  actor P as Giám thị
  actor U as Học viên
  participant A as Attendance API
  participant D as PostgreSQL
  participant M as Media storage
  P->>A: Mở pha và lấy QR
  A->>D: Kiểm scope và cập nhật pha
  A-->>P: Link QR có thời hạn
  U->>A: Resolve token và nộp biên nhận
  alt Đủ điều kiện điểm danh
    opt Yêu cầu chữ ký
      A->>M: Lưu chữ ký
    end
    A->>D: Ghi OfflineAttendance
    A-->>U: Kết quả điểm danh
  else Token hoặc roster không hợp lệ
    A-->>U: Báo lỗi hoặc yêu cầu ảnh chữ ký
  end
  P->>A: Đóng pha hoặc hủy có lý do
  A->>D: Cập nhật và audit
```

## Các bước và nhánh lỗi

| Bước | Xử lý | Nhánh lỗi và việc cần đối soát | Bằng chứng |
| --- | --- | --- | --- |
| 1 | Xác thực scope proctor/admin theo đường xử lý | Proctor khác buổi bị từ chối theo scope. | `backend/src/attendance/attendance-access.service.ts:67` |
| 2 | Mở/đóng pha, đổi token epoch | Kiểm trạng thái cũ và đồng thời. | `backend/src/team-center/team-attendance.service.ts:81` |
| 3 | Tạo payload/URL quét theo pha | Kiểm chưa mở, đóng rồi hoặc token cũ. | `backend/src/team-center/team-attendance.service.ts:140` |
| 4 | Resolve lại trong ghi, lưu ký nếu yêu cầu | Token hết hạn, thiếu chữ ký hoặc sai trạng thái tạo lỗi. | `backend/src/learner/learner-attendance.service.ts:110` |
| 5 | Hủy điểm danh kèm lý do | Kiểm role, nhánh trạng thái và audit. | `backend/src/team-center/team-attendance.service.ts:390` |

**Dữ liệu biên** Token cũ/epoch cũ, đã check in, yêu cầu chữ ký, chỉnh tay, hủy.

## Hành vi trên worktree

Điểm danh chưa tham gia vào xét hoàn thành. API quản trị từ chối true ở requireAttendanceForCompletion, giữ false cho dữ liệu hiện hữu. [B-017](../BUGS.md#b-017).

## Trạng thái tải ở màn học viên

Học viên mở liên kết QR để điểm danh. Màn hình có khung chờ khi đọc phiên. Khi gửi, nút khóa và chữ ký hiển thị tiến độ nếu có số liệu. Lỗi hiển thị thông báo API và giữ chữ ký.

## Giao diện Phase 4A

Danh sách khóa học và bảng điểm danh dùng giao diện v2. Hộp thoại QR và chữ ký theo vùng hiển thị. Mã QR, bản xem trước và khung ký trên `/attendance/scan` giữ nền trắng ở cả hai chế độ màu.

## Checklist QA

- [ ] Ký ở chiều dọc, xoay ngang và kiểm tra nét ký còn nguyên. Xóa chữ ký, kiểm tra nút xác nhận bị khóa nếu bắt buộc ký, sau đó ký lại và gửi.

- [ ] **B9** — Mở QR qua mốc 45 giây hoặc để phiên hết hạn. Trước đây lần tải lại làm mất QR và đồng hồ tiếp tục tick sau khi hết hạn. Giờ nền giữ QR khi tải hoặc lỗi, poll tạm dừng ở tab ẩn và đồng hồ dừng khi hết hạn, thay mã QR bằng thông báo hết hạn. Kiểm tra Network, QR hiện tại và thông báo hết hạn.

- [ ] Mở liên kết QR trên mạng chậm. Vẽ chữ ký, bấm gửi hai lần và kiểm tra một yêu cầu. Cho lần gửi trả lỗi từ máy chủ rồi thử lại với cùng chữ ký.

- [ ] **Hủy request và tiến độ chữ ký** — Các helper đọc danh sách, mã QR, roster và xử lý token điểm danh nhận signal tùy chọn. Với callback tải chữ ký, kiểm tra chỉ báo phần trăm khi biết tổng số byte.

- [ ] **Happy path** — Mở pha, quét và nộp đúng, đóng và in roster.
- [ ] **Validation** — Token rỗng/sai/quá dài, chữ ký quá lớn.
- [ ] **Mất mạng hoặc timeout** — Mất mạng giữa upload và commit.
- [ ] **Phân quyền** — Proctor ngoài buổi/learner chưa đăng ký.
- [ ] **Thao tác lặp** — Double submit/transition hai người.
- [ ] **Dữ liệu cũ hoặc rỗng** — Buổi cũ và danh sách rỗng.
- [ ] **Ca đặc thù** — Xác nhận self QR và giám thị theo hai đường, attendance không tự cấp chứng chỉ.

### Ca hồi quy đã chạy trên worktree

- [x] **PASS** · B-017 · Jest admin-courses.e2e-spec.ts kiểm contract gate trên khóa offline.

### Cập nhật tải và mutation trên Team Center

Danh sách buổi điểm danh và mã QR dùng `keepPreviousData` và `preserveDataOnError` để giữ dữ liệu đang hiển thị khi polling lỗi; lỗi polling nền của danh sách buổi hiển thị qua toast không chặn thao tác thay vì thay thế danh sách. Polling QR chạy ngầm mỗi 45 giây không làm mờ hay xoay UI, dừng khi tab ẩn và ngừng đồng hồ 1 giây khi phiên hết hạn. Chuyển trạng thái buổi dùng `useKeyedBusy` theo từng `session.id`, hiển thị spinner đúng nút đang bấm và khóa đóng hộp thoại xác nhận đóng buổi trong lúc gửi. Roster giữ hàng khi lọc/phân trang, khóa các nút chỉnh/hủy/xem trước trong lúc mutation chạy và bỏ qua thông báo lỗi cho request bị hủy. Modal chữ ký dùng `useBlobUrl` (hủy request và thu hồi object URL khi đóng/đổi buổi), hiển thị tiến độ upload thật khi có byte count và xóa lỗi cũ khi vẽ lại.

Điều kiện tái hiện lỗi cũ: polling QR hoặc danh sách buổi lỗi trong khi modal đang mở, nhấn đúp sửa/hủy hoặc đóng hộp thoại trong lúc mutation đang chạy. Hành vi đúng: nội dung hiện tại tiếp tục dùng được, lỗi polling không xóa QR hay danh sách, hộp thoại chặn đóng khi đang xử lý và mỗi thao tác chỉ gửi một lần.

Checklist hồi quy:
- [ ] poll danh sách buổi hoặc QR lỗi không làm mất dữ liệu đang hiển thị;
- [ ] poll dừng ở tab ẩn và đồng hồ dừng sau khi phiên hết hạn;
- [ ] lọc/phân trang roster giữ hàng cũ, pager bị khóa khi tải và request bị hủy không hiện toast rỗng;
- [ ] bấm chuyển pha/sửa/hủy liên tục chỉ gửi một request, hộp thoại chặn đóng (cả Escape và click ngoài) khi đang gửi;
- [ ] lỗi GET chữ ký có nút thử lại, object URL được thu hồi khi rời modal;
- [ ] upload chữ ký hiển thị tiến độ thật khi có byte count và xóa lỗi cũ khi vẽ lại chữ ký.

Tổng quan: [PROJECT_OVERVIEW.md](../PROJECT_OVERVIEW.md#trạng-thái-tải-và-lỗi-dùng-chung-ở-frontend).
