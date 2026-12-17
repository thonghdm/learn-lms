# Gate 5 — Thiết kế đã duyệt

Nền e9f11a24b0baf600bbe0803f30fbefb620cef3e2. Không thay đổi hợp đồng học, AI, cấp chứng chỉ hoặc hạ tầng realtime.

- M16 (BIZ-11 đã duyệt). Báo cáo nhân sự dùng đơn vị hiện tại. Thống kê hoạt động lịch sử dùng ID và tên đơn vị lúc ghi nhận sự kiện mới. Không suy đoán đơn vị cũ. Dữ liệu chưa rõ chỉ hiện tổng cho người có quyền toàn hệ thống. Kiểm tra phạm vi hiện tại khi đọc và xuất. Ngày và tháng theo Asia/Ho_Chi_Minh.
- M17 (BIZ-12 đã duyệt). Tối thiểu 5 người khảo sát ẩn danh và 10 người MBTI đồng ý riêng biệt. Loại người rút đồng ý khi cần đồng ý. Ẩn tổng, nhóm và chênh lệch có thể làm lộ nhóm nhỏ. Giới hạn lát cắt chồng lấn trên API và CSV. Không cam kết chống mọi suy luận qua nhiều thời điểm.
- M18 (đã duyệt). Ghi DailyLearningActivity trong giao dịch nguồn cho tiến độ thực tăng, bài thi và bài tập đã nộp. Không tính heartbeat. Khử trùng theo người, ngày, tổ chức, đơn vị và loại hoạt động. Tổng đếm người riêng biệt. Lưu thời điểm UTC và ngày VN. Chỉ dùng ngày cũ còn chứng cứ, đánh dấu giai đoạn thiếu dữ liệu. Chỉ dùng cho thống kê học tập, lưu 24 tháng từ ngày phát sinh, không xóa dữ liệu nguồn.
- M21. Giữ health cho liveness. Readiness trả 503 khi DB lỗi hoặc đang dừng. Dừng nhận việc, chờ việc đang chạy trước khi ngắt DB. Giữ nguyên lease và fencing.
- M23. CSV có giới hạn, đọc nhất quán REPEATABLE READ theo thứ tự ổn định, kiểm tra lại quyền trước khi trả, giữ BOM và chống công thức. Từ chối vượt giới hạn, không cắt ngầm.

Kiểm thử PostgreSQL 16 riêng, chuyển đơn vị, nửa đêm, ngưỡng riêng tư, thu hồi quyền, ghi đồng thời, tắt worker, giới hạn CSV. Migration độc lập, kiểm tra schema trống và có dữ liệu.

## Thực hiện và rà soát

Worktree độc lập D:/HUIYI/gate5, nhánh feat/gate-5-reporting-operations từ e9f11a24b0baf600bbe0803f30fbefb620cef3e2. Node v24.24.0 khớp .nvmrc 24, pnpm 10.28.2. PostgreSQL 16 Alpine riêng tại 127.0.0.1 cổng 55465, schema e2e_*.

Đã đọc AGENTS.md, frontend/AGENTS.md, PRODUCT.md, DESIGN.md, Master Plan, các SKILL.md trong .agents/skills/{lms-business-rules,diagnosing-bugs,permission-and-leak-audit,tdd,code-review} và C:/Users/Hoang/.agents/skills/{brainstorming,verification-before-completion,writing-plans}.

