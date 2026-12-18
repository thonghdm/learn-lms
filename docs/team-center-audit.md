# Rà soát Team Center và điểm danh trực tiếp

Ngày 10/12/2026 (UTC+7). Audit gốc kiểm tra mã `228047a`; phần hoàn tất được
đối chiếu với commit TC-05 `cd20e72` và working tree hiện tại (TC-06–TC-10).
Schema demo dự kiến là `team_center_demo_20261210`; backend localhost:3311 và
frontend localhost:3310. Các kết luận live bên dưới chỉ áp dụng cho dữ liệu
demo và các lần kiểm tra được ghi rõ, không đại diện production.

## Bảng tóm tắt

| Mã | Mức | Phát hiện | Trạng thái sau xử lý |
| --- | --- | --- | --- |
| TC-01 | P1 | Quản lý vẫn truy cập Team Center sau khi membership học viện bị vô hiệu hóa | Đã sửa; Phase 1 isolated verifier đạt, chưa kiểm tra live lại |
| TC-02 | P1 | Báo cáo lượt xem và hài lòng tính cả người ngoài tập nhân viên đang hoạt động | Đã sửa; báo cáo active và scope đạt Phase 1 verifier |
| TC-03 | P1 | Quản lý vẫn xem và duyệt chứng chỉ của nhân viên đã ngừng hoạt động | Đã sửa; lịch sử chỉ đọc đạt Phase 1 verifier |
| TC-04 | P1 | Duyệt chứng chỉ từ Team Center thiếu sự kiện trong nhật ký kiểm toán | Đã sửa; audit giao dịch duyệt đạt Phase 1 verifier |
| TC-05 | P2 | Buổi quá giờ vẫn hiển thị đang điểm danh và cho mở hộp QR | Đã sửa và commit `cd20e72` |
| TC-06 | P2 | QR là tự khai báo, không chứng minh có mặt tại lớp | Đã xử lý theo chính sách; còn giới hạn cố ý, xem quyết định bên dưới |
| TC-07 | P2 | CSV đơn vị trộn tiếng Anh và tiếng Việt | Đã sửa trong working tree; API CSV nhận locale và bản địa hóa nhãn |
| TC-08 | P2 | Hai báo cáo chi tiết tải toàn bộ bản ghi trước khi trả một trang | Đã sửa: phân trang DB và CSV có preflight count, trần 10.000 dòng, HTTP 413 nếu vượt |
| TC-09 | P2 | Lịch điểm danh đổi ngày theo thiết bị nhưng không ghi múi giờ | Đã sửa trong working tree; API trả timezone tổ chức, UI hiển thị timezone |
| TC-10 | P2 | Trang quét mở trực tiếp báo lỗi tải chung khi thiếu mã QR | Đã sửa trong working tree; thiếu/hết hạn/kết nối có trạng thái riêng |

**Tổng phát hiện gốc** · P0 **0**, P1 **4**, P2 **6**. Cả 10 phát hiện đã được
xử lý: 9 bằng code, TC-06 bằng quyết định chấp nhận giới hạn tự khai báo và
biện pháp audit/cancel tương ứng. CSV bị giới hạn 10.000 dòng; không streaming.
TC-01–TC-04 đã qua regression trên PostgreSQL cô lập; chưa chạy lại trên demo live.

## Chi tiết phát hiện

### TC-01 · P1 · Phân quyền quản lý

- **Vai trò và tái hiện** · Đăng nhập `b3.manager`. Trong bộ dữ liệu kiểm tra,
  vô hiệu hóa membership học viện, giữ tài khoản và phân công quản lý đơn vị
  đang hoạt động. Kiểm tra lại quyền bằng phiên đang đăng nhập.
- **Thực tế** · Scope báo `hasAccess: true`. Báo cáo đơn vị, CSV lượt xem và
  danh sách chứng chỉ vẫn trả 200. Membership đã được khôi phục sau ca kiểm tra.
- **Kỳ vọng** · Khi quyền thành viên học viện bị thu hồi, dữ liệu Team Center
  thuộc học viện ngừng truy cập qua cả UI, API và CSV.
- **Vị trí** · `backend/src/team-center/team-manager.guard.ts:14`,
  `backend/src/team-center/team-scope.service.ts:44` và `:66`.
