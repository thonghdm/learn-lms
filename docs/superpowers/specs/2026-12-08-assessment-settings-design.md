# Thiết kế tab Cài đặt bài kiểm tra

## Mục tiêu

Cho phép quản trị viên quản lý toàn bộ bài kiểm tra của một khóa học ngay tại
`/admin/courses/[id]`: xem theo lộ trình, gắn bài có sẵn, tạo mới, chỉnh sửa,
gỡ liên kết và sắp xếp thứ tự.

## Quyết định kiến trúc

- `CourseBuilderController`/`CourseBuilderService` sở hữu API đọc và reorder
  link theo một course; mọi truy vấn gọi `academicCourse`.
- `AssessmentsController`/`AssessmentsService` tiếp tục sở hữu create/update,
  link/unlink và detail của assessment.
- `AssessmentsLinkTab` nhận `course`, tải một payload links duy nhất, nhóm theo
  `PRE_COURSE`, từng chapter và `POST_COURSE`.
- `CourseAssessmentPickerModal` tải ngân hàng assessment một lần, lọc cục bộ,
  hỗ trợ multi-select và disable link đã tồn tại tại đúng placement.
- `AssessmentEditDrawer` được mở cho `new` hoặc id hiện có. Khi tạo mới,
  callback trả id để parent gọi link endpoint rồi reload.

## Hệ thống giao diện

- Tái sử dụng `panelClass`, `tabTriggerClass`, Radix primitives và semantic
  utility colors hiện có; không thêm màu nền cố định chỉ dành cho light mode.
- Header dùng một hàng linh hoạt: tiêu đề/mô tả bên trái, count pills và link
  quản lý bên phải; mobile cho phép wrap tự nhiên.
- Ba khu vực là các panel nối tiếp theo trật tự học tập. Marker `1/2/3` là
  thông tin trình tự, không phải trang trí.
- Card assessment hiển thị title, trạng thái, thời điểm mở, meta điểm/câu/thời
  gian và cảnh báo draft/empty-question; action nằm cùng hàng trên desktop,
  xếp hàng trên mobile.
- Chỉ modal picker có vùng danh sách `max-h-80 overflow-y-auto`; tab chính
  không tạo scroll lồng nhau.
- Focus ring, aria-label và reduced-motion giữ theo primitives hiện có.

## Wireframe

```text
[ Cài đặt bài kiểm tra của khóa học                  Đầu vào  Theo chương  Cuối khóa  Quản lý ngân hàng ]
[ mô tả ngắn                                                                                           ]

[1] Kiểm tra đầu vào                                      [+ Gắn bài kiểm tra] [+ Tạo mới & gắn]
    [ assessment card ........................................................................ ]

[2] Kiểm tra theo từng chương
    Chương 1 · ...                              [2 bài] [+ Gắn] [+ Tạo mới]
       [ assessment card ................................................................... ]
    Chương 2 · ...                              [0 bài] [+ Gắn] [+ Tạo mới]

[3] Kiểm tra cuối khóa                                  [+ Gắn bài kiểm tra] [+ Tạo mới & gắn]
    [ empty state ............................................................................ ]
```

## Dữ liệu và hiệu năng

`GET /admin/courses/:id/assessment-links` trả links đã include assessment và
counts. `assessmentQuestion.groupBy({ by: ['assessmentId'], _sum: { points:
true } })` chạy một lần cho tất cả assessment ids; không tính totalPoints trong
vòng lặp query.

Reorder nhận placement, chapterId nullable và toàn bộ orderedLinkIds của đúng
vị trí; service kiểm tra tập id khớp trước khi cập nhật trong transaction.

## Copy và trạng thái

Tất cả label, mô tả, aria label, toast, empty/error state, filter và dialog nằm
trong `AssessmentSettingsMessages` ở `types.ts` và đủ bản dịch `vi`, `en`,
`zh-TW`. Không thêm literal user-facing vào TSX.
