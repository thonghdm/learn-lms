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

Dashboard trên mobile không phụ thuộc vào yêu cầu lộ trình. Khi rời Tổng quan học tập, yêu cầu tải khóa đang chạy bị hủy. Hồ sơ giữ biểu mẫu chỉnh sửa khi chuyển mục và báo trạng thái lưu.

## Đồng bộ Design System Phase 1

`/dashboard` sử dụng thống nhất Brand v2 toàn cục (`:root`/`.dark` trong `globals.css` sau Phase 5; trước đó kích hoạt qua `LearnerThemeScope` `data-brand="v2"`) và các primitive dùng chung (`SegmentedControl`, `Badge dot`, `CourseCover`, `.interactive-card`, `.interactive-row`) theo [DESIGN.md](../../DESIGN.md).

- **Điều kiện tái hiện trước khi sửa:** Dark mode `--destructive-soft` `#762020` với chữ `#ef4444` chỉ đạt 2,79:1 ở KPI quá hạn; huy hiệu đếm số bài tập bị gắn chấm tròn; hàng khóa học bắt buộc thiếu `.interactive-row`; thẻ việc hôm nay và bài tập/kiểm tra dùng `Sparkles`, gradient, eyebrow IN HOA giãn chữ và thanh viền một bên `border-l-[3px]`. Ở đợt rà soát Phase 1 tiếp theo: `Button` mất vòng focus bàn phím do `outline-none` trong Tailwind v4; dòng tiến độ bắt buộc/tự chọn của lộ trình trong `ProgramHistoryRow` bị cắt bằng `truncate` trên màn hình hẹp (360px); hai nhóm lọc `SegmentedControl` ở `CourseHistoryCard` dùng trùng `aria-label` (và `MandatoryCoursesCard` dùng trùng tiêu đề thẻ); các nút hành động và bộ lọc `sm` chỉ cao 32px trên desktop.
- **Hành vi đúng sau khi sửa** Nhãn hạn dùng CalendarClock theo trạng thái. KPI tĩnh và hàng công việc có focus. Trên mobile, bộ lọc danh sách thuộc /dashboard/courses.

- **Phase 1.5 Mobile-first UX (`/dashboard` và Shell):**
  - *Điều kiện tái hiện trước khi sửa:* `MainNav` (`64px`) + `LearningCenterShell` (`48px`) chồng hai thanh sticky trên cùng (`112px`), góc phải header mobile nhồi 4 nút, menu mobile thiếu 6 mục Learning Center; trên `/dashboard` mobile, bài tập và bài kiểm tra bị đẩy xuống sau lịch sử khóa học, 4 vùng `max-h overflow-y-auto` tạo scroll-trap, ảnh bìa `w-16` đứng lẻ một dòng trên đầu thẻ, nút ở `PendingHomeworkCard` & `LearnerAssessmentsCard` ép `w-full`; thanh `SegmentedControl` loại bị kéo giãn thừa khoảng xám trên nền `muted` làm mất nền tròn số đếm chưa chọn, và nhóm lọc 4 trạng thái bị `overflow-x-auto` che mất mục cuối (`Chưa bắt đầu`).
  - *Hành vi hiện tại* MainNav mobile 56px kèm menu chung. MobileBottomNav cao 60px (`data-mobile-bottom-nav`) cộng vùng an toàn; phần đệm đáy tương ứng nằm ở `Footer` khi thanh đáy hiển thị trên `< md` để không tạo khoảng nền trống phía trên `Footer`, còn nội dung trang giữ khoảng đệm `16px`. Khi bàn phím hoặc hộp thoại mở, thanh đáy ẩn.

## Phase 2.5 · Bố cục mobile và nhãn dùng chung

Bố cục mobile từng ảnh hưởng cả desktop. Thử các bước dưới đây ở 767px. Tại 768px và 1280px, so sánh bố cục và thao tác với e6a2505. Trên cả hai phiên bản, kiểm tra [nhãn](../../DESIGN.md) đậm vừa, không bị cắt hoặc lẫn với mô tả. Từ 48rem, Dashboard giữ bộ lọc lịch sử và lộ trình. Hồ sơ giữ ba tab. Kiểm tra nhãn KPI và trường hồ sơ ở độ đậm 600 bằng [Playwright](../../frontend/tests/mobile-layout.spec.ts).

