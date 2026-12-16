# Thiết kế Phiên bản hóa Bài kiểm tra (Assessment Versioning — D08-02)

Ngày: 2026-12-15 · Trạng thái: **Thiết kế đã duyệt phạm vi (giai đoạn triển khai riêng sau FL-08, chưa có migration)**.

## 1. Bối cảnh và vấn đề hiện tại

Trên mô hình Prisma hiện tại (`backend/prisma/schema.prisma:962-1080`), `Assessment`, `AssessmentQuestion` và `Question` là cấu hình có thể chỉnh sửa trực tiếp:

- `AssessmentAttempt` lưu `assessmentId`, `userId`, `answersJson`, `score`, `maxScore`, `passed`, `submittedAt`, không gắn `versionId`.
- `AssessmentTimer` lưu `assessmentId`, `userId`, `sessionId`, `startedAt`, `expiresAt`, `expiredCount`, không gắn `versionId`.
- `LearnerWorkService.gradeAssessment` và `getAttemptReview` đọc câu hỏi, đáp án đúng (`correctIndicesJson`), điểm (`points`), `passScore`, `graded` và `answerRevealRule` hiện hành trên `Assessment` / `AssessmentQuestion` / `Question`.

Hệ quả khi tác giả sửa câu hỏi, đáp án đúng, điểm số hoặc ngưỡng đạt sau khi học viên đã bắt đầu phiên thi hoặc đã có lịch sử `AssessmentAttempt`:

1. Phiên thi đang chạy có thể bị chấm theo cấu hình mới khác với đề đã hiển thị cho học viên.
2. `getAttemptReview` trên `AssessmentAttempt` cũ có thể hiển thị câu hỏi/đáp án hoặc giải thích đã bị sửa hoặc xóa khỏi `AssessmentQuestion`.

## 2. Mục tiêu thiết kế

1. Gắn **cả đề có giới hạn thời gian (`timed`) và đề không giới hạn thời gian (`untimed`)** với một ngữ cảnh phiên bản do server ủy quyền (`server-authorized version context`); **tuyệt đối không tin cậy `versionId` tùy ý từ client**.
2. Giữ nguyên **chế độ làm bài ban đầu** (`timeLimitEnabled`, `timeLimitMinutes`, quy tắc hạn) và **cấu hình chấm điểm** (`graded`, `passScore`, `totalPoints`, câu hỏi, điểm, đáp án đúng) suốt vòng đời một phiên đang hoạt động.
3. Đảm bảo ảnh chụp đã xuất bản là **bất biến**, kể cả khi bản ghi câu hỏi dùng chung trong ngân hàng câu hỏi (`Question`) bị chỉnh sửa hoặc xóa.
4. Tạo phiên bản và cập nhật `Assessment.currentVersionId` **nguyên tử (atomic)**, xử lý an toàn xuất bản đồng thời.
5. Dùng **biểu diễn điểm chính xác nhất quán (exact-score)** cho điểm từng câu, tổng điểm và so sánh `AFTER_PERFECT`.
6. Quy định **chính sách xem lại an toàn cho dữ liệu cũ (`versionId IS NULL`)**, không trình bày đáp án hiện tại như đáp án lịch sử đã xác minh.
7. Làm rõ giao điểm giữa `answerRevealRule` của ảnh chụp và thay đổi siết chặt chính sách bảo mật về sau như một **quyết định nghiệp vụ cần phê duyệt**.
8. Giữ nguyên hạn mức (`allowRetake`, `usedAttempts`, `expiredCount`), lượt cấp thêm (`AssessmentAttemptGrant`), lịch sử `AssessmentAttempt`, hoàn thành khóa học và chứng chỉ đã cấp xuyên suốt các phiên bản.

## 3. Mô hình dữ liệu đề xuất (triển khai ở giai đoạn sau)

### 3.1 Biểu diễn điểm chính xác (Exact-Score Representation)

- Sử dụng cùng một kiểu số chính xác (ví dụ PostgreSQL `DECIMAL(12, 4)` / `Prisma.Decimal` hoặc đơn vị nguyên cố định như millipoints `Int`) cho toàn bộ:
  - `AssessmentVersionQuestion.points`
  - `AssessmentVersion.totalPoints`
  - `AssessmentVersion.passScore`
  - `AssessmentAttempt.score`
  - `AssessmentAttempt.maxScore`