- **Đề xuất** · Áp dụng kiểm tra membership học viện active cho actor trước
  khi tính scope. Dùng chung kiểm tra ở scope, tác vụ quản lý và điểm danh.

### TC-02 · P1 · Phạm vi dữ liệu và KPI báo cáo

- **Vai trò và tái hiện** · Vào Team Center với `hq.manager` hoặc `b1.manager`.
  Đối chiếu các tab lượt xem và hài lòng với đáp án. Tìm `learner.inactive`
  trong nhánh B1.
- **Thực tế** · HQ nhận **603 dòng / 2.099 lượt** thay vì **584 / 2.026** và
  **45 phản hồi** thay vì **42**. B1 nhận hai dòng lượt xem và một phản hồi của
  chính tài khoản inactive. Bộ lọc của báo cáo chi tiết chấp nhận membership
  học viện dù inactive và không lọc active trên người dùng.
- **Kỳ vọng** · Báo cáo đơn vị, lượt xem, hài lòng và CSV dùng cùng tập nhân
  viên đang hoạt động theo mặc định.
- **Vị trí** · `backend/src/admin/overview/report-data.service.ts:25`, `:58`,
  `:227`, `:444`; đối chiếu cây tại
  `backend/src/admin/overview/unit-tree-report.service.ts:119`.
- **Đề xuất** · Dùng chung predicate người dùng/membership cho các báo cáo
  Team Center. Thiết kế bộ lọc lịch sử riêng nếu nghiệp vụ cần xem người đã nghỉ.

### TC-03 · P1 · Điều kiện duyệt chứng chỉ

- **Vai trò và tái hiện** · Với `b1.manager`, tìm chứng chỉ PENDING của
  `learner.inactive` theo mã nhân viên rồi thực hiện duyệt trên dữ liệu demo.
- **Thực tế** · Chứng chỉ xuất hiện trong danh sách với thông tin nhân viên.
  API duyệt trả 200 và đổi trạng thái thành APPROVED. Danh sách HQ có
  34/27/26 PENDING/APPROVED/REJECTED, đáp án theo tập active là 32/27/24.
- **Kỳ vọng** · Chính sách active áp dụng nhất quán cho danh sách, preview và
  thao tác duyệt. Nếu lịch sử phải hiển thị người inactive, mặc định chỉ đọc
  cho đến khi có quy tắc cho phép xử lý hồ sơ tồn.
- **Vị trí** · `backend/src/admin/certificates/certificates-admin.service.ts:25`,
  `:89`, `:114`, `:150` và `:175`.
- **Đề xuất** · Kiểm tra lại điều kiện của chủ chứng chỉ trong giao dịch duyệt.
  Chia sẻ điều kiện phạm vi giữa list, preview và review của Team Center,
  giữ quy trình quản trị hồ sơ lịch sử ở console nếu cần.

### TC-04 · P1 · Nhật ký duyệt chứng chỉ

- **Vai trò và tái hiện** · `b1.manager` duyệt chứng chỉ PENDING của
  `learner.one`. Kiểm tra dấu vết của lượt duyệt trong PostgreSQL demo.
- **Thực tế** · Chứng chỉ có `approvedById`, `reviewedAt` và APPROVED,
  nhưng có 0 dòng `AuditLog` theo ID chứng chỉ hoặc đường dẫn Team Center.
  Interceptor audit HTTP chỉ theo dõi các tuyến `/admin/`.
- **Kỳ vọng** · Có sự kiện audit gắn với chứng chỉ, người duyệt, kết quả và
  trạng thái trước/sau. Lịch sử phải tồn tại độc lập với giá trị hiện tại của hồ sơ.
- **Vị trí** · `backend/src/audit/audit.interceptor.ts:80`,
  `backend/src/admin/certificates/certificates-admin.service.ts:150`,
  `backend/src/team-center/team-center.controller.ts:139`.
- **Đề xuất** · Tạo domain audit trong cùng giao dịch review. Giữ nội dung
  nhạy cảm và ghi chú tuân theo chính sách lưu trữ audit.

### TC-05 · P2 · Buổi hết giờ báo còn mở

- **Vai trò và tái hiện** · `proctor1` mở thẻ **Quá giờ chưa đóng** rồi chọn
  hiển thị mã QR.
