# FL-25 — Kiểm toán và triển khai điểm danh offline

[Luồng](flows/FL-25-attendance.md) · [Tổng quan](PROJECT_OVERVIEW.md)

Ma trận dựng theo yêu cầu đã xác nhận, dựa vào FL-25 và cấu trúc FL-23. Mốc cf5cd70, main 71ab8eb.

## Chín giai đoạn

1. Xác định baseline và môi trường.
2. Rà soát schema, migration, quyền, khóa và luồng dữ liệu.
3. Tái hiện sai lệch qua HTTP trên PostgreSQL.
4. Sửa kiểm tra đầu vào và QR.
5. Kiểm tra đồng thời, lịch sử, audit và B-017.
6. Tái hiện và sửa phục hồi chữ ký.
7. Chạy Playwright và hồi quy.
8. Kiểm tra build và đồng bộ tài liệu.
9. Review diff, commit, push và đối chiếu SHA.

## Tiêu chí

- [x] AC1 Baseline FL-24 giữ nguyên thứ tự khóa — cf5cd70, không sửa offline-sessions.service.ts, hồi quy PG
- [x] AC2 Phạm vi proctor và che bí mật — HTTP 403 khi đổi proctor, publicSession bỏ qrSecret và khóa lưu trữ tại attendance-access.service.ts:18 (đọc mã)
- [x] AC3 Mở pha đồng thời — 201 và 409
- [x] AC4 QR đúng định dạng — HTTP 400 khi có trường dư hoặc phút không chuẩn
- [x] AC5 QR hết hạn và sai pha — HTTP 400 cho phút quá hạn và IN sau khi mở OUT
- [x] AC6 Bắt buộc chữ ký — 400 khi thiếu PNG, 201 với PNG local
- [x] AC7 Gửi IN đồng thời — hai lần IN chỉ một bản ghi mới
- [x] AC8 Gửi OUT đồng thời — hai lần OUT chỉ một bản ghi mới
- [x] AC9 Lý do sửa và hủy có nội dung — HTTP 400 cho dấu cách/tab, 200 cho lý do hợp lệ
- [x] AC10 Hủy đồng thời bảo toàn lịch sử — 200 và 409, so khớp hai mốc giờ và chữ ký
- [x] AC11 Audit học thuật — một ATTENDANCE_CANCELLED, đúng actor, workspace, trạng thái cũ và lý do
- [x] AC12 B-017 và độc lập hoàn thành — admin-courses.e2e-spec.ts:965 và fl24-offline-sessions.e2e-spec.ts:437
- [x] AC13 S-25 đa ngôn ngữ hai kích thước — fl25-attendance.spec.ts:22, 6 ca
- [x] AC14 S-26 đa ngôn ngữ hai kích thước — fl25-attendance.spec.ts:51, 6 ca
- [x] AC15 Khôi phục chữ ký sau lỗi và xoay — so sánh canvas, gửi lại nguyên nét hoặc xóa rồi ký lại
- [x] AC16 S-31 đa ngôn ngữ và polling — fl24-offline-sessions.spec.ts:159,343, sáu tổ hợp bố cục, polling và đóng bảng ở en
- [ ] AC17 Build, lint, kiểu và hồi quy FL-24 — build và tsc hai phía đạt, lint chung lỗi có sẵn
- [x] AC18 Đối chiếu tài liệu, diff và SHA remote — git diff --cached --check và liên kết đạt. git ls-remote xác nhận commit triển khai 4655591e71d06797ad1eb544e2a47dcad9244dd4 trên origin/fix/fl-25-offline-attendance

## Kiến trúc và phát hiện

