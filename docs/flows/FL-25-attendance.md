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
| 2 | Mở/đóng pha dưới khóa buổi | Kiểm trạng thái cũ và đồng thời. | `backend/src/team-center/team-attendance.service.ts:88` |
| 3 | Sinh QR theo pha và phút máy chủ | Kiểm chưa mở, đóng rồi hoặc token cũ. | `backend/src/team-center/team-attendance.service.ts:147` |
| 4 | Resolve lại trong ghi, lưu ký nếu yêu cầu | Token hết hạn, thiếu chữ ký hoặc sai trạng thái tạo lỗi. | `backend/src/learner/learner-attendance.service.ts:120` |
| 5 | Hủy điểm danh kèm lý do | Kiểm role, nhánh trạng thái và audit. | `backend/src/team-center/team-attendance.service.ts:422` |

**Dữ liệu biên** Token cũ/epoch cũ, đã check in, yêu cầu chữ ký, chỉnh tay, hủy.

## Hành vi trên worktree

- (Gate 4 · `M07`/`M08`, `BIZ-05`): Khi khóa `OFFLINE` bật `requireAttendanceForCompletion = true`, điểm danh hợp lệ tại ít nhất một buổi không bị hủy (`CHECKED_OUT` nếu `requireCheckOut = true`, ngược lại `CHECKED_IN` hoặc `CHECKED_OUT`; kèm `learnerSignatureKey` nếu `requireLearnerSignature = true`) tham gia xét hoàn thành khóa theo logic `AND` cùng bài học (hỗ trợ khóa thuần offline `0` bài học), bài tập bắt buộc và bài kiểm tra bắt buộc. Khóa `ONLINE` tiếp tục từ chối `requireAttendanceForCompletion = true` (`400`).
- `TeamAttendanceService.manual` stage tài sản chứng chỉ ngoài transaction rồi chạy trong một transaction theo thứ tự khóa `Enrollment FOR UPDATE` → `OfflineSession FOR UPDATE` và gọi `CourseCompletionService.reconcileEnrollment`. `LearnerAttendanceService.submit` dùng mô hình hai giao dịch: `TX1` khóa `OfflineSession FOR UPDATE` để ghi nhận `OfflineAttendance` và chữ ký; sau khi `TX1` commit, stage tài sản ngoài lock rồi chạy `TX2` (`CourseCompletionService.reconcileEnrollmentByUserCourse`, khóa `Enrollment FOR UPDATE`) để xét hoàn thành và cấp chứng chỉ kèm `CertificateSnapshot`. Nếu `TX2` lỗi hoặc gián đoạn, `OfflineAttendance` và chữ ký đã commit được giữ nguyên (không rollback chữ ký) và được `CourseCompletionService.recoverPendingAttendanceCompletions` tự động khôi phục bền vững, idempotent mà không cần học viên check-out lại; khi có khóa lỗi `prepareCertificateAssets` hoặc bản ghi lỗi ở đầu hàng đợi `LIMIT 50`, worker tiếp tục quét tối đa `10` lượt có loại trừ `failedCourses` và `seenEnrollmentIds` để không làm nghẽn các bản ghi hợp lệ phía sau (`course-completion-recovery.spec.ts`).
- `CourseCompletionService`, `computeCourseProgress`, `CourseProgressBatchService` (`evaluateEnrollments` và `canonicalCompletedEnrollmentSql`), `EnrollmentsService`, `LearnerCatalogService`, `LearnerDashboardService`, `AdminOverviewService` và FL-17 Smart Revoke dùng chung cùng một điều kiện hoàn thành. [B-017](../BUGS.md#b-017).

## Trạng thái tải ở màn học viên

Học viên mở liên kết QR để điểm danh. Màn hình có khung chờ khi đọc phiên. Khi gửi, nút khóa và chữ ký hiển thị tiến độ nếu có số liệu. Lỗi hiển thị thông báo API và giữ chữ ký.

## Giao diện Phase 4A

Danh sách khóa học và bảng điểm danh dùng giao diện v2. Hộp thoại QR và chữ ký theo vùng hiển thị. Mã QR, bản xem trước và khung ký trên `/attendance/scan` giữ nền trắng ở cả hai chế độ màu.

## Checklist QA

Các ca hồi quy trong [ma trận FL-25](../FL-25-IMPLEMENTATION.md) dùng PostgreSQL riêng và trình duyệt Chromium.

- [x] Nối `::ignored` vào QR hợp lệ hoặc thêm số 0 đầu trường phút. Trước đây API có thể chấp nhận chuỗi đã sửa. Bây giờ trả 400, vẫn chấp nhận phút hiện tại và phút liền trước theo chính sách cũ.
- [x] Gửi ghi chú toàn dấu cách hoặc tab khi sửa hoặc hủy. Trước đây chuỗi không rỗng vượt qua DTO. Bây giờ trả 400 trước khi ghi. Hai yêu cầu hủy hợp lệ đồng thời chỉ tạo một audit, giữ chữ ký và giờ vào/ra.
- [x] Mở QR từ danh sách cũ, cho lần làm mới sau 45 giây trả 500. Trước đây ảnh có thể còn sau khi hết hạn. Đồng hồ dùng giờ phản hồi QR, giữ ảnh còn hạn, ẩn khi đến hạn và hiện mã mới khi polling phục hồi.
- [x] Cho upload trả 500 rồi ký lại. Trước đây thông báo cũ vẫn hiện. Nay nét ký còn sau lỗi, có thể gửi lại nguyên chữ ký hoặc xóa và ký lại để bỏ lỗi cũ.

- [x] Ký ở chiều dọc, xoay ngang và kiểm tra nét ký còn nguyên. Xóa chữ ký, kiểm tra nút xác nhận bị khóa nếu bắt buộc ký, sau đó ký lại và gửi.

- [x] **B9** — Mở QR qua mốc 45 giây hoặc để phiên hết hạn. Trước đây lần tải lại làm mất QR và đồng hồ tiếp tục tick sau khi hết hạn. Giờ nền giữ QR khi tải hoặc lỗi, poll tạm dừng ở tab ẩn và đồng hồ dừng khi hết hạn, thay mã QR bằng thông báo hết hạn. Kiểm tra Network, QR hiện tại và thông báo hết hạn.

- [x] Mở liên kết QR trên mạng chậm. Vẽ chữ ký, bấm gửi hai lần và kiểm tra một yêu cầu. Cho lần gửi trả lỗi từ máy chủ rồi thử lại với cùng chữ ký.

- [x] **Hủy request và tiến độ chữ ký** — Các helper đọc danh sách, mã QR, roster và xử lý token điểm danh nhận signal tùy chọn. Với callback tải chữ ký, kiểm tra chỉ báo phần trăm khi biết tổng số byte.

- [x] **Happy path** — Mở pha, quét và nộp đúng, đóng và in roster.
- [x] **Validation** — Token rỗng/sai/quá dài, chữ ký quá lớn hoặc PNG hỏng/thiếu `IEND`/sai zlib.
- [x] **Mất mạng hoặc timeout** — Mất mạng/timeout khi nộp hiển thị `ambiguousOutcome` không tự gửi lại, giữ chữ ký và đối chiếu trạng thái máy chủ (kể cả fallback khi QR hết hạn).
- [x] **Phân quyền** — Proctor ngoài buổi/learner chưa đăng ký/RBAC/cross-org/IDOR.
- [x] **Thao tác lặp** — Double submit/transition hai người và xung đột chéo R16 trên PostgreSQL thật.
- [x] **Dữ liệu cũ hoặc rỗng** — Buổi cũ và danh sách rỗng.
- [x] **Ca đặc thù** — Xác nhận self QR và giám thị theo hai đường; với khóa `OFFLINE` bật `requireAttendanceForCompletion = true`, điểm danh hợp lệ tự động xét hoàn thành khóa và cấp chứng chỉ (kèm khôi phục bền vững nếu `TX2` gián đoạn), còn khóa `requireAttendanceForCompletion = false` không xét điểm danh khi cấp chứng chỉ.

### Ca hồi quy đã chạy trên worktree

- [x] **PASS** · B-017 · Jest `admin-courses.e2e-spec.ts` (19/19) và `fl24-offline-sessions.e2e-spec.ts` (19/19) kiểm contract gate trên khóa offline.
- [x] **PASS** · R16–R20 · Jest `fl25-attendance.e2e-spec.ts` (14/14) kiểm đồng thời chéo, nhất quán lưu trữ chữ ký, kiểm tra cấu trúc/giải nén PNG, phân quyền/IDOR/chống rò rỉ.
- [x] **PASS** · UI & Live · Playwright `fl25-attendance.spec.ts` (20/20), `fl24-offline-sessions.spec.ts` (3/3: 1 S-10 với SSR course fixture + 2 S-31) và `backend/scripts/verify-fl25-live-runner.mjs` (`FL25_LIVE_PASS`).

### Cập nhật tải và mutation trên Team Center

Danh sách buổi điểm danh và mã QR dùng `keepPreviousData` và `preserveDataOnError` để giữ dữ liệu đang hiển thị khi polling lỗi; lỗi polling nền của danh sách buổi hiển thị qua toast không chặn thao tác thay vì thay thế danh sách. Polling QR chạy ngầm mỗi 45 giây không làm mờ hay xoay UI, dừng khi tab ẩn và ngừng đồng hồ 1 giây khi phiên hết hạn. Chuyển trạng thái buổi dùng `useKeyedBusy` theo từng `session.id`, hiển thị spinner đúng nút đang bấm và khóa đóng hộp thoại xác nhận đóng buổi trong lúc gửi. Roster giữ hàng khi lọc/phân trang, khóa các nút chỉnh/hủy/xem trước trong lúc mutation chạy và bỏ qua thông báo lỗi cho request bị hủy. Modal chữ ký dùng `useBlobUrl` (hủy request và thu hồi object URL khi đóng/đổi buổi), hiển thị tiến độ upload thật khi có byte count và xóa lỗi cũ khi vẽ lại.

Điều kiện tái hiện lỗi cũ: polling QR hoặc danh sách buổi lỗi trong khi modal đang mở, nhấn đúp sửa/hủy hoặc đóng hộp thoại trong lúc mutation đang chạy. Hành vi đúng: nội dung hiện tại tiếp tục dùng được, lỗi polling không xóa QR hay danh sách, hộp thoại chặn đóng khi đang xử lý và mỗi thao tác chỉ gửi một lần.

Checklist hồi quy:
- [x] poll danh sách buổi hoặc QR lỗi không làm mất dữ liệu đang hiển thị;
- [x] poll dừng ở tab ẩn và đồng hồ dừng sau khi phiên hết hạn;
- [x] lọc/phân trang roster giữ hàng cũ, pager bị khóa khi tải và request bị hủy không hiện toast rỗng;
- [x] bấm chuyển pha/sửa/hủy liên tục chỉ gửi một request, hộp thoại chặn đóng (cả Escape và click ngoài) khi đang gửi;
- [x] lỗi GET chữ ký có nút thử lại, object URL được thu hồi khi rời modal;
- [x] upload chữ ký hiển thị tiến độ thật khi có byte count và xóa lỗi cũ khi vẽ lại chữ ký.

Tổng quan: [PROJECT_OVERVIEW.md](../PROJECT_OVERVIEW.md#trạng-thái-tải-và-lỗi-dùng-chung-ở-frontend).

## Tái cấu trúc Release B · Wave B6 — Bảo toàn cấp chứng chỉ khi khôi phục điểm danh (`CertificateSnapshotService`)

- **Phạm vi & kiểm chứng:** Sau khi tách [`certificate-asset-staging.ts`](../../backend/src/progress/certificate-asset-staging.ts) và [`certificate-snapshot-payload.ts`](../../backend/src/progress/certificate-snapshot-payload.ts), luồng khôi phục `TX2` (`recoverPendingAttendanceCompletions`) tiếp tục staging tài sản ngoài lock giao dịch và tạo `CertificateSnapshot` nguyên tử trong giao dịch; `gate4-offline-attendance-completion.e2e-spec.ts` và `fl25-attendance.e2e-spec.ts` đều PASS. Xem [Báo cáo Wave B5–B6](../refactoring/release-b/wave-B5-B6.md) · [Tổng quan](../PROJECT_OVERVIEW.md).