- **Thực tế** · Thẻ còn trạng thái điểm danh vào. Hộp QR trả thông báo tải
  chung, nút thử lại, và HTTP 400 `Attendance is not open`. API xác nhận
  việc từ chối điểm danh sau giờ kết thúc.
- **Kỳ vọng** · Thẻ báo đã quá giờ, QR bị ẩn hoặc vô hiệu hóa, và thao tác
  kết thúc hoặc đối soát còn hợp lệ được giải thích rõ.
- **Vị trí** · `frontend/components/team-center/team-attendance-panel.tsx:86`,
  `:137`; `backend/src/team-center/team-attendance.service.ts:96` và `:134`.
- **Đề xuất** · Trả trạng thái hiệu lực hoặc khả năng thao tác từ API theo
  giờ máy chủ. Chốt chính sách xử lý ca quá giờ trước khi tự động đóng.

### TC-06 · P2 · Mức đảm bảo có mặt của QR

**Cập nhật xử lý** · Giao diện roster và learner scan nêu đây là tự khai báo.
Resolve QR ghi audit cho cả thành công và thất bại với thời điểm, IP và
user-agent. Giám thị có thể hủy check-in/out đã ghi với lý do bắt buộc; cập
nhật và audit cùng transaction. Check-in/out thủ công lặp lại bị từ chối, QR
gửi lặp giữ idempotent. Chưa có bằng chứng hiện diện vật lý; đây là giới hạn
đã chấp nhận trong chính sách.

- **Vai trò và tái hiện** · Giám thị mở QR đang có hiệu lực trong ca demo.
  Dùng hai trình duyệt đăng nhập hai học viên đã đăng ký và kiểm tra cùng
  một QR từ ca đó.
- **Thực tế** · Cả hai tài khoản đủ điều kiện được xác thực với cùng QR. Không
  có bước xác nhận sự hiện diện riêng tại phòng. Người ngoài danh sách bị từ
  chối, và QR đã hết hạn trả 400. Hiệu quả quét ảnh chụp bằng điện thoại thật
  **chưa xác nhận**.
- **Kỳ vọng** · Nếu cần bằng chứng có mặt tại lớp, lượt điểm danh phải có
  thêm một xác nhận gắn với học viên và buổi học. Nếu chỉ yêu cầu xác nhận
  tự khai từ người đã đăng ký thì ghi rõ giới hạn đó.
- **Vị trí** · `backend/src/attendance/attendance-qr.ts:4`,
  `backend/src/learner/learner-attendance.service.ts:43`.
- **Đề xuất** · Chốt mức bằng chứng cần thiết. Nếu cần hiện diện, ưu tiên
  giám thị đối chiếu danh sách hoặc xác nhận bổ sung có hạn dùng và có audit.

### TC-07 · P2 · Ngôn ngữ của CSV

**Cập nhật xử lý** · Frontend gửi locale; DTO chỉ nhận `vi`, `en`, `zh-TW`.
Tiêu đề, tên đơn vị và nhãn trực thuộc được bản địa hóa. Handoff ghi nhận CSV
English có tiêu đề tiếng Anh trên API demo.

- **Vai trò và tái hiện** · Quản lý mở báo cáo đơn vị bằng tiếng Anh hoặc
  tiếng Hoa phồn thể rồi xuất CSV có hàng trực thuộc.
- **Thực tế** · CSV dùng tiêu đề cột tiếng Anh và hậu tố `(trực thuộc)`.
  Client không gửi locale khi xuất. Các nhãn trên trang dùng locale đã chọn.
- **Kỳ vọng** · Nhãn trong tệp theo locale được chọn hoặc có định dạng xuất
  chuẩn được mô tả rõ nếu tệp dành cho xử lý máy.
- **Vị trí** · `frontend/lib/team-center.ts:18`,
  `backend/src/team-center/team-center.controller.ts:72`,
  `backend/src/admin/overview/unit-tree-report.service.ts:271`.
- **Đề xuất** · Truyền locale đã xác thực, bản địa hóa tiêu đề và nhãn trực
  thuộc, giữ một hợp đồng cột ổn định nếu có tích hợp nhập tự động.

