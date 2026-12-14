# Kế hoạch triển khai: Nền tảng Design System (Đợt 1: Foundation Cleanup)

> **Trạng thái:** Đã duyệt triển khai lộ trình đầy đủ và thực hiện trước Phase 1 (3 trang `/courses`, `/courses/[id]`, `/dashboard`). Các quyết định D-1 đến D-12 đã chốt trong [DESIGN.md §16](../../../DESIGN.md#16-nhật-ký-quyết-định).
> **Ngày lập:** 2026-12-12. **Đặc tả:** [DESIGN.md](../../../DESIGN.md). **Hồ sơ sản phẩm:** [PRODUCT.md](../../../PRODUCT.md). **Xem trước màu:** [palette-preview.html](../../design-system/palette-preview.html).
> **Cập nhật sau đánh giá (2026-12-12):** đã gộp kết quả rà soát theo `impeccable`, `frontend-design`, `vercel-react-best-practices`, `brainstorming`. Thêm P0.4, P-14 đến P-19 và các bổ sung ở T1.1, T1.3, T1.4, T1.6, T1.7, T1.9, T1.10, T1.13. Quyết định D-10, D-11, D-12 đã được duyệt.

## 0. Dành cho agent tiếp nhận

Bạn không cần lịch sử hội thoại. Đọc theo thứ tự: mục này, §1 (hiện trạng), §3 (kiến trúc đích), §6 (thứ tự task), rồi task đang làm. Quy tắc cứng:

- Không đổi business logic, API, database, phân quyền, luồng nghiệp vụ, chuỗi i18n hiện có.
- Không thêm chú thích hay docstring vào mã nguồn (AGENTS.md). Giải thích đặt trong tài liệu.
- Không thêm chuỗi UI trong `.tsx`. Nếu phải thêm nhãn, thêm khóa vào `frontend/lib/i18n/types.ts` và đủ ba file `vi.ts`, `zh-TW.ts`, `en.ts`.
- Mỗi task một commit riêng, nhỏ, hoàn tác được độc lập.
- Môi trường: Node `v22.16.0` và pnpm `10.28.2` trên máy này, trong khi `.nvmrc` ghi `24` và `engines` yêu cầu `>=24 <25`. Ghi rõ sai lệch trong mọi báo cáo kiểm chứng. API thật và PostgreSQL chưa kiểm chứng ở bước lập kế hoạch.
- Không dùng PostgreSQL đang chạy ở cổng 5432 cho kiểm thử dữ liệu. Dữ liệu mẫu theo skill `seed-and-fixtures`, schema tạm `?schema=e2e_<random>`.
- Kiểm tra bắt buộc cuối mỗi task có mã: `pnpm --filter lets-learn-web-frontend lint`, `tsc --noEmit` trong `frontend/`. Cuối mỗi phase thêm `pnpm --filter lets-learn-web-frontend build`. Backend không đổi nên không chạy build backend. Ghi rõ "không áp dụng".

## 1. Đánh giá hiện trạng

Số liệu đo từ mã nguồn ngày 2026-12-12.

### 1.1 Cấu trúc đang có

| Thành phần | Tệp | Ghi chú |
| --- | --- | --- |
| Token toàn app | [globals.css](../../../frontend/app/globals.css) | `:root`/`.dark` bảng xanh dương `#1976d2`. `@theme inline` nối Tailwind. `.admin-console-theme` sao chép gần đủ 30 biến |
| Bảng đỏ thử nghiệm | `registration-center-theme.module.css` (đã xóa) | 216 dòng. Token, ghi đè Badge/Button/tab, focus, hover, chuyển động, tất cả qua `:global(body):has(.routeTheme)` |
| Quy tắc tương tác danh mục | `registration-center.module.css` (đã xóa) | 130 dòng. Lặp lại gần như toàn bộ phần trên theo cơ chế `.catalog` |
| Kích hoạt theo route | [LearnerThemeScope.tsx](../../../frontend/components/layout/LearnerThemeScope.tsx) | Allowlist: `/dashboard`, `/courses/[id]`. **Không có `/courses`** |
| Primitive | `frontend/components/ui/` (35 tệp) | `button.tsx`, `badge.tsx`, `tabs.tsx`, `progress.tsx`, `card.tsx` dùng token nhưng có hành vi riêng bị ghi đè từ module |
| Bìa khóa học | [course-cover.tsx](../../../frontend/components/courses/course-cover.tsx) | `fallbackClassName` do từng trang truyền |
| Phông | [layout.tsx](../../../frontend/app/layout.tsx) | Geist `subsets: ["latin"]`. Geist có sẵn `latin-ext` và `vietnamese` |

### 1.2 Vấn đề cần giải quyết

| Mã | Vấn đề | Bằng chứng | Mức |
| --- | --- | --- | --- |
| P-1 | `/courses` lệch theme ở thanh điều hướng, tab Learning Center, footer và menu: bảng đỏ chỉ áp lên `<main>` | `RegistrationCenterView.tsx:103`, `LearnerThemeScope.tsx:10-11` | Cao |
| P-2 | `--primary` `#d42f3d` không đạt 4,5:1 làm chữ: 4,42:1 trên thẻ Light, 4,11:1 trên nền Light, 3,44:1 trên thẻ Dark. Đang vá bằng quy tắc ghi đè `.text-primary` chỉ chạy trong phạm vi theme | `registration-center-theme.module.css:91-93` | Cao |
| P-3 | Dark: `--destructive-soft` `#762020` cho chữ `--destructive` chỉ 2,79:1. `--destructive-foreground` không đặt riêng nên chữ trắng trên `#ef4444` chỉ 3,76:1 | `registration-center-theme.module.css:74-75` | Cao |
| P-4 | Hành vi tương tác ghi đè từ ngoài vào `Button`/`Badge`/tab: focus hai lớp (`ring-[3px]` và `outline`), `scale` nhấn chồng `active:translate-y-px` | `button.tsx:9`, `registration-center-theme.module.css:127-130, 206` | Trung bình |
| P-5 | Huy hiệu đếm số (`Badge variant="warning"`) bị gắn chấm tròn vì quy tắc theo thuộc tính | `PendingHomeworkCard.tsx:39-44`, theme module `:111-124` | Trung bình |
| P-6 | Hai cơ chế CSS song song cho cùng hành vi (`.catalog` và `body:has(.routeTheme)`) | Hai module CSS | Trung bình |
| P-7 | Sáu nhóm nút `aria-pressed` tự viết với ba kiểu trạng thái chọn khác nhau, nhiều nút `primary` đặc cạnh nhau | `RegistrationCenterView.tsx:131-230`, `CourseHistoryCard.tsx:143-230`, `MandatoryCoursesCard.tsx:71-102` | Trung bình |
| P-8 | Bìa trống sai màu ở `/dashboard`, vì `fallbackClassName` không được truyền | `CourseHistoryCard.tsx:299,396`, `MandatoryCoursesCard.tsx:276` | Thấp |
| P-9 | Tính chất "AI slop" trên ba route: `Sparkles` ở thẻ việc hôm nay và khối "Bạn sẽ học được gì", gradient trên thẻ, ô biểu tượng nền nhấn lặp, `text-primary` cho biểu tượng metadata | `LearnerDashboardView.tsx:116,177`, `course-detail-content.tsx:316-318,473,494-520` | Thấp |
| P-10 | Hộp thoại đánh giá và khảo sát (mở từ `/courses/[id]`) còn 112 literal màu Tailwind | `CourseReviewDialog.tsx` (61), `CourseSurveyDialog.tsx` (51) | Trung bình |
| P-11 | Tiếng Việt có dấu rơi về phông dự phòng vì chỉ nạp subset `latin`. `zh-TW` không có fallback CJK | `layout.tsx:15-25`, `globals.css:10` | Trung bình |
| P-12 | Menu và danh sách chọn phải truyền `contentClassName={themeStyles.theme}` để nhận màu qua portal | `RegistrationCenterView.tsx:201,480`, `pagination-bar.tsx:18,33,116` | Thấp |
| P-13 | Các điểm cuối: `viewport.themeColor` dùng mã màu cũ không thuộc bảng nào | `layout.tsx:36-41` | Thấp |
| P-14 | Nhãn eyebrow IN HOA giãn chữ trên tiêu đề và nhãn KPI | `LearnerDashboardView.tsx:125,177,341` | Cao |
| P-15 | Thanh viền một bên trên hộp bo góc (`border-l-[3px]`) | `PendingHomeworkCard.tsx:67`, `LearnerAssessmentsCard.tsx:142` | Cao |
| P-16 | Khẳng định cố định cho mọi khóa ("Bạn sẽ học được gì", "Truy cập trọn đời", "Truy cập mọi thiết bị") không có dữ liệu phía sau | `course-detail-content.tsx:314-337,509-520`, i18n `whatYouLearnItems`, `benefitLifetime`, `benefitDevices` | Cao |
| P-17 | Vùng chạm nút lọc khoảng 28px, thấp hơn chuẩn 44px trên thiết bị cảm ứng | `CourseHistoryCard.tsx:209`, `MandatoryCoursesCard.tsx:81,94`, `RegistrationCenterView.tsx:184` | Cao |
| P-18 | Mục đang chọn của bộ lọc quá nhạt, viền trong 25% khó phân biệt trên nền thẻ | Spec §8.3 bản trước | Cao |
| P-19 | 37 chỗ `text-[10px]`, nhiều hiệu ứng hover chồng nhau trên thẻ, bo góc 18px (`rounded-2xl`), khai báo độ cao kép (viền + `shadow-xs`) | `components/learner`, `components/courses` | Trung bình |

### 1.3 Nợ ngoài phạm vi Đợt 1 (chỉ ghi nhận)

- 977 literal màu Tailwind trong `.ts/.tsx` ở `app` và `components`: 639 ở `components/admin`, 137 ở `app/admin`, 152 ở `components/courses`, 31 ở `app/profile`, còn lại ở personality. Không có ở `components/learner` và `components/layout`.
- 40 mã hex trong `.ts/.tsx`: `certificate.tsx` (17), `likert-row.tsx` (8), `CertificateInspector.tsx` (6), `layout.tsx` (2), còn lại ít. Phần lớn có chủ đích (chứng chỉ, canvas).
- 35 lần dùng `Sparkles`. Chỉ 4 lần nằm trong ba route (`LearnerDashboardView`, `course-detail-content`). Các lần còn lại gắn với chức năng AI hoặc personality, được giữ.

### 1.4 Trạng thái kho mã trước khi bắt đầu

Commit `5fba5f6` đã lưu phần thay đổi đồng bộ ban đầu (13 tệp gồm `DESIGN.md`, `LearnerThemeScope.tsx`, hai module CSS, `badge.tsx`, `AGENTS.md`...) làm mốc hoàn tác sạch trước khi triển khai Phase 1. Không cần commit lại phần đã có trong `5fba5f6`.

## 2. Phạm vi

### 2.1 Trong phạm vi Đợt 1

- Token màu, bóng, dẫn xuất trong `globals.css`, kích hoạt theo allowlist route.
- Sửa lỗi tương phản P-2, P-3 trong token.
- Chuyển hành vi tương tác vào primitive: `Button`, `Badge`, `Tabs`, `CourseCover`.
- Primitive mới: `SegmentedControl`. Hai lớp tiện ích tương tác `.interactive-card`, `.interactive-row`.
- Ba route: `/courses`, `/courses/[id]`, `/dashboard`, gồm các component con và hai hộp thoại đánh giá/khảo sát.
- Gỡ hai module CSS của danh mục. Đơn giản hóa `LearnerThemeScope`.
- Phông: subset và fallback CJK.
- Tạo `PRODUCT.md` ghi nhận người dùng thật, bối cảnh đào tạo bắt buộc, cam kết thương hiệu và anti-reference (P0.4).
- Cập nhật `DESIGN.md`, `AGENTS.md` (quy tắc màu), `docs/PROJECT_OVERVIEW.md`, `docs/flows/FL-02`, `FL-05`.
- Script kiểm tra token và script kiểm tra giao diện.

### 2.2 Ngoài phạm vi

- Admin (`/admin/*`), Team Center (`/team-center`), điểm danh (`/attendance`), trình phát bài học, phòng thi, chứng chỉ, hồ sơ, personality, xác thực, trang giới thiệu, `/programs/[id]`, `/dashboard/courses|assessments|certificates|notifications`. Các route này giữ bảng cũ cho đến phase tương ứng.
- Xóa hoặc đổi `.admin-console-theme`.
- Đổi `viewport.themeColor` (làm khi nâng token lên `:root`).
- Thay đổi dữ liệu, API, phân quyền, nghiệp vụ, chuỗi i18n.
- Thư viện mới. Storybook. Kiểm thử đơn vị mới ngoài hai script xác minh.
- Backlog ngoài Đợt 1 (cần duyệt riêng): tải động (`next/dynamic`) cho hai hộp thoại đánh giá và khảo sát, đồng bộ bộ lọc `/courses` lên URL, giải thích lý do khóa chương, và rà soát payload `fetchCourseById` (`server-serialization`).
- Sửa hàng loạt literal màu ngoài hai hộp thoại ở P-10.

## 3. Kiến trúc đích

```mermaid
flowchart TD
  A["globals.css<br/>token gốc :root/.dark<br/>token thương hiệu v2 theo phạm vi<br/>token dẫn xuất"] --> B["@theme inline<br/>tiện ích Tailwind"]
  B --> C["Primitive ui/<br/>Button, Badge, Tabs, SegmentedControl,<br/>CourseCover, Progress"]
  A --> D["Lớp tiện ích<br/>.interactive-card, .interactive-row"]
  C --> E["Surface recipe<br/>thẻ khóa học, hàng lịch sử, KPI,<br/>hộp ghi danh, thanh lọc"]
  D --> E
  F["LearnerThemeScope<br/>đặt data-brand=v2 theo allowlist"] --> A
```

### 3.1 Kích hoạt token theo phạm vi

Giữ cơ chế `:has` vì portal của Radix render ngoài cây của trang. Chuyển nó từ CSS Module sang `globals.css` và đổi dấu hiệu từ `.routeTheme` sang thuộc tính `data-brand="v2"` do `LearnerThemeScope` đặt:

```css
body:has([data-brand='v2']) { --primary: #b02238; /* ... bảng Light ở DESIGN.md §4.1 */ }
.dark body:has([data-brand='v2']) { --primary: #ea5f73; /* ... bảng Dark */ }
```

Cách này giữ nguyên các route ngoài allowlist (admin, bài học, ...) trên bảng cũ. Khi mọi route đã duyệt (phase cuối), chuyển giá trị lên `:root`/`.dark`, xóa khối `body:has(...)` và `LearnerThemeScope`.

Token dẫn xuất (`--primary-hover`, `--surface-hover`, `--cover-*`, `--shadow-*`) được khai báo trên `:root, body` bằng `color-mix(... var(--primary) ...)`. Lưu ý kỹ thuật: biến tùy chỉnh chứa `var()` được tính tại phần tử khai báo rồi kế thừa dưới dạng đã tính. Nếu chỉ khai báo ở `:root`, việc ghi đè `--primary` trên `body` sẽ không làm token dẫn xuất đổi theo. Vì vậy khai báo dẫn xuất trên `body` (và `:root` cho phần ngoài `body`). `.admin-console-theme` nằm trên `body` nên nhận token dẫn xuất tính từ chính bảng xanh dương của nó.

### 3.2 Phân bố hành vi

| Hành vi | Nơi đặt | Thay thế |
| --- | --- | --- |
| Con trỏ `pointer`/`not-allowed` | `@layer base` trong `globals.css` và class disabled trong `Button` | `cursor` ở hai module |
| Focus 2px `--ring` | `Button`, `SegmentedControl`, `TabsTrigger`, quy tắc `:focus-visible` toàn cục đã có | Ghi đè theo `body:has` |
| Hover nút chính | `Button` dùng `hover:bg-primary-hover` | `--catalog-hover-primary` |
| Hover nút phụ, tab, hàng | `--surface-hover` qua utility `bg-surface-hover` | Selector `[data-slot=button]:hover` |
| Nhấn | `Button`: `motion-safe:active:scale-[0.97]` | `scale` trong module |
| Nhãn trạng thái | `Badge` | Quy tắc thuộc tính `[data-slot=badge][data-variant=...]` |
| Hover thẻ và hàng | `.interactive-card`, `.interactive-row` | `data-learner-card-hit`, `data-learner-row`, `.cardGroup`, `.listRow` |
| Bìa trống | `CourseCover` | `fallbackClassName` truyền tay |

## 4. Tệp, component và route chịu ảnh hưởng

### 4.1 Tạo mới

| Tệp | Mục đích |
| --- | --- |
| `frontend/components/ui/segmented-control.tsx` | Primitive nhóm lựa chọn (DESIGN §8.3) |
| `PRODUCT.md` | Hồ sơ sản phẩm, người dùng, cam kết thương hiệu và anti-reference (P0.4) |
| `frontend/scripts/verify-design-tokens.mjs` | Tính tỉ lệ tương phản các cặp token Light/Dark từ `globals.css`, thất bại khi dưới ngưỡng |
| `frontend/scripts/verify-design-system-ui.mjs` | Playwright: chụp ma trận route × theme × ngôn ngữ × viewport, kiểm hover/focus/menu |
| `docs/design-system/palette-preview.html` | Đã tạo. Xem trước tĩnh |

### 4.2 Chỉnh sửa

| Tệp | Thay đổi |
| --- | --- |
| `frontend/app/globals.css` | Token v2, token dẫn xuất, sửa destructive Dark, `@theme inline` bổ sung, `@layer base` con trỏ, `@layer components` hai lớp tương tác, `--font-sans` có fallback CJK |
| `frontend/app/layout.tsx` | Subset phông |
| `frontend/components/layout/LearnerThemeScope.tsx` | Đặt `data-brand="v2"`, thêm `/courses` vào allowlist |
| `frontend/components/ui/button.tsx` | Hover, nhấn, focus, disabled theo DESIGN §8.1 |
| `frontend/components/ui/badge.tsx` | Biến thể trạng thái mới, prop `dot` |
| `frontend/components/ui/tabs.tsx` | Trạng thái chọn và hover |
| `frontend/components/ui/pagination-bar.tsx`, `select-field.tsx` | Bỏ `pageSizeContentClassName`/`contentClassName` nếu không còn gọi |
| `frontend/components/courses/course-cover.tsx` | Bìa trống mặc định theo token. Giữ prop `fallbackClassName` cho tương thích |
| `frontend/components/learner/RegistrationCenterView.tsx` | `SegmentedControl`, `.interactive-card/row`, bỏ module CSS, `EnrollmentPill` dùng `Badge` |
| `frontend/components/learner/CourseHistoryCard.tsx` | `SegmentedControl`, `.interactive-row`, bớt nhãn thừa, bìa |
| `frontend/components/learner/MandatoryCoursesCard.tsx` | `SegmentedControl`, `.interactive-row` cho `MandatoryCourseRow` |
| `frontend/components/learner/LearnerDashboardView.tsx` | Bỏ gradient, bỏ `Sparkles`, `.interactive-card` |
| `frontend/components/learner/PendingHomeworkCard.tsx`, `LearnerAssessmentsCard.tsx` | `.interactive-row`, huy hiệu đếm `secondary` |
| `frontend/components/courses/course-detail-content.tsx` | `.interactive-row/card`, bớt `text-primary` trang trí, bỏ gradient và `Sparkles` |
| `frontend/components/courses/CourseReviewDialog.tsx`, `CourseSurveyDialog.tsx` | Literal màu sang token |
| `AGENTS.md` | Sửa mục "UI color and interaction" cho khớp kiến trúc mới |
| `DESIGN.md` | Cập nhật §2, §16 theo kết quả |
| `docs/PROJECT_OVERVIEW.md`, `docs/flows/FL-02-catalog.md`, `docs/flows/FL-05-dashboard-profile.md` | Theo quy tắc cập nhật tài liệu bắt buộc |

### 4.3 Loại bỏ

| Tệp | Điều kiện |
| --- | --- |
| `frontend/components/learner/registration-center-theme.module.css` | Sau khi T1.9 đạt tiêu chí |
| `frontend/components/learner/registration-center.module.css` | Như trên |

### 4.4 Tái sử dụng, không đổi

`Card`, `Progress`, `Input`, `Select`, `DropdownMenu`, `Dialog`, `EmptyState`, `ErrorState`, `Skeleton`, `PaginationBar` (trừ prop portal), `LearnerPagination`, `LearningCenterShell`, `MainNav`, `Footer`, toàn bộ API, hook và dữ liệu.

### 4.5 Route

Trong phạm vi: `/courses`, `/courses/[id]`, `/dashboard`.
Chịu ảnh hưởng gián tiếp (do primitive dùng chung, chỉ kiểm hồi quy, xem §8): mọi route dùng `Button`, `Badge`, `Tabs`, `CourseCover`.

## 5. Phương án chuyển đổi

1. Thêm token v2 và token dẫn xuất vào `globals.css` bên cạnh bảng cũ, kích hoạt bằng `data-brand="v2"`. Chưa xóa gì.
2. Nâng cấp primitive để hành vi nằm trong component. Trong giai đoạn này hai nguồn hành vi (primitive và module) cùng tồn tại. Chúng cùng giá trị nên không xung đột. `active:scale-[0.97]` của Tailwind v4 đặt thuộc tính `scale`, trùng với `scale: 0.97` trong module nên không nhân đôi.
3. Chuyển recipe sang primitive mới và hai lớp tiện ích.
4. Mở `/courses` vào allowlist và gỡ hai module CSS khi kiểm chứng xong (T1.9).
5. Căn chỉnh recipe, hộp thoại, tài liệu.
6. Các phase sau: thêm route vào allowlist theo nhóm. Phase cuối: nâng token lên `:root`, xóa allowlist.

Hiệu ứng ngoài ý muốn của bước 2 lên route chưa nâng cấp được liệt kê và kiểm ở §8.

## 6. Thứ tự và phụ thuộc

```mermaid
flowchart LR
  P01["P0.1 Duyệt quyết định"] --> P04["P0.4 PRODUCT.md"]
  P04 --> P02["P0.2 Commit mốc"]
  P02 --> P03["P0.3 Baseline kiểm chứng"]
  P03 --> T11["T1.1 Script token"]
  T11 --> T12["T1.2 Token v2"]
  T12 --> T13["T1.3 Phông"]
  T12 --> T14["T1.4 Button"]
  T12 --> T15["T1.5 Badge"]
  T12 --> T16["T1.6 Lớp tương tác + Tabs"]
  T12 --> T18["T1.8 CourseCover"]
  T12 --> T17["T1.7 SegmentedControl"]
  T14 --> T19["T1.9 Hợp nhất phạm vi, gỡ module CSS"]
  T15 --> T19
  T16 --> T19
  T17 --> T19
  T18 --> T19
  T19 --> T110["T1.10 Căn chỉnh recipe"]
  T19 --> T111["T1.11 Hộp thoại đánh giá, khảo sát"]
  T110 --> T112["T1.12 Tài liệu"]
  T111 --> T112
  T112 --> T113["T1.13 Nghiệm thu Phase 1"]
```

`T1.3`, `T1.4`, `T1.5`, `T1.6`, `T1.7`, `T1.8` độc lập nhau sau `T1.2`. Mỗi task một commit.

## 7. Phase 0: Chuẩn bị (không đổi mã ứng dụng)

### P0.1 Duyệt quyết định
- **Mục tiêu:** Chủ dự án chốt D-1 đến D-9.
- **Việc làm:** Mở `palette-preview.html` ở Light và Dark, đọc `DESIGN.md §16`.
- **Hoàn thành khi:** Mỗi quyết định có trạng thái Đã duyệt hoặc phương án thay thế. Cập nhật cột "Trạng thái" trong DESIGN §16.

### P0.4 Viết `PRODUCT.md`
- **Mục tiêu:** Cung cấp ngữ cảnh sản phẩm thật cho `impeccable` và mọi AI Coding Agent sau này.
- **Việc làm:** Viết `PRODUCT.md` ở gốc repo ghi rõ: người dùng chính (học viên doanh nghiệp, quản lý đội nhóm, quản trị viên), bối cảnh đào tạo bắt buộc và hạn chót, ba ngôn ngữ `vi`/`zh-TW`/`en`, cam kết thương hiệu ([DESIGN.md §1.1–§1.2](../../../DESIGN.md#11-mục-tiêu-phi-mục-tiêu-anti-goal)), và anti-reference.
- **Hoàn thành khi:** `PRODUCT.md` tồn tại ở gốc repo và được chủ dự án xác nhận nhanh trong lúc duyệt.

### P0.2 Xác nhận mốc hoàn tác
- **Mục tiêu:** Đảm bảo điểm hoàn tác sạch trước khi chạm mã nguồn.
- **Việc làm:** Commit `5fba5f6` đã lưu 13 tệp nền tảng trước đó. Giữ `PRODUCT.md`, `DESIGN.md`, kế hoạch này và `palette-preview.html` làm tài liệu chuẩn cho Phase 1; không sửa mã ngoài phạm vi Phase 1.
- **Kiểm thử:** `git log -2 --oneline`, `git status --short`.
- **Hoàn thành khi:** Mốc `5fba5f6` đã được xác nhận và `PRODUCT.md` đã tạo.

### P0.3 Baseline kiểm chứng
- **Mục tiêu:** Biết trạng thái xanh/đỏ trước khi sửa.
- **Việc làm:** Chạy `lint`, `tsc --noEmit`, `build` cho frontend. Ghi phiên bản Node và pnpm, so với `.nvmrc`. Chạy ứng dụng với dữ liệu mẫu trên schema tạm. Dùng Playwright chụp baseline các route ở §8.1 (Light/Dark, `vi`, 1440 và 390px) vào thư mục ngoài kho mã hoặc thư mục đã ignore.
- **Hoàn thành khi:** Có biên bản lệnh, kết quả, danh sách lỗi sẵn có (không tính là hồi quy), bộ ảnh baseline.

## 8. Kế hoạch kiểm thử và hạn chế hồi quy

### 8.1 Ma trận kiểm thử

| Trục | Giá trị |
| --- | --- |
| Theme | Light, Dark |
| Ngôn ngữ | `vi`, `zh-TW`, `en` |
| Viewport | 360, 768, 1280, 1440 |
| Route trong phạm vi | `/courses` (khách và đã đăng nhập), `/courses/[id]` (chưa ghi danh, đã ghi danh, chờ duyệt, chỉ phân công), `/dashboard` (có dữ liệu, trống, lỗi) |
| Tương tác | Hover, nhấn, focus bàn phím, đang chọn, vô hiệu hóa, menu ngôn ngữ, hộp thoại đánh giá/khảo sát, giảm chuyển động |

### 8.2 Route hồi quy (ngoài allowlist, giữ nguyên bảng cũ)

Chụp trước/sau ở Light và Dark, `vi`, 1440px. Chỉ chấp nhận khác biệt đã liệt kê ở §8.3.

`/`, `/auth/signin`, `/auth/signup`, `/dashboard/courses`, `/dashboard/assessments`, `/dashboard/certificates`, `/dashboard/notifications`, `/programs/[id]`, `/profile`, `/courses/[id]/lessons/[lessonId]`, `/courses/[id]/certificate`, `/team-center`, `/attendance`, `/organizations`, `/personality`, `/admin`, `/admin/users`, `/admin/courses`, `/admin/assessments`, `/admin/roles`, `/admin/settings`.

### 8.3 Khác biệt hợp lệ trên route ngoài allowlist (do primitive dùng chung)

| Nguồn | Thay đổi nhìn thấy |
| --- | --- |
| `Button` | Con trỏ `pointer` rõ hơn. Nút vô hiệu hóa có con trỏ `not-allowed`. Hover `default` dùng `--primary-hover` thay `primary/90`: khác sắc độ rất nhẹ |
| `Badge` trạng thái | Nền trung tính, viền và chữ theo tone (D-5) thay cho nền `-soft` |
| `Tabs` | Hover tab chưa chọn đổi nền nhẹ |
| `CourseCover` | Bìa trống dùng `--cover-placeholder` |
| Dark (toàn app) | `destructive-soft` và `destructive-foreground` sửa theo §4.2 DESIGN. Là sửa lỗi |

Mọi khác biệt khác trên route ngoài allowlist là hồi quy và phải xử lý trước khi hoàn thành.

### 8.4 Kiểm tra tự động

- `node frontend/scripts/verify-design-tokens.mjs`: các cặp token đạt ngưỡng (chữ thường 4,5:1, chữ lớn và biên điều khiển 3:1) ở cả hai theme, bao gồm kiểm tra tương phản phi văn bản ≥ 3:1 cho viền trạng thái chọn (`ring-accent-foreground/65` trên `--card` và `--muted`).
- `node frontend/scripts/verify-design-system-ui.mjs`: chụp ma trận §8.1, kiểm vòng focus, kiểm `getComputedStyle` của `--primary` trên menu ngôn ngữ và hộp thoại (portal), kiểm không tràn ngang ở 360px, kiểm giảm chuyển động (`reducedMotion: 'reduce'` thì `translate` và `scale` bằng `none` khi hover/nhấn).
- Đo DevTools Performance (`Recalculate Style`) với `body:has([data-brand='v2'])` trên các route trong phạm vi.
- `pnpm --filter lets-learn-web-frontend lint`, `tsc --noEmit`, `build`.

### 8.5 Kiểm tra thủ công

- Quét bằng Tab qua mỗi route: thấy được vòng focus ở mọi điểm dừng, ở cả hai theme.
- Menu ngôn ngữ, menu sắp xếp, hộp thoại đánh giá và khảo sát, toast: màu đúng theme.
- Chuỗi dài: tên khóa học hai đến ba dòng bằng `vi` và `zh-TW`.
- `zh-TW`: phông không rơi về phông hệ thống thô. `vi`: dấu đúng trong phông Geist.
- Phóng chữ trình duyệt 200% (WCAG 1.4.4) và reflow ở chiều rộng 320px (WCAG 1.4.10) không mất nội dung, không tràn ngang.

## 9. Task chi tiết Phase 1

### T1.1 Script kiểm tra token
- **Mục tiêu:** Có cổng tự động bảo vệ tương phản trước khi đổi token.
- **Tệp:** tạo `frontend/scripts/verify-design-tokens.mjs`.
- **Thay đổi:** Đọc `globals.css`, tách khối `:root`, `.dark`, `body:has([data-brand='v2'])`, `.dark body:has([data-brand='v2'])`. Giải `var()` và hex. Tính tương phản theo WCAG cho các cặp: `foreground/background`, `foreground/card`, `muted-foreground/{background,card,muted}`, `primary/{card,background,popover}`, `primary-foreground/primary`, `accent-foreground/accent`, `input/{card,background}` (3:1), viền trạng thái chọn `SegmentedControl` (`accent-foreground/65` trên `card` và `muted`, phi văn bản ≥ 3:1), từng `status` trên `muted` qua công thức nhãn, `*-foreground/*` cho từng trạng thái đặc. Thoát mã khác 0 nếu thấp hơn ngưỡng.
- **Kiểm thử:** Chạy trên token cũ: phải báo lỗi đúng ở các cặp P-2, P-3 trong phạm vi v2 mẫu (chứng minh script bắt được lỗi). Sau T1.2: toàn bộ đạt.
- **Hoàn thành khi:** Script chạy được bằng `node`, in bảng cặp màu, mã thoát đúng.
- **Phụ thuộc:** P0.3.

### T1.2 Token v2 trong `globals.css`
- **Mục tiêu:** Một nguồn token cho bảng v2, thay cho hai module CSS (P-2, P-3, P-6).
- **Tệp:** `frontend/app/globals.css`.
- **Thay đổi:**
  1. Thêm khối `body:has([data-brand='v2'])` và `.dark body:has([data-brand='v2'])` với bảng ở DESIGN §4.1 và §4.2.
  2. Sửa trong `.dark` toàn cục: `--destructive: #f0605d`, `--destructive-foreground: #2a0707`, `--destructive-soft: #3c1517` (sửa lỗi, có lợi cho cả admin).
  3. Thêm token dẫn xuất ở DESIGN §4.3, khai báo trên `:root, body`.
  4. `@theme inline`: thêm `--color-primary-hover`, `--color-surface-hover`, `--color-cover-placeholder`, `--color-cover-icon`, `--shadow-card-hover`, `--shadow-control-hover`.
  5. `@layer base`: `a[href], button:not(:disabled), [role=button]:not([aria-disabled=true]) { cursor: pointer }`.
  6. Chưa đụng `.admin-console-theme`, nhưng nếu `--primary-hover` và các token dẫn xuất không tính đúng trong admin thì khai báo chúng cũng trên `body.admin-console-theme`.
- **Kiểm thử:** `verify-design-tokens.mjs` đạt. Mở `/dashboard` Light và Dark: màu không đổi so với baseline trừ các cặp được sửa. Mở `/admin`: màu xanh dương giữ nguyên. Trong DevTools, kiểm `getComputedStyle(document.body).getPropertyValue('--primary-hover')` đổi theo theme và khác nhau giữa trang v2 và trang admin.
- **Hoàn thành khi:** Script token đạt. Route ngoài allowlist không đổi ngoài sửa destructive Dark. Hình chụp khớp baseline.
- **Phụ thuộc:** T1.1.

### T1.3 Phông
- **Mục tiêu:** Dấu tiếng Việt và `zh-TW` hiển thị đúng (P-11).
- **Tệp:** `frontend/app/layout.tsx`, `frontend/app/globals.css`.
- **Thay đổi:** `Geist` dùng `subsets: ["latin", "vietnamese"]`; `Geist_Mono` dùng `subsets: ["latin"]` với `preload: false`; không nạp `latin-ext`. `--font-sans` trong `@theme inline` thành `var(--font-geist-sans), "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", system-ui, sans-serif`.
- **Kiểm thử:** Chụp `vi` và `zh-TW` ở `/courses`. Mạng DevTools: tệp phông có `vietnamese`. Kích thước tải thêm ghi lại trong báo cáo.
- **Hoàn thành khi:** Ký tự `ạ ể ờ ữ` hiển thị bằng Geist. `zh-TW` dùng phông CJK. Không dịch chuyển bố cục lớn (CLS) so với baseline.
- **Phụ thuộc:** T1.2.

### T1.4 Button
- **Mục tiêu:** Một nguồn hành vi cho nút (P-4).
- **Tệp:** `frontend/components/ui/button.tsx`.
- **Thay đổi:** `default` hover `bg-primary-hover`. `secondary`, `outline`, `ghost` hover `bg-surface-hover` và `text-foreground`. Thay `active:translate-y-px` bằng `motion-safe:active:scale-[0.97]`. Thay `disabled:pointer-events-none` bằng `disabled:cursor-not-allowed`. Giữ một kiểu focus: `focus-visible:outline-2 outline-ring outline-offset-2` thay `ring-[3px]`. Biến thể `destructive` hover `color-mix` tối 8%. Dùng easing expo-out (`cubic-bezier(0.16, 1, 0.3, 1)`), chỉ chuyển các thuộc tính cần thiết (không dùng `transition: all`). Vùng chạm tối thiểu 36px trên desktop và 44px trên `@media (pointer: coarse)` (sàn WCAG 2.2 AA là 24px).
- **Kiểm thử:** Chụp nút ở nghỉ, hover, nhấn, focus, disabled trên `/courses/[id]`. Quét hồi quy `/admin/users`, `/auth/signin` (nút đa dạng). Kiểm `grep` `text-white` kết hợp `bg-primary` trong `app` và `components`: ghi danh sách vị trí sẽ lệch ở Dark (chữ tối trên nền sáng), xử lý nếu thuộc route v2.
- **Hoàn thành khi:** Hành vi đúng DESIGN §8.1. Không focus hai lớp. Nút disabled không đổi khi hover. Giảm chuyển động tắt `scale`.
- **Phụ thuộc:** T1.2.

### T1.5 Badge
- **Mục tiêu:** Một ngôn ngữ nhãn trạng thái (P-5, D-5).
- **Tệp:** `frontend/components/ui/badge.tsx`, `frontend/components/learner/RegistrationCenterView.tsx` (`EnrollmentPill`).
- **Thay đổi:** `success`, `warning`, `destructive`, `info` dùng công thức DESIGN §8.2. Thêm prop `dot?: boolean`. Thêm tone trung tính qua `variant="outline"` hoặc `secondary` với chấm khi truyền `dot`. Giữ `data-variant`. `EnrollmentPill` chuyển sang `Badge` với `dot`. Huy hiệu số đếm (`PendingHomeworkCard`, `LearnerAssessmentsCard`) dùng `secondary`.
- **Kiểm thử:** Chụp mọi trạng thái nhãn ở bốn tone Light/Dark. Quét `/admin/courses`, `/admin/assessments` (nhiều Badge) để xác nhận mật độ chấp nhận được. Chạy `verify-design-tokens` cho công thức nhãn trên `muted`.
- **Hoàn thành khi:** Không còn quy tắc thuộc tính `[data-slot=badge]` trong CSS. Chữ nhãn ≥ 4,5:1 mọi tone. Huy hiệu đếm không có chấm.
- **Phụ thuộc:** T1.2.

### T1.6 Lớp tiện ích tương tác và Tabs
- **Mục tiêu:** Thay `data-learner-*` và `.cardGroup/.listRow` (P-6).
- **Tệp:** `frontend/app/globals.css`, `frontend/components/ui/tabs.tsx`.
- **Thay đổi:** Trong `@layer components` thêm `.interactive-card` (hover: `-2px`, viền theo `--ring` 60%, một bóng gọn có offset `--shadow-card-hover`; `:has(:focus-visible)` viền `--ring`; chỉ nhấc trong `motion-safe`; phản hồi khi bao ngoài `.group:hover`) và `.interactive-row` (hover `--surface-hover`; `:has(:focus-visible)` viền trong). Thẻ nghỉ trong phạm vi v2 chỉ khai báo độ cao bằng viền (bỏ `shadow-xs` trên thẻ đã có viền). `TabsTrigger`: hover chưa chọn `bg-surface-hover`, nhấc `-1px` trong `motion-safe`, trạng thái chọn theo DESIGN §8.4. Dùng easing expo-out (`cubic-bezier(0.16, 1, 0.3, 1)`), không dùng `transition: all`.
- **Kiểm thử:** Thử riêng trên một thẻ và một hàng thử nghiệm bằng DevTools. Giảm chuyển động bật: không dịch chuyển. Quét tab ở `/admin/*` có `Tabs`.
- **Hoàn thành khi:** Hai lớp hoạt động độc lập khỏi module CSS. Tab không rung khi con trỏ ở mép (giữ vùng đệm `::after` nếu cần).
- **Phụ thuộc:** T1.2.

### T1.7 SegmentedControl
- **Mục tiêu:** Thay sáu nhóm nút tự viết (P-7, D-6).
- **Tệp:** tạo `frontend/components/ui/segmented-control.tsx`. Sửa `RegistrationCenterView.tsx`, `CourseHistoryCard.tsx`, `MandatoryCoursesCard.tsx`.
- **Thay đổi:** API theo DESIGN §8.3: `options: {value, label, count?, icon?}[]`, `value`, `onValueChange`, `aria-label`, `size`. Khai báo component ở module level. Kích thước đạt `min-h-9` (desktop) và `min-h-11` trên `@media (pointer: coarse)` (P-17). Mỗi nút có `aria-pressed`, không dùng `transition: all`. Mục đang chọn dùng `bg-accent text-accent-foreground font-semibold ring-1 ring-inset ring-accent-foreground/65` (P-18). Thay các nhóm: loại, đăng ký, bố cục lưới/danh sách ở `/courses`. `Khóa học/Lộ trình`, lọc trạng thái ở lịch sử. `Theo nhóm/Theo hạn` ở khóa bắt buộc. Trên mobile 360px ở `/courses`, giữ gọn vùng lọc để tránh tràn/nhiễu (13 lựa chọn). Không thêm khóa i18n. Nhãn và `aria-label` dùng khóa sẵn có (`c.title`, `d.courseHistory.title`, `d.mandatory.title`, `viewList`, `viewGrid`).
- **Kiểm thử:** Chụp từng trạng thái. Bấm Tab và Enter/Space. Màn hình hẹp: cuộn ngang không tràn trang. Kiểm số đếm đổi đúng theo bộ lọc.
- **Hoàn thành khi:** Trạng thái chọn khác hover khác focus. Không còn nút `bg-primary` đặc cho bộ lọc. Hành vi lọc, phân trang, dữ liệu không đổi so với baseline.
- **Phụ thuộc:** T1.2, T1.6 (token hover). Nếu D-6 được duyệt theo phương án khác, điều chỉnh trạng thái chọn trong task này.

### T1.8 CourseCover
- **Mục tiêu:** Bìa trống đúng màu mọi nơi (P-8).
- **Tệp:** `course-cover.tsx`, `RegistrationCenterView.tsx`, `course-detail-content.tsx`, `CourseHistoryCard.tsx`, `MandatoryCoursesCard.tsx`.
- **Thay đổi:** Lớp mặc định của bìa trống dùng `bg-cover-placeholder text-cover-icon`. Bỏ các lần truyền `fallbackClassName`. Giữ prop trong chữ ký.
- **Kiểm thử:** Ba route với khóa không ảnh, Light/Dark.
- **Hoàn thành khi:** Bìa trống giống nhau ở ba route. Không còn tham chiếu `coverPlaceholder`.
- **Phụ thuộc:** T1.2.

### T1.9 Hợp nhất phạm vi và gỡ module CSS
- **Mục tiêu:** Một cơ chế duy nhất, sửa P-1, P-12.
- **Tệp:** `LearnerThemeScope.tsx`, `RegistrationCenterView.tsx`, `pagination-bar.tsx`, `select-field.tsx` (nếu có prop portal), xóa hai module CSS, `course-detail-content.tsx`, `CourseHistoryCard.tsx`, `LearnerDashboardView.tsx`.
- **Thay đổi:**
  1. `LearnerThemeScope`: allowlist thêm `pathname === '/courses'`, bao bằng `<div data-brand="v2">`.
  2. `RegistrationCenterView`: bỏ `themeStyles`, `styles.*`. Thay `cardGroup/cardSurface/listRow` bằng `.group` và `.interactive-card/.interactive-row`. Theo D-12 đã duyệt: bỏ `group-hover:scale-[1.025]` ở ảnh bìa và bỏ `group-hover:text-primary` ở tiêu đề (chỉ giữ nhấc 2px, đổi viền/bóng, dịch mũi tên). Chuyển `rounded-2xl` sang `rounded-xl` và bỏ `shadow-xs` ở thẻ nghỉ trong 3 route.
  3. Thay `data-learner-row`, `data-learner-card-hit`, `data-learner-card` bằng lớp tiện ích. Bỏ các prop `contentClassName`, `pageSizeContentClassName` truyền `themeStyles.theme`.
  4. Xóa hai module CSS.
- **Kiểm thử:** `grep -R "registration-center\|routeTheme\|data-learner-\|catalog-" frontend` không còn kết quả. Chụp ba route ở ma trận §8.1 và so với ảnh trước task. Trên `/courses` kiểm `MainNav`, tab Learning Center, footer và các menu đúng bảng v2.
- **Hoàn thành khi:** Hành vi hover, focus, nhấn trên ba route trùng khớp đặc tả. `/courses` đồng nhất với `/dashboard`. Hồi quy §8.2 chỉ có khác biệt ở §8.3.
- **Phụ thuộc:** T1.4, T1.5, T1.6, T1.7, T1.8.

### T1.10 Căn chỉnh recipe trên ba route
- **Mục tiêu:** Bỏ dấu hiệu AI slop và đỏ rải rác (P-9).
- **Tệp:** `LearnerDashboardView.tsx`, `CourseHistoryCard.tsx`, `MandatoryCoursesCard.tsx`, `PendingHomeworkCard.tsx`, `LearnerAssessmentsCard.tsx`, `SkillDistributionCard.tsx`, `course-detail-content.tsx`.
- **Thay đổi (chỉ ở vị trí đã nêu, không refactor thêm):**
  - Gỡ nhãn eyebrow và chữ IN HOA giãn chữ (`LearnerDashboardView.tsx:125,177,341`) sang chữ thường/viết hoa đầu câu (P-14).
  - Bỏ `Sparkles` ở thẻ việc hôm nay (`:177`) và khối "Bạn sẽ học được gì" (`:316-318`).
  - Bỏ `bg-gradient-to-*` ở `focusBannerClass` (`:111-116`) và đầu hộp ghi danh (`:473`). Viền đầy đủ theo tone (`destructive`, `warning`, trung tính), nền `bg-card`.
  - Thay thanh viền một bên `border-l-[3px]` ở `PendingHomeworkCard.tsx:67` và `LearnerAssessmentsCard.tsx:142` bằng viền đầy đủ theo tone hoặc nền nhẹ và nhãn đứng đầu (P-15).
  - Theo D-11 đã duyệt: trên `course-detail-content.tsx`, bỏ khối "Bạn sẽ học được gì" (`:314-337`) và hai dòng cố định "Truy cập trọn đời" (`:509-514`), "Truy cập mọi thiết bị" (`:515-520`) cho tới khi có dữ liệu thật; giữ số bài học và dòng chứng chỉ theo `certificationEnabled`; giữ nguyên khóa i18n hiện có trong file locale (không xóa khóa để tuân §0).
  - Thống nhất thể hiện hạn và nghĩa vụ theo `DESIGN.md §1.2` (`CalendarClock` + tone theo trạng thái `destructive`/`warning`/trung tính) ở thẻ việc hôm nay, `MandatoryCourseRow`, `PendingHomeworkCard`, `LearnerAssessmentsCard`.
  - `text-primary` cho biểu tượng metadata (tác giả, học viên, bài học, phòng ban, vai trò, `KPI primary`) chuyển `text-muted-foreground`. Giữ `text-primary` cho liên kết và phần trăm của mục đang xem.
  - Ô số thứ tự bài học và ô biểu tượng hộp ghi danh: `bg-muted text-muted-foreground`.
  - Nhãn thứ ba trở đi trên hàng lịch sử chuyển thành chữ phụ (`ProgramHistoryRow`).
  - Nâng `text-[10px]` lên `text-[11px]` trong các tệp thuộc ba route (P-19). Chuyển `rounded-2xl` sang `rounded-xl` và bỏ `shadow-xs` trên thẻ có viền trong ba route.
  - `MandatoryCourseRow`, `PendingHomeworkCard`, `LearnerAssessmentsCard`: hàng có hành động dùng `.interactive-row`. Thẻ KPI giữ tĩnh.
  - `SkillDistributionCard`: giữ nguyên cấu trúc, thay `text-primary` ở biểu tượng bằng `text-muted-foreground`.
- **Kiểm thử:** Chụp trước/sau. Đối chiếu danh sách "Cấm" DESIGN §13 trên ba route. Không đổi chuỗi, dữ liệu, liên kết.
- **Hoàn thành khi:** Mắt người dùng thấy việc kế tiếp trước (nút chính, thẻ việc hôm nay), `primary` chiếm tỉ lệ nhỏ, không còn `Sparkles`/gradient trên ba route. Không đổi hành vi.
- **Phụ thuộc:** T1.9.

### T1.11 Hộp thoại đánh giá và khảo sát
- **Mục tiêu:** Hộp thoại mở từ `/courses/[id]` đúng bảng token (P-10).
- **Tệp:** `CourseReviewDialog.tsx`, `CourseSurveyDialog.tsx`.
- **Thay đổi:** Thay 112 literal màu Tailwind bằng token theo vai trò: nền `card`/`muted`, chữ `foreground`/`muted-foreground`, sao đánh giá `warning`, trạng thái `success`/`destructive`/`info`, lựa chọn đang chọn `accent`. Không đổi cấu trúc, logic, văn bản.
- **Kiểm thử:** Mở cả hai hộp thoại Light/Dark, `vi` và `zh-TW`, nhập, gửi, lỗi, đã gửi. `grep` literal trong hai tệp bằng 0.
- **Hoàn thành khi:** Không còn literal. Hộp thoại đạt tương phản và có focus. Luồng gửi không đổi.
- **Phụ thuộc:** T1.9.

### T1.12 Tài liệu
- **Mục tiêu:** Đồng bộ tài liệu theo quy tắc bắt buộc.
- **Tệp:** `DESIGN.md` (§2 và §16), `AGENTS.md`, `docs/PROJECT_OVERVIEW.md`, `docs/flows/FL-02-catalog.md`, `docs/flows/FL-05-dashboard-profile.md`.
- **Thay đổi:** Cập nhật bảng "Trạng thái áp dụng". Sửa mục "UI color and interaction" của `AGENTS.md` để trỏ tới kiến trúc ba tầng, bỏ chỉ dẫn "theme rollout dùng `/courses` làm tham chiếu, cập nhật nguồn token một lần" nếu đã lỗi thời. `PROJECT_OVERVIEW`: ghi ngắn hành vi sau thay đổi và liên kết `FL-02`, `FL-05`, `DESIGN.md`, thêm dòng changelog. `FL-02`, `FL-05`: điều kiện tái hiện của P-1 đến P-5, hành vi đúng, ca hồi quy, checklist QA.
- **Kiểm thử:** Đối chiếu mô tả với mã. Kiểm liên kết tương đối giữa tổng quan, flows, DESIGN.
- **Hoàn thành khi:** Không còn tài liệu nhắc `routeTheme`, `registration-center-theme.module.css` như nguồn token. Liên kết hợp lệ.
- **Phụ thuộc:** T1.10, T1.11.

### T1.13 Nghiệm thu Phase 1
- **Mục tiêu:** Chứng minh theo bằng chứng.
- **Việc làm:** Chạy toàn bộ §8.4 (bao gồm đo DevTools Performance `Recalculate Style` cho `body:has([data-brand='v2'])`). Hoàn tất §8.5 (bao gồm zoom 200% và reflow 320px). Điền checklist §11. Báo cáo: lệnh đã chạy, kết quả, phiên bản Node/pnpm so với `.nvmrc`, phần "chưa kiểm chứng" (API thật và PostgreSQL nếu không chạy).
- **Hoàn thành khi:** Mọi Acceptance Criteria đạt và checklist đủ.
- **Phụ thuộc:** T1.12.

## 10. Lộ trình đầy đủ các Phase tiếp theo (Phase 2 → Phase 5)

Tổng cộng hệ thống có 53 route `page.tsx` dưới `frontend/app/`. Sau Phase 1 (3 route: `/courses`, `/courses/[id]`, `/dashboard`), 50 route còn lại được nâng cấp theo 4 đợt kế tiếp:

### Phase 2 — Không gian Học viên cá nhân & Trang công khai (16 route)

**Phạm vi route:** `/`, `/dashboard/courses`, `/dashboard/assessments`, `/dashboard/certificates`, `/dashboard/notifications`, `/programs/[id]`, `/profile`, `/auth/signin`, `/auth/signup`, `/personality`, `/personality/results/[id]`, `/about`, `/contact`, `/help`, `/privacy`, `/terms`.

**Dependencies:** Phase 1 hoàn tất (`T1.13` PASS).

**Các task chi tiết:**
- **T2.1 — Mở rộng allowlist `LearnerThemeScope`:** thêm toàn bộ 16 route trên vào allowlist `data-brand="v2"`. Kiểm portal (menu ngôn ngữ, popover, dialog, toast).
- **T2.2 — Chuẩn hóa My Courses, Program Detail, Certificates & Notifications:**
  - Tệp: `MyCoursesView.tsx`, `ProgramDetailView.tsx`, `CertificatesCenterView.tsx`, `NotificationsCenterView.tsx`.
  - Thay `text-white` trên nền `bg-black/*` ở `MyCoursesView.tsx:299,408` bằng `bg-cover-overlay/* text-cover-foreground`.
  - Thay `border-l-[3px]` ở `NotificationsCenterView.tsx:334` bằng viền đầy đủ theo tone; nâng `text-[10px]` lên `text-[11px]`; dùng `SegmentedControl`, `.interactive-card/.interactive-row`, `Badge dot` và `rounded-xl`.
- **T2.3 — Chuẩn hóa Trung tâm Bài kiểm tra & Bài tập:**
  - Tệp: `AssessmentsCenterView.tsx`, `assessments-center/AssessmentsCenterToolbar.tsx`, `AssessmentsTabPanel.tsx`, `HomeworkTabPanel.tsx`, `HomeworkDetailSheet.tsx`.
  - Thay `border-l-[3px]` ở `HomeworkTabPanel.tsx:90` bằng viền đầy đủ theo tone; chuẩn hóa nhãn hạn `CalendarClock` theo `DESIGN.md §1.2`; kiểm `Sheet` qua portal nhận đúng theme v2.
- **T2.4 — Dọn literal màu Hồ sơ & Personality:**
  - Tệp: `app/profile/page.tsx`, `app/profile/profile-personality.tsx` (31 literal), `app/personality/page.tsx` & `results/[id]/page.tsx` (12 literal), `components/personality/*` (4 literal).
  - Chuyển toàn bộ literal Tailwind sang token semantic; giữ hex có chủ đích ở `likert-row.tsx` nếu là thang màu Likert đã thiết kế riêng.
- **T2.5 — Trang chủ, Xác thực & Trang tĩnh:**
  - Tệp: `app/page.tsx`, `app/auth/signin/page.tsx`, `app/auth/signup/page.tsx`, `components/auth/auth-field.tsx` (dùng `SegmentedControl` nếu phù hợp), `app/about`, `contact`, `help`, `privacy`, `terms`.
  - Kiểm độ tương phản, focus, responsive 360–1440px, Light/Dark, `vi`/`zh-TW`/`en`.
- **T2.6 — Nghiệm thu & Tài liệu Phase 2:** cập nhật `DESIGN.md §2`, `PROJECT_OVERVIEW.md`, `FL-01`, `FL-04`, `FL-05`, `FL-08`, `FL-11`, `FL-13`, `FL-28`, `FL-29`.

**Acceptance Criteria & Checklist Phase 2:**
- 0 `border-l-[3px]`, 0 `text-[10px]`, 0 `rounded-2xl` mới, 0 literal màu ở `profile` và `personality` pages.
- `lint`, `tsc --noEmit`, `build` PASS; kiểm Light/Dark + 3 ngôn ngữ + 360px/1440px trên toàn bộ 16 route.
- **Rollback:** gỡ route Phase 2 khỏi allowlist `LearnerThemeScope` hoặc `git revert` commit theo task.

---

<a id="responsive-qa"></a>

### Phạm vi và kiểm tra hồi quy cho Phase 3–5

[Phase 2.5](phase-2-5/README.md) đã chốt. Phase 3 đã hoàn thành triển khai và kiểm thử tự động trên Chromium. Thiết bị thực chưa kiểm chứng. Phase 4 tách thành hai chặng nghiệm thu riêng. Phase 5 vẫn là kế hoạch. Mỗi đợt ghi rõ route, thành phần dùng chung, thay đổi được phép trên từng kích thước và hành vi cần giữ trước khi sửa.

| Phạm vi | Dưới 48rem | Từ 48rem |
| --- | --- | --- |
| Nhãn đã duyệt | Chữ đậm vừa 600, màu theo [DESIGN.md](../../../DESIGN.md) | Cùng quy tắc, giữ kích thước, độ rộng cột và mật độ hiện có |
| Tinh chỉnh mobile | Chỉ đổi những dòng, bộ lọc, bảng trượt và thao tác đã nêu trong đợt | Giữ thứ tự, tab, số mục, nút, phím tắt và dữ liệu tải như trước |
| Đổi token thương hiệu | Kiểm tra sáng và tối trong phạm vi route | Chỉ thay token đã duyệt. Thay bố cục desktop phải có phạm vi riêng |

1. Chụp trước và sau với cùng tài khoản, dữ liệu, locale và theme. Kiểm tra 360, 390, 767, 768, 1024 và 1280px, thêm 320px cho nhãn dài. Đối chiếu vi, zh-TW, en ở sáng và tối. Chỉ chấp nhận sai khác đã ghi trong phạm vi.
2. Ưu tiên một nguồn trạng thái và một cây nội dung. Dùng max-md cho thay đổi chỉ trên mobile. Nếu cần hai giao diện, dùng chung dữ liệu, kiểm tra khi đổi chiều rộng để tránh gọi API hai lần, mất bản nháp, mất focus hay gửi lặp. Không đặt lại kiểu mặc định của primitive chỉ để sửa một màn hình.
3. Chạy `pnpm --dir frontend exec playwright test tests/mobile-layout.spec.ts` với frontend đang chạy và thêm ca kiểm tra cho route vừa sửa. Đo độ đậm nhãn, kiểm tra tràn ngang, bàn phím, trạng thái chọn, hủy, lỗi và thử lại. Ghi kết quả theo từng kích thước. Nếu giao diện ngoài phạm vi thay đổi, sửa tại thành phần gây ra trước khi mở rộng sang route khác.

<a id="interaction-qa"></a>

#### Kiểm tra tương tác trước khi đóng từng phase

1. Trước khi sửa, liệt kê thẻ, hàng, liên kết, nút, tab, bộ lọc và điều khiển đặc thù có thể thao tác trên từng route. Ghi hiệu ứng hiện có và đối chiếu [DESIGN.md §7–9](../../../DESIGN.md). Ghi rõ ngoại lệ được duyệt. Không tắt hiệu ứng của cả cây con.
2. Dùng chuột thật hoặc Playwright hover ở giao diện sáng và tối. Đo nền, màu chữ, viền, bóng, translate và scale khi nghỉ, rê vào, nhấn và rời đi sau khi chuyển trạng thái xong. Kiểm tra focus-visible bằng Tab và kích hoạt bằng bàn phím. Trạng thái đã chọn vẫn nhận ra được. Hàng bị khóa, nút vô hiệu và thẻ tĩnh không phản hồi như thao tác khả dụng.
3. Chạy cả no-preference lẫn reduce. Ở reduce giữ phản hồi màu và viền, bỏ dịch chuyển và co giãn. Kiểm tra cảm ứng không phụ thuộc hover. Ghi kết quả riêng với kiểm tra kích thước. Khi thiếu bằng chứng, ghi chưa kiểm chứng và giữ mở mục tương ứng.
4. Với API và web trỏ đến schema PostgreSQL thử riêng đã chạy seed-demo, đặt LMS_TEST_WEB_URL và LMS_DEMO_PASSWORD cho hai tài khoản mẫu student và admin. Để chạy ca khóa bài, bật homeworkEnabled trên demo-course-web, thêm bài tập PUBLISHED bắt buộc chưa nộp ở demo-course-web-l1 và đặt LMS_TEST_LOCKED_LESSON=/courses/demo-course-web/lessons/demo-course-web-l1. Chạy `pnpm --dir frontend exec playwright test tests/phase3-hover.spec.ts`. Kiểm tra đúng cổng trước khi chạy. Ca bị bỏ qua không tính là đạt. Bổ sung test riêng cho thao tác của từng phase.

<a id="static-audit-gate"></a>

#### Cổng kiểm tra tĩnh bắt buộc trước khi đóng Phase

Trước khi chuyển sang bước nghiệm thu trình duyệt hoặc đóng Phase 4–5, chạy quét tĩnh toàn bộ tệp `.ts`/`.tsx` thuộc phạm vi phase và xác nhận **0 vi phạm** ở 10 mục sau:

1. **0 literal màu Tailwind** (`(bg|text|border|ring|from|via|to|fill|stroke|shadow)-(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)...`) và **0 mã hex** ngoài ngoại lệ in ấn/canvas (`certificate.tsx`, `CertificateInspector.tsx`, `signature-canvas.tsx`, `layout.tsx`).
2. **0 thanh viền một bên** (`border-l-[234]`, `border-l-[3px]`, `border-l-4`). Tin chưa đọc dùng chấm `primary` + nền `bg-accent/25` + viền đầy đủ.
3. **0 `rounded-2xl`** trên thẻ, khung, skeleton; **0 `shadow-xs`** trên thẻ tĩnh có viền (bỏ `.surface` khỏi thẻ tĩnh; chỉ `.interactive-card` có bóng khi hover).
4. **0 `text-[10px]`** (cỡ nhỏ nhất là `text-[11px]`).
5. **0 trộn `focus-visible:outline-none` với `focus-visible:ring-*`**; dùng `focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2` (`-outline-offset-2` trong vùng `overflow-x-auto`).
6. **0 `hover:bg-muted/`**, **0 ghi đè màu/hover ngoài `Button`** (`hover:bg-primary/15`, `hover:bg-success/20`, `hover:bg-warning/20`), **0 `transition-all`**, **0 `bg-gradient-to-`**.
7. **0 `font-bold` trên thẻ tiêu đề (`h1`–`h4`)** (dùng `font-semibold`; `font-bold` chỉ dành cho con số KPI lớn).
8. **0 `text-primary` trên icon metadata tĩnh** hoặc ô icon trang trí lặp lại (dùng `text-muted-foreground` / `bg-muted text-muted-foreground`).
9. **0 `max-h-*` + `overflow-y-auto` thiếu tiền tố `lg:`** cho danh sách trên mobile (tránh scroll-trap `< lg`).
10. **Đồng bộ mẫu chung:** `Badge` trạng thái có `dot` khi không kèm icon; huy hiệu số chưa đọc dùng `variant="destructive"`; `FormAlert` import từ `@/components/ui/form-alert` (không import từ `admin-ui`); tab gạch chân active dùng `border-primary text-foreground`, inactive dùng `hover:bg-surface-hover`; bộ lọc nhóm dùng `SegmentedControl` hoặc `bg-accent text-accent-foreground ring-1 ring-inset ring-accent-foreground/65`.

<a id="reference-benchmark"></a>

#### Đối chiếu trực diện với `/courses` & `/dashboard` (bắt buộc cho Phase 4–5)

Mọi màn hình mới nâng cấp phải khớp ngôn ngữ xúc giác và bố cục của `/courses` và `/dashboard`, tuân thủ đầy đủ [FE Sync Checklist (`DESIGN.md §19`)](../../../DESIGN.md#19-fe-sync-checklist-bắt-buộc-chuẩn-đối-chiếu-từ-dashboard--courses), không chỉ qua kiểm tra tĩnh:

1. **Tab dạng pill & thanh lọc:** Dùng `SegmentedControl` hoặc `PillTabsList` / `PillTabsTrigger` (`frontend/components/ui/pill-tabs.tsx`) đồng bộ (`bg-accent font-semibold text-accent-foreground ring-1 ring-inset ring-accent-foreground/65` khi chọn; `hover:bg-surface-hover hover:text-foreground hover:shadow-control-hover motion-safe:hover:not-active:-translate-y-px` và `motion-safe:active:scale-[0.97]` khi chưa chọn). Không tự chế tab/filter phẳng mất bóng `--shadow-control-hover` và nhấc `-1px`.
2. **Thẻ `<Card>` tĩnh:** Mọi `<Card>` đứng yên (không phải `.interactive-card`) phải truyền `shadow-none` để triệt tiêu `shadow-xs` mặc định của primitive.
3. **Thẻ có hành động & dải KPI:** Thẻ khóa học, chứng chỉ, tổ chức có hành động dùng `.interactive-card` (nhấc `-2px` + `--shadow-card-hover`). Dải KPI dùng hàng thẻ phẳng độc lập (`rounded-xl border bg-card p-4`), không lồng hộp có viền trong khung `.panel` có viền.
4. **Điều khiển nhỏ (pill nút, nút chọn đáp án, ô số câu):** Kèm `hover:shadow-control-hover` và `motion-safe:active:scale-[0.97]`/`[0.99]` với easing `cubic-bezier(0.16, 1, 0.3, 1)` (trừ thẻ đọc/câu hỏi lớn giữ đứng yên theo chế độ Read/Exam).

### Phase 3 — Không gian Đọc bài học, Phòng thi, Chứng chỉ & Tổ chức (7 route)

**Phạm vi route:** `/courses/[id]/lessons/[lessonId]`, `/courses/[id]/certificate`, `/dashboard/assessments/[id]`, `/organizations`, `/organizations/[id]`, `/organizations/[id]/certificates/[certificateId]`, `/organizations/join`.

**Nguyên tắc chế độ Read & Focus (`DESIGN.md §9`):** tuyệt đối **không** dùng `.interactive-card` nhấc `-2px` hay hiệu ứng trang trí gây xao nhãng khi đọc bài và làm bài thi; giữ cột đọc `max-w-prose`; màu đỏ chỉ dành cho cảnh báo hết giờ hoặc vi phạm.

**Điều kiện bắt đầu:** Phase 2 và 2.5 đã chốt. Đã triển khai Phase 3 ngày 14/12/2026. Kết quả QA bên dưới.

**Các task chi tiết:**
- **T3.1 — Trình phát bài học (`components/courses/player/*` & `Lesson*`):**
  - Tệp: `LessonTopBar.tsx` (16 literal), `LessonNavigation.tsx` (16 literal), `LessonCurriculumSidebar.tsx` (8 literal + `border-l-[3px]` `:234` + eyebrow `:249,264`), `LessonLearningSections.tsx` (`:298`), `CourseHomeworkPanel.tsx`, `homework/HomeworkItem.tsx` (`:46`), `LessonConditionsCard.tsx` (`:214,308`).
  - Thay 40 literal sang token semantic; bỏ thanh viền một bên và eyebrow IN HOA; áp `data-brand="v2"`.
- **T3.2 — Phòng thi (`AssessmentTakerView.tsx` & `components/learner/assessment/*`):**
  - Tệp: `AssessmentLobby.tsx`, `AssessmentResultView.tsx`, `ExamRoomHeader.tsx`, `ExamQuestionCard.tsx`, `ExamQuestionPages.tsx`, `ExamNavigator.tsx`, `ExamDesktopNavigator.tsx`, `ExamMobileControls.tsx`, `ExamRoomDialogs.tsx`, `SubmitConfirmDialog.tsx`.
  - Áp `data-brand="v2"` với thẻ câu hỏi đứng yên. Giữ hover, focus và nhấn của từng điều khiển. Dùng `Badge` cho trạng thái và `SegmentedControl` để chọn số câu mỗi trang. Kiểm tra cả khi giảm chuyển động.
- **T3.3 — Chứng chỉ & Chứng chỉ Tổ chức:**
  - Tệp: `app/courses/[id]/certificate/page.tsx`, `app/organizations/[id]/certificates/[certificateId]/page.tsx`, `components/courses/certificate.tsx`, `lib/certificate-layout.ts`.
  - Khung điều hướng/nút tải/in dùng token v2; **giữ nguyên** 17 mã hex in ấn trên bản vẽ chứng chỉ (`certificate.tsx`, `certificate-layout.ts`).
- **T3.4 — Không gian Tổ chức (`/organizations*`):**
  - Tệp: `app/organizations/*`, `components/organizations/*`.
  - Áp `data-brand="v2"`, chuẩn hóa tab, báo cáo, bảng thành viên; giữ `Sparkles` ở `OrganizationCoachTab.tsx` vì là tính năng Trợ lý AI thực sự.
- **T3.5 — Nghiệm thu & Tài liệu Phase 3:** cập nhật `DESIGN.md §2`, `PROJECT_OVERVIEW.md`, `FL-06`, `FL-07`, `FL-08`, `FL-10`, `FL-22`, `FL-26`.

**Kiểm tra ngày 14/12/2026.** Chrome với API NestJS, dữ liệu seed-demo và PostgreSQL riêng cổng 55439. Dùng tài khoản student, trang tham gia mở không kèm mã mời. Kiểm tra cả vi, en, zh-TW ở sáng và tối. Mỗi chiều rộng kiểm tra 7 route × 6 tổ hợp, lặp lại 767px sau 768px.

| Chiều rộng (px) | 320 | 360 | 390 | 767 | 768 | 1024 | 1280 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Đúng theme v2 và trang không tràn ngang | 42/42 | 42/42 | 42/42 | 84/84 | 42/42 | 42/42 | 42/42 |

Đã thử đổi 767 → 768 → 767px khi đọc bài và khi thi, giữ vị trí cuộn, đáp án, cờ và đồng hồ đếm lên và đếm ngược. Tải PNG ở hai theme, xuất PDF chứng chỉ tổ chức ở sáu tổ hợp. Đã thử nhận lời mời hợp lệ bằng tài khoản mới, xác nhận tài khoản này không xem được chứng chỉ của học viên khác và kiểm tra 8 tab của quản trị viên tổ chức ở 320 và 1280px. Đã kiểm tra thêm bài khóa và lỗi mạng trong đợt kiểm tra tương tác bên dưới. Ma trận đo kích thước và theme, không kết luận mọi nội dung đều được dịch.

**Kiểm tra lại ngày 14/12/2026.** [17 ca tương tác](../../../frontend/tests/phase3-hover.spec.ts) và 6 ca mobile-layout đạt. Trên Chromium 1440×960, kiểm tra hover ở cả 7 route với giao diện tiếng Anh, sáng/tối và chế độ chuyển động thường/giảm. Đã kiểm tra bóng thẻ đào tạo trước và sau khi chọn, các nút chứng chỉ và lời mời, Tab/Enter, đáp án khi xem lại, hàng thành viên, bài khóa và thử lại sau lỗi mạng giả lập. Mô phỏng chạm ở 390×844 mở được chi tiết đào tạo. Chưa kiểm chứng trên thiết bị cảm ứng thực tế.

**Chốt triển khai Phase 3 ngày 14/12/2026.** Sau khi đồng bộ CTA, hover của nút trong hàng và menu cảm ứng, chạy `pnpm exec playwright test dashboard-layout mobile-layout --reporter=line` trong `frontend/` đạt 25/25 trên Chromium với dữ liệu giả lập. Xem [checklist FE](../../FE_CHECKLIST.md). Kết quả 17 ca với PostgreSQL ở trên thuộc đợt trước, chưa chạy lại trên bản chốt. Kiểm tra trên điện thoại thật còn mở.

**Acceptance Criteria & Checklist Phase 3:**
- [x] [Kiểm tra tương tác](#interaction-qa). Kiểm tra thẻ đào tạo, nút tải, in và nhận lời mời, hàng bài học, đáp án, số câu, bộ chọn số câu, thẻ tổ chức, tab và hàng thành viên.
- [x] Áp dụng [kiểm tra hai kích thước](#responsive-qa). Chuyển từ 767 sang 768px rồi quay lại khi đang học và làm bài. Giữ vị trí đọc, câu trả lời, đồng hồ và trạng thái khóa. Kiểm tra liên kết chứng chỉ theo quyền, không thay điều kiện hoàn thành.
- [x] Đạt [cổng kiểm tra tĩnh](#static-audit-gate) sau đợt rà soát đồng bộ Phase 3 (0 `rounded-2xl`, 0 `shadow-xs` trên thẻ tĩnh, 0 `text-[10px]`, 0 `border-l-4`, 0 `focus-visible:outline-none`, 0 `hover:bg-muted/`, bỏ scroll-trap mobile ở sidebar bài học).
- 0 literal màu ở `components/courses/player/*` và `assessment/*`; 0 `border-l-[3px]` và eyebrow IN HOA ở trình phát/bài tập.
- Kiểm chế độ đọc dài và phòng thi không nhấp nháy/không chuyển động thừa; kiểm in/xem chứng chỉ Light/Dark.
- **Rollback:** gỡ route Phase 3 khỏi allowlist `LearnerThemeScope` hoặc `git revert` từng task.

---

### Phase 4 — Team Center, Điểm danh & Admin Console (28 route)

- **4A (T4.1–T4.2)** áp dụng [mẫu Operate](../../../DESIGN.md#91-mẫu-giao-diện-operate) và nghiệm thu riêng [Team Center](../../flows/FL-23-team.md) cùng [điểm danh](../../flows/FL-25-attendance.md). Giữ mực ký và kiểm tra đổi chiều khi ký.
- **4B (T4.3–T4.7)** dành cho 26 route Admin. Dọn màu theo ba cụm trước hoặc cùng lúc với việc gỡ `admin-console-theme`. Nghiệm thu đủ 28 route khi kết thúc 4B.

**Phạm vi route:** `/team-center`, `/attendance/scan`, và toàn bộ 26 route `/admin/*` (`/admin`, `/admin/users`, `/admin/users/[id]`, `/admin/org-units`, `/admin/roles`, `/admin/roles/[id]`, `/admin/tags`, `/admin/media`, `/admin/courses`, `/admin/courses/new`, `/admin/courses/[id]`, `/admin/courses/ai-wizard`, `/admin/lessons`, `/admin/assessments`, `/admin/assessments/import`, `/admin/certificates`, `/admin/announcements`, `/admin/settings`, `/admin/notification-settings`, `/admin/audit-logs`, `/admin/email-logs`, `/admin/personality`, `/admin/personality/assessments`, `/admin/personality/questions`, `/admin/personality/reports`, `/admin/personality/settings`).

**Dependencies:** Phase 3 hoàn tất; giữ nguyên quy ước dùng chung nhận diện thương hiệu v2 cho Team Center và Admin với mật độ dữ liệu cao (D-7).

**Các task chi tiết:**
- **T4.1 — Đặc tả Surface Recipes mật độ cao trong `DESIGN.md`:**
  - Bổ sung chuẩn bảng dữ liệu (chiều cao hàng 40–48px, tiêu đề cột `tabular-nums`, sticky header), toolbar lọc 1 dòng, drawer chỉnh sửa bên phải, bulk action bar và cảnh báo phá hủy trước khi chạm code Admin.
- **T4.2 — Team Center & Điểm danh (`/team-center`, `/attendance/scan`):**
  - Tệp: `components/team-center/*` (`team-center-shell.tsx`, `team-dashboard-panel.tsx`, `team-attendance-panel.tsx`, `team-certificates-panel.tsx`, `team-unit-tree-table.tsx`, `attendance-*-modal.tsx`, `team-shared.tsx`).
  - Áp `data-brand="v2"`, đồng bộ bảng cây đơn vị và modal QR/chữ ký; giữ hex mực ký trong `signature-canvas.tsx`.

**Kiểm tra 4A ngày 14/12/2026** trên Node v24.24.0 (khớp `.nvmrc` 24) và pnpm 10.28.2, chạy từ thư mục gốc.

| Lệnh | Kết quả |
| --- | --- |
| `pnpm --filter lets-learn-web-frontend lint` | 0 lỗi, 4 cảnh báo ngoài phạm vi |
| `pnpm -C frontend exec tsc --noEmit` và `pnpm --filter lets-learn-web-frontend build` | Đạt |
| `pnpm --filter lets-learn build` và `pnpm -C backend exec tsc --noEmit` | Đạt |
| `node frontend/scripts/verify-team-center-ui.mjs` | Đạt. Kiểm tra cây đơn vị, màu hover sáng/tối, tab bàn phím, lọc, phân trang, CSV và duyệt chứng chỉ |
| `node frontend/scripts/verify-team-attendance-ui.mjs` | Đạt. Kiểm tra QR, danh sách, ký, giữ nét khi đổi 390×844 sang 844×390, xóa và gửi chữ ký |
| `pnpm --dir frontend exec playwright test tests/mobile-layout.spec.ts --output=../.tmp/a4-playwright --workers=2` với `LMS_TEST_WEB_URL=http://localhost:3129` | 9/9. Hai route không tràn ngang ở 320, 360, 390, 767, 768, 1024 và 1280 px, cả sáng và tối, vi/en/zh-TW |

Quét tĩnh 17 tệp của hai route và hai tệp dùng chung đã sửa, không phát hiện vi phạm trong phạm vi 4A. Các ca trình duyệt dùng API mô phỏng. Chưa kiểm chứng trên thiết bị thật với bàn phím ảo, API/DB thật hoặc bằng bộ ảnh trước và sau cùng dữ liệu. Checklist chung Phase 4 vẫn mở.

- **T4.3 — Vỏ Admin & Gỡ `admin-console-theme`:**
  - Tệp: `app/admin/layout.tsx`, `components/admin/AdminTopHeader.tsx`, `AdminSubNav.tsx`, `admin-ui.tsx`, và 32 dialog/drawer đang gắn class `admin-console-theme`.
  - Chuyển Admin sang nhận token v2 (bỏ `admin-console-theme` khỏi `body` và khỏi từng dialog portal vì token đã phủ qua `body:has([data-brand="v2"])` hoặc gắn `data-brand="v2"` trên `AdminLayout`).
- **T4.4 — Dọn literal màu nhóm Khóa học, Lộ trình & Đánh giá Admin:**
  - Tệp: `components/admin/courses/*` (`CourseReviewsTab` 48, `ProgramsTab` 37, `CourseSurveyTab` 35, `AssessmentsLinkTab` 24, `builder/*`, `ai-wizard/*`), `components/admin/assessments/*` (`AssessmentsTab` 47, `AssessmentDrawerTabs` 24, `AssessmentEditDrawer`, `QuestionFormModal`...).
  - Giữ `Sparkles` cho tính năng AI thực sự (`ai-wizard/*`, `AiQuestionGeneratorTab.tsx`).
- **T4.5 — Dọn literal màu nhóm Tổ chức, Vai trò, Thông báo & Người dùng:**
  - Tệp: `components/admin/roles/PermissionMatrix.tsx` (62 literal), `app/admin/announcements/page.tsx` (44 literal), `AnnouncementTargetsPicker.tsx` (33 literal), `OrgUnitMembers.tsx` (24 literal), `users/*`, `tags/*`, `media/*`.
- **T4.6 — Dọn literal màu nhóm Chứng chỉ, Cài đặt, Nhật ký & Personality Admin:**
  - Tệp: `app/admin/personality/*`, `components/admin/certificates/*`, `settings/*`, `overview/*`, `audit-logs`, `email-logs`.
  - Giữ các mã hex có chủ đích trong `CertificateInspector.tsx` và trình thiết kế mẫu chứng chỉ.
- **T4.7 — Nghiệm thu & Tài liệu Phase 4:**
  - Chạy kiểm chứng toàn bộ 28 route Light/Dark, 3 ngôn ngữ, bảng nhiều cột không vỡ layout; cập nhật `DESIGN.md §2`, `PROJECT_OVERVIEW.md` và các file `FL-09`..`FL-25`.

**Kiểm tra 4B ngày 14/12/2026 (Hướng A: T4.4 → T4.5 → T4.6 → T4.3 → T4.7)** trên Node `v24.24.0` (khớp `.nvmrc` `24`) và pnpm `10.28.2`, chạy từ thư mục gốc.

| Lệnh / Cổng | Kết quả |
| --- | --- |
| Quét tĩnh 171 tệp `app/admin`, `components/admin`, `components/attendance` | ✅ 0 `admin-console-theme`, 0 literal màu Tailwind, 0 `rounded-2xl`, 0 `shadow-xs`, 0 `text-[10px]`, 0 `focus-visible:outline-none`, 0 `hover:bg-muted/`, 0 `transition-all`, 0 `bg-gradient-to-`, 0 `border-l-`, 0 `font-bold` tiêu đề. Giữ 6 hex in ấn `CertificateInspector.tsx`, `Sparkles` ở tính năng AI (`ai-wizard/*`, `CreateCourseMenu.tsx`, `AiQuestionGeneratorTab.tsx`), `styles.eyebrow` bản in `AttendanceSheetPreview.tsx` |
| `node frontend/scripts/verify-design-tokens.mjs` | ✅ Đạt (Light/Dark + `.dark` destructive) |
| `pnpm --filter lets-learn-web-frontend lint` | ✅ 0 lỗi, 4 cảnh báo ngoài phạm vi |
| `pnpm --dir frontend exec tsc --noEmit` | ✅ Đạt |
| `pnpm --filter lets-learn-web-frontend build` | ✅ Đạt (Next.js 16.4.6, 46/46 static pages) |
| Backend build (`lets-learn`) | Không áp dụng (không đổi backend) |
| Kiểm tra trình duyệt / Playwright / thiết bị thật / API+DB thật cho 26 route Admin | Chưa kiểm chứng |

**Acceptance Criteria & Checklist Phase 4:**
- [x] Đạt [cổng kiểm tra tĩnh](#static-audit-gate) cho cả 4A (19 tệp) và 4B (171 tệp).
- [ ] [Kiểm tra tương tác](#interaction-qa) trên trình duyệt thật cho 26 route Admin Console (chưa kiểm chứng; 4A đã kiểm 9/9 Playwright).
- [ ] Áp dụng [kiểm tra hai kích thước](#responsive-qa) trên trình duyệt thật cho 26 route Admin Console (chưa kiểm chứng; 4A đã kiểm 7 độ rộng).
- [x] 0 class `admin-console-theme` còn lại trong TSX; 0 literal màu Tailwind ngoài danh sách ngoại lệ có chủ đích.
- [ ] Toàn bộ bảng quản trị, drawer, modal, bulk action bar và toast hiển thị đúng Light/Dark (cần kiểm chứng trực quan trên trình duyệt ở bước QA sau).
- **Rollback:** `git revert` theo từng module (`T4.2`..`T4.6`); nếu cần giữ Admin ở xanh dương tạm thời, hoàn tác `T4.3` không ảnh hưởng Learner.

---

### Phase 5 — Chuyển Token lên Toàn cục & Dọn sạch Hạ tầng Chuyển tiếp

**Phạm vi:** toàn bộ repo (`globals.css`, `layout.tsx`, xóa `LearnerThemeScope.tsx`, cập nhật `verify-design-tokens.mjs`).

**Dependencies:** Phase 1, 2, 3, 4 đều đã nghiệm thu xong (100% route đã duyệt trên v2).

**Các task chi tiết:**
- **T5.1 — Nâng token v2 lên `:root` và `.dark` trong `globals.css`:**
  - Thay bộ màu `:root` và `.dark` cũ bằng bảng token v2; xóa khối `body:has([data-brand='v2'])`, xóa `.admin-console-theme` và lớp `.eyebrow` cũ nếu không còn tham chiếu.
- **T5.2 — Gỡ `LearnerThemeScope` & cập nhật `viewport.themeColor`:**
  - Xóa `frontend/components/layout/LearnerThemeScope.tsx` và gỡ wrapper khỏi `frontend/app/layout.tsx`.
  - Cập nhật `viewport.themeColor` trong `frontend/app/layout.tsx`: `#e8ebf0` (Light) và `#111317` (Dark).
- **T5.3 — Rà soát tổng thể & Cập nhật `verify-design-tokens.mjs`:**
  - Chỉnh `verify-design-tokens.mjs` kiểm trực tiếp `:root` và `.dark`.
  - Grep toàn repo xác nhận: 0 `data-brand`, 0 `routeTheme`, 0 `admin-console-theme`, 0 literal màu Tailwind ngoài ngoại lệ đã ghi nhận.
- **T5.4 — Nghiệm thu cuối cùng & Tài liệu:**
  - Chạy `verify-design-tokens.mjs`, `lint`, `tsc --noEmit`, `build`, đối chiếu ảnh và kiểm tra hành vi theo bảng phạm vi trên Learner, Team Center và Admin.
  - Cập nhật `DESIGN.md §2` (100% route hoàn tất) và `docs/PROJECT_OVERVIEW.md`.

**Kiểm tra Phase 5 ngày 14/12/2026** trên Node `v24.24.0` (khớp `.nvmrc` `24`) và pnpm `10.28.2`, chạy từ thư mục gốc:

| Lệnh / Cổng | Kết quả |
| --- | --- |
| Quét `frontend/` tìm `data-brand\|LearnerThemeScope\|admin-console-theme\|routeTheme` | ✅ 0 kết quả |
| `node frontend/scripts/verify-design-tokens.mjs` | ✅ Đạt (48/48 cặp Light `:root` & Dark `.dark` đạt chuẩn WCAG) |
| `pnpm --filter lets-learn-web-frontend lint` | ✅ 0 lỗi, 4 cảnh báo ngoài phạm vi |
| `pnpm --dir frontend exec tsc --noEmit` | ✅ Đạt |
| `pnpm --filter lets-learn-web-frontend build` | ✅ Đạt (Next.js 16.4.6, 46/46 static pages) |
| `node frontend/scripts/verify-team-center-ui.mjs` | ✅ Đạt (Chromium, API mock: Light/Dark hover, keyboard Tab, lọc, phân trang, CSV, duyệt chứng chỉ) |
| `node frontend/scripts/verify-team-attendance-ui.mjs` | ✅ Đạt (Chromium, API mock: QR, danh sách, chữ ký 390×844 ↔ 844×390, gửi) |
| `pnpm --dir frontend exec playwright test tests/dashboard-layout.spec.ts tests/mobile-layout.spec.ts --reporter=line` (`LMS_TEST_WEB_URL=http://localhost:3135`) | ✅ Đạt (28/28 ca trên Chromium với API mock, gồm Light/Dark, `vi`/`en`/`zh-TW`, 320–1440px) |
| Script kiểm chứng Phase 5 + Admin (`verify-phase5-browser.mjs` trên Chromium, API mock) | ✅ Đạt (27/27 route: `/courses`, `/dashboard`, `/non-existent-phase5-check` 404, `/team-center`, 23 route `/admin/*`; Light `#b02238`/`#e8ebf0` & Dark `#ea5f73`/`#111317`, 0 `[data-brand]` / `.admin-console-theme`, `VisualViewportSync`, không tràn ngang 360/1280px, portal menu, 0 `pageerror`) |
| Backend build (`lets-learn`) | Không áp dụng (không đổi backend) |
| Thiết bị cảm ứng thật & API/DB PostgreSQL thật | Chưa kiểm chứng |

**Acceptance Criteria & Checklist Phase 5:**
- [x] Hoàn tất mã nguồn T5.1–T5.3 (`:root`/`.dark` toàn cục, xóa `LearnerThemeScope.tsx`, `data-brand="v2"`, `.admin-console-theme`, `.eyebrow`, tách `VisualViewportSync.tsx`, cập nhật `viewport.themeColor` và script/test).
- [x] Kiểm tra trình duyệt Chromium với API mock cho Learner, Tổ chức, Team Center, Điểm danh, 404 và 23 route Admin sau khi chuyển token toàn cục (`28/28` Playwright layout + `2/2` Team/Attendance scripts + `27/27` route check).
- [ ] Kiểm tra trên thiết bị cảm ứng thật và API/DB PostgreSQL thật (chưa kiểm chứng).
- [x] Không còn tầng tương thích hay allowlist route nào; `:root` và `.dark` là nguồn token duy nhất toàn web.
- **Rollback:** `git revert` commit Phase 5 để khôi phục ngay cơ chế allowlist nếu phát hiện màn hình sót chưa kiểm.

## 11. Tiêu chí chấp nhận (Acceptance Criteria) và checklist nghiệm thu

### 11.1 Tiêu chí theo task

| Task | Tiêu chí chính (bắt buộc đạt) |
| --- | --- |
| T1.1 | Script bắt lỗi trên token lỗi và đạt trên token sửa, kể cả viền chọn phi văn bản ≥ 3:1 |
| T1.2 | Script token đạt. Route ngoài allowlist không đổi ngoài sửa destructive Dark. Token dẫn xuất tính lại đúng theo phạm vi |
| T1.3 | Dấu tiếng Việt đúng phông (subset `vietnamese`, bỏ `latin-ext`, `Geist_Mono` `preload: false`). `zh-TW` dùng phông CJK. Không CLS đáng kể |
| T1.4 | Một vòng focus. Disabled không hover, có con trỏ riêng. Nhấn co 0,97 và tắt khi giảm chuyển động |
| T1.5 | Không còn quy tắc thuộc tính cho Badge. Nhãn ≥ 4,5:1. Huy hiệu đếm không chấm |
| T1.6 | Hai lớp hoạt động độc lập. Không nhấc trong giảm chuyển động |
| T1.7 | Sáu nhóm nút đã thay. Vùng chạm `min-h-9` / `min-h-11` (cảm ứng). Trạng thái chọn (`ring-accent-foreground/65`), hover, focus phân biệt. Hành vi lọc không đổi |
| T1.8 | Bìa trống nhất quán ba route |
| T1.9 | Hai module CSS bị xóa. `/courses` đồng nhất. Thẻ danh mục bỏ phóng ảnh/đổi màu tiêu đề (D-12). `rounded-xl` và thẻ nghỉ chỉ viền. `grep` sạch. Hồi quy §8.2 chỉ khác ở §8.3 |
| T1.10 | Không eyebrow IN HOA, thanh viền một bên, `text-[10px]`, `Sparkles`, gradient, `text-primary` trang trí, hay khẳng định cố định (D-11) trên ba route. Hạn thống nhất theo §1.2. Không đổi hành vi |
| T1.11 | Không literal màu ở hai hộp thoại. Luồng gửi không đổi |
| T1.12 | Tài liệu khớp mã. Liên kết hợp lệ |
| T1.13 | Mọi mục §11.2 đạt (kể cả zoom 200%, reflow 320px, Recalculate Style) |

### 11.2 Checklist nghiệm thu Phase 1

- [ ] `verify-design-tokens.mjs` đạt cả hai theme.
- [ ] `lint`, `tsc --noEmit`, `build` frontend đạt. Ghi lệnh và kết quả.
- [ ] Ba route đúng ở Light/Dark, `vi`/`zh-TW`/`en`, 360/768/1280/1440px.
- [ ] Hover, nhấn, đang chọn, focus, disabled phân biệt được ở mọi nhóm điều khiển.
- [ ] Menu ngôn ngữ, sắp xếp, phân trang, hộp thoại và toast nhận đúng bảng màu.
- [ ] Giảm chuyển động: không dịch chuyển, vẫn có phản hồi màu.
- [ ] Quét bàn phím không mất focus nhìn thấy.
- [ ] Không còn `routeTheme`, `data-learner-*`, `catalog-*`, hai module CSS.
- [ ] Không còn eyebrow IN HOA, thanh viền một bên, `text-[10px]`, hoặc khẳng định cố định (D-11) trên ba route.
- [ ] Phóng chữ trình duyệt 200% và reflow 320px đạt trên ba route; đã đo Recalculate Style cho `body:has([data-brand='v2'])`.
- [ ] Route hồi quy §8.2 chỉ khác ở §8.3.
- [ ] Không đổi API, dữ liệu, phân quyền, chuỗi i18n sẵn có.
- [ ] Không có chú thích hay chuỗi UI viết cứng trong mã mới.
- [ ] Tài liệu đã cập nhật, liên kết hợp lệ.
- [ ] Báo cáo ghi Node và pnpm so với `.nvmrc`, và các mục "chưa kiểm chứng".

## 12. Rủi ro kỹ thuật và xử lý

| Mã | Rủi ro | Xác suất | Xử lý |
| --- | --- | --- | --- |
| R-1 | Token dẫn xuất không tính lại theo phạm vi vì `var()` được tính tại nơi khai báo | Cao | Khai báo trên `:root, body` và `body.admin-console-theme`. T1.2 kiểm bằng `getComputedStyle` ở cả trang v2 và admin |
| R-2 | Nhầm `primary` và `destructive` do cùng họ đỏ (D-1) | Trung bình | Quy tắc §4.4. Mọi lỗi kèm biểu tượng và chữ. Xem `palette-preview.html` ở P0.1. Phương án B sẵn sàng |
| R-3 | Đổi `Badge` ảnh hưởng mật độ ở admin | Trung bình | Quét admin ở T1.5. Nếu quá nặng, chuyển sang phương án "biến thể riêng" của D-5 |
| R-4 | Đổi `Button` làm lệch ở route cũ (focus, disabled, hover) | Trung bình | Quét §8.2. Khác biệt hợp lệ chỉ ở §8.3 |
| R-5 | `text-white` hoặc màu chữ cứng đặt trên `bg-primary` bị sai ở Dark (chữ tối trên nền sáng) | Trung bình | `grep` ở T1.4, xử lý vị trí thuộc route v2 |
| R-6 | `SegmentedControl` mất hành vi cuộn ngang hoặc số đếm | Thấp | Kiểm ở 360px. Giữ lớp `no-scrollbar` và `overflow-x-auto` của nhóm hiện tại |
| R-7 | Thêm `vietnamese` cho Geist tăng dung lượng phông | Thấp | Đo ở T1.3. Bỏ `latin-ext`, `Geist_Mono` dùng `latin` với `preload: false`. `next/font` chỉ nạp subset cần dùng theo `unicode-range` |
| R-8 | Công cụ kiểm tra trên Node 22 khác môi trường chuẩn Node 24 | Thấp | Ghi rõ trong báo cáo. Build và `tsc` không phụ thuộc Jest |
| R-9 | Chưa có dữ liệu mẫu ổn định để chụp ảnh | Trung bình | Seed theo skill `seed-and-fixtures` trên schema tạm. Dùng cùng dữ liệu cho trước và sau |
| R-10 | Nhấc thẻ `-2px` làm tràn trong vùng `overflow-hidden` | Thấp | Giữ khoảng đệm quanh lưới như hiện tại. Kiểm ở T1.9 |
| R-11 | Chủ dự án không duyệt D-6 (đổi trạng thái chọn so với bản đã chốt) | Trung bình | T1.7 điều chỉnh theo phương án được chọn. Các task khác không phụ thuộc |
| R-12 | Công việc đang staged chưa commit bị lẫn vào thay đổi mới | Cao nếu bỏ qua P0.2 | P0.2 là cổng bắt buộc |
| R-13 | `body:has([data-brand='v2'])` gây chi phí Recalculate Style trên DOM lớn | Thấp–Trung bình | Đo Performance ở T1.13; nếu vượt ngưỡng, cân nhắc gắn `data-brand` trực tiếp lên `document.body` |

## 13. Phương án rollback

- **Cấp task:** mỗi task một commit. Hoàn tác bằng `git revert <sha>` theo thứ tự ngược với §6. T1.9 chỉ hoàn tác sau T1.10 và T1.11 vì chúng dựa vào lớp tiện ích.
- **Cấp phase:** `git revert` dải commit hoặc quay về thẻ `design-baseline` trên nhánh riêng. Không dùng `reset --hard` trên nhánh chung.
- **Rollback nhanh về mặt hình ảnh:** gỡ route khỏi allowlist trong `LearnerThemeScope` để route về bảng cũ. Hành vi trong primitive vẫn giữ.
- **Điểm không thể hoàn tác độc lập:** sửa `destructive` Dark trong T1.2 và việc xóa module CSS trong T1.9. Hai thay đổi này nằm trong commit riêng, kèm ảnh chụp trước/sau.
- Không có migration, dữ liệu hay API nào được thay đổi, nên không cần rollback dữ liệu.

## 14. Trạng thái phê duyệt

Tất cả các quyết định thiết kế **D-1 đến D-12** đã được chủ dự án phê duyệt thông qua định hướng thống nhất Design System cho toàn bộ Learner / Team Center / Admin và triển khai Phase 1 cho 3 trang `/courses`, `/courses/[id]`, `/dashboard`. Các mục backlog tùy chọn (`next/dynamic` cho hai hộp thoại đánh giá/khảo sát, đồng bộ bộ lọc `/courses` lên URL) tiếp tục giữ ngoài phạm vi Đợt 1 để tránh thay đổi hành vi/tải dữ liệu ngoài yêu cầu.
