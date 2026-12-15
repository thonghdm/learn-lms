# FL-06 · Kiểm tra quyền bài học và tiến độ

[Tổng quan](PROJECT_OVERVIEW.md) · [Luồng và QA](flows/FL-06-lesson.md) · [Theo dõi lỗi](BUGS.md)

Ngày 14/12/2026. Nhánh fix/fl-06-lesson-video-progress xuất phát từ d25d92dd70413ffeafa9f23edb5f868f8434c1d4. Sau fetch, ls-remote xác nhận đây là đầu FL-05. git merge-base --is-ancestor xác nhận lần lượt FL-02 6abf768 → FL-03 a6b38e5 → FL-04 75421d3 → FL-05 d25d92d. Giữ thứ tự này rồi mới tích hợp FL-06. Không thay schema, hạ tầng phát hay ngưỡng hoàn thành.

## Quy tắc và đường đi của dữ liệu

Các đường dẫn BE dưới đây tính từ backend/src, FE từ frontend. Số dòng theo nhánh FL-06. CONFIRMED có nghĩa là có bằng chứng từ mã hoặc ca tái hiện, phạm vi kiểm thử ghi riêng.

- LES-01/02/18 · VERIFIED AS-IS. BFF FE app/api/bff/[...path]/route.ts:100–139 chuyển phiên và tách cache. BE auth/internal-api-key.guard.ts, auth/jwt.strategy.ts và organizations/legacy-access.interceptor.ts:40–101 kiểm tra khóa nội bộ, phiên còn hiệu lực, tài khoản, workspace, cặp ID và membership. JWT bắt buộc trên /progress và /enrollments. JWT tùy chọn trên /courses và /lessons có thể hạ xuống khách. Khách chỉ thấy đề cương công khai. Lỗi phiên trên API bắt buộc trả 401, thiếu quyền trả 403 hoặc 404 khi che tài nguyên. Không thay CSRF, refresh token hoặc quyền chương trình.
- LES-02/03 · ALREADY FIXED tại FL-02/03. BE courses/courses.service.ts:163–211,286–326 và lessons/lessons.service.ts:36–167 chỉ mở nội dung cho người có ACTIVE trong default-academic, khóa PUBLISHED và membership còn hiệu lực qua interceptor, hoặc preview quản trị được hỗ trợ. PENDING/REJECTED không tạo quyền. CANCELLED giữ lịch sử. Không cần liên kết phân công cũ cho khóa nội bộ. DRAFT giao trước không cho học. FE app/courses/[id]/lessons/[lessonId]/page.tsx:24 chỉ chuyển ID, không nhúng thân bài. SafeRichText dùng sanitizeRichHtml trong lib/html-text.ts. Không thay bộ lọc HTML.
- LES-04/08 · BE progress/course-gate.util.ts:89–135,191–284, progress/progress.service.ts:197–328. PRE_COURSE bắt buộc phải đạt. CHAPTER có order nhỏ hơn phải đạt bài thi và nộp bài tập bắt buộc khi bật homework. SUBMITTED, APPROVED mở chương, RETURNED, FAILED hoặc thiếu bài khóa lại. Xét theo thứ tự hiện tại kể cả bài đã học. Có thể nhảy bài nếu không có điều kiện chặn. Khi hoàn thành kiểm tra thêm chính chương. POST_COURSE và bài tập cấp khóa có thể chặn hoàn thành toàn khóa. Không buộc hoàn thành chương trình để học độc lập.
- LES-05/07/08 · Video URL hoặc media chính có MIME video dùng ceil(thời lượng DB dương × tỷ lệ / 100). Khi thiếu, dùng giá trị lớn hơn giữa tỷ lệ theo thời lượng client và minReadMinutes × 60. Văn bản, ảnh, tài liệu, audio và bài trống không có video dùng mốc đọc, có thể bằng 0. FE hooks/useStudyClock.ts:9 và hooks/useCourseLessonPlayer.ts:123–190 đếm giây tab hiển thị, yêu cầu trạng thái phát cho video/audio. Tua, replay, tốc độ và ended không tự cộng vị trí phát. Cuộn hết văn bản là điều kiện giao diện. Server kiểm tra giây khai báo có giới hạn, không chứng minh sự chú ý.
- LES-06/09 · VideoProgress duy nhất theo userId và lessonId (backend/prisma/schema.prisma:664–678). watchTime là tổng giây học lũy kế, áp dụng giá trị lớn nhất hợp lệ, không cộng delta từ hai tab. DTO giới hạn 0–86400, từ chối số sai kiểu và ID rỗng, ValidationPipe lọc trường ngoài DTO. Làm tròn xuống giây. Lần đầu tối đa 20 giây. Lần sau áp trần theo thời gian đã trôi và sai số 5 giây, luôn giữ khoảng 20 giây ban đầu, tổng không vượt tuổi bản ghi cộng 20 giây đối với phần tăng mới. Không giảm dữ liệu cũ. viewCount giữ mặc định khi tạo, không tăng theo heartbeat.
- LES-11/12 · BE learner/learning-progress.util.ts:54–98, enrollments/enrollments.service.ts:198–245, learner/learner-dashboard.service.ts:409–455,533–553 và progress/course-completion.service.ts:26–185,188–345. Phần trăm bài học khác trạng thái khóa. Đủ bài, đủ bài tập bắt buộc APPROVED khi bật và đủ bài thi bắt buộc PASSED mới hoàn thành khóa có bài học. Chứng chỉ cần thêm certificationEnabled và module certifications. Tự cấp tạo APPROVED, duyệt tay tạo PENDING. Giữ ID theo enrollment, skipDuplicates và lịch sử đã cấp. Không lấy chứng chỉ làm điều kiện hoàn thành. Không đổi KPI dashboard, profile, My Courses và tín chỉ tự chọn FL-04.