- Tránh sai số dấu phẩy động IEEE-754 `Float` khi cộng tổng điểm nhiều câu hoặc kiểm tra `AFTER_PERFECT` (`maxScore > 0 && score == maxScore`) và ngưỡng đạt (`score >= passScore`).

### 3.2 Các bảng và liên kết đề xuất

- **`AssessmentVersion`** (bất biến sau khi tạo):
  - `id` (UUID), `assessmentId` (FK → `Assessment`), `versionNumber` (`Int`), `@@unique([assessmentId, versionNumber])`.
  - Ảnh chụp cấu hình chấm & chế độ thi: `title`, `graded`, `passScore`, `totalPoints`, `answerRevealRule`, `timeLimitEnabled`, `timeLimitMinutes`.
  - `publishedAt` (`DateTime`), `createdById` (`String?`).
- **`AssessmentVersionQuestion`** (bất biến sau khi tạo):
  - `id` (UUID), `versionId` (FK → `AssessmentVersion`), `sourceQuestionId` (`String?`, khóa ngoại tùy chọn `onDelete: SetNull` tới `Question` hoặc chỉ lưu tham chiếu truy vết không cascade xóa), `order` (`Int`), `points` (exact-score).
  - Ảnh chụp tự đủ nội dung câu hỏi: `type`, `prompt`, `optionsJson`, `correctIndicesJson`, `explanation`.
  - Mọi chỉnh sửa hoặc xóa trên `Question` gốc trong ngân hàng câu hỏi **không bao giờ** làm thay đổi hay xóa `AssessmentVersionQuestion` đã xuất bản.
- **`Assessment`**: thêm `currentVersionId String?` trỏ tới `AssessmentVersion` đang hiệu lực khi xuất bản.
- **`AssessmentSession` (hoặc mở rộng `AssessmentTimer`)** cho cả `timed` và `untimed`:
  - `id` (`sessionId` UUID), `assessmentId`, `userId`, `versionId` (FK → `AssessmentVersion`, bắt buộc), `mode` (`TIMED` | `UNTIMED`), `startedAt`, `expiresAt` (`DateTime?`, chỉ có với `TIMED`), `expiredCount`.
  - Lưu ngữ cảnh do server cấp cho phiên đang hoạt động trên cặp `(assessmentId, userId)`.
- **`AssessmentAttempt`**: thêm `versionId String?` (`NULL` đối với lượt thi legacy trước migration).

## 4. Tạo phiên bản nguyên tử và xử lý đồng thời

Khi `Assessment` chuyển sang `PUBLISHED` hoặc lưu thay đổi nội dung/cấu hình chấm khi đang `PUBLISHED`:

1. Mở một giao dịch cơ sở dữ liệu duy nhất.
2. Lấy khóa ghi theo bài kiểm tra (`SELECT id FROM "Assessment" WHERE id = $1 FOR UPDATE` hoặc `lockTransactionKey(tx, 'assessment-version', assessmentId)`).
3. Tính `nextVersion = COALESCE(MAX(versionNumber), 0) + 1` dưới khóa (kèm ràng buộc `@@unique([assessmentId, versionNumber])`).
4. Tạo `AssessmentVersion`, sao chép toàn bộ `AssessmentQuestion` + `Question` vào `AssessmentVersionQuestion` với kiểu exact-score, và cập nhật `Assessment.currentVersionId = version.id` trong cùng giao dịch.
5. Hai yêu cầu xuất bản/chỉnh sửa chạy song song sẽ tuần tự hóa qua khóa, không tạo số phiên bản trùng hoặc trỏ `currentVersionId` sai lệch.

## 5. Ngữ cảnh phiên bản do server ủy quyền và vòng đời thi

### 5.1 Nguyên tắc bất biến trong suốt phiên đang hoạt động