### TC-08 · P2 · Tải toàn tập trước khi phân trang

**Cập nhật xử lý** · API trang repeat-views dùng count/aggregate cùng `skip`/
`take`; satisfaction deduplicate, tổng hợp, tìm kiếm, sắp thứ tự ổn định và
phân trang bằng PostgreSQL CTE. CSV của cả hai báo cáo đếm ở PostgreSQL trước;
nếu quá 10.000 dòng trả HTTP 413 và không dựng file. Tải dữ liệu có `take` dự
phòng để giữ bộ nhớ hữu hạn trong trường hợp dữ liệu thay đổi sau count. Mốc
10.000 được chấp nhận; 10.001 bị từ chối trong Phase 1 verifier. Không dùng
streaming; người dùng thu hẹp bộ lọc để xuất báo cáo lớn.

- **Vai trò và tái hiện** · Với `hq.manager`, mở báo cáo lượt xem hoặc hài lòng
  và đổi trang. Đối chiếu truy vấn Prisma với điểm cắt trang ở service.
- **Thực tế** · Trang lượt xem HQ có tổng 603 dòng. Dù client chỉ lấy một
  trang, truy vấn lấy cả tập và service mới `slice` trong bộ nhớ. Hài lòng
  cũng tải hai tập nguồn rồi gộp. Trên schema demo, API HQ đo một vòng khoảng
  251 ms cho lượt xem và 64 ms cho hài lòng khi chạy song song các kiểm tra.
  Hai số này chỉ mô tả lượt đo cục bộ.
- **Kỳ vọng** · Chi phí của một trang được giới hạn theo kích thước trang.
  Tác vụ xuất toàn bộ có giới hạn rõ ràng và cách truyền phù hợp với dung lượng.
- **Vị trí** · `backend/src/admin/overview/report-data.service.ts:98`, `:142`,
  `:234`, `:249` và `:445`.
- **Đề xuất** · Phân trang và tổng hợp ở PostgreSQL với thứ tự ổn định. Cân
  nhắc truy vấn hợp nhất theo cặp người/khóa cho hài lòng. Đo
  `EXPLAIN (ANALYZE, BUFFERS)` trên dữ liệu tải đại diện trước khi thêm index.
  Đã đối chiếu catalog demo có các index FKs và unique theo từng bảng.
  N+1 và thiếu index gây chậm trên production **chưa xác nhận**.

### TC-09 · P2 · Múi giờ của buổi học

**Cập nhật xử lý** · API danh sách session cung cấp timezone của organization;
Team Center, admin cards, roster, attendance sheet và scan formatter dùng giá
trị đó thay timezone thiết bị qua helper `formatSessionDateTime`. Demo đang báo
`UTC`; API trả field timezone đã được kiểm tra và `verify-team-attendance-ui.mjs`
đã chạy đạt sau khi sửa lỗi kết hợp `dateStyle`/`timeStyle` với `timeZoneName`.

- **Vai trò và tái hiện** · Mở cùng một buổi bằng `proctor1` trong hai phiên
  Chromium dùng `Asia/Ho_Chi_Minh` và `America/Los_Angeles`, giữ cùng locale vi.
- **Thực tế** · Ca quá giờ hiện **10:00–13:00 ngày 09/12** ở Việt Nam và
  **19:00–22:00 ngày 08/12** ở Los Angeles. Thẻ buổi học không cho biết giá trị
  đang theo múi giờ thiết bị, người học có thể dùng nhầm ngày khi đối chiếu lịch.
- **Kỳ vọng** · Hiển thị múi giờ có thể nhận biết, nhất quán với quyết định
  dùng giờ của lớp hay thiết bị. API tiếp tục so sánh các thời điểm tuyệt đối.
- **Vị trí** · `frontend/components/team-center/team-attendance-panel.tsx:50`,
  `frontend/components/team-center/attendance-roster-modal.tsx:97`,
  `frontend/app/attendance/scan/page.tsx:108`.
- **Đề xuất** · Dùng formatter chung và ghi rõ múi giờ trên thẻ, roster và
  trang quét.

### TC-10 · P2 · Thiếu ngữ cảnh khi mở trang quét

