# FL-02 — Danh mục và chi tiết khóa

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**Màn hình** [S-01](../PROJECT_OVERVIEW.md#s-01), [S-09](../PROJECT_OVERVIEW.md#s-09), [S-10](../PROJECT_OVERVIEW.md#s-10). **Phát hiện** [B-008](../BUGS.md#b-008), [B-013](../BUGS.md#b-013), [B-019](../BUGS.md#b-019), [B-020](../BUGS.md#b-020).

## Điều kiện và kết quả

- **Đầu vào** Có khóa PUBLISHED thuộc workspace mặc định hoặc danh mục rỗng.
- **Đầu ra** Danh mục hiển thị tìm/lọc, chi tiết hiển thị dữ liệu trong scope.

```mermaid
flowchart TD
  A["Bắt đầu"] --> B["Kiểm tra điều kiện"]
  B --> C{"Điều kiện phù hợp?"}
  S1["Đổi filter, tìm kiếm và phân trang"]
  S2["Lọc, tính counts và chọn trang trong PostgreSQL"]
  S3["Lấy chi tiết theo ID và điều kiện quyền"]
  S4["SSR phân biệt khóa vắng và lỗi hạ tầng"]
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
| 1 | Đổi filter, tìm kiếm và phân trang | Xem trạng thái tải, lỗi và kết quả rỗng. | `frontend/components/learner/RegistrationCenterView.tsx:40` |
| 2 | Lọc, tính counts và chọn trang trong PostgreSQL | Rà nhánh validation và dữ liệu trống. | `backend/src/learner/catalog-page.ts:8` |
| 3 | Lấy chi tiết theo ID và điều kiện quyền | Course vắng dẫn đến lỗi API và boundary trang. | `backend/src/courses/courses.service.ts:76` |
| 4 | SSR phân biệt khóa vắng và lỗi hạ tầng | 404 hiển thị not-found. Timeout/500 hiển thị error boundary và nút thử lại. | `frontend/app/courses/[id]/page.tsx:12` |

**Dữ liệu biên** Khách, khóa nội bộ, draft/archived, đường dẫn đã cũ.

## Hành vi trên worktree

Danh mục lọc scope, từ khóa, tính counts và chọn ID của trang trong PostgreSQL rồi tải card. Chi tiết khóa dùng 404 cho khóa vắng, chuyển timeout/5xx tới error boundary có thử lại. Tiêu đề tab giữ tên khóa và lấy tên thương hiệu từ cài đặt. [B-008](../BUGS.md#b-008), [B-013](../BUGS.md#b-013), [B-019](../BUGS.md#b-019), [B-020](../BUGS.md#b-020).

## Trạng thái tải ở màn học viên

Từ danh mục công khai hoặc trang đăng ký đã đăng nhập, nhập từ khóa hay đổi bộ lọc. Giao diện giữ kết quả cũ trong lúc tải và giữ thanh công cụ khi lần tải thất bại.

## Thử bảng màu danh mục

Khách và học viên đã đăng nhập xem `/courses` và `/courses/[id]` đồng nhất theo Brand v2 toàn cục (`:root`/`.dark` trong `globals.css` sau Phase 5; trước đó kích hoạt qua `LearnerThemeScope` `data-brand="v2"`), bao gồm thanh điều hướng, footer, menu ngôn ngữ, menu sắp xếp, phân trang và hộp thoại đánh giá/khảo sát qua portal.

- **Sửa lỗi đã xử lý trong Design System Phase 1:**
  - *Điều kiện tái hiện trước khi sửa:* `/courses` chỉ gắn theme lên `<main>` khiến thanh điều hướng/footer lệch màu xanh dương cũ; `--primary` `#d42f3d` và `--destructive` Light `#dc2626` trên `--destructive-soft` chưa đạt tương phản 4,5:1; nút có vòng focus kép và vùng chạm bộ lọc chỉ 28px; chi tiết khóa hiển thị hai khối khẳng định cố định ("Bạn sẽ học được gì", "Truy cập trọn đời") không có dữ liệu thật và hộp thoại đánh giá/khảo sát dùng literal màu Tailwind. Ở đợt rà soát Phase 1 tiếp theo: `Button` mất vòng focus bàn phím do `outline-none` trong Tailwind v4 giữ `--tw-outline-style: none`, liên kết ảnh bìa và hàng danh sách `/courses` bị `overflow-hidden` cắt vòng focus, ba nhóm lọc `SegmentedControl` dùng trùng hoặc sai ngữ nghĩa `aria-label`, các nút phân trang và nút `SegmentedControl size="sm"` chỉ cao 32px, và `TabsList` cơ sở có `border` làm ảnh hưởng tab gạch chân ở Admin.
  - *Hành vi đúng sau khi sửa:* Token tập trung trong [globals.css](../../frontend/app/globals.css) (`#b02238` Light / `#ea5f73` Dark, `--destructive` `#c62828` Light / `#f0605d` Dark); `Button`, `SegmentedControl` và `TabsTrigger` dùng `focus-visible:outline-solid` (liên kết trong khung `overflow-hidden` ở `RegistrationCenterView.tsx` dùng `focus-visible:-outline-offset-2`); các bộ lọc dùng `SegmentedControl` với `aria-label` phân biệt (`filterByType`, `filterByEnrollment`, `viewMode`), `ring-accent-foreground/65`, chiều cao khung ngoài `h-9` (36px) với `size="sm"` khớp ô tìm kiếm/sắp xếp/nút và ≥ 44px trên cảm ứng; nút phân trang `PaginationBar` dùng kích thước chuẩn ≥ 36px; `TabsList` cơ sở giữ không viền để tương thích Admin còn chi tiết khóa gắn `border border-border` trực tiếp; `Badge dot` hiển thị trạng thái trên nền trung tính; thẻ danh mục chỉ giữ nhấc 2px, đổi viền/bóng và dịch mũi tên 2px; chi tiết khóa bỏ khẳng định cố định không có dữ liệu thật.
- **Sửa lỗi căn chỉnh chiều cao thanh công cụ `/courses`:**
  - *Điều kiện tái hiện trước khi sửa:* `SegmentedControl` đặt `min-h-9` (36px) cho từng nút bên trong khung `p-1 border` khiến tổng chiều cao ngoài lên tới 46px, đồng thời bộ lọc loại ở `RegistrationCenterView.tsx` dùng cỡ mặc định nên cụm lọc bị to và cao lệch hẳn so với ô tìm kiếm (`h-9`), ô sắp xếp (`size="sm"` `h-9`) và các nút khác trên web.
  - *Hành vi đúng sau khi sửa:* `SegmentedControl` dùng chiều cao khung ngoài `h-9` (36px) cho `size="sm"` và `h-10` (40px) cho `size="default"` với `p-[3px]` (nút bên trong `h-full` cao 28px/32px trên desktop, `min-h-11` / 44px trên cảm ứng), và bộ lọc loại (`typeTabs`) trong `RegistrationCenterView.tsx` truyền `size="sm"` để đồng nhất toàn bộ thanh công cụ danh mục ở mức 36px.
- **Phase 1.5 Mobile-first UX (`/courses` và `/courses/[id]`):**
  - *Điều kiện tái hiện trước khi sửa:* Thanh lọc `/courses` phình 4 tầng trên mobile và thẻ `aspect-[16/10]` chiếm quá nhiều màn hình đầu; `PaginationBar` full-mode 7 nút (`44px` trên cảm ứng) tràn ngang ở `360px`; `TabsList` khóa `h-11` bị tràn bởi `TabsTrigger` `44px`; `chapterLockedNotice` ẩn trên `< sm`; hộp thoại đánh giá/khảo sát dùng `max-h-[90vh]`, nút đóng `32px`, footer cuộn theo nội dung dài, thang `1–10` `flex-wrap` ra `7+3`; CTA ghi danh/tiếp tục học nằm cuối trang sau danh sách bài học trên `< lg`.
  - *Hành vi đúng sau khi sửa:* `viewportFit: "cover"` trong `layout.tsx`; `PaginationBar` tự thu gọn thành compact (`<` — trang X/Y — `>`) dưới `sm` và giữ full bar ở `>= sm`; `/courses` mặc định `viewMode="auto"` (danh sách ngang gọn ảnh `w-24` `< md`, lưới `>= md`, ưu tiên lựa chọn thủ công), gom lọc phụ + sắp xếp + chế độ xem vào `CatalogFilterSheet` (`Sheet side="bottom"` `bg-popover`, nút đóng `44px` cảm ứng) kèm chip xóa nhanh; `/courses/[id]` dùng `TabsList min-h-11 h-auto items-stretch`, hiển thị `chapterLockedNotice` trên mobile, `CourseReviewDialog` & `CourseSurveyDialog` `max-h-[90dvh]` tách header/footer cố định + thang `1–10` `grid-cols-5 sm:flex` + nút đóng `44px`, và `StickyBottomBar` dùng chung `CourseEnrollmentActions` (ẩn nút trùng ở `<aside>` trên `< lg`, tự ẩn khi mở Dialog hoặc bàn phím ảo ở composer bài tập, hiển thị rõ badge `REJECTED`).

### Chỉnh bảng màu

Sửa khối `:root` và `.dark` trong [globals.css](../../frontend/app/globals.css) theo quy chuẩn của [DESIGN.md](../../DESIGN.md). Kiểm tra lại tương phản bằng `node frontend/scripts/verify-design-tokens.mjs`.

| Muốn đổi | Biến màu |
| --- | --- |
| Nền trang, thẻ và chữ chính | `--background`, `--card`, `--foreground` |
| Nút chính và chữ trên nút | `--primary`, `--primary-foreground`, `--primary-hover` |
| Nền nhấn nhẹ và chữ trên nền nhấn | `--accent`, `--accent-foreground` |
| Nút phụ và nội dung ít nổi bật | `--secondary`, `--secondary-foreground`, `--muted`, `--muted-foreground`, `--surface-hover` |
| Trạng thái thành công, cảnh báo, lỗi và thông tin | `--success`, `--warning`, `--destructive`, `--info` và các cặp `-soft`, `-foreground` tương ứng |
| Lớp phủ, nền và biểu tượng bìa trống | `--cover-overlay`, `--cover-foreground`, `--cover-placeholder`, `--cover-icon` |
| Viền ô nhập và focus bàn phím | `--input`, `--ring` |

Hành vi hover và focus nằm trực tiếp trong `Button`, `Badge`, `Tabs`, `SegmentedControl`, `CourseCover` và hai lớp `.interactive-card`, `.interactive-row` trong [globals.css](../../frontend/app/globals.css). Xem lại cả Light và Dark, gồm menu sắp xếp, phân trang, hộp thoại đánh giá/khảo sát và focus bàn phím.

## Checklist QA

- [ ] Ở 320–430 px, mở danh mục có khóa thiếu ảnh và tiêu đề dài. Kiểm tra bìa danh sách gọn, các bộ lọc loại chia đều và sheet vẫn mở được. Mở chi tiết khóa, kiểm tra khối thông tin hai cột, tab và thanh hành động dưới màn hình.

- [ ] Trên chi tiết khóa, thử tab chưa chọn, nút ghi danh hoặc tiếp tục học, hàng bài có liên kết và menu ngôn ngữ. Kiểm tra trạng thái hover, focus bằng Tab và thẻ hành động khi bật hoặc tắt giảm chuyển động.

- [ ] Mở khóa và lộ trình có hoặc thiếu ảnh bìa ở Light và Dark. Kiểm tra bìa trống, biểu tượng đang chọn khi chuyển giữa danh sách và lưới, viền và bóng khi rê qua thẻ, và thẻ chỉ dịch lên 2 px khi cho phép chuyển động.

- [ ] Trong cả Light và Dark, mở danh mục có khóa đã đăng ký, chờ duyệt và bị từ chối. Kiểm tra nhãn ở lưới và danh sách có cùng nền trung tính, viền và chữ cùng tông với chấm trạng thái. Kiểm tra lớp phủ và chữ trên ảnh bìa, cùng màu menu sắp xếp và phân trang.

- [ ] Khi bộ lọc **Tất cả** đang chọn, rê qua bộ lọc bên cạnh ở light và dark mode. Mục đang chọn giữ màu nhấn. Mục đang hover lên nền xám nhẹ, đổ bóng phớt màu và nhấc 1 px. Rê sát mép dưới để kiểm tra nút không nhấp nháy. Bật giảm chuyển động để kiểm tra nút còn đổi nền và bóng nhưng không nhấc lên.

- [ ] Trên `/courses`, rê chuột qua bộ lọc, nút đổi bố cục, phân trang và liên kết. Kiểm tra con trỏ, màu hover, phản hồi khi nhấn, viền và bóng thẻ lưới, nền hàng danh sách và viền focus bằng Tab. Bật giảm chuyển động để kiểm tra nút và hình thẻ không phóng hoặc thu nhỏ.

- [ ] Mở `/courses` ở light và dark mode, thử dạng lưới và danh sách. Kiểm tra bộ lọc đang chọn (`SegmentedControl` dùng `size="sm"` với khung ngoài 36px khớp chiều cao ô tìm kiếm và ô sắp xếp `h-9`, viền trong đạt tương phản và `aria-label` riêng cho từng nhóm), chiều cao tối thiểu 36px ở nút phân trang, thanh điều hướng, footer, menu sắp xếp, phân trang, hover thẻ (nhấc 2px, đổi viền/bóng, dịch mũi tên; không phóng ảnh/đổi màu tiêu đề) và vòng focus `outline-solid` một lớp khi dùng Tab (kể cả ảnh bìa thẻ lưới và hàng danh sách có `overflow-hidden`).
- [ ] Mở `/courses/[id]` ở Light và Dark: kiểm tra hộp thoại đánh giá và khảo sát đúng bảng màu (không literal màu), không còn khối khẳng định cố định không có dữ liệu, và hàng bài học bị khóa không phản hồi hover.
- [ ] **Phase 1.5 Mobile UX (`360×800`, `390×844`, `430×932` `pointer: coarse`, `vi`/`zh-TW`/`en`, Light/Dark):** Trên `/courses`, kiểm tra màn hình đầu `390×844` thấy ít nhất 2 mục danh sách ngang, không tràn ngang ở `PaginationBar`, mở `CatalogFilterSheet` đổi lọc phụ → hiện badge đếm + chip xóa nhanh + Đặt lại; trên `/courses/[id]`, kiểm tra `TabsList` không tràn, đọc được `chapterLockedNotice` trên mobile, `StickyBottomBar` khớp trạng thái `CourseEnrollmentActions` (gồm `REJECTED`), ẩn khi mở `CourseReviewDialog`/`CourseSurveyDialog` hoặc bàn phím ảo, nút đóng `Dialog`/`Sheet` đạt `>= 44×44px` và thang `1–10` xếp `5+5` không tràn ở `360px`.

- [ ] **B10** — Mở `RegistrationCenterView` trên mạng chậm rồi đổi đầu vào truy vấn hoặc rời màn hình. Trước đây lần đọc được khởi động qua timer 0 ms. Giờ vòng đời đọc khởi động trực tiếp và dọn yêu cầu đang chạy qua AbortSignal. Kiểm tra trong Network rằng yêu cầu cũ bị hủy và phản hồi trễ không cập nhật màn hình mới.

- [ ] Dùng mạng chậm, nhập liên tiếp hai từ khóa rồi cho lần tải cuối trả lỗi. Kiểm tra khung chờ ban đầu, kết quả cũ trong lúc tải, thông báo dưới thanh công cụ và nút thử lại giữ đúng từ khóa.

- [ ] Mở trang chủ khi phiên đăng nhập đang được kiểm tra. CTA tạo tài khoản chỉ hiện với khách sau khi có kết quả. Khi tải khóa học nổi bật bị lỗi, thử lại ngay trong vùng thông báo lỗi. Chuyển sang chi tiết khóa học trên mạng chậm để kiểm tra khung chờ của phần giới thiệu, chương trình học và cột thông tin.

- [ ] **Retry danh mục** — Cho `GET /courses` trả 4xx hoặc hủy yêu cầu qua signal. Kiểm tra helper không gửi lại request. Lỗi tạm thời vẫn dùng giới hạn retry hiện có.

- [ ] **Happy path** — Mở danh mục và chi tiết đúng.
- [ ] **Validation** — ID sai và filter quá dài.
- [ ] **Mất mạng hoặc timeout** — API ngắt giữa tải chi tiết.
- [ ] **Phân quyền** — Khách và tài khoản không được cấp khóa thử nhìn nội dung bị giới hạn bằng fixture kiểm thử.
- [ ] **Thao tác lặp** — Gõ nhanh rồi bấm filter lặp.
- [ ] **Dữ liệu cũ hoặc rỗng** — Danh mục rỗng và URL khóa đã archive.
- [ ] **Ca đặc thù** — Kiểm tra SSR 5xx khác 404.

## Kiểm toán FL-02 (`CAT-01`–`CAT-16`)

Xem chi tiết tại [Báo cáo kiểm toán FL-02](../FL-02-AUDIT-AND-IMPLEMENTATION-PLAN.md):

- **Bảo mật & phân quyền (`CAT-01`–`CAT-05`):** `GET /courses` chỉ chọn các trường công khai (bỏ `quizJson`/`homeworkPrompt`) và giữ khóa `ASSIGNED_ONLY` có `isPublic = true` hiển thị nhưng chặn tự đăng ký (`403`); `GET /courses/:id` trả `404` cho khóa thiếu/nháp/lưu trữ/tổ chức riêng, ẩn `quizJson`, `homeworkPrompt`, `assessmentLinks`, `homeworkAssignments` và trường bài học bị khóa khi chưa ghi danh `ACTIVE`; `GET /lessons` không có `courseId` trả `[]` cho non-admin; `CourseDetailPage` SSR chuyển tiếp JWT phiên từ `getServerSession`; BFF gắn `Vary: Cookie, Authorization` và `Cache-Control: private, no-store`; `CourseDetailContent` đọc đúng `session?.accessToken` thay vì `session?.user.accessToken` và reset state khi đổi/đăng xuất tài khoản; `RegistrationCenterView` gắn `session?.user?.id` vào deps.
- **Tìm kiếm, hiệu năng & nhất quán (`CAT-06`–`CAT-11`):** Chuẩn hóa NFC + gộp khoảng trắng liên tiếp ở `catalog-page.ts`, thêm `maxLength={120}` + `aria-label` ở ô tìm kiếm; chỉ tính subquery đếm bài học/lượt ghi danh khi sắp xếp theo `lessons`/`popular` (5.000 khóa `pageSize=5` đạt 23,78–28,67 ms); `EnrollmentsService.getEnrollmentStatus` lọc `status: 'ACTIVE'` để đồng bộ với catalog.
- **i18n & kiểu dữ liệu (`CAT-14`–`CAT-15`):** `CourseCard` và CTA trang chủ dùng `useLocale()`, `frontend/types/index.ts` dùng `string` UUID cho `Instructor.id` và `Course.authorId`/`author.id`.

### Ca hồi quy đã chạy trên worktree

- [x] **PASS** · B-008 · Playwright full-stack với khóa `DRAFT`/`ARCHIVED` (404 Not Found).
- [x] **PASS** · B-013 · Jest `catalog-fl02.e2e-spec.ts` (7/7), `admin-courses.e2e-spec.ts` và benchmark 5.000 khóa (`pageSize=5`: `display_order` 23,78 ms, `alphabetical` 23,90 ms, `popular` 28,67 ms, `lessons` 27,42 ms).
- [x] **PASS** · B-019 · Playwright full-stack kiểm tra `document.title` giữ tên khóa kèm tên thương hiệu động (`Acme Academy`) và header cập nhật đồng bộ.
- [x] **PASS** · FL-02 Playwright full-stack · Đăng nhập `pw_enrolled` thấy bài học mở khóa, đổi sang `pw_other` thấy nút ghi danh (cô lập cache SSR/BFF), mạng lỗi + thử lại giữ đúng từ khóa, và không tràn ngang ở `320`–`1280` px.

## Phase 2.5 · Nhãn bộ lọc

Trong bảng lọc, nhãn tình trạng đăng ký, sắp xếp và chế độ xem trước đây dùng màu chữ phụ. Các nhãn này dùng chữ đậm vừa và màu nội dung chính. Các nút chọn trong `CatalogFilterSheet` dùng cùng chuyển động nhấn (`active:scale-[0.97]`) và bóng hover (`hover:shadow-control-hover`) của [FE Sync Checklist](../../DESIGN.md#19-fe-sync-checklist-bắt-buộc-chuẩn-đối-chiếu-từ-dashboard--courses). Kiểm tra ở 390px và 767px, thử đổi rồi hủy bộ lọc. Tại 768px và 1280px, thanh lọc cũ vẫn hoạt động và giữ thứ tự. [Tổng quan](../PROJECT_OVERVIEW.md)

## Hồi quy tương tác dùng chung

Ở chế độ lưới, trước đây bìa, tiêu đề và CTA tạo ba điểm Tab cùng đích. Mỗi thẻ nay dùng một ActionLink phủ cả InteractiveCard. Kiểm tra Tab một lần, bấm bìa và vùng trống đến đúng khóa hoặc lộ trình. Đổi sang danh sách và kiểm tra InteractiveRow chỉ đổi nền. Xem [checklist FE](../FE_CHECKLIST.md) và [tổng quan](../PROJECT_OVERVIEW.md).

### Chân thẻ dạng lưới

Kiểm tra nhãn Xem khóa học nằm bên phải trạng thái ghi danh. Trước đây chân thẻ thư viện và tổ chức có thêm icon đầu và thiếu gạch chân so với danh mục. Kiểm tra [CardFooterAction](../FE_CHECKLIST.md) canh phải, chỉ có mũi tên cuối, gạch chân khi hover và bỏ gạch chân khi rời chuột. Khi giảm chuyển động, mũi tên đứng yên.

### Đối chiếu đăng ký và duyệt

Khóa nội bộ PUBLISHED vẫn ẩn khỏi danh mục công khai. Người có ACTIVE và membership hợp lệ được mở chi tiết dù không còn liên kết phân công. Bộ đếm học viên chỉ tính ACTIVE. Xem [FL-03](FL-03-enrollment.md).

## Ghi danh một phần trong [FL-04](FL-04-program.md)

Khi có một khóa ACTIVE trong lộ trình nhiều khóa, bộ lọc danh mục vẫn tính đã tham gia. Trước sửa, nhãn đã ghi danh che yêu cầu đang chờ. Kiểm tra cả lưới và danh sách với một khóa ACTIVE và một khóa chưa học. Hiển thị PENDING hoặc REJECTED bằng nhãn bản địa hóa nếu có, còn lại hiển thị số khóa đã ghi danh trên tổng. Đổi tài khoản phải bỏ ngay dữ liệu cá nhân cũ.

## Thiết kế lại trang chủ cổng đào tạo nội bộ

- **Màn hình:** [S-01](../PROJECT_OVERVIEW.md#s-01) (`/`).
- **Thay đổi:** Bỏ `GrowthFeatures` (`frontend/components/home/growth-features.tsx`, `frontend/lib/growth-features.ts`), số liệu giả lập và eyebrow trên tiêu đề. Thay bằng `HeroSection` (CTA thích ứng theo phiên đăng nhập, 3 trụ cột vận hành và khối điều hướng nhanh 4 không gian làm việc `/dashboard`, `/courses`, `/team-center`, `/attendance/scan`), `FeaturedCourses` (tối đa 6 khóa từ `GET /courses` với skeleton/error/empty), `TrainingWorkflow` (quy trình 4 bước từ phân công theo đơn vị đến cấp chứng chỉ) và `MobileCta` (hiển thị khi chưa đăng nhập). Toàn bộ nhãn hỗ trợ đủ `vi`, `zh-TW`, `en` qua `homeLanding` và tuân thủ token Brand v2 trong [DESIGN.md](../../DESIGN.md).
- **Checklist QA trang chủ `/`:**
  - [ ] Mở `/` khi chưa đăng nhập: thấy nút chính dẫn tới `/auth/signin`, nút phụ `/courses`, khối 4 không gian làm việc và dải `MobileCta` ở cuối trang; khi đã đăng nhập: nút chính đổi thành `/dashboard` và ẩn `MobileCta`.
  - [ ] Kiểm tra trên `360px`, `768px`, `1280px` ở cả Light/Dark và 3 ngôn ngữ `vi`, `zh-TW`, `en`: không tràn ngang, không có eyebrow hoặc chữ tiếng Anh hardcode, `InteractiveRow` đổi nền khi hover và focus bàn phím hiển thị vòng `--ring`.


## Tái cấu trúc Release B · Wave B2D — Tách phần đầu trang và chương trình học chi tiết khóa (`CourseDetailContent`)

- **Phạm vi cấu trúc:** Tách phần đầu trang khóa học và tab mô tả/danh sách bài học từ `frontend/components/courses/course-detail-content.tsx` (`721 → 501` LOC) sang [`CourseDetailHeader.tsx`](../../frontend/components/courses/CourseDetailHeader.tsx) (`90` LOC) và [`CourseCurriculumSection.tsx`](../../frontend/components/courses/CourseCurriculumSection.tsx) (`190` LOC).
- **Hành vi được bảo toàn:** Giữ nguyên `key` theo `[course.id, userId, accessTokenExpires]`, kiểm tra ghi danh, CTA `CourseEnrollmentActions` trên thẻ và `StickyBottomBar`, khóa chương, bài tập, đánh giá và khảo sát sau khóa. Xem [Báo cáo Wave B2B–B2E](../refactoring/release-b/wave-B2B-B2E.md) · [Tổng quan](../PROJECT_OVERVIEW.md).
