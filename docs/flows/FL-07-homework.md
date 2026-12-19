# FL-07 — Giao, nộp, chấm, mở lại bài tập

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**COMPLETED — READY FOR MERGE** · [Bằng chứng kiểm tra](../FL-07-AUDIT-AND-IMPLEMENTATION-PLAN.md)

Nhập FL-06 trước FL-07. Triển khai đồng bộ backend, frontend và client ngoài repo vì cả bốn thao tác bắt buộc gửi revision đang xem. Client cũ thiếu revision nhận 400. Giao diện hiện gọi review và grant-attempts, chưa có nơi gọi reopen hoặc extend-deadline.

**Hồi quy P07-02 và P07-06**

- [ ] Mở cùng bài ở hai tab, thay đổi revision rồi gửi từ tab cũ. Kiểm tra 409, thông báo, tải lại danh sách và không tự gửi lại. Theo dõi đúng ID dù đổi thứ tự. Giữ nháp nếu vẫn cùng lượt, bỏ nháp khi đổi lượt và đóng ngăn nếu bài ra khỏi trang lọc.
- [ ] Mô phỏng mất ACK sau callback khi DB chưa thấy bản ghi. Giữ tệp bài nộp và tệp đính kèm khi chưa rõ kết quả commit, đối soát tệp dư theo FL-18. Nếu mất biên nhận, kiểm tra lịch sử trước khi nộp lại vì có thể phát sinh lượt mới.
- [ ] Cho attempt của bài khác, attachment hoặc MediaAsset dùng chung driver/key. Kiểm tra xóa bù và purge giữ tệp khi còn tham chiếu hoặc truy vấn lỗi. Sau lỗi storage, tạo tham chiếu trước lần thử tiếp theo và kiểm tra worker dừng xóa. B2 thật chưa kiểm chứng.

