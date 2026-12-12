# Kế hoạch triển khai Phase 1.5: Mobile-first UX Pass (3 route Phase 1 + Tiêu chuẩn Mobile UX)

> **Trạng thái:** Đã duyệt toàn bộ quyết định `D-M1` đến `D-M10` (2026-12-12). Sẵn sàng triển khai theo 2 đợt (Dừng duyệt sau Đợt 1).
> **Ngày lập:** 2026-12-12.
> **Nhánh & mốc nền:** `feat/learner-dashboard-redesign` (commit `e0decfa` + 5 tệp đang chỉnh cục bộ được bảo toàn nguyên vẹn).
> **Tài liệu tham chiếu:** [AGENTS.md](../../../AGENTS.md) · [DESIGN.md](../../../DESIGN.md) · [PRODUCT.md](../../../PRODUCT.md) · [Kế hoạch Phase 1](2026-12-12-design-system-foundation.md) · [Kế hoạch Full Rollout (Phase 2–5, tạm dừng)](2026-12-12-design-system-full-rollout.md).
> **Khóa phạm vi:** Tạm dừng Phase 2. Không thay đổi API, Prisma schema, database, business logic, phân quyền RBAC/OrgUnit/Proctor hay sửa đổi khóa i18n hiện có (chỉ bổ sung khóa mới khi cần cho nhãn Mobile UX trên đủ 3 file `vi`, `zh-TW`, `en`).

---

## 1. Audit hiện trạng dựa trên mã nguồn thực tế

### 1.1 Trạng thái Git & 5 tệp chưa commit bắt buộc bảo toàn

Kết quả đối chiếu `git status -sb` và `git diff` ngày 2026-12-12 cho thấy working tree đang có 5 tệp đã sửa từ đợt tinh chỉnh chiều cao thanh công cụ `/courses` sau commit `e0decfa`:

| Tệp chưa commit | Thay đổi hiện có | Cách xử lý trong Phase 1.5 |
| --- | --- | --- |
| `frontend/components/ui/segmented-control.tsx` | Khung ngoài `h-9` (36px) cho `size="sm"` (`gap-0.5`), `h-10` (40px) cho `size="default"` (`gap-1`), `p-[3px]`, `[@media(pointer:coarse)]:h-auto`; nút con `h-full` trên desktop (`28px`/`32px`) và `min-h-11` (`44px`) trên cảm ứng | **Giữ nguyên hoàn toàn**, không reset/revert hay ghi đè |
| `frontend/components/learner/RegistrationCenterView.tsx` | Truyền `size='sm'` cho `typeTabs` (`SegmentedControl`) để đồng bộ chiều cao 36px với ô tìm kiếm và sắp xếp | **Giữ nguyên** và xây tiếp bố cục mobile trên nền diff này |
| `DESIGN.md` | Cập nhật §8.3 mô tả quy chuẩn `SegmentedControl` `h-9`/`h-10` khớp thanh công cụ 36px | **Giữ nguyên** và bổ sung thêm mục Mobile UX Standards ở `T1.5.8` |
| `docs/PROJECT_OVERVIEW.md` | Cập nhật dòng tổng quan Phase 1 khớp `SegmentedControl` `h-9` 36px | **Giữ nguyên** và bổ sung cập nhật Phase 1.5 ở `T1.5.8` |
| `docs/flows/FL-02-catalog.md` | Ghi nhận sửa lỗi căn chỉnh chiều cao thanh công cụ `/courses` | **Giữ nguyên** và bổ sung mục Phase 1.5 ở `T1.5.8` |

### 1.2 Kiểm kê vấn đề Mobile thực tế theo tệp và dòng

| Khu vực | Tệp & vị trí thực tế | Vấn đề trên Mobile (`360px`–`430px`, cảm ứng) | Mức độ |
| --- | --- | --- | --- |
| Viewport & Safe Area | `frontend/app/layout.tsx:37-42` | `viewport` chỉ khai báo `themeColor`, thiếu `viewportFit: "cover"` nên `env(safe-area-inset-bottom)` trả `0px` trên thiết bị có Home indicator | Cao |
| Header & Shell chồng sticky | `frontend/components/layout/main-nav.tsx:81, 199-272` + `frontend/components/learner/LearningCenterShell.tsx:41-77` | `MainNav` (`h-16` = 64px) + `LearningCenterShell` (`h-12` = 48px) tạo **2 thanh sticky chồng nhau 112px** trên màn hình điện thoại | Cao |
| Mobile Header chật & Dropdown cũ | `main-nav.tsx:199-272, 275-340` | Trên `360px`, góc phải nhồi 4 nút (`Ngôn ngữ`, `Theme`, `Chuông`, `Menu`). Menu mở ra dạng `absolute top-16` không có nền mờ, không khóa cuộn nền và thiếu 6 mục của Learning Center | Cao |
| Thanh tab cuộn ngang ẩn | `LearningCenterShell.tsx:45-75` | 6 mục xếp trong `no-scrollbar overflow-x-auto` không có chỉ dấu cuộn → dễ bỏ sót mục cuối; vùng chạm chỉ ~`32px` (< `44px`); focus vẫn dùng `outline-none ring-2`; badge đếm dùng `text-[10px]` (`L69`) và `text-[9px]` (`main-nav.tsx:249`) | Cao |
| `/courses` Above-the-fold | `RegistrationCenterView.tsx:140-202` | Trên `< xl`, cụm lọc phình thành **4 tầng dọc** (Search → Type → Enrollment → Sort + ViewMode), chiếm gần trọn màn hình đầu tiên trước khi thấy khóa học đầu tiên | Cao |
| `/courses` Card mobile | `RegistrationCenterView.tsx:224-358, 360-436` | Dạng lưới 1 cột dùng ảnh `aspect-[16/10]` rất cao; dạng danh sách mobile xếp `flex-col` vẫn chiếm chiều cao lớn | Trung bình |
| `/courses` Phân trang tràn ngang | `frontend/components/ui/pagination-bar.tsx:130-165` | Chế độ full render tới 7 nút (`<`, 5 số, `>`). Trên cảm ứng `[@media(pointer:coarse)]:min-w-11` (`44px`), `7 × 44 + 6 × 4 = 332px` > `328px` vùng chứa tại `360px` → **tràn ngang** | Nghiêm trọng |
| `/courses/[id]` Sticky CTA & Trạng thái | `frontend/components/courses/course-detail-content.tsx:222-605` | Cột `<aside>` chỉ đặt cạnh phải từ `lg:`; trên mobile, người học phải cuộn hết Hero + Tabs + Chương trình học mới thấy nút hành động chính. Ngoài ra, trạng thái `requestStatus === "REJECTED"` chưa hiện nhãn bị từ chối rõ cạnh nút gửi lại | Cao |
| `/courses/[id]` Tabs & Lý do khóa | `course-detail-content.tsx:273, 361` | `TabsList` khóa `h-11` (`44px`) trong khi `TabsTrigger` trên `pointer: coarse` có `min-h-11` + padding `8px` = `52px` → tràn khung tab. `chapterLockedNotice` dùng `hidden sm:inline` làm mất lý do khóa chương trên mobile | Cao |
| Dialog Đánh giá & Khảo sát | `dialog.tsx:61, 67`, `CourseReviewDialog.tsx:155, 222`, `CourseSurveyDialog.tsx:201, 292, 344, 374` | Nút đóng `DialogContent` chỉ `size-8` (`32px`). `CourseReviewDialog`/`CourseSurveyDialog` dùng `max-h-[90vh]` (không theo `dvh` khi bàn phím ảo mở), nút footer cuộn trôi theo nội dung dài, thang `1–10` `flex-wrap` ra hàng lẻ `7+3`, lựa chọn chưa đảm bảo `min-h-11`, nút chọn sao/điểm thiếu `focus-visible:outline-solid` | Trung bình |
| `/dashboard` Thứ tự ưu tiên | `LearnerDashboardView.tsx:166-311` | `PendingHomeworkCard` và `LearnerAssessmentsCard` nằm trong `<aside>` nên trên mobile bị đẩy xuống **sau** `CourseHistoryCard` | Cao |
| `/dashboard` Hàng khóa & Scroll-trap | `MandatoryCoursesCard.tsx:91, 106, 258-321`, `CourseHistoryCard.tsx:182, 201, 240-315, 358-433`, `PendingHomeworkCard.tsx:56, 162`, `LearnerAssessmentsCard.tsx:86, 271, 281` | Ảnh bìa `w-16` đứng lẻ 1 dòng ở trên cùng trên `< sm`; 4 vùng `max-h-[26..34rem] overflow-y-auto` tạo scroll-trap khi vuốt dọc; nút ở `PendingHomeworkCard` & `LearnerAssessmentsCard` ép `w-full` nặng nề | Cao |
| `Sheet` primitive | `frontend/components/ui/sheet.tsx:39-53` | Chỉ hỗ trợ trượt từ phải (`right`), dùng `bg-background` thay vì `bg-popover`, nút đóng `p-1.5` (~`28px`), focus dùng `outline-none ring-2` | Trung bình |

