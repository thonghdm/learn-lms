# Thiết kế kiến trúc Phiên bản Mẫu Khảo sát Bất biến (`SurveyTemplateVersion`) — D12-04

- **Ngày lập**: 2026-12-15
- **Phạm vi**: Thiết kế tách riêng (**Design-Only**); **không** triển khai migration Prisma, không thay đổi ràng buộc `@@unique([userId, courseId])` hiện có và không thêm bảng `SurveyTemplateVersion` trong FL-12.
- **Trạng thái**: `DESIGN ONLY — FUTURE PHASE` (chờ phê duyệt mở pha triển khai riêng sau FL-12).

---

## 1. Mục tiêu và Phi mục tiêu

### Mục tiêu
1. Đảm bảo mỗi lần phát hành cấu trúc câu hỏi khảo sát tạo ra một bản chụp bất biến (`SurveyTemplateVersion`), tách biệt khỏi việc sửa metadata hành chính (như đổi tên hiển thị `nameI18n`).
2. Bảo toàn toàn vẹn lịch sử phản hồi của học viên (`CourseSurveyResponse`) gắn với đúng `surveyTemplateVersionId` mà học viên đã trả lời, bất kể khóa học về sau thay đổi phiên bản hoặc chuyển sang mẫu khảo sát khác.
3. Cho phép báo cáo thống kê theo từng phiên bản chính xác về mẫu số câu hỏi và ngăn chặn việc gộp nhầm đáp án giữa các phiên bản có thay đổi ngữ nghĩa câu hỏi hoặc bộ lựa chọn.
4. Duy trì đầy đủ bảo vệ quyền riêng tư nhóm nhỏ (`MIN_ANONYMOUS_COHORT = 5`) và tính bất biến của lựa chọn `anonymous` (`D12-03`) trên từng phiên bản.

### Phi mục tiêu (trong FL-12)
- Không tạo Prisma migration hay bảng `SurveyTemplateVersion` trong FL-12.
- Không tự động xóa hoặc ghi đè `CourseSurveyResponse` lịch sử.
- Không tự động suy diễn hoặc bịa đặt định nghĩa câu hỏi lịch sử cho các phản hồi cũ không còn snapshot đầy đủ.

---

## 2. Mô hình Dữ liệu Đề xuất (`SurveyTemplateVersion`)

### 2.1 Thực thể chính
- `SurveyTemplate`: giữ vai trò container quản trị (`id`, `nameI18n`, `status: ACTIVE | ARCHIVED`, `isDefault`, `currentVersionId`).
- `SurveyTemplateVersion`: thực thể bất biến sau khi phát hành (`PUBLISHED`):
  - `id` (UUID)
  - `surveyTemplateId` (FK → `SurveyTemplate.id`, `onDelete: Restrict`)
  - `versionNumber` (Int, tăng đơn điệu theo `surveyTemplateId`, `@@unique([surveyTemplateId, versionNumber])`)
  - `structureHash` (SHA-256 chuẩn hóa cấu trúc câu hỏi)
  - `questionsJson` (bất biến: `id`, `prompt`, `type`, `required`, `options` và thứ tự lựa chọn, thang điểm/rating scale)
  - `anonymityPolicy` (cấu hình ẩn danh cấp phiên bản: `OPTIONAL_ALLOW_ANONYMOUS | FORCE_ANONYMOUS | IDENTIFIED_ONLY`)
  - `publishedAt`, `publishedById`
- `Course`: lưu `surveyTemplateId` (và tùy chọn `pinnedSurveyVersionId` nếu nghiệp vụ cho phép ghim phiên bản cụ thể thay vì theo `currentVersionId`).
- `CourseSurveyResponse`:
  - Lưu `surveyTemplateId`, `surveyTemplateVersionId` (nullable đối với bản ghi legacy trước khi có versioning).
  - Ràng buộc duy nhất hiện hành `@@unique([userId, courseId])` được giữ nguyên ở FL-12; việc mở rộng sang `@@unique([userId, courseId, surveyTemplateVersionId])` phụ thuộc vào **quyết định chính sách tham gia ở Mục 4**.

---

## 3. Phát hành Nguyên tử, Chọn Phiên bản Hiện hành và Đồng bộ Giao dịch

1. **Phát hành nguyên tử (Atomic Publication)**:
   - Khi quản trị viên thay đổi cấu trúc câu hỏi (`questionsJson` hoặc `anonymityPolicy`), hệ thống **không** ghi đè `SurveyTemplateVersion` cũ.
   - Trong một transaction dưới khóa `lockTransactionKey(tx, 'survey-template', templateId)`:
     - Tạo bản ghi `SurveyTemplateVersion` mới với `versionNumber = max + 1`.
     - Cập nhật `SurveyTemplate.currentVersionId` trỏ tới phiên bản mới vừa tạo.
2. **Ngữ cảnh phiên bản do Server ủy quyền (Server-Authorized Context)**:
   - `GET /learner/courses/:id/survey` trả về `surveyTemplateId`, `surveyTemplateVersionId`, `versionNumber`, và `questions` của phiên bản hiện hành.
   - `PUT /learner/courses/:id/survey` bắt buộc client gửi kèm `surveyTemplateId` và `surveyTemplateVersionId`.
3. **Khóa đồng thời khi phát hành và nộp bài**:
   - Bên nộp bài (`upsertLearnerSurveyResponse`) giữ khóa độc quyền `(course-survey, userId, courseId)` rồi khóa chia sẻ `('survey-template', templateId)`, sau đó **đọc lại** `Course.surveyTemplateId` và `SurveyTemplate.currentVersionId` trong transaction.
   - Nếu `dto.surveyTemplateVersionId !== activeVersion.id`, trả `409 SURVEY_TEMPLATE_CHANGED` để client tải lại đúng phiên bản mới.
