# Hệ màu Let’s Learn LMS

## Nguồn màu

- **Mẫu đã chốt:** `/courses` dùng [bảng màu danh mục](frontend/components/learner/registration-center-theme.module.css) và [quy tắc tương tác](frontend/components/learner/registration-center.module.css). Đọc CSS để lấy mã màu Light/Dark.
- **Các route đang dùng bảng màu đã chốt:** `/courses`, `/courses/[id]` và `/dashboard`. [LearnerThemeScope](frontend/components/layout/LearnerThemeScope.tsx) áp bảng màu cho hai route sau, bao gồm điều hướng, footer và các menu hoặc hộp thoại mở qua portal.
- **Theme toàn web hiện tại:** [globals.css](frontend/app/globals.css) định nghĩa token mặc định ở `:root` và `.dark`, nối token với tiện ích Tailwind bằng `@theme inline` và có lớp ghi đè riêng cho console quản trị.
- **Khi triển khai bảng màu mới trên toàn web:** chuyển giá trị các token chung đã chốt từ danh mục về nguồn theme dùng chung, rà cả ghi đè của console quản trị và bỏ khai báo thử nghiệm trùng vai trò khi trang đã kế thừa nguồn chung. Giữ các token riêng cho hiệu ứng hoặc thành phần chỉ có ở danh mục.

## Chọn màu theo vai trò

| Thành phần | Token và lớp dùng trong giao diện |
| --- | --- |
| Nền trang và chữ chính | `bg-background text-foreground` |
| Thẻ, menu và chữ tương ứng | `bg-card text-card-foreground`, `bg-popover text-popover-foreground` |
| Hành động chính hoặc lựa chọn nổi bật | `bg-primary text-primary-foreground` |
| Nút phụ hoặc lựa chọn trung tính | `bg-secondary text-secondary-foreground` |
| Nền và chữ ít nổi bật | `bg-muted text-muted-foreground` |
| Nền nhấn nhẹ và chữ trên nền nhấn | `bg-accent text-accent-foreground` |
| Viền, ô nhập và focus | `border-border`, `border-input`, `outline-ring` |
| Thành công, cảnh báo, lỗi, thông tin | `success`, `warning`, `destructive`, `info` và cặp `-soft`, `-foreground` theo vai trò |

Tái sử dụng các nút, thẻ, menu và ô nhập trong [components/ui](frontend/components/ui/). Dùng token hiện có khi vai trò đã rõ. Đặt mã màu mới ở file theme khi cần thêm một vai trò dùng chung. Với nhãn đăng ký, giữ nền trung tính và lấy chữ, chấm, viền từ cùng token trạng thái. Chữ trên nhãn mô tả trạng thái.

## Tương tác

- Hover của nút chưa chọn dùng nền trung tính nhẹ. Nút đã chọn giữ màu riêng để phân biệt với hover.
- Dùng focus nhìn thấy được khi thao tác bằng bàn phím. Nút vô hiệu hóa giữ kiểu riêng và không có phản hồi hover.
- Thẻ có thể nhấc nhẹ và đổi viền hoặc bóng mà không xê dịch bố cục. Giữ phản hồi bằng màu và viền khi người dùng bật giảm chuyển động.

## Đồng bộ một nhóm trang

1. Xác định route và component chung trong phạm vi yêu cầu. Đối chiếu với `/courses` ở cả Light và Dark.
2. Gán từng màu hiện có vào vai trò trong bảng. Chuyển lớp màu cứng trong phần đang sửa sang token tương ứng. Với menu render qua portal, kiểm tra menu nhận đúng theme của trang.
3. Kiểm tra trên trình duyệt ở desktop và mobile. Soát màu chữ thường đạt ít nhất 4,5:1, trạng thái chọn khác hover, focus bàn phím rõ, và nội dung loading, lỗi, rỗng vẫn dễ đọc. Ghi route và theme đã kiểm tra khi bàn giao.
