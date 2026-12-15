# FL-08 · Kiểm toán và triển khai Bài kiểm tra, Phiên thi, Chấm điểm và Cấp thêm lượt

[Danh mục](PROJECT_OVERVIEW.md) · [Luồng và QA](flows/FL-08-assessment.md) · [Lỗi](BUGS.md) · [Thiết kế Versioning](superpowers/specs/2026-12-15-assessment-versioning-design.md)

**COMPLETED — READY FOR MERGE** · Rà soát cuối 15/12/2026

Mốc gốc đã xác minh là `76ad065` (FL-07, chứa đầy đủ tổ tiên `FL-02 → FL-03 → FL-04 → FL-05 → FL-06 → FL-07`). Không thay đổi `backend/prisma/schema.prisma` hoặc tạo migration. Thiết kế phiên bản hóa bài kiểm tra (D08-02) được tách thành tài liệu riêng, không triển khai trong FL-08.

## 1. Phát hiện đã xác nhận và cách xử lý

| ID · mức độ | Nguyên nhân gốc và vị trí | Hành vi sau sửa và kiểm chứng |
| --- | --- | --- |
| **P08-01 · Cao** (D08-01) | `assessments.controller.ts:117-125`, `assessments.service.ts:309-555`, `admin-overview.controller.ts:41-61`, `admin-overview.service.ts:116-148`, `report-data.service.ts:702-719`. Xem kết quả, báo cáo, xuất CSV và cấp thêm lượt chưa khóa theo cây OrgUnit quản lý; KPI kiểm tra từng dùng cache chung. | Áp `resultScope` / `resultUsers` (`result-scope.ts`) từ chối mặc định: chỉ `Role.isSystemAdmin` toàn cục trong `default-academic`; vai trò khác cần quyền (`quiz`/`dashboard`) và tập `managedOrgUnitIds` khác rỗng. Tái kiểm tra quyền sau khi chờ `lockTransactionKey('assessment-timer', userId, id)` khi cấp lượt. KPI kiểm tra tính theo người xem ngoài cache chung. E2E `admin-courses.e2e-spec.ts` PASS (gồm thu hồi quyền khi đang chờ khóa giao dịch). |
| **P08-02 · Cao** | `learner-work.service.ts:894`, `assessment-policy.ts:69-97`. Payload nộp bài không chặn khóa câu hỏi lạ/sai kiểu/trùng chỉ số hoặc cấu hình câu hỏi hỏng. | `validateExamAnswers` kiểm tra toàn bộ câu hỏi và lựa chọn (`400` khi đáp án không hợp lệ, `403` khi cấu hình đề hỏng). Kiểm chứng bằng `assessment-exam-rules.verify.cjs` (PASS). |
| **P08-03 · Cao** (D08-04) | `learner-work.service.ts:1208-1218`. `AFTER_PERFECT` từng so sánh `percent >= 100` (đã làm tròn 1 chữ số thập phân) và cho phép đề 0 điểm. | `shouldRevealAnswers` kiểm tra 4 chế độ `AnswerRevealRule` (`ALWAYS`, `AFTER_PASS`, `AFTER_PERFECT`, `NEVER`), bắt buộc `maxScore > 0 && new Prisma.Decimal(score).equals(maxScore)` ở cả nộp bài, lobby và `getAttemptReview`. Kiểm chứng 10/10 vs 9.999/10 vs 0/0 trong `assessment-exam-rules.verify.cjs` (PASS). |
| **P08-04 · Trung bình** (D08-03) | `learner-work.service.ts`, `learner-dashboard.service.ts`, `assessment-policy.ts:32-48`, `course-gate.util.ts:202-295`. Người đã từng đạt trước đó từng bỏ qua `overdue` khi tính `canTake`; logic eligibility trùng lặp giữa Dashboard, Assessment Center, lobby, start và submit. | Dùng chung `assessmentEligibility` và `accessibleAssessmentIds`: luôn chặn `dueAt < now` và `availableFrom > now`, không để `passed` mở khóa quá hạn; giữ nguyên kết quả/chứng chỉ lịch sử và quyền xem lại theo `answerRevealRule`. Đồng bộ UI (`LearnerAssessmentsCard`, `AssessmentsTabPanel`, `AssessmentLobby`). |
| **P08-05 · Trung bình** (D08-05) | `useExamSession.ts:242-254`, `AssessmentTakerView.tsx`, `AssessmentLobby.tsx`, `vi.ts`/`en.ts`/`zh-TW.ts`. Đề không giới hạn giờ khi hết hạn từng kích hoạt tự nộp hoặc giữ thông báo tự nộp cũ; nháp dễ lệch chủ sở hữu khi đổi tài khoản. | Bỏ tự nộp khi hết hạn untimed: trả về lobby, giữ nháp tại `localStorage`, làm mới trạng thái `OVERDUE`, không gọi `POST .../submit`. Cô lập `AccountView` bằng `key` theo `[user?.id, assessmentId]` và `draftKey` theo `userId`; đồng bộ đồng hồ theo `min(session.expiresAt, dueAt)`; gỡ thông báo tự nộp sai ở 3 ngôn ngữ (`vi`/`zh-TW`/`en`). Kiểm chứng bằng Playwright `fl08-exam.spec.ts` (3/3 PASS). |
| **P08-06 · Thấp** | `mobile/assessments-center/AssessmentsCenterToolbar.tsx:61-83`, `StatusFilter.tsx:18`. Lỗi TypeScript sau khi `aCounts`/`hwCounts` và `count` chuyển sang tùy chọn trong `useAssessmentsCenter.ts`. | Cập nhật `aCounts?.ALL`, `hwCounts?.ALL` và `count?: number` trong `StatusFilter`. `tsc --noEmit` PASS. |

