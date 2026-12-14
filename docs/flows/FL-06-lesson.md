# FL-06 — Đọc nội dung và tiến độ video

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**Màn hình** [S-11](../PROJECT_OVERVIEW.md#s-11), [S-10](../PROJECT_OVERVIEW.md#s-10).

## Điều kiện và kết quả

- **Đầu vào** Learner có phiên, khóa/bài hợp lệ, thỏa điều kiện học.
- **Đầu ra** Nội dung đủ quyền được hiển thị, VideoProgress được lưu, Enrollment được đối soát.

```mermaid
sequenceDiagram
  actor U as Học viên
  participant W as VideoPlayer
  participant A as Courses và Progress API
  participant D as PostgreSQL
  U->>W: Mở bài học
  W->>A: Đọc khóa và tiến độ
  A->>D: Đọc enrollment và điều kiện khóa bài
  alt Có quyền nội dung
    A-->>W: Nội dung và thông tin học
    W->>A: Ghi thời gian hoặc hoàn thành
    A->>D: Kiểm điều kiện và cập nhật VideoProgress
    A->>D: Đối soát Enrollment và Certificate
    A-->>W: Tiến độ đã lưu hoặc lỗi
  else Không được học bài
    A-->>W: Dữ liệu đã lược bớt hoặc lỗi
  end
```

## Các bước và nhánh lỗi

| Bước | Xử lý | Nhánh lỗi và việc cần đối soát | Bằng chứng |
| --- | --- | --- | --- |
| 1 | Tải course/lesson, media và UI khóa bài | Xử lý thiếu bài, thiếu quyền và link qua bài khác. | `frontend/components/courses/video-player.tsx` |
| 2 | Tính access và chọn thông tin bài có thể đọc | Khóa/lỗi truy cập trả nhánh giới hạn, kiểm tra nội dung đã bị lược bỏ. | `backend/src/courses/courses.service.ts:76` |
| 3 | Kiểm tra lesson/course và điều kiện, lưu video progress | Tiến độ phải dùng duration DB khi có, test cập nhật đồng thời và điều kiện khóa. | `backend/src/progress/progress.service.ts:82` |
| 4 | Tính hoàn thành từ dữ liệu học và đối soát chứng chỉ | Điều kiện chưa đủ giữ trạng thái tương ứng, không lấy riêng số phần trăm UI. | `backend/src/progress/course-completion.service.ts:188` |

**Dữ liệu biên** Video chưa có duration, bài không video, homework bị trả lại, assessment bắt buộc, khác tab.

## Trạng thái tải ở màn học viên

Khi mở bài học, yêu cầu đọc được hủy khi rời bài. Nếu thiếu đăng ký, trang tiếp tục hiển thị khung chờ trong lúc chuyển về khóa. Video YouTube có khung chờ đến khi player sẵn sàng. Nút Tiếp theo và Hoàn thành báo đang lưu tiến độ.

[`VideoPlayer`](../../frontend/components/courses/video-player.tsx) dựng thanh điều khiển, danh sách chương, nội dung và hộp thoại rời bài. [`useCourseLessonPlayer`](../../frontend/hooks/useCourseLessonPlayer.ts) quản lý tải và hủy yêu cầu, đồng bộ tiến độ và điều hướng. [`LessonContentTabs`](../../frontend/components/courses/player/LessonContentTabs.tsx) chuyển dữ liệu bài tập vào `ChapterHomeworkSection` để dùng chung khi mở tab công việc.

## Checklist QA

- [ ] **B2** — Mở bài học có nhiều bài tập cùng chương rồi chuyển sang tab công việc. Trước đây các panel tải lại dữ liệu mà `VideoPlayer` đã lấy. Giờ dữ liệu và trạng thái lỗi/thử lại được chia sẻ qua `ChapterHomeworkSection`. Trong Network, kiểm tra chỉ có một GET bài tập khi mở bài, rồi mô phỏng lỗi để kiểm tra vùng bài tập có một nút thử lại dùng chung.

- [ ] Mở bài bằng tài khoản chưa đăng ký và kiểm tra không lóe thông báo thiếu bài. Trì hoãn khởi tạo YouTube. Cho lần tự lưu hoàn thành trả lỗi rồi kiểm tra có thể lưu lại tiến độ qua nút điều hướng.

- [ ] **Lỗi trang quản lý bài học** — Mô phỏng timeout và mất mạng với `/admin/lessons`; kiểm tra thông báo đúng theo ngôn ngữ đang chọn. Khi thao tác xác nhận ném lỗi, hộp thoại dùng chung giữ nguyên trạng thái mở.

- [ ] **Happy path** — Xem video và học hết bài.
- [ ] **Validation** — ID không thuộc khóa, giá trị xem ngoài phạm vi/quá dài.
- [ ] **Mất mạng hoặc timeout** — Mất mạng khi cập nhật và tải lại.
- [ ] **Phân quyền** — Học viên chưa enroll hoặc bị khóa không đọc mục hạn chế.
- [ ] **Thao tác lặp** — Hai tab cập nhật sát nhau.
- [ ] **Dữ liệu cũ hoặc rỗng** — Lesson cũ hoặc danh sách rỗng.
- [ ] **Ca đặc thù** — Ma trận bài tập/bài kiểm tra/điều kiện qua chương và duration DB.

## Giao diện Phase 3

Khi rê chuột lên bài khác có thể mở, hàng đổi nền rồi trở về nền cũ khi rời chuột. Nếu bài đầu có bài tập bắt buộc chưa nộp, rê chuột lên bài thứ hai không đổi nền. Nhấp vào bài khóa không đổi URL. Kiểm tra lại khóa sau khi đổi kích thước. Kiểm tra lại với chế độ giảm chuyển động.

Cột nội dung văn bản dùng max-w-prose. Bài đang mở có nền nhấn và aria-current. Tab nội dung dùng `PillTabsList`/`PillTabsTrigger`, mục đánh giá/đính kèm dùng `.interactive-row` (không lồng `<Card>`), icon metadata dùng `text-muted-foreground`, và nút điều hướng giữ `rounded-lg` chuẩn của [FE Sync Checklist](../../DESIGN.md#19-fe-sync-checklist-bắt-buộc-chuẩn-đối-chiếu-từ-dashboard--courses). Kiểm tra cuộn bài qua 767 → 768 → 767px, giữ bài hiện tại, vị trí đọc và trạng thái khóa của các bài sau.

## Hồi quy sau hủy ghi danh

Trước sửa, tra cứu tiến độ theo user và khóa có thể khớp hàng CANCELLED. Các đường tiến độ học viên nay yêu cầu ACTIVE trong default-academic. Khi ghi video, điều kiện này được kiểm tra lại ở bước cập nhật enrollment trong giao dịch. Xem [FL-03](FL-03-enrollment.md).

- [x] GET tiến độ video của khóa CANCELLED và hai đường PUT tiến độ tổng trả 404. Hủy sau ghi video giữ VideoProgress và chặn đọc bài.
- [ ] Cho hủy diễn ra giữa lúc lưu video, kiểm tra giao dịch không lưu dở dang.

### Đối chiếu đăng ký và duyệt

Sau hủy mềm, kiểm tra quyền học và ghi tiến độ theo ACTIVE. Bài học nội bộ chỉ mở cho người học có ACTIVE và membership hợp lệ, đồng thời vẫn áp dụng điều kiện mở bài. Xem [FL-03](FL-03-enrollment.md).