**Cập nhật xử lý** · Không gọi resolve nếu URL thiếu token; thiếu mã, mã hết
hạn/không hợp lệ và lỗi kết nối có nội dung riêng theo locale. Nguồn hiện tại
đã đối chiếu các nhánh UI; browser verifier chưa xác nhận được do error boundary.

- **Vai trò và tái hiện** · Đăng nhập `learner.one` trên màn hình 390 px.
  Mở `/attendance/scan` từ thanh địa chỉ mà không có QR.
- **Thực tế** · Client gửi token rỗng, API trả 400 `token should not be empty`.
  UI chỉ báo không tải được dữ liệu và gợi ý đổi bộ lọc hoặc thử lại. Thử lại
  với URL hiện tại không thể khôi phục phiên điểm danh.
- **Kỳ vọng** · Giải thích cần mở QR của giám thị, không gửi yêu cầu với token
  rỗng. Hướng dẫn khác nhau khi token đã hết hạn và khi kết nối lỗi.
- **Vị trí** · `frontend/app/attendance/scan/page.tsx:20`, `:30`, `:83`;
  `backend/src/attendance/attendance.dto.ts:53`.
- **Đề xuất** · Hiển thị trạng thái riêng cho thiếu mã và mã hết hạn bằng i18n
  vi/en/zh-TW. Giữ nút thử lại cho lỗi có thể khôi phục.

## Quyết định chính sách đã chốt

- QR điểm danh là **học viên tự khai báo**. QR hợp lệ xác thực danh tính/đăng ký
  và thời hạn, nhưng không chứng minh học viên có mặt vật lý trong phòng; UI
  roster và màn hình quét phải nói rõ giới hạn này.
- Ghi audit cho **mọi lần quét QR**, thành công hoặc thất bại, gồm thời điểm,
  địa chỉ IP và user-agent/thiết bị.
- Giám thị có quyền hủy một lượt ghi nhận với lý do bắt buộc; thay đổi trạng
  thái và audit entry phải cùng transaction.
- Mỗi học viên chỉ check-in một lần và check-out một lần cho mỗi phase. Gửi QR
  lặp lại giữ tính idempotent; thao tác thủ công lặp lại bị từ chối.
- Với khóa `OFFLINE` không bật `requireAttendanceForCompletion`, điểm danh không là điều kiện hoàn tất khóa học hoặc cấp chứng chỉ. Từ Gate 4 (`BIZ-05`), khi khóa `OFFLINE` bật `requireAttendanceForCompletion = true`, điểm danh hợp lệ tại ít nhất một buổi không bị hủy tham gia xét hoàn thành khóa theo logic `AND` và tự động xét cấp chứng chỉ (`TeamAttendanceService.manual` chạy 1-tx `Enrollment FOR UPDATE -> OfflineSession FOR UPDATE`; `LearnerAttendanceService.submit` chạy 2-tx `OfflineSession FOR UPDATE` rồi `Enrollment FOR UPDATE` kèm khôi phục bền vững `CourseCompletionService.recoverPendingAttendanceCompletions`). Nếu sau này cần chế độ giám thị xác nhận bắt buộc cho QR tự khai, mới xét `requireProctorConfirm`.
- **Backlog**: thêm cờ per-session `requireProctorConfirm`, mặc định `false`,
  chỉ khi có yêu cầu nghiệp vụ mới cho phép cấu hình xác nhận của giám thị.

## Câu hỏi chính sách còn mở

1. Sau khi tắt membership học viện, việc thu hồi quyền quản lý có phải có hiệu
   lực tức thì với phiên đang mở không? Đề xuất mặc định là có.
2. Nhà quản lý cần xem lịch sử của nhân viên inactive hoặc đã chuyển đi đến mức
   nào? Ai được phép xử lý chứng chỉ còn PENDING của người đã nghỉ?
3. Giám thị được chỉnh thủ công sau giờ trong khoảng bao lâu?
4. Báo cáo và phiếu lớp hiển thị theo múi giờ của buổi học hay của thiết bị?
   Dữ liệu phản hồi ẩn danh có cần ẩn nhóm nhỏ, nội dung tự do và mốc thời gian?
   Khả năng tái nhận diện trong nhóm nhỏ **chưa xác nhận**.
