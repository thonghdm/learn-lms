# Checklist FE cho từng trang

Đối chiếu [DESIGN §19](../DESIGN.md#19-fe-sync-checklist-bắt-buộc-chuẩn-đối-chiếu-từ-dashboard--courses) với hai trang đang chạy trên cùng kích thước màn hình, theme và ngôn ngữ. Dùng [dashboard](flows/FL-05-dashboard-profile.md) để so khối thông tin và [danh mục](flows/FL-02-catalog.md) để so thao tác duyệt. [Danh sách tổ chức](flows/FL-22-org-training.md) là ví dụ áp dụng ở Phase 3.

## Chọn component trước khi viết trang

| Mẫu đối chiếu | Dùng lại | Hành vi cần giữ |
| --- | --- | --- |
| Dashboard · số giờ, khóa quá hạn | [KpiCard](../frontend/components/ui/kpi-card.tsx), `compact` trong lưới mobile | Số thẳng hàng, icon trung tính, chỉ nhấn quá hạn khi có dữ liệu. Không nhấc thẻ |
| Dashboard · khối chứa nhiều thao tác | [Card, CardHeader, CardContent](../frontend/components/ui/card.tsx) | Khung tĩnh. Chỉ từng nút hoặc hàng bên trong phản hồi |
| Dashboard · việc hôm nay | [InteractiveCard + CardAction](../frontend/components/ui/interactive.tsx) | Một đích duy nhất. Bấm cả thẻ, Tab một lần. Mobile có thể dùng link phủ thẻ với nhãn truy cập |
| Thư viện · Bắt đầu, xem lộ trình và tổ chức · mở workspace | [CardFooterAction](../frontend/components/ui/interactive.tsx) | Truyền `label`. Truyền `href` cho link riêng, bỏ `href` khi cả thẻ đã là link. Badge hoặc nút chứng chỉ nằm bên trái |
| Dashboard · xem tất cả | `ActionLink` | Gạch chân khi hover, mũi tên tự dịch. Không thêm icon lần hai |
| Dashboard · hạn | [DeadlineChip](../frontend/components/ui/deadline-chip.tsx) | Truyền nội dung đã dịch và tone `neutral`, `warning` hoặc `overdue`. Trang quyết định hạn |
| Dashboard · mở, gửi, thử lại | [Button](../frontend/components/ui/button.tsx) | `default` cho hành động chính, `outline` hoặc `secondary` cho phụ, `ghost` cho tác vụ nhẹ, `destructive` cho thao tác phá hủy. `loading` khóa gửi lặp, `icon` cần tên truy cập |
| Danh mục · lưới | `InteractiveCard` + `CardFooterAction stretched` hoặc `InteractiveCard asChild` với một `Link` + `ActionArrow` | Bìa, tiêu đề và CTA cùng đích chỉ cần một link. Giữ nguyên kích thước bìa, đổi viền, bóng và vị trí thẻ |
| Danh mục · danh sách, Dashboard · lịch sử | `InteractiveRow asChild` với `Link` hoặc `InteractiveRow` chứa các nút riêng | Đổi nền, không nhấc. Hàng khóa hoặc chỉ đọc dùng khung tĩnh. Giữ `tr` cho bảng |
| Danh mục · lọc, kiểu xem, thanh điều hướng | [SegmentedControl](../frontend/components/ui/segmented-control.tsx), [PillTabsTrigger](../frontend/components/ui/pill-tabs.tsx), [pillStyles](../frontend/components/ui/pill-styles.ts) cho link | Phân biệt lọc, chuyển panel và đổi URL. Dùng đúng `aria-pressed`, `aria-selected` hoặc `aria-current` |
| Danh mục · công cụ | `CourseCover`, `Badge`, `SelectField`, `CatalogFilterSheet`, `PaginationBar` | Giữ tìm kiếm, lọc, sắp xếp, kiểu xem và phân trang khi chúng có ý nghĩa với dữ liệu |

Chỉ dùng vùng bấm phủ thẻ khi có duy nhất một đích. Không lồng link hoặc nút vào link khác. Với `asChild`, truyền một phần tử gốc nhận được `className`. Giữ các lớp bố cục ở trang và sửa hiệu ứng tại component dùng chung.

## Mẫu ghi kết quả cho mỗi route

Ghi route, vai trò, dữ liệu thử, viewport, theme, locale, người kiểm và ảnh hoặc lệnh kiểm tra. Đánh dấu từng dòng đã thử. Ghi lý do nếu không áp dụng và ghi **chưa kiểm chứng** cho phần chưa chạy.

- [ ] So khung trang, tiêu đề, khoảng cách, thứ tự khối, lưới, viền và độ cao với trang mẫu. Kiểm tra cả tiêu đề dài.
- [ ] Lập danh sách thẻ tĩnh, thẻ bấm, từng hàng, từng nút và link. Đối chiếu đúng component ở bảng trên. Không ghi đè màu hover tại trang.
- [ ] So CTA chân thẻ với “Xem khóa học” ở /courses. Canh phải, chữ primary 12px đậm 600, chỉ có mũi tên 14px bên phải cách chữ 4px. Hover gạch chân cách chữ 4px và dịch mũi tên 2px. Rời chuột bỏ gạch chân. Trên cảm ứng giữ vùng chạm tối thiểu 44px.
- [ ] Với menu trên cảm ứng, thử chạm, mở, đóng và chọn mục. Nút mở menu phải có nền riêng khi đang mở, đóng menu phải trả lại màu ban đầu và không kích hoạt hành động của hàng.
- [ ] Di chuột từ vùng trống của hàng sang nút bên trong. Nền nút khi hover phải khác cả nền hàng và trạng thái trước đó. Thử cả nút `secondary` và `ghost` ở giao diện sáng và tối.
- [ ] Chuột đi từ ngoài vào, nhấn, thả rồi rời. Thẻ nhấc 2px, mũi tên dịch 2px, hàng chỉ đổi nền, pill chưa chọn nhấc 1px, nút nhấn co còn 97%. Rời chuột phải về trạng thái cũ.
- [ ] Dùng Tab, Shift+Tab và Enter, Space cho nút. Focus rõ 2px, không bị cắt, không lặp điểm dừng cho cùng một đích. Thử bấm vùng trống trên thẻ.
- [ ] Kiểm tra đã chọn, khóa, hủy, chỉ đọc, đang gửi và nhấn liên tiếp. Không tạo hành động giả. Bật giảm chuyển động, kiểm tra vẫn nhận ra hover và trạng thái chọn.
- [ ] Kiểm tra badge, hạn, số liệu, tiến độ, bìa thiếu ảnh, màu ngữ nghĩa, độ tương phản và token trong dialog, sheet, menu.
- [ ] Thử tải lần đầu, làm mới giữ dữ liệu cũ, lỗi và thử lại, rỗng thật, lọc không có kết quả và xóa lọc.
- [ ] Thử tìm kiếm, lọc, sắp xếp, đổi lưới và danh sách, chuyển trang. Kiểm tra sheet mobile, bàn phím ảo, nút đóng, vùng chạm 44px và thanh đáy.
- [ ] Kiểm tra 320, 360, 767, 768, 1024, 1280 và 1440px. Thử sáng và tối, vi, zh-TW và en. Ghi rõ tổ hợp đã chạy và kiểm tra tràn ngang.
- [ ] Chạy lint, typecheck, build và test tương tác của route. Cập nhật tổng quan và luồng liên quan, ghi phần còn thiếu trước khi đóng phase.

## Kiểm tra hồi quy

Khi frontend đang chạy ở localhost cổng 3000, trong `frontend/` chạy `pnpm exec playwright test dashboard-layout --reporter=line`. Hai ca `dashboard and catalog interactions` dùng dữ liệu giả lập để so thẻ trên bốn route, kiểm tra chuyển động, pill và hàng danh mục. Thêm ca riêng cho tương tác đặc thù của trang mới.