Trên mobile, trước đây Dashboard lặp bộ lọc của thư viện, còn Profile tải danh sách khi chỉ cần sửa tài khoản. Dashboard nay chỉ đọc /learner/dashboard, hiện tối đa ba khóa theo enrolledAt giảm dần. Xem tất cả tới /dashboard/courses. KPI và việc cần làm đứng trước các khóa trên mobile. Thư viện dùng hàng có tên, số bài, phần trăm và trạng thái. Học tiếp và chứng chỉ có đích riêng.

## Bố cục 2 cột độc lập trên desktop và ưu tiên trên tablet

- **Điều kiện tái hiện trước khi sửa:**
  - Desktop/Tablet: `LearnerDashboardView` tách phần thân thành hai khối `grid` riêng (Two-Band Grid). Khi `PendingHomeworkCard` trả về `null` hoặc cột trái cao hơn nhiều, `SkillDistributionCard` bị đẩy xuống ngang mép trên của `CourseHistoryCard`, tạo khoảng trống lớn dưới `LearnerAssessmentsCard`. Đồng thời `.container-page` dùng `sm:py-8` tạo khoảng đệm đáy `32px` phía trên sticky footer.
  - Mobile (`< 768px`): `LearningCenterShell` đặt `pb-[calc(3.75rem+env(safe-area-inset-bottom))]` nằm phía trên `<Footer />`, cộng với `py-4 sm:py-8` ở `mobile/LearnerDashboardView` tạo khoảng nền trống `76–92px` giữa thẻ cuối và `Footer`, đồng thời `mobile/LearnerDashboardView` còn sót class `grid`/`contents`/`order-*` và `mobile/LearnerAssessmentsCard` giữ wrapper `pt-0.5` rỗng trên `< sm` khi không có hạn nộp.
- **Hành vi đúng sau khi sửa:**
  - Desktop (`>= 1024px`) & Tablet (`768–1023px`): Gộp thành một CSS Grid duy nhất (`items-start`) với hai cột `flex flex-col` độc lập chiều cao trên desktop (tỷ lệ `2fr : minmax(20rem, 1fr)`, `gap-6` = `24px`), và 1 cột `contents` (`gap-4` = `16px`) trên tablet theo thứ tự ưu tiên `TodayFocus` → `MandatoryCoursesCard` → `PendingHomeworkCard` & `LearnerAssessmentsCard` → `CourseHistoryCard` → `SkillDistributionCard`. `PendingHomeworkCard` đặt cùng nhóm với `LearnerAssessmentsCard` nên khi trả về `null` không sinh khoảng trống. Sticky footer giữ nguyên với `pb-6` (`24px`).
  - Mobile (`< 768px`): `mobile/LearnerDashboardView` dùng `flex flex-col gap-4` và `py-4` (`16px` đồng nhất trên toàn dải `320–767px`, không còn class `grid`/`contents`/`order-*`); khi `MandatoryCoursesCard`, `PendingHomeworkCard` hoặc `LearnerAssessmentsCard` vắng mặt thì không phát sinh khoảng trống; `mobile/LearnerAssessmentsCard` ẩn hẳn wrapper hạn nộp khi không có ngày trên `< sm`; phần đệm đáy nhường cho `MobileBottomNav` được chuyển từ `LearningCenterShell` sang `Footer` (`max-md:[body:has([data-mobile-bottom-nav])_&]:pb-[calc(4.75rem+env(safe-area-inset-bottom))]`), đưa `Footer` sát `16px` ngay dưới thẻ cuối và nổi rõ phía trên `MobileBottomNav`.

## Checklist QA

- [ ] Với 0, 1, 3 và 6 khóa, kiểm tra số hàng lần lượt là 0, 1, 3 và 3. Thử cả khi chỉ có lộ trình. Mở Tài khoản → Chỉnh sửa hồ sơ, nhập tên, quay lại rồi mở lại và kiểm tra bản nháp. Thử đổi mật khẩu và tùy chọn thông báo. Mở Tổng quan học tập mới tải số bài, tác giả, mô tả và liên kết chi tiết. Khóa học của tôi dẫn thẳng tới thư viện.

- [ ] Ở 320–430px, thử chạm tiêu đề khóa, phần tiến độ và mũi tên. Kiểm tra liên kết chứng chỉ độc lập và không có nút điều hướng lặp ở đáy hàng.

