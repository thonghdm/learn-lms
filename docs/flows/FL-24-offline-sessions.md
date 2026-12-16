# FL-24 — Lập buổi và đăng ký học offline

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**Màn hình** [S-31](../PROJECT_OVERVIEW.md#s-31), [S-10](../PROJECT_OVERVIEW.md#s-10), [S-25](../PROJECT_OVERVIEW.md#s-25). **Phát hiện** —.

## Điều kiện và kết quả

- **Đầu vào** Khóa `OFFLINE` thuộc `default-academic` (quản trị cho phép `DRAFT`/`PUBLISHED` và chặn `ARCHIVED` với `409`; học viên yêu cầu khóa `PUBLISHED` kèm `Enrollment` `ACTIVE`), actor có quyền `course` + membership học thuật active, và giám thị là thành viên học thuật active.
- **Đầu ra** Buổi học, sức chứa (`capacity`), roster, trạng thái đăng ký (`OfflineAttendance`), và `AuditLog` (`AuditScope.ACADEMIC`, `organizationId = 'default-academic'`) đồng bộ dưới khóa giao dịch PostgreSQL.

```mermaid
flowchart TD
  A["Bắt đầu"] --> B["Kiểm tra quyền, khóa OFFLINE & membership"]
  B --> C{"Điều kiện phù hợp?"}
  C -->|Có| S1["Quản trị buổi (tạo/sửa/xếp thứ tự/hủy)"]
  S1 --> S2["Gán proctor học thuật active & kiểm tra timezone offset"]
  S2 --> S3["Đăng ký / gán roster dưới khóa OfflineSession FOR UPDATE"]
  S3 --> S4["Hủy đăng ký / hủy buổi / đồng bộ hủy ghi danh"]
  S4 --> F["Lưu PostgreSQL & ghi AuditLog ACADEMIC"]
  C -->|Không| E["Trả 400 / 403 / 404 / 409"]
```

## Các bước và nhánh lỗi

| Bước | Xử lý | Nhánh lỗi và việc cần đối soát | Bằng chứng |
| --- | --- | --- | --- |
| 1 | Lấy lựa chọn phân công và quản lý buổi | Tái kiểm tra actor học thuật + quyền `course:view` (`options`, `list`, `signature`), chỉ liệt kê user học thuật active. | `backend/src/attendance/offline-sessions.service.ts:31` |
| 2 | Tạo, sửa và sắp xếp buổi theo lịch và khóa | Yêu cầu khóa `OFFLINE` (chặn `ONLINE` `400`, `ARCHIVED` `409`, tổ chức riêng `404`), bắt buộc `startsAt`/`endsAt` có timezone offset (`Z` hoặc `±HH:MM`) và `startsAt < endsAt`, kiểm proctor là thành viên học thuật active trong transaction, ghi `AuditLog`. | `backend/src/attendance/offline-sessions.service.ts:171` |
| 3 | Đăng ký seat và cập nhật roster | Khóa chuẩn `Enrollment FOR SHARE (ORDER BY id ASC)` trước `OfflineSession FOR UPDATE`, chỉ chấp nhận học viên có `Enrollment` đã khóa `FOR SHARE` (tái kiểm tra OrgUnit giới hạn trong tập ứng viên đã khóa, loại trừ hàng mới phát sinh sau khóa), chặn khóa chưa `PUBLISHED` (`403`), không chiếm chỗ trùng khi đăng ký lặp, giữ `registeredCount <= capacity` (`409` khi hết chỗ), chặn ghi đè `OfflineAttendance` đã `CANCELLED` có lịch sử điểm danh FL-25 (`409`), ghi `AuditLog`. | `backend/src/attendance/offline-sessions.service.ts:457`, `backend/src/attendance/offline-sessions.service.ts:526`, `backend/src/attendance/offline-sessions.service.ts:633` |
| 4 | Xử lý hủy đăng ký, hủy buổi và đồng bộ hủy ghi danh | Hủy đăng ký trả lại chính xác 1 chỗ và chặn hủy lịch sử đã check-in (`409`); hủy buổi khóa `Course FOR NO KEY UPDATE` và chặn khóa `ARCHIVED` (`409`) trước khi chạm buổi/điểm danh/audit, xóa cứng nếu chưa có lịch sử và chuyển `CANCELLED` (chỉ hủy hàng `REGISTERED`, giữ nguyên `CHECKED_IN`/`CHECKED_OUT`/`ABSENT` và chữ ký) nếu đã có dữ liệu; `EnrollmentsService.unenroll` tự hủy các chỗ `REGISTERED` đang mở mà vẫn bảo toàn lịch sử điểm danh; `TeamAttendanceService.roster` ẩn các hàng tự hủy không có lịch sử điểm danh. | `backend/src/attendance/offline-sessions.service.ts:381`, `backend/src/enrollments/enrollments.service.ts:313`, `backend/src/team-center/team-attendance.service.ts:272` |

**Dữ liệu biên** Hết chỗ cạnh tranh đồng thời, đăng ký trùng, bản ghi `CANCELLED` đã có `checkedInAt`/`checkedOutAt`/`learnerSignatureKey` từ FL-25, timestamp thiếu timezone offset, khóa `ARCHIVED`/`DRAFT`/`ONLINE`, điều chuyển `OrgUnit` giữa chừng (giữ nguyên `Enrollment` và chỗ ngồi).

## Quy tắc nghiệp vụ và bảo mật

- **Phạm vi và quyền**: Mọi thao tác quản trị trên `/admin/courses/:courseId/sessions*` tái kiểm tra `User.active`, membership `'default-academic'` active và quyền RBAC `course` trong transaction; proctor trên `/team-center/attendance/sessions*` chỉ thấy và thao tác buổi `OFFLINE` gán cho mình.
- **Sức chứa và cạnh tranh**: `register` và `roster` khóa theo thứ tự chuẩn `Enrollment FOR SHARE (ORDER BY id ASC)` trước `OfflineSession FOR UPDATE` (đồng bộ với `EnrollmentsService.unenroll` khóa `Enrollment FOR UPDATE` -> `OfflineSession FOR UPDATE`), đồng thời chỉ chấp nhận các học viên có hàng `Enrollment` đã được khóa `FOR SHARE` ở bước đầu (FL24-R06: tái kiểm tra đơn vị trong `roster` giới hạn trên tập ứng viên đã khóa, loại trừ hàng mới phát sinh hoặc mới chuyển đơn vị sau khi khóa, không khóa bổ sung sau `OfflineSession FOR UPDATE`), chống race giữa đăng ký/gán roster với hủy ghi danh, chống vượt `capacity`, chống deadlock và chống trùng hàng `(sessionId, userId)`.
- **Bảo vệ khóa lưu trữ (FL24-R07)**: `remove()` kiểm tra `course.status === 'ARCHIVED'` từ hàng `Course` đã khóa `FOR NO KEY UPDATE` và trả `409 Conflict` trước khi xóa/hủy buổi, cập nhật điểm danh hoặc ghi `AuditLog`.
- **Liên kết FL-25 và điều chuyển đơn vị**: Dữ liệu điểm danh FL-25 (`CHECKED_IN`, `CHECKED_OUT`, `ABSENT`, chữ ký, ghi chú hủy của giám thị) được bảo toàn khi hủy buổi, hủy ghi danh khóa học hoặc đăng ký lại. Điều chuyển `OrgUnit` giữ nguyên `Enrollment` và chỗ đã đăng ký nếu học viên vẫn `active` và thuộc `default-academic`.
- **Audit**: Ghi `AuditLog` (`AuditScope.ACADEMIC`, `organizationId = 'default-academic'`) trong cùng transaction cho `OFFLINE_SESSION_CREATE`, `OFFLINE_SESSION_UPDATE`, `OFFLINE_SESSION_REORDER`, `OFFLINE_SESSION_DELETE`, `OFFLINE_SESSION_CANCEL`, `OFFLINE_SESSION_ROSTER_ASSIGN`, `OFFLINE_SESSION_ROSTER_REMOVE`, `OFFLINE_SESSION_REGISTER`, `OFFLINE_SESSION_UNREGISTER`.

## Trạng thái tải ở màn học viên

Học viên đã đăng nhập mở danh sách buổi từ trang chi tiết khóa học (`LearnerOfflineSessions`). Lịch buổi định dạng theo `course.timezone` của tổ chức qua `formatSessionDateTime`. Nút đăng ký/hủy khóa theo từng buổi (`useKeyedBusy`), ẩn khi buổi đã quá hạn (`expired`). Khi gặp timeout hoặc lỗi mạng chưa rõ kết quả (`isUncertainOutcome`), giao diện hiển thị `t.common.loading.ambiguousOutcome` và tải lại danh sách từ server mà không tự gửi lại thao tác.

## Trạng thái tải ở màn hình quản trị

`OfflineSessionsTab` dùng `usePolling(..., 30_000, { pauseWhenHidden: true })` kèm guard `!resource.loading && !busy` để không chạy chồng hoặc chạy ở tab ẩn, giữ dữ liệu cũ khi làm mới/lỗi nền (`keepPreviousData`, `preserveDataOnError`), không fallback quyền legacy theo tên role `admin`, và truyền `reload` vào `useBuilderMutation(reload)` để xử lý timeout an toàn không tự gửi lại. `OfflineSessionAssignModal` đồng bộ lại danh sách đã gán (`reloadFresh`) sau mọi thao tác. Bản xem trước bảng điểm danh (`AttendanceSheetPreview`) hủy tải chữ ký khi đóng và báo tiến độ theo số ảnh đã xử lý. [Trạng thái tải và lỗi dùng chung ở frontend](../PROJECT_OVERVIEW.md#trạng-thái-tải-và-lỗi-dùng-chung-ở-frontend).

## Checklist QA

- [x] **Tạo buổi & phân quyền** — Chặn `ONLINE` (`400`), `ARCHIVED` (`409`), tổ chức riêng (`404`), thiếu quyền RBAC (`403`).
- [x] **Phân công giám thị** — Chặn proctor không phải thành viên học thuật active (`400`); proctor khác bị chặn (`403`) trên Team Center.
- [x] **Đăng ký, sức chứa & cạnh tranh PostgreSQL thật** — 5 học viên tranh `capacity = 2` chỉ 2 thành công và 3 nhận `409`; đăng ký lặp song song giữ đúng 1 chỗ.
- [x] **Hủy đăng ký & hủy buổi** — Hủy đăng ký trả lại đúng 1 chỗ; hủy buổi chưa có dữ liệu xóa cứng, buổi có lịch sử chuyển `CANCELLED` và bảo toàn bản ghi/chữ ký/timestamp.
- [x] **Enrollment, Roster & FL-25** — Đăng ký/hủy buổi giữ nguyên `Enrollment`; hủy ghi danh khóa hủy chỗ `REGISTERED` đang mở và giữ lịch sử `CHECKED_IN`; roster ẩn hàng tự hủy; không cho ghi đè lịch sử FL-25 đã hủy.
- [x] **Điều chuyển OrgUnit** — Giữ nguyên `Enrollment`, chỗ ngồi và cập nhật đơn vị mới trên roster sau chuyển đơn vị.
- [x] **Timezone & Audit** — Từ chối timestamp thiếu timezone offset (`400`), lưu chuẩn UTC và ghi đủ `AuditLog` phạm vi `ACADEMIC`.
- [x] **Ca hồi quy đã chạy trên worktree (PostgreSQL thật cô lập)** — `backend/test/fl24-offline-sessions.e2e-spec.ts` (16/16 PASS trên PostgreSQL thật cô lập, gồm FL24-R07 chặn xóa/hủy buổi trên khóa `ARCHIVED` `409` và 7 ca race đồng thời gồm FL24-R06: chuyển đơn vị giữa chừng, ứng viên mới xuất hiện đua với hủy ghi danh, `Enrollment` tạo muộn sau kết quả khóa rỗng, gán tường minh giữ sức chứa & lịch sử) và `backend/test/admin-courses.e2e-spec.ts` (19/19 PASS); `backend tsc --noEmit`, `backend build`, `frontend tsc --noEmit`, `frontend build`, và `eslint` trên các tệp thay đổi đều PASS.
- [x] **UI (Playwright BFF giả lập — tách biệt kiểm thử backend thật)** — `frontend/tests/fl24-offline-sessions.spec.ts` (3/3 PASS trên Chromium với BFF/auth giả lập và SSR mock cục bộ): vòng khứ hồi múi giờ (`America/New_York` ↔ UTC ↔ `Asia/Ho_Chi_Minh`), lỗi mất phản hồi trên `LearnerOfflineSessions` (S-10) và `OfflineSessionAssignModal` (S-31) không tự gửi lại và hiện `ambiguousOutcome` kèm tải lại từ server, `OfflineSessionsTab` tạm dừng khi `document.hidden` và giữ bảng khi lỗi nền 500, `AttendanceSheetPreview` hủy request chữ ký khi đóng, và bố cục `390px`/`1440px` trên S-31 ở cả `vi`, `zh-TW`, `en`.
