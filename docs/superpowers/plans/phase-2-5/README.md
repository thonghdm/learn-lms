# Phase 2.5 · Tinh chỉnh trải nghiệm học viên

**Đã chốt Phase 2.5 · 12/12/2026 · mốc e6a2505.** Nhãn trường, nhóm lọc, KPI và điều hướng dùng chữ đậm vừa trên cả web và mobile. Bố cục mới chỉ áp dụng dưới 48rem. Từ 48rem giữ bố cục và thao tác cũ. Từ Phase 3, kiểm tra lại [hover, focus và nhấn](../2026-12-12-design-system-foundation.md#interaction-qa) khi đổi token hoặc thành phần dùng chung. [Design System](../../../../DESIGN.md) · [Phạm vi Phase 2](../2026-12-12-design-system-foundation.md) · [Luồng nghiệp vụ](../../../PROJECT_OVERVIEW.md).

## Kết quả bàn giao

- [x] Dashboard mobile hiện tối đa ba khóa, thư viện giữ bộ lọc. Giao diện desktop giữ bộ lọc lịch sử và ba tab Hồ sơ. [Kiểm tra hồi quy](../../../../frontend/tests/mobile-layout.spec.ts) ở 390, 767, 768 và 1280px, gồm đổi kích thước qua lại và đo độ đậm nhãn KPI, hồ sơ.
- [x] Áp dụng bố cục mobile cho kiểm tra, bài tập, thông báo, hồ sơ, chứng chỉ và lộ trình. Dùng lại quy tắc nhãn của [DESIGN.md](../../../../DESIGN.md) trên hai kích thước.
- [x] Build frontend tạo 46 trang, TypeScript frontend đạt, lint có 4 cảnh báo cũ và 0 lỗi. Playwright đạt 5 ca giao diện và 8 ca khảo sát với API giả lập. Trang đăng ký production có đủ 6 nhãn đậm 600, không tràn ngang ở 320, 390, 767, 768, 1280px, cả ba ngôn ngữ và hai chế độ màu sau khi tải xong.
- Chưa kiểm chứng đầy đủ các route bằng tài khoản thật, trình đọc màn hình, bàn phím ảo trên thiết bị thật và nguyên nhân cảnh báo hydration trong hồ sơ trình duyệt cũ. Nội dung pháp lý giữ nguyên.
- [Phạm vi và kiểm tra Phase 3–5](../2026-12-12-design-system-foundation.md#responsive-qa). Các mục §2–5 lưu đề xuất và tiêu chí ban đầu. Mục chưa đánh dấu chưa có đủ bằng chứng cho toàn bộ điều kiện của mục đó.

## 1. Phương án mobile

Chọn Hướng 1. Để kiểm tra thiết kế, hãy thử tìm việc cần làm, tiếp tục một khóa, đổi trạng thái lọc, nhận diện tin chưa đọc và đổi mật khẩu. Mỗi việc có một nơi chính. Các trang khác có thể dẫn tới đó.

![Tổng quan, Khóa học của tôi và Kiểm tra & Bài tập](learning.png)

![Thông báo, Tài khoản và ngăn chọn trạng thái](account.png)

Sáu khung tĩnh 360 × 800, minh họa độc lập bằng dữ liệu mẫu, một số danh sách chỉ hiện một phần. Dùng màu sáng Brand v2, icon Lucide, bìa trong repo, font hệ thống và biểu tượng sách thay logo cấu hình. Khi triển khai giữ logo, tên, font, nhãn và dữ liệu thật. Ảnh không chứng minh hành vi, vùng chạm hoặc độ tương phản ở chế độ tối.

**Bốn điểm chốt tại G0**

1. Chỉ hiển thị ba khóa theo ngày đăng ký. Không có dữ liệu lần học cuối trong courseHistory. Không gọi là “Học gần đây”. Không đưa tab lộ trình trở lại Dashboard. Nếu chỉ có lộ trình, vẫn có đường tới thư viện.
2. Dùng hai mục ngang bằng gạch chân và một hàng tìm kiếm kèm lọc. Giữ tên trạng thái đang lọc ngay trên nút, đặc biệt khi hệ thống mặc định “Chưa làm”. Không giấu nguyên nhân danh sách rỗng.
3. Tin mới dùng chấm nhỏ, chữ đậm và nền card pha 24% accent. Menu … chứa Đánh dấu đã đọc. Mở tin vẫn tự đánh dấu. Ảnh phản hồi 1–2 thay thế hướng nút lặp và nền hồng đậm ở bản đầu.
4. Tài khoản dùng danh sách nhóm. Trên mobile chọn một mục để mở chi tiết, desktop giữ ba tab hiện có. Giữ ngôn ngữ và giao diện trong menu chung. Không thêm chức vụ hoặc cài đặt giả.

**Phản biện khoảng trắng.** Ảnh 2 và 4 cần phân biệt khoảng đệm khi đã cuộn hết với phần màn hình còn lại khi chỉ có hai kết quả. Chỉ giảm phần đệm cộng dồn và các hàng nút đứng riêng. Không kéo cao thẻ, thêm nội dung gợi ý hay ép thanh điều hướng áp sát danh sách ngắn.

## 2. Audit theo route

Đã đọc 16 route Phase 2 và Dashboard thuộc Phase 1.5. Ảnh 1–6 là bằng chứng hiện trạng, 7–9 là tham khảo. Với trang không có ảnh, các rủi ro dưới đây dựa trên mã, cần đối chiếu trình duyệt. Đường dẫn app/ và components/ tính từ frontend/. P1 ảnh hưởng việc chính, P2 cần xác minh hoặc tinh chỉnh, P3 tinh chỉnh sau. Không phát hiện bằng chứng P0 trong mẫu.

| Route và nguồn | Quan sát | Đề xuất và tiêu chí riêng |
|---|---|---|
| P1 /dashboard · components/learner/{LearnerDashboardView,CourseHistoryCard,SkillDistributionCard}.tsx · ảnh 1–3, 7 | Hai SegmentedControl, phân trang và danh sách có viền trong Card. Hai khối có thể cùng dẫn tới một việc. | KPI 2×2, ưu tiên hôm nay, việc còn lại, ba khóa, kỹ năng. Một hàng là một liên kết. Giữ số khóa và số hoàn thành của từng kỹ năng khi mở chi tiết hoặc ngay dưới thanh. |
| P1 /dashboard/courses · components/learner/MyCoursesView.tsx · ảnh 4 | Mặc định course nhưng program đứng trước. Chế độ danh sách có hàng hành động tách xa thông tin. Đã có Sheet. | Khóa học đứng trước. Tab chia đều. Bìa, tiêu đề, số bài và % đi cùng nhau. Chạm hàng có dấu › để học. Chứng chỉ là liên kết phụ độc lập. Giữ list/grid/auto và phân trang. |
| P1 /dashboard/assessments · components/learner/assessments-center/ · ảnh 5 | Thanh loại, dãy trạng thái xuống dòng, tìm kiếm, CTA xếp dọc. | Một bộ chọn loại, một nút trạng thái mở Sheet. Hiện tên bài, môn, chương khi có, hạn, điều kiện, thời lượng và dấu › khi mở được. Không ép cùng hàng nếu text dài. Không ẩn lý do khóa. |
| P1 /dashboard/notifications · components/learner/NotificationsCenterView.tsx · ảnh 6, 8 | Hai loại tiêu đề cùng đậm. bg-secondary/45 ít phân biệt với card. Nhiều badge và metadata cạnh tranh. | Tách ghim trên từng trang. Dòng xem nhanh có tiêu đề, trích đoạn và thời gian. Giữ nguồn, phạm vi, thời gian đầy đủ và liên kết trong chi tiết. |
| P1 /profile · app/profile/{page,profile-account,profile-personality}.tsx · ảnh 9 | Ba tab. Tổng quan và Khóa học cùng dùng enrollments. Settings xếp nhiều biểu mẫu. | Tách chỉnh hồ sơ, đơn vị chỉ đọc, khảo sát, mật khẩu, tùy chọn thông báo. Giữ thống kê riêng và lối vào danh sách. Không nhân đôi tên đơn vị hay nút sửa. |
| P2 /dashboard/certificates · components/learner/CertificatesCenterView.tsx | Bộ chọn nguồn, thêm chứng chỉ, tìm kiếm, card theo nguồn, khối đang học và empty py-16. | Ưu tiên chứng chỉ đã có, thu gọn đang học. Phân biệt không có và lọc rỗng. Giữ tải tệp, thêm ngoài, trạng thái xét duyệt, lý do từ chối và điều hướng. |
| P2 /programs/[id] · components/learner/ProgramDetailView.tsx | Banner có mã, nhiều badge điều kiện và trạng thái đăng ký trước danh sách. | Trạng thái hiện tại gần CTA, điều kiện xuống dòng chữ. Giữ thứ tự giai đoạn, bắt buộc, chờ duyệt, từ chối, khách và người đã đăng ký. |
| P1 /personality · app/personality/page.tsx, components/personality/likert-row.tsx | 7 radio cùng hàng, gap theo viewport. 7×44 + 6×8 = 356px trước padding. | Theo chiều rộng thực của nhóm. Thiếu 356px thì chuyển sang danh sách dọc có nhãn theo thang hiện có. Giữ một fieldset, thứ tự, lưu, thử lại, focus và điều kiện nộp. |
| P2 /personality/results/[id] · app/personality/results/[id]/page.tsx | Liên kết quay lại, nhãn, ngày hoàn thành, loại tính cách và nội dung dài. | Cho ngày và nhãn xuống dòng, giữ tiêu đề chính, quay lại Profile, trạng thái không có kết quả và lỗi. |
| P2 / · app/page.tsx, components/home/hero-section.tsx | Hero có CTA và ba chỉ số, cuối trang có Create account và Contact us viết cứng. | Giữ CTA đầu và cuối theo ngữ cảnh đăng nhập, dịch chuỗi. Kiểm tra ba số dài, không cuộn ngang. |
| P3 /auth/signin · app/auth/signin/page.tsx, components/auth/sign-in-form.tsx | MainNav và SiteBrand cùng xuất hiện, form căn giữa. | So sánh khi mở bàn phím. Giữ một nhận diện nổi bật, lỗi và nút gửi luôn cuộn tới được. |
| P2 /auth/signup · app/auth/signup/page.tsx, components/auth/sign-up-form.tsx | Sáu trường, họ tên chuyển hai cột từ sm, form căn giữa. | Form dài canh trên ở màn thấp, giữ nhãn và focus trường lỗi đầu, không mất giá trị khi bàn phím mở. |
| P3 /about · app/about/page.tsx | Header căn giữa, card và các khoảng mb-8/mb-12. | Thu khoảng giữa tiêu đề và nội dung đầu, giữ nhóm có ý nghĩa. Không áp mật độ Inbox cho văn bản. |
| P2 /contact · app/contact/page.tsx | Các kênh liên hệ phụ thuộc cấu hình, có chuỗi tiếng Anh trực tiếp. | Dịch nhãn, tách giá trị cấu hình, thử có và thiếu email hỗ trợ, không link rỗng. |
| P2 /help · app/help/page.tsx | Help center và Ways to get help viết cứng, nhóm trợ giúp mb-14. | Dịch cả tên truy cập, thu khoảng nhóm, kiểm chứng đích từng CTA bằng bàn phím. |
| P2 /privacy · app/privacy/page.tsx | Header ngày và nhiều Card cách nhau mb-6. | Một cột đọc có mục phân cách, giữ thứ tự và ngày. Chỉ phát hành bản dịch nội dung pháp lý đã duyệt. |
| P2 /terms · app/terms/page.tsx | Card chứa nhiều cấp tiêu đề tiếng Anh như Account Creation. | Giữ phân cấp h1–h3, kiểm tra zoom 200%, không tự rút gọn điều khoản. |

### Phân loại và giới hạn

- **Tái sử dụng** components/layout/{LearnerThemeScope,main-nav}.tsx, components/learner/{LearningCenterShell,MobileBottomNav}.tsx, components/ui/{tabs,segmented-control,sheet,dialog,progress}.tsx, frontend/lib/api.ts, frontend/types/learner-dashboard.ts. Giữ primitive và luồng focus sẵn có.
- **Cần sửa** các hàng P1, chuỗi viết cứng và khoảng đệm chồng. **Còn thiếu** biến thể gạch chân có phạm vi, cách nhóm ghim, giao diện chi tiết cài đặt và ảnh đối chứng. **Ngoài phạm vi** sửa phòng thi, trình học, trang phát hành chứng chỉ, admin, đổi phân quyền, thuật toán, bảng màu, cutover toàn cục và Phase 3.
- **Điểm rà tĩnh tạm tính 12/20**. Truy cập 2/4 do radio hẹp và tín hiệu đọc yếu. Hiệu năng 2/4 do tải song song cả chương trình và tải enrollments ngay khi mở Profile, chưa đo thời gian. Theme 3/4 do scope nhất quán nhưng phân biệt trạng thái yếu. Responsive 2/4 do bộ lọc và khoảng đệm. Tính nhất quán 3/4 do dùng chung primitive nhưng cách tổ chức khác nhau. Chưa đạt nghiệm thu. Đây không phải kết quả Lighthouse hay đánh giá WCAG chính thức.

## 3. Ràng buộc dữ liệu

Không đổi Prisma, migration, API, DTO, guard hoặc interceptor. Đối chiếu backend/prisma/schema.prisma, migrations/20261207000000_init_postgresql/migration.sql, backend/src/learner/{learner-dashboard.controller,learner-dashboard.service,learner-catalog.dto}.ts và backend/src/users/{users.controller,users.service,dto/update-profile.dto,dto/update-user.dto}.ts. Giữ ID string và phạm vi người dùng hiện tại. Không thay LegacyAccessInterceptor.

| Nguồn hiện có | Hợp đồng cần giữ |
|---|---|
| GET /learner/dashboard và /learner/my-courses · JWT | courseHistory theo enrolledAt giảm dần. Không tự tính lại progress, nextLessonId, điều kiện hoặc phần trăm kỹ năng. kind course/program, status ALL/IN_PROGRESS/COMPLETED/NOT_STARTED. |
| GET /learner/assessments, /learner/homework, /learner/certificates · JWT | Tái sử dụng dữ liệu, counts, trạng thái và hành động của hook/view hiện tại. Không lấy số phần tử trang hiện tại làm tổng. |
| GET /learner/programs/:id · JWT tùy chọn, POST /learner/programs/:id/enroll · JWT | Giữ nhánh khách, yêu cầu đăng nhập và kết quả đăng ký do máy chủ trả về. |
| GET /learner/notifications · JWT | ALL/UNREAD. Cùng giới hạn với my-courses cho q tối đa 120, page 1–10000, pageSize 1–50. Dùng counts.all/unread theo tìm kiếm, totalUnread cho tổng. Máy chủ xếp ghim trước khi phân trang. |
| POST /learner/notifications/:id/read và /learner/notifications/read-all · JWT | Mở chi tiết tin mới vẫn đánh dấu đã đọc. Đọc tất cả tác động toàn hộp thư kể cả khi đang tìm. Giữ cập nhật realtime và tải lại sau khi ghi thành công. |
| GET và PUT /users/profile, PUT /users/profile/password · JWT | Form hiện sửa firstName, lastName (tối đa 200 mỗi trường), phone (50). Không thêm jobTitle vào phản hồi. Giữ đổi mật khẩu riêng, quy tắc mbtiType và cấu hình khảo sát. |

## 4. Kế hoạch ban đầu và tiêu chí đối chiếu

Mỗi đợt là một nhóm thay đổi có thể hoàn tác riêng. Chỉ chuyển đợt sau khi xem ảnh trước/sau, kiểm tra AC và ghi kết quả gate. Khi thất bại, sửa trong đợt hoặc hoàn tác riêng thay đổi của đợt. Không gỡ Brand v2 khỏi toàn bộ route.

### G0 · Duyệt trước khi viết mã

- [x] Duyệt bốn quyết định ở §1 và hai bảng preview. Ghi rõ ngoại lệ nếu cần giữ một chức năng tại chỗ.
- [ ] Thống nhất phạm vi chỉnh trang công khai. Với nội dung pháp lý chưa có bản dịch được duyệt, ghi chặn riêng, không thay câu chữ theo suy đoán.

### Đợt 1 · Khung chung và chẩn đoán

- [ ] T1.1 Chụp 17 trang trên bản gốc. Ghi viewport CSS, zoom, chế độ màu, locale, vai trò, dữ liệu và vị trí cuộn. Chọn tài khoản có 0, 1, 3 và nhiều kết quả. Đối chiếu “1 Issue” theo quy trình dưới.
- [ ] T1.2 Đo LearningCenterShell đang chừa 72px + safe area, MobileBottomNav cao 60px + safe area, trang còn py-4. Khi cuộn hết với danh sách dài, chọn một nơi sở hữu đệm. Mục tiêu khoảng hở cuối 12–16px phía trên thanh. Không trừ thêm safe area lần hai. Trang chỉ dùng MainNav như Profile không nhận đệm thanh đáy.
- [ ] T1.3 Thử biến thể gạch chân trên SegmentedControl cho nhóm lọc, Tabs cho đổi panel. Giữ mặc định các nơi khác. Tách hàng, tiêu đề, tìm kiếm vào thành phần chung chỉ khi có hai nơi dùng cùng hành vi. Dùng Sheet có đóng, hủy, giữ focus, footer cố định và giới hạn 85dvh.
- [ ] T1.4 Bổ sung khóa có kiểu trong frontend/lib/i18n/types.ts cùng locales/{vi,zh-TW,en}.ts. Ưu tiên khóa sẵn có. Đề xuất nhóm learnerRefinement gồm newEnrollments, seeAll, filterByStatus, clearStatus, pinnedGroup, recentGroup, markAllShort, markAllScope, account, personalInfo, learningStats và tên truy cập theo trạng thái. Dùng useLocale. Dịch cả lỗi, aria-label và văn bản hỗ trợ.

**G1** — Không đổi giao diện route ngoài phạm vi. Tại 360px, hai tab chiếm hết bề ngang, ô tìm và nút lọc cùng hàng với mẫu tiếng Việt. 320px hoặc nhãn dài cho phép rút nhãn có tên truy cập hoặc xuống dòng, không cắt giá trị đang lọc. Đóng Sheet trả focus, mở bàn phím hoặc dialog không chồng thanh đáy.

### Đợt 2 · Dashboard và thư viện

- [ ] T2.1 Trong LearnerDashboardView và CourseHistoryCard thay bộ lọc, phân trang và khung lồng bằng ba hàng tối đa theo thứ tự API. Xem tất cả tới /dashboard/courses. Giữ đường tới Lộ trình qua tab thư viện. Nếu không còn cần chương trình trong Dashboard, gỡ phụ thuộc fetchLearnerMyCourses(kind program, pageSize 6) khỏi useLearnerDashboard sau khi kiểm tra nhánh chỉ có lộ trình.
- [ ] T2.2 Giữ bốn KPI, todayFocus, MandatoryCoursesCard, PendingHomeworkCard, LearnerAssessmentsCard và SkillDistributionCard. Tránh trùng CTA chỉ khi xác định cùng đối tượng và hành động. Không gộp theo tên hoặc URL chung của nhiều bài tập. Không bỏ cảnh báo hạn, liên kết chứng chỉ đủ điều kiện hay trạng thái ALL_CLEAR. Giữ bố cục hai vùng desktop.
- [ ] T2.3 Trong MyCoursesView đổi thứ tự tab, giữ tìm kiếm theo debounce, nháp bộ lọc, chế độ xem, chip xóa nhanh và phân trang. Khi chưa hoàn thành và có nextLessonId giữ đích bài học, còn lại tới chi tiết khóa. Lộ trình tới /programs/[id]. Không lồng nút vào liên kết.

**G2** — Mobile không lặp nút Bắt đầu, Tiếp tục, Xem lại hay Vào làm bài. Giữ tên hành động trong nhãn truy cập và kiểm tra focus cả hàng. Với 0/1/3/6 khóa thấy 0/1/3/3 hàng, không tab lọc ở Dashboard. Có lối vào thư viện kể cả 0 khóa. Kiểm thử học tiếp, xem lại, chứng chỉ, chỉ có lộ trình, khóa 0 bài, tên dài, ảnh thiếu, hủy nháp và đổi trang. Không phát sinh yêu cầu tải danh sách đầy đủ mới.

### Đợt 3 · Kiểm tra và bài tập

- [ ] T3.1 Sửa AssessmentsCenterToolbar, giữ useAssessmentsCenter làm nguồn trạng thái. Trên mobile chuyển bộ lọc phụ vào Sheet, giữ đủ số lượng từng trạng thái của từng loại. Hủy không đổi truy vấn, Áp dụng về trang 1, Đặt lại chọn ALL. Desktop giữ thao tác nhanh khi đủ chỗ.
- [ ] T3.2 Sắp lại AssessmentsTabPanel và HomeworkTabPanel. Trên mobile gộp thông tin dưới tiêu đề. Chạm hàng để mở trang trước khi thi hoặc chi tiết bài tập. Hàng bị khóa không có dấu ›. Giữ điểm đạt, hạn, khóa, kết quả, lý do vô hiệu hóa và HomeworkDetailSheet. Không mở đề hay gửi bài từ thao tác lọc.

**G3** — Không có nút đỏ lặp trong danh sách mobile. Chạm hàng không tự bắt đầu tính giờ hoặc tạo lượt thi. Mặc định bài kiểm tra NOT_STARTED. Vào thẳng tab=homework hoặc assignmentId giữ ALL và xử lý liên kết hiện hành. Kiểm tra chuyển tab, tìm kiếm, đóng/mở chi tiết, trang cuối và trạng thái rỗng có xóa lọc. Không mất các trạng thái trả lại, đã nộp và đã chấm.

### Đợt 4 · Inbox

- [ ] T4.1 Tách tiêu đề, nhóm và hàng khỏi NotificationsCenterView. Giữ thứ tự API, hiển thị mỗi ID đúng một lần, ẩn tiêu đề nhóm trống. Ghim chưa đọc vẫn có chấm. Giữ ký hiệu nguồn và đưa thông tin phụ vào Dialog, không lặp badge Đã đọc trên từng hàng.
- [ ] T4.2 Tách vùng mở tin và menu … có tên truy cập riêng, vùng chạm tối thiểu 44×44px. Menu chứa Đánh dấu đã đọc. Cung cấp tên trạng thái cho screen reader. Với tìm kiếm đang hoạt động phải nói rõ phạm vi Đọc tất cả trước khi ghi. Giữ khóa khi pending, phục hồi khi lỗi và xử lý khi mục cuối biến mất khỏi tab chưa đọc.

**G4** — Chụp 4 tổ hợp ghim × đọc, cả danh sách toàn tin mới và chế độ xám. Mở menu không đánh dấu. Chọn Đánh dấu đã đọc không mở chi tiết. Mở tin mới vẫn đánh dấu. Kiểm tra số tab, chuông, Thêm và realtime khi lọc, lỗi mạng, tìm từ không trúng và trang cuối. Focus không mất khi hàng biến mất.

### Đợt 5 · Tài khoản

- [ ] T5.1 Tách app/profile/page.tsx thành phần nhận diện, danh mục và vùng chi tiết. Dùng lại ProfileAccount, ProfileSecurity, ProfilePersonality. Mobile mở từng mục có Quay lại, desktop giữ ba tab hiện có. Không nhân đôi form, để lộ mật khẩu hoặc bỏ dữ liệu chưa lưu khi đổi mục.
- [ ] T5.2 Giữ họ tên, điện thoại, username, email, vai trò, ngày tham gia, đơn vị chỉ đọc, đổi mật khẩu, realtime, âm thanh, nghe thử, toast. Kiểm tra khảo sát bật/tắt, kết quả mới nhất, lịch sử, đồng ý chia sẻ và xác nhận xóa dữ liệu. Không thêm nút khi thiếu hành vi.
- [ ] T5.3 Đối chiếu fetchEnrollments với my-courses theo ID, phạm vi, tiến độ và đích điều hướng. Profile hiện mở chi tiết khóa, thư viện có thể dẫn thẳng tới bài. Giữ truy cập chi tiết, tác giả và mô tả. Chỉ bỏ danh sách khi chứng minh đủ đường truy cập. Nếu chưa đủ, giữ mục chi tiết học tập riêng, báo lại G5. Thống kê giữ số khóa, khóa hoàn thành, số bài hoàn thành/tổng bài. Có thể tải khi mở mục, khi đó bỏ dòng số trong preview trước khi tải.

**G5** — Bảng đối chiếu từng chức năng cũ → đích mới không còn ô trống. Tối đa một lần chọn từ Tài khoản để thấy form đổi mật khẩu hoặc tùy chọn thông báo. Kiểm tra lưu lỗi, thử lại, chưa có đơn vị, tài khoản thiếu tên, phiên hết hạn và dữ liệu thống kê tải lỗi độc lập.

### Đợt 6 · Các trang còn lại và nghiệm thu

- [ ] T6.1 Chứng chỉ và lộ trình theo tiêu chí từng dòng §2. So sánh quyền và điều hướng trước/sau với cùng tài khoản.
- [ ] T6.2 Khảo sát và kết quả. Đo container thực thay vì chỉ dựa vào viewport. Kiểm tra phím mũi tên, đọc thang đo từ đầu tới cuối, chuyển trang, lỗi lưu và truy cập kết quả không khả dụng.
- [ ] T6.3 Trang chủ, đăng nhập, đăng ký, giới thiệu, liên hệ, trợ giúp, quyền riêng tư và điều khoản. Soát locale, phân cấp tiêu đề, cấu hình thiếu và liên kết. Chỉ chỉnh vấn đề có đối chứng.
- [ ] T6.4 Cập nhật DESIGN.md, docs/PROJECT_OVERVIEW.md và các luồng thực sự thay đổi trong docs/flows/ gồm FL-01, 02, 04, 05, 07, 08, 10, 11, 13, 28, 29. Kiểm tra liên kết hai chiều. Không đánh dấu đã sửa khi mới có bản thiết kế.

**G6** — Đạt tiêu chí từng route, nộp bằng chứng §5, không còn P1 chưa xử lý. Chủ sản phẩm duyệt lại trước khi mở Phase 3.

## 5. Ma trận kiểm tra tham chiếu

**“1 Issue”** — frontend/.next/dev/logs/next-development.log có cảnh báo hydration ở LearnerDashboardView, MyCoursesView, NotificationsCenterView và ProfilePage. Diff có bis_skin_checked, bis_register và __processed_*. Có khả năng DOM bị thêm thuộc tính bên ngoài ứng dụng. Chưa ghép được log với đúng lần chụp. Mở panel Next, ghi nội dung, route và stack. So sánh tải lại trực tiếp và chuyển trang trong hồ sơ sạch tắt tiện ích với hồ sơ thường, cùng tài khoản và dữ liệu. Nếu vẫn xuất hiện, cô lập từng diff SSR/client, kiểm tra ngày giờ, locale, theme và markup. Nếu chỉ tái hiện ở hồ sơ thường, ghi bằng chứng và xác định tiện ích bằng đối chứng. Không ẩn chỉ báo, không chặn log, không thêm suppressHydrationWarning để qua gate.

**Ma trận QA** — 17 route ở 360 và 1280px, vi/zh-TW/en, sáng/tối. Năm trang chính và Likert thêm 320, 390, 430, 768, 1024px, zoom 200%, bàn phím ảo, safe area, reduced motion, bàn phím và trình đọc màn hình. Đo vùng chạm 44×44px, gap 8px, focus không bị che, tương phản chữ thường ≥4.5:1, chỉ báo ≥3:1. Thử loading, lỗi/thử lại, rỗng thật, lọc rỗng, dữ liệu dài, đang tải lại và lỗi ghi. Ghi ảnh, trạng thái, URL, viewport, sai khác và quyết định từng gate.

**Lệnh nghiệm thu từ gốc repo** — ghi phiên bản, exit code và lỗi của từng lệnh.

~~~powershell
node -v
pnpm -v
Get-Content .nvmrc
pnpm --filter lets-learn build
pnpm --dir backend exec tsc --noEmit
pnpm --filter lets-learn-web-frontend lint
pnpm --dir frontend exec tsc --noEmit
pnpm --filter lets-learn-web-frontend build
git diff --check
~~~

Không có endpoint thay đổi trong đề xuất. Nếu cần test DB dùng backend/test/postgres-test-db.ts với PostgreSQL riêng ngoài cổng 5432, schema e2e ngẫu nhiên và teardown. Đã chạy build, lint và typecheck. Ma trận QA đầy đủ và luồng đăng nhập với dữ liệu thật chưa kiểm chứng trong lần điều chỉnh phạm vi mobile.