### 1.3 Kiểm kê toàn bộ điểm gọi `Sheet`, `PaginationBar` và lý do thực tế cho `useVirtualKeyboardOpen`

1. **6 điểm gọi `Sheet` (`frontend/components/ui/sheet.tsx`):**
   - `frontend/components/admin/AdminSubNav.tsx:109` (`className='max-w-xs'`)
   - `frontend/components/admin/assessments/AssessmentEditDrawer.tsx:567` (`className="admin-console-theme sm:max-w-2xl"`)
   - `frontend/components/admin/courses/CourseQuickViewDrawer.tsx:79` (mặc định)
   - `frontend/components/learner/assessment/AssessmentResultView.tsx:409` (`className="w-[320px] p-4"`)
   - `frontend/components/learner/assessment/ExamMobileControls.tsx:87` (`className="w-[330px] p-4"`)
   - `frontend/components/learner/assessments-center/HomeworkDetailSheet.tsx:36` (`className="max-w-2xl p-0"`)
   - *Kết luận kỹ thuật:* Không điểm gọi nào truyền `side`, nên mặc định `side = "right"` tương thích ngược 100%; đổi nền sang `bg-popover` tương thích cả `.admin-console-theme` lẫn Brand v2; tăng `pr-14` cho `SheetHeader` để tiêu đề không đè nút đóng `44px` trên cảm ứng.

2. **8 điểm gọi `PaginationBar` (`frontend/components/ui/pagination-bar.tsx`):**
   - Chế độ `compact` (`LearnerPagination.tsx:17` dùng trong `MandatoryCoursesCard`, `CourseHistoryCard`, `LearnerAssessmentsCard`): đã là dạng compact, giữ nguyên.
   - Chế độ full (7 điểm gọi): `RegistrationCenterView.tsx:440`, `MyCoursesView.tsx:247`, `AssessmentsCenterView.tsx:60`, `CertificatesCenterView.tsx:400`, `NotificationsCenterView.tsx:435`, `CourseReviewsTab.tsx`, `CourseSurveyTab.tsx`. Chuyển `< sm` sang compact (`Trước — Trang X/Y — Sau`) và giữ full bar ở `>= sm` xử lý dứt điểm lỗi tràn ngang `360px` cho cả 7 màn hình mà không làm thay đổi desktop.

3. **2 trường hợp thực tế chứng minh cần `useVirtualKeyboardOpen` trên 3 route Phase 1:**
   - `/courses/[id]` (`course-detail-content.tsx:609` → `CourseHomeworkPanel` → `HomeworkSubmissionComposer.tsx:148`): học viên đã ghi danh có `<Textarea>` nộp bài tập ngay trên trang; khi mở bàn phím ảo trên Android/iOS, `StickyBottomBar` (`fixed bottom-0`) sẽ trồi lên trên bàn phím chiếm ~68px vùng soạn bài nếu không ẩn.
   - `/courses` (`RegistrationCenterView.tsx:144`): ô tìm kiếm `<Input>` khi mở bàn phím ảo trên Android đẩy `MobileBottomNav` (`fixed bottom-0`) lên trên bàn phím che kết quả tìm kiếm đầu tiên.
   - *Kết luận kỹ thuật:* Giữ `useVirtualKeyboardOpen` gọn (~25 dòng, lắng nghe `visualViewport` chênh > `140px` khi `activeElement` là phần tử nhập liệu, mặc định `false` khi không hỗ trợ).

---

## 2. So sánh các lựa chọn UX quan trọng

### 2.1 Điều hướng Mobile (`D-M1`)

| Tiêu chí | Phương án A (Khuyến nghị): Mobile Header `56px` + Bottom Nav 5 mục (trên Learning Center) + Drawer | Phương án B: Mobile Header `56px` + Unified Drawer (không Bottom Nav) | Phương án C (Loại): Giữ 2 thanh sticky + thêm mép mờ cuộn ngang |
| --- | --- | --- | --- |
| Chiều cao sticky trên cùng | **56px** (giảm 56px so với 112px hiện tại) | **56px** | 112px (không giải quyết vấn đề chiếm chỗ) |
| Khả năng tìm thấy 6 mục học tập | Rất cao: 4 mục chính + nút "Thêm" ở đáy màn hình, trong tầm ngón tay cái | Trung bình: mọi chuyển tab đều tốn 2 chạm (mở Drawer → chọn mục) | Thấp: vẫn phụ thuộc người dùng tự cuộn ngang |
| Xung đột với Sticky CTA `/courses/[id]` | **Không xung đột:** `MobileBottomNav` chỉ render trong `LearningCenterShell` (`/dashboard*`, `/courses`), không render ở `/courses/[id]` | Không xung đột | N/A |
| Độ phức tạp | Vừa phải: 1 component `MobileBottomNav.tsx` nhỏ, ẩn tự động khi bàn phím ảo mở | Thấp | Thấp |