5. CSV báo cáo khác đơn vị dùng nhãn theo ngôn ngữ người tải hay schema cột
   cố định cho nhập liệu?

## Việc còn lại

1. Chưa kiểm tra tải production hoặc xuất CSV trên dataset lớn thực tế; giới hạn
   hiện tại là 10.000 dòng mỗi CSV repeat-views/satisfaction.
2. Chỉ xây chế độ giám thị xác nhận nếu nghiệp vụ attendance thành điều kiện
   chứng chỉ; backlog dự kiến dùng cờ session `requireProctorConfirm=false`.
3. Các câu hỏi lưu trữ nhân viên inactive, giờ điều chỉnh thủ công, timezone
   báo cáo/phiếu lớp, ẩn danh nhóm nhỏ và schema CSV chuẩn hóa vẫn cần quyết định.

## Các mục đã kiểm tra và đúng

- Login API cho 14 tài khoản active. Tài khoản `learner.inactive` trả 401.
  Nhân viên thường, giám thị không quản lý đơn vị và admin không có đơn vị
  được quản lý đều bị từ chối khi yêu cầu báo cáo quản lý.
- Sáu quản lý có phạm vi đúng với tệp đáp án. HQ có 27 đơn vị thấy được và
  458 nhân viên. B1 có 10 đơn vị và 251 nhân viên dù quản lý hai gốc lồng
  nhau. Tổng, lọc online, hàng trực thuộc và quá hạn đều khớp cho cả sáu.
- B1 bị từ chối cả ba báo cáo và cả ba đường xuất khi kiểm tra đơn vị ngoài
  quyền. CSV trong phạm vi có hàng trực thuộc và không có nhánh B2.
- Chứng chỉ ngoài phạm vi bị từ chối khi preview và duyệt. Quản lý xem được
  chứng chỉ của mình, duyệt và từ chối chính mình đều trả 403. Hai trang
  PENDING/EXTERNAL không trùng ID. Duyệt lặp tuần tự và hai quyết định hợp lệ
  đồng thời chỉ thành công một lần, lượt còn lại trả 409.
- Giám thị chỉ thấy các ca được giao. Giám thị khác và manager nhận 403 với
  roster hoặc chữ ký giám thị đã kiểm tra. Chữ ký mẫu được lưu local qua khóa
  UUID. Phản hồi PNG có `private, no-store`. Admin được phép xem phiếu điểm
  danh và ảnh chữ ký học viên. Học viên không có quyền truy cập endpoint quản trị.
- Hai lần gửi check-in đồng thời trả cùng CHECKED_IN và chỉ một lần được ghi
  mới. Người không ghi danh ca bị từ chối. Buổi chưa tới giờ không mở được,
  QR đã hết hạn và ca quá giờ không phát QR. Giám thị chỉnh trạng thái ra
  thủ công thành công trên ca đang mở checkout, có `ATTENDANCE_MANUAL` lưu
  trạng thái trước, sau và ghi chú.
- Lượt thi còn lại cho `learner.one`, `learner.two` và `learner.locked`
  lần lượt là 1, 1 và 0, khớp đáp án.
- Chrome dùng NextAuth thật. Admin mở được danh sách buổi học. Kiểm tra tab
  quản lý và giám thị, trạng thái từ chối của người học, locale vi/en/zh-TW
  và chiều rộng 390 px. Luồng QR ở 390 px chuyển từ màn hình giám thị sang
  học viên, ký trên canvas và nhận HTTP 201 với thông báo điểm danh thành công.
- Lọc chứng chỉ bằng một chuỗi không khớp hiển thị trạng thái rỗng. Khi mô
  phỏng lỗi 503 trên báo cáo cây, giao diện hiển thị loading và lỗi, rồi nút
  thử lại lấy được bảng từ API thật. Các lỗi console/network lặp lại đã được
  ghi nhận ở TC-05 và TC-10. Hai lượt mở tab chứng chỉ ban đầu bị timeout
  trong lượt thử song song ở dev. Lỗi này **chưa xác nhận** khi chạy tuần tự.

## Lệnh kiểm chứng và giới hạn

### Lượt xác minh cập nhật ngày 10/12/2026

