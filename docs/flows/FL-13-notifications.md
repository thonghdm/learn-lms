# FL-13 — Thông báo realtime, gửi email và lịch phát

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**Màn hình** [S-19](../PROJECT_OVERVIEW.md#s-19), [S-35](../PROJECT_OVERVIEW.md#s-35), [S-38](../PROJECT_OVERVIEW.md#s-38), [S-40](../PROJECT_OVERVIEW.md#s-40). **Phát hiện** —.

## Điều kiện và kết quả

- **Đầu vào** Có người nhận phù hợp, SMTP cấu hình khi dùng email.
- **Đầu ra** Thông báo đến người đúng scope, trạng thái đọc/gửi cập nhật.

```mermaid
sequenceDiagram
  actor R as Quản trị
  participant S as Announcement và worker
  participant D as PostgreSQL
  participant E as SMTP
  actor U as Người nhận
  R->>S: Soạn và phát hoặc đặt lịch
  S->>D: Lưu announcement và record người nhận
  S-->>U: Sự kiện SSE khi có cập nhật
  U->>S: Đọc hoặc đánh dấu đã đọc
  S->>D: Đọc hoặc cập nhật readAt
  opt Có cấu hình gửi email
    S->>E: Gửi từ hàng đợi
    E-->>S: Trạng thái giao hoặc lỗi
    S->>D: Lưu kết quả hoặc lịch retry
  end
```

## Các bước và nhánh lỗi

| Bước | Xử lý | Nhánh lỗi và việc cần đối soát | Bằng chứng |
| --- | --- | --- | --- |
| 1 | Lịch worker và phát announcement | Kiểm dữ liệu đến lịch, ngừng phát hoặc target rỗng. | `backend/src/admin/announcements/announcements.service.ts:56` |
| 2 | Tải và lọc thông báo của learner | Kiểm rỗng và lọc unread. | `backend/src/learner/learner-dashboard.service.ts:1094` |
| 3 | Kết nối SSE để đồng bộ UI | Kiểm khi reconnect và token hết hạn. | `frontend/components/learner/NotificationRealtimeProvider.tsx:226` |
| 4 | Claim các email chờ gửi và ghi kết quả SMTP | Có lỗi gửi, trạng thái retry và timeout cơ bản. | `backend/src/organizations/notifications.service.ts:66` |
| 5 | Quản trị yêu cầu gửi lại bản ghi lỗi | Kiểm quyền và email không thuộc điều kiện retry. | `backend/src/admin/logs/admin-logs.controller.ts:29` |

**Dữ liệu biên** Bật/tắt email, hai worker, đọc lại, reconnect, gửi lỗi.

## Trạng thái tải ở màn học viên

Trung tâm thông báo giữ danh sách khi tải lại theo tìm kiếm, bộ lọc hoặc cập nhật realtime. Đánh dấu đã đọc có trạng thái riêng cho từng hàng và một trạng thái riêng cho đánh dấu tất cả. Sau khi lưu, danh sách tải lại để đồng bộ số chưa đọc. Lỗi thao tác có thông báo.

## Trạng thái tải ở màn hình quản trị

Nút nhân bản có trạng thái xử lý theo hàng. Hộp soạn thông báo giữ nội dung khi lưu lỗi và chặn đóng trong lúc gửi. [Trạng thái tải và lỗi dùng chung ở frontend](../PROJECT_OVERVIEW.md#trạng-thái-tải-và-lỗi-dùng-chung-ở-frontend).

## Phase 2.5 · Bố cục mobile và nhãn dùng chung

Bố cục mobile từng ảnh hưởng cả desktop. Thử các bước dưới đây ở 767px. Tại 768px và 1280px, so sánh bố cục và thao tác với e6a2505. Trên cả hai phiên bản, kiểm tra [nhãn](../../DESIGN.md) đậm vừa, không bị cắt hoặc lẫn với mô tả. Từ 48rem giữ bố cục cũ.

Trước đây tin đã đọc và chưa đọc có tiêu đề cùng độ đậm. Hộp thư chia nhóm Đã ghim và Gần đây theo từng trang. Tin chưa đọc có chấm, tiêu đề đậm và nền accent nhẹ. Mở tin vẫn đánh dấu đã đọc rồi hiển thị chi tiết hoặc chuyển tới actionUrl. Menu … cho phép đánh dấu riêng. Đọc tất cả bao gồm cả tin ngoài kết quả tìm kiếm và yêu cầu xác nhận khi có từ khóa.

## Checklist QA

- [ ] Kiểm tra cả bốn tổ hợp ghim và đã đọc. Mở menu không làm thay đổi trạng thái. Đánh dấu tin cuối trên trang Chưa đọc, kiểm tra về trang trước, bộ đếm và cập nhật realtime. Thử hủy xác nhận khi đang tìm.

- [ ] **B1** — Đánh dấu đã đọc khi danh sách đang đồng bộ. Trước đây updater của danh sách cập nhật luôn state của provider. Giờ `NotificationsCenterView` đồng bộ bộ đếm từ dữ liệu trả về trong effect riêng. Đánh dấu theo hàng rồi đánh dấu tất cả và xác nhận huy hiệu khớp số chưa đọc trên máy chủ.
- [ ] **B7** — Làm mới đối tượng phiên với cùng access token, rồi mô phỏng SSE trả 401 hoặc 403. Trước đây đổi đối tượng phiên làm reconnect và lỗi quyền tiếp tục thử. Giờ `NotificationRealtimeProvider` dùng chuỗi token và dừng vòng reconnect khi gặp hai mã này. Kiểm tra kết nối giữ nguyên khi token giữ nguyên và không mở lại sau lỗi quyền.
- [ ] **B10** — Mở `NotificationsCenterView` trên mạng chậm rồi đổi bộ lọc/từ khóa/trang hoặc rời màn hình, và kiểm tra lần đọc số chưa đọc ban đầu trong `NotificationRealtimeProvider` khi đổi phiên hoặc rời màn hình. Trước đây cả hai lần đọc được khởi động qua timer 0 ms. Giờ vòng đời đọc khởi động trực tiếp và dọn yêu cầu đang chạy qua AbortSignal. Kiểm tra trong Network rằng yêu cầu cũ bị hủy và phản hồi trễ không cập nhật màn hình mới.

- [ ] Bấm đúp nút nhân bản, rồi thử nhấn Escape khi đang lưu bản nháp.

- [ ] Cho đánh dấu một hàng và đánh dấu tất cả lần lượt trả lỗi. Kiểm tra có thông báo và nút dùng lại được. Cho lần tải lại danh sách trả lỗi và thử lại ngay dưới thanh tìm kiếm.

- [ ] Đánh dấu đọc nhiều mục gần nhau và kiểm tra danh sách cùng huy hiệu chưa đọc được cập nhật. Làm mới đối tượng phiên với cùng token để kiểm tra SSE giữ kết nối. Khi SSE nhận `401` hoặc `403`, kiểm tra không có yêu cầu kết nối lại.

- [ ] **Happy path** — Phát announcement tới đúng nhóm và đánh dấu đọc.
- [ ] **Validation** — Tiêu đề rỗng/sai lịch/quá dài.
- [ ] **Mất mạng hoặc timeout** — Ngắt SSE và SMTP.
- [ ] **Phân quyền** — Sai user không đọc/sửa hoặc retry bản ghi ngoài quyền.
- [ ] **Thao tác lặp** — Publish/mark-all/retry hai lần.
- [ ] **Dữ liệu cũ hoặc rỗng** — Thông báo lịch sử, không có unread.
- [ ] **Ca đặc thù** — Kiểm dedupe, rollback, email lỗi và khôi phục worker.

### Hồi quy màu nút trong hàng

Mở /dashboard/notifications và rê chuột từ tiêu đề thông báo chưa đọc sang nút Đánh dấu đã đọc. Trước đây nút và hàng cùng dùng màu hover nên khó thấy ranh giới. Kiểm tra ở cả giao diện sáng và tối. Khi trỏ vào nút, nền nút phải khác nền hàng. Khi rời hàng, màu trở về ban đầu. Xem [checklist FE](../FE_CHECKLIST.md).

### Menu trên màn hình cảm ứng

Trước đây khi chạm dấu ba chấm của tin chưa đọc, nút vẫn cùng màu với hàng vì thiết bị cảm ứng không kích hoạt hover chuột. Nút nay đổi nền khi nhấn và giữ nền riêng suốt thời gian menu mở. Mục Đánh dấu đã đọc đổi nền khi nhấn hoặc được chọn bằng bàn phím.

- [ ] Trên mobile sáng và tối, chạm nút ba chấm, kiểm tra nền nút và vùng chạm tối thiểu 44px. Đóng menu mà không chọn, xác nhận màu trở về ban đầu và tin vẫn chưa đọc.
- [ ] Mở lại và chọn Đánh dấu đã đọc. Xác nhận chỉ một yêu cầu được gửi, dấu ba chấm biến mất và tin vẫn nằm trong danh sách Tất cả.

## Hồi quy [FL-07](FL-07-homework.md)

Khi nộp bài, chỉ gửi thông báo cho người được gán chấm đang hoạt động, có membership và đúng phạm vi học viên. Cấp lượt không tạo loại thông báo mới.
