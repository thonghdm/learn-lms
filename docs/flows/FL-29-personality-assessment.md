# FL-29 — Khảo sát tính cách

[Tổng quan hệ thống](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow) · [API, quyền và cách kích hoạt](../personality-assessment.md)

## Điều kiện và kết quả

Trong Academic Learning, migration `20261224100000_personality_default_questions` tạo bản nháp Q01–Q28. Quản trị viên kiểm tra bản dịch VI/EN/ZH-TW, xuất bản rồi chọn phiên bản mặc định và bật module. Người dùng mới đủ điều kiện nhận lời mời sau đăng nhập. Người dùng cũ có thể mở khảo sát từ hồ sơ. Lời mời tự nguyện và lỗi khảo sát không cản trở việc sử dụng LMS.

```mermaid
flowchart LR
  A["Quản trị xuất bản bản nháp"] --> B["Chọn mặc định và bật module"]
  B --> C["Lời mời sau đăng nhập hoặc mở từ hồ sơ"]
  C --> D["Lượt làm gắn phiên bản"]
  D --> E["Lưu đáp án và khôi phục tiến độ"]
  E --> F["Nộp và tính điểm ở backend"]
  F --> G["Kết quả riêng tư và lịch sử"]
  G --> H["Đồng ý đóng góp vào thống kê"]
```

## Các bước và nhánh lỗi

| Bước | Hành vi | Điểm kiểm tra trong mã |
| --- | --- | --- |
| Quản trị phiên bản | Xuất bản tạo bản chụp câu hỏi. Lượt đã bắt đầu tiếp tục dùng phiên bản ban đầu. | `personality-catalog.service.ts` |
| Lời mời | Kiểm tra qua `POST /personality/invitation/check` (chỉ đọc) và chỉ ghi `invitedAt` qua `POST /personality/invitation/shown` sau khi hiển thị hộp thoại. Có thể bắt đầu, thực hiện sau hoặc từ chối. Từ chối dừng lời mời tự động. | `personality-invitation.tsx`, `personality-preferences.service.ts` |
| Lưu và nộp | Chỉ báo đã lưu khi API xác nhận. Điểm 0 là câu đã trả lời. Nộp thiếu câu bị chặn. Nộp lại trả cùng kết quả. | `personality-attempt.service.ts`, `scoring.ts` |
| Hồ sơ và báo cáo | Chỉ chủ sở hữu xem kết quả chi tiết. Kết quả khảo sát lưu riêng với `User.mbtiType`. Thống kê tính cách mặc định tắt đóng góp, áp ngưỡng 10 người và đọc lại sự đồng ý ở lần truy vấn tiếp theo. | `profile-personality.tsx`, `personality-report.service.ts` |

## Cập nhật kiểm chứng 2026-12-16

Quyền quản trị và báo cáo Personality yêu cầu tài khoản đang hoạt động có membership `default-academic`; System Admin ở tổ chức riêng hoặc membership Academic đã tắt bị từ chối. Manager chỉ nhận cohort trong cây OrgUnit đang quản lý. Khi manager chỉ quản một nút con, báo cáo trả nhóm tại nút gốc trong phạm vi của manager, không bỏ sót và không gom người ngoài phạm vi. Worker retention tôn trọng `PERSONALITY_RETENTION_WORKER_ENABLED=false`, chống chạy chồng trong cùng tiến trình và không đổi `retentionDays`. Lời mời chỉ gọi `shown` sau khi hộp thoại đã render; request này bị hủy khi rời trang hoặc đổi tài khoản.

Đã chạy `personality.e2e-spec.ts` (7/7 pass) và `fl29-personality-assessment.e2e-spec.ts` (5/5 pass) trên PostgreSQL 16 schema cô lập; scoring/import unit test: 20/20 pass; Playwright `personality.spec.ts` (12/12 pass) và `fl29-personality-assessment.spec.ts` (19/19 pass) cùng live BFF `fl29-live-bff.spec.ts` (1/1 pass). Xem chi tiết ma trận AC01–AC18 tại [kế hoạch FL-29](../FL-29-IMPLEMENTATION.md).

## Trạng thái tải ở màn học viên

Trang hồ sơ giữ lịch sử khi phân trang, khóa phân trang lúc tải và cho thử lại khi lỗi. Lỗi xóa giữ hộp xác nhận và trang lịch sử. Trang khảo sát giữ phần giới thiệu khi bắt đầu, giữ đáp án khi nộp lỗi và khóa đến lúc chuyển kết quả khi nộp thành công. Khi lưu đáp án gặp answerChanged, trang lấy revision mới và thử lưu lại một lần cho xung đột đó. Trang kết quả báo rỗng hoặc lỗi.

## Trạng thái tải ở màn hình quản trị