| Lệnh / thao tác | Kết quả |
| --- | --- |
| `pnpm --filter lets-learn build` (backend) | Đạt; Node 22.16.0 phát cảnh báo repo yêu cầu Node >=24 <25 |
| `pnpm exec tsc --noEmit --incremental false` (backend) | Đạt trong cùng lệnh build backend |
| `pnpm exec prisma migrate status` với `DATABASE_URL` đặt schema `team_center_demo_20261210` | Đạt; 26 migrations, schema up to date |
| `GET http://localhost:3311` | HTTP 200 ở lần kiểm tra audit; sau đó `dist` được build lại. Export mới được xác minh bằng verifier cô lập, chưa restart demo API để kiểm tra trực tiếp |
| `GET http://localhost:3310` và `/attendance/scan` | Root request lần đầu timeout 4 giây; route scan trả HTTP 200 khi retry sau đó |
| `pnpm --filter lets-learn-web-frontend lint` | Đạt; 0 lỗi, 23 cảnh báo |
| `pnpm exec tsc --noEmit --incremental false` (frontend) | Đạt khi chạy lại sau production build |
| `pnpm --filter lets-learn-web-frontend build --webpack` | Đạt; compile, TypeScript, 40 trang tĩnh và trace hoàn tất |
| `node scripts/verify-team-center-phase2.cjs` (backend) | Đạt trong lượt trước và chạy lại sau build mới; mọi assertion về quyền/attendance qua |
| `node scripts/verify-team-center-phase1.cjs` (backend) | Đạt; scope/membership, tập nhân viên active, audit chứng chỉ, reports, export 10.000/10.001 dòng, certificate review; temporary schemas được drop |
| Playwright trên `http://localhost:3310/attendance/scan` với auth/API fixture | Đạt: thiếu QR không gọi resolve API; token hết hạn hiển thị trạng thái riêng |
| `node scripts/verify-team-attendance-ui.mjs` (frontend) | Đạt sau khi sửa `Intl.DateTimeFormat` qua `formatSessionDateTime`: qua toàn bộ luồng proctor, QR, chữ ký, roster, locale và dark/light |
| `git diff --check` | Đạt; chỉ có cảnh báo đổi line ending CRLF/LF |

Node đang dùng là 22.16.0 trong khi repo yêu cầu >=24 <25. Production build,
lint và typecheck đạt trên Node 22; verifier Phase 1/2 dùng schema PostgreSQL
cô lập và dọn schema sau chạy. Múi giờ API/UI được xác nhận trong code và API
demo ở lượt trước; chưa có xác nhận trực quan browser trong lượt này. Tải
production chưa kiểm tra.

| Lệnh | Kết quả |
| --- | --- |
| `pnpm exec prisma migrate deploy` trong `backend` | 25 migration áp dụng vào schema demo |
| `pnpm exec ts-node scripts/seed-team-center-demo.ts --confirm-demo` trong `backend` | Chạy lại cho cùng tệp đáp án, SHA-256 `205fde2632dd11a0ea95e9ebc04dc2eb4d2a34bb23033e62599b17bdf303c651` |
| Seed khi thiếu cờ, khi `NODE_ENV=production`, hoặc trỏ DB thường và schema `public` | Từ chối cả ba |
| `pnpm --filter lets-learn build` | Đạt |
| `pnpm exec tsc --noEmit --incremental false` trong `backend` và `frontend` | Đạt cả hai |
| `pnpm --filter lets-learn-web-frontend lint` | 0 lỗi, 23 cảnh báo |
| `pnpm --filter lets-learn-web-frontend build` | Bị chặn ở bước tải Geist và Geist Mono từ Google Fonts |
| `pnpm --filter lets-learn-web-frontend build --webpack` với `NEXT_FONT_GOOGLE_MOCKED_RESPONSES` trỏ đến CSS font hệ thống cục bộ | Đạt, 40 trang tĩnh |
| Node `fetch`, Prisma và Playwright/Chrome chạy trực tiếp với schema demo | Kiểm tra API và UI như trên. Chỉ mô phỏng lỗi mạng ở ca khôi phục lỗi 503 và dùng font thay thế vì môi trường offline |

Node của môi trường audit là 22.16.0. Runtime Node 24, camera điện thoại thật,
HTTPS, B2 và tải production **chưa xác nhận**. Lượt kiểm tra này dùng các
tài khoản demo và thực hiện phép đo cục bộ, chưa dùng dữ liệu production.

