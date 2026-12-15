# FL-12 — Đánh giá khóa và trả lời khảo sát

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**Màn hình** [S-10](../PROJECT_OVERVIEW.md#s-10), [S-11](../PROJECT_OVERVIEW.md#s-11), [S-31](../PROJECT_OVERVIEW.md#s-31), [S-37](../PROJECT_OVERVIEW.md#s-37). **Báo cáo kiểm toán** [FL-12 Audit & Implementation Plan](../FL-12-AUDIT-AND-IMPLEMENTATION-PLAN.md).

## Điều kiện và kết quả

- **Đầu vào** Learner đáp ứng điều kiện, mẫu tồn tại với khảo sát.
- **Đầu ra** Review hoặc response được ghi, báo cáo tôn trọng tùy chọn ẩn danh.

```mermaid
flowchart TD
  A["Bắt đầu"] --> B["Kiểm tra điều kiện"]
  B --> C{"Điều kiện phù hợp?"}
  C -->|Có| D["Thực hiện các bước ghi bên dưới"]
  S1["Tính quyền hiện form và bản ghi hiện tại"]
  S2["Validate và ghi review theo learner/khóa"]
  S3["Validate đáp án theo template và ghi response"]
  S4["Tổng hợp báo cáo phía quản trị"]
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
| 1 | Tính quyền hiện form và bản ghi hiện tại | Khóa không thuộc `default-academic` hoặc chưa `PUBLISHED` trả `404`; review đòi hoàn thành khóa (`COURSE_NOT_COMPLETED`) hoặc đã có review từ trước (chặn `INACTIVE_USER`); khảo sát đòi enrollment `ACTIVE` + mẫu `ACTIVE` gắn trên khóa. | `backend/src/learner/course-review.service.ts:49`, `backend/src/learner/course-survey.service.ts:305` |
| 2 | Validate và ghi review theo learner/khóa | Khóa giao dịch `course-review` (`userId`, `courseId`), tái kiểm tra điều kiện và `INACTIVE_USER` trong transaction, từ chối rating boolean/thập phân/ngoài `1..5` và comment `> 2000` ký tự. | `backend/src/learner/course-review.dto.ts:19`, `backend/src/learner/course-review.service.ts:88` |
| 3 | Validate đáp án theo template và ghi response | Khóa giao dịch `course-survey` và khóa chia sẻ `survey-template`, trả `409 SURVEY_TEMPLATE_CHANGED` nếu `surveyTemplateId` lệch mẫu hiện hành, chặn `questionId` lạ/trùng hoặc thiếu câu bắt buộc; không cho xóa mẫu còn phản hồi (`409`) và không gắn mẫu `ARCHIVED` vào khóa (`400`). | `backend/src/learner/course-survey.service.ts:144`, `backend/src/learner/course-survey.service.ts:380`, `backend/src/admin/certificates/templates.service.ts:154`, `backend/src/admin/admin.service.ts:390` |
| 4 | Tổng hợp báo cáo và xuất CSV phía quản trị | Cô lập `questionStats` theo `surveyTemplateId` và `type` của mẫu đang gắn; ẩn `userId`, `username`, `email`, `employeeCode` và `orgUnitName` khi `anonymous=true`; lọc `search` không làm lộ bản ghi ẩn danh; trung hòa công thức CSV và gắn `Cache-Control: private, no-store`. | `backend/src/learner/course-survey.service.ts:488`, `backend/src/admin/overview/report-data.service.ts:292`, `backend/src/admin/overview/admin-overview.controller.ts:87`, `backend/src/team-center/team-center.controller.ts:113` |

**Dữ liệu biên** Template bị archive, không đủ điều kiện, update response, báo cáo 0 mục, chuyển mẫu khảo sát giữa các phiên bản, tìm kiếm PII trên bản ghi ẩn danh.

## Trạng thái tải ở màn học viên

Khi học viên đủ điều kiện gửi nhận xét hoặc khảo sát, biểu mẫu khóa trường nhập, khóa nút đóng/Escape/bấm ngoài hộp thoại trong khi gửi, gửi kèm `surveyTemplateId` cho khảo sát. Lỗi giữ nguyên dữ liệu đã nhập; khi timeout/mất phản hồi hiển thị `ambiguousOutcome` và làm mới trạng thái từ server thay vì tự gửi lại; lỗi `SURVEY_TEMPLATE_CHANGED` / `ENROLLMENT_REQUIRED` / `SURVEY_NOT_ATTACHED` đồng bộ lại trạng thái khảo sát.

## Trạng thái tải ở màn hình quản trị

Báo cáo giữ nội dung khi đổi trang và tạm khóa phân trang (`loading || isRefreshing`) trong lúc tải. [Trạng thái tải và lỗi dùng chung ở frontend](../PROJECT_OVERVIEW.md#trạng-thái-tải-và-lỗi-dùng-chung-ở-frontend).

## Checklist QA

- [ ] Đổi trang khi mạng chậm và xác nhận bảng, số liệu và vị trí phân trang vẫn hiển thị.

- [ ] Trì hoãn lần gửi và thử bấm hai lần, chỉnh trường nhập hoặc đóng bằng Escape. Cho yêu cầu thất bại, kiểm tra biểu mẫu mở lại thao tác và giữ dữ liệu.

- [ ] **Happy path** — Gửi review và survey rồi xem số liệu.
- [ ] **Validation** — Thiếu điểm/câu, nội dung quá dài.
- [ ] **Mất mạng hoặc timeout** — Timeout khi upsert.
- [ ] **Phân quyền** — Chưa học hoặc không thuộc scope không được ghi.
- [ ] **Thao tác lặp** — Gửi lặp một learner.
- [ ] **Dữ liệu cũ hoặc rỗng** — Template cũ/rỗng.
- [ ] **Ca đặc thù** — Kiểm CSV/báo cáo với review ẩn danh và survey mẫu cũ.
