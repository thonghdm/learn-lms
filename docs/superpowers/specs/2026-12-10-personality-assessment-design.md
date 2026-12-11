# Thiết kế khảo sát tính cách LMS

## Phạm vi và điểm tích hợp

Khảo sát tự nguyện phục vụ tự tìm hiểu. Phạm vi triển khai đầu tiên là `default-academic`, dùng cây `OrgUnit` của hệ thống nhân viên. Workspace riêng tiếp tục được cô lập. Kết quả sử dụng riêng tư và thống kê tổng hợp, với nội dung VI, EN và ZH-TW.

- `backend/prisma/schema.prisma` đã có `User.mbtiType`, `SiteSettings.mbtiEnabled`, và cây `OrgUnit` với hai loại DEPARTMENT/BRANCH. `enterprise-users.service.ts` và `org-units.service.ts` đọc trường MBTI cũ. Khảo sát mới lưu kết quả riêng. Hồ sơ hiển thị giá trị cũ dưới nhãn tự khai. Luồng 12 câu hiện có trong `frontend/app/profile/profile-personality.tsx` được thay bằng lối vào module mới và phần hiển thị tự khai.
- `auth.service.ts` tạo JWT và `frontend/app/auth/signin/page.tsx` điều hướng ngay đến callback an toàn. Schema User chưa có dấu mốc đăng nhập lần đầu hoặc trạng thái thiết lập bắt buộc. Luồng mời chạy từ UI sau khi có session và đến trang đích, tôn trọng bước bắt buộc sẵn có nếu có. Lỗi API, hết phiên hoặc thiếu cấu hình bỏ qua lời mời.
- `AssessmentsController` dùng quyền `quiz`, liên kết khóa học, giao bài và lượt thi. Dùng chung mẫu guard, DTO phân trang và UI chọn câu hỏi. Scoring, vòng đời và bảng dữ liệu khảo sát độc lập.
- `TeamScopeService` cung cấp cây con của mọi đơn vị đang quản và lọc thành viên Academic đang hoạt động. Dùng phạm vi này cho báo cáo của người có quyền được cấp. Admin toàn quyền xem tổng hợp trong Academic. Không đưa phạm vi riêng của Proctor vào báo cáo.

### Phương án

Module khảo sát độc lập cho phép bảo đảm snapshot, scoring và quyền riêng tư bằng thay đổi cục bộ. Mở rộng Quiz giảm số bảng ban đầu nhưng đưa câu trả lời tự nhận định vào các luồng đúng/sai, giao bài, tiến độ và quyền xem bài thi. Một cấu hình khảo sát cố định giảm UI quản trị nhưng không đáp ứng yêu cầu phát hành phiên bản. Chọn module độc lập.

## Dữ liệu và vòng đời

- Prisma Migrate thêm bảng ngân hàng câu hỏi, bộ khảo sát, phiên bản, item, attempt, answer, result, trạng thái lời mời và cài đặt. Dùng ID chuỗi. FKs bảo toàn lịch sử. Unique gồm mã câu hỏi, cặp phiên bản/câu hỏi, cặp attempt/item và result/attempt. Check SQL giới hạn điểm nguyên từ -3 đến +3. Partial unique PostgreSQL bảo đảm một attempt IN_PROGRESS mỗi user. Owner và phiên bản item được kiểm trong service và bằng quan hệ dữ liệu khi khả thi.
- Câu hỏi gồm nội dung ba ngôn ngữ, trục, chiều, mã và trạng thái. Bản nháp tham chiếu ngân hàng. Khi xuất bản, snapshot nội dung ba ngôn ngữ, trục, chiều, thứ tự, tên, mô tả, thời lượng và phiên bản scoring. Mỗi lần xuất bản kiểm 28 câu khác nhau, mỗi trục 7 câu và hai chiều chia 3/4. Nhân bản tạo bản nháp. Đổi câu hỏi gốc hoặc lưu trữ phiên bản không thay snapshot.
- Cài đặt Academic giữ một con trỏ phiên bản mặc định. Chỉ phiên bản PUBLISHED hợp lệ được kích hoạt. Lưu trữ phiên bản đang kích hoạt gỡ con trỏ trong cùng giao dịch. Tắt module dừng lời mời và lượt mới. User vẫn xem lịch sử và hoàn tất lượt đang làm. Seed chạy lặp theo khóa ổn định, chỉ tạo dữ liệu thiếu, đưa 28 câu Q01–Q28 đúng đặc tả vào bản nháp với đầy đủ bản dịch.
- Ghi dấu lần đăng nhập đầu cho tài khoản tạo từ mốc rollout cố định của migration. Tài khoản cũ có thể chủ động vào từ hồ sơ. Kiểm tra đối tượng bằng tất cả thành viên Academic đủ điều kiện hoặc danh sách nút OrgUnit và cây con. Lời mời lưu trạng thái riêng với attempt. DEFERRED có mốc nhắc lại nếu cài đặt bật. DECLINED chỉ được mở lại khi User chủ động. Bản ghi thời điểm đăng nhập idempotent và lời mời không quyết định thành công đăng nhập.
- Khi tạo attempt, xáo trộn một lần và lưu thứ tự cùng ID phiên bản. POST start trả attempt hiện có nếu yêu cầu lặp. Autosave PUT từng item, server xác nhận điểm đã lưu. Dùng số phiên bản mỗi câu để phát hiện ghi đè khi hai thiết bị cùng sửa. UI giữ đáp án chưa lưu trong phiên đang mở và thử lại khi kết nối trở lại. Khi reload hoặc đổi thiết bị, khôi phục dữ liệu đã lưu từ server.
- Lưu và nộp khóa cùng attempt trong transaction để tránh đổi đáp án khi đang tính điểm. Submit hoàn thành thiếu câu trả 422, đã hoàn thành trả kết quả cũ. Chỉ tạo result sau khi đủ 28 câu thuộc phiên bản. Kết quả lưu điểm gốc EI, SN, TF, JP và scoring version. Điểm chiều âm đảo dấu, 0 cho X, bốn X hiển thị chưa xác định. Tính phần trăm theo maxScore của trục, chỉ làm tròn ở UI. Đề xuất hiển thị xu hướng chưa rõ với trị tuyệt đối từ 1 đến 3.