- M16/M18. Trước đây ghi đè VideoProgress.updatedAt làm mất lượt xem cũ. Trigger PostgreSQL chạy cùng giao dịch, ghi tên và ID đơn vị, ngày và loại nguồn. Biểu đồ hoạt động dùng đơn vị sự kiện trong phạm vi người xem hiện tại. Quy tắc lọc tài khoản và thành viên đang hoạt động vẫn áp dụng. Các chỉ số nhân sự giữ đơn vị hiện tại. Ngày cũ chỉ có bằng chứng cuối cùng của video và các lần nộp còn lưu. Không thể phục hồi lịch sử đã mất. API trả activityCoverage. Không thay đổi UI hoặc lịch chuyển nhân sự.
- M17. Khảo sát không cho đọc câu trả lời ẩn danh riêng lẻ. Khi có mẫu nhỏ, ẩn phần ẩn danh của tổng. Báo cáo hài lòng chỉ tính ẩn danh trong tổng đủ ngưỡng ngoài phạm vi đơn vị và tìm kiếm. CSV chỉ có phản hồi định danh. MBTI loại người không chia sẻ khỏi phân bố và kiểm tra phần bù. Thống kê tham gia và phân bố là hai chỉ số khác nhau.
- M21. Chín worker định kỳ được bổ sung chờ tác vụ, worker FL-17 giữ nguyên. Prisma ngắt kết nối trong onApplicationShutdown. Kiểm tra GET /ready dùng chính sách khóa nội bộ hiện có. Không thay đổi rate limiter.
- M23. Năm luồng CSV admin và báo cáo Team Center dùng giao dịch đọc RepeatableRead tối đa 30 giây, kiểm tra lại phạm vi trước khi trả. CSV vẫn tạo trong RAM, giới hạn 10.000 dòng. Không cam kết snapshot xuyên nhiều yêu cầu phân trang.

## Bằng chứng

- pnpm install --frozen-lockfile và pnpm db:generate trong backend (generate) thành công.
- Nền trước chỉnh sửa, backend chạy pnpm test:e2e --runInBand fl20-reports-audit migration.e2e-spec, 14/16 trong 121,876 giây. Hai lỗi fixture khóa và mật khẩu URL trống. Lần kế tiếp với mật khẩu kiểm thử, 9/10 ca migration đạt, ca còn lại thiếu bảng mới trong EXPECTED_TABLES. Sau khi bổ sung, pnpm test:e2e --runInBand migration.e2e-spec -t "deploys all tables" đạt 1/1, 20,506 giây.
- Kiểm tra nâng cấp bằng psql trong container riêng, chạy tuần tự 42 file migration cũ rồi tạo User, Assessment và AssessmentAttempt old, chạy 2 file mới và thêm new, repeat cùng ngày. Còn đủ 3 ID, một bản ghi legacy đơn vị NULL và một bản ghi AssessmentAttempt.
- frontend chạy pnpm lint (0 lỗi, 4 cảnh báo), pnpm exec tsc --noEmit và pnpm build thành công.
- Mã triển khai 7fad0e90fbcf91163bf9d18cea14ed6d48352dd2. Backend pnpm --filter lets-learn build, pnpm exec tsc --noEmit và pnpm test --runInBand đạt 18/18 suite, 79/79 ca trong 32,49 giây (unit). Sau đó bổ sung kiểm thử chuyển đơn vị và thu hồi quyền FL-20.
- pnpm test:e2e --runInBand fl20-reports-audit fl27-bootstrap-workers fl29-personality-assessment đạt FL-20 và FL-29, lỗi 4 ca FL-27 trong 173,47 giây khi build chạy đồng thời và thiếu cờ workspace. Sau build, PRIVATE_ORGANIZATIONS_ENABLED=true pnpm test:e2e --runInBand fl27-bootstrap-workers đạt 8/8 trong 86,359 giây. pnpm test:e2e --runInBand fl20-reports-audit đạt 9/9 trong 32,604 giây, gồm đổi đơn vị qua nửa đêm, bỏ heartbeat, readiness và thu hồi phạm vi ngay trước trả CSV.
- node test/fl12-review-survey.verify.cjs đạt 12/12 sau khi sửa fixture truyền actorId và cấp course.create đúng chữ ký. Kiểm tra CSV trực tiếp bằng reportCsv với 10.000 dòng 3 cột gồm tiếng Việt, Hoa và công thức đạt 268.914 byte trong 25,268 ms, heap tăng khoảng 3,08 MB. Dòng 10.001 trả 413. Đây là phép đo serializer, chưa đo toàn bộ truy vấn lớn hay đỉnh RAM.
- Chưa kiểm chứng trình duyệt, ma trận mọi tổ hợp bộ lọc, tải thực tế, SIGTERM giữa công việc trên máy Linux và toàn bộ suite tích hợp. Không triển khai production. Không thay đổi Gate 3, AI, chứng chỉ, hoàn thành theo điểm danh hoặc realtime nhiều máy.

GATE 5 — READY FOR REVIEW
