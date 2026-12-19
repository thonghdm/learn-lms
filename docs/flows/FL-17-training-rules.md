# FL-17 — Quản lý chương trình, gắn nhãn và giao khóa

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**Màn hình** [S-28](../PROJECT_OVERVIEW.md#s-28), [S-45](../PROJECT_OVERVIEW.md#s-45), [S-14](../PROJECT_OVERVIEW.md#s-14). **Phát hiện** [B-005](../BUGS.md#b-005), [B-025](../BUGS.md#b-025), [B-028](../BUGS.md#b-028).

## Điều kiện và kết quả

- **Đầu vào** Có khóa, đối tượng nhận và quyền admin phù hợp.
- **Đầu ra** Quy tắc ghi nhất quán, learner thấy nhóm bắt buộc phù hợp.

```mermaid
flowchart TD
  A["Bắt đầu"] --> B["Kiểm tra điều kiện"]
  B --> C{"Điều kiện phù hợp?"}
  C -->|Có| D["Thực hiện các bước ghi bên dưới"]
  S1["Tạo/sửa lộ trình và thứ tự khóa"]
  S2["Quản lý danh mục nhãn"]
  S3["Tạo/xóa quy tắc giao khóa theo target"]
  S4["Tổng hợp nghĩa vụ từ quy tắc"]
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
| 1 | Tạo/sửa lộ trình và thứ tự khóa | Kiểm khóa đã đổi trạng thái, trùng thứ tự và thẻ rỗng. | `backend/src/admin/programs/programs.controller.ts:23` |
| 2 | Quản lý danh mục nhãn | Kiểm liên kết hiện có và quyền. | `backend/src/admin/tags/tags.controller.ts:18` |
| 3 | Tạo/xóa quy tắc giao khóa theo target | Kiểm target sai và chính sách. | `backend/src/admin/assignments/assignments.controller.ts:21` |
| 4 | Tổng hợp nghĩa vụ từ quy tắc | Kiểm descendant OrgUnit, user không có đơn vị và dữ liệu cũ. | `backend/src/learner/learner-dashboard.service.ts:585` |

**Dữ liệu biên** Ancestor/descendant, khóa archived, program rỗng, dạng target sai.

## Hành vi trên worktree

Phân công chủ động theo chương trình qua POST /admin/course-assignments yêu cầu quyền course_assignment:create và phạm vi khóa học của workspace mặc định. AUTO_ENROLL cấp quyền theo gói và giữ tiến độ cũ. [B-005](../BUGS.md#b-005).

GROUP xét đơn vị gồm hậu duệ và vai trò. INDIVIDUAL dùng danh sách userIds. Tài khoản ngoài nhóm không được auto-enroll chỉ vì có trong userIds gửi kèm GROUP. [B-025](../BUGS.md#b-025), [B-028](../BUGS.md#b-028).

## Trạng thái tải ở màn hình quản trị

Bảng phân công và yêu cầu ghi danh giữ dữ liệu trong lúc tải lại và khóa phân trang cho đến khi có kết quả. [Trạng thái tải và lỗi dùng chung ở frontend](../PROJECT_OVERVIEW.md#trạng-thái-tải-và-lỗi-dùng-chung-ở-frontend).

## Checklist QA

- [x] Chrome mock giữ hàng cũ và khóa nút chuyển trang trong lúc chờ.

- [ ] **Happy path** — Tạo program/tag và gán quy tắc rồi xem learner dashboard.
- [ ] **Validation** — Input thiếu hoặc danh sách ID quá dài.
- [ ] **Mất mạng hoặc timeout** — Timeout lưu.
- [ ] **Phân quyền** — Actor chỉ view không tạo.
- [ ] **Thao tác lặp** — Tạo quy tắc giống nhau hai lần.
- [ ] **Dữ liệu cũ hoặc rỗng** — Danh sách khóa rỗng hoặc target cũ.
- [ ] **Ca đặc thù** — So sánh các đơn vị cha/con và người bị chuyển.

### Ca hồi quy đã chạy trên worktree

- [x] **PASS** · B-025/B-028 · Jest admin-phase3.e2e-spec.ts kiểm GROUP, enrollment và giữ progress khi giao lại.

- [x] **PASS** · B-005 · Jest admin-courses.e2e-spec.ts kiểm tài khoản chỉ có quyền duyệt bị từ chối phân công, còn tài khoản có quyền phân công cấp được khóa qua gói.

### Đối chiếu đăng ký và duyệt

Quy tắc AUTO_ENROLL đang áp dụng trực tiếp hoặc qua chương trình chặn tự hủy dù không có hạn. Kiểm tra giao theo cá nhân, vai trò và đơn vị cha. Xem [FL-03](FL-03-enrollment.md).

## Quyết định FL-17 ngày 15/12/2026

[Ma trận quyền, trạng thái, đối tượng và bằng chứng](../FL-17-AUDIT-AND-IMPLEMENTATION-PLAN.md) · [Tổng quan](../PROJECT_OVERVIEW.md)

Từ `/admin/courses` chọn tab chương trình, giao khóa, giao chương trình hoặc yêu cầu ghi danh. Từ `/admin/tags` quản lý thẻ. Cần phiên, tài khoản và membership học viện đang hoạt động. Danh sách trả capabilities theo module. Quyền tác giả thuộc course, quản lý thẻ thuộc tag, quyền giao tập trung thuộc course_assignment. Quyền duyệt theo cây FL-03 không tự cho phép giao chủ động.

1. Chương trình DRAFT có thể rỗng. Xuất bản hoặc thay danh sách khi PUBLISHED cần ít nhất một khóa và tất cả PUBLISHED, kể cả nội bộ. Khóa bắt buộc chưa xong chặn bước sau trong staged. Tính quota tự chọn theo FL-04. Sửa thứ tự, quota hoặc danh sách tính lại tiến độ live. Nhân bản tạo DRAFT riêng. Có rule hoặc yêu cầu bất kỳ thì DELETE trả 409, dùng ARCHIVED.
2. Với gói có AUTO_ENROLL, thêm khóa hoặc khôi phục từ ARCHIVED cần course:update và course_assignment:create. Khi đang lưu trữ chưa cấp khóa. Khôi phục đồng bộ mọi người còn khớp và toàn bộ khóa đủ điều kiện trong giao dịch. Bỏ khóa không xóa ghi danh.
3. Thẻ mô tả khóa và câu hỏi, không quyết định quyền. Xóa thẻ chỉ gỡ liên kết. Trùng tên chuẩn hóa trả 409.
4. Chọn đúng một loại nội dung. GROUP lấy hợp các cây đơn vị và vai trò, bỏ userIds. INDIVIDUAL chỉ lấy userIds hợp lệ. Chặn mục tiêu rỗng, tài khoản riêng, đơn vị đích ngừng hoạt động và giao mới ARCHIVED. Rule trùng hoàn toàn trả 409 kể cả đảo thứ tự ID. DRAFT được giao trước theo FL-03.
5. AUTO_ENROLL cấp theo gói, dùng lại enrollment và giữ lịch sử. SELF_ENROLL và APPROVAL_REQUIRED không tự ghi danh. Học viên tự đăng ký hoặc được duyệt theo chính sách từng khóa. Hạn bắt buộc là hạn sớm nhất còn áp dụng. Có AUTO_ENROLL không hạn vẫn chặn hủy.
6. Tạo nhân viên, kích hoạt lại, đổi vai trò hoặc đơn vị chạy đồng bộ sau commit theo trạng thái hiện hành. Lỗi được ghi log, không hoàn tác nhân sự. Chuyển cây tối đa 100 người theo FL-15. Dùng Đồng bộ theo từng quy tắc để bù phần còn thiếu. Khi mất kết nối lúc lưu, kiểm tra danh sách đã tải lại trước khi gửi lại.

### Hồi quy FL-17

- [x] Người chỉ có quyền duyệt không giao được. Người không quản lý đơn vị có quyền giao tập trung vẫn được giao trong học viện.
- [x] Đưa ID học viên vào GROUP sai cây, đổi đơn vị trong lúc chờ khóa, thu hồi quyền trước khi ghi. Không cấp sai.
- [x] Giao trực tiếp và qua gói cùng lúc, bảo toàn VideoProgress, hủy một nguồn và kiểm tra hạn kế tiếp.
- [x] Sửa tiêu đề giữ quota, đổi thứ tự bằng phím, thử gửi hai lần khi mất mạng trên Chrome với API giả lập.

## Phase 05A — Thao tác phân công bền vững (Release 2)

- **Điểm vào & API:** `POST /admin/course-assignments/:id/operations/deadline-reconcile`, `GET /admin/assignment-operations/:id`, `GET /admin/assignment-operations/:id/items`, `POST /admin/assignment-operations/:id/retry`, `POST /admin/assignment-operations/:id/cancel`.
- **Chi tiết & kiểm chứng:** [Phase 05A Implementation](../fl17-v2/PHASE-05A-IMPLEMENTATION.md) · [Phase 05A Verification (D01–D24)](../fl17-v2/PHASE-05A-VERIFICATION.md) · [Phase 05A Hardening (H01–H15)](../fl17-v2/PHASE-05A-HARDENING.md). Giữ nguyên giới hạn 500 dòng trên `PATCH /admin/course-assignments/:id` và chưa bật Smart Revoke.

## Phase 05B — Xem trước tác động phân công & phát hiện bản cũ (Release 2)

- **Điểm vào & API:** `POST /admin/course-assignments/:id/edit-preview`, `POST /admin/course-assignments/:id/delete-preview`, `GET /admin/assignment-previews/:previewId`, `GET /admin/assignment-previews/:previewId/items`, `POST /admin/assignment-previews/:previewId/validate`.
- **Hành vi:** Chỉ đọc (`RepeatableRead`, 0 ms khóa `TenantConfig`), phân loại đủ cặp người dùng–khóa học, đánh giá tính hợp lệ nguồn độc lập, xếp thứ tự ưu tiên bảo vệ học tập/offline/legacy, tạo `previewHash` tất định, trả `409 PREVIEW_STALE` khi dữ liệu/revision/quyền trôi lệch, và **chưa** bật nút xác nhận thu hồi phá hủy.
- **Chi tiết & kiểm chứng:** [Phase 05B Implementation](../fl17-v2/PHASE-05B-IMPLEMENTATION.md) · [Phase 05B Verification (P01–P28)](../fl17-v2/PHASE-05B-VERIFICATION.md).

## Phase 06 — Smart Revoke & Bảo vệ dữ liệu học tập (Release 2)

- **Điểm vào & API:** `POST /admin/course-assignments/:id/operations/delete` (yêu cầu `course_assignment:delete`, `previewId`, `previewHash`, `expectedRevision`, `actionMode`, `idempotencyKey`, và `offlineSeatConsent` khi giải phóng chỗ offline). `DELETE /admin/course-assignments/:id` chỉ hỗ trợ xóa giữ ghi danh (`<= 500` dòng active, vô hiệu hóa `EnrollmentSource` và tạo `MANUAL_RETENTION`).
- **Hành vi:** Mặc định `DELETE_RULE_KEEP_ENROLLMENTS` giữ mọi ghi danh và tạo `MANUAL_RETENTION` khi không còn nguồn hợp lệ khác; `DELETE_RULE_REVOKE_ELIGIBLE` chỉ chuyển `CANCELLED` (`SMART_REVOKE`) với ghi danh chưa bắt đầu học và không có nguồn độc lập, `LEGACY_UNKNOWN`, chứng chỉ, bài nộp, bài kiểm tra, timer, video hay điểm danh offline; giữ nguyên `Enrollment.id`, lịch sử học tập và `ADMIN_MANUAL`; chặn HR/xuất bản/tính hạn khôi phục nguồn đã thu hồi.
- **Chi tiết & kiểm chứng:** [Phase 06 Implementation](../fl17-v2/PHASE-06-IMPLEMENTATION.md) · [Phase 06 Verification (S01–S32)](../fl17-v2/PHASE-06-VERIFICATION.md).
- [x] Xác nhận Smart Revoke (`DELETE_RULE_REVOKE_ELIGIBLE`) trên trình duyệt thực (`S31`, `fl17-v2-phase06-live.spec.ts`); các ca giữ ghi danh mặc định, đồng ý chỗ offline, phục hồi `PREVIEW_STALE` và `NEEDS_REVIEW` được kiểm chứng qua Playwright mock (`fl17-v2-phase06-smart-revoke.spec.ts`) và backend E2E (`fl17-v2-phase06.e2e-spec.ts`).
- [x] Đổi tab lúc options đang chờ và kiểm tra khôi phục gói có hoặc thiếu quyền giao.
- [ ] QA phát hành kiểm tra đổi tài khoản thực, màn hình nhỏ và hai giao diện sáng/tối.

## Phase 07 — Sửa quy tắc phân công, chuyển đổi chính sách & quản trị ghi danh (Release 2)

- **Điểm vào & API:** `POST /admin/course-assignments/:id/operations/edit`, `GET /admin/assignment-operations/:id/remaining-preview`, `POST /admin/assignment-operations/:id/retry` (hỗ trợ `remainingPreviewHash` & `renewedOfflineSeatConsent`), `GET /admin/enrollments`, `POST /admin/enrollments/:id/cancel`, `POST /admin/enrollments/:id/reactivate`.
- **Hành vi:**
  - Siết bàn giao Phase 06: ràng buộc `offlineSeatConsent` theo từng cặp/buổi offline cụ thể (`consentedOfflineSeats`), giới hạn đồng thời preview đa tiến trình qua bảng `AssignmentPreviewSlot`, chặn hồi sinh nguồn đã thu hồi trên `reconcileGrants` và `syncRulePage`.
  - Cho phép sửa đối tượng (`GROUP`/`INDIVIDUAL`), chính sách (đủ 6 chuyển đổi `AUTO_ENROLL` <-> `SELF_ENROLL` <-> `APPROVAL_REQUIRED`), hạn và ghi chú qua thao tác bền vững; giữ nguyên bản sắc quy tắc (`courseId`/`programId`/`organizationId`), mặc định giữ ghi danh (`RETAIN_ENROLLMENTS`), hỗ trợ Smart Revoke có chọn lọc (`REVOKE_ELIGIBLE`), đồng bộ trạng thái hiệu lực theo cặp (`effective-rule-state.ts`) trước khi hoán đổi `CourseAssignmentRule`, và chỉ tự động duyệt `EnrollmentRequest` `PENDING` sau khi cấp quyền `AUTO_ENROLL` thành công (với `reviewedById: null`, không tạo nguồn `APPROVAL_REQUEST`).
  - Quản trị ghi danh tường minh: hủy thủ công (`ADMIN_MANUAL`, thu hồi nguồn hiện hành, chặn dữ liệu học tập được bảo vệ) và kích hoạt lại có thẩm quyền (giữ nguyên `Enrollment.id`, ghi nguồn `ADMIN_MANUAL:<actorId>`).
- **Chi tiết & kiểm chứng:** [Phase 07 Implementation](../fl17-v2/PHASE-07-IMPLEMENTATION.md) · [Phase 07 Verification (E01–E42)](../fl17-v2/PHASE-07-VERIFICATION.md).

## Phase 08 — Cổng nghiệm thu cuối kỳ Release 2

- **Khắc phục & siết cuối kỳ:** Sửa `processEditRuleBatchInTx` để giải quyết `EnrollmentRequest` `PENDING` cấp chương trình xuyên ranh giới lô (`AssignmentOperationItem` `APPLIED` tích lũy đã xác minh `Enrollment` và `EnrollmentSource` hiện đang `ACTIVE` + `grantedPairs`, không tự duyệt nếu ghi danh ở lô trước đã bị hủy sau đó), chuẩn hóa tạm dừng `DUPLICATE_ASSIGNMENT_RULE` khi hoàn tất `EDIT_RULE`, và trả `executionEnabled: true` từ `validatePreview`.
- **Kiểm chứng & vận hành:** [Release 2 Final Gate](../fl17-v2/RELEASE-2-FINAL-GATE.md) · [Release 2 Deployment Runbook](../fl17-v2/RELEASE-2-DEPLOYMENT-RUNBOOK.md). Đã chạy `fl17-v2-phase08-gate.e2e-spec.ts` (3/3), hồi quy 18 suite E2E (111/111), scale/migration/worker (19/19), Playwright mock (4/4) và live full-stack (`fl17-v2-phase07-live.spec.ts` 1/1).

## Tinh chỉnh UI/UX nghiệp vụ & Sửa lỗi phân trang xem trước

- **Lỗi phân trang đã sửa:** `AssignmentPreviewService.listPreviewItems` (`backend/src/admin/assignments/assignment-preview.service.ts`) truyền nhầm `pagination(total, page, pageSize)` và `pagination(0, page, pageSize)` thay vì `pagination(page, pageSize, total)` / `pagination(page, pageSize, 0)`, làm lệch `page`, `pageSize` (hiển thị `1` thay vì `10`), `total` và `totalPages`. Đã sửa đúng thứ tự tham số và kẹp trang hiện tại trên `AssignmentPreviewPanel.tsx` khi `totalPages` giảm.
- **Làm rõ bộ đếm bảo vệ:** Giữ nguyên ngữ nghĩa backend (`summary.pairs.protectedBy*` chỉ đếm các ghi danh mất quyền từ quy tắc này và được giữ lại thay vì thu hồi; `summary.protectionBreakdown` đếm lý do bảo vệ ưu tiên cao nhất trên toàn bộ ghi danh bị ảnh hưởng), đồng thời hiển thị rõ phạm vi từng nhóm và thông báo trung thực khi chưa có ghi danh đủ điều kiện thu hồi.
- **Chuẩn hóa ngôn ngữ nghiệp vụ (`vi` / `en` / `zh-TW`):** Loại bỏ toàn bộ mã enum kỹ thuật (`LEGACY_UNKNOWN`, `ADMIN_MANUAL`, `PENDING`, `ACTIVE`, `MANUAL_RETENTION`, `REVOKE_ELIGIBLE`, `OTHER_ACTIVE_SOURCE`, `SMART_REVOKE`) khỏi giao diện xem trước, xác nhận cập nhật/xóa, theo dõi tiến trình và `EnrollmentsTab`.
- **Kiểm tra hồi quy:** `fl17-v2-phase05b.e2e-spec.ts` + `fl17-v2-phase08-gate.e2e-spec.ts` + `fl17-v2-phase05b-scale.e2e-spec.ts` (3/3 suite, 8/8 ca trên PG16 độc lập), Playwright (`fl17-v2-edit-assignment`, `fl17-v2-phase05b-preview`, `fl17-v2-phase06-smart-revoke`, `fl17-v2-ux-pagination`: 6/6 ca). Chi tiết tại [Báo cáo tinh chỉnh UI/UX](../fl17-v2/UI-UX-REFINEMENT.md).

## D17-07 · Xuất bản và phục hồi ghi danh

Trước khi sửa, giao AUTO_ENROLL theo vai trò lúc nội dung còn DRAFT rồi thêm nhân viên vào vai trò đó. HR bỏ qua bản nháp và xuất bản thành công vẫn thiếu ghi danh đến lần thay đổi nhân sự sau. Gói DRAFT có khóa đã xuất bản còn có thể cấp quyền quá sớm.

- Giao trực tiếp khóa DRAFT vẫn được ghi danh trước theo FL-03. Gói DRAFT chỉ lưu quy tắc. Khi chuyển sang PUBLISHED, khóa xét quy tắc trực tiếp và gói đã xuất bản chứa khóa đó. Chương trình xét toàn bộ thành viên của gói đang xuất bản. Sửa metadata đơn thuần không chạy đối soát.
- Sau khóa TenantConfig, kiểm lại phiên, quyền, nội dung và đối tượng đang hoạt động trong default-academic. GROUP là hợp cây đơn vị HOẶC vai trò. Nếu cần thêm hoặc kích hoạt lại ghi danh thì bắt buộc course_assignment:create, thiếu trả 403 và hoàn tác cả xuất bản. D17-04/06 vẫn yêu cầu quyền giao khi thêm khóa hoặc khôi phục gói AUTO_ENROLL. Khôi phục về DRAFT chờ xuất bản mới cấp.
- Chỉ AUTO_ENROLL cấp tự động. Không sửa hàng ACTIVE khi đối soát. Kích hoạt lại giữ ID và tiến độ. Không xóa chứng chỉ, không thu hồi nguồn độc lập. Khi lưu trữ gói, nghĩa vụ của gói chấm dứt. Lỗi giao dịch xuất bản cần sửa nguyên nhân và xuất bản lại.

### Đồng bộ thủ công

Trong danh sách phân công khóa hoặc gói, người có quyền xem và tạo chọn **Đồng bộ** trên dòng AUTO_ENROLL. API `POST /admin/course-assignments/:id/sync` cần course_assignment:create. Gửi `{}` rồi `{"after":"<nextAfter>"}` cho từng trang tới khi nextAfter là null. Chỉ xét nội dung PUBLISHED, gồm cả gói nếu có. Ngoài học viện trả 404.

Mỗi trang tối đa 100 người theo ID, giảm theo số khóa để xử lý khoảng 1.000 cặp người–khóa, tối thiểu một người nếu có kết quả. success đếm cặp tạo hoặc kích hoạt lại, skipped đếm cặp đã ACTIVE, failed bằng 0 khi thành công. INELIGIBLE hoặc NO_MATCH giải thích trang trống. Lỗi thực thi 503 SYNC_FAILED hoàn tác cả trang, failed bằng 1 trang, thử lại với retryAfterCursor. Mất kết nối thì kiểm tra lại và có thể lặp trang an toàn. Không tự thử lại.

Dùng thao tác này sau lỗi HR hoặc chuyển cây vượt 100 người. Mỗi trang đọc lại đối tượng. Nếu dữ liệu thay đổi ở phần đã đi qua, chạy lại từ đầu. Không có tác vụ nền bù tự động.

### QA D17-07

- [ ] Giao trước rồi thêm hoặc đổi vai trò, chuyển đơn vị, xuất bản khóa và gói lần đầu. Người đã rời nhóm không nhận thêm.
- [ ] Kiểm 403 khi cần cấp thêm, 409 khi giao trùng, gói lưu trữ hết nghĩa vụ, SELF_ENROLL và APPROVAL_REQUIRED không tự cấp.
- [ ] Đồng bộ qua mốc 100, đổi đối tượng giữa hai trang và chạy lặp. So ID, tiến độ, phạm vi workspace và AuditLog.

## FL-17 V2 · Release 1 (Nền tảng nguồn ghi danh & sửa metadata)

Xem [Tài liệu triển khai FL-17 V2](../FL-17-V2-IMPLEMENTATION.md) và [Hợp đồng nghiệp vụ](../fl17-v2/BUSINESS-CONTRACTS.md).

- **Nguồn ghi danh độc lập (`EnrollmentSource`):** Mọi đường cấp quyền (`AUTO_ENROLL` trực tiếp/qua gói, tự đăng ký `SELF_ENROLLMENT`, duyệt yêu cầu `APPROVAL_REQUEST`) đều ghi nhận nguồn riêng qua `recordEnrollmentSourcesBatch` (`ON CONFLICT ("enrollmentId", "sourceKey")`), giữ nguyên một `Enrollment` duy nhất theo `(userId, courseId)` và bảo toàn lịch sử khi xóa rule (`onDelete: SetNull`). Ở Release 1, `EnrollmentSource` chỉ phục vụ ghi nhận lịch sử (chưa bật Smart Revoke / vô hiệu hóa nguồn).
- **Bảo vệ hủy thủ công:** `Enrollment.cancellationReason = 'ADMIN_MANUAL'` yêu cầu thao tác kích hoạt lại tường minh có thẩm quyền (Release 2); mọi đường tự đăng ký, đăng ký gói, duyệt yêu cầu, tạo rule, sync thủ công, đối soát HR hay xuất bản/khôi phục khóa-gói đều không được tự kích hoạt lại.
- **Sửa metadata quy tắc (`PATCH /admin/course-assignments/:id`):** Yêu cầu `course_assignment:update` trong `default-academic`, `expectedRevision` (`409 ASSIGNMENT_REVISION_CONFLICT` khi xung đột), chỉ cho phép sửa `note` và `dueAt` (từ chối `400` các trường cố định như `courseId`, `programId`, `targetType`, `policy`), tính lại `Enrollment.dueAt` tối thiểu cho các khóa thuộc rule `AUTO_ENROLL` (bảo toàn hạn không xuất phát từ rule, đồng thời đồng bộ khi xóa rule, chuyển đơn vị HR hoặc đổi nội dung/trạng thái gói), và ghi `AuditLog` `COURSE_ASSIGNMENT.UPDATE`.
- **Phạm vi chưa bật ở Release 1:** Smart Revoke, Diff Preview (`409 PREVIEW_STALE`), đổi đối tượng hoặc đổi chính sách phân công để sang Release 2 (yêu cầu xử lý theo lô bền vững cho quy mô 50.000 cặp).

### QA FL-17 V2 Release 1

- [x] Backfill bảo thủ migration `20261227100000_fl17_v2_enrollment_foundation` + migration hiệu chỉnh `20261228100000_fl17_v2_harden_legacy_provenance` giữ nguyên trạng thái, tiến độ, chứng chỉ và bảo vệ bằng `LEGACY_UNKNOWN`.
- [x] Đa nguồn `EnrollmentSource` không trùng lặp khi sync hoặc HR reconcile; xóa rule vẫn giữ provenance.
- [x] Chặn kích hoạt lại `ADMIN_MANUAL` trên mọi đường ghi danh/đồng bộ; `PATCH /admin/course-assignments/:id` kiểm RBAC, 400 trường cấm, 409 xung đột `revision`, tính lại `dueAt` (bảo toàn hạn ngoài rule) và ghi `AuditLog`.
- [x] Playwright kiểm tra `EditAssignmentDialog` (giữ nháp khi 409, tải lại bản mới nhất, `vi`/`en`/`zh-TW`, sáng/tối, không tràn màn hình 320–1440px).

### Cổng phát hành V2

- Trước sửa, khi PATCH đổi hạn giữ khóa quá 5 giây, HR có thể mất đồng bộ sau khi nhân sự đã lưu. Nay giới hạn giao dịch PATCH 3 giây. Thử 500 ghi danh ACTIVE trên các khóa của rule AUTO_ENROLL rồi thử 5.000, 25.000 và 50.000. Mốc đầu được đổi hạn. Các mốc sau trả 422 ASSIGNMENT_DEADLINE_LIMIT, không đổi ghi chú, revision hay hạn. Khôi phục ngày ban đầu để lưu riêng ghi chú. Đổi hạn lịch không bắt buộc chỉ áp dụng cho lần duyệt sau.
- Sau khi lấy khóa quản trị phải thấy HR chờ đúng PID. Kiểm tra sửa ghi chú, đổi hạn, bỏ khóa, lưu trữ gói và xóa rule. HR chỉ thử lại khi chưa lấy được khóa. Nếu hết lượt, kiểm tra log theo userId và chạy đồng bộ phân trang cho từng rule còn áp dụng. Xem [giới hạn khôi phục](../fl17-v2/RELEASE-1.md).
- Duyệt có lịch SELF_ENROLL rồi thêm hạn AUTO_ENROLL sớm hơn. Khi bỏ hạn bắt buộc, hạn lưu phải trở về independentDueAt. Không tạo quyền AUTO_ENROLL từ lịch. Đăng ký trực tiếp rồi qua gói mở giữ cùng id nguồn SELF_ENROLLMENT. Quyền duyệt gói chỉ cấp cho khóa PUBLIC đủ điều kiện.

### Wave 6 · Tách chính sách phân loại và quyền thao tác phân công (`operation-actions.ts`)

- **Vị trí trước / sau:** Tách `isDeleteOperation` và `requiredActionsForOperation` từ `backend/src/admin/assignments/assignment-operations.service.ts` sang module thuần `backend/src/admin/assignments/operation-actions.ts` (kèm unit test `operation-actions.spec.ts`).
- **Trách nhiệm đã tách:** Phân loại hai biến thể xóa (`DELETE_RULE_KEEP_ENROLLMENTS`, `DELETE_RULE_REVOKE_ELIGIBLE`) và suy diễn danh sách quyền `course_assignment` (`update`, `create`, `delete` theo đúng thứ tự) cho `DEADLINE_RECONCILE`, xóa, và `EDIT_RULE` (dựa trên `requiresCreatePermission`, `requiresDeletePermission`, `actionMode`, `removalMode`, fallback `{}` khi `proposedConfig` null).
- **Hành vi & quyền được bảo toàn:** Toàn bộ kiểm tra `course_assignment` trung tâm, `enrollment_management` theo `managedOrgUnitIds`, `verifyAndLockAuthorizingActor` khi worker thực thi, retry/cancel, Smart Revoke, `ADMIN_MANUAL`, giao dịch, khóa `TenantConfig FOR UPDATE` / `SKIP LOCKED`, fencing và `FL-27` worker giữ nguyên không đổi trong `AssignmentOperationsService`.
- **Bằng chứng hồi quy:** Xem [Báo cáo Wave 6](../refactoring/wave-6.md) (`operation-actions.spec.ts`, `fl17-v2-phase08-gate.e2e-spec.ts`, `13/13` PG16 E2E `73/73` test, `3/3` scale 50k cặp, mocked Playwright `6/6`).
- **Hạn chế còn lại:** `AssignmentOperationsService` (`5.669` LOC) vẫn giữ nguyên phần điều phối ngoài phạm vi Wave 6; 2 kịch bản live Playwright (`fl17-v2-phase06-live`, `fl17-v2-phase07-live`) ở trạng thái `NOT_RUN`.
- [Tổng quan](../PROJECT_OVERVIEW.md) · [Kết quả tranh chấp](../fl17-v2/PERFORMANCE-REPORT.md)
- Trên nhánh tích hợp `integration/lms-all-flows`, `frontend/tests/fl17-v2-ux-pagination.spec.ts` đã được đồng bộ theo thuật ngữ `vi` mới (`Danh sách lượt học bị ảnh hưởng`, `lượt học`, `Quyền học từ dữ liệu cũ`) và xác minh đạt 2/2.


### Release B · Wave B2B — Tách hook và các phần giao diện chọn đối tượng phân công (`AssignmentStudioTargetsPicker`)

- **Phạm vi cấu trúc:** Tách trạng thái/lọc/cây đơn vị và tính toán ước lượng từ `frontend/components/admin/courses/AssignmentStudioTargetsPicker.tsx` (`882 → 183` LOC) sang [`useAssignmentTargetsPicker.ts`](../../frontend/components/admin/courses/useAssignmentTargetsPicker.ts) (`453` LOC), [`TargetOrgUnitSection.tsx`](../../frontend/components/admin/courses/TargetOrgUnitSection.tsx) (`263` LOC), [`TargetRoleUserSection.tsx`](../../frontend/components/admin/courses/TargetRoleUserSection.tsx) (`337` LOC) và unit test `useAssignmentTargetsPicker.test.ts` (`178` LOC).
- **Trùng lặp đã loại bỏ:** Hợp nhất hiển thị danh sách chip đã chọn (`SelectedTargetChips` + giới hạn `MAX_CHIPS = 6`) giữa phần chọn đơn vị và học viên cá nhân.
- **Hành vi & quyền được bảo toàn:** Giữ nguyên luồng chọn `GROUP` / `INDIVIDUAL`, kế thừa đơn vị con (`inheritedUnitSet`), ẩn/hiện đơn vị trống, cảnh báo giao giữa đơn vị và vai trò, phân trang danh sách học viên theo lô `50` mục và ước lượng `estimateAssignmentRecipients` trên `AssignmentForm`, `AssignmentTargetsPicker`, `AssessmentAssignmentsTab`. Xem [Báo cáo Wave B2B–B2E](../refactoring/release-b/wave-B2B-B2E.md) · [Tổng quan](../PROJECT_OVERVIEW.md).

## Tái cấu trúc Release B · Wave B7A–B7B (Phân rã chuẩn hóa, lập kế hoạch & điều phối manifest)

- **Vị trí cũ:** Logic chuẩn hóa payload `EDIT_RULE`, trùng rule, nội dung khóa/chương trình, `consentedOfflineSeats`, lập kế hoạch quyết định Smart Revoke theo cặp và điều phối manifest phân trang keyset/tính tác động còn lại nằm phân tán và trùng lặp trong [`assignment-operations.service.ts`](../../backend/src/admin/assignments/assignment-operations.service.ts) (`5.670 -> 4.937` LOC) và [`assignment-preview.service.ts`](../../backend/src/admin/assignments/assignment-preview.service.ts) (`2.063 -> 1.862` LOC).
- **Vị trí mới:**
  - [`assignment-edit-canonicalizer.ts`](../../backend/src/admin/assignments/assignment-edit-canonicalizer.ts) (`306` LOC): `canonicalizeEditRulePayload`, `assertNoDuplicateAssignmentRule`, `resolveRuleContent`, `hashCanonicalPayload`, `CANONICAL_DELETE_PAYLOAD_HASH`, `hasTimezoneOffset`, `normalizeIsoOrNull` (dùng chung `sortedStringIds` và `ruleSourceMeta`).
  - [`assignment-offline-consent.ts`](../../backend/src/admin/assignments/assignment-offline-consent.ts) (`183` LOC): `buildConsentedOfflineSeatsSnapshot`, `parseConsentedOfflineSeats`, `buildConsentedOfflineMap`, `hasBoundSeatConsent`, `hasAllRegisteredSeatsConsent` (ràng buộc M19 theo `attendanceId` và `updatedAtMs`, fail-closed khi thiếu/cũ/mơ hồ).
  - [`assignment-batch-planner.ts`](../../backend/src/admin/assignments/assignment-batch-planner.ts) (`164` LOC): `collectAuthoritativeOtherSources`, `planSmartRevokeBatchPair` (thuần túy, không ghi DB/lock/transaction, hợp nhất đánh giá Smart Revoke + phạm vi preview cho `EDIT_RULE` và `DELETE_RULE_*`).
  - [`assignment-manifest.helper.ts`](../../backend/src/admin/assignments/assignment-manifest.helper.ts) (`382` LOC): `parseManifestCursor`, `formatManifestCursor`, `prepareManifestChunkInTx` (nhận `tx` từ caller, không tạo nested transaction, giữ nguyên keyset pagination & `unnest` bulk insert) và `computeRemainingImpactSnapshot`.
- **Ranh giới bảo toàn & giới hạn:** Bảo toàn RBAC `course_assignment`/`enrollment_management`, `EnrollmentSource`, bảo vệ `ADMIN_MANUAL`, bằng chứng học tập/chứng chỉ, thứ tự khóa `TenantConfig -> Enrollment -> OfflineSession`, lease/fencing và hợp đồng API. Tách thực thi lô (`processEditRuleBatchInTx`/`processDeleteRuleBatchInTx`) và vòng đời/lease/recovery thuộc B7C–B7D chưa thực hiện.
- **Bằng chứng kiểm thử:** Unit (`6/6` suite, `19/19` test), E2E PG16 không scale (`12/12` suite, `67/67` test), `fl17-v2-phase05a-scale` (`50.000` cặp, `manifestPrepMs=5288`, `timeoutCount=0`), Playwright `fl17-v2-edit-assignment` + `fl17-v2-phase05b-preview` (`3/3`). Xem [Báo cáo Wave B7A–B7B](../refactoring/release-b/wave-B7A-B7B.md) · [Tổng quan](../PROJECT_OVERVIEW.md).

## Tái cấu trúc Release B · Wave B7C–B7D (Phân rã thực thi lô & vòng đời/lease/recovery)

- **Vị trí cũ:** `processOperationBatch`, `processDeleteRuleBatchInTx`, `processEditRuleBatchInTx`, `claimNextOperation`, `verifyAndLockAuthorizingActor`, `assertLeaseStillValidInTx`, `pauseForReviewInTx`, `finalizeOperationInTx`, `releaseLeaseOnShutdown`, `retryOperation`, `cancelOperation` và các hằng số lease/backoff nằm tập trung trong [`assignment-operations.service.ts`](../../backend/src/admin/assignments/assignment-operations.service.ts) (`4.937 -> 1.723` LOC, `467 -> 154` decision sites).
- **Vị trí mới:**
  - [`assignment-batch-context.ts`](../../backend/src/admin/assignments/assignment-batch-context.ts) (`633` LOC): `loadDeleteRuleBatchContextInTx`, `loadEditRuleBatchContextInTx`, `pairKey`, `buildPairSet`, `buildLinkPairSet`.
  - [`assignment-batch-writes.ts`](../../backend/src/admin/assignments/assignment-batch-writes.ts) (`452` LOC): `lockOfflineSessionsForUpdateInTx`, `cancelRegisteredOfflineSeatsInTx`, `revokeRuleEnrollmentSourcesInTx`, `upsertManualRetentionSourcesInTx`, `updateOperationItemOutcomesInTx`, `checkpointOrFinalizeBatchInTx`.
  - [`assignment-batch-executor.ts`](../../backend/src/admin/assignments/assignment-batch-executor.ts) (`1.617` LOC): `executeOperationBatch`, `handleEmptyBatchInTx`, `executeDeadlineReconcileBatchInTx`, `executeDeleteRuleBatchInTx`, `executeEditRuleBatchInTx`.
  - [`assignment-operation-lifecycle.ts`](../../backend/src/admin/assignments/assignment-operation-lifecycle.ts) (`984` LOC): `claimNextOperation`, `verifyAndLockAuthorizingActor`, `assertLeaseStillValidInTx`, `pauseForReviewInTx`, `finalizeOperationInTx`, `releaseLeaseOnShutdown`, `retryAssignmentOperation`, `cancelAssignmentOperation`, `recomputeOperationCounts`, `formatAssignmentOperation`, `backoffMs`, `isTransientDbError` và các hằng số lease/backoff/polling.
- **Ranh giới RBAC, giao dịch & hành vi bảo toàn:** Giữ nguyên thứ tự khóa `AssignmentOperation FOR UPDATE` -> actor `FOR SHARE` -> `AssignmentOperationItem FOR UPDATE SKIP LOCKED` -> `Enrollment (userId, courseId) FOR UPDATE` -> `assertLeaseStillValidInTx` -> `OfflineSession (id) FOR UPDATE` (không thêm khóa `TenantConfig` trong lô worker), không mở nested transaction, bảo toàn `EnrollmentSource`, `ADMIN_MANUAL`, Smart Revoke, `consentedOfflineSeats` M19, kiểm tra quyền/phạm vi sống và hợp đồng API trên `AssignmentOperationsService`.
- **Bằng chứng kiểm thử:** Unit (`8/8` suite, `31/31` test), E2E PG16 không scale (`13/13` suite, `72/72` test gồm `gate4-offline-attendance-completion`), ma trận 50k (`5/5` suite, `296.289 s`), fencing 2 OS process (`fenceToken` `1 -> 2`, `staleFenced=true`), recovery/drain/actor-revocation (`0` trùng lặp).
- **Giới hạn còn lại:** Kiểm thử `SIGTERM` gốc trên Linux ở trạng thái `NOT_RUN` trên Windows (đã kiểm `onModuleDestroy()` drain trong Node); các hạng mục tích hợp tổng thể thuộc Wave B8 giữ nguyên cho B8. Xem [Báo cáo Wave B7C–B7D](../refactoring/release-b/wave-B7C-B7D.md) · [Tổng quan](../PROJECT_OVERVIEW.md).