**Chi tiết 5 slot của `MobileBottomNav` trong `LearningCenterShell`:**
1. **Tổng quan** (`/dashboard` — `LayoutDashboard`)
2. **Khóa của tôi** (`/dashboard/courses` — `BookOpen`)
3. **Thi & Tập** (`/dashboard/assessments` — `ClipboardCheck`)
4. **Đăng ký** (`/courses` — `GraduationCap`)
5. **Thêm** (mở `Sheet` Drawer chứa: Chứng chỉ `/dashboard/certificates`, Thông báo `/dashboard/notifications` + badge số chưa đọc, chuyển Workspace, Hồ sơ, Ngôn ngữ, Giao diện Sáng/Tối, Đăng xuất) — gắn chấm/số chưa đọc trên nút "Thêm" khi có thông báo mới chưa đọc.

### 2.2 Bộ lọc Mobile trên `/courses` (`D-M2`) & Hiển thị mặc định (`D-M3`)

| Tiêu chí | Phương án A (Khuyến nghị): Search + Nút Lọc (badge đếm) + Type `SegmentedControl` ngoài; Enrollment/Sort/ViewMode trong Filter Bottom Sheet + mặc định danh sách ngang `< md` | Phương án B: Accordion lọc tại chỗ + giữ Grid 1 cột |
| --- | --- | --- |
| Nội dung màn hình đầu (`390×844`) | Thấy ngay tiêu đề ngắn + ô tìm kiếm + loại + **2 đến 3 khóa học đầu tiên** | Cụm lọc mở rộng đẩy khóa học ra khỏi màn hình đầu; thẻ `16/10` chỉ hiện 1 khóa |
| Đặt lại bộ lọc | Hiển thị badge số bộ lọc phụ đang bật trên nút Bộ lọc + dải chip đang chọn kèm nút "Đặt lại" chạm 1 lần | Phải kéo lên mở accordion mới thấy nút đặt lại |
| Tính tái sử dụng | `CatalogFilterSheet` tái sử dụng `Sheet side="bottom"` làm mẫu chuẩn cho Phase 2 (`/dashboard/courses`, `/dashboard/assessments`, `/dashboard/notifications`) | Khó tái sử dụng |

### 2.3 Sticky Bottom CTA trên `/courses/[id]` (`D-M4`)

| Tiêu chí | Phương án A (Khuyến nghị): Chung 1 `resolveCourseActionState` + `CourseEnrollmentActions` + `StickyBottomBar` trên `< lg` | Phương án B: Đặt khối CTA ngay dưới Hero (không sticky) |
| --- | --- | --- |
| Tiếp cận CTA khi xem chương trình học | Luôn nằm trong tầm tay cái ở đáy màn hình trên `< lg`; biến mất khi bàn phím ảo hoặc Dialog mở | Khi người học cuộn xem danh sách 10–20 bài học, phải cuộn ngược lên đầu mới bấm Ghi danh được |
| Đồng bộ logic nghiệp vụ | **100% một nguồn sự thật:** Desktop `<aside>` và Mobile `StickyBottomBar` dùng chung một pure function và một component trạng thái | Dễ lệch logic nếu tách 2 chỗ |
| Trùng lặp nút trên mobile | `<aside>` trên `< lg` chỉ hiển thị thông tin khóa học + nút Đánh giá / Khảo sát (khi đủ điều kiện), không lặp lại nút Ghi danh/Tiếp tục học đã nằm ở Sticky Bottom Bar | Không có Sticky Bottom Bar |

### 2.4 Thứ tự ưu tiên Mobile trên `/dashboard` (`D-M5`)

| Tiêu chí | Phương án A (Khuyến nghị): Two-Band CSS Grid (`lg:grid-cols-[minmax(0,2fr)_minmax(20rem,1fr)]`) | Phương án B: Dùng JS `useMediaQuery` sắp xếp lại mảng JSX |
| --- | --- | --- |
| Thứ tự DOM mobile (`< lg`) | 1. Header + KPI ngắn → 2. Việc hôm nay → 3. Khóa bắt buộc → 4. Bài tập cần nộp → 5. Bài kiểm tra → 6. Lịch sử học tập → 7. Phân bổ kỹ năng (khớp chính xác 1→7) | Khớp nhưng gây flicker hydration |
| Bố cục Desktop (`>= lg`) | Hai cột tách 2 băng thẳng hàng: Trái (Việc hôm nay + Bắt buộc / Lịch sử), Phải (Bài tập + Kiểm tra / Kỹ năng), giữ nguyên trải nghiệm Desktop | Giữ nguyên nhưng nặng JS |
| Rủi ro mất state & SSR | **0** — thuần CSS Grid, không mount trùng component | Cao khi đổi kích thước màn hình |

---

## 3. Phương án bố cục Mobile & Wireframes (`390px`)

### 3.1 Mobile Shell (Header `56px` + Bottom Nav 5 mục + Navigation Drawer)

```text
+---------------------------------------+
| [Logo] Let's Learn     [Bell(3)] [=]  | <- 56px sticky header (z-40)
+---------------------------------------+
|                                       |
|          NỘI DUNG TRANG               |
|          (pb-20 khi có BottomNav)     |
|                                       |
+---------------------------------------+
| [Tổng] [Khóa] [Thi&Tập] [Đ.Ký] [Thêm•]| <- 60px + safe-area bottom nav (z-40)
+---------------------------------------+    (chỉ trong LearningCenterShell; ẩn khi bàn phím mở)

Khi bấm [=] hoặc [Thêm•] -> Sheet Drawer (side="right" hoặc "bottom"):
+---------------------------------------+
| Điều hướng & Tài khoản            [X] | <- nút X 44×44px
+---------------------------------------+
| [Chuyển Workspace: Học tập | Quản lý] |
| [Thông báo (3)]  [Chứng chỉ]          |
| [Hồ sơ cá nhân]                       |
|---------------------------------------|
| Ngôn ngữ: [VI] [繁體] [EN]             |
| Giao diện: [Hệ thống] [Sáng] [Tối]    |
| [Đăng xuất]                           |
+---------------------------------------+
```

### 3.2 Trang `/courses` trên Mobile (`390px`)

