# FL-08 — Làm bài kiểm tra và cấp thêm lượt

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow) · [Báo cáo kiểm toán FL-08](../FL-08-AUDIT-AND-IMPLEMENTATION-PLAN.md) · [Thiết kế Versioning (D08-02)](../superpowers/specs/2026-12-15-assessment-versioning-design.md)

**Màn hình** [S-16](../PROJECT_OVERVIEW.md#s-16), [S-17](../PROJECT_OVERVIEW.md#s-17), [S-33](../PROJECT_OVERVIEW.md#s-33). **Phát hiện** [B-004](../BUGS.md#b-004).

## Điều kiện và kết quả

- **Đầu vào** Assessment có câu và learner có quyền theo link/giao bài/quy tắc.
- **Đầu ra** Attempt và điểm được lưu, quota phản ánh lượt cấp thêm và phiên hết hạn, review theo policy.

```mermaid
sequenceDiagram
  actor U as Học viên
  participant W as AssessmentTakerView
  participant A as Learner API
  participant D as PostgreSQL
  U->>W: Mở bài kiểm tra
  W->>A: Lấy đề và điều kiện
  A->>D: Đọc quyền, lần làm và cấu hình
  A-->>W: Lobby và trạng thái
  opt Đề có giới hạn thời gian
    U->>W: Bắt đầu
    W->>A: POST start
    A->>D: Khóa và tạo hoặc đọc phiên
    A-->>W: Câu hỏi, sessionId, hạn theo đồng hồ server
  end
  W->>W: Hiển thị thời gian và lưu nháp theo phiên
  W->>A: Nộp answers và sessionId nếu đề timed
  alt Quyền, thời hạn và quota hợp lệ
    A->>D: Chấm và lưu attempt một lần theo mã phiên
    A-->>W: Trả điểm và phần đáp án được phép
  else Thiếu điều kiện
    A-->>W: Trả lỗi và giữ trạng thái theo UI
  end
```

## Các bước và nhánh lỗi

| Bước | Xử lý | Nhánh lỗi và việc cần đối soát | Bằng chứng |
| --- | --- | --- | --- |
| 1 | Trả đề và trạng thái lượt làm | Kiểm tra khóa, cửa sổ thời gian và không gửi đáp án chưa được phép. | `backend/src/learner/learner-work.service.ts:525` |
| 2 | Mở lobby, nháp, timer và nộp | Ghi nháp và điều hướng lại có xử lý client. | `frontend/components/learner/assessment/useExamSession.ts` |
| 3 | Kiểm điều kiện, chấm và ghi attempt | Kiểm quota, tranh chấp đồng thời và lỗi validation. | `backend/src/learner/learner-work.service.ts:737` |
| 4 | Quản trị cấp thêm lượt, giữ lịch sử | Guard và policy của attempt grant quyết định kết quả. | `backend/src/admin/assessments/assessments.controller.ts:122` |
| 5 | Xem lại attempt theo answerRevealRule | Sai learner hoặc attempt không tồn tại bị từ chối. | `backend/src/learner/learner-work.service.ts:652` |

**Dữ liệu biên** Không có câu, hết hạn phiên, hết lượt, nhiều đáp án và cấp thêm.

## Hành vi trên worktree

Đề timed dùng POST /start để nhận câu hỏi, sessionId và mốc server (`expiresAt = min(startedAt + timeLimit, dueAt)`). Hai lần start trả chung phiên khi còn hạn. Submit mang sessionId, sau hạn trả 403. Mã phiên đã chấm trả attempt cũ. Lượt hết hạn tính vào quota khi đề giới hạn lượt. Khi hết giờ, giao diện kết thúc phiên và nạp lại lobby; với đề không giới hạn giờ (D08-05), hết hạn `dueAt` đưa học viên về lobby, giữ nguyên nháp trong `localStorage`, không tự động gửi `POST /submit`. Áp dụng 4 chế độ tiết lộ đáp án (`ALWAYS`, `AFTER_PASS`, `AFTER_PERFECT` theo điểm thô `maxScore > 0 && score == maxScore`, `NEVER`). Kết quả, báo cáo, xuất CSV và cấp thêm lượt của quản trị viên bị giới hạn theo cây `OrgUnit` quản lý (`result-scope.ts`) và tái xác thực sau khi lấy khóa giao dịch. [B-004](../BUGS.md#b-004).

## Trạng thái tải ở màn học viên

Trung tâm bài kiểm tra giữ dữ liệu của tab trong lúc tải lại bộ lọc. Khi học viên bắt đầu hoặc thi lại, nút báo đang xử lý. Khi xác nhận nộp, hộp thoại còn mở và lớp chờ khóa thao tác. Bài không giới hạn giờ gặp mất mạng hoặc timeout giữ nguyên câu trả lời và báo kết quả chưa xác định.

[`useExamSession`](../../frontend/components/learner/assessment/useExamSession.ts) quản lý giờ máy chủ, lưu nháp khi dữ liệu thay đổi, khóa bắt đầu/nộp và hủy yêu cầu tải hoặc xem lại. [`ExamRoomDialogs`](../../frontend/components/learner/assessment/ExamRoomDialogs.tsx) dựng hộp thoại xác nhận và lớp chặn toàn màn hình. [`useAssessmentsCenter`](../../frontend/components/learner/assessments-center/useAssessmentsCenter.ts) giữ dữ liệu danh sách khi tải lại, chỉ tải danh sách của tab đang mở và lấy bộ đếm độc lập. [`HomeworkDetailSheet`](../../frontend/components/learner/assessments-center/HomeworkDetailSheet.tsx) hiển thị bài tập được chọn từ danh sách hoặc URL.

## Phase 2.5 · Bố cục mobile và nhãn dùng chung

Bố cục mobile từng ảnh hưởng cả desktop. Thử các bước dưới đây ở 767px. Tại 768px và 1280px, so sánh bố cục và thao tác với e6a2505. Trên cả hai phiên bản, kiểm tra [nhãn](../../DESIGN.md) đậm vừa, không bị cắt hoặc lẫn với mô tả. Từ 48rem giữ bố cục cũ.

Trước đây hai tầng chọn đẩy danh sách xuống và nút Vào làm bài lặp ở mỗi hàng. Trên màn hình dưới lg chỉ hiển thị bộ chọn loại, tìm kiếm và trạng thái, danh sách trạng thái nằm trong Sheet. Hàng mở được dẫn tới /dashboard/assessments/[id], chưa tạo lượt thi.

## Checklist QA

- [ ] Kiểm tra mặc định Chưa làm, hủy, đặt lại, áp dụng, xóa lọc rỗng và trang 1. Thử bằng bàn phím và xác nhận bài chưa mở hoặc quá hạn không có liên kết làm bài.

- [ ] **B3** — Mở bài thi có đồng hồ và giữ nguyên đáp án lẫn trang qua nhiều nhịp. Trước đây mỗi nhịp ghi bản nháp vào localStorage. Giờ đồng hồ vẫn chạy nhưng bản nháp chỉ ghi khi dữ liệu thay đổi, với `updatedAt` tính theo giờ có bù lệch máy chủ tại thời điểm ghi. Theo dõi lượt ghi khi để yên và sau khi đổi đáp án.
- [ ] **B5** — Gõ từ khóa khi mở một tab của trung tâm bài kiểm tra. Trước đây tab ẩn cũng tải theo từ khóa và tab mở từ URL được đặt qua timer. Giờ `useSearchParams` cung cấp đầu vào URL, truy vấn danh sách chỉ áp dụng cho tab đang mở và truy vấn bộ đếm độc lập. Sau lần tải ban đầu, dùng Network kiểm tra chỉ tab mở tải khi đổi từ khóa; mở URL có `assignmentId`, nộp bài và đóng ngăn để kiểm tra mở đúng bài và các bộ đếm cập nhật.
- [ ] **B10** — Mở `AssessmentTakerView` (đổi bài thi hoặc rời màn hình) và `AssessmentsCenterView` (đổi tab/bộ lọc/từ khóa/trang hoặc rời màn hình) trên mạng chậm. Trước đây lần đọc được khởi động qua timer 0 ms. Giờ vòng đời đọc khởi động trực tiếp và dọn yêu cầu đang chạy qua AbortSignal. Kiểm tra trong Network rằng yêu cầu cũ bị hủy và phản hồi trễ không cập nhật màn hình mới.

- [ ] Đổi bộ lọc khi tải chậm, kiểm tra thanh tìm kiếm vẫn dùng được. Bấm nộp hai lần và thử dùng Tab hoặc Escape. Ngắt mạng sau khi gửi bài không giới hạn giờ, kiểm tra đáp án vẫn còn và không có lần gửi lại tự động.

- [ ] **Happy path** — Mở, nộp, xem điểm và cấp thêm.
- [ ] **Validation** — Answers thiếu/sai kiểu/quá dài.
- [ ] **Mất mạng hoặc timeout** — Mất mạng ngay nộp và khôi phục nháp.
- [ ] **Phân quyền** — Learner không được giao bài không xem/nộp.
- [ ] **Thao tác lặp** — Bấm nộp hai lần hoặc hai tab.
- [ ] **Dữ liệu cũ hoặc rỗng** — Thi cũ, grant cũ, đề không câu.
- [ ] **Ca đặc thù** — Kiểm tra time limit server và window trước/sau.
- [ ] **Ca đặc thù** — Kiểm tra 4 chế độ reveal (`ALWAYS`, `AFTER_PASS`, `AFTER_PERFECT` điểm thô, `NEVER`), hạn `dueAt` kể cả khi đã đạt, hết hạn đề untimed không tự nộp và phạm vi `OrgUnit` khi cấp thêm lượt/xem kết quả.

### Ca hồi quy đã chạy trên worktree

- [x] **PASS** · B-004 · Jest `admin-courses.e2e-spec.ts` kiểm thiếu/sai/hết hạn phiên, cấp thêm lượt, không tạo attempt trùng và phạm vi `OrgUnit` + thu hồi quyền khi chờ khóa giao dịch (2/2 ca trên `fl08pg:55438`).
- [x] **PASS** · B-004 · Playwright `fl08-exam.spec.ts` (3/3 ca mock) kiểm khôi phục nháp theo chủ sở hữu cho timed/untimed, hết hạn untimed về lobby không tự nộp, giới hạn đồng hồ theo `dueAt` và giữ nháp khi làm mới token cùng tài khoản.
- [x] **PASS** · `assessment-exam-rules.verify.cjs` (7/7 nhóm) & `assessment-attempt-grants.verify.cjs` (6/6 nhóm) trên `fl08pg:55438`.
- [x] **PASS** · `homework.e2e-spec.ts` kiểm duyệt bài tập đồng thời với thi đạt `POST_COURSE` trên `fl08pg:55438` (đúng 1 chứng chỉ).

## Giao diện Phase 3

Trước đây khi chuyển sang v2, lớp cha khóa scale của nút và bộ chọn số câu bị tắt chuyển động. Rê chuột lên lựa chọn chưa chọn, nhấn rồi rời chuột. Kiểm tra bóng, nhấc 1px và nhấn 0,97 ở chế độ thường. Khi giảm chuyển động vẫn có phản hồi màu. Kiểm tra đáp án và số câu trước và sau khi chọn, không nhấc thẻ câu hỏi.

Khi làm bài và xem lại, bộ chọn 1, 5 hoặc 10 câu mỗi trang và bộ lọc câu hỏi trong `ExamNavigator` dùng `SegmentedControl` hiển thị lựa chọn hiện tại và đưa người học về trang đầu khi đổi số câu. Danh sách số câu chỉ cuộn riêng từ `lg:` (`lg:max-h-64 lg:overflow-y-auto`, tránh scroll-trap trên mobile); thanh điều khiển mobile dùng `z-40` kèm safe-area và `aria-label` rõ cho nút trang trước/sau; các nút giữ `rounded-lg` chuẩn và badge có `dot` theo [FE Sync Checklist](../../DESIGN.md#19-fe-sync-checklist-bắt-buộc-chuẩn-đối-chiếu-từ-dashboard--courses). Đồng hồ cảnh báo bằng màu tĩnh. Kiểm tra chọn đáp án, đánh dấu, đổi 767 → 768 → 767px và hủy hộp thoại nộp bài. Đáp án, cờ và thời gian phải được giữ.

## Hồi quy liên quan [FL-06](FL-06-lesson.md)

Khi đạt bài thi đồng thời với hoàn thành bài học, hai giao dịch có thể cùng bỏ sót điều kiện vừa đạt. Đối soát theo thứ tự ID ghi danh, kiểm tra một chứng chỉ duy nhất và giữ quyền thi từ khóa độc lập.

## Đối chiếu FL-06 ngày 15/12/2026

Khi thi đạt POST_COURSE đồng thời với hoàn thành bài cuối, kiểm tra cả hai kết quả được ghi và chỉ cấp một chứng chỉ nếu đủ điều kiện. Xem [QA bài học](FL-06-lesson.md).

## Cập nhật Gate 3 (M11 · BIZ-06 · BIZ-08)

- **Phiên bản bất biến cho `TIMED` và `UNTIMED`:** `POST /learner/assessments/:id/start` cấp `AssessmentTimer` gắn `mode` (`TIMED` | `UNTIMED`) và `versionId` (`AssessmentVersion`). Phiên đang chạy luôn hiển thị và chấm theo `versionId` đã gắn bằng `Prisma.Decimal(12,4)`, kể cả khi tác giả xuất bản `v2`.
- **Chính sách tiết lộ đáp án (`BIZ-06`):** `getAttemptReview` và kết quả nộp bài áp dụng giao điểm nghiêm ngặt hơn giữa `assessment.answerRevealRule` hiện hành và `version.answerRevealRule` của snapshot (`NEVER > AFTER_PERFECT > AFTER_PASS > ALWAYS`), không làm thay đổi điểm lịch sử.
- **Lượt thi cũ (`BIZ-08`):** Các `AssessmentAttempt` có `versionId = null` giữ nguyên dữ liệu đã lưu và trả `legacyDetailsUnavailable: true`, `revealAnswers: false`, `results: []` (UI ẩn danh sách câu hỏi hiện tại).
- **Hồi quy (`gate3-learning-data-integrity.e2e-spec.ts`, `admin-courses.e2e-spec.ts`):** PASS `G3-01..G3-07` và ca `requires and enforces a server session` trên PostgreSQL 16.

## Cập nhật Wave 4 (Hợp nhất đọc chuỗi ID mục tiêu)

- **Phạm vi cấu trúc:** Hợp nhất hàm lọc mảng chuỗi ID (`readStringIds`) từ `backend/src/learner/learner-work.service.ts` sang module thuần `backend/src/common/string-ids.ts` dùng chung với `HomeworkService`.
- **Hành vi được bảo toàn:** Giữ nguyên logic đối chiếu `userIds`, `roleIds` và tổ tiên `orgUnitIds` trong `LearnerWorkService` (`listAssessments`, `getAssessment`), bảo toàn xử lý mảng rỗng, phần tử không phải chuỗi, giá trị không phải mảng và thứ tự gốc. Xem [Báo cáo Wave 4](../refactoring/wave-4.md).


## Tái cấu trúc Release B · Wave B2D & B2E — Tách biểu mẫu cấu hình, bộ đếm giờ và bản nháp bài kiểm tra

- **Wave B2D (`AssessmentEditDrawer`):** Tách biểu mẫu cài đặt cơ bản từ `frontend/components/admin/assessments/AssessmentEditDrawer.tsx` (`765 → 287` LOC) sang [`AssessmentBasicSettingsForm.tsx`](../../frontend/components/admin/assessments/AssessmentBasicSettingsForm.tsx) (`517` LOC) và unit test `AssessmentBasicSettingsForm.test.ts` (`17` LOC); hợp nhất khung hiển thị 4 tab chi tiết qua `DetailTabPanel` để loại bỏ lặp `SaveRequiredNotice` + `EnterpriseState`.
- **Wave B2E (`useExamSession`):** Tách bộ đếm thời gian theo giờ máy chủ và quản lý bản nháp theo tài khoản từ `frontend/components/learner/assessment/useExamSession.ts` (`691 → 522` LOC) sang [`useExamTimer.ts`](../../frontend/components/learner/assessment/useExamTimer.ts) (`156` LOC), [`useExamDraft.ts`](../../frontend/components/learner/assessment/useExamDraft.ts) (`219` LOC) và unit test `useExamSession.test.ts` (`72` LOC).
- **Hành vi được bảo toàn:** Giữ nguyên tính hạn theo `serverTime` / `expiresAt` / `dueAt`, cảnh báo 5 phút / 1 phút, tự động quay về sảnh khi hết giờ mà không tự nộp bài, kiểm tra tính tương thích bản nháp (`isDraftCompatibleWithDetail`) theo `sessionId` và `previousAttemptId`, phím tắt điều hướng và xác nhận nộp bài. Xem [Báo cáo Wave B2B–B2E](../refactoring/release-b/wave-B2B-B2E.md) · [Tổng quan](../PROJECT_OVERVIEW.md).

## Tái cấu trúc Release B · Wave B3 — Tách chính sách hiển thị và chấm điểm bài kiểm tra (`LearnerWorkService`)

- **Phạm vi cấu trúc:** Tách các hàm thuần đối chiếu mục tiêu, kiểm tra phiên, chính sách tiết lộ đáp án và chấm điểm `Decimal` từ `backend/src/learner/learner-work.service.ts` (`1.520 → 1.144` LOC) sang [`assessment-visibility-policy.ts`](../../backend/src/learner/assessment-visibility-policy.ts) (`490` LOC) và [`assessment-grading.ts`](../../backend/src/learner/assessment-grading.ts) (`161` LOC), kèm unit test `assessment-visibility-policy.spec.ts` (`255` LOC) và `assessment-grading.spec.ts` (`123` LOC).
- **Hành vi được bảo toàn:** Giữ nguyên toàn bộ `3` giao dịch `$transaction` tại `LearnerWorkService`, thứ tự khóa (`assessment-structure` shared -> `assessment-timer` exclusive), xử lý `P2034`, phiên `TIMED`/`UNTIMED`, `AssessmentVersion` bất biến, phép so sánh `Decimal` chính xác cho `AFTER_PERFECT`, tóm tắt lịch sử `versionId = null`, giới hạn lượt thi và đồng bộ hoàn thành khóa. Xem [Báo cáo Wave B3–B4](../refactoring/release-b/wave-B3-B4.md) · [Tổng quan](../PROJECT_OVERVIEW.md).
