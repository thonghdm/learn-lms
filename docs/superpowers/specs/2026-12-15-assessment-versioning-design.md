# Thiết kế Phiên bản hóa Bài kiểm tra (Assessment Versioning — D08-02)

Ngày: 2026-12-15 · Trạng thái: **Thiết kế đã duyệt phạm vi (chưa triển khai migration trong FL-08)**.

## 1. Bối cảnh và vấn đề hiện tại

Trên mô hình Prisma hiện tại (`backend/prisma/schema.prisma:962-1080`), `Assessment`, `AssessmentQuestion` và `Question` là cấu hình có thể chỉnh sửa trực tiếp:

- `AssessmentAttempt` lưu `assessmentId`, `userId`, `answersJson`, `score`, `maxScore`, `passed`, `submittedAt`, không gắn `versionId`.
- `AssessmentTimer` lưu `assessmentId`, `userId`, `sessionId`, `startedAt`, `expiresAt`, `expiredCount`, không gắn `versionId`.
- `LearnerWorkService.gradeAssessment` và `getAttemptReview` đọc câu hỏi, đáp án đúng (`correctIndicesJson`), điểm (`points`), `passScore`, `graded` và `answerRevealRule` hiện hành trên `Assessment` / `AssessmentQuestion` / `Question`.

Hệ quả khi tác giả sửa câu hỏi, đáp án đúng, điểm số hoặc ngưỡng đạt sau khi học viên đã bắt đầu phiên thi hoặc đã có lịch sử `AssessmentAttempt`:

1. Phiên thi đang chạy có thể bị chấm theo cấu hình mới khác với đề đã hiển thị cho học viên.
2. `getAttemptReview` trên `AssessmentAttempt` cũ có thể hiển thị câu hỏi/đáp án hoặc giải thích đã bị sửa hoặc xóa khỏi `AssessmentQuestion`.

## 2. Mục tiêu thiết kế

1. Gắn mỗi phiên thi (`AssessmentTimer`) và mỗi lượt làm (`AssessmentAttempt`) với một ảnh chụp bất biến (`AssessmentVersion`).
2. Chấm bài (`gradeAssessment`) và xem lại lịch sử (`getAttemptReview`) dựa trên đúng phiên bản đã phát cho học viên.
3. Bản xuất bản mới chỉ áp dụng cho các lượt làm bắt đầu sau thời điểm xuất bản.
4. Giữ nguyên hạn mức lượt thi (`allowRetake`, `AssessmentAttempt.count`, `AssessmentTimer.expiredCount`) và lượt cấp thêm (`AssessmentAttemptGrant`) xuyên suốt các phiên bản của cùng `Assessment`.
5. Thực thi chính sách tiết lộ đáp án (`AnswerRevealRule`: `ALWAYS`, `AFTER_PASS`, `AFTER_PERFECT`, `NEVER`) theo quy tắc và điểm thô của phiên bản gắn với lượt làm.
6. Hỗ trợ cả đề giới hạn thời gian (`timeLimitEnabled = true`) và đề không giới hạn thời gian (`timeLimitEnabled = false`).
7. Không bịa đặt ảnh chụp lịch sử cho dữ liệu cũ; giữ tương thích với các `AssessmentAttempt` trước khi có versioning.

## 3. Mô hình dữ liệu đề xuất (tách khỏi FL-08)

- **`AssessmentVersion`** (bất biến sau khi tạo):
  - `id` (UUID), `assessmentId` (FK → `Assessment`), `versionNumber` (`Int`, unique theo `(assessmentId, versionNumber)`).
  - Ảnh chụp cấu hình chấm: `title`, `graded`, `passScore`, `totalPoints`, `answerRevealRule`, `timeLimitEnabled`, `timeLimitMinutes`.
  - `publishedAt` (`DateTime`), `createdById` (`String?`).
- **`AssessmentVersionQuestion`** (bất biến):
  - `id` (UUID), `versionId` (FK → `AssessmentVersion`), `sourceQuestionId` (`String?`), `order` (`Int`), `points` (`Float`).
  - Ảnh chụp nội dung câu hỏi: `type`, `prompt`, `optionsJson`, `correctIndicesJson`, `explanation`.
- **`Assessment`**: thêm `currentVersionId String?` trỏ tới `AssessmentVersion` đang hiệu lực khi xuất bản.
- **`AssessmentTimer`**: thêm `versionId String?` gắn phiên đang chạy với phiên bản đề đã phát.
- **`AssessmentAttempt`**: thêm `versionId String?` (`NULL` đối với lượt thi legacy trước migration).

## 4. Vòng đời phiên bản và luồng thi

### 4.1 Xuất bản và cập nhật đề

- Khi `Assessment` chuyển sang `PUBLISHED` (hoặc lưu thay đổi nội dung/cấu hình chấm khi đang `PUBLISHED`), hệ thống tạo một `AssessmentVersion` mới tăng `versionNumber` và sao chép toàn bộ `AssessmentQuestion` + `Question` vào `AssessmentVersionQuestion`, rồi cập nhật `Assessment.currentVersionId`.
- Các chỉnh sửa thuần metadata không ảnh hưởng đề (ví dụ mô tả quản trị) có thể không cần tạo phiên bản mới nếu không đổi câu hỏi, điểm, `passScore`, `graded`, `answerRevealRule` hoặc `timeLimit*`.