```text
+---------------------------------------+
| [Logo] Let's Learn     [Bell(3)] [=]  |
+---------------------------------------+
| Trung tâm đăng ký                     |
| 12 khóa học · 2 lộ trình              |
|                                       |
| [🔍 Tìm khóa học, mã...   ] [⚙ Lọc(2)]| <- Hàng 1: Input (16px) + Filter btn (>=44px)
| [ Tất cả (14) | Lộ trình (2) | Khóa ] | <- Hàng 2: SegmentedControl loại
| [Đã đăng ký x] [Phổ biến x]  [Đặt lại]| <- Hiện chỉ khi có lọc phụ
|---------------------------------------|
| +-----------------------------------+ |
| | [Ảnh ] Tiêu đề khóa học dài tối   | | <- Compact Horizontal Card
| | [4:3 ] đa 2 dòng rõ ràng          | |    ảnh w-24 bên trái, không
| | [w-24] 8 bài · 42 học viên        | |    lãng phí chiều cao
| |        [● Đã đăng ký]   Tiếp tục >| |
| +-----------------------------------+ |
| +-----------------------------------+ |
| | [Ảnh ] Lộ trình Tuân thủ 2026     | |
| | [4:3 ] [Lộ trình] · 4 khóa        | |
| | [w-24] [● Chưa đăng ký]     Xem > | |
| +-----------------------------------+ |
|                                       |
| [< Trước]    Trang 1 / 4     [Sau >]  | <- Pagination compact (< sm)
+---------------------------------------+
| [Tổng] [Khóa] [Thi&Tập] [Đ.Ký] [Thêm ]|
+---------------------------------------+

Khi bấm [⚙ Lọc] -> Filter Bottom Sheet (Sheet side="bottom"):
+---------------------------------------+
| Bộ lọc & Sắp xếp                  [X] |
+---------------------------------------+
| Trạng thái đăng ký:                   |
| [Tất cả] [Chưa đăng ký] [Đã đăng ký]  |
| Sắp xếp theo:                         |
| [Thứ tự hiển thị v]                   |
| Chế độ hiển thị:                      |
| [Danh sách gọn]  [Thẻ lưới]           |
+---------------------------------------+
| [Đặt lại]              [Áp dụng (14)] | <- Safe-area footer
+---------------------------------------+
```

### 3.3 Trang `/courses/[id]` trên Mobile (`390px`)

```text
+---------------------------------------+
| [Logo] Let's Learn     [Bell(3)] [=]  |
+---------------------------------------+
| [< Quay lại danh mục]                 |
| +-----------------------------------+ |
| | [Ảnh bìa 16:7]  [● Đã đăng ký]    | |
| |-----------------------------------| |
| | Tiêu đề khóa học                  | |
| | [Tác giả] [42 HV] [8 bài] [120ph] | |
| +-----------------------------------+ |
| [ Giới thiệu ]   [ Chương trình (8) ] | <- TabsList min-h-11 h-auto
| +-----------------------------------+ |
| | 1  Bài mở đầu                  >  | |
| | 2  Quy trình kiểm soát [🔒 Đã khóa] | |
| |    ↳ Hoàn thành bài 1 để mở khóa  | | <- Hiện rõ trên mobile (bỏ hidden sm:inline)
| +-----------------------------------+ |
| +-----------------------------------+ |
| | Quyền lợi & Đánh giá              | | <- Aside thu gọn trên < lg:
| | · 8 bài học  · Có cấp chứng chỉ   | |    chỉ giữ metadata + Review/Survey
| | [★ Đánh giá khóa học] [📋 Khảo sát]| |    (không lặp nút CTA chính)
| +-----------------------------------+ |
|            (đệm pb-28)                |
+---------------------------------------+
| [● Chờ duyệt] / [▶ Tiếp tục học  >]   | <- StickyBottomBar (z-40, safe-area)
+---------------------------------------+    (ẩn khi mở Dialog hoặc bàn phím ảo)
```

### 3.4 Trang `/dashboard` trên Mobile (`390px`)

```text
+---------------------------------------+
| [Logo] Let's Learn     [Bell(3)] [=]  |
+---------------------------------------+
| 1. Trung tâm học tập · Thứ Bảy 12/12  | <- Header + KPI 2×2 gọn để
|    Xin chào, Minh Nguyễn              |    "Việc hôm nay" lộ ngay trong
|    [KPI Giờ] [KPI B.Buộc]             |    màn hình đầu 360×800
|    [KPI Xong][KPI Quá hạn (đỏ soft)]  |    (không dùng order-first)
|                                       |
| 2. Việc hôm nay [● Sắp đến hạn]       |
|    [📅 Hạn 20/12] An toàn thông tin   |
|    [Tiếp tục học ->]                  |
|                                       |
| 3. Khóa học bắt buộc [Theo nhóm|Hạn]  |
|    +-------------------------------+  |
|    | [Ảnh] Bảo mật dữ liệu nội bộ  |  | <- Hàng ngang: ảnh w-16 bên trái,
|    | [w-16][● Quá hạn]             |  |    tiêu đề + badge bên phải
|    | [📅 Quá hạn] · 3/6 bài        |  |
|    | [=====>------]   [Mở khóa ->] |  |
|    +-------------------------------+  |
|                                       |
| 4. Bài tập cần nộp [2]                | <- Đưa lên trước Lịch sử trên mobile
|    (Bỏ scroll-trap max-h; nút gọn)    |
|                                       |
| 5. Bài kiểm tra [3]                   |
|    (Bỏ scroll-trap max-h; nút gọn)    |
|                                       |
| 6. Lịch sử học tập [Khóa học|Lộ trình]|
|    (Hàng ngang ảnh w-16 bên trái)     |
|                                       |
| 7. Phân bổ kỹ năng                    |
+---------------------------------------+
| [Tổng] [Khóa] [Thi&Tập] [Đ.Ký] [Thêm ]|
+---------------------------------------+
```

---

## 4. Danh sách Quyết định Thiết kế (`D-M1` – `D-M10`)

