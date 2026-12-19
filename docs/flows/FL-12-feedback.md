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
| 2 | Validate và ghi review theo learner/khóa | Khóa giao dịch `course-review` (`userId`, `courseId`), tái kiểm tra điều kiện và `INACTIVE_USER` trong transaction, từ chối rating boolean/thập phân/ngoài `1..5` và comment `> 2000` ký tự; khóa bất biến `anonymous` sau lần gửi đầu (`409 ANONYMITY_IMMUTABLE`, bỏ qua giữ nguyên giá trị cũ). | `backend/src/learner/course-review.dto.ts`, `backend/src/learner/course-review.service.ts` |
| 3 | Validate đáp án theo template và ghi response | Khóa giao dịch `course-survey` và khóa chia sẻ `survey-template` (đọc lại `Course` sau khóa), bắt buộc `surveyTemplateId` + `surveyTemplateRevision` (`409 SURVEY_TEMPLATE_CHANGED` khi lệch hoặc sửa câu hỏi), khóa bất biến `anonymous` (`409 ANONYMITY_IMMUTABLE`), bảo toàn phản hồi lịch sử khi khóa đổi mẫu (`409 HISTORICAL_SURVEY_RESPONSE_LOCKED`), chặn sửa cấu trúc mẫu đang dùng (`409 SURVEY_TEMPLATE_IN_USE`), không cho xóa mẫu còn phản hồi (`409`) và không gắn mẫu `ARCHIVED` vào khóa (`400`). | `backend/src/learner/course-survey.service.ts`, `backend/src/learner/survey-template-revision.ts`, `backend/src/admin/certificates/templates.service.ts`, `backend/src/admin/admin.service.ts` |
| 4 | Tổng hợp báo cáo và xuất CSV phía quản trị | Áp phạm vi `OrgUnit` từ chối mặc định (`feedbackScope` / `resultScope` / `TeamManagerGuard`), áp ngưỡng tối thiểu **5 học viên ẩn danh riêng biệt** (`COHORT_TOO_SMALL`, ẩn small-cell & tách cặp review/survey khác chế độ ẩn danh), ẩn `id`, PII, `orgUnitName` và timestamp trên bản ghi ẩn danh đạt ngưỡng, chặn `search` khớp PII trên bản ghi ẩn danh, cô lập `questionStats` theo `surveyTemplateId` + `type`, trung hòa công thức CSV và gắn `Cache-Control: private, no-store` cho cả 6 endpoint JSON/CSV. | `backend/src/learner/feedback-privacy.ts`, `backend/src/admin/courses/course-builder.controller.ts`, `backend/src/admin/overview/admin-overview.controller.ts`, `backend/src/admin/overview/report-data.service.ts`, `backend/src/admin/overview/report-csv.ts`, `backend/src/team-center/team-center.controller.ts` |

**Dữ liệu biên** Nhóm ẩn danh `1..4` người (kèm hoặc không kèm phản hồi công khai), lọc sao/tìm kiếm thu hẹp nhóm ẩn danh dưới 5, cặp review+survey khác cờ `anonymous`, template bị archive/sửa cấu trúc/chuyển mẫu, đổi `anonymous` sau khi gửi, tài khoản quản trị không quản lý `OrgUnit`.

## Trạng thái tải ở màn học viên

Khi học viên đủ điều kiện gửi nhận xét hoặc khảo sát, biểu mẫu giải thích trước khi gửi rằng lựa chọn ẩn danh không thể đổi về sau và khóa công tắc ẩn danh ở chế độ chỉ đọc khi chỉnh sửa; khóa trường nhập và khóa nút đóng/Escape/bấm ngoài hộp thoại trong khi gửi; khảo sát gửi kèm `surveyTemplateId` và `surveyTemplateRevision`. Nếu khóa đã đổi sang mẫu khác sau khi học viên nộp trước đó, hộp thoại hiển thị phản hồi lịch sử ở chế độ chỉ đọc. Lỗi giữ nguyên dữ liệu đã nhập; khi timeout/mất phản hồi hiển thị `ambiguousOutcome` và làm mới trạng thái từ server thay vì tự gửi lại; lỗi `SURVEY_TEMPLATE_CHANGED` / `HISTORICAL_SURVEY_RESPONSE_LOCKED` / `ANONYMITY_IMMUTABLE` / `ENROLLMENT_REQUIRED` / `SURVEY_NOT_ATTACHED` hiển thị thông báo đa ngôn ngữ (`vi`/`zh-TW`/`en`) và đồng bộ lại trạng thái.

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

## Gate 5 — Kiểm tra hồi quy

Kiểm tra nhóm 4 và 5 người, mẫu cũ nhỏ và lọc theo đơn vị. Ẩn nhóm nhỏ và tổng liên quan. Không trả nội dung tự do ẩn danh. Báo cáo hài lòng chỉ đưa phản hồi ẩn danh đủ ngưỡng vào tổng toàn cục, không xuất từng dòng. [Tổng quan](../PROJECT_OVERVIEW.md)

### Rà soát cuối Gate 5

Nếu 5 trong 6 người ẩn danh trả lời một câu tùy chọn, lấy tổng trừ số trả lời sẽ suy ra nhóm một người. Khi nhóm không trả lời hoặc không chọn một phương án có 1–4 người, ẩn thống kê ẩn danh tương ứng. Kiểm tra riêng số câu trả lời có danh tính vẫn được giữ.

## Tái cấu trúc Release B · Wave B5 — Tách gom nhóm ẩn danh báo cáo hài lòng (`ReportDataService`)

- **Phạm vi cấu trúc:** Tách logic gom nhóm ẩn danh, ẩn thống kê và tìm kiếm an toàn từ `backend/src/admin/overview/report-data.service.ts` sang [`satisfaction-cohort-grouping.ts`](../../backend/src/admin/overview/satisfaction-cohort-grouping.ts) (`272` LOC) kèm `satisfaction-cohort-grouping.spec.ts` (`210` LOC).
- **Hành vi được bảo toàn:** Giữ nguyên ngưỡng `5` học viên ẩn danh riêng biệt, ẩn bù nhóm nhỏ, trả `null` thay `0` khi bị ẩn, chặn tìm PII trên bản ghi ẩn danh, tách review/survey khác chế độ ẩn danh và kiểm chứng `fl12-review-survey.verify.cjs` (`12/12` PASS). Xem [Báo cáo Wave B5–B6](../refactoring/release-b/wave-B5-B6.md) · [Tổng quan](../PROJECT_OVERVIEW.md).