- [ ] Kiểm tra focus bàn phím, giảm chuyển động, tên truy cập và trạng thái đang chọn trong bộ lọc thư viện. Xem nhãn dài trong cả ba ngôn ngữ.
- [ ] Kiểm tra Dark mode ở KPI quá hạn và nhãn quá hạn (`destructive` trên `destructive-soft`) đạt tương phản ≥ 4,5:1, huy hiệu đếm bài tập không có chấm, và bìa trống đồng bộ với `/courses`.

- [ ] So sánh /dashboard và /dashboard/courses ở chế độ sáng và tối. Cả hai dùng Brand v2 và có trạng thái chờ, lỗi, rỗng.
- [ ] Kiểm tra nhãn ở thanh đáy 5 mục trên 360–430px và mở Thêm. Cuộn tới cuối danh sách dài, đảm bảo nội dung cuối không bị che.

- [ ] **B8** — Để dashboard mở qua mốc cập nhật 60 giây. Trước đây nhịp đồng hồ cập nhật state ở gốc dashboard. Giờ `LiveGreetingClock` tự cập nhật và tạm dừng khi ẩn tab. Dùng React Profiler qua một nhịp để kiểm tra phần thẻ không render lại do đồng hồ, rồi ẩn tab để kiểm tra đồng hồ ngừng cập nhật định kỳ và hiện tab lại để kiểm tra thời gian được đồng bộ lại.
- [ ] **B10** — Mở dashboard (`useLearnerDashboard`) trên mạng chậm rồi rời màn hình hoặc đổi trạng thái phiên. Trước đây lần đọc được khởi động qua timer 0 ms. Giờ vòng đời đọc khởi động trực tiếp và dọn yêu cầu đang chạy qua AbortSignal. Kiểm tra trong Network rằng yêu cầu đang chạy bị hủy và phản hồi trễ không cập nhật màn hình mới.

- [ ] Mở hồ sơ trên mạng chậm, thử lại khi đọc hồ sơ lỗi và kiểm tra khung chờ khi mở khảo sát. Lỗi thư viện không làm Dashboard ngừng hiển thị.

Trong hồ sơ, người dùng có thể chủ động bắt đầu hoặc tiếp tục khảo sát tính cách, xem lịch sử và quản lý đồng ý đóng góp thống kê. Hồ sơ hiển thị MBTI tự khai riêng khi cài đặt hiện có cho phép. [FL-29](FL-29-personality-assessment.md)