| Mã | Hạng mục | Trạng thái | Phương án khuyến nghị | Phương án thay thế |
| --- | --- | --- | --- | --- |
| **D-M1** | Điều hướng Mobile | Đã duyệt | **Phương án A:** Header đơn `56px` (`Brand` + `Bell` + `Menu Drawer`) + `MobileBottomNav` 5 mục trong `LearningCenterShell` (ẩn ở `/courses/[id]` và ngoài shell). Kiểm nhãn Bottom Nav ở `360px` trên đủ `vi` / `zh-TW` / `en` | Chỉ dùng Header `56px` + Unified Drawer |
| **D-M2** | Bộ lọc Mobile `/courses` | Đã duyệt | Giữ Search + nút Lọc (badge đếm số lọc phụ đang bật) + `SegmentedControl` Loại ngoài màn hình; gom Trạng thái đăng ký, Sắp xếp, Chế độ xem vào `CatalogFilterSheet` + chip lọc đang bật & Đặt lại | Accordion xổ dọc tại chỗ |
| **D-M3** | Hiển thị mặc định `/courses` mobile | Đã duyệt | State `viewMode: "auto" \| "grid" \| "list"` (mặc định `"auto"` dùng CSS thuần: `< md` danh sách ngang gọn, `>= md` lưới, **0 nháy bố cục lúc hydration**); lựa chọn tường minh của người dùng luôn được ưu tiên hơn mặc định | Giữ `grid` 1 cột cho cả mobile |
| **D-M4** | Sticky Bottom CTA `/courses/[id]` | Đã duyệt | Dùng chung `resolveCourseActionState` + `CourseEnrollmentActions` cho Desktop `<aside>` và Mobile `StickyBottomBar`; ẩn nút trùng ở `<aside>` trên `< lg`; hiển thị badge `REJECTED` khi `requestStatus === "REJECTED"` | Đặt khối CTA ngay dưới Hero (không sticky) |
| **D-M5** | Thứ tự `/dashboard` trên mobile | Đã duyệt | Two-Band CSS Grid đạt đúng thứ tự `1→7`; **giữ KPI đứng đầu, không dùng `order-first` (`D-M5b`)**, thu gọn padding Header + KPI 2×2 trên mobile để thẻ **"Việc hôm nay" lộ ra trong màn hình đầu `360×800`** | Đẩy `TodayFocus` lên trước KPI khi quá hạn |
| **D-M6** | Mở rộng `Sheet` primitive | Đã duyệt | Thêm prop `side?: "right" \| "left" \| "bottom"` (mặc định `"right"` tương thích 6 điểm gọi hiện có), nền `bg-popover`, `SheetHeader` `pr-14`, nút đóng `44px` trên cảm ứng, `focus-visible:outline-solid` | Tạo component BottomSheet tách rời khỏi `sheet.tsx` |
| **D-M7** | Phân trang Mobile | Đã duyệt | `PaginationBar` tự render compact (`Trước — Trang X/Y — Sau`) ở `< sm` (khắc phục tràn cho cả 7 màn hình full-mode) và giữ full bar từ `sm:` trở lên | Giảm cứng số trang thành 3 nút trên mobile |
| **D-M8** | Safe Area & Bàn phím ảo | Đã duyệt | `viewportFit: "cover"` trong `app/layout.tsx` + hook `useVirtualKeyboardOpen` (cho 2 ca thực tế: composer bài tập ở `/courses/[id]` và ô tìm kiếm ở `/courses`) để ẩn `StickyBottomBar` và `MobileBottomNav` | Không ẩn thanh đáy khi mở bàn phím ảo |
| **D-M9** | Scroll-trap & Kích thước nút `/dashboard` | Đã duyệt | Giới hạn `max-h` + `overflow-y-auto` chỉ áp từ `lg:` (`lg:max-h-[...] lg:overflow-y-auto`); bỏ `w-full` ép buộc ở nút `PendingHomeworkCard` & `LearnerAssessmentsCard` trên mobile | Giữ nguyên `max-h` trên mobile |
| **D-M10** | Bổ sung `DESIGN.md` | Đã duyệt | Thêm mục **Mobile UX Standards** gồm 10 tiểu mục chuẩn hóa (Navigation, Layout, Touch Target, Sticky & Safe Area, Filter Bottom Sheet, Mobile List/Card, Dialog & Drawer, Pagination, Scroll Behavior, Typography & Spacing) để dùng lại cho Phase 2–5 | Chỉ ghi nhận trong tài liệu luồng `FL-02`, `FL-05` |

---

## 5. Nội dung Tiêu chuẩn Mobile UX sẽ bổ sung vào `DESIGN.md`

Sẽ bổ sung thành mục mới trong `DESIGN.md` (áp dụng chung cho Phase 1.5 và mọi Phase 2–5):

1. **Mobile Navigation:** Header đơn `56px` (`h-14 md:h-16`), tối đa 2–3 nút hành động trên thanh; không chồng 2 thanh `sticky`; các route trong `LearningCenterShell` dùng `MobileBottomNav` 5 mục (`h-[calc(3.75rem+env(safe-area-inset-bottom))]`), còn ngoài shell dùng Unified Drawer `Sheet`.
2. **Responsive Layout:** Mobile-first 1 cột (`px-4`), breakpoint chính `sm` (`640px`), `md` (`768px`), `lg` (`1024px`). Thứ tự DOM phải phục vụ mobile trước; trên desktop sắp lại cột bằng CSS Grid (`lg:grid-cols-...`, `lg:col-start-...`), không nhân đôi component bằng JS.
3. **Touch Target:** Mọi nút, liên kết dạng nút, nút đóng dialog/sheet, item danh sách chọn và ô checkbox/radio trên `pointer: coarse` tối thiểu `44×44px` với khoảng cách tối thiểu `8px` (`gap-2`) giữa hai vùng chạm kề nhau.
4. **Sticky Actions & Safe Area:** Bắt buộc `viewportFit: "cover"`; mọi thanh cố định đáy dùng `pb-[max(0.75rem,env(safe-area-inset-bottom))]`; không đặt đồng thời `MobileBottomNav` và `StickyBottomBar` trên cùng một route; bắt buộc ẩn thanh đáy khi bàn phím ảo mở (`useVirtualKeyboardOpen`) hoặc khi Dialog/Sheet mở; phân tầng z-index chuẩn (`header / bottom-bar: z-40`, `dialog / sheet / popover: z-50`, `toast: z-60`).
5. **Filter Bottom Sheet:** Trên `< md`, chỉ giữ tối đa **1 ô tìm kiếm + 1 bộ chuyển nhanh quan trọng nhất** trên màn hình; lọc phụ và sắp xếp vào `Sheet side="bottom"` (`max-h-[85dvh]`) có nút "Đặt lại" và "Áp dụng", đồng thời hiện badge đếm số bộ lọc đang bật trên nút mở.
6. **Mobile List/Card:** Ưu tiên bố cục hàng ngang gọn (ảnh bìa `w-20`–`w-24` tỉ lệ `4/3` hoặc `w-16` bên trái, nội dung + hạn `CalendarClock` bên phải), tối đa 2 nhãn trạng thái mỗi hàng, không để ảnh bìa đứng lẻ một dòng trên đầu.
7. **Dialog & Drawer:** Dialog trên mobile dùng `max-h-[90dvh]`, tách header cố định + vùng form cuộn độc lập + footer cố định kèm safe-area; thang chọn 1–10 xếp `grid-cols-5 sm:flex`; nút đóng tối thiểu `44×44px` trên cảm ứng.
8. **Pagination:** `PaginationBar` tự thu gọn thành `Trước — Trang X/Y — Sau` trên `< sm` để tuyệt đối không tràn tại `360px`.
9. **Scroll Behavior:** Không đặt `max-h` + `overflow-y-auto` cố định cho danh sách thẻ trên `< lg` (tránh scroll-trap); khóa cuộn body khi `Sheet`/`Dialog` mở; tôn trọng `prefers-reduced-motion`.
10. **Typography & Spacing:** Ô nhập `<input>` / `<textarea>` / trigger chọn trên mobile giữ cỡ `text-base md:text-sm` (`16px`) để tránh Safari/iOS tự zoom; cỡ chữ tối thiểu `text-[11px]`; tiêu đề trang trên mobile `text-xl sm:text-3xl` vừa mắt mà không chiếm quá nhiều màn hình đầu.