4. **Kiểm tra hợp lệ đáp án theo phiên bản**:
   - Đáp án được validate nghiêm ngặt theo `activeVersion.questionsJson` (loại câu hỏi, `required`, thang điểm, tập `options` hợp lệ, độ dài chuỗi) và kiểm tra chính sách `activeVersion.anonymityPolicy`.

---

## 4. Chính sách Tham gia Khi Có Phiên bản Mới (Quyết định Nghiệp vụ Riêng)

Việc cho phép học viên gửi thêm phản hồi mới khi một `SurveyTemplateVersion` mới được phát hành là **một quyết định chính sách tham gia riêng biệt trong tương lai**, **không** mặc định suy ra từ việc mẫu được chỉnh sửa:

- **Phương án P1 (Một phản hồi mỗi khóa học — mặc định bảo thủ giống FL-12)**: Giữ `@@unique([userId, courseId])`. Nếu học viên đã nộp ở phiên bản cũ, bản ghi cũ được giữ nguyên ở chế độ chỉ đọc; học viên chỉ được cập nhật phản hồi trong cùng `surveyTemplateVersionId`.
- **Phương án P2 (Một phản hồi mỗi phiên bản hoặc theo chiến dịch)**: Chuyển khóa duy nhất sang `@@unique([userId, courseId, surveyTemplateVersionId])`, chỉ cho phép nộp lại nếu phiên bản mới được đánh dấu là đợt khảo sát mới (`reopenParticipation = true`), vẫn giữ toàn bộ phản hồi ở các phiên bản cũ không bị ghi đè.

Trong cả hai phương án, cập nhật phản hồi **trong cùng phiên bản** vẫn phải giữ nguyên quy tắc bất biến của `anonymous` sau lần gửi đầu tiên (`D12-03`: `409 ANONYMITY_IMMUTABLE`).

---

## 5. Báo cáo Đa Phiên bản, Mẫu số Từng Câu hỏi và Quy tắc Không Gộp Ngữ nghĩa

1. **Thống kê theo từng phiên bản**:
   - `questionStats` luôn tính tách biệt theo `surveyTemplateVersionId` (mỗi phiên bản có tập `questionId`, `prompt`, `options` và mẫu số `answerCount` riêng).
   - Mẫu số phần trăm của câu hỏi lựa chọn/thang điểm tính trên số học viên hợp lệ đã trả lời **câu hỏi đó trong phiên bản đó**, không dùng tổng số học viên của phiên bản khác.
2. **Cấm gộp đáp án chỉ dựa vào `questionId` và `type`**:
   - **Không** tự động gộp đáp án giữa hai phiên bản chỉ vì `questionId` và `type` trùng nhau (ví dụ: câu hỏi đổi nội dung `prompt`, đảo/thay đổi danh sách `options`, hoặc đổi ý nghĩa thang đo 1–5).
   - Chỉ cho phép so sánh xu hướng đa phiên bản khi quản trị viên hoặc hệ thống xác minh `questionStructureHash` (prompt + type + options + scale) hoàn toàn tương đương, hoặc sử dụng một `canonicalMetricKey` được gắn tường minh và tương thích về mặt ngữ nghĩa.

---

## 6. Bảo vệ Quyền riêng tư Nhóm nhỏ (`>= 5`) Đa Phiên bản

1. Mọi quy tắc `D12-01` (ngưỡng tối thiểu **5 học viên ẩn danh riêng biệt**, ẩn danh tính trực tiếp, ẩn `id` ổn định, ẩn mốc thời gian chính xác, chống lọc/tìm kiếm PII, chống suy diễn bằng phép trừ) áp dụng **trên từng lát cắt phiên bản** cũng như tổng hợp khóa học.
2. **Chống rò rỉ do chênh lệch giữa các phiên bản (Cross-version differencing)**:
   - Nếu một phiên bản có từ 1 đến 4 học viên ẩn danh riêng biệt, toàn bộ phản hồi ẩn danh và thống kê ẩn danh của phiên bản đó phải bị ẩn (`COHORT_TOO_SMALL`).
   - Không hiển thị đồng thời tổng cộng gồm ẩn danh và hiệu số giữa hai phiên bản nếu phần chênh lệch rơi vào nhóm nhỏ `1..4` học viên ẩn danh.
3. **Cài đặt ẩn danh theo phiên bản (`anonymityPolicy`)**:
   - Khi chuyển từ `OPTIONAL_ALLOW_ANONYMOUS` sang `IDENTIFIED_ONLY` ở phiên bản mới, các phản hồi `anonymous = true` của phiên bản cũ **vẫn giữ nguyên** trạng thái ẩn danh và toàn bộ bảo vệ cohort/redaction; không bao giờ giải ẩn danh hồi tố.

---

## 7. Di trú Dữ liệu Cũ An toàn (Safe Legacy Migration)

1. Các bản ghi `CourseSurveyResponse` tạo trước khi có `SurveyTemplateVersion` được giữ nguyên với `surveyTemplateVersionId = null` (hoặc gắn cờ `isLegacyUnversioned = true`).
2. **Không bịa đặt snapshot lịch sử**: Nếu `SurveyTemplate.questionsJson` từng bị sửa trước khi triển khai versioning và không còn định nghĩa câu hỏi gốc đầy đủ:
   - Giữ nguyên `answersJson` đã lưu (`{ questionId, prompt, type, value }`) như bằng chứng xác thực tại thời điểm nộp.
   - Đánh dấu rõ ràng trong báo cáo là bối cảnh định nghĩa mẫu đầy đủ không khả dụng/không chắc chắn (`legacyContextUnavailable = true`), không tự ý gán ngược vào phiên bản mới để tính thống kê so sánh.
