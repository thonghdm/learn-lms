# FL-09 — Báo cáo Kiểm toán & Triển khai: Soạn đề, Ngân hàng câu hỏi, Nhập CSV & Giao bài kiểm tra

Ngày: 2026-12-15 · Nhánh: `fix/fl-09-assessment-authoring-import` · Mốc cơ sở FL-08: `289f41520233beccd8d9dabcea772c50fcf28991` · Trạng thái: **NEEDS BUSINESS APPROVAL** (3 quyết định nghiệp vụ `D09-01`, `D09-02`, `D09-03` chờ Product Owner phê duyệt).

---

## 1. Bảng phát hiện kiểm toán

| ID | Mức độ | Phân loại | QST | Vị trí nguồn | Tóm tắt nguyên nhân & kết quả |
| --- | --- | --- | --- | --- | --- |
| `F09-01` | 🔴 High | **CONFIRMED → FIXED** | QST-01, QST-12, QST-16 | `backend/src/admin/assessments/assessment.helpers.ts:36-42`, `assessments.service.ts:81-162` | `requireAssessment`, `list` và `detail` không lọc `academicAssessment`, cho phép đọc/sửa/xóa bài kiểm tra gắn với khóa học tổ chức riêng (`!== 'default-academic'`). Đã áp dụng `academicAssessment` thống nhất ở `requireAssessment`, `list`, `detail` và `remove` (trả `404`). |
| `F09-02` | 🟠 High | **CONFIRMED → FIXED** | QST-03, QST-05, QST-16 | `backend/src/admin/assessments/assessment.helpers.ts:5-23`, `assessments.service.ts:163-237`, `questions.service.ts:101-127` | Cho phép xuất bản (`PUBLISHED`) đề 0 câu hỏi khi `graded=false` hoặc `passScore=0`; thiếu kiểm tra `timeLimitMinutes >= 1` khi `timeLimitEnabled=true`; `force=true` xóa câu hỏi không chặn việc làm rỗng đề `PUBLISHED`; `remove` đề không chặn khi có `AssessmentTimer` còn hạn. Đã thêm `validateAssessmentConfig` và kiểm tra active timer. |
| `F09-03` | 🟡 Medium | **CONFIRMED → FIXED** | QST-02, QST-15 | `backend/src/admin/assessments/questions.controller.ts:59-63`, `questions.service.ts:132-177`, `backend/src/ai/ai-json.service.ts:75-100`, `frontend/components/admin/assessments/AiQuestionGeneratorTab.tsx:41` | `AiQuestionGeneratorTab` gọi `/admin/courses/ai-wizard/status` (yêu cầu `course:create` thay vì `quiz:view`); AI `generate` chưa chặn câu hỏi trùng prompt trong cùng batch và chưa tái kiểm tra `quiz:create` trong transaction ghi; `AiJsonService` gộp timeout và 429 thành 502. Đã thêm `GET /admin/questions/ai-status`, lọc trùng batch, tái xác thực `quiz:create` trong `rbac.mutate`, và tách `504` / `429`. |
| `F09-04` | 🟡 Medium | **CONFIRMED → FIXED** | QST-08, QST-09, QST-10 | `backend/src/admin/courses/spreadsheet.helpers.ts:340-348`, `backend/src/admin/assessments/question-import.service.ts:165-236` | CSV sai UTF-8 bị thay ký tự `` âm thầm; header trùng lặp bị bỏ qua cột sau âm thầm; mã ngôn ngữ lạ rơi về `'vi'` âm thầm; `commitRows` chưa tái kiểm tra `quiz:create` trong transaction. Đã dùng `TextDecoder('utf-8', { fatal: true })`, từ chối header trùng, báo lỗi dòng khi ngôn ngữ không hợp lệ và tái xác thực `quiz:create` trong `commitRows`. |
| `F09-05` | 🟡 Medium | **CONFIRMED → FIXED** | QST-04 | `backend/src/admin/assessments/question.helpers.ts:50-55`, `questions.service.ts:85-95` | Tạo và sửa câu hỏi chưa trim từng phần tử `options` và chưa chuẩn hóa `explanation` toàn khoảng trắng thành `null`. Đã chuẩn hóa tại `questionData` và `QuestionsService.update`. |
| `F09-06` | 🟡 Medium | **CONFIRMED → FIXED** | QST-12 | `backend/src/admin/courses/course-builder.helpers.ts:20-31`, `frontend/components/admin/assessments/AssessmentsTab.tsx:393-398` | `requireCourseSession` cho phép gắn `CourseAssessmentLink` vào `OfflineSession` đã `CANCELLED`; bảng danh sách bài kiểm tra chỉ hiển thị `link.chapter.title` mà bỏ sót `link.session.title`. Đã lọc `status: { not: 'CANCELLED' }` ở backend và hiển thị `link.session?.title ?? link.chapter?.title` ở frontend. |
| `F09-07` | 🟡 Medium | **CONFIRMED → FIXED** | QST-13, QST-14 | `backend/src/admin/assessments/assessment-assignments.service.ts:49-85` | Giao bài kiểm tra cho phép `dueAt <= availableFrom` và cho phép gán `orgUnitIds` hoặc `userIds` đã `active: false`. Đã chặn `dueAt <= availableFrom` (`400`) và yêu cầu `OrgUnit.active === true`, `User.active === true`. |
| `F09-08` | 🟡 Medium | **CONFIRMED → FIXED** | QST-03, QST-06, QST-07 | `frontend/components/admin/assessments/AssessmentEditDrawer.tsx`, `AssessmentDrawerTabs.tsx`, `QuestionFormModal.tsx` | UI chưa chặn xuất bản đề 0 câu hỏi khi `graded=false`/`passScore=0`, chưa cảnh báo khi sửa đề `PUBLISHED` hoặc sửa câu hỏi đang dùng chung ở nhiều đề. Đã thêm chặn xuất bản đề rỗng và cảnh báo ngữ nghĩa không khóa (i18n `vi`/`zh-TW`/`en`). |
| `F09-09` | 🟡 Medium | **CONFIRMED → FIXED** | QST-11, QST-17 | `frontend/components/admin/assessments/QuestionImportClient.tsx` | Chưa hủy request preview cũ bằng `AbortController` khi đổi file/nội dung CSV; khi commit gặp lỗi mạng/timeout chưa xóa preview cũ để buộc đối chiếu Ngân hàng câu hỏi trước khi nhập lại. Đã thêm `AbortController` + sequence guard và banner cảnh báo kết quả chưa xác định. |
| `F09-10` | 🟢 Info | **VERIFIED AS-IS** | QST-14, QST-16, QST-18 | `frontend/lib/date-presets.ts`, `backend/src/learner/learner-work.service.ts`, `DESIGN.md` | `buildOpenPreset('tomorrow' | 'nextMonday')` đặt đúng `08:00` giờ địa phương qua ranh giới nửa đêm/Chủ nhật/Thứ Hai; đáp án đúng được ẩn server-side trên các route học viên theo `AnswerRevealRule`; toàn bộ `/admin/assessments` và `/admin/assessments/import` giữ đúng Brand v2 token semantic và 3 ngôn ngữ. |

