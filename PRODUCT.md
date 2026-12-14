# Product Profile — Let's Learn LMS

> Ngữ cảnh sản phẩm dùng cho thiết kế giao diện (`DESIGN.md`) và các công cụ đánh giá UI/UX.

## Product

**Let's Learn LMS** là nền tảng quản lý học tập kết hợp danh mục công khai (`default-academic`) và không gian đào tạo doanh nghiệp đa tổ chức (`Organization` multi-tenant). Hệ thống xử lý đăng ký khóa học/lộ trình, bài học trực tuyến và buổi học trực tiếp, bài tập tự luận, bài kiểm tra giám sát, chứng chỉ, điểm danh QR/chữ ký và báo cáo đào tạo theo đơn vị tổ chức.

## Users

1. **Học viên doanh nghiệp & người học công khai**
   - Mở `/dashboard` để xem việc cần làm hôm nay, khóa học bắt buộc theo đơn vị/vai trò, hạn hoàn thành, bài tập bị trả lại và bài kiểm tra sắp mở.
   - Mở `/courses` và `/courses/[id]` để tìm kiếm, đăng ký khóa học hoặc lộ trình, xem chương trình học, làm bài và nhận chứng chỉ.
   - Thao tác trên desktop văn phòng và điện thoại di động một tay, ở ba ngôn ngữ `vi`, `zh-TW`, `en`, cả Light và Dark.
2. **Quản lý đội nhóm & Giám thị (`/team-center`, `/attendance/scan`)**
   - Theo dõi tiến độ hoàn thành đào tạo của nhân sự thuộc phạm vi `OrgUnit` / cây đơn vị, điểm danh buổi học trực tiếp bằng QR và chữ ký, duyệt chứng chỉ ngoài.
3. **Quản trị viên (`/admin/*`)**
   - Vận hành ngân hàng câu hỏi, đề thi, khóa học, lộ trình nhiều giai đoạn, quy tắc phân công bắt buộc, người dùng, vai trò RBAC, chứng chỉ, thông báo và nhật ký kiểm toán trên bảng dữ liệu mật độ cao.

## Brand Commitments

- **Yên tĩnh, chính xác, không phô trương:** giao diện lùi lại để nội dung học tập và việc cần xử lý nổi lên đầu tiên.
- **Một điểm nhấn bản sắc duy nhất:** ngôn ngữ về **hạn và nghĩa vụ bắt buộc** (`CalendarClock` + tone nhất quán ở mọi danh sách và thẻ việc).
- **Trung thực với dữ liệu:** không hiển thị tuyên bố cố định ("Truy cập trọn đời", "Bạn sẽ học được gì") nếu khóa học không có dữ liệu thật tương ứng.
- **Kỷ luật màu 90 / 8 / 2:** màu đỏ thương hiệu chỉ xuất hiện ở hành động chính, tiến độ, liên kết và focus; giữ sự tách biệt rõ ràng với màu đỏ lỗi/quá hạn.
- **Đa ngôn ngữ thực chất:** tiếng Việt (`vi`), tiếng Trung Phồn thể (`zh-TW`) và tiếng Anh (`en`) đều có phông phù hợp và bố cục không vỡ khi chuỗi dài hoặc cao.

## Anti-References

- Không làm theo kiểu LMS truyền thống nhiều hộp viền lồng nhau, thanh điều hướng nặng nề, màu sắc rực rỡ thiếu thứ bậc.
- Không mang "vibe AI slop": bỏ biểu tượng `Sparkles` trang trí, bỏ nền gradient trên thẻ dữ liệu, bỏ thanh viền một bên trên hộp bo góc, bỏ nhãn IN HOA giãn chữ hàng loạt và các badge chồng chéo trên cùng một dòng.