---

## 6. Danh sách tệp và component chịu ảnh hưởng

### 6.1 Tạo mới
- `frontend/hooks/useVirtualKeyboardOpen.ts`: Hook theo dõi `visualViewport` + phần tử nhập đang focus để ẩn thanh đáy khi bàn phím ảo mở.
- `frontend/components/ui/sticky-bottom-bar.tsx`: Primitive thanh hành động đáy màn hình có safe-area và tự ẩn khi mở bàn phím ảo.
- `frontend/components/learner/MobileBottomNav.tsx`: Thanh điều hướng đáy 5 mục cho `LearningCenterShell` trên `< md`.
- `frontend/components/learner/CatalogFilterSheet.tsx`: Filter Bottom Sheet cho `/courses` (Trạng thái đăng ký, Sắp xếp, Chế độ hiển thị, Đặt lại, Áp dụng).
- `frontend/components/courses/CourseEnrollmentActions.tsx`: Tách `resolveCourseActionState` + khối hành động ghi danh/tiếp tục học dùng chung giữa Desktop `<aside>` và Mobile `StickyBottomBar` (không tách logic nghiệp vụ).

### 6.2 Chỉnh sửa
- `frontend/app/layout.tsx`: Bổ sung `viewportFit: "cover"` vào `viewport`.
- `frontend/components/ui/sheet.tsx`: Thêm biến thể `side?: "right" | "left" | "bottom"`, nền `bg-popover`, `max-h-[85dvh]` + `pb-[env(safe-area-inset-bottom)]` cho `bottom`, nút đóng `size-9 [@media(pointer:coarse)]:size-11`, `focus-visible:outline-solid`.
- `frontend/components/ui/dialog.tsx`: Đổi nút đóng sang `size-9 [@media(pointer:coarse)]:size-11` + `focus-visible:outline-solid`, giữ `max-h-[90dvh]`.
- `frontend/components/ui/pagination-bar.tsx`: Tự động chuyển sang compact `Trước — Trang X/Y — Sau` trên `< sm`.
- `frontend/components/layout/main-nav.tsx`: Header mobile `h-14 md:h-16` gọn (Brand + Bell + Menu Drawer), chuyển mobile menu sang `Sheet` drawer hợp nhất Workspace + Learning Center + Tài khoản + Ngôn ngữ + Theme, sửa `text-[9px]`/`text-[10px]` → `text-[11px]`.
- `frontend/components/learner/LearningCenterShell.tsx`: Ẩn thanh tab cuộn ngang trên mobile (`hidden md:block`), sửa `text-[10px]` → `text-[11px]` và focus v2 trên desktop, gắn `MobileBottomNav` trên `< md` và `pb-20 md:pb-0`.
- `frontend/components/learner/RegistrationCenterView.tsx`: Tích hợp `CatalogFilterSheet`, nút Bộ lọc có badge số lọc phụ đang bật, thanh chip đang lọc + Đặt lại, `viewMode: "auto" | "grid" | "list"` (mặc định `"auto"` dùng CSS thuần `< md` danh sách ngang gọn, `>= md` lưới, ưu tiên lựa chọn người dùng, không nháy bố cục; giữ nguyên `size='sm'` đang có).
- `frontend/components/courses/course-detail-content.tsx` & `frontend/app/courses/[id]/page.tsx`: Dùng chung `CourseEnrollmentActions` + `StickyBottomBar` trên `< lg`, giữ `<aside>` trên mobile chỉ hiển thị thông tin khóa + Đánh giá/Khảo sát, sửa `TabsList` thành `min-h-11 h-auto`, bỏ `hidden sm:inline` ở `chapterLockedNotice`, thêm `pb-28 lg:pb-10` (và đệm đáy cho `LearnerOfflineSessions`).
- `frontend/components/courses/CourseReviewDialog.tsx` & `CourseSurveyDialog.tsx`: Layout `flex flex-col max-h-[90dvh]` với header & footer cố định, vùng câu hỏi cuộn độc lập, thang `1–10` dùng `grid grid-cols-5 gap-2 sm:flex`, option cao tối thiểu `min-h-11`, nút chọn có `focus-visible:outline-solid`.
- `frontend/components/learner/LearnerDashboardView.tsx`, `MandatoryCoursesCard.tsx`, `CourseHistoryCard.tsx`, `PendingHomeworkCard.tsx`, `LearnerAssessmentsCard.tsx`: Two-Band CSS Grid đạt đúng thứ tự `1→7`, giữ KPI đứng đầu gọn để `TodayFocus` lộ trong màn hình đầu `360×800`, hàng khóa ngang (`w-16` bên trái tiêu đề + badge trên mobile), đổi `max-h` + `overflow-y-auto` thành `lg:max-h-[...] lg:overflow-y-auto`, bỏ `w-full` ép buộc trên nút hành động mobile ở `PendingHomeworkCard` & `LearnerAssessmentsCard`.
- `frontend/lib/i18n/types.ts`, `vi.ts`, `en.ts`, `zh-TW.ts`: Chỉ thêm các khóa mới cần thiết (`learningUi`: menu drawer/more/theme/language; `learningCenter.catalog`: filter button/sheet title/reset/apply/activeFilters; `learningCenter.nav`: short mobile labels nếu cần; `courseDetail`: rejectedNotice/summaryCardTitle).
- Tài liệu bắt buộc: `DESIGN.md`, `docs/PROJECT_OVERVIEW.md`, `docs/flows/FL-02-catalog.md`, `docs/flows/FL-05-dashboard-profile.md`.

---

## 7. Các Task, Dependencies & Acceptance Criteria (`T1.5.0` – `T1.5.10`, chia 2 Đợt)