## API và quyền

- `/admin/personality/questions` hỗ trợ tìm/lọc/phân trang, tạo, sửa, nhân bản, lưu trữ và thống kê tổng quan. `/admin/personality/assessments` hỗ trợ danh sách, chi tiết và tạo bộ; các tài nguyên version hỗ trợ tạo nháp, sửa, nhân bản, kiểm điều kiện xuất bản, xuất bản và lưu trữ. `/admin/personality/settings` đọc/cập nhật cấu hình. `/admin/personality/reports` trả số liệu và bộ lọc trong phạm vi được phép.
- Dùng `JwtAuthGuard`, `PermissionsGuard` và quy ước module/action. Dự kiến `personality_question:view/create/update`, `personality_assessment:view/create/update/publish`, `personality_report:view`, `personality_settings:view/update`. Bổ sung action publish trong catalog và ma trận vai trò. Các thao tác sửa ngân hàng, phiên bản và cài đặt có audit metadata, không chứa đáp án hoặc kết quả cá nhân.
- `/personality` có overview, trạng thái lời mời, tạo/đọc attempt, lưu answer, nộp, lịch sử và xem chi tiết result, tuỳ chọn chia sẻ và xóa dữ liệu của chính mình. Luôn lấy chủ sở hữu từ JWT và kiểm thành viên đang hoạt động. Learner payload đang làm chỉ nhận prompt và ID item cần lưu cùng lựa chọn đã lưu. Kết quả luôn được tính ở server.
- Kết quả mặc định riêng tư. Cho phép User chọn tham gia thống kê tính cách và thu hồi lựa chọn. Báo cáo giữ đếm tiến độ tổng hợp theo nhóm được phép. Chỉ người đồng ý đóng góp vào phân bố MBTI/NT/NF/SJ/SP. Chưa có đối tượng nhận dữ liệu cá nhân trong đặc tả nên module không cấp quyền đọc chi tiết cho người khác.
- Báo cáo dùng cây OrgUnit hiện tại và chọn một tháng UTC đã kết thúc. Mỗi user được phân một trạng thái theo thứ tự hoàn thành, đang làm, từ chối, chưa bắt đầu. Đếm số lượt riêng. Phân bố dùng lần hoàn thành mới nhất trong tháng, với tie-break ID. Áp ngưỡng 10 người đóng góp vào từng thống kê được trả và ẩn toàn bộ bảng tương ứng nếu có ô khác 0 dưới ngưỡng. Báo cáo không trả hàng theo nhân viên, ID user hoặc đáp án.
- Cài đặt lưu trữ mặc định giữ lịch sử, hỗ trợ thời hạn theo ngày nếu cấu hình. Xóa dữ liệu theo luồng có thẩm quyền xóa answer/result/attempt trong giao dịch, không xóa snapshot dùng chung. Có trạng thái tối thiểu để tránh tự mời lại ngay sau khi người dùng chủ động xóa. Tích hợp xử lý hết hạn với mẫu tác vụ nền của backend.

## Quyết định đã duyệt