## Chạy seed và xem trên localhost:3000

Từ root repo trên PowerShell, lệnh dưới đọc kết nối local từ `backend/.env` vào
tiến trình hiện tại rồi đặt schema demo. Tệp môi trường giữ nguyên. Cần PostgreSQL
local và Prisma Client đã generate từ schema hiện tại.

```powershell
Push-Location backend
try {
  $env:DATABASE_URL = node -e 'const { parseEnv } = require("node:util"); const fs = require("node:fs"); const url = new URL(parseEnv(fs.readFileSync(".env", "utf8")).DATABASE_URL); url.searchParams.set("schema", "team_center_demo_20261210"); process.stdout.write(url.href)'
  $env:NODE_ENV = 'development'
  $env:MEDIA_STORAGE_DRIVER = 'local'
  $env:MEDIA_LOCAL_DIR = Join-Path $env:TEMP 'team-center-demo-local'
  pnpm exec prisma migrate deploy
  if ($LASTEXITCODE -ne 0) { throw 'Migration demo thất bại' }
  pnpm exec ts-node scripts/seed-team-center-demo.ts --confirm-demo
  if ($LASTEXITCODE -ne 0) { throw 'Seed demo thất bại' }
} finally {
  Pop-Location
}
$env:PORT = '3001'
$env:FRONTEND_URL = 'http://localhost:3000'
pnpm --filter lets-learn dev
```

Dừng backend dev cũ trên cổng 3001 trước khi chạy lệnh cuối. Frontend trên cổng
3000 cần `NEXT_PUBLIC_API_URL=http://localhost:3001` và
`NEXTAUTH_URL=http://localhost:3000`. Nếu frontend chưa chạy, mở terminal khác
ở root repo rồi chạy:

```powershell
$env:NEXT_PUBLIC_API_URL = 'http://localhost:3001'
$env:NEXTAUTH_URL = 'http://localhost:3000'
pnpm --filter lets-learn-web-frontend dev
```

Mở [đăng nhập](http://localhost:3000/auth/signin). Dùng **username** trong bảng
(không thêm `@seed.test`), mật khẩu chung **`Seed@12345`**.

| Username | Mở và quan sát |
| --- | --- |
| `admin` | [Sơ cứu trực tiếp](http://localhost:3000/admin/courses/9a5056eb-f655-49a9-a79d-5bbf7857872c), ca học, giám thị và phiếu điểm danh |
| `hq.manager` | [Team Center](http://localhost:3000/team-center), toàn cây đang hoạt động |
| `b1.manager` | Team Center, hai gốc lồng nhau và chứng chỉ chính mình |
| `b2.manager` | Team Center, B2 và nhân viên chuyển đến |
| `b3.manager` | Team Center, nhánh B3 ngoài phạm vi B1/B2 |
| `leaf.manager` | Team Center, một đơn vị lá |
| `multi.manager` | Team Center, hai gốc rời nhau |
| `proctor1` | Team Center, ca chưa mở, đang vào, đã đóng, quá giờ |
| `proctor2` | Team Center, ca đang ra và ca không cần chữ ký |
| `plain.employee` | Team Center từ chối quyền, học ở `/dashboard` |
| `learner.one`, `learner.two` | Mở `/attendance/scan` từ QR trên màn hình giám thị, có một lượt thi còn lại |
| `learner.locked` | [Khóa ôn tập](http://localhost:3000/courses/59a477b9-a5d0-4970-a38f-0b670b2f54a1), hết lượt |
| `learner.transfer` | Học viên đang chuyển từ B1 sang B2 |
| `learner.inactive` | Ca đăng nhập bị từ chối |

Mốc mặc định của dữ liệu là 12:00 ngày 10/12/2026 UTC+7. Nếu cần demo cửa
sổ QR vào lúc khác, chạy lại seed với
`--as-of=$([DateTime]::UtcNow.ToString('o'))`. Cùng mốc và cùng đầu vào tạo
cùng dữ liệu seed và cùng đáp án. Tùy chọn này cũng cập nhật tệp đáp án in ra
từ bộ nhớ, nên giữ mốc mặc định khi tạo fixture để commit.
