# FL-03 — Đăng ký học và duyệt yêu cầu

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**Màn hình** [S-10](../PROJECT_OVERVIEW.md#s-10), [S-28](../PROJECT_OVERVIEW.md#s-28). **Phát hiện** [B-005](../BUGS.md#b-005), [B-011](../BUGS.md#b-011).

## Điều kiện và kết quả

- **Đầu vào** Khóa được hiển thị, learner có phiên để thực hiện ghi.
- **Đầu ra** Enrollment hoặc EnrollmentRequest có trạng thái tương ứng.

```mermaid
sequenceDiagram
  actor U as Học viên
  participant A as Enrollments API
  participant D as PostgreSQL
  actor R as Người duyệt
  U->>A: Đăng ký khóa bằng CTA
  A->>D: Kiểm khóa đã xuất bản, chính sách và enrollment đã có
  Note over A,D: Đăng ký chương trình và duyệt chương trình cũng áp chính sách từng khóa
  alt Tự đăng ký
    A->>D: Tạo Enrollment
    A-->>U: Enrollment
  else Cần duyệt
    A->>D: Tạo hoặc đọc EnrollmentRequest
    A-->>U: Yêu cầu đang chờ
    R->>A: Duyệt hoặc từ chối yêu cầu
    A->>D: Cập nhật yêu cầu và enrollment nếu duyệt
  else Chỉ giao học hoặc không đủ quyền
    A-->>U: Trả lỗi
  end
```

## Các bước và nhánh lỗi

| Bước | Xử lý | Nhánh lỗi và việc cần đối soát | Bằng chứng |
| --- | --- | --- | --- |
| 1 | Chọn CTA đăng ký | Khách được dẫn tới signin và lỗi ghi hiện phản hồi. | `frontend/components/courses/course-detail-content.tsx:78` |
| 2 | Kiểm tra điều kiện và xử lý chế độ đăng ký | Kiểm thử khóa đã dừng, enrollment đã tồn tại và policy không cho tự đăng ký. | `backend/src/enrollments/enrollments.service.ts:19` |
| 3 | Quản trị duyệt hoặc từ chối | Quyền module và điều kiện trạng thái quyết định thao tác. | `backend/src/admin/assignments/enrollment-requests.controller.ts:25` |
| 4 | Xử lý hủy qua API | Cần QA bảo toàn lịch sử và trạng thái đã xử lý. | `backend/src/enrollments/enrollments.service.ts:134` |

**Dữ liệu biên** Tự đăng ký, cần duyệt, ID thiếu, hai lần duyệt/đăng ký, hủy.

## Hành vi trên worktree

Hai yêu cầu duyệt đồng thời cho cùng học viên và khóa giữ một yêu cầu PENDING. Từ chương trình, yêu cầu khóa cần duyệt dùng chung quy tắc này. Duyệt một yêu cầu cũ cho khóa đã chuyển sang chỉ phân công trả 403. [B-011](../BUGS.md#b-011).

## Trạng thái tải ở màn học viên

Từ chi tiết khóa khi đã đăng nhập, trạng thái đăng ký phải tải thành công trước khi hiện hành động phù hợp. Lỗi có nút thử lại. Nút gửi khóa ngay khi bắt đầu gửi.

## Checklist QA

- [ ] Cho yêu cầu kiểm tra đăng ký trả lỗi mạng, xác nhận nút đăng ký không xuất hiện. Khôi phục mạng, thử lại rồi bấm đăng ký hai lần liên tiếp và kiểm tra chỉ có một yêu cầu gửi.

- [ ] **Happy path** — Tạo enrollment và duyệt request.
- [ ] **Validation** — ID rỗng sai dài.
- [ ] **Mất mạng hoặc timeout** — Timeout sau lưu rồi tải lại.
- [ ] **Phân quyền** — Người thiếu quyền không duyệt.
- [ ] **Thao tác lặp** — Double-click đăng ký/duyệt.
- [ ] **Dữ liệu cũ hoặc rỗng** — Request cũ đã reject/approve.
- [ ] **Ca đặc thù** — Kiểm tra học khi request còn pending và sau approve.

### Ca hồi quy đã chạy trên worktree

- [x] **PASS** · B-011 · Jest admin-courses.e2e-spec.ts bốn POST cùng khóa, một PENDING.

- [x] **PASS** · B-005 · Jest admin-courses.e2e-spec.ts kiểm yêu cầu khóa từ chương trình, đăng ký trực tiếp đồng thời và từ chối duyệt yêu cầu cũ của khóa chỉ giao.

## Kiểm toán FL-03 ngày 14/12/2026

[Xem bằng chứng và quyết định đã triển khai](../FL-03-AUDIT-AND-IMPLEMENTATION-PLAN.md).

- Trước sửa, thiếu membership vẫn có thể ghi danh qua chương trình và khóa ẩn sau khi gửi vẫn được duyệt. Khi ghi danh hoặc duyệt, hệ thống kiểm tra tài khoản và membership học thuật hiện hành. Khóa phải thuộc default-academic, PUBLISHED và isPublic. Khóa chỉ phân công có thể hiện công khai nhưng không cho tự ghi danh.
- DELETE của chính chủ chuyển ACTIVE sang CANCELLED trong giao dịch. Lần hai trả 404. Khóa đã hoàn thành, có chứng chỉ được duyệt hoặc có quy tắc AUTO_ENROLL áp dụng trả 409. Kiểm tra cả giao trực tiếp, thông qua chương trình, vai trò và cây đơn vị. Không xóa tiến độ, lượt thi, chứng chỉ hoặc quyền độc lập. Không rút PENDING.
- Khi đăng ký lại, PUBLIC tái kích hoạt cùng ID. APPROVAL_REQUIRED tạo hoặc dùng lại yêu cầu PENDING cấp khóa, chỉ kích hoạt sau duyệt. ASSIGNED_ONLY cần phân công. Đăng ký qua chương trình cũng theo chính sách từng khóa. Không có khóa hợp lệ thì đăng ký và duyệt trả 409.
- Khóa nội bộ đã xuất bản cho phép người có membership học thuật hợp lệ và ACTIVE học tiếp dù mất liên kết phân công. Khóa vẫn ẩn với người khác. Không cấp quyền tự đăng ký khóa ẩn.
- Role.isSystemAdmin cấp phạm vi toàn cục trong workspace học thuật. Người khác cần quyền console, course_assignment:view để xem hoặc update để xử lý và cây đơn vị đang quản lý. Không có phạm vi trả 403, ID ngoài phạm vi trả 404. Dùng User.orgUnitId hiện tại. Dashboard đếm riêng từng người sau khi đọc cache chung.

### Hồi quy bổ sung

- [x] Kiểm tra danh sách, tổng, dashboard, duyệt và từ chối với đơn vị con và đơn vị khác. Chuyển đơn vị giữa phiên rồi thử lại.
- [x] Kiểm tra hủy lặp, giữ ID và tiến độ sau đăng ký lại, chuyển mode, phân công bắt buộc, chứng chỉ và chương trình rỗng.
- [x] Khóa ẩn cho phép học với ACTIVE và membership hợp lệ. Khách và membership ngừng hoạt động không được đọc.

- [x] Bốn cặp duyệt và từ chối đồng thời chỉ một bên thắng. Lỗi cấp quyền sau ghi trạng thái khôi phục PENDING.
- [x] PENDING, REJECTED và sau hủy không tự mở bài học. VideoProgress còn sau hủy. Thay đổi quyền reviewer trong cùng phiên có hiệu lực.
- [x] Đăng ký PUBLIC đồng thời chỉ một 201. Hồ sơ bỏ CANCELLED và không lộ organizationId.
- [ ] Đổi tài khoản giữa lúc gửi, ngắt mạng sau commit và thử lại trên desktop cùng mobile. Kiểm tra ghi chú khi lỗi tạm thời.

## Giao gói và hiển thị trong [FL-04](FL-04-program.md)

Phân công AUTO_ENROLL có quyền được ghi danh trước cho khóa DRAFT. Học viên chỉ thấy và học khóa khi PUBLISHED và đủ quyền. Kiểm tra gói có ba khóa đã xuất bản và một bản nháp. Bốn hàng được giữ, chi tiết lộ trình chỉ trả ba khóa, GET khóa nháp trả 404. Chờ duyệt hoặc có quy tắc SELF_ENROLL chưa cấp quyền học.

## Hồi quy liên quan [FL-06](FL-06-lesson.md)

Gửi hủy cùng lúc với hoàn thành bài cuối từng có nguy cơ đọc trạng thái cũ. Hai thao tác dùng chung khóa hàng Enrollment. Kiểm tra hủy trước thì ghi thất bại, hoàn thành trước thì hủy trả 409 và lịch sử còn nguyên.

### Đối chiếu [FL-17](FL-17-training-rules.md)

Từ FL-17, danh sách và trạng thái enrollment trả hạn bắt buộc theo các rule đang khớp. Khi gỡ nguồn có hạn sớm nhất, kiểm hạn kế tiếp. Khi còn AUTO_ENROLL không hạn vẫn chặn hủy. Duyệt gói chỉ áp dụng lịch của từng khóa tương ứng hoặc của gói.

[FL-17 · D17-07](FL-17-training-rules.md) · Kiểm giao trước khóa DRAFT và xuất bản sau khi đổi vai trò. Đối soát chỉ thêm quyền AUTO_ENROLL còn thiếu, giữ ID và tiến độ, không tự duyệt yêu cầu.

[FL-17 V2 · Release 1](../FL-17-V2-IMPLEMENTATION.md) · Tự đăng ký (`SELF_ENROLLMENT`) và duyệt yêu cầu (`APPROVAL_REQUEST`) ghi nhận `EnrollmentSource` độc lập trên `Enrollment`; hủy qua `DELETE /enrollments/:courseId` lưu `cancellationReason = 'LEARNER_SELF'`; bản ghi `ADMIN_MANUAL` bị chặn kích hoạt lại trên cả tự đăng ký, đăng ký gói, duyệt yêu cầu và đối soát tự động (trả `409 Conflict` khi tự đăng ký hoặc duyệt yêu cầu khóa).

[FL-17 V2 · Phase 07](../fl17-v2/PHASE-07-IMPLEMENTATION.md) · Bổ sung luồng quản trị tường minh `POST /admin/enrollments/:id/cancel` (chuyển `CANCELLED` với `cancellationReason = 'ADMIN_MANUAL'`, thu hồi nguồn hiện hành và chặn dữ liệu học tập được bảo vệ) và `POST /admin/enrollments/:id/reactivate` (giữ nguyên `Enrollment.id`, ghi nguồn `ADMIN_MANUAL:<actorId>`, không tự khôi phục nguồn cũ hay chỗ offline đã hủy); chuyển đổi chính sách sang `AUTO_ENROLL` chỉ giải quyết `EnrollmentRequest` `PENDING` sau khi cấp quyền thành công (`reviewedById: null`, không tạo `APPROVAL_REQUEST`).

[FL-17 V2 · Phase 08](../fl17-v2/RELEASE-2-FINAL-GATE.md) · Xác minh ma trận phân quyền `GET/POST /admin/enrollments*` theo `managedOrgUnitIds`, bảo toàn `ADMIN_MANUAL` khi chạy song song `AUTO_ENROLL` `EDIT_RULE` / `SMART_REVOKE`, yêu cầu `offlineSeatConsent` khi hủy trực tiếp có chỗ offline, và giải quyết `PENDING` cấp chương trình xuyên ranh giới lô.

### Hồi quy B-005 và FL-17 V2

Đăng ký trực tiếp rồi qua gói mở trên cùng khóa PUBLIC dùng lại một nguồn SELF_ENROLLMENT. Duyệt gói ghi APPROVAL_REQUEST theo yêu cầu. Lịch không bắt buộc áp dụng lúc duyệt có thể đặt hạn riêng, không tự cấp quyền. Trước sửa, tính lại hạn theo phân công có thể xóa hạn riêng. Thử thêm rồi bỏ hạn AUTO_ENROLL và kiểm tra hạn độc lập được phục hồi, ID và tiến độ giữ nguyên. Xem [FL-17](FL-17-training-rules.md).