- VERIFIED CORRECT · `backend/src/attendance/offline-sessions.service.ts:529,551,686` khóa Enrollment theo id trước buổi. `backend/src/attendance/attendance-access.service.ts:46` khóa buổi cho thao tác ghi. `backend/src/learner/learner-attendance.service.ts:120` xác minh lại trong transaction, không thêm khóa Enrollment muộn. Không thay schema, migration hay logic cấp chứng chỉ.
- CONFIRMED DEFECT · Trung bình · `backend/src/attendance/attendance.dto.ts:71,74` chỉ kiểm chuỗi khác rỗng. Tái hiện 200 với lý do toàn khoảng trắng, nay yêu cầu ký tự ngoài khoảng trắng.
- CONFIRMED DEFECT · Thấp · `backend/src/attendance/attendance-qr.ts:18` bỏ qua trường thứ năm rỗng và chuẩn hóa số phút trước khi so chữ ký. Tái hiện 201 với hậu tố thừa trên token đúng. Nay từ chối cách biểu diễn khác. Vẫn phải có chữ ký HMAC hợp lệ.
- CONFIRMED DEFECT · Trung bình · `frontend/components/team-center/attendance-qr-modal.tsx:27,60` chỉ xét giờ kết thúc buổi. Sau lỗi làm mới vẫn hiện QR hết hạn. Dùng thời gian từ `backend/src/team-center/team-attendance.service.ts:163` cùng phút ký, ẩn mã hết hạn, tiếp tục lấy mã khi buổi còn mở.
- CONFIRMED DEFECT · Thấp · `frontend/app/attendance/scan/page.tsx:125` giữ lỗi cũ khi đổi nét ký. Xóa lỗi khi canvas thay đổi.
- POTENTIAL RISK · `backend/src/attendance/attendance-signatures.service.ts:17` chỉ kiểm kích thước và phần đầu PNG. Chưa kiểm chứng giải mã ảnh lỗi, sự cố B2 hoặc mất kết nối đúng thời điểm commit.
- BUSINESS DECISION REQUIRED · `backend/src/team-center/team-attendance.service.ts:88,342` giữ chuyển pha và quyền thủ công hiện tại. Không bổ sung mở lại, đi muộn hay điều kiện hoàn thành. B-017 tiếp tục tắt tại `backend/src/admin/admin.service.ts:412,536`.

## Kiểm chứng

Node v24.24.0 đúng major 24, pnpm 10.28.2. PostgreSQL 16 riêng tại 127.0.0.1 cổng 55425. Helper `backend/test/postgres-test-db.ts` tạo và xóa schema e2e ngẫu nhiên. Không dùng cổng 5432.

- `pnpm --dir backend test:e2e --runInBand fl24-offline-sessions -t FL-25` trước sửa có hai ca đỏ. Sau sửa `pnpm --dir backend test:e2e --runInBand fl24-offline-sessions admin-courses.e2e` đạt 38/38. Nhóm FL-25 từ `backend/test/fl24-offline-sessions.e2e-spec.ts:346` dùng chung fixture FL-24, thư mục chữ ký tạm.
- `pnpm --dir frontend exec playwright test tests/fl25-attendance.spec.ts tests/fl24-offline-sessions.spec.ts --workers=2 --reporter=list --timeout=60000` đạt 15/15, Chromium 390 và 1440 px, vi/en/zh-TW. Dùng LMS_TEST_WEB_URL trỏ tới Next dev cổng 3125, BFF và auth giả lập, SSR cục bộ trả khóa OFFLINE fl24-course có lessons và assessmentLinks rỗng. Sửa race đăng ký listener sau click và cố định dữ liệu survey/locale của test S-31.
- Full-stack cục bộ dùng NextAuth, BFF, Nest AppModule cổng 33125, PostgreSQL và lưu PNG local. Chạy `node frontend/scripts/verify-fl25-live.mjs` với LMS_TEST_WEB_URL, FL25_USERNAME, FL25_PASSWORD của học viên thử nghiệm và FL25_QR mới từ pha IN yêu cầu ký. Lệnh ghi điểm danh thật trong môi trường thử nghiệm. Fixture Jest tạm mở pha và kiểm tra lại DB. UNVERIFIED đối với S-25 và S-31 toàn tuyến, thiết bị thật và kiểm thử tải kéo dài.
- `pnpm --filter lets-learn build`, `pnpm --dir backend exec tsc --noEmit`, `pnpm --filter lets-learn-web-frontend build`, `pnpm --dir frontend exec tsc --noEmit` đạt. `pnpm --filter lets-learn-web-frontend lint` lỗi refs tại `frontend/components/admin/CreateLessonModal.tsx:118` và `frontend/components/admin/EditLessonModal.tsx:125`, 4 cảnh báo. Kết quả này có từ trước khi sửa UI. ESLint riêng trên 6 tệp frontend thay đổi đạt.