## Phát hiện và xử lý

| ID, mức độ, phân loại | Vị trí và tình huống trước sửa | Tác động, hành vi sau sửa và bằng chứng |
| --- | --- | --- |
| P06-01 · Cao · CONFIRMED · LES-01/02/03/13 | BE admin/media/media-assets.controller.ts:21–37, media.service.ts:49–144. GET /media/assets/:id từng trả file hoặc ký URL chỉ theo ID. lessons/lessons.service.ts:47,133 cho admin liệt kê không giới hạn workspace khi không truyền courseId. | Có thể lộ tài liệu. Giới hạn danh sách quản trị học thuật. Xét tham chiếu bài qua videoUrl, content, primaryMediaId, attachmentMediaIds trước khi cấp file, yêu cầu media:view hoặc quyền học một bài tham chiếu đã mở. Giữ bìa công khai PUBLISHED và ảnh cấu hình site. Jest kiểm tra khách, mất membership, bài khóa, B2 giả lập và bìa công khai. Chưa thử stream thật hay danh sách admin đa tổ chức trên trình duyệt. |
| P06-02 · Cao · CONFIRMED · LES-03/04/13 | BE homework/homework.service.ts:64,165,348,742. Danh sách chỉ ẩn theo lịch, tải attachment theo ID không kiểm tra cùng điều kiện. | Đọc trước đề chương khóa hoặc DRAFT. Dùng chung điều kiện lịch và khóa chương, yêu cầu PUBLISHED. Jest kiểm tra prompt, tên tệp, tải trực tiếp trả 404. Giữ lịch sử bài đã nộp và quyền thi độc lập. |
| P06-03 · Cao · CONFIRMED · LES-06/07/09/10/16 | BE progress/progress.service.ts:76–187, enrollments/active-enrollment.ts:24–69, organizations/legacy-access.interceptor.ts:163 ở baseline. Gửi 12,18,5 đồng thời từng còn 12. Gói false xóa completed. Hai API tổng từng đếm trước khi ghi. | Mất tiến độ hoặc sai tỷ lệ. Khóa hàng Enrollment trước đọc tiến độ, khóa chia sẻ Course/User/Membership để kiểm tra hiệu lực. PUT /enrollments/progress và /progress/course/:courseId tính lại trong giao dịch, bỏ qua tỷ lệ client. Không ghi gói trùng, chỉ tính lại khi chuyển hoàn thành. Map thay tìm tuyến tính ở GET /progress/video/:courseId. Jest giữ 18, chống ghi lùi, rollback khi mất membership và kiểm tra hai kết quả hợp lệ khi hủy đua với hoàn thành. |
| P06-04 · Cao · CONFIRMED qua mã · LES-09/10/11/12 | BE progress/course-completion.service.ts:192–265, learner/learner-work.service.ts:861–875, homework/homework.service.ts:1007. Hai giao dịch hoàn tất hai yêu cầu khác nhau có thể cùng đọc trước commit của nhau. | Có thể bỏ sót cấp chứng chỉ. Khóa cùng hàng trước đối soát, duyệt nhiều enrollment theo ID, kiểm tra PUBLISHED và quan hệ bài/khóa. Jest kiểm tra hoàn thành lặp, 100% còn thiếu homework và hủy. Script kiểm tra thi đồng thời chỉ cấp một lần. Đã xác nhận hai giao dịch cùng chờ khóa Enrollment bằng pg_locks và pg_blocking_pids. Sau khi nhả khóa, cả hai commit, bài cuối hoàn thành, một lượt POST_COURSE đạt, tiến độ 100% và đúng một chứng chỉ. Không deadlock hoặc ghi thiếu trong ca này. |
| P06-05 · Trung bình · CONFIRMED · LES-11/12/17 | FE hooks/useCourseLessonPlayer.ts:589–653 từng chuyển tới chứng chỉ sau bài cuối chỉ dựa trên cờ bật. BE progress/progress.service.ts:416. | Có thể dẫn tới chứng chỉ chưa duyệt. GET tiến độ trả hasCertificate cho module bật và bản ghi APPROVED. Điều hướng sau lưu dùng kết quả đã làm mới, liên kết còn kiểm tra điều kiện học tập. Jest xác nhận false khi còn thiếu bài tập. Chưa chạy duyệt tay trên UI. |
| P06-06 · Trung bình · CONFIRMED · LES-14/15/16/17 | FE components/learning/LessonMedia.tsx:76–150, components/courses/video-player.tsx:25–38, hooks/useCourseLessonPlayer.ts:33–55,139–190,266,345–417. Lỗi iframe sau khi nạp API không kết thúc chờ. Khi rời trang, lần lưu chưa xác nhận có thể mất. | Xử lý onError, timeout 30 giây, dọn player, thử lại, tách phiên theo user/khóa/bài và bỏ kết quả cũ. sessionStorage giữ số giây chưa xác nhận theo tab. Không lưu token hoặc nội dung. Hàng khóa và nút Next tôn trọng cờ locked. Playwright kiểm tra lỗi, thử lại, 503, pagehide, reload, B2 và responsive. Chưa kiểm tra đổi tài khoản thật. |
| P06-07 · Trung bình · CONFIRMED qua mã · LES-02/03/18 | BE ai/ai.service.ts:122–155. Yêu cầu khóa đã hủy kèm một khóa gần đây hợp lệ có thể lấy ngữ cảnh lịch sử. | Giới hạn ngữ cảnh học thuật theo ACTIVE, membership, PUBLISHED và đúng khóa đích. Không thay snapshot tổ chức. Kiểm tra mã và TypeScript, chưa gọi AI thật. |

