# Giới hạn CSV báo cáo Team Center

## Mục tiêu

Chặn hai export chi tiết `repeat-views` và `satisfaction` khỏi tải toàn bộ dữ liệu vô hạn vào bộ nhớ. Người dùng cần nhận lỗi rõ ràng khi kết quả vượt giới hạn, không tải một tệp bị cắt mà không biết.

## Phạm vi

- Áp dụng chung cho API Admin Overview và Team Center vì hai nhóm route dùng chung `ReportDataService`.
- Giữ nguyên filter, authorization scope, nội dung CSV và công thức báo cáo.
- Giới hạn 10.000 dòng cho mỗi CSV repeat-views/satisfaction; đúng 10.000 được xuất, nhiều hơn trả HTTP 413.
- Hiển thị thông báo giới hạn bằng vi/en/zh-TW ở cả hai giao diện export.

## Cách làm

- **Chọn: đếm ở PostgreSQL trước, sau đó chỉ tải và dựng CSV nếu không vượt ngưỡng.** Giữ query và scope hiện có; dùng chung điều kiện lọc với trang báo cáo. Cách này phù hợp với lựa chọn người dùng là từ chối export quá lớn và không cho tệp bị cắt.
- **Streaming không giới hạn:** không chọn vì cần thay đổi cách controller ghi response và luồng CSV end-to-end, trong khi chính sách đã yêu cầu từ chối khi vượt ngưỡng.
- **Truncate ở ngưỡng:** không chọn vì tạo tệp thiếu dữ liệu nhưng có thể bị hiểu nhầm là đầy đủ.

## Kiểm chứng

Kiểm tra count ngay dưới/đúng/trên giới hạn, bảo toàn scope và filter cho hai báo cáo, thông báo UI 3 locale, backend build/typecheck, frontend lint/typecheck/build và report verifier trên PostgreSQL cô lập.
