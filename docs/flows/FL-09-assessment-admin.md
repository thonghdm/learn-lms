# FL-09 — Soạn đề, ngân hàng câu hỏi và import

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**Màn hình** [S-33](../PROJECT_OVERVIEW.md#s-33), [S-34](../PROJECT_OVERVIEW.md#s-34), [S-31](../PROJECT_OVERVIEW.md#s-31). **Phát hiện** [Báo cáo kiểm toán FL-09](../FL-09-AUDIT-AND-IMPLEMENTATION-PLAN.md).

## Điều kiện và kết quả

- **Đầu vào** Actor có quyền assessment/question, có khóa/session khi cần liên kết.
- **Đầu ra** Đề, câu và link/assignment được lưu, import chỉ commit dòng đủ điều kiện.

```mermaid
flowchart TD
  A["Bắt đầu"] --> B["Kiểm tra điều kiện"]
  B --> C{"Điều kiện phù hợp?"}
  C -->|Có| D["Thực hiện các bước ghi bên dưới"]
  S1["Lọc đề, mở chỉnh sửa và thao tác lịch sử"]
  S2["Preview CSV multipart/text và commit"]
  S3["Gắn đề với khóa và thao tác giao bài"]
  S4["Sinh câu qua AI khi dùng tính năng"]
  C -->|Có| S1
  C -->|Không| E["Trả trạng thái lỗi hoặc rỗng"]
  S1 --> S2
  S2 --> S3
  S3 --> S4
  S4 --> F["Hiển thị hoặc lưu kết quả"]
```

## Các bước và nhánh lỗi

| Bước | Xử lý | Nhánh lỗi và việc cần đối soát | Bằng chứng |
| --- | --- | --- | --- |
| 1 | Lọc đề, mở chỉnh sửa và thao tác lịch sử | Hiện lỗi và trạng thái rỗng. | `frontend/components/admin/assessments/AssessmentsTab.tsx:75` |
| 2 | Preview CSV multipart/text và commit | Kiểm tra size, dòng lỗi và trùng khi commit lại. | `backend/src/admin/assessments/questions.controller.ts:76` |
| 3 | Gắn đề với khóa và thao tác giao bài | Đối tượng và liên kết phải đi qua validation/scope. | `backend/src/admin/assessments/assessments.controller.ts:85` |
| 4 | Sinh câu qua AI khi dùng tính năng | Lỗi cấu hình hoặc phản hồi provider cần hiện tới người dùng. | `backend/src/admin/assessments/questions.controller.ts:109` |

**Dữ liệu biên** CSV BOM/header rỗng, đề có attempt, nhiều buổi cùng khóa.

## Trạng thái tải ở màn hình quản trị

Bảng giữ dữ liệu khi đổi bộ lọc. Nhập câu hỏi khóa thao tác đang chạy và báo kết quả chưa xác định khi yêu cầu ghi hết thời gian hoặc mất kết nối. [Trạng thái tải và lỗi dùng chung ở frontend](../PROJECT_OVERVIEW.md#trạng-thái-tải-và-lỗi-dùng-chung-ở-frontend).

## Checklist QA

- [ ] Đổi bộ lọc liên tiếp, bấm đúp nút nhập và mô phỏng mất kết nối trong lúc ghi.

- [ ] **Mốc mở bài kiểm tra** — So sánh giá trị tự điền cho ngày mai và thứ Hai kế tiếp với giờ địa phương. Cả hai mốc vẫn đặt lúc 08:00.

- [ ] **Happy path** — Tạo đề, import rồi gắn lesson/session.
- [ ] **Validation** — CSV rỗng/sai delimiter/quá dung lượng.
- [ ] **Mất mạng hoặc timeout** — Timeout preview/commit và AI.
- [ ] **Phân quyền** — Actor chỉ view thử ghi.
- [ ] **Thao tác lặp** — Commit cùng CSV hai lần.
- [ ] **Dữ liệu cũ hoặc rỗng** — Xóa đề đang có attempt/không có câu.
- [ ] **Ca đặc thù** — Kiểm relink/unlink và câu hỏi chưa chỉnh format.


## Hành vi sau kiểm toán FL-09

- **Cô lập workspace:** `list`, `detail`, `requireAssessment` và `remove` lọc theo `academicAssessment` (`default-academic`), trả `404` cho bài kiểm tra thuộc khóa học tổ chức riêng.
- **Xuất bản, bảo vệ đề đã dùng (`D09-01`) & xóa an toàn:** Không cho phép `PUBLISHED` khi 0 câu hỏi, `graded=true` mà `totalPoints < passScore`, hoặc `timeLimitEnabled=true` thiếu `timeLimitMinutes >= 1`. Chặn `409 Conflict` mọi thay đổi trọng yếu (câu hỏi, đáp án, điểm, `passScore`, `graded`, `timeLimitEnabled`, `timeLimitMinutes`, sửa/xóa cưỡng bức `Question` dùng chung) và xóa đề khi bất kỳ đề liên quan có `AssessmentAttempt` hoặc `AssessmentTimer` còn hạn (dùng khóa advisory `assessment-structure` đồng bộ với `startAssessment`/`submitAssessment`). Vẫn cho sửa metadata vô hại; phiên untimed đang mở chưa thể phát hiện trước khi nộp.
- **Giao bài theo phạm vi `OrgUnit` (`D09-02`):** Chỉ `Role.isSystemAdmin` thao tác toàn cục (bao gồm giao theo `Role`). Actor khác cần quyền `quiz_assignment` và cây `OrgUnit` quản lý khác rỗng, tái kiểm tra sau khóa giao dịch; chặn giao/xem/xóa ngoài cây đơn vị quản lý hoặc giao theo `Role` (`403`).
- **CSV/XLSX & AI (`D09-03`):** Từ chối CSV sai UTF-8 (`400`), từ chối tiêu đề cột trùng (`400`), báo lỗi dòng khi ngôn ngữ ngoài `vi`/`en`/`zh-TW`; giữ kiểm trùng theo `normalizePrompt(prompt)` và `skipDuplicates` (không có idempotency key cấp request); `commitRows` và `ai-generate` tái kiểm tra `quiz:create` trong transaction; `GET /admin/questions/ai-status` dùng quyền `quiz:view`; `AiJsonService` tách `429` và `504`.
- **Liên kết & giao bài:** Chặn gắn `OfflineSession` đã `CANCELLED`; `AssessmentAssignment` yêu cầu `dueAt > availableFrom` và `OrgUnit`/`User` đang `active`.
- **Giao diện:** Hủy request preview cũ bằng `AbortController`, hiển thị cảnh báo kết quả chưa xác định khi mất mạng lúc commit, và cảnh báo không khóa khi sửa đề `PUBLISHED` hoặc câu hỏi dùng chung.

## Giao diện Phase 4B

Chuyển toàn bộ `/admin/assessments` và `/admin/assessments/import` sang Brand v2 (`data-brand="v2"`), bỏ `admin-console-theme`, chuẩn hóa `QuestionTypeBadge` và drawer bài kiểm tra theo token semantic.

- [ ] Kiểm tra Light/Dark, drawer, bảng và import câu hỏi trên trình duyệt ở desktop và mobile (chưa kiểm chứng).

## Cập nhật Gate 3 (M11 & M12)

- **Xuất bản phiên bản đề (`AssessmentsService` / `QuestionsService`):** Khi sửa cấu hình chấm/thời gian/tiêu đề/quy tắc hiển thị đáp án của đề `PUBLISHED`, thay danh sách câu (`replaceQuestions`) hoặc sửa/xóa cưỡng bức `Question` liên kết đề `PUBLISHED`, hệ thống tạo `AssessmentVersion` mới nguyên tử dưới khóa `assessment-structure` mà không làm thay đổi phiên đang chạy hay lịch sử `AssessmentAttempt`. Vẫn chặn `409` khi xóa đề còn attempt/timer (`TIMED` hoặc `UNTIMED` đang mở).
- **Idempotency nhập câu hỏi thủ công (`M12`):** `POST /admin/questions/import/commit` và `commit-file` hỗ trợ `Idempotency-Key` (`QUESTION_IMPORT_COMMIT`, gắn `actorId` + `payloadHash`), trả kết quả gốc khi lặp và `409 Conflict` khi đổi payload kể cả với `skipDuplicates=false`. `QuestionImportClient.tsx` tự sinh và giữ khóa cho đến khi commit thành công hoặc đổi dữ liệu đầu vào; `frontend/app/api/bff/[...path]/route.ts` đã chuyển tiếp `idempotency-key` trong `FORWARDED_REQUEST_HEADERS` và được kiểm chứng hồi quy live qua BFF cho cả `commit` và `commit-file` (không tạo dòng câu hỏi trùng, `409` khi đổi payload, giữ nguyên `401`/`403`). (AI giữ nguyên ngoài phạm vi Gate 3.)