## 2. Năm quyết định nghiệp vụ đã phê duyệt

- **D08-01 (Phạm vi kết quả & cấp lượt)**: Từ chối mặc định theo cây `OrgUnit` quản lý (`result-scope.ts`), tái xác thực quyền sau khi lấy khóa giao dịch, tách KPI khỏi cache chung, giữ nguyên quyền cấu hình đề (`quiz:create/update/delete`, `quiz_assignment:*`) và cô lập `default-academic`.
- **D08-02 (Phiên bản hóa bài kiểm tra)**: Chỉ lập tài liệu thiết kế tại [2026-12-15-assessment-versioning-design.md](superpowers/specs/2026-12-15-assessment-versioning-design.md); không sửa Prisma schema hoặc thêm migration trong FL-08.
- **D08-03 (Hạn và điều kiện thi lại)**: Luôn áp dụng `availableFrom` và `dueAt` kể cả khi đã `passed`; cấp thêm lượt không tự gia hạn `dueAt`; bảo toàn kết quả/chứng chỉ cũ và quyền xem lại lịch sử.
- **D08-04 (`AFTER_PERFECT` nghiêm ngặt)**: Thực thi trên điểm thô (`maxScore > 0 && Decimal(score).equals(maxScore)`), không dùng phần trăm làm tròn.
- **D08-05 (Hết hạn đề untimed)**: Không tự nộp khi hết hạn; quay về lobby, giữ nháp, hiển thị trạng thái quá hạn, không tạo `AssessmentAttempt` hay trừ lượt; giữ nguyên quy tắc phiên hết hạn B-004 cho đề timed.

## 3. Chính sách tiết lộ đáp án (4 chế độ thực tế trong Prisma)

`enum AnswerRevealRule` (`backend/prisma/schema.prisma:950-955`):

1. `ALWAYS`: Luôn hiển thị đáp án đúng và giải thích sau nộp và khi xem lại.
2. `AFTER_PASS`: Chỉ hiển thị khi `attempt.passed === true`.
3. `AFTER_PERFECT`: Chỉ hiển thị khi `maxScore > 0 && new Prisma.Decimal(score).equals(maxScore)`.
4. `NEVER`: Không bao giờ trả `correct`, `earnedPoints`, `correctIndices` hoặc `explanation` ở cả `submitAssessment`, `assessmentDetail.attempts` và `getAttemptReview`.

## 4. Quy tắc chuẩn về phiên thi, hạn mức, thời hạn và chấm điểm

- **Phiên thi timed (`B-004`)**: `POST /start` khóa theo `(userId, assessmentId)`, trả lại phiên đang còn hạn hoặc tạo `AssessmentTimer` mới với `expiresAt = min(startedAt + timeLimitMinutes * 60s, dueAt)`. `submitAssessment` yêu cầu `sessionId` khớp phiên còn hạn; gửi lại `sessionId` đã chấm trả kết quả `getAttemptReview` cũ (idempotent). Phiên hết hạn cộng vào `expiredCount` qua `expiredTimedAttempts`.
- **Hạn mức lượt (`attemptQuota`)**: `allowRetake = true` → không giới hạn; `allowRetake = false` → `maxAttempts = 1 + additionalAttemptsGranted`, `remainingAttempts = max(0, maxAttempts - usedAttempts)` với `usedAttempts = attempts.length + expiredTimedAttempts(timer, now)`.
- **Khóa chương (`course-gate.util.ts`)**: `getCourseLocks` hỗ trợ `PRE_COURSE`, `CHAPTER`, `SESSION` và `POST_COURSE` (`postBlocked`); đề `PUBLIC` không bị khóa hiển thị qua `accessibleAssessmentIds`, trong khi quyền làm bài vẫn phải thỏa `assessmentEligibility`.

## 5. Ma trận phân quyền quản trị

