# FL-05 — Dashboard học tập và hồ sơ

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**Màn hình** [S-14](../PROJECT_OVERVIEW.md#s-14), [S-20](../PROJECT_OVERVIEW.md#s-20). **Phát hiện** [B-007](../BUGS.md#b-007), [B-012](../BUGS.md#b-012).

## Điều kiện và kết quả

- **Đầu vào** Learner có phiên, có thể chưa đăng ký khóa.
- **Đầu ra** Dashboard tổng hợp dữ liệu. Tùy chọn thông báo lưu trong trình duyệt. Lưu họ tên qua API rồi đồng bộ tên trong phiên.

```mermaid
flowchart TD
  A["Bắt đầu"] --> B["Kiểm tra điều kiện"]
  B --> C{"Điều kiện phù hợp?"}
  C -->|Có| D["Thực hiện các bước ghi bên dưới"]
  S1["Đọc dashboard và đồng bộ định kỳ"]
  S2["Tính KPI, mục cần làm và liên kết tiếp theo"]
  S3["Đọc số bài hoàn thành cùng enrollment, mở form và lưu tên"]
  S4["Trình duyệt lưu tùy chọn thông báo"]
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
| 1 | Đọc dashboard và đồng bộ định kỳ | Kiểm tra lỗi tải, phiên hết hạn và gỡ timer. | `frontend/components/learner/LearnerDashboardView.tsx:35` |
| 2 | Tính KPI, mục cần làm và liên kết tiếp theo | Thử user vắng hoặc không có dữ liệu. | `backend/src/learner/learner-dashboard.service.ts:82` |
| 3 | Đọc số bài hoàn thành cùng enrollment, mở form và lưu tên | Lỗi API giữ form; JWT thiếu hoặc hết hạn không thể lưu. | `frontend/app/profile/page.tsx:132` |
| 4 | Trình duyệt lưu tùy chọn thông báo | Đọc/ghi localStorage có xử lý lỗi theo provider. | `frontend/components/learner/NotificationRealtimeProvider.tsx:157` |

**Dữ liệu biên** User không có đơn vị, lịch sử rỗng, hồ sơ đã cũ.

## Hành vi trên worktree

Form hồ sơ lưu họ và tên của chủ JWT qua PUT /users/profile. Email chỉ đọc. NextAuth làm mới tên hiển thị từ API. Overview lấy completedLessonCount cùng enrollment, lỗi tải hiện trạng thái lỗi và nút thử lại. [B-007](../BUGS.md#b-007), [B-012](../BUGS.md#b-012).

## Trạng thái tải ở màn học viên

Dashboard báo lỗi nếu không tải được danh sách lộ trình. Hồ sơ hủy tải khóa đã đăng ký khi rời trang, giữ chỗ cho cột khảo sát tính cách khi tải hồ sơ, và báo đang lưu trên nút lưu tài khoản hoặc đổi mật khẩu.

## Đồng bộ Design System Phase 1

`/dashboard` sử dụng thống nhất Brand v2 qua [LearnerThemeScope](../../frontend/components/layout/LearnerThemeScope.tsx) (`data-brand="v2"`) và các primitive dùng chung (`SegmentedControl`, `Badge dot`, `CourseCover`, `.interactive-card`, `.interactive-row`) theo [DESIGN.md](../../DESIGN.md).

- **Điều kiện tái hiện trước khi sửa:** Dark mode `--destructive-soft` `#762020` với chữ `#ef4444` chỉ đạt 2,79:1 ở KPI quá hạn; huy hiệu đếm số bài tập bị gắn chấm tròn; hàng khóa học bắt buộc thiếu `.interactive-row`; thẻ việc hôm nay và bài tập/kiểm tra dùng `Sparkles`, gradient, eyebrow IN HOA giãn chữ và thanh viền một bên `border-l-[3px]`. Ở đợt rà soát Phase 1 tiếp theo: `Button` mất vòng focus bàn phím do `outline-none` trong Tailwind v4; dòng tiến độ bắt buộc/tự chọn của lộ trình trong `ProgramHistoryRow` bị cắt bằng `truncate` trên màn hình hẹp (360px); hai nhóm lọc `SegmentedControl` ở `CourseHistoryCard` dùng trùng `aria-label` (và `MandatoryCoursesCard` dùng trùng tiêu đề thẻ); các nút hành động và bộ lọc `sm` chỉ cao 32px trên desktop.
- **Hành vi đúng sau khi sửa:** Mọi nhãn hạn dùng `CalendarClock` thống nhất theo tone trạng thái (`destructive`/`warning`/trung tính); thẻ nghỉ chỉ viền `rounded-xl`, thẻ KPI giữ tĩnh, thẻ việc hôm nay dùng `.interactive-card`; huy hiệu đếm dùng `Badge variant="secondary"` không chấm; `ProgramHistoryRow` bỏ `truncate` để tiến độ bắt buộc/tự chọn xuống dòng tự nhiên trên màn hình hẹp; mọi nút hành động và `SegmentedControl` trên `/dashboard` đạt chiều cao tối thiểu 36px trên desktop (≥ 44px trên cảm ứng), vòng focus bàn phím hiện rõ nhờ `focus-visible:outline-solid`, và mỗi nhóm bộ lọc có `aria-label` riêng (`viewMode`, `filterByKind`, `filterByStatus`).

- **Phase 1.5 Mobile-first UX (`/dashboard` và Shell):**
  - *Điều kiện tái hiện trước khi sửa:* `MainNav` (`64px`) + `LearningCenterShell` (`48px`) chồng hai thanh sticky trên cùng (`112px`), góc phải header mobile nhồi 4 nút, menu mobile thiếu 6 mục Learning Center; trên `/dashboard` mobile, bài tập và bài kiểm tra bị đẩy xuống sau lịch sử khóa học, 4 vùng `max-h overflow-y-auto` tạo scroll-trap, ảnh bìa `w-16` đứng lẻ một dòng trên đầu thẻ, nút ở `PendingHomeworkCard` & `LearnerAssessmentsCard` ép `w-full`; thanh `SegmentedControl` loại bị kéo giãn thừa khoảng xám trên nền `muted` làm mất nền tròn số đếm chưa chọn, và nhóm lọc 4 trạng thái bị `overflow-x-auto` che mất mục cuối (`Chưa bắt đầu`).
  - *Hành vi đúng sau khi sửa:* `MainNav` mobile rút gọn `56px` (`Brand` + `Bell` + `Menu`) hợp nhất với Unified Drawer `Sheet` (`side="right"`, `44px` close, chứa Workspace, 6 mục Learning Center, Hồ sơ, Ngôn ngữ, Giao diện Sáng/Tối, Đăng xuất); `LearningCenterShell` ẩn thanh tab ngang trên `< md` và gắn `MobileBottomNav` 5 mục ở đáy (tự ẩn khi bàn phím ảo mở qua `useVirtualKeyboardOpen`); `LearnerDashboardView` dùng Two-Band CSS Grid đạt đúng thứ tự mobile `1→7`, giữ KPI 2×2 gọn đứng đầu để `TodayFocus` lộ trong màn hình đầu `360×800`; `CourseHistoryCard` & `MandatoryCoursesCard` xếp hàng ngang ảnh `w-16` bên trái cạnh tiêu đề + badge, đặt số bài và nút hành động gọn cùng hàng ở đáy; `SegmentedControl` dùng `w-fit`, nền số đếm `bg-card` khi đặt trên `surface="muted"` và truyền `wrap` cho nhóm lọc 4 trạng thái để không khuất mục trên `360px`; các danh sách bỏ `max-h overflow-y-auto` dưới `lg:` và bỏ ép `w-full` trên mobile ở `PendingHomeworkCard` & `LearnerAssessmentsCard`.

## Checklist QA

- [ ] Ở 320–430 px, mở dashboard có khóa bắt buộc, bài kiểm tra và lịch sử. Kiểm tra nút của mục trọng tâm, khóa bắt buộc và bài kiểm tra có cùng chiều rộng vùng nội dung. Kiểm tra lọc lịch sử xếp hai cột, đọc được nhãn dài và chạm từng nút.

- [ ] Rê qua `SegmentedControl` lịch sử, chế độ nhóm của khóa bắt buộc, hàng khóa đã học và thẻ công việc hôm nay. Kiểm tra mục đang chọn (`accent` + viền trong `ring-accent-foreground/65`), `aria-label` riêng cho từng nhóm lọc, chiều cao tối thiểu 36px của nút hành động/bộ lọc trên desktop, vòng focus `outline-solid` khi nhấn Tab qua nút và liên kết, dòng tiến độ bắt buộc/tự chọn của lộ trình xuống dòng đầy đủ trên màn hình 360px, và giảm chuyển động tắt dịch chuyển nhưng giữ phản hồi màu.
- [ ] Kiểm tra Dark mode ở KPI quá hạn và nhãn quá hạn (`destructive` trên `destructive-soft`) đạt tương phản ≥ 4,5:1, huy hiệu đếm bài tập không có chấm, và bìa trống đồng bộ với `/courses`.

- [ ] Mở `/dashboard` trên desktop và mobile ở Light và Dark. Kiểm tra điều hướng đang chọn, thẻ công việc hôm nay, các trạng thái tải, lỗi, rỗng và menu ngôn ngữ. Mở `/dashboard/courses` để xác nhận bảng màu thử chỉ áp dụng cho trang dashboard tổng quan.
- [ ] **Phase 1.5 Mobile UX (`360×800`, `390×844`, `430×932` `pointer: coarse`, `vi`/`zh-TW`/`en`, Light/Dark):** Header mobile chỉ 1 thanh sticky `56px`, `MobileBottomNav` 5 mục không tràn nhãn trên cả `vi`/`zh-TW`/`en` và mở được Unified Drawer từ nút `Thêm`; tại `360×800`, `TodayFocus` lộ trong màn hình đầu, thứ tự đọc mobile đúng `1→7`, `CourseHistoryCard` ảnh `w-16` bên trái tiêu đề, số bài cùng hàng nút `Bắt đầu`, `SegmentedControl` không thừa khoảng trống/mất nền số đếm và hiện đủ 4 nút lọc trạng thái, không có scroll-trap `< lg`.

- [ ] **B8** — Để dashboard mở qua mốc cập nhật 60 giây. Trước đây nhịp đồng hồ cập nhật state ở gốc dashboard. Giờ `LiveGreetingClock` tự cập nhật và tạm dừng khi ẩn tab. Dùng React Profiler qua một nhịp để kiểm tra phần thẻ không render lại do đồng hồ, rồi ẩn tab để kiểm tra đồng hồ ngừng cập nhật định kỳ và hiện tab lại để kiểm tra thời gian được đồng bộ lại.
- [ ] **B10** — Mở dashboard (`useLearnerDashboard`) trên mạng chậm rồi rời màn hình hoặc đổi trạng thái phiên. Trước đây lần đọc được khởi động qua timer 0 ms. Giờ vòng đời đọc khởi động trực tiếp và dọn yêu cầu đang chạy qua AbortSignal. Kiểm tra trong Network rằng yêu cầu đang chạy bị hủy và phản hồi trễ không cập nhật màn hình mới.

- [ ] Cho yêu cầu lộ trình trả lỗi trong khi dashboard trả thành công, kiểm tra màn hình báo lỗi và có thể thử lại. Mở hồ sơ trên mạng chậm rồi rời trang. Kiểm tra khung chờ cột khảo sát và trạng thái nút khi gửi biểu mẫu.

Trong hồ sơ, người dùng có thể chủ động bắt đầu hoặc tiếp tục khảo sát tính cách, xem lịch sử và quản lý đồng ý đóng góp thống kê. Hồ sơ hiển thị MBTI tự khai riêng khi cài đặt hiện có cho phép. [FL-29](FL-29-personality-assessment.md)

- [ ] **Happy path** — Tải dashboard và thử chỉnh hồ sơ.
- [ ] **Validation** — Tên rỗng/sai/quá dài.
- [ ] **Mất mạng hoặc timeout** — Timeout ở đọc dashboard.
- [ ] **Phân quyền** — User khác bị từ chối cập nhật ngoài quyền.
- [ ] **Thao tác lặp** — Gửi lưu lặp khi tải.
- [ ] **Dữ liệu cũ hoặc rỗng** — Enrollment cũ hoặc rỗng.
- [ ] **Ca đặc thù** — Kiểm tra summary và ghi nhận giới hạn sửa hồ sơ.

### Ca hồi quy đã chạy trên worktree

- [x] **PASS** · B-007/B-012 · Jest admin-courses.e2e-spec.ts kiểm chủ hồ sơ và completedLessonCount.
- [x] **PASS** · B-007/B-012 · Playwright mock lưu và reload hồ sơ, hiển thị số liệu và retry khi API trả 503.
