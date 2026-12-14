# Design System — Let's Learn LMS

> **Trạng thái tài liệu:** Bản đặc tả chính thức (đã duyệt định hướng D-1 đến D-12). Mục [§2](#2-trạng-thái-áp-dụng) theo dõi tiến độ từng phase. Kế hoạch triển khai: [2026-12-12-design-system-foundation.md](docs/superpowers/plans/2026-12-12-design-system-foundation.md). Hồ sơ sản phẩm: [PRODUCT.md](PRODUCT.md).
>
> **Dành cho AI Coding Agent:** đọc §1–§2, §14 và §19 trước. Sao chép [checklist theo trang](docs/FE_CHECKLIST.md) vào biên bản QA. Khi sửa giao diện, đối chiếu §4 (màu), §8 (primitive) và §13 (chống AI slop). Không tự đặt mã màu, bóng, bo góc hay thời lượng chuyển động ngoài các giá trị trong tài liệu này.

## 1. Định hướng

**Một câu:** công cụ học tập doanh nghiệp, yên tĩnh và chính xác. Nội dung và việc cần làm đi trước, khung giao diện lùi lại, màu thương hiệu hiếm nhưng có chủ đích.

- **Nguồn cảm hứng và phần học từ mỗi nguồn**
  - **Linear, Raycast:** viền mảnh, mật độ vừa phải, trạng thái chọn rõ, phản hồi nhanh, không trang trí thừa.
  - **Apple HIG:** phân cấp bằng cỡ chữ và khoảng trắng, segmented control, focus rõ, tôn trọng giảm chuyển động.
  - **Sana Labs:** dashboard học viên chỉ nhấn việc kế tiếp, phần còn lại phẳng và yên tĩnh.
  - **Stripe Dashboard:** số liệu `tabular-nums`, bảng dày dữ liệu mà không ngộp.
  - **Coursera, Frontend Masters:** thẻ danh mục có ảnh dẫn dắt, tối đa 2–3 thông tin cốt lõi trên thẻ.
- **Không sao chép.** Lấy nguyên tắc, không lấy hình thức. Bản sắc của dự án nằm ở sắc đỏ thương hiệu tiết chế, nền xám lạnh, ngôn ngữ nhãn trạng thái trung tính và một chỗ nhấn riêng của LMS doanh nghiệp (§1.2).

### 1.1 Mục tiêu, phi mục tiêu, anti-goal

- **Mục tiêu:** người học thấy ngay việc cần làm kế tiếp. Người quản lý và quản trị quét dữ liệu nhanh. Một ngôn ngữ thiết kế dùng lại được cho mọi route mà AI Coding Agent không phải đoán.
- **Phi mục tiêu:** không làm giao diện trang trí, không đổi luồng nghiệp vụ, không thêm thư viện giao diện.
- **Anti-goal (thất bại dù chạy đúng):** giao diện đọc như mẫu SaaS chung chung. Màu đỏ thương hiệu bị nhầm với trạng thái lỗi. Khẳng định trên giao diện không có dữ liệu thật phía sau.
- **Chỉ số thành công:** tương phản đạt ngưỡng ở cả hai theme, một nguồn token duy nhất, không còn selector ghi đè primitive, ba route đồng nhất Light/Dark và `vi`/`zh-TW`/`en`.

### 1.2 Chỗ nhấn riêng duy nhất: hạn và nghĩa vụ

Đào tạo bắt buộc, hạn chót, quá hạn và bài tập chờ nộp là chất liệu riêng của sản phẩm. Đây là nơi duy nhất được phép "lên tiếng" hơn phần còn lại. Mọi thứ xung quanh giữ yên tĩnh.

- Thông tin hạn luôn dùng cùng một cách thể hiện: biểu tượng `CalendarClock`, nhãn hạn, và tone theo trạng thái (`destructive` quá hạn, `warning` sắp hạn, trung tính còn thời gian). Đặt ở cùng vị trí trên dòng metadata.
- Chỉ áp dụng nơi dữ liệu hạn đã có sẵn: hàng khóa bắt buộc, thẻ việc hôm nay, bài tập chờ nộp, bài kiểm tra. Không thêm trường dữ liệu hay đổi API để mở rộng.
- Không dùng thanh viền một bên, nền gradient hay hiệu ứng riêng. Sự nổi bật đến từ tone màu, vị trí nhất quán và chữ rõ nghĩa.
- **Một hệ thiết kế, ba không gian làm việc.** Learner, Team Center và Admin dùng chung token, primitive và quy tắc tương tác. Khác nhau ở bố cục, mật độ và mức dùng màu nhấn ([§9](#9-không-gian-làm-việc-và-mật-độ)).

## 2. Trạng thái áp dụng

| Hạng mục | Hiện trạng trong code | Mục tiêu |
| --- | --- | --- |
| Token màu | Token Brand v2 đã nâng lên `:root`/`.dark` trong `frontend/app/globals.css`. Đã xóa `LearnerThemeScope`, `data-brand="v2"` và 2 file CSS module thử nghiệm | Hoàn tất toàn cục (`:root`/`.dark`) |
| Route dùng bảng mới | **Phase 1–5 hoàn tất (53/53 route + trang 404/lỗi):** toàn bộ Learner, Tổ chức, Team Center, Điểm danh và Admin đều dùng chung token v2 toàn cục từ `:root`/`.dark` (tách `VisualViewportSync` khỏi `LearnerThemeScope` cũ, đồng bộ `viewport.themeColor` `#e8ebf0`/`#111317`) | Hoàn tất toàn hệ thống; đã kiểm chứng Chromium (API mock), thiết bị thật & API/DB thật chưa kiểm chứng |
| Hành vi hover, focus, nhấn | Nằm trực tiếp trong primitive (`Button`, `Badge` có `dot`, `Tabs`, `SegmentedControl`, `CourseCover`) và `.interactive-card`/`.interactive-row` trong `globals.css` | Giữ nhất quán toàn hệ thống |
| Admin | Toàn bộ 26 route `/admin/*` dùng chung token Brand v2 toàn cục từ `:root`/`.dark`; đã xóa khối CSS `.admin-console-theme` khỏi `globals.css` và gỡ `data-brand="v2"` khỏi `AdminLayout` | Hoàn tất toàn cục |
| Phông | `Geist` subset `latin` + `vietnamese`, `Geist_Mono` `latin` (`preload: false`), fallback CJK hệ thống | Giữ ổn định toàn hệ thống |

Cập nhật bảng này mỗi khi một phase hoàn tất.

**Cập nhật 14/12/2026 (Phase 5).** Đã nâng toàn bộ token Brand v2 lên `:root`/`.dark` trong [globals.css](frontend/app/globals.css), xóa khối `.admin-console-theme`, `.eyebrow` và các rule `body:has([data-brand="v2"])`; gỡ bỏ [LearnerThemeScope] và `data-brand="v2"` khỏi `AdminLayout` (tách phần đồng bộ `visualViewport` sang [VisualViewportSync](frontend/components/layout/VisualViewportSync.tsx)); cập nhật `viewport.themeColor` (`#e8ebf0`/`#111317`) và `verify-design-tokens.mjs`. Toàn bộ 53 route và trang 404/lỗi hiện dùng một nguồn token duy nhất. Đã kiểm chứng trên Chromium (API mock): `verify-team-center-ui.mjs`, `verify-team-attendance-ui.mjs`, `dashboard-layout.spec.ts` + `mobile-layout.spec.ts` (28/28) và quét 27 route gồm 23 route `/admin/*` + 404 (Light/Dark, 0 `[data-brand]`/`.admin-console-theme`, `VisualViewportSync`, không tràn ngang 360/1280px). Thiết bị cảm ứng thật và API/DB PostgreSQL thật chưa kiểm chứng.

**Cập nhật 14/12/2026 (Phase 1–4B).** Phase 2 đã có đủ 16 route trong `LearnerThemeScope` theo [phạm vi §10](docs/superpowers/plans/2026-12-12-design-system-foundation.md). Đã triển khai [Phase 2.5](docs/superpowers/plans/phase-2-5/README.md). Phase 3 đã áp dụng v2 cho bài học, chứng chỉ khóa học, phòng thi, danh sách tổ chức, trang tham gia, workspace và chứng chỉ tổ chức; đồng thời đồng bộ nền tảng (`Card` bỏ `shadow-xs` mặc định, thêm primitive `PillTabs`, đồng bộ `LearningCenterShell`/`CatalogFilterSheet`) và khóa [FE Sync Checklist bắt buộc (§19)](#19-fe-sync-checklist-bắt-buộc-chuẩn-đối-chiếu-từ-dashboard--courses) cho toàn bộ Phase 3–5. Cột đọc dùng max-w-prose. Trạng thái chọn, đánh dấu và cảnh báo giờ thi không phụ thuộc chuyển động. Giữ màu bản vẽ chứng chỉ khóa học. Phase 4A áp dụng v2 cho `/team-center` và `/attendance/scan`. Phase 4B áp dụng v2 cho toàn bộ 26 route `/admin/*`, dọn toàn bộ literal màu Tailwind và vi phạm tĩnh trong `app/admin` & `components/admin`, bỏ `admin-console-theme` khỏi TSX và chuyển sang mật độ Operate (`TableSurface` 40–48px không `shadow-xs`, `AdminPageHeader` bỏ eyebrow, giữ ngoại lệ 6 hex in ấn ở `CertificateInspector.tsx` và `Sparkles` cho tính năng AI).

### 2.1 Phase 2.5 — Nhãn chung, bố cục riêng theo màn hình

**Cả web và mobile** dùng nhãn trường, nhóm, KPI và điều hướng có độ đậm 600 (font-semibold). Dùng text-foreground trên nền thường, giữ màu ngữ nghĩa cho trạng thái được chọn, cảnh báo và lỗi. Mô tả và gợi ý dùng text-muted-foreground. Giữ nguyên cỡ chữ và khoảng cách hiện có. Áp dụng tại thành phần sử dụng, giữ mặc định của primitive cho các màn hình khác.

**Chỉ mobile** áp dụng các thay đổi bố cục và thao tác dưới đây, cùng ngưỡng dưới 48rem với MobileBottomNav. Từ md (768px mặc định), giữ bố cục, bộ lọc và thao tác của e6a2505. So sánh 767px và 768px khi sửa thành phần chung. [Quy tắc kiểm tra Phase 3–5](docs/superpowers/plans/2026-12-12-design-system-foundation.md#responsive-qa).

[Preview học tập](docs/superpowers/plans/phase-2-5/learning.png) · [Preview tài khoản, Inbox và bộ lọc](docs/superpowers/plans/phase-2-5/account.png)

- Tổng quan trả lời “Tôi nên làm gì tiếp?”. Hiển thị KPI, công việc, tối đa ba khóa mới đăng ký và phân bố kỹ năng. Trên mobile, chạm hàng có dấu › để điều hướng. Bỏ nút nền đặc lặp lại ở từng khóa và bài kiểm tra. Giữ nút rõ ràng khi xác nhận, bắt đầu tính giờ, nộp hoặc lưu. Tab chọn dùng chữ foreground và gạch chân primary. Thanh tiến độ mảnh hơn, có số liệu kèm theo.
- Trung tâm danh sách sở hữu tìm kiếm, bộ lọc và phân trang. Bổ sung cho §8 và §18.5 trên mobile, nhóm chuyển loại có hai lựa chọn ngang bằng, gạch chân mục đang chọn, không khung nền ngoài. Giữ ngữ nghĩa nút chọn khi lọc, dùng Tabs khi đổi panel. Dùng lại primitive theo phạm vi, giữ mặc định nơi khác.
- Mỗi nhóm dùng một nền card, chia hàng bằng border. Lề màn hình 16px, đệm hàng 12–16px, cách nhóm 16px (`flex flex-col gap-4`, `py-4`) đồng nhất từ `320px` đến `767px`. Không đặt chiều cao tối thiểu chỉ để lấp màn hình. Khoảng trống nhường cho `MobileBottomNav` (`4.75rem + safe-area-inset-bottom`) được áp vào `Footer` khi `nav[data-mobile-bottom-nav]` hiện diện để tránh khoảng nền trống phía trên `Footer`. Giữ vùng chạm và focus theo §18.
- Inbox dùng chấm primary, tiêu đề đậm và nền pha nhẹ (accent/25 trên card) cho tin mới. Tin đã đọc dùng card và chữ thường. Ghim độc lập với trạng thái đọc. Đặt “Đánh dấu đã đọc” trong menu … riêng. Giữ tên trạng thái cho trình đọc màn hình.
- Tài khoản nhóm thông tin cá nhân, cài đặt và lối tắt học tập. Hàng chỉ đọc không có mũi tên. Chỉ tải biểu mẫu nặng khi cần nếu vẫn giữ được dữ liệu đang sửa. Không tạo bản sao danh sách khóa học.

## 3. Kiến trúc ba tầng

1. **Token** (`frontend/app/globals.css`): nguồn sự thật duy nhất cho màu, bóng, bo góc, chuyển động. Tiện ích Tailwind lấy qua `@theme inline`.
2. **Primitive** (`frontend/components/ui/`): `Button`, `Badge`, `Card`, `Tabs`, `Progress`, `SegmentedControl`, `Input`, `Select`, `Dialog`, `DropdownMenu`, `EmptyState`, `ErrorState`, `Skeleton`. Mọi hành vi hover, focus, nhấn, vô hiệu hóa nằm ở đây.
3. **Surface recipe** (component theo màn hình): ghép primitive thành thẻ khóa học, hàng lịch sử, thẻ số liệu, thanh bộ lọc, bảng quản trị. Recipe không định nghĩa màu mới và không viết lại hành vi tương tác.

Quy tắc đi kèm:

- Màu mới cần vai trò mới thì thêm token, không dùng literal. Chỉ thêm primitive khi một mẫu lặp từ ba nơi trở lên với cùng ngữ nghĩa.
- Giữ cấu trúc đang hoạt động tốt. Không đổi tên, di chuyển hoặc gộp component khi chưa có lý do ghi trong kế hoạch.
- Không dùng file CSS Module để ghi đè primitive từ ngoài.

## 4. Màu

### 4.1 Token cơ sở

Giá trị đã kiểm tỉ lệ tương phản WCAG (script ở `scratch/contrast.mjs` của phiên thiết kế, sẽ chuyển thành `frontend/scripts/verify-design-tokens.mjs` trong kế hoạch).

| Token | Light | Dark | Ghi chú |
| --- | --- | --- | --- |
| `--background` | `#e8ebf0` | `#111317` | Giữ bảng đã chốt trên `/courses` |
| `--foreground` | `#1b2230` | `#f2f3f5` | |
| `--card` | `#f1f3f6` | `#1a1d23` | |
| `--popover` | `var(--card)` | `#20242c` | |
| `--primary` | `#b02238` | `#ea5f73` | Light: chữ trắng 6,71:1. Dark: chữ tối `#220509` 5,84:1 |
| `--primary-foreground` | `#ffffff` | `#220509` | Dark dùng chữ tối trên nền hồng sáng |
| `--secondary` / `-foreground` | `#dde1e8` / `#2b3445` | `#232730` / `#f2f3f5` | |
| `--muted` / `-foreground` | `#e0e4ea` / `#566174` | `#161920` / `#a1a7b3` | |
| `--accent` / `-foreground` | `#f8e1e5` / `#9a1b30` | `#3a1c22` / `#ff9aa8` | Nền nhấn nhẹ, chữ trên nền nhấn |
| `--border` | `#d0d6df` | `#2b2f38` | Viền trang trí |
| `--input` | `#788497` | `#6b7280` | Viền ô nhập, đạt 3:1 |
| `--ring` | `var(--primary)` | `var(--primary)` | Focus |

Tương tác `--primary` làm chữ: Light đạt 6,03:1 trên `--card`, 5,61:1 trên `--background`. Dark đạt 5,13:1 trên `--card`, 4,73:1 trên `--popover`. Vì vậy `text-primary` dùng được cho liên kết và số nhấn mà không cần quy tắc ghi đè `.text-primary`.

### 4.2 Token trạng thái

Giữ các giá trị đã có cho `success`, `warning`, `info`. Sửa các điểm sau:

| Token | Light | Dark | Lý do |
| --- | --- | --- | --- |
| `--destructive` | `#c62828` | `#f0605d` | Light cũ `#dc2626` trên `#fef2f2` chỉ đạt 4,41:1; `#c62828` đạt 5,14:1. Dark cũ `#ef4444` cho chữ trắng 3,76:1 |
| `--destructive-foreground` | `#ffffff` | `#2a0707` | Dark thiếu giá trị riêng, đang rơi về chữ trắng |
| `--destructive-soft` | `#fef2f2` | `#3c1517` | Dark cũ `#762020` cho chữ `--destructive` chỉ 2,79:1 |

Quy tắc chữ trạng thái:

- **Chữ trên nền xám trung tính** (`--muted`) không dùng trực tiếp `text-success`, `text-warning`, `text-destructive` vì `--success` đạt 3,93:1 và `--warning` 4,21:1 trên `--muted` Light. Dùng công thức nhãn ở [§8.2](#82-badge).
- Màu chỉ có nghĩa kèm chữ hoặc biểu tượng. Không dùng màu làm tín hiệu duy nhất.

### 4.3 Token dẫn xuất

Khai báo bằng `color-mix(in oklab, ...)` trên cùng phạm vi (`:root`, `body`, phạm vi admin) với token gốc để giá trị được tính lại theo từng phạm vi.

| Token | Công thức | Dùng cho |
| --- | --- | --- |
| `--primary-hover` | `color-mix(in oklab, var(--primary) 90%, black)` Light. `color-mix(in oklab, var(--primary) 90%, white)` Dark | Hover nút chính |
| `--surface-hover` | `color-mix(in oklab, var(--card) 94%, var(--foreground))` | Hover nút phụ, hàng, tab |
| `--cover-placeholder` | `color-mix(in oklab, var(--accent) 32%, var(--card))` | Bìa trống |
| `--cover-icon` | `var(--accent-foreground)` | Biểu tượng trên bìa trống |
| `--cover-overlay` | `#000000` | Lớp phủ chữ trên ảnh bìa |
| `--shadow-card-hover` | Light `0 6px 16px -8px hsl(var(--shadow-color) / .30)`. Dark `0 8px 18px -7px rgb(0 0 0 / .65)` | Hover thẻ |
| `--shadow-control-hover` | `0 3px 7px -3px color-mix(in oklab, var(--primary) 30%, transparent)` | Hover nút lọc chưa chọn |

### 4.4 Quy tắc dùng màu 90 / 8 / 2

- **90% trung tính:** nền, thẻ, chữ, viền, biểu tượng metadata, thanh tiến độ nền.
- **8% nhấn nhẹ và trạng thái:** `accent` cho lựa chọn đang chọn, màu trạng thái trong nhãn.
- **2% `primary`:** hành động chính, thanh tiến độ, liên kết, focus.

`primary` được phép: nút chính (một nút chính nổi bật mỗi vùng), phần đã điền của `Progress`, liên kết văn bản, vòng focus, huy hiệu "Lộ trình" trên bìa, chữ phần trăm tiến độ của mục đang xem.

`primary` không được dùng cho: biểu tượng metadata tĩnh (tác giả, số học viên, số bài), ô số thứ tự bài học, nền biểu tượng trang trí, trạng thái chọn của bộ lọc và segmented control (dùng `accent`, xem D-6), bất kỳ trạng thái cảnh báo hoặc lỗi.

Lý do: `primary` và `destructive` cùng họ đỏ. Dùng `primary` tiết chế giữ cho đỏ lỗi còn nghĩa. Mọi trạng thái lỗi bắt buộc kèm biểu tượng và chữ.

### 4.5 Không dùng literal màu

- Cấm `bg|text|border|ring|from|via|to|fill|stroke-<palette>-<số>` của Tailwind (`blue-500`, `amber-100`...) và mã hex trong `.tsx`/`.ts` mới.
- Ngoại lệ có chủ đích: trình thiết kế chứng chỉ, canvas chữ ký, nội dung người dùng chọn màu, và `--cover-overlay`.
- Mã đang tồn tại (khoảng 977 vị trí ở admin, hộp thoại đánh giá và khảo sát, trình phát bài học, hồ sơ cá nhân) được xử lý khi nâng cấp từng khu vực. Không sửa hàng loạt ngoài phạm vi phase.

## 5. Hình khối và độ cao

| Thành phần | Giá trị |
| --- | --- |
| Bo góc điều khiển (nút, ô nhập, tab) | `rounded-md` đến `rounded-lg` |
| Bo góc thẻ, hộp thoại, menu | `rounded-xl` (14px). Không dùng `rounded-2xl` (18px) cho thẻ mới. Các thẻ học viên đang dùng 2xl chuyển sang xl khi được chạm tới |
| Bo góc nhãn trạng thái và số đếm | `rounded-full` |
| Viền | 1px `--border`. Không lồng quá hai lớp viền |
| Độ cao | Khai báo một lần: viền hoặc bóng, không để viền nằm dưới bóng rộng. `Card` mặc định không còn `shadow-xs`, thẻ nghỉ chỉ có viền 1px. Hover thẻ bấm được: đổi tông viền và một bóng gọn có offset (`--shadow-card-hover`). Menu và hộp thoại: `shadow-md`/`shadow-lg` |
| Nền gradient | Không dùng trên thẻ dữ liệu. Chỉ dùng lớp phủ cho chữ trên ảnh bìa |

## 6. Typography

- **Phông:** Geist cho `vi`, `en`. Đặt `--font-sans` là Geist rồi `"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", system-ui, sans-serif` để `zh-TW` không rơi về phông hệ thống thô. `next/font` khai báo Geist subset `latin` và `vietnamese` (hiện chỉ có `latin`, ký tự tiếng Việt có dấu đang rơi về phông dự phòng). Geist Mono chỉ `latin`, `preload: false`. Không nạp `latin-ext`.
- **Thang cỡ chữ:**

| Vai trò | Lớp | Trọng số |
| --- | --- | --- |
| Tiêu đề trang | `text-2xl sm:text-3xl` | `font-semibold`, `tracking-tight` |
| Tiêu đề thẻ, mục | `text-base`, `text-lg` | `font-semibold` |
| Nội dung | `text-sm` | `font-normal`, `leading-6` |
| Metadata, nhãn | `text-xs` | `font-medium` |
| Siêu nhỏ | `text-[11px]` | Cỡ tối thiểu cho chữ phụ và nhãn. Không dùng `text-[10px]` |
| Số liệu | `tabular-nums` | `font-semibold` |

- `font-bold` chỉ dành cho con số KPI lớn. Tiêu đề dùng `font-semibold`.
- Không dùng eyebrow phía trên tiêu đề. Không dùng chữ IN HOA kèm giãn chữ cho nhãn hay tiêu đề mục. Nhãn KPI viết hoa chữ đầu câu. Lớp `.eyebrow` trong `globals.css` không dùng cho giao diện mới.
- Tên dài (hai đến ba dòng) phải được cắt bằng `line-clamp` hoặc `truncate`, kèm `title` khi bị cắt.
- Mọi tiêu đề dùng `text-balance`, đoạn văn dùng `text-pretty` (đã có trong `@layer base`).

## 7. Chuyển động

| Loại | Thời lượng | Easing |
| --- | --- | --- |
| Đổi màu, viền, bóng | 140 ms | expo-out |
| Nhấc thẻ, mũi tên dịch | 160 ms | expo-out |
| Nhấn nút | 100 ms | expo-out |
| Mở menu, hộp thoại | Theo `tw-animate-css` hiện có | |

- Chỉ nhấc theo trục Y: thẻ bấm được `-2px`, nút lọc chưa chọn `-1px`. Mũi tên dịch `2px`. Một thẻ hover tối đa ba phản hồi: nhấc, đổi viền hoặc bóng, dịch mũi tên. Không phóng ảnh bìa và không đổi màu tiêu đề khi hover.
- Easing mặc định `cubic-bezier(0.16, 1, 0.3, 1)` (expo-out). Chỉ chuyển các thuộc tính cần thiết (`color`, `background-color`, `border-color`, `box-shadow`, `translate`, `scale`). Không dùng `transition: all`.
- Mọi dịch chuyển, phóng to, co nhỏ nằm trong `motion-safe`. Khi `prefers-reduced-motion: reduce` giữ phản hồi bằng màu và viền.
- Hover chỉ có trên thiết bị có con trỏ (`@media (hover: hover)`, Tailwind v4 đã bọc sẵn tiền tố `hover:`).
- Khi đổi token hoặc bố cục, đối chiếu từng thao tác trước và sau bằng chuột và bàn phím ở cả hai theme. Kiểm tra trạng thái nghỉ → hover → nhấn → rời chuột, rồi thử focus bằng Tab, trạng thái chọn và vô hiệu hóa. Chạy cả no-preference và reduce. Ảnh tĩnh và đo tràn ngang không chứng minh được hover.
- Không animation vòng lặp trang trí. Ngoại lệ: thanh tiến độ `indeterminate`, spinner, skeleton.

## 8. Primitive

### 8.1 Button

| Biến thể | Nền | Hover | Dùng khi |
| --- | --- | --- | --- |
| `default` | `bg-primary text-primary-foreground` | `--primary-hover` | Hành động chính duy nhất của vùng |
| `secondary` | `bg-secondary` | `--surface-hover` | Hành động phụ nổi bật |
| `outline` | `bg-card` + viền | `--surface-hover` | Hành động phụ |
| `ghost` | trong suốt | `--surface-hover` | Hành động nhẹ, nút biểu tượng |
| `destructive` | `bg-destructive` | tối đi 8% | Hành động phá hủy sau xác nhận |
| `link` | chữ `primary` | gạch chân | Điều hướng trong câu |

Hành vi chung (trong `button.tsx`, không ghi đè từ ngoài):

- **Con trỏ:** `cursor: pointer` cho `button`, `[role=button]`, `a[href]` bật trong `@layer base` vì Tailwind v4 mặc định `cursor: default` cho nút.
- **Focus:** một kiểu duy nhất: vòng 2px `--ring`, `outline-offset: 2px`. Trong hàng cuộn hoặc `overflow-hidden` dùng `-2px`. Không chồng `ring-[3px]` với `outline`.
- **Nhấn:** `motion-safe:active:scale-[0.97]`.
- **Vô hiệu hóa:** `opacity-50`, `cursor-not-allowed`, không có phản hồi hover.
- **Loading:** giữ nguyên chiều rộng khi cần (`preserveWidth`), `aria-busy`.
- **Vùng chạm:** mặc định trên desktop là tối thiểu 36px chiều cao (`h-9` / `size-9`, sàn WCAG 2.2 AA là 24px). Biến thể `sm`/`xs` (`32px`/`28px`) chỉ dành cho bảng dữ liệu mật độ cao ở Admin (Phase 4). Trên con trỏ thô (`@media (pointer: coarse)`) mọi biến thể đều tối thiểu 44px. Nút biểu tượng thuần có `aria-label`.
- **Focus (Tailwind v4):** luôn đặt `focus-visible:outline-solid` cùng `focus-visible:outline-2`, không trộn `outline-none` làm `--tw-outline-style` kẹt ở `none`. Trong khung có `overflow-hidden`, dùng `focus-visible:-outline-offset-2`.

### 8.2 Badge

Hai họ, không trộn:

1. **Số đếm và thẻ phân loại:** `secondary`, `outline`. Không có chấm.
2. **Nhãn trạng thái:** `success`, `warning`, `destructive`, `info`. Công thức:
   - Nền `--muted`.
   - Viền `color-mix(in oklab, <tone> 60%, var(--border))`.
   - Chữ `color-mix(in oklab, <tone> 55%, var(--foreground))`.
   - Chấm tròn 6px màu `<tone>` khi truyền `dot`. Không có biểu tượng kèm theo thì nên có `dot`.
   - Trạng thái trung tính ("Chưa đăng ký", "Chưa bắt đầu") dùng tone `--muted-foreground`.

`Badge` dùng cho số đếm trong tiêu đề (số bài tập đang chờ...) truyền `variant="secondary"`, không dùng biến thể trạng thái.

Một hàng danh sách có tối đa hai nhãn. Thông tin thứ ba trở đi chuyển thành chữ phụ.

### 8.3 SegmentedControl (mới)

Một primitive (khung ngoài cao `h-9` / `36px` cho `size="sm"` và `h-10` / `40px` cho `size="default"` với `p-[3px]`, nút con `h-full` cao `28px`/`32px` trên desktop đạt sàn WCAG 2.2 AA ≥ 24px, và `min-h-11` / `44px` trên con trỏ thô) thay cho sáu nhóm nút `aria-pressed` tự viết: bộ lọc loại và đăng ký ở `/courses`, chuyển `Khóa học/Lộ trình` và lọc trạng thái ở lịch sử khóa học, chuyển `Theo nhóm/Theo hạn` ở khóa bắt buộc, chuyển lưới/danh sách. Khớp chiều cao chuẩn `36px` của `Button`, `Input`, `SelectField` (`sm`) và `TabsList`.

- API tối giản: `options` (giá trị, nhãn, `count?`, `icon?`), `value`, `onValueChange`, `aria-label`, `size`.
- Thanh chứa `bg-muted` hoặc `bg-card` có viền, mặc định `w-fit` để không kéo giãn thừa trong khung `flex-col`; truyền `wrap` khi cần bọc hàng trên `< sm` để không khuất mục lọc. Mục đang chọn: `bg-accent text-accent-foreground font-semibold` kèm `ring-1 ring-inset ring-accent-foreground/65` (đạt 3,27:1 trên `--muted` và 3,76:1 trên `--card` Light, kiểm bằng `verify-design-tokens.mjs`). Mục chưa chọn: `text-muted-foreground`, hover `--surface-hover` và `--shadow-control-hover`, nhấc `-1px` trong `motion-safe`.
- Số đếm là một nhãn nhỏ bên trong: khi đang chọn dùng `bg-accent-foreground/15 text-accent-foreground`; khi chưa chọn dùng `bg-card` trên `surface="muted"` (tránh trùng màu nền) và `bg-muted` trên `surface="card"`.
- `aria-pressed` trên từng nút. Điều hướng bằng Tab. Không dùng Radix ToggleGroup trừ khi cần phím mũi tên (xem rủi ro trong kế hoạch).

### 8.4 Tabs

Giữ `@radix-ui/react-tabs`. `TabsList` cơ sở giữ `h-9 p-[3px]` không viền để không va chạm với `tabListClass` gạch chân của Admin; các thanh tab dạng hộp (như chi tiết khóa học) tự truyền `border border-border`. Tab đang chọn: nền `--card`, chữ `--foreground`, đổ bóng nhẹ trong thanh `bg-muted`. Tab chưa chọn: hover `--surface-hover` (không dịch trục Y để tab gạch chân giữ đúng đường cơ sở). Với thanh điều hướng chính và tab pill trong không gian Learner / Tổ chức (như `LearningCenterShell`, `OrganizationWorkspace`, `LessonContentTabs`), dùng primitive `PillTabsList` / `PillTabsTrigger` (`frontend/components/ui/pill-tabs.tsx`) dùng chung ngôn ngữ pill của `SegmentedControl` (`bg-accent text-accent-foreground ring-1 ring-inset ring-accent-foreground/65` khi chọn; `hover:bg-surface-hover hover:shadow-control-hover motion-safe:hover:not-active:-translate-y-px` khi chưa chọn). Chỉ dùng cho nội dung cùng trang. Điều hướng giữa trang dùng thanh liên kết ([LearningCenterShell](frontend/components/learner/LearningCenterShell.tsx)).

### 8.5 Thẻ, hàng và hai lớp tiện ích tương tác

- `.interactive-card`: gắn lên thẻ **bấm được**. Hover: nhấc `-2px`, viền `color-mix(var(--ring) 60%, var(--border))`, một bóng gọn `--shadow-card-hover`. Thẻ mở tổ chức và thẻ đào tạo trong tổ chức cùng dùng quy tắc này, kể cả khi đã chọn khóa. Khi bên trong có liên kết nhận focus bàn phím, viền chuyển `--ring`.
- `.interactive-row`: gắn lên hàng có liên kết hoặc hành động. Hover: `--surface-hover`. Không nhấc. Trong hàng v2 đang hover, `secondary` dùng nền `--card`. Khi trỏ trực tiếp vào nút `secondary`, `outline` hoặc `ghost`, dùng `--row-button-hover` để phân biệt với nền hàng.
- Thẻ tĩnh (KPI, thẻ thông tin) không gắn lớp nào và không phản hồi hover.
- Thẻ có trang trí xếp chồng (lộ trình) dùng `.group` ở bao ngoài. Lớp `.interactive-card` phản hồi khi bao ngoài `.group:hover`.

### 8.6 Các primitive khác

- **Progress:** nền `muted-foreground/15`, phần điền `primary`. Phần trăm ở bên cạnh bằng `tabular-nums`, màu `foreground` (không tô `primary` cho mọi hàng).
- **CourseCover:** bìa trống dùng `--cover-placeholder`, `--cover-icon` mặc định bên trong component. Trang không truyền màu tay.
- **Input, Select, Textarea:** viền `--input`, focus `--ring`. Nền `bg-card`.
- **DropdownMenu, Popover, Dialog, Sheet:** nền `--popover`. Khi render qua portal phải nhận cùng token như trang gọi (phạm vi token nằm ở `body`, không nằm ở một thẻ bao).
- **EmptyState, ErrorState, Skeleton:** bắt buộc cho mọi màn hình dữ liệu ([§12](#12-trạng-thái-giao-diện)).
- **Toast (sonner):** dùng `richColors`. Kiểm tra tương phản theo token trạng thái.

## 9. Không gian làm việc và mật độ

| | Learner (Browse, Operate) | Learner (Read, Exam) | Team Center | Admin |
| --- | --- | --- | --- | --- |
| Chế độ | Browse, Operate | Read, Focus | Operate | Operate (dày dữ liệu) |
| Chiều cao hàng chuẩn | 56–72px | — | 44–56px | 40–48px |
| Mật độ | Trung bình | Thoáng, `max-w-prose` cho nội dung bài | Vừa | Cao, bảng, thanh công cụ một dòng |
| Hiệu ứng thẻ | Nhấc 2px cho thẻ bấm được | Không nhấc, không hiệu ứng trang trí | Hàng đổi nền, không nhấc | Hàng đổi nền, không nhấc |
| Màu `primary` | Nút chính, tiến độ, liên kết | Chỉ nút chính. Đỏ cảnh báo giờ thi dùng `destructive` | Nút chính, tab đang chọn bằng `accent` | Nút chính, liên kết. Bảng dùng nền trung tính |
| Bố cục | Lưới thẻ, dải bento | Một cột | Tab, bảng, cây đơn vị | Thanh phụ, bảng, ngăn kéo, hộp thoại |

- **Admin:** tạm giữ bảng xanh dương `.admin-console-theme` đến trước Phase 4 để tránh xáo trộn khi chưa dọn literal màu; ở Phase 4 chuyển sang dùng chung nhận diện thương hiệu v2 với mật độ cao và bảng dữ liệu gọn (D-7).
- **Trang đọc và thi:** giữ nguyên vị trí khối nội dung và thẻ câu hỏi. Hàng bài học mở được đổi nền. Đáp án và số câu đổi nền hoặc viền khi rê chuột, giữ dấu hiệu đã chọn, đánh dấu và đúng/sai. Giữ hover, focus-visible và nhấn của Button và SegmentedControl theo §8. Không đặt scale, translate hoặc transition cho mọi nút từ phần tử cha. Không thông báo màu đỏ ngoài cảnh báo thời gian và vi phạm.

### 9.1. Mẫu giao diện Operate

- **Bảng dữ liệu.** Team Center dùng hàng 44–56 px, Admin 40–48 px. Cho phép tăng chiều cao khi nội dung xuống dòng hoặc cần vùng chạm 44 px. Dùng `tabular-nums` cho tiêu đề cột và số liệu. Cố định tiêu đề trên nền đặc khi bảng cuộn dọc trong khung trên desktop. Trên mobile, chỉ cuộn ngang trong khung bảng, để trang cuộn dọc. Giữ thứ tự cột, phân trang và phím tắt. Hàng có thao tác dùng `.interactive-row`, đổi nền `--surface-hover` tại chỗ. Bảng tĩnh có viền, không bóng.
- **Bộ lọc.** Thanh công cụ Admin nằm trên một dòng khi đủ chỗ. Giữ tìm kiếm, lọc và thao tác chính theo thứ tự đọc. Trên màn hình hẹp, cho phép xuống dòng hoặc mở bộ lọc trong ngăn kéo. Hủy khôi phục giá trị đã áp dụng.
- **Chỉnh sửa.** Ngăn kéo mở từ phải, có tiêu đề, vùng nội dung cuộn và nút lưu luôn tiếp cận được khi bàn phím mở. Giữ focus trong ngăn kéo và trả về nút mở khi đóng.
- **Thao tác hàng loạt.** Thanh hành động hiện khi có lựa chọn, hiển thị số mục và phạm vi đang chọn, có nút bỏ chọn. Giữ nguyên quyền theo vai trò và khóa gửi lặp khi đang xử lý.
- **Thao tác phá hủy.** Hộp thoại nêu đối tượng, số lượng và hậu quả. Đặt focus ban đầu ở nút hủy, dùng nút `destructive` có động từ cụ thể để xác nhận. Khi lỗi, giữ lựa chọn và hiển thị lý do.

## 10. Bộ lọc, thanh công cụ và điều hướng

- Thanh công cụ danh mục: ô tìm kiếm, `SegmentedControl` loại, `SegmentedControl` đăng ký (khi đã đăng nhập), sắp xếp, chuyển lưới/danh sách (`viewMode="auto"` hiển thị danh sách ngang gọn `< md`, lưới `>= md`). Trên `< md`, lọc phụ và sắp xếp vào `CatalogFilterSheet` kèm chip đang lọc và đặt lại.
- Điều hướng: `MainNav` (`h-14 md:h-16` + Unified Drawer `Sheet`) và `LearningCenterShell` (thanh tab ngang trên `md:`, `MobileBottomNav` 5 mục trên `< md` tự ẩn khi bàn phím ảo mở). Mục hiện tại dùng `aria-current="page"` kèm `bg-accent text-accent-foreground`. Huy hiệu thông báo dùng `destructive` (nghĩa: cần chú ý).
- Phân trang: `PaginationBar` tự thu gọn thành compact (`<` — trang hiện tại — `>`) ở `< sm` để không tràn ở `360px`, giữ full bar từ `sm:` trở lên. Nút bị vô hiệu hóa theo §8.1.

## 11. Surface recipe tham chiếu

| Recipe | Thành phần | Điểm cần giữ |
| --- | --- | --- |
| Thẻ khóa học | `.interactive-card`, `CourseCover`, `Badge` | Nhấc, đổi viền, mũi tên dịch 2px. Ảnh bìa và tiêu đề giữ nguyên khi hover |
| Thẻ lộ trình | Như thẻ khóa học, thêm hai lớp xếp chồng | Huy hiệu "Lộ trình" là nơi duy nhất `primary` đặc xuất hiện trên bìa |
| Hàng danh sách khóa | `.interactive-row` | Tối đa hai nhãn mỗi hàng |
| Thẻ việc hôm nay | `.interactive-card`, `Progress`, nút chính | Viền đầy đủ theo tone (`destructive`, `warning`, trung tính). Không gradient, không thanh viền một bên. Hạn theo §1.2 |
| Thẻ KPI | `Card` tĩnh | Con số `tabular-nums`. Biểu tượng nền `bg-muted` trừ KPI quá hạn dùng `destructive-soft` |
| Hộp hành động ghi danh | `.interactive-card`, `Button` | Một nút chính. Đánh giá và khảo sát là `outline`. Chỉ liệt kê quyền lợi có dữ liệu thật (ví dụ chứng chỉ khi `certificationEnabled`). Không có câu quảng cáo cố định cho mọi khóa |
| Hàng bài học | `.interactive-row` | Hàng bị khóa không phản hồi hover |
| Thanh bộ lọc | `SegmentedControl` | §8.3 |

Các recipe quản trị (bảng dữ liệu, thanh công cụ lọc một dòng, ngăn kéo, thao tác hàng loạt) được đặc tả khi phase Admin bắt đầu.

## 12. Trạng thái giao diện

- Mỗi màn hình dữ liệu có đủ: loading (skeleton giữ chiều cao), lỗi (`ErrorState` kèm thử lại), rỗng (`EmptyState` kèm hành động), rỗng do bộ lọc (kèm nút xóa lọc).
- Văn bản người dùng thấy lấy từ `useLocale()`, không viết cứng trong `.tsx`. Khóa mới nằm trong `frontend/lib/i18n/types.ts` và đủ ba file `vi`, `zh-TW`, `en`.
- Chuỗi dài: tiếng Việt thường dài hơn tiếng Anh 20–30%, `zh-TW` ngắn hơn nhưng cao hơn. Thiết kế không được phụ thuộc chiều rộng cố định của nhãn.

## 13. Chống AI slop

Cấm hoặc hạn chế khi thêm giao diện mới:

1. Biểu tượng `Sparkles` làm trang trí. Chỉ dùng nếu tính năng thực sự là AI.
2. Ô biểu tượng vuông bo góc nền nhấn lặp lại ở mọi dòng danh sách.
3. Nền gradient trên thẻ dữ liệu.
4. Hộp trong hộp: thẻ có viền chứa khung có viền. Dùng `divide-y` trong một thẻ.
5. Hơn hai nhãn trên một hàng danh sách.
6. `text-primary` cho biểu tượng thông tin tĩnh.
7. Một tông màu nhấn tô đồng thời cho bộ lọc, nút chính, biểu tượng và phần trăm.
8. Phản hồi hover cho thẻ không bấm được.
9. Văn bản mô tả chung chung ("Khám phá hành trình học tập tuyệt vời"). Dùng chữ nói đúng việc.
10. Eyebrow phía trên tiêu đề và nhãn IN HOA giãn chữ.
11. Thanh viền một bên trên hộp bo góc (`border-l-[3px]` và biến thể). Dùng viền đầy đủ theo tone, nền nhẹ hoặc biểu tượng đứng đầu.
12. Thẻ lồng thẻ.
13. Khẳng định cố định không có dữ liệu thật phía sau ("Truy cập trọn đời", "Bạn sẽ học được gì" dùng chung mọi khóa). Hỏi chủ dự án trước khi thêm hoặc đổi khẳng định.
14. Nhiều hiệu ứng hover chồng nhau trên cùng một thẻ.

Câu hỏi kiểm trước khi hoàn thành một màn hình:

- Trong 2 giây đầu, mắt người dùng thấy gì? Đó có đúng việc quan trọng nhất không?
- Gỡ một lớp viền hoặc một nhãn đi thì màn hình có rõ hơn không?
- Màn hình có dùng được với dữ liệu xấu: tên dài, bằng không, quá hạn nhiều, `zh-TW`?

## 14. Quy trình cho AI Coding Agent

1. Đọc §2 để biết phạm vi phase đang chạy. Chỉ sửa route trong phạm vi nhiệm vụ.
2. Dùng token và primitive có sẵn. Nếu thiếu, thêm token ở `globals.css` hoặc mở rộng primitive, ghi lý do trong PR.
3. Không thêm CSS Module chứa selector `body:has(...)`, `[data-slot=...]` để ghi đè primitive.
4. Không thêm chuỗi UI trong `.tsx`. Không thêm chú thích mã (quy tắc [AGENTS.md](AGENTS.md)).
5. Chạy [cổng kiểm tra tĩnh](docs/superpowers/plans/2026-12-12-design-system-foundation.md#static-audit-gate), [đối chiếu trực diện với `/courses` & `/dashboard`](docs/superpowers/plans/2026-12-12-design-system-foundation.md#reference-benchmark), và rà soát toàn bộ [FE Sync Checklist (§19)](#19-fe-sync-checklist-bắt-buộc-chuẩn-đối-chiếu-từ-dashboard--courses) trên toàn bộ tệp thuộc phạm vi phase.
6. Kiểm tra trên trình duyệt ở Light và Dark, desktop và mobile, `vi`, `zh-TW`, `en`, hover, nhấn, focus bàn phím, giảm chuyển động. Ghi route đã kiểm.
7. Chạy lint, `tsc --noEmit`, build theo AGENTS.md. Báo đúng lệnh, kết quả và phần chưa kiểm chứng.
8. Cập nhật `docs/PROJECT_OVERVIEW.md` và file FL liên quan, sau đó cập nhật §2 của tài liệu này.

## 15. Kiểm thử và chấp nhận

| Mục | Tiêu chí |
| --- | --- |
| Tương phản | Chữ thường ≥ 4,5:1. Chữ lớn và biên điều khiển ≥ 3:1. Kiểm bằng script token và đo thực tế trên trình duyệt |
| Focus | Mọi liên kết, nút, ô nhập, tab, mục menu có vòng focus nhìn thấy ở cả hai theme |
| Trạng thái | Khác biệt rõ giữa: nghỉ, hover, đang chọn, focus, nhấn, vô hiệu hóa |
| Responsive | 360, 768, 1280, 1440px. Không tràn ngang, không cắt chữ ngoài ý muốn |
| Chuyển động | Với giảm chuyển động bật: không dịch chuyển, không phóng, vẫn có phản hồi màu |
| Đa ngôn ngữ | `vi` (dấu đầy đủ), `zh-TW` (phông đúng), `en`. Không tràn ở nhãn dài |
| Portal | Menu, hộp thoại, toast nhận đúng theme ở route đã chuyển |

## 16. Nhật ký quyết định

| Mã | Quyết định | Trạng thái | Chọn | Phương án khác |
| --- | --- | --- | --- | --- |
| D-1 | Sắc thương hiệu và khoảng cách với `destructive` | Đã duyệt | `#b02238` (Light), `#ea5f73` (Dark): đỏ sẫm hơi hồng, bão hòa vừa. `destructive` giữ đỏ tươi `#c62828`/`#f0605d`. Tách bằng quy tắc dùng ([§4.4](#44-quy-tắc-dùng-màu-90--8--2)) | B: đỏ rượu vang `#8f1d3a`, tách hẳn khỏi `destructive` nhưng ít năng lượng. C: giữ `#d42f3d`, không đạt 4,5:1 làm chữ |
| D-2 | Bảng trung tính | Đã duyệt | Giữ bảng đã chốt (`#e8ebf0` / `#f1f3f6`; `#111317` / `#1a1d23`) | Nền sáng hơn (`#f4f5f8`) và thẻ trắng: tách lớp rõ hơn nhưng đổi giao diện đã chốt |
| D-3 | Nền nút chính ở Dark | Đã duyệt | Nền hồng sáng, chữ tối `#220509`: đạt 5,84:1 và đồng thời đạt làm chữ trên thẻ | Nền đỏ tối, chữ trắng: chữ trắng chỉ đạt 4,91:1 ở `#d42f3d` nhưng chữ `primary` trên thẻ chỉ 3,44:1, cần thêm token |
| D-4 | Cách kích hoạt bảng màu mới | Đã duyệt | Theo allowlist route bằng `:has` trong `globals.css`, nâng lên `:root` khi mọi route đã duyệt | Chuyển toàn bộ ngay: nhanh nhưng đổi màu hàng trăm trang chưa kiểm |
| D-5 | Kiểu nhãn trạng thái | Đã duyệt | Đổi các biến thể `success/warning/destructive/info` của `Badge` toàn hệ thống và thêm `dot` tùy chọn | Thêm biến thể riêng, giữ kiểu cũ cho admin: hai ngôn ngữ nhãn cùng tồn tại |
| D-6 | Trạng thái chọn của bộ lọc | Đã duyệt | `accent` (nền hồng nhạt, chữ đậm, viền trong) cho mọi nhóm lọc. Đây là thay đổi so với `/courses` đã chốt, nơi nhóm loại dùng nền `primary` đặc | Giữ nền `primary` đặc cho nhóm lọc cấp 1, `accent` cho cấp 2: giữ bản đã chốt nhưng nhiều nút đỏ đặc cùng một màn hình |
| D-7 | Admin & Team Center | Đã duyệt | Tạm giữ `.admin-console-theme` đến Phase 4 để tránh hồi quy; ở Phase 4 thống nhất chung nhận diện thương hiệu v2 cho cả Admin và Team Center, linh hoạt ở mật độ và bố cục | Giữ xanh dương vĩnh viễn cho Admin |
| D-8 | Phông | Đã duyệt | Geist subset `latin` và `vietnamese`, Geist Mono chỉ `latin` với `preload: false`, cộng fallback CJK hệ thống. Không nạp `latin-ext` | Tự host Noto Sans TC: nhất quán hơn, nặng hơn |
| D-9 | Nền đối chiếu | Đã duyệt | Commit `5fba5f6` đã lưu phần thay đổi trước đó làm mốc hoàn tác sạch trước khi triển khai Phase 1 | Triển khai chồng lên thay đổi chưa commit: khó hoàn tác |
| D-10 | Chỗ nhấn riêng duy nhất | Đã duyệt | Ngôn ngữ về hạn và nghĩa vụ ([§1.2](#12-chỗ-nhấn-riêng-duy-nhất-hạn-và-nghĩa-vụ)) | Tiến độ lộ trình làm dấu ấn. Khoảnh khắc hoàn thành và chứng chỉ |
| D-11 | Khối "Bạn sẽ học được gì" và "Truy cập trọn đời" ở chi tiết khóa | Đã duyệt | Bỏ cho tới khi có dữ liệu thật của từng khóa. Giữ dòng chứng chỉ theo `certificationEnabled` | Giữ và chỉ đổi kiểu. Giữ nhưng sửa lại câu chữ |
| D-12 | Hover thẻ khóa học | Đã duyệt | Nhấc 2px, đổi viền, dịch mũi tên. Bỏ phóng ảnh và đổi màu tiêu đề | Giữ toàn bộ như bản đã chốt |

## 17. Tham chiếu

- Kế hoạch tổng thể: [docs/superpowers/plans/2026-12-12-design-system-foundation.md](docs/superpowers/plans/2026-12-12-design-system-foundation.md)
- Kế hoạch Phase 1.5 Mobile UX: [docs/superpowers/plans/2026-12-12-phase-1-5-mobile-ux.md](docs/superpowers/plans/2026-12-12-phase-1-5-mobile-ux.md)
- Bản xem trước bảng màu: [docs/design-system/palette-preview.html](docs/design-system/palette-preview.html)
- Quy tắc kho mã: [AGENTS.md](AGENTS.md)
- Tổng quan: [docs/PROJECT_OVERVIEW.md](docs/PROJECT_OVERVIEW.md)

## 18. Tiêu chuẩn Mobile UX (Mobile UX Standards)

Áp dụng thống nhất từ Phase 1.5 cho toàn bộ Phase 2–5:

1. **Mobile Navigation:** Header đơn `56px` (`h-14 md:h-16`), tối đa 2–3 nút hành động trên thanh; không chồng hai thanh `sticky`; các route trong `LearningCenterShell` dùng `MobileBottomNav` 5 mục (`h-[3.75rem]` + `safe-area-inset-bottom`), mở thêm mục qua Unified Drawer `Sheet`.
2. **Responsive Layout:** Mobile-first 1 cột (`px-4`), breakpoint chính `sm` (`640px`), `md` (`768px`), `lg` (`1024px`). Mobile (`< 768px`) dùng view mobile chuyên biệt với `flex flex-col gap-4` (`16px`) và `py-4`, khoảng nhường `MobileBottomNav` đặt tại `Footer` (`max-md:[body:has([data-mobile-bottom-nav])_&]:pb-[calc(4.75rem+env(safe-area-inset-bottom))]`); tablet (`768–1023px`) dùng 1 cột (`gap-4`) ưu tiên bài tập và bài kiểm tra trước lịch sử khóa học; desktop (`>= 1024px`) dùng một CSS Grid duy nhất (`items-start`, `lg:grid-cols-[minmax(0,2fr)_minmax(20rem,1fr)]`, `gap-6`) gồm 2 cột `flex flex-col` độc lập về chiều cao (không tách Two-Band Grid gây khoảng chết và không nhân đôi component bằng JS trên desktop/tablet).
3. **Touch Target:** Mọi nút, liên kết dạng nút, nút đóng `Dialog`/`Sheet`, item lựa chọn và nút điều hướng trên `pointer: coarse` tối thiểu `44×44px` với khoảng cách tối thiểu `8px` (`gap-2`) giữa các vùng chạm kề nhau.
4. **Sticky Actions & Safe Area:** Khai báo `viewportFit: "cover"` trong `app/layout.tsx`; mọi thanh đáy dùng `pb-[max(0.75rem,env(safe-area-inset-bottom))]` hoặc `pb-[env(safe-area-inset-bottom)]`; không đặt đồng thời `MobileBottomNav` và `StickyBottomBar` trên cùng route; tự ẩn thanh đáy khi bàn phím ảo mở (`useVirtualKeyboardOpen`) hoặc khi `Dialog` mở; phân tầng z-index chuẩn (`header / bottom-bar: z-40`, `dialog / sheet / popover: z-50`).
5. **Filter Bottom Sheet:** Trên `< md`, chỉ giữ ô tìm kiếm + nút Bộ lọc (kèm badge đếm) + một bộ chuyển nhanh chính (`SegmentedControl` loại); gom bộ lọc phụ, sắp xếp và chế độ xem vào `Sheet side="bottom"` (`max-h-[85dvh]`) có nút Đặt lại và Áp dụng, kèm chip xóa nhanh ngoài màn hình.
6. **Mobile List/Card:** Ưu tiên bố cục hàng ngang gọn (ảnh bìa `w-16` hoặc `w-24` tỉ lệ `4/3` nằm bên trái cạnh tiêu đề + badge trạng thái, thanh tiến độ bên dưới, và dòng metadata + nút hành động gọn cùng hàng ở đáy); tránh để ảnh bìa đứng lẻ một dòng trên đầu.
7. **Dialog & Drawer:** Dialog trên mobile dùng `max-h-[90dvh]`, tách header cố định (`pr-14`) + vùng form cuộn độc lập (`overflow-y-auto`) + footer cố định kèm safe-area; thang chọn 1–10 xếp `grid-cols-5 sm:flex`; nút đóng `size-9 [@media(pointer:coarse)]:size-11` trên cả `Dialog` và `Sheet`.
8. **Pagination:** `PaginationBar` tự thu gọn thành compact (`<` — trang hiện tại — `>`) ở `< sm` để tuyệt đối không tràn ở `360px`, giữ full bar từ `sm:` trở lên.
9. **Scroll Behavior:** Không đặt `max-h` + `overflow-y-auto` cố định cho danh sách thẻ trên `< lg` (chỉ áp `lg:max-h-[...] lg:overflow-y-auto` để tránh scroll-trap khi vuốt dọc trên mobile).
10. **Typography & Spacing:** Ô nhập `<input>` / `<textarea>` trên mobile giữ `text-base md:text-sm` (`16px`) tránh iOS/Safari tự zoom; cỡ chữ tối thiểu `text-[11px]`; tiêu đề trang mobile `text-xl sm:text-3xl` vừa mắt để nội dung trọng tâm lộ sớm trong màn hình đầu.

## 19. FE Sync Checklist bắt buộc (Chuẩn đối chiếu từ `/dashboard` & `/courses`)

Dùng [bảng chọn component và checklist theo trang](docs/FE_CHECKLIST.md) để ghi kết quả cho từng route. Hai trang mẫu là [Dashboard](frontend/components/learner/LearnerDashboardView.tsx) và [Danh mục](frontend/components/learner/RegistrationCenterView.tsx).

Mọi màn hình mới hoặc nâng cấp (Phase 3–5) phải đạt đủ 7 nhóm sau trước khi đóng phase:

### A. Hover, Nhấn & Chuyển động
- **Thẻ bấm được (clickable card):** dùng `InteractiveCard` và `ActionArrow`. Hover đổi viền, hiện bóng `--shadow-card-hover`, nhấc 2px và dịch mũi tên 2px khi cho phép chuyển động. Không phóng ảnh bìa, không đổi màu tiêu đề.
- **Thẻ tĩnh / thẻ chỉ có nút bấm bên trong:** cấm gắn `.interactive-card`, không có hiệu ứng hover thẻ.
- **Hàng danh sách / hàng bảng có liên kết hoặc thao tác:** dùng `InteractiveRow` cho hàng nội dung hoặc `.interactive-row` trực tiếp trên `tr` → hover đổi nền `--surface-hover`, không nhấc. Hàng bị khóa (`locked`), đã hủy (`cancelled`) hoặc chỉ đọc không gắn `.interactive-row`.
- **Nút bấm (`Button`):** dùng `Button` cho thao tác và `CardAction` cho liên kết chính phủ thẻ (`default` → `--primary-hover`, `outline`/`secondary`/`ghost` → `--surface-hover` hoặc `--row-button-hover` trong hàng v2, nhấn `motion-safe:active:scale-[0.97]`, `disabled` có `cursor-not-allowed` + tắt hover). Không tự viết `hover:bg-*` đè lên `Button`, không ghi đè `rounded-xl` hoặc ép `h-7` ngoài bảng mật độ cao Admin.
- **Bộ lọc / Chuyển chế độ / Tab dạng pill:** ưu tiên `SegmentedControl` hoặc `PillTabsList`/`PillTabsTrigger`. Đủ 4 trạng thái: chọn (`bg-accent font-semibold text-accent-foreground ring-1 ring-inset ring-accent-foreground/65`), hover chưa chọn (`hover:bg-surface-hover hover:text-foreground hover:shadow-control-hover motion-safe:hover:not-active:-translate-y-px` + đệm `::after`), nhấn (`motion-safe:active:scale-[0.97]`), focus 2px `--ring`.
- **Điều khiển nhỏ đặc thù (ô số câu, nút chọn đáp án, pill nhanh):** có `hover:bg-surface-hover hover:shadow-control-hover` + `motion-safe:active:scale-[0.97]` (hoặc `[0.99]` cho hàng đáp án rộng).
- **Quy tắc motion cứng:** chỉ chuyển đúng thuộc tính cần thiết (0 `transition-all`), easing `cubic-bezier(0.16, 1, 0.3, 1)`, mọi `translate`/`scale` bọc `motion-safe:`. Chế độ Read/Exam giữ khối đọc và thẻ câu hỏi lớn đứng yên.

### B. Màu sắc 90 / 8 / 2 & Hạn `CalendarClock`
- 0 literal màu Tailwind và 0 mã hex ngoài ngoại lệ in chứng chỉ / canvas chữ ký.
- `primary` tối đa 2% diện tích: 1 CTA chính mỗi vùng, `Progress`, link văn bản, vòng focus, huy hiệu "Lộ trình" trên bìa, số `%` mục đang xem. Cấm `text-primary` hoặc `bg-accent` cho icon metadata tĩnh (dùng `text-muted-foreground` / `bg-muted text-muted-foreground`).
- **Hạn & Nghĩa vụ:** dùng `DeadlineChip` + `CalendarClock` (`size-3.5`) + đúng 3 tone: quá hạn (`bg-destructive-soft text-destructive`), sắp hạn / bài bị trả (`bg-warning-soft text-warning`), còn hạn / không hạn (`bg-muted text-muted-foreground`).
- **Ảnh bìa (`CourseCover`):** dùng mặc định `bg-cover-placeholder text-cover-icon`; lớp phủ chữ trên ảnh dùng `bg-cover-overlay/* text-cover-foreground`.

### C. Hình khối, Viền & Độ cao
- Bo góc: `rounded-xl` cho thẻ/khung/hộp thoại/skeleton (0 `rounded-2xl`); `rounded-md`/`rounded-lg` cho nút/input/tab/ảnh thu nhỏ; `rounded-full` cho badge/số đếm/chip lọc.
- Một lớp độ cao: thẻ nghỉ chỉ có `1px border` (0 `shadow-xs` trên thẻ tĩnh); chỉ `.interactive-card:hover` hiện `--shadow-card-hover`; menu/dialog/sheet dùng `shadow-md`/`shadow-lg`.
- Cấm trang trí AI slop: 0 `border-l-*`, 0 `bg-gradient-to-*` trên thẻ dữ liệu, 0 `Sparkles` ngoài tính năng AI thật, 0 thẻ lồng thẻ (KPI đặt ngoài làm hàng thẻ phẳng, danh sách dùng `divide-y`).

### D. Typography, Con số & Đa ngôn ngữ (`vi` / `zh-TW` / `en`)
- Tiêu đề trang `text-xl sm:text-3xl font-semibold tracking-tight`; tiêu đề thẻ/mục `text-base`/`text-lg font-semibold` (0 `font-bold` trên `h1`–`h4`).
- Nhãn trường, nhóm, KPI, điều hướng dùng `font-semibold text-foreground`; mô tả/gợi ý dùng `text-muted-foreground`.
- Con số KPI lớn `text-xl sm:text-2xl font-bold tabular-nums`; mọi số liệu, phần trăm, đếm trang, đồng hồ dùng `tabular-nums`.
- Cỡ chữ tối thiểu `text-[11px]` (0 `text-[10px]`). Không eyebrow IN HOA giãn chữ.
- Tiêu đề dài dùng `line-clamp-2`/`truncate` + `title={...}`, không khóa chiều rộng cứng nút/tab.
- 0 chuỗi UI hardcode trong `.tsx` (100% `useLocale()`, đủ `vi`/`zh-TW`/`en`); 0 comment/docstring trong mã nguồn.

### E. Primitive & Công thức thành phần
- `Badge`: 2 họ tách biệt — đếm/phân loại (`secondary`/`outline`, không `dot`); trạng thái (`success`/`warning`/`destructive`/`info`, có `dot` khi không kèm icon); số chưa đọc (`destructive`). Tối đa 2 badge mỗi hàng.
- KPI Strip: hàng `KpiCard` phẳng độc lập (`grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3`), icon `bg-muted text-muted-foreground` (chỉ quá hạn > 0 dùng `bg-destructive-soft text-destructive`).
- Thanh công cụ danh sách (chuẩn `/courses`): desktop `[Tìm kiếm] + [SegmentedControl chính] + [SegmentedControl phụ] | [SelectField] + [Lưới/Danh sách]`; mobile `< md` gom lọc phụ/sắp xếp/kiểu xem vào `Sheet side="bottom"` (`max-h-[85dvh]`, safe-area footer).
- Phân trang dùng `PaginationBar`.

### F. Bố cục, Responsive & Mobile UX (`320px` → `1440px`)
- Khung trang `<main id="main-content" className="flex-1 bg-background">` + `.container-page`, nhịp `space-y-4 py-4 sm:space-y-6 sm:py-8`.
- Lưới 2 cột desktop dùng 1 CSS Grid `items-start lg:grid-cols-[minmax(0,2fr)_minmax(20rem,1fr)] lg:gap-6`.
- Cấm scroll-trap mobile: mọi `max-h-* overflow-y-auto` cho danh sách phải có tiền tố `lg:`.
- Vùng chạm: tối thiểu `36px` desktop, `44×44px` trên `@media (pointer: coarse)` (`min-h-11`), `gap-2`. Input giữ `text-base md:text-sm`. Thanh đáy dùng `z-40` + `env(safe-area-inset-bottom)`.

### G. Trạng thái dữ liệu, A11y & Kiểm chứng
- Đủ 5 trạng thái: Skeleton (`LoadingRegion`), làm mới giữ dữ liệu cũ (`InlineLoading`), lỗi (`ErrorState` + thử lại), rỗng (`EmptyState` + CTA), rỗng do bộ lọc (nút xóa lọc).
- Focus 1 lớp: `focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2` (`-outline-offset-2` trong vùng `overflow-hidden`/`overflow-x-auto`). 0 `focus-visible:outline-none`.
- Portal (`Dialog`, `Sheet`, `DropdownMenu`, `Select`, `Toast`) tự nhận token từ `body:has([data-brand="v2"])`.
- Kiểm chứng cả tĩnh (0 vi phạm) và tương tác thật trên trình duyệt (nghỉ → hover → nhấn → rời → Tab focus → disabled/locked; Light/Dark; `vi`/`zh-TW`/`en`; `320/360/767/768/1024/1280/1440px`; `reduced-motion: no-preference` & `reduce`).