| Chủ thể | Xem kết quả (`/admin/assessments/:id/attempts`), Báo cáo & CSV (`/admin/overview/reports/assessments*`) | Cấp thêm lượt (`POST /admin/assessments/:id/attempt-grants`) |
| --- | --- | --- |
| `Role.isSystemAdmin` | Toàn bộ học viên active thuộc `default-academic` | Toàn bộ học viên active thuộc `default-academic` |
| Người dùng có `quiz`/`dashboard` `view` hoặc `quiz:update` + có cây `OrgUnit` | Chỉ học viên có `User.orgUnitId` thuộc hợp các cây quản lý | Chỉ học viên trong cây quản lý (`404` nếu ngoài cây/không tồn tại); tái kiểm tra sau khi giữ khóa giao dịch |
| Người dùng có quyền nhưng `managedOrgUnitIds` rỗng hoặc thiếu `canAccessConsole` | `403 Forbidden` | `403 Forbidden` |
| Đề thuộc tổ chức ngoài `default-academic` | `404 Not Found` | `404 Not Found` |

## 6. Bằng chứng đồng thời (Concurrency)

- **Thu hồi quyền trong lúc chờ khóa cấp lượt**: Đã chạy lại trong `admin-courses.e2e-spec.ts` trên `fl08pg` (`55438`) — giao dịch 1 giữ `pg_advisory_xact_lock`, giao dịch `grant` chờ trên `pg_locks`, quản trị viên bị gỡ `managerUserId` trước khi nhả khóa → `POST /attempt-grants` trả `403`, không ghi thêm lượt.
- **Chấm bài tập và thi đạt cuối khóa đồng thời (FL-07 + FL-08)**: Đã chạy lại trong `homework.e2e-spec.ts` trên `fl08pg` (`55438`) — giữ khóa `Enrollment ... FOR UPDATE`, hai request `review APPROVED` và `POST /learner/assessments/:id/submit` cùng chờ trên `pg_locks` (`RowShareLock`), sau khi nhả khóa cả hai trả `201` và chỉ cấp **đúng 1 chứng chỉ**.

## 7. Nhật ký kiểm chứng

### Chạy độc lập trong lượt bàn giao tiếp tục (trên source mới nhất)

| Kiểm tra | Môi trường / Loại | Kết quả |
| --- | --- | --- |
| `pnpm --dir backend exec tsc --noEmit` | Source thật (Node `v24.24.0`, pnpm `10.28.2`) | **PASS** (0 lỗi) |
| `pnpm --dir frontend exec tsc --noEmit` | Source thật (sau khi sửa `AssessmentsCenterToolbar.tsx` & `StatusFilter.tsx`) | **PASS** (0 lỗi) |
| `node backend/test/assessment-exam-rules.verify.cjs` | PostgreSQL cô lập `fl08pg` (`127.0.0.1:55438`) | **PASS** (7/7 nhóm) |
| `node backend/test/assessment-attempt-grants.verify.cjs` | PostgreSQL cô lập `fl08pg` (`127.0.0.1:55438`) | **PASS** (6/6 nhóm) |
| `admin-courses.e2e-spec.ts` (`scopes assessment results\|requires and enforces a server session`) | Jest E2E + PostgreSQL `fl08pg` (`55438`) | **PASS** (2/2 ca) |
| `homework.e2e-spec.ts` (`releases homework gates and reconciles concurrent certificate issuance idempotently`) | Jest E2E + PostgreSQL `fl08pg` (`55438`) | **PASS** (1/1 ca) |
| `frontend/tests/fl08-exam.spec.ts` | Chromium Playwright + Next dev `127.0.0.1:3149` + API/Session mock | **PASS** (3/3 ca) |
| `git diff --check` & `git diff --name-only backend/prisma/` | Git | **PASS** (sạch, 0 thay đổi Prisma) |

### Kiểm tra từ agent trước (chưa chạy lại toàn phần) / Chưa kiểm chứng

- Agent trước đã chạy 5/5 ca `assessment-exam-rules.verify.cjs` mở rộng, duplicate submission trên cùng phiên timed và rà soát Standards/Spec.
- **Chưa chạy lại**: toàn bộ regression suite (`test`, `test:e2e`, `next build`, `eslint` toàn repo), trình duyệt thật nối backend/PostgreSQL thật cho màn hình `/dashboard/assessments/[id]` và kiểm thử trực quan 3 ngôn ngữ trên thiết bị thật.

## 8. Giới hạn còn lại và tương thích API

- **Giới hạn cấu hình khả biến**: Chưa có `AssessmentVersion` nên sửa câu hỏi/đáp án trên đề đang `PUBLISHED` vẫn ảnh hưởng lần chấm hoặc `getAttemptReview` của lượt cũ (xem tài liệu thiết kế D08-02).
- **Thay đổi API**: Không đổi Prisma schema. `LearnerAssessmentRow` bổ sung `remainingAttempts`, `maxAttempts`, `additionalAttemptsGranted`. Các endpoint `GET /admin/assessments/:id/attempts`, `GET /admin/overview/reports/assessments`, `GET /admin/overview/reports/assessments/export.csv` và `POST /admin/assessments/:id/attempt-grants` áp dụng `resultScope` (trả `403`/`404` khi thiếu quyền hoặc ngoài cây `OrgUnit` quản lý).