**Màn hình** [S-31](../PROJECT_OVERVIEW.md#s-31), [S-11](../PROJECT_OVERVIEW.md#s-11), [S-16](../PROJECT_OVERVIEW.md#s-16). **Phát hiện** [B-023](../BUGS.md#b-023), [B-024](../BUGS.md#b-024).

## Điều kiện và kết quả

- **Đầu vào** Bài tập thuộc khóa, learner đủ điều kiện, người chấm trong scope.
- **Đầu ra** Attempt nộp lưu cùng trạng thái, review có audit và tiến độ đối soát.

```mermaid
sequenceDiagram
  actor G as Người ra đề hoặc chấm
  actor U as Học viên
  participant A as Homework API
  participant D as PostgreSQL
  participant F as Media storage
  G->>A: Tạo hoặc công bố bài tập
  A->>D: Lưu HomeworkAssignment
  U->>A: Nộp tệp
  A->>D: Kiểm deadline, scope và điều kiện
  alt Đủ điều kiện
    A->>F: Lưu tệp
    A->>D: Ghi submission và attempt
    A-->>U: Biên nhận hoặc lỗi lưu
    G->>A: Review hoặc mở lại
    A->>D: Sửa trạng thái, audit và đối soát
  else Thiếu điều kiện
    A-->>U: Lỗi nộp bài
  end
```

## Các bước và nhánh lỗi

| Bước | Xử lý | Nhánh lỗi và việc cần đối soát | Bằng chứng |
| --- | --- | --- | --- |
| 1 | Tạo bài, xác thực lịch, lesson và graders | Lịch sai hoặc lesson không thuộc khóa bị chặn. | `backend/src/homework/homework.service.ts:2106` |
| 2 | Kiểm tra hạn/điều kiện, lưu tệp và nhận attempt | Rà tệp không đúng hoặc lỗi lưu và quá hạn. | `backend/src/homework/homework.service.ts:349` |
| 3 | Review, cập nhật trạng thái, thông báo, đối soát | Phạm vi người chấm và trạng thái hiện tại được kiểm tra. | `backend/src/homework/homework.service.ts:1398` |
| 4 | Mở lại, kiểm quyền và làm mới điều kiện | Kiểm thử nhiều chuyển tiếp cạnh tranh và dữ liệu cũ. | `backend/src/homework/homework.service.ts:1543` |

**Dữ liệu biên** Draft, không có bài, deadline, tệp lỗi, RETURNED/FAILED, extension, retry purge.

## Hành vi trên worktree

PATCH homeworkEnabled trên settings legacy đổi trạng thái bài mặc định. Cờ ở khóa tổng hợp các bài PUBLISHED. PATCH bỏ field giữ trạng thái bài mặc định. Lịch sử nộp còn sau khi lưu trữ bài. [B-023](../BUGS.md#b-023), [B-024](../BUGS.md#b-024).

## Trạng thái tải ở màn học viên

Học viên mở bài tập từ bài học hoặc trung tâm bài kiểm tra. Nút gửi khóa ngay, hiển thị tiến độ tệp thật khi trình duyệt cung cấp tổng dung lượng. Mỗi tệp tải xuống có trạng thái riêng. Xem PDF báo lỗi và cho tải lại, đồng thời giải phóng URL khi đóng bản xem hoặc rời màn hình.

## Trạng thái tải ở màn hình quản trị

Yêu cầu tải tệp xuất và quyết định duyệt bài có khóa đồng bộ. Bản xem trước PDF tải qua yêu cầu có thể hủy và có nút thử lại khi lỗi. [Trạng thái tải và lỗi dùng chung ở frontend](../PROJECT_OVERVIEW.md#trạng-thái-tải-và-lỗi-dùng-chung-ở-frontend).

[`HomeworkSettingsStudio`](../../frontend/components/admin/courses/builder/homework/HomeworkSettingsStudio.tsx) chọn bài để sửa, còn [`useHomeworkAssignmentEditor`](../../frontend/components/admin/courses/builder/homework/useHomeworkAssignmentEditor.ts) giữ khóa lưu, lưu trữ và upload tệp. [`useCourseHomework`](../../frontend/components/courses/homework/useCourseHomework.ts) dùng dữ liệu truyền từ bài học hoặc tự tải với AbortSignal ở chế độ độc lập. [Phần soạn bài](../../frontend/components/courses/homework/HomeworkSubmissionComposer.tsx) hiển thị tiến độ thật, còn [lịch sử nộp](../../frontend/components/courses/homework/HomeworkSubmissionHistory.tsx) hiển thị trạng thái tải tệp và xem trước PDF.

## Phase 2.5 · Bố cục mobile và nhãn dùng chung

Bố cục mobile từng ảnh hưởng cả desktop. Thử các bước dưới đây ở 767px. Tại 768px và 1280px, so sánh bố cục và thao tác với e6a2505. Trên cả hai phiên bản, kiểm tra [nhãn](../../DESIGN.md) đậm vừa, không bị cắt hoặc lẫn với mô tả. Từ 48rem giữ bố cục cũ.

Từ /dashboard/assessments chọn Bài tập. Trên mobile, chạm tên trạng thái để mở bảng lọc và Áp dụng. Chạm hàng để mở chi tiết bài tập, giữ lý do khóa và ghi chú trả bài.

## Checklist QA

- [ ] Kiểm tra liên kết tab=homework kèm assignmentId, bài chưa mở, bài bị trả lại và xem bài đã nộp. Đóng bộ lọc chưa áp dụng giữ danh sách cũ.

- [ ] **B10** — Mở `CourseHomeworkPanel` ở chế độ độc lập trên mạng chậm rồi đổi khóa học hoặc rời màn hình. Trước đây lần đọc được khởi động qua timer 0 ms. Giờ vòng đời đọc khởi động trực tiếp và dọn yêu cầu đang chạy qua AbortSignal. Kiểm tra trong Network rằng yêu cầu cũ bị hủy và phản hồi trễ không cập nhật màn hình mới.

- [ ] Bấm đúp nút xuất, đổi bài đang xem và mô phỏng lỗi tải PDF.

- [ ] Bấm gửi hai lần, kiểm tra một yêu cầu tải lên. Trì hoãn hai lượt tải tệp khác nhau. Mở, đóng và mở lại PDF. Giả lập lỗi tải PDF, kiểm tra nút thử lại.

- [ ] Trong bài học có nhiều bài tập, nộp một bài rồi kiểm tra dữ liệu của cả chương cập nhật từ cùng một phản hồi. Mở riêng bảng bài tập từ nơi khác để kiểm tra bảng vẫn tự tải và hủy yêu cầu đọc khi bị tháo khỏi trang.

- [ ] **Tải tệp bài tập** — Tải tệp từ mục bài nộp và xác nhận tên tệp giữ nguyên. Helper thu hồi URL sau khi kích hoạt lượt tải. Helper gửi bài nhận callback tiến độ tùy chọn và chỉ báo phần trăm khi có tổng số byte.

- [ ] **Happy path** — Tạo và publish, nộp, approve qua khóa.
- [ ] **Validation** — Nộp rỗng/sai loại/quá dung lượng.
- [ ] **Mất mạng hoặc timeout** — Timeout giữa lưu tệp và DB.
- [ ] **Phân quyền** — Người chấm/learner sai scope với fixture kiểm thử.
- [ ] **Thao tác lặp** — Nộp trùng và review đồng thời.
- [ ] **Dữ liệu cũ hoặc rỗng** — Bài archive, attempt cũ hoặc không có bài.
- [ ] **Ca đặc thù** — Bài bị trả khóa lại chương và thử nộp lại.
- [ ] **Ca đặc thù** — Kiểm tra CSV/tệp bulk theo scope và không còn tệp orphan.

### Ca hồi quy đã chạy trên worktree

- [x] **PASS** · B-023/B-024 · Jest homework.e2e-spec.ts kiểm legacy toggle, lịch sử và chứng chỉ sau khi bỏ gate.

## Giao diện Phase 3

Trong trang bài học, nhãn điều kiện dùng chữ đậm vừa, giữ nguyên cách viết của bản dịch. Kiểm tra bài bắt buộc đã nộp và bị trả lại. Đối chiếu trạng thái khóa chương sau với kết quả API.

## Hồi quy liên quan [FL-06](FL-06-lesson.md)

Trước sửa, GET danh sách và tải tệp theo ID có thể trả đề khi chưa mở chương. Kiểm tra khóa PUBLISHED, điều kiện chương và lịch trước khi trả đề hoặc tệp. Hồi quy bằng bài bắt buộc chưa nộp ở chương trước, sau đó SUBMITTED rồi RETURNED. Giữ lịch sử bài đã nộp.

## Phạm vi và cấp lượt cho bài bị trả

Xem [bảng quyền, trạng thái, thời hạn và kiểm thử](../FL-07-AUDIT-AND-IMPLEMENTATION-PLAN.md). Từ quản trị khóa → Bài tập → danh sách bài nộp, mở bài RETURNED có giới hạn. Người có quyền chấm bài này và quản đơn vị hiện tại của học viên (hoặc tổ tiên) được nhập số lượt và lý do. Chỉ System Admin có phạm vi toàn cục. Không quản đơn vị thì không được truy cập dữ liệu bài nộp, kể cả khi được gán chấm.

POST `/admin/courses/:id/homework/submissions/:submissionId/grant-attempts` nhận `revision`, `additionalAttempts` nguyên 1–500 và `reason` có nội dung tối đa 1.000 ký tự. Dùng revision từ báo cáo cho cả review, reopen, extend-deadline. Thiếu dữ liệu trả 400, thiếu quyền 403, sai đối tượng 404, xung đột phiên bản hoặc trạng thái 409. Tải lại trước khi quyết định tiếp. Cấp lượt giữ RETURNED và hạn cũ, tăng tổng lượt và ghi HOMEWORK.ATTEMPTS_GRANTED. Hết hạn vẫn cần gia hạn riêng.

### QA hồi quy

- [ ] Gỡ đơn vị cuối khi đang xem, thử chấm, cấp lượt, tải tệp, CSV và ZIP. Không được thấy dữ liệu ngoài phạm vi.
- [ ] Giữ hai cửa sổ ở cùng revision. Chấm hai lần hoặc cấp lượt đồng thời chỉ ghi một kết quả. Lý do trắng bị chặn, lỗi giữ nội dung đã nhập.
- [ ] Trả lượt cuối không tự cấp lượt. Cấp lượt rồi xem lại phản hồi, tệp và hạn cũ. Nộp thành công mới chuyển SUBMITTED.

## Cập nhật Wave 4 (Tách dựng dòng CSV & đọc chuỗi ID)

- **Phạm vi cấu trúc:** Tách dựng mảng 10 cột CSV xuất bài nộp (`projectHomeworkSubmissionCsvRows`, `HOMEWORK_SUBMISSION_CSV_HEADERS`) từ `backend/src/homework/homework.service.ts` sang module thuần `backend/src/homework/submission-csv-rows.ts`, và hợp nhất hàm đọc mảng chuỗi ID (`readStringIds`) sang `backend/src/common/string-ids.ts` dùng chung với `LearnerWorkService`.
- **Hành vi được bảo toàn:** Giữ nguyên phân quyền `legacy-default` và `OrgUnit`, đọc tuần tự từng trang 100 dòng, 10 tiêu đề cột tiếng Anh cố định, định dạng `Date` ISO / trường tùy chọn, ghi `AuditLog` (`HOMEWORK.SUBMISSIONS_EXPORTED`) trước bước escape `csvCell`, UTF-8 BOM và `\r\n`. Xem [Báo cáo Wave 4](../refactoring/wave-4.md).
- [ ] Đổi lịch hoặc khóa lại chương khi tải lên. Không tạo lượt, dọn tệp chưa tham chiếu. Lưu trữ bài giữ lịch sử cá nhân và ẩn đề.
- [ ] Kiểm tra ở 390, 767 và 768 px, đổi tài khoản, xem PDF và gửi lại khi mạng lỗi.

## Cập nhật Gate 3 (M10)

- **Idempotency khi nộp bài (`HomeworkService.submit`):** `POST /courses/:id/homework/assignments/:assignmentId/submissions` nhận `Idempotency-Key` (từ `useHomeworkItem.ts`) gắn theo `(HOMEWORK_SUBMIT, userId, assignmentId, payloadHash)`. Gửi lặp khi mất ACK trả lại kết quả gốc không tạo lượt hay tệp trùng; dùng lại khóa với payload khác trả `409 Conflict`.
- **UI Mở lại & Gia hạn (`HomeworkReviewDrawer.tsx`):** Bổ sung form Mở lại bài đã `APPROVED`/`FAILED` (`POST .../reopen` kèm hạn tương lai, lý do và cấp thêm lượt nếu đã hết hạn mức) và Gia hạn bài đang `RETURNED` (`POST .../extend-deadline` kèm hạn tương lai và lý do) với khóa `revision` và xử lý `409`.
- **Hồi quy (`gate3-learning-data-integrity.e2e-spec.ts`, `homework.e2e-spec.ts`):** PASS replay cùng khóa, `409` khi lệch payload, `reopen`, `extend-deadline` và `409` stale revision, cùng toàn bộ 5/5 ca `homework.e2e-spec.ts` trên PostgreSQL 16 (`lms-gate3-pg:55439`).

## Tái cấu trúc Release B · Wave B4 — Tách chính sách duyệt, lưu giữ tệp và kiểm tra nộp bài (`HomeworkService`)

- **Phạm vi cấu trúc:** Tách các trách nhiệm thuần và truy vấn chỉ đọc từ `backend/src/homework/homework.service.ts` (`2.806 → 2.576` LOC) sang [`homework-review-policy.ts`](../../backend/src/homework/homework-review-policy.ts) (`111` LOC), [`homework-file-retention.ts`](../../backend/src/homework/homework-file-retention.ts) (`141` LOC) và [`homework-submission-validator.ts`](../../backend/src/homework/homework-submission-validator.ts) (`163` LOC), kèm unit test `homework-review-policy.spec.ts` (`116` LOC) và `homework-file-retention.spec.ts` (`79` LOC).
- **Hành vi được bảo toàn:** Giữ nguyên toàn bộ `7` giao dịch `$transaction` tại `HomeworkService`, `Idempotency-Key` (`HOMEWORK_SUBMIT`) chống trùng và `409` khi đổi payload, kiểm soát `revision`, phạm vi `OrgUnit` của người chấm, bảo vệ `COMMIT_OUTCOME_UNCERTAIN` khi dọn tệp sau commit, và đồng bộ hoàn thành khóa / cấp chứng chỉ. Đã khắc phục khoảng trống chuyển tiếp header `idempotency-key` tại BFF (`frontend/app/api/bff/[...path]/route.ts`, `FORWARDED_REQUEST_HEADERS`) và kiểm chứng hồi quy live qua BFF (cùng khóa + cùng payload trả lại kết quả gốc giữ nguyên quota lượt nộp, cùng khóa + khác payload trả `409`, cô lập khóa theo tài khoản, giữ nguyên chặn `401`/`403` CSRF; xem [`OPEN-RISKS.md`](../refactoring/release-b/OPEN-RISKS.md)). Xem [Báo cáo Wave B3–B4](../refactoring/release-b/wave-B3-B4.md) · [Tổng quan](../PROJECT_OVERVIEW.md).