---

## 2. Quyết định nghiệp vụ cần phê duyệt (NEEDS BUSINESS DECISION)

| Mã | Chủ đề | Hiện trạng trong code | Phương án đề xuất |
| --- | --- | --- | --- |
| `D09-01` | Chỉnh sửa đề `PUBLISHED` & câu hỏi dùng chung (QST-06, QST-07) | Cho phép sửa trực tiếp `Assessment`, `AssessmentQuestion`, `Question` kể cả khi đã xuất bản, có phiên đang thi hoặc có `AssessmentAttempt` lịch sử (hiển thị cảnh báo UI). Chưa triển khai `AssessmentVersion` (`D08-02`). | Giữ nguyên cho phép sửa kèm cảnh báo UI cho đến khi triển khai giai đoạn Assessment Versioning (`D08-02`), **hoặc** phê duyệt khóa chỉnh sửa nội dung/điểm số khi đã có `AssessmentAttempt` / phiên đang mở. |
| `D09-02` | Phạm vi `quiz_assignment` theo `OrgUnit` (QST-02, QST-13) | `AssessmentsController` chỉ kiểm tra quyền `quiz_assignment:view/create/delete` toàn cục, chưa giới hạn `OrgUnit` quản lý của người giao bài như `result-scope.ts` (FL-08). | Giữ quyền `quiz_assignment` toàn cục cho bộ phận đào tạo, **hoặc** giới hạn theo cây `OrgUnit` quản lý tương tự `result-scope.ts` / `course_assignment`. |
| `D09-03` | Xác định trùng lặp khi nhập CSV (QST-09, QST-11) | `QuestionImportService.analyze` phát hiện trùng hoàn toàn theo `normalizePrompt(prompt)` (không phân biệt `options`/`correctIndices`), không tạo bản ghi mới nếu `skipDuplicates !== false`. Không có khóa idempotency theo request trên schema. | Giữ quy tắc so trùng theo `normalizePrompt(prompt)` (phù hợp ngân hàng câu hỏi hiện hành), **hoặc** đổi sang khóa kết hợp `(type, normalizePrompt, options, correctIndices)` + thêm cột idempotency key ở migration sau. |

