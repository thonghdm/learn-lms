# Nhập câu hỏi tính cách từ Excel

1. Dùng parser và generator XLSX hiện có trong `backend/src/admin/courses/spreadsheet.helpers.ts`. Controller import bổ sung mẫu, xem trước và xác nhận với quyền tạo câu hỏi. Xác thực header, từng dòng và mã trùng. Khi xác nhận, kiểm tra lại và ghi toàn bộ hoặc trả lỗi.
2. Thêm hộp thoại vào Ngân hàng câu hỏi với nút tải mẫu, chọn tệp, xem trước, danh sách lỗi theo dòng và xác nhận. Thêm nội dung VI, EN và ZH-TW.
3. Kiểm tra parser bằng workbook hợp lệ, sai chiều, thiếu dịch và trùng mã. Chạy build, kiểm kiểu và lint. Cập nhật PROJECT_OVERVIEW và FL-29.