- [ ] **Happy path** — Tải dashboard và thử chỉnh hồ sơ.
- [ ] **Validation** — Tên rỗng/sai/quá dài.
- [ ] **Mất mạng hoặc timeout** — Timeout ở đọc dashboard.
- [ ] **Phân quyền** — User khác bị từ chối cập nhật ngoài quyền.
- [ ] **Thao tác lặp** — Gửi lưu lặp khi tải.
- [ ] **Dữ liệu cũ hoặc rỗng** — Enrollment cũ hoặc rỗng.
- [ ] **Ca đặc thù** — Kiểm tra summary và ghi nhận giới hạn sửa hồ sơ.
- [ ] **Bố cục dashboard desktop/tablet/mobile (`dashboard-layout.spec.ts`)** — Khi `pendingHomework` rỗng hoặc nhiều dữ liệu, khoảng cách giữa `LearnerAssessmentsCard` và `SkillDistributionCard` trên desktop (`>= 1024px`) đúng `24px` (không còn khoảng chết của Two-Band Grid); trên tablet (`768–1023px`) xếp 1 cột `16px` với bài tập/kiểm tra đứng trước lịch sử khóa học; trên mobile (`390×844` và `767×900`) xếp 1 cột `16px`, không có khoảng trống thừa phía trên `Footer` và `Footer` chừa khoảng dưới `>= 76px` cho `MobileBottomNav`; thanh điều hướng `LearningCenterShell` khớp hiệu ứng hover/nhấn `SegmentedControl` và `<Card>` tĩnh không còn `shadow-xs` mặc định ([FE Sync Checklist](../../DESIGN.md#19-fe-sync-checklist-bắt-buộc-chuẩn-đối-chiếu-từ-dashboard--courses)); padding đáy `24px` trên desktop/tablet, sticky footer giữ nguyên, kiểm tra cả Light và Dark mode.

### Ca hồi quy đã chạy trên worktree

- [x] **PASS** · B-007/B-012 · Jest admin-courses.e2e-spec.ts kiểm chủ hồ sơ và completedLessonCount.
- [x] **PASS** · B-007/B-012 · Playwright mock lưu và reload hồ sơ, hiển thị số liệu và retry khi API trả 503.

## Hồi quy tương tác dùng chung

Trên desktop, rê vào thẻ việc hôm nay từng làm thẻ nhấc lên nhưng bấm ngoài nút Mở không điều hướng. CardAction nay mở cùng đích trên toàn thẻ. Thử bấm góc thẻ và Enter trên link. Kiểm tra KpiCard đứng yên, DeadlineChip giữ đúng hạn và ActionLink ở tiêu đề mở đúng danh sách. Xem [checklist FE](../FE_CHECKLIST.md) và [tổng quan](../PROJECT_OVERVIEW.md).

### Chân thẻ dạng lưới

Mở /dashboard/courses ở dạng lưới. Kiểm tra Bắt đầu, Tiếp tục và Học lại giữ đúng đích. Nút chứng chỉ trên khóa đã hoàn thành vẫn là liên kết riêng. Trước đây chân thẻ thư viện và tổ chức có thêm icon đầu và thiếu gạch chân so với danh mục. Kiểm tra [CardFooterAction](../FE_CHECKLIST.md) canh phải, chỉ có mũi tên cuối, gạch chân khi hover và bỏ gạch chân khi rời chuột. Khi giảm chuyển động, mũi tên đứng yên.

## Đồng nhất thanh công cụ web Learner List Centers

- **Điều kiện tái hiện trước khi sửa:** Trên phiên bản web (`>= 768px`), các trang danh sách của học viên sắp xếp thanh công cụ không đồng nhất với `/courses` (`RegistrationCenterView.tsx`): `/dashboard/courses` đặt `SegmentedControl` loại trước ô tìm kiếm và đặt nút lưới/danh sách kẹp giữa hai bộ lọc; `/dashboard/certificates` đặt bộ lọc nguồn lên `<header>` bên cạnh nút CTA còn ô tìm kiếm rớt xuống một dòng riêng; `/dashboard/assessments` đặt tab chính lên `<header>` và đẩy ô tìm kiếm sang phải; `/dashboard/notifications` đặt bộ lọc trước ô tìm kiếm.
- **Hành vi đúng sau khi sửa:** Cả 4 trang (`/dashboard/courses`, `/dashboard/certificates`, `/dashboard/assessments`, `/dashboard/notifications`) đều dùng nhịp `.container-page space-y-4 py-4 sm:space-y-6 sm:py-8`, `<header>` chỉ giữ tiêu đề, mô tả và CTA cấp trang (nếu có), còn thanh công cụ web xếp đồng nhất từ trái sang phải: `[Tìm kiếm (md:w-64)] → [SegmentedControl chính (surface="muted")] → [SegmentedControl phụ (surface="card")]` và cụm phải `[Lưới/Danh sách]` (khi có).
- **Ca kiểm tra hồi quy:** Mở cả 4 trang ở `1280px` và `768px` (Light/Dark, `vi`/`zh-TW`/`en`), đối chiếu với `/courses`: ô tìm kiếm luôn đứng đầu bên trái, các `SegmentedControl` nối tiếp theo thứ tự chính (`muted`) → phụ (`card`), nút chế độ xem canh phải, không có `SegmentedControl` nằm trong `<header>`.

### Hồi quy màu nút trong hàng

Mở /dashboard/courses, chọn danh sách và rê chuột từ tên khóa chưa bắt đầu sang nút Bắt đầu. Khi chỉ trỏ vào hàng, nút dùng nền thẻ. Trước đây nút và hàng cùng dùng màu hover nên khó thấy ranh giới. Kiểm tra ở cả giao diện sáng và tối. Khi trỏ vào nút, nền nút phải khác nền hàng. Khi rời hàng, màu trở về ban đầu. Xem [checklist FE](../FE_CHECKLIST.md).

### Đối chiếu đăng ký và duyệt

Hồ sơ loại CANCELLED và giữ khóa nội bộ đã xuất bản còn ACTIVE. Kiểm tra nghĩa vụ AUTO_ENROLL theo các đơn vị tổ tiên giống luồng hủy. Xem [FL-03](FL-03-enrollment.md).

## Đợt kiểm toán và khắc phục FL-05 (14/12/2026)

Xem chi tiết tại [Báo cáo kiểm toán FL-05](../FL-05-AUDIT-AND-IMPLEMENTATION-PLAN.md).

- **Điều kiện tái hiện trước khi sửa:**
  - Đổi tài khoản trên `/dashboard` hoặc `/profile` vẫn giữ dữ liệu tài khoản cũ hoặc tùy chọn thông báo trong `localStorage` của tài khoản trước; `ProfilePersonality` không reset state theo `profile.id`.
  - `GET /learner/dashboard` chưa áp dụng `visibleLearningCourse(userId)` cho khóa nội bộ, đọc toàn bộ rule `AUTO_ENROLL` / `AssessmentAssignment` trước khi lọc audience, trả `nextLessonId` cho khóa bắt buộc chưa ghi danh, liệt kê bài tập `RETURNED` đã quá `resubmitDueAt`, chưa cộng `AssessmentAttemptGrant`/`AssessmentTimer` hết hạn, và chưa trả `hasCertificate` thật.
  - `GET /enrollments/my-courses` và `TodayFocus` từng dựa vào `progress >= 100` / `0 < progress < 100` thay vì `computeCourseProgress` (khóa 100% bài học nhưng chưa xong bài tập/kiểm tra bắt buộc bị tính nhầm là hoàn thành).
  - `PUT /users/profile` cho phép tên toàn khoảng trắng; desktop `/profile` tự động gọi `/enrollments/my-courses` ngay khi mở tab Tài khoản.
- **Hành vi đúng sau khi sửa:**
  - `useLearnerDashboard`, `useNotificationRealtime` (`lets-learn:notification-prefs:${userId}`), `/profile` (`[userId]`, `key={profile.id}`, hủy `PUT /users/profile` khi đổi user) cô lập dữ liệu và hủy request cũ khi đổi tài khoản hoặc đăng xuất, đồng thời giữ state khi làm mới token cùng tài khoản.
  - `GET /learner/dashboard` và `GET /enrollments/my-courses` dùng chung `visibleLearningCourse(userId)` và `computeCourseProgress`; `/profile` kiểm tra `completed === true` (không fallback `progress >= 100`); `courseHistory` chỉ hiện nút chứng chỉ khi `hasCertificate === true`; `useLearnerDashboard` tách `programsResource` với `preserveDataOnError: true`, ẩn đếm `0` gây hiểu nhầm và hiển thị lỗi/thử lại cục bộ ở tab Lộ trình khi `/learner/my-courses` thất bại.
  - **Trạng thái FL-05:** **COMPLETED — READY FOR MERGE** (sau `fix/fl-04-programs-my-courses` `75421d3`).
  - `PUT /users/profile` và form hồ sơ chặn tên toàn khoảng trắng (400 / giữ bản nháp); desktop `/profile` chỉ tải `/enrollments/my-courses` khi mở tab Tổng quan hoặc Khóa học.
- **Ca kiểm tra hồi quy:** `backend/test/dashboard-profile-fl05.e2e-spec.ts` (5/5 ca PostgreSQL riêng), `admin-courses.e2e-spec.ts` (2/2 ca B-007/B-012), và `frontend/tests/fl05-dashboard-profile.spec.ts` (7/7 ca Playwright mock) + `dashboard-layout.spec.ts` (19/19 ca).

## Đối chiếu FL-06 ngày 15/12/2026

Khóa không bài từng được tính hoàn thành từ 100% lịch sử. Kiểm tra giữ tỷ lệ hiển thị, trạng thái IN_PROGRESS và KPI hoàn thành không tăng. Xem [QA bài học](FL-06-lesson.md).

## Hồi quy [FL-07](FL-07-homework.md)

Bài bị trả chỉ xuất hiện trong việc cần làm khi còn lượt, đúng lịch, chương đã mở và không chờ xóa. Kiểm tra trước và sau khi cấp thêm lượt.

### Đối chiếu [FL-17](FL-17-training-rules.md)

GROUP chỉ xét vai trò và cây đơn vị, INDIVIDUAL chỉ xét userIds. Kiểm tra học viên vừa rời đơn vị cuối, không có vai trò, hai nguồn khác hạn và nguồn không hạn. Loại nguồn ARCHIVED, giữ kết quả học và đếm một lần mỗi khóa.