```mermaid
flowchart LR
  T0["T1.5.0 Kiểm tra & Commit 5 tệp nền"] --> T1["T1.5.1 Safe-Area, Sheet & Dialog 44px"]
  T1 --> T2["T1.5.2 PaginationBar Compact < sm"]
  T1 --> T3["T1.5.3 /courses/[id] Tabs & Dialogs Mobile"]
  T2 --> T4["T1.5.4 Nghiệm thu Đợt 1 & DỪNG DUYỆT"]
  T3 --> T4
  T4 -.->|"Sau khi chủ dự án duyệt Đợt 1"| T5["T1.5.5 Mobile Navigation & Bottom Nav"]
  T5 --> T6["T1.5.6 /courses Filter Sheet & Card ngang"]
  T5 --> T7["T1.5.7 /courses/[id] Sticky CTA"]
  T5 --> T8["T1.5.8 /dashboard Thứ tự 1->7 & Hàng ngang"]
  T6 --> T9["T1.5.9 Cập nhật DESIGN, Overview, FL-02, FL-05"]
  T7 --> T9
  T8 --> T9
  T9 --> T10["T1.5.10 Ma trận Playwright 6 viewport & Nghiệm thu"]
```

### Đợt 0 & Đợt 1 — Vá lỗi tràn & Vùng chạm (Dừng cho chủ dự án xem sau `T1.5.4`)

| Task | Mục tiêu & Nội dung chính | Phụ thuộc | Acceptance Criteria (AC) |
| --- | --- | --- | --- |
| **T1.5.0** | Chạy `lint` và `build` xác nhận 5 tệp đang sửa cục bộ (`DESIGN.md`, `PROJECT_OVERVIEW.md`, `FL-02-catalog.md`, `RegistrationCenterView.tsx`, `segmented-control.tsx`), rồi **commit local riêng** | — | `lint` 0 lỗi, `build` exit 0; 1 commit riêng cho 5 tệp nền |
| **T1.5.1** | Thêm `viewportFit: "cover"` (`layout.tsx`), nâng cấp `sheet.tsx` (`side="bottom"\|"left"\|"right"`, `bg-popover`, `SheetHeader` `pr-14`, close `44px` cảm ứng, `focus-visible:outline-solid`) và `dialog.tsx` (`44px` close, `90dvh`, `focus-visible:outline-solid`); rà đủ 6 điểm gọi `Sheet` | `T1.5.0` | `Sheet side="bottom"` trượt từ đáy, nhận `bg-popover`, nút đóng `>= 44px` trên cảm ứng; 6 điểm gọi `Sheet` mặc định `right` giữ nguyên hành vi |
| **T1.5.2** | `PaginationBar` tự thu gọn thành compact (`Trước — Trang X/Y — Sau`) ở `< sm`, giữ full bar ở `>= sm`; rà đủ 8 điểm gọi `PaginationBar` | `T1.5.0` | Ở `360px` với `hasTouch: true` (`44px` button), thanh phân trang 0px tràn ngang trên cả 7 màn hình full-mode; `>= 640px` giữ đầy đủ số trang và `pageSize` |
| **T1.5.3** | Vá lỗi tràn & vùng chạm trên `/courses/[id]` & 2 hộp thoại: `TabsList` `min-h-11 h-auto`, hiện `chapterLockedNotice` trên mobile; `CourseReviewDialog` & `CourseSurveyDialog` `90dvh` header/footer sticky, thang `1–10` `grid-cols-5 sm:flex`, lựa chọn `min-h-11`, `focus-visible:outline-solid` | `T1.5.1` | `TabsTrigger` không tràn khung trên cảm ứng; lý do khóa chương đọc được trên mobile; thang 1–10 xếp `5+5` không vỡ hàng ở `360px` |
| **T1.5.4** | Chạy `verify-design-tokens`, `lint`, `tsc --noEmit`, `build` + Playwright kiểm tra tràn ngang & vùng chạm Đợt 1 (`360/390/430/1440px`) → **DỪNG BẮT BUỘC cho chủ dự án xem kết quả Đợt 1** | `T1.5.1`–`T1.5.3` | 100% kiểm tra Đợt 1 PASS; báo cáo kết quả chi tiết và chờ xác nhận trước khi sang `T1.5.5` |

### Đợt 2 — Điều hướng, Bố cục Mobile-first, Tài liệu & Nghiệm thu (chỉ chạy sau khi duyệt Đợt 1)

| Task | Mục tiêu & Nội dung chính | Phụ thuộc | Acceptance Criteria (AC) |
| --- | --- | --- | --- |
| **T1.5.5** | Tạo `useVirtualKeyboardOpen.ts` + `MobileBottomNav.tsx` (kèm khóa i18n ngắn cho `vi`/`zh-TW`/`en`); `MainNav` mobile `56px` + Unified Drawer `Sheet`; `LearningCenterShell` ẩn tab ngang `< md`, dọn `text-[9px]`/`text-[10px]` | `T1.5.4` | Mobile còn 1 thanh sticky trên cùng `56px`; nhãn 5 nút Bottom Nav không tràn/cắt xấu ở `360px` trên cả `vi`, `zh-TW`, `en`; `MobileBottomNav` ẩn khi bàn phím ảo mở |
| **T1.5.6** | `/courses`: `CatalogFilterSheet.tsx` + `RegistrationCenterView.tsx` với `viewMode: "auto" \| "grid" \| "list"` (`auto` dùng CSS thuần `< md` danh sách ngang gọn, `>= md` lưới, ưu tiên lựa chọn người dùng, không nháy bố cục lúc tải), badge số lọc phụ + chip lọc + Đặt lại | `T1.5.5` | Tại `390×844` thấy ít nhất 2 khóa học ngay màn hình đầu; không flash bố cục khi tải; lựa chọn người dùng không bị ghi đè; Desktop giữ mặc định `grid` |
| **T1.5.7** | `/courses/[id]`: Tạo `sticky-bottom-bar.tsx` + `CourseEnrollmentActions.tsx` dùng chung mọi trạng thái (`SIGN_IN`, `APPROVAL_REQUIRED`, `PENDING`, `REJECTED`, `ASSIGNED_ONLY`, `ENROLLED`, `COMPLETED`); ẩn nút trùng ở `<aside>` `< lg`; `pb-28 lg:pb-10` & đệm đáy `LearnerOfflineSessions` | `T1.5.5` | Mọi trạng thái nghiệp vụ khớp giữa desktop và mobile; `StickyBottomBar` ẩn khi mở Dialog hoặc bàn phím ảo ở composer bài tập; nội dung cuối không bị che |
| **T1.5.8** | `/dashboard`: Two-Band CSS Grid đạt đúng thứ tự `1→7`; giữ KPI đứng đầu (không `order-first`) nhưng gọn trên mobile để **"Việc hôm nay" lộ ra trong màn hình đầu `360×800`**; hàng khóa ngang `w-16` bên trái; bỏ `max-h overflow-y-auto` `< lg`; bỏ `w-full` ép buộc trên nút `PendingHomeworkCard` & `LearnerAssessmentsCard` | `T1.5.5` | Ở `360×800`, thẻ `TodayFocus` lộ trong màn hình đầu; thứ tự đọc đúng `1→7`; ảnh bìa không đứng lẻ 1 dòng; không scroll-trap `< lg`; Desktop giữ 2 cột |
| **T1.5.9** | Cập nhật `DESIGN.md` (thêm 10 tiêu chuẩn Mobile UX + §2), `docs/PROJECT_OVERVIEW.md`, `docs/flows/FL-02-catalog.md`, `docs/flows/FL-05-dashboard-profile.md` | `T1.5.5`–`T1.5.8` | Tài liệu khớp 100% mã nguồn và liên kết chéo đầy đủ theo `AGENTS.md` |
| **T1.5.10** | Chạy kiểm tra tĩnh + ma trận Playwright 6 viewport (`360`, `390`, `430`, `768`, `1024`, `1440`) × Light/Dark × `vi`/`en`/`zh-TW` × Touch/Keyboard/Dialog/Virtual Keyboard & Nghiệm thu cuối Phase 1.5 | `T1.5.9` | 100% kiểm tra tĩnh và ma trận Playwright PASS; ghi nhận trung thực các ca có hoặc không phụ thuộc backend thực |