- Ngày rollout được lưu một lần khi migration chạy. Nếu lần đăng nhập đầu của tài khoản mới diễn ra trước khi có cấu hình hợp lệ, vẫn có thể hiển thị một lời mời ở lần đăng nhập đủ điều kiện đầu tiên. Tài khoản tạo trước ngày rollout không được tự động mời. Khi đã hiển thị lời mời, chỉ DEFERRED đến hạn mới được mời lại tự động.
- Lời mời và trạng thái lượt làm có vòng đời riêng. Tổng quan người dùng phân biệt chưa thực hiện, thực hiện sau, đang thực hiện, đã hoàn thành và đã từ chối. Lời mời luôn tự nguyện.
- Đồng ý đóng góp vào phân bố tổng hợp mặc định tắt. Đọc sự đồng ý từ cơ sở dữ liệu ở mỗi lần lập báo cáo. API và UI báo cáo dùng no-store để thu hồi có hiệu lực với lần đọc tiếp theo. Chi tiết và đáp án chỉ thuộc chủ sở hữu. Trường `User.mbtiType` giữ độc lập.
- Chọn cấp báo cáo theo cấu trúc OrgUnit trước khi đếm người. Khu vực gồm nhánh trực tiếp dưới HQ và nút gốc độc lập. Khi có ít nhất hai khu vực, chỉ phát hành các nhóm khu vực không giao nhau. Với cơ cấu đơn nhất, dùng báo cáo cấp công ty cho quản trị viên toàn quyền. Kỳ UTC theo tháng, không gộp kỳ hoặc cho ngày tùy ý. Phân hoạch và quy tắc triệt tiêu được tính phía backend trước khi lọc phản hồi theo quyền. Nếu cohort dưới 10, hoặc bảng có ô khác 0 dưới 10, trả trạng thái ẩn cho cả bảng, bỏ cả tổng và phần trăm liên quan. Khi phân bố 16 nhóm bị ẩn, ẩn luôn nhóm NT/NF/SJ/SP. UI hiển thị thông báo cho trạng thái ẩn. Không có đường xuất số liệu bị ẩn. Cửa hàng và phiên bản không tạo lát cắt độc lập khi chúng có thể dùng để đối chiếu kết quả đã công bố.

## Giao diện

Admin dùng layout và điều hướng hiện tại, có bốn trang Ngân hàng câu hỏi, Bộ khảo sát, Thống kê, Cài đặt. Ngân hàng hiển thị tổng và bộ lọc theo trục, bảng phân trang, modal dùng input đa ngôn ngữ. Bộ khảo sát có picker thứ tự item, preview Likert và lỗi validation trước khi xuất bản. Thống kê chỉ hiển thị bộ lọc có dữ liệu trong quyền và giải thích trạng thái ẩn.

Learner đi từ lời mời có ba hành động hoặc từ hồ sơ. Survey bốn trang, bảy câu mỗi trang, radio native có fieldset/legend, điều khiển bàn phím và nhãn screen reader. Bảy vòng màu và kích cỡ theo đặc tả, giữ vùng bấm đủ rộng tại 360px. Thanh tiến độ theo số câu, hiển thị trạng thái lưu và câu thiếu. Submit đợi xác nhận toàn bộ câu đã lưu. Kết quả dùng thanh hai chiều quanh mốc 50%, mô tả 16 nhóm bản địa hóa và mô tả từng trục cho mã có X. Hồ sơ có lịch sử, tiếp tục, làm lại theo cooldown, ngày khảo sát và quyền chia sẻ.

## Luồng và kiểm thử

```mermaid
flowchart LR
  Admin --> Draft["Ngân hàng và bản nháp"] --> Publish["Xuất bản snapshot"] --> Default["Chọn mặc định"]
  Login["Đăng nhập thành công"] --> Invite["Kiểm tra lời mời"] --> Attempt["Lượt gắn phiên bản"]
  Profile["Hồ sơ"] --> Attempt
  Default --> Attempt --> Autosave["Lưu đáp án"] --> Submit["Nộp và tính điểm trong transaction"]
  Submit --> History["Kết quả riêng tư và lịch sử"]
  History --> Consent["Đồng ý đóng góp"] --> Report["Báo cáo tổng hợp có ngưỡng"]
```

Triển khai theo thứ tự đặc tả. Kiểm thử scoring toàn bộ 16 mã, đảo dấu, X, trung lập, cực trị và bất biến thứ tự/ngôn ngữ. Integration PostgreSQL cô lập kiểm publish, snapshot, retry/concurrency, owner, quyền quản trị và scope report. Playwright kiểm đăng nhập và callback, tài khoản cũ, defer/decline, trạng thái tắt/vắng cấu hình, save lại sau mất mạng và khôi phục, lịch sử, bàn phím và 360/768/1024/1440px. Xác minh migration trên schema rỗng và seed, node theo .nvmrc, backend build/tsc, frontend lint/tsc/build. Ghi kết quả thực chạy và phần chưa kiểm chứng.