---

## 3. Các bảng chuẩn hóa (Canonical Reference Tables)

### 3.1 Phân quyền Đề kiểm tra & Ngân hàng câu hỏi (`QST-02`)
| Thao tác | Endpoint | Quyền bắt buộc | Phạm vi |
| --- | --- | --- | --- |
| Xem danh sách / chi tiết đề | `GET /admin/assessments`, `GET /admin/assessments/:id` | `quiz:view` | `default-academic` (`academicAssessment`) |
| Tạo / sửa / xuất bản / gắn câu / gắn khóa | `POST/PATCH /admin/assessments*`, `PUT :id/questions`, `POST/DELETE :id/course-links*` | `quiz:create` / `quiz:update` | `default-academic` |
| Xóa đề | `DELETE /admin/assessments/:id` | `quiz:delete` | `default-academic`, chặn nếu có attempt hoặc timer còn hạn |
| Xem / tạo / sửa / xóa ngân hàng câu | `GET/POST/PATCH/DELETE /admin/questions*` | `quiz:view` / `create` / `update` / `delete` | Dùng chung |
| Preview & Commit CSV/XLSX | `POST /admin/questions/import/(preview\|commit)*` | `quiz:create` (re-check trong `commitRows`) | Dùng chung |
| Trạng thái & sinh câu AI | `GET /admin/questions/ai-status`, `POST /admin/questions/ai-generate` | `quiz:view` / `quiz:create` (re-check trong `mutate`) | Dùng chung |
| Xem / tạo / xóa giao bài | `GET/POST/DELETE /admin/assessments/:id/assignments*`, `GET assignment-options` | `quiz_assignment:view/create/delete` | `default-academic` (`D09-02`) |
| Xem kết quả & cấp thêm lượt | `GET :id/attempts`, `POST :id/attempt-grants` | `quiz:view/update` + `resultScope` (`OrgUnit` tree) | `default-academic` + `OrgUnit` (FL-08) |

### 3.2 Vòng đời Đề kiểm tra & Thay đổi hợp lệ (`QST-03`, `QST-05`)
- **Trạng thái:** `DRAFT`, `PUBLISHED`, `ARCHIVED` (`CourseStatus`).
- **Tạo mới (`DRAFT`):** cho phép 0 câu hỏi; nếu `timeLimitEnabled=true` bắt buộc `timeLimitMinutes >= 1`.
- **Xuất bản (`PUBLISHED`):** bắt buộc `questionCount >= 1`; nếu `graded=true` bắt buộc `totalPoints >= passScore`; nếu `timeLimitEnabled=true` bắt buộc `timeLimitMinutes >= 1`.
- **Xóa đề:** `409 Conflict` nếu `AssessmentAttempt > 0` hoặc có `AssessmentTimer` với `expiresAt > now`.
- **4 chế độ `AnswerRevealRule`:** `ALWAYS`, `AFTER_PASS`, `AFTER_PERFECT` (raw `Decimal`: `maxScore > 0 && score == maxScore`), `NEVER`.

### 3.3 Chuẩn hóa Câu hỏi & Chấm điểm (`QST-04`, `QST-05`)
- `SINGLE_CHOICE`: 2–20 options không rỗng, phân biệt sau `normalizePrompt`, đúng 1 chỉ số hợp lệ.
- `MULTIPLE_CHOICE`: 2–20 options không rỗng, phân biệt sau `normalizePrompt`, ít nhất 2 chỉ số hợp lệ, không trùng lặp.
- `BOOLEAN`: đúng 2 options không rỗng, phân biệt sau `normalizePrompt`, đúng 1 chỉ số hợp lệ (`0` hoặc `1`).
- `passScore` tính theo **điểm thô** (`0..1000000`), không chuyển đổi đơn vị.