Báo cáo giữ dữ liệu khi làm mới và báo lỗi nền qua toast. Nhập Excel hiển thị tiến độ tải và xử lý, còn danh sách phiên bản giữ dữ liệu khi cập nhật. [Trạng thái tải và lỗi dùng chung ở frontend](../PROJECT_OVERVIEW.md#trạng-thái-tải-và-lỗi-dùng-chung-ở-frontend).

## Phase 2.5 · Bố cục mobile và nhãn dùng chung

Bố cục mobile từng ảnh hưởng cả desktop. Thử các bước dưới đây ở 767px. Tại 768px và 1280px, so sánh bố cục và thao tác với e6a2505. Trên cả hai phiên bản, kiểm tra [nhãn](../../DESIGN.md) đậm vừa, không bị cắt hoặc lẫn với mô tả. Từ 48rem giữ bố cục cũ.

Từ /profile chọn Khảo sát tính cách để xem lịch sử, đồng ý chia sẻ hoặc mở bài. Trước đây bảy lựa chọn một hàng bị hẹp trên điện thoại. Khi vùng trả lời dưới 356px, bảy mức chuyển sang hàng dọc có nhãn. Giữ nguyên thứ tự và điểm. Trang kết quả cho phép ngày xuống dòng.

## Checklist QA

- [ ] Kiểm tra đủ bảy radio, nhãn và focus ở 320, 360 và 768px. Thử chọn bằng phím, lưu lại, nộp và mở lịch sử trong Tài khoản.

- [ ] **B9** — Chuyển focus liên tiếp khi mở báo cáo Personality. Trước đây focus có thể phát yêu cầu liên tiếp. Giờ `usePolling` dùng chu kỳ `null` và cooldown 15 giây. Làm focus nhiều lần trong 15 giây, kiểm tra chỉ có một lần tải lại, giữ dữ liệu khi lỗi và không phát yêu cầu định kỳ.

- [ ] Mô phỏng mất kết nối khi lấy lại báo cáo và thử đóng hộp nhập Excel trong lúc gửi.

- [ ] Mở khảo sát ở hai tab để tạo xung đột revision rồi kiểm tra tab gửi sau dùng revision mới. Khi nộp, mô phỏng timeout và kiểm tra cảnh báo kết quả chưa xác định, đáp án còn và không tự gửi lại. Cho xóa từ hồ sơ trả lỗi, kiểm tra hộp xác nhận và lịch sử còn nguyên.

- [ ] Rời trang khi yêu cầu kiểm tra lời mời còn chờ và kiểm tra yêu cầu bị hủy. Khi chọn để sau hoặc từ chối trên mạng chậm, chỉ nút được chọn hiển thị đang xử lý và hộp thoại giữ mở trong lúc gửi. Trên báo cáo quản trị, lấy lại tiêu điểm nhiều lần trong 15 giây để kiểm tra chỉ có một lần tải lại. Để trang mở để kiểm tra không phát sinh tải định kỳ.

- [ ] Bấm **Khảo sát tính cách** để mở **Ngân hàng câu hỏi** nếu có quyền xem. Với vai trò không có quyền đó, mở tab đầu tiên được cấp quyền.

- [ ] Khi v1 và v2 đều đã xuất bản, chỉ bản được chọn trong Cấu hình phát hành có nhãn **Phiên bản mặc định**. Đổi mặc định rồi mở lại danh sách để kiểm tra nhãn chuyển sang bản mới.

- [ ] Admin có quyền tạo câu hỏi tải mẫu Excel và điền `code`, `dimension`, `trait`, `vi`, `en`, `zh-TW`. Xem trước báo lỗi theo dòng. Mã trùng, sai chiều hoặc thiếu dịch chặn toàn bộ lần nhập. Nhập thành công thêm câu vào ngân hàng để chọn khi làm bản nháp.

- [ ] Tài khoản mới nhận lời mời ở lần đủ điều kiện đầu tiên. Tài khoản cũ vào từ hồ sơ. API lời mời lỗi vẫn đến đúng trang đích.
- [ ] Đáp án trung lập được lưu và khôi phục sau khi tải lại. Đổi phiên bản mặc định trong lúc làm vẫn giữ câu hỏi ban đầu.
- [ ] User khác và quản trị viên không đọc được kết quả cá nhân. Thu hồi đồng ý có hiệu lực ở lần đọc thống kê tiếp theo.
- [ ] Bảng dưới ngưỡng chỉ hiển thị thông báo ẩn. Quản lý chỉ nhận báo cáo trong phạm vi được cấp.

## Hồi quy FL-29

Fixture admin chỉ có role cũ có thể nhận 403 khi tải mẫu. Dùng system_admin và khóa nội bộ thử nghiệm. Thiếu khóa phải trả 403. Mock trình duyệt dùng /api/bff và cung cấp counts.totalUnread để tránh lỗi tải trang.

- [ ] Kiểm tra 0, 1, 9 người đồng ý, kể cả 9 người có 10 lượt. Phân bố phải bị ẩn.
- [ ] Kiểm tra 11 → 10 → 9 người khi rút đồng ý. Ở 9 người, truy vấn tiếp theo phải ẩn phân bố.
- [ ] Kiểm tra 7 lựa chọn ở 320, 360, 767, 768 và 1280px.

[Tổng quan](../PROJECT_OVERVIEW.md) · [Kế hoạch](../FL-29-IMPLEMENTATION.md)

## Gate 5 — Kiểm tra hồi quy

Tháng MBTI theo Asia/Ho_Chi_Minh. Chỉ tính người đồng ý chia sẻ vào phân bố. Ẩn phân bố khi phần còn lại từ 1 đến 9 người. Thử rút đồng ý và kiểm tra lại tháng trước. [Tổng quan](../PROJECT_OVERVIEW.md)

### Rà soát cuối Gate 5

Kiểm tra rút đồng ý trong nhóm 10 người rồi truy vấn lại tháng cũ. Đổi thời gian hoàn thành từ 16:59:59.999 UTC sang 17:00:00 UTC ngày cuối tháng phải chuyển sang tháng Việt Nam kế tiếp.