- **Không tin cậy `versionId` từ client**: `POST /learner/assessments/:id/submit` không nhận `versionId` tùy ý từ payload client để quyết định bộ đề chấm. Client chỉ gửi `sessionId` (do server cấp khi mở/bắt đầu phiên) và `answers`.
- **Bảo toàn chế độ thi và cấu hình chấm suốt phiên**: Một khi phiên (`AssessmentSession`/`AssessmentTimer`) đã được tạo gắn với `versionId`, toàn bộ phiên đó giữ nguyên chế độ (`TIMED` hay `UNTIMED`, `timeLimitMinutes`, cách tính hạn) và cấu hình chấm điểm (`graded`, `passScore`, `totalPoints`, câu hỏi, điểm, đáp án đúng) của `versionId` đó cho tới khi nộp bài hoặc phiên hết hạn — kể cả khi quản trị viên chỉnh sửa `Assessment` (đổi `timeLimitEnabled`, `passScore`, câu hỏi hoặc xuất bản phiên bản mới) giữa lúc học viên đang làm bài.

### 5.2 Bài thi có giới hạn thời gian (`TIMED`)

1. `POST /learner/assessments/:id/start` khóa theo `(userId, assessmentId)`. Nếu đã có phiên còn hạn, trả lại đúng `sessionId` và câu hỏi của `session.versionId`. Nếu tạo phiên mới, lấy `assessment.currentVersionId`, lưu `mode = 'TIMED'`, `versionId`, `startedAt`, `expiresAt = min(startedAt + timeLimitMinutes, dueAt)`.
2. `GET /learner/assessments/:id` khi có phiên `TIMED` đang chạy trả câu hỏi từ `session.versionId`.
3. `POST /learner/assessments/:id/submit` xác minh `sessionId` thuộc `(userId, assessmentId)` và còn hạn, chấm bài bằng `AssessmentVersionQuestion` và cấu hình exact-score của `session.versionId`, rồi ghi `attempt.versionId = session.versionId`.

### 5.3 Bài thi không giới hạn thời gian (`UNTIMED`)

1. Khi học viên mở hoặc bắt đầu đề `UNTIMED` (`GET /learner/assessments/:id` khi đủ điều kiện làm bài hoặc `POST /start`), server cấp/giữ một bản ghi phiên `UNTIMED` gắn `(userId, assessmentId)` với `versionId = assessment.currentVersionId`, `mode = 'UNTIMED'`, `expiresAt = null` và trả về `sessionId` cùng danh sách câu hỏi của `versionId` đó.
2. Nếu học viên tải lại trang hoặc tiếp tục từ nháp trước khi nộp mà phiên `UNTIMED` vẫn đang mở, server trả lại cùng `sessionId` và cùng `versionId` (không nhảy sang bản mới giữa chừng).
3. Khi nộp bài (`POST /learner/assessments/:id/submit`), server xác minh `sessionId` khớp phiên đang mở của `(userId, assessmentId)`, kiểm tra `dueAt` theo đồng hồ server, chấm trên `session.versionId` và ghi `attempt.versionId = session.versionId` (rồi đóng phiên).
4. Khi hết hạn `dueAt` trước khi nộp, giữ nguyên quy tắc D08-05 (quay về lobby, giữ nháp theo `assessmentId`, không tự nộp, không tạo `AssessmentAttempt`). Nếu được gia hạn sau đó, phiên `UNTIMED` mới chỉ được mở nếu hợp lệ theo `assessmentEligibility`.

## 6. Bảo toàn hạn mức, lượt cấp thêm, lịch sử và chứng chỉ

Xuyên suốt mọi phiên bản của cùng một `Assessment`:

- Hạn mức `attemptQuota` (`allowRetake`, tổng `AssessmentAttempt`, `expiredCount`) và `AssessmentAttemptGrant.additionalAttemptsGranted` tiếp tục tính ở cấp `(assessmentId, userId)`, **không bị đặt lại** khi xuất bản phiên bản mới.
- Các `AssessmentAttempt` lịch sử, kết quả đạt/chưa đạt, trạng thái hoàn thành khóa học và các `Certificate` đã cấp vẫn bất biến, không bị thu hồi hoặc tính lại khi phát hành phiên bản mới.

## 7. Chính sách xem lại an toàn cho dữ liệu cũ (`versionId IS NULL`)

Đối với các `AssessmentAttempt` tạo trước khi triển khai Versioning (`versionId IS NULL`):