## Quyết định đã duyệt và giới hạn

- D06-01 · Đã sửa. Video không có ngưỡng dương từng được hoàn thành ngay. Nay trả 400 khi xác nhận, vẫn lưu tiến độ riêng và hiển thị trạng thái chờ. Giữ thứ tự ưu tiên DB và quy tắc dự phòng LES-05/07/08.
- D06-02 · Đã sửa. Khóa không bài giữ tiến độ lịch sử và chứng chỉ cũ. Không tính hoàn thành trong KPI và chương trình, không cấp mới, không ghi đè khi tính lại. Giữ điều kiện hủy FL-03.
- LES-06 · FALSE POSITIVE. Không tái hiện việc gửi progress=101 để đạt 100% bằng API tổng. Baseline đã tính lại trong interceptor. Thay đổi giải quyết thời điểm tính. LES-10 · VERIFIED AS-IS. Hủy mềm đã khóa hàng và kiểm tra bắt buộc, hoàn thành và chứng chỉ đã duyệt tại enrollments/enrollments.service.ts:270–305. Không kết luận từng có giao dịch hủy lưu dở dang.
- LES-13 · FL-18 tiếp tục quản lý tệp không còn tham chiếu bài, đường dẫn ngoài hệ thống, bản tải xuống, URL đã ký tới khi hết hạn và chi phí tìm tham chiếu trong HTML. Không coi watermark hay chặn thao tác trình duyệt là bảo vệ file. Không tự đổi storage.
- LES-14–18 · Chưa kiểm chứng phát YouTube/B2 thật, xung đột trên hai thiết bị vật lý, trình duyệt chặn sessionStorage, mất điện trước pagehide, đổi tài khoản và refresh token thật, cuộn tài liệu dài, đủ ba ngôn ngữ và hai theme, reduced motion và dialog timeout /admin/lessons. Trang quản trị dùng getErrorMessage và ném lại lỗi tại frontend/app/admin/lessons/page.tsx:39–57. Không chạy toàn bộ regression hay benchmark.