### 4.2 Bài thi có giới hạn thời gian (`timeLimitEnabled = true`)

1. `POST /learner/assessments/:id/start` khóa theo `(userId, assessmentId)`. Nếu đã có `AssessmentTimer` còn hạn, trả lại đúng `versionId` đã gắn trên `timer` (không nhảy sang bản mới giữa phiên). Nếu tạo phiên mới, gắn `timer.versionId = assessment.currentVersionId`.
2. `GET /learner/assessments/:id` khi có `session` đang chạy phải tải câu hỏi từ `timer.versionId`.
3. `POST /learner/assessments/:id/submit` chấm bài bằng `AssessmentVersionQuestion` và `passScore`/`graded`/`answerRevealRule` của `timer.versionId`, rồi ghi `attempt.versionId = timer.versionId`.

### 4.3 Bài thi không giới hạn thời gian (`timeLimitEnabled = false`)

1. Do không bắt buộc gọi `POST /start`, khi tải đề để làm bài (`GET /learner/assessments/:id`), server trả `versionId = assessment.currentVersionId` (hoặc tạo/ghi nhận phiên bản trên payload làm bài).
2. Khi nộp bài (`POST /submit`), client gửi kèm `versionId` đã hiển thị (nếu thiếu thì từ chối hoặc dùng quy tắc chuyển tiếp có kiểm soát). Server xác minh `versionId` thuộc `assessmentId` và chấm trên đúng `AssessmentVersion` đó, ghi `attempt.versionId`.
3. Khi hết hạn `dueAt` trước khi nộp, giữ hành vi D08-05 (quay về lobby, giữ nháp theo `assessmentId`, không tự nộp, không tạo `AssessmentAttempt`). Nếu mở lại sau khi gia hạn và có bản mới hơn, nháp cũ chỉ khôi phục các `questionId` tương thích hoặc yêu cầu làm mới nếu phiên bản đổi.

### 4.4 Hạn mức, cấp thêm lượt và xem lại

- `attemptQuota` và `AssessmentAttemptGrant` tiếp tục tính trên `(assessmentId, userId)` cộng dồn tất cả `AssessmentAttempt` và `expiredCount`, không reset khi phát hành phiên bản mới.
- `getAttemptReview`: nếu `attempt.versionId != null`, dựng chi tiết câu hỏi/đáp án và áp `shouldRevealAnswers(version.answerRevealRule, attempt.passed, attempt.score, attempt.maxScore)` từ `AssessmentVersion`.

## 5. Chiến lược migration và dữ liệu cũ (Legacy Attempts)

1. **Không bịa đặt snapshot**: `AssessmentAttempt.versionId` để nullable (`String?`). Không suy diễn hay tái tạo `AssessmentVersion` giả cho các lượt làm đã tồn tại trước khi triển khai versioning.
2. **Nhánh fallback rõ ràng**: Khi `attempt.versionId === null`, `getAttemptReview` tiếp tục dùng logic hiện hành đối chiếu `answersJson` với `AssessmentQuestion` hiện tại (hoặc đánh dấu cấu hình đã thay đổi nếu câu hỏi không còn), và chỉ tiết lộ đáp án theo `shouldRevealAnswers` khi dữ liệu điểm thô hợp lệ (`score`, `maxScore` đã lưu trên `AssessmentAttempt`).
3. **Backfill an toàn**: Chỉ tạo `AssessmentVersion` v1 từ trạng thái hiện tại cho các `Assessment` đang `PUBLISHED` để phục vụ lượt thi mới; giữ `versionId = null` trên `AssessmentAttempt` cũ.

## 6. Biện pháp bảo vệ tạm thời trước khi triển khai Versioning

Trong giai đoạn FL-08 (chưa có bảng `AssessmentVersion`):

- Khuyến nghị trên tầng quản trị: hạn chế sửa câu hỏi, `correctIndicesJson`, `points`, `passScore`, `graded` khi `Assessment` đang `PUBLISHED` và đã có `AssessmentAttempt` hoặc `AssessmentTimer` còn hạn; hoặc cảnh báo tác giả trước khi lưu.
- Các quy tắc bất biến hiện có vẫn được giữ: `score` và `maxScore` được tính server-side tại thời điểm nộp và lưu trực tiếp trên `AssessmentAttempt`.

## 7. Giới hạn còn lại tại FL-08

- Do không thay đổi Prisma schema trong FL-08, việc chấm bài (`gradeAssessment`) và xem lại (`getAttemptReview`) hiện vẫn đọc trực tiếp cấu hình `Assessment` / `AssessmentQuestion` / `Question` tại thời điểm thực thi.
- Nếu tác giả thay đổi câu hỏi hoặc đáp án của một đề đã công bố sau khi học viên đã nộp, màn hình xem lại lịch sử sẽ đối chiếu `answersJson` cũ với danh sách câu hỏi hiện hành.