1. **Không bịa đặt snapshot**: Giữ `versionId = NULL`, không tạo `AssessmentVersion` giả từ dữ liệu hiện hành.
2. **Không trình bày đáp án hiện tại như đáp án lịch sử đã xác minh**: `getAttemptReview` tuyệt đối không lấy `Question.correctIndicesJson`, `explanation` hay danh sách `AssessmentQuestion` hiện tại để hiển thị như đáp án đúng hoặc lời giải đã xác minh của lượt thi cũ.
3. **Hành vi hiển thị an toàn**: Chỉ trả phần tóm tắt cấp lượt đã lưu bất biến trên `AssessmentAttempt` (`score`, `maxScore`, `percent`, `passed`, `submittedAt`) kèm cờ/thông báo rõ rằng chi tiết từng câu và đáp án đúng lịch sử không khả dụng do lượt thi thực hiện trước khi bật phiên bản hóa. (Nếu có hiển thị `answersJson` thô đã lưu thì phải gắn nhãn chưa đối chiếu cấu hình đề gốc, không suy diễn đúng/sai theo đề hiện tại.)

## 8. Quyết định nghiệp vụ cần phê duyệt trước khi triển khai

### Giao điểm giữa `answerRevealRule` của snapshot và thay đổi chính sách bảo mật về sau

Khi quản trị viên về sau **siết chặt** `Assessment.answerRevealRule` (ví dụ chuyển từ `ALWAYS` hoặc `AFTER_PASS` sang `NEVER` để chặn rò rỉ đáp án của ngân hàng đề đang dùng):

- **Phương án A (Thuần snapshot)**: `getAttemptReview` luôn tuân theo `version.answerRevealRule` đã chụp tại thời điểm thi. Ưu điểm: bảo toàn kỳ vọng lịch sử; nhược điểm: không thể thu hồi việc xem đáp án của các lượt cũ khi phát hiện lộ đề.
- **Phương án B (Siết theo chính sách hiện hành / cờ khóa bảo mật)**: Áp dụng mức nghiêm ngặt hơn giữa `assessment.answerRevealRule` hiện tại và `version.answerRevealRule` (hoặc bổ sung cờ quản trị thu hồi hiển thị đáp án khẩn cấp), nhưng không nới lỏng hơn snapshot.

Quyết định giữa **Phương án A** và **Phương án B** cần được **Product Owner phê duyệt chính thức** trước khi triển khai giai đoạn Assessment Versioning.

## 9. Giới hạn còn lại tại FL-08

- Do không thay đổi Prisma schema trong FL-08, việc chấm bài (`gradeAssessment`) và xem lại (`getAttemptReview`) hiện vẫn đọc trực tiếp cấu hình `Assessment` / `AssessmentQuestion` / `Question` tại thời điểm thực thi.
- Các yêu cầu trong tài liệu này chỉ được thực thi ở giai đoạn triển khai Assessment Versioning tách riêng sau FL-08.

## 10. Ghi nhận bổ sung từ kiểm toán FL-09

- Khi tác giả sửa `Question` dùng chung qua `PATCH /admin/questions/:id` hoặc xóa cưỡng bức bằng `DELETE /admin/questions/:id?force=true`, thay đổi hiện vẫn tác động trực tiếp tới mọi `Assessment` đang liên kết (gồm đề `PUBLISHED`, đề đang có `AssessmentTimer` còn hạn và `AssessmentAttempt` lịch sử).
- FL-09 đã bổ sung cảnh báo không khóa trên UI (`AssessmentEditDrawer`, `QuestionFormModal`) và chặn xóa câu hỏi cuối / dưới `passScore` của đề `PUBLISHED`, đồng thời chặn xóa đề đang có `AssessmentTimer` còn hạn (`409`), nhưng **chưa** tạo `AssessmentVersion` / `AssessmentVersionQuestion` hay snapshot bất biến.
- Khi triển khai giai đoạn Versioning, cần kích hoạt tạo phiên bản mới hoặc bảo toàn snapshot cho mọi đường sửa `Assessment`, `AssessmentQuestion` (`replaceQuestions`) và `Question` (`update` / `remove(force=true)`).