---

## 8. Kế hoạch kiểm thử & Phòng tránh Regression

### 8.1 Kiểm chứng tĩnh bắt buộc
- `node frontend/scripts/verify-design-tokens.mjs` (exit 0)
- `pnpm --filter lets-learn-web-frontend lint` (0 errors)
- `cd frontend; pnpm exec tsc --noEmit` (exit 0)
- `pnpm --filter lets-learn-web-frontend build` (exit 0)
- Grep kiểm soát: `0` comment/docstring mới trong `.ts`/`.tsx`, `0` literal màu Tailwind mới, `0` `text-[9px]`/`text-[10px]` ở các component vừa sửa.

### 8.2 Ma trận kiểm thử trình duyệt (Playwright — mock API, không dùng PostgreSQL 5432)

| Trục kiểm thử | Giá trị kiểm tra | Tiêu chí đạt |
| --- | --- | --- |
| **Chiều rộng** | `360×800`, `390×844`, `430×932` (`hasTouch: true`), `768×1024`, `1024×768`, `1440×900` | `scrollWidth <= innerWidth` trên mọi trang và trạng thái; không cắt chữ ngoài ý muốn |
| **Giao diện & Ngôn ngữ** | `light` / `dark` × `vi` / `en` / `zh-TW` | Nhãn tiếng Việt dài và chữ `zh-TW` cao không tràn nút/Bottom Nav/Filter Chip; portal (`Sheet`, `Dialog`, `Select`, `DropdownMenu`) nhận đúng token Brand v2 |
| **Vùng chạm & Bàn phím** | `pointer: coarse` (`hasTouch: true`) & Tab navigation | Mọi nút/liên kết tương tác trên mobile đạt `>= 44×44px` và không đè nhau; Tab hiện `outline-solid 2px` |
| **Trạng thái & Dữ liệu biên** | `loading`, `empty`, `error` + retry, tiêu đề khóa học dài 120 ký tự, `REJECTED` / `PENDING` / `ASSIGNED_ONLY` / `ENROLLED` / `OVERDUE` | Không vỡ thẻ ngang, hiện đầy đủ lý do khóa chương trên mobile, CTA sticky khớp trạng thái |
| **Dialog & Bàn phím ảo** | `CourseReviewDialog`, `CourseSurveyDialog`, `CatalogFilterSheet`, Drawer, mô phỏng co `visualViewport` + focus `<textarea>` | `StickyBottomBar` và `MobileBottomNav` tự ẩn khi bàn phím ảo hoặc Dialog mở; Dialog cuộn được tới nút Gửi; thang 1–10 xếp `5+5` gọn trên `360px` |
| **Chống Regression Desktop** | `1440×900` trên `/courses`, `/courses/[id]`, `/dashboard`, cùng kiểm tra `Sheet` mặc định (`side="right"`), `Tabs` | Layout desktop giữ nguyên chuẩn Phase 1; không thay đổi vị trí `<aside>`, thanh lọc 1 dòng `36px`, hay 2 cột `/dashboard` |

---

## 9. Phương án Rollback

- Trước khi sửa mã Phase 1.5, `T1.5.0` đã tách riêng 5 tệp đang sửa cục bộ (`DESIGN.md`, `PROJECT_OVERVIEW.md`, `FL-02-catalog.md`, `RegistrationCenterView.tsx`, `segmented-control.tsx`) vào một commit nền sạch sau khi đạt `lint`/`build`.
- Mỗi task `T1.5.1`–`T1.5.3` (Đợt 1) và `T1.5.5`–`T1.5.9` (Đợt 2) tạo commit local riêng trên `feat/learner-dashboard-redesign` (không `git push`), chỉ phạm vi frontend UI → có thể hoàn tác từng phần độc lập bằng `git revert <sha>` mà không ảnh hưởng API/DB hay commit nền trước đó.

---

## 10. Trạng thái phê duyệt (2026-12-12)

- **Đã duyệt toàn bộ `D-M1` đến `D-M10`:**
  - `T1.5.0`: Chạy `lint` + `build` đạt, rồi commit riêng 5 tệp đang sửa cục bộ trước khi bắt đầu `T1.5.1`.
  - `D-M1`: Chọn Phương án A (`56px` Header + `MobileBottomNav` 5 mục + Drawer `Sheet`), bắt buộc kiểm nhãn Bottom Nav ở `360px` với đủ `vi`/`zh-TW`/`en`.
  - `D-M3`: Mặc định danh sách ngang `< md`, lưới `>= md` bằng CSS (`viewMode = "auto"`) không nháy bố cục khi tải; lựa chọn của người dùng luôn ưu tiên hơn mặc định.
  - `D-M5b`: Giữ KPI đứng đầu, không dùng `order-first`, nhưng thu gọn Header + KPI 2×2 để thẻ "Việc hôm nay" lộ ra ngay trong màn hình đầu `360×800`.
  - `D-M2`, `D-M4`, `D-M6`–`D-M10`: Đã duyệt; rà toàn bộ 6 điểm gọi `Sheet`, 8 điểm gọi `PaginationBar`, và giữ `useVirtualKeyboardOpen` phục vụ 2 ca thực tế (`/courses/[id]` homework composer + `/courses` search input).
- **Cổng kiểm soát triển khai:** Hoàn tất Đợt 1 (`T1.5.1`–`T1.5.4`), commit riêng từng task, rồi **DỪNG** cho chủ dự án xem trước khi chuyển sang Đợt 2 (`T1.5.5`–`T1.5.10`).