### 3.4 Định dạng CSV/XLSX & Quy tắc trùng (`QST-08`, `QST-09`)
- Hỗ trợ `.csv`, `.txt` (UTF-8 strict, có hoặc không BOM, CRLF/LF, dấu `,` hoặc `;`, quoted fields + escaped `""`) và `.xlsx`.
- Giới hạn `10 MB` (`MAX_SPREADSHEET_BYTES`) và tối đa `500` dòng dữ liệu (`MAX_SPREADSHEET_ROWS`).
- Cột bắt buộc: `type`, `prompt`, `correctAnswers` (chấp nhận alias tiếng Việt, tiếng Anh, tiếng Trung phồn thể; từ chối header trùng).
- Ngôn ngữ hợp lệ: `vi`, `en`, `zh-TW` (mặc định `vi` khi bỏ trống; báo lỗi dòng nếu giá trị khác).
- Trùng lặp: so sánh `normalizePrompt(prompt)` với ngân hàng câu hỏi hiện có và các dòng hợp lệ trước đó trong cùng tệp.

### 3.5 Ngữ nghĩa Giao dịch Preview → Commit (`QST-10`, `QST-11`)
- **Preview:** chỉ đọc (`this.db`), không ghi `Question` hoặc `Tag`.
- **Commit:** chạy trong `rbac.mutate` (khóa `TenantConfig 'default' FOR UPDATE`), tái xác thực quyền `quiz:create`, parse và `analyze` lại toàn bộ từ file/CSV gốc (không tin payload preview của client), tự tạo `Tag` thiếu, `createMany` cho tất cả dòng hợp lệ (bỏ qua dòng trùng nếu `skipDuplicates !== false`), **atomic toàn lô hợp lệ** (nếu DB lỗi thì rollback cả lô). Chưa có idempotency key theo request.

### 3.6 Liên kết Khóa học & Giao bài (`QST-12`, `QST-13`, `QST-14`)
- `CourseAssessmentLink`: `PRE_COURSE`, `CHAPTER` (khóa `ONLINE`, `chapterId` thuộc `courseId`), `SESSION` (khóa `OFFLINE`, `sessionId` thuộc `courseId` và `status !== 'CANCELLED'`), `POST_COURSE`. Xóa link không xóa `AssessmentAttempt` hay chứng chỉ đã cấp.
- `AssessmentAssignment`: `GROUP` (`orgUnitIds` active và/hoặc `roleIds`, không nhận `userIds`) hoặc `INDIVIDUAL` (`userIds` active, không nhận `orgUnitIds`/`roleIds`). Nếu có `dueAt` và `assessment.availableFrom`, yêu cầu `dueAt > availableFrom`.

### 3.7 Giới hạn Sửa đề Đã xuất bản & Dữ liệu Lịch sử (`QST-06`, `QST-07`, `QST-16`)
- Hiện chưa có `AssessmentVersion` (`D08-02`): sửa trực tiếp `Question`, `AssessmentQuestion` hoặc `Assessment` sẽ tác động ngay tới phiên đang làm và phần xem lại sau này. UI đã hiển thị cảnh báo không khóa cho tác giả; giải pháp triệt để thuộc giai đoạn triển khai riêng `D08-02`.

### 3.8 Tạo câu hỏi bằng AI (`QST-15`)
- Gọi OpenRouter (`OPENROUTER_API_KEY` giữ trên server, `AbortSignal.timeout(90000)`), ghi `AiUsageLog`, kiểm tra schema DTO + `validateQuestion` + chống trùng prompt trong batch, rồi mới lưu trực tiếp vào `Question` trong `rbac.mutate` sau khi tái kiểm tra `quiz:create`. Không lộ API key hay raw body khi lỗi (`429` / `502` / `504`).

---

## 4. Kết quả kiểm chứng

- **Node / pnpm:** `v24.24.0` (khớp `.nvmrc` = `24`), `pnpm 10.28.2`.
- **Backend build & typecheck:** `pnpm --filter lets-learn build` & `tsc --noEmit` — **PASS**.
- **Frontend lint, typecheck & build:** `pnpm --filter lets-learn-web-frontend lint` (0 errors, 2 pre-existing warnings), `tsc --noEmit`, `pnpm --filter lets-learn-web-frontend build` — **PASS**.
- **PostgreSQL isolated (`fl08pg:55438`, temporary schema):**
  - `node backend/test/assessment-fl09.verify.cjs` (12 nhóm kịch bản, bao gồm mock AI provider và preset 08:00) — **PASS**.
  - `node backend/test/assessment-exam-rules.verify.cjs` — **PASS** (đang/đã xác nhận hồi quy FL-08).
  - `node backend/test/assessment-attempt-grants.verify.cjs` — **PASS** (đang/đã xác nhận hồi quy FL-08).
- **Chưa kiểm chứng:** kiểm thử trình duyệt tương tác trực tiếp (Chromium/Playwright) trên `/admin/assessments` và `/admin/assessments/import` sau các chỉnh sửa UI FL-09.