## Kiểm chứng cuối ngày 15/12/2026

**COMPLETED — READY FOR MERGE**

Node v24.24.0 khớp .nvmrc 24, pnpm 10.28.2. PostgreSQL 127.0.0.1:55486, schema e2e riêng. Ca mới đã tái hiện 200 thay vì 400 và COMPLETED sai trước sửa. Lần cuối kiểm tra cả KPI tổng quản trị trước và sau khi đặt tiến độ khóa không bài lên 100%.

- PASS · pnpm --filter lets-learn exec tsc --noEmit
- PASS · pnpm --filter lets-learn-web-frontend exec tsc --noEmit
- PASS 12/12 · pnpm --filter lets-learn test:e2e --runInBand --testTimeout=30000 lesson-fl06

Chưa kiểm chứng trực tiếp UI trên trình duyệt và xuất báo cáo trong lần này. Không chạy lại build, toàn bộ hồi quy hoặc benchmark.

## Bằng chứng trước đợt sửa cuối

Node v24.24.0 khớp .nvmrc 24, pnpm 10.28.2. PostgreSQL riêng 127.0.0.1:55486, TEST_DATABASE_URL trỏ instance tạm, schema e2e_* riêng. Jest dùng backend/test/postgres-test-db.ts, INTERNAL_API_KEY rỗng trong tiến trình test, ca FL-02 tự bật key để kiểm tra. Không dùng 5432. Docker chưa chạy nên dùng PostgreSQL nhúng ngoài repo. Sau lần khởi tạo FL-02 timeout 5 giây, đã chạy lại với timeout 30 giây, dọn schema còn sót, xác nhận 0 schema e2e_* và dừng instance.

| Lệnh tại thư mục gốc | Kết quả |
| --- | --- |
| pnpm --filter lets-learn build | PASS |
| pnpm --filter lets-learn exec tsc --noEmit | PASS |
| pnpm --filter lets-learn-web-frontend exec tsc --noEmit | PASS |
| pnpm --filter lets-learn-web-frontend lint | PASS, 0 lỗi, 2 cảnh báo có sẵn tại theme-toggle.tsx và site-settings-context.tsx |
| pnpm --filter lets-learn-web-frontend exec eslint tests/fl06-player.spec.ts | PASS |
| pnpm --filter lets-learn-web-frontend build | PASS |
| pnpm --filter lets-learn test:e2e --runInBand --testTimeout=30000 "lesson-fl06&#124;catalog-fl02" | PASS 17/17, HTTP qua Nest/Supertest và PostgreSQL thật, giả lập dịch vụ ký tệp |
| node backend/test/video-duration.verify.cjs | PASS 6/6, cập nhật fixture có membership và cả hai timestamp theo UTC |
| node backend/test/course-gates-completion.verify.cjs | PASS 9/9 |
| node backend/test/content-access-redaction.verify.cjs | PASS 6/6 |
| pnpm --filter lets-learn-web-frontend exec next dev -p 3106 rồi pnpm --filter lets-learn-web-frontend exec playwright test tests/fl06-player.spec.ts --workers=1 --reporter=line | PASS 1/1 Chromium, mock session, BFF và YouTube. Một GET homework khi mở, một nút retry dùng chung cho hai bài, lỗi autosave rồi lưu lại và khôi phục khi reload, 767 → 768 → 767 px không tạo lại player. |

## Rà soát bản thay đổi

**Standards** · Đã giới hạn ngoại lệ ảnh bìa theo trạng thái và workspace, dùng chung điều kiện ẩn bài tập, cập nhật tổng quan và tài liệu luồng. **Spec** · Đã bổ sung khóa đối soát giữa các luồng và phục hồi số giây chưa xác nhận sau khi rời trang. Đã áp dụng D06-01 và D06-02 ngày 15/12/2026.
