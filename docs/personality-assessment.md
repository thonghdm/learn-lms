# Khảo sát tính cách

Module dùng riêng trong workspace Academic Learning. Kết quả hỗ trợ tự nhìn lại xu hướng giao tiếp, tiếp nhận thông tin, ra quyết định và tổ chức công việc. Khảo sát không phải công cụ MBTI chính thức đã được kiểm định hoặc căn cứ tự động cho quyết định nhân sự.

## Quản trị

1. Deploy migration `20261224100000_personality_default_questions` để có 28 câu Q01–Q28 và phiên bản mặc định dạng bản nháp. Migration giữ các câu cùng mã và phiên bản đã được tạo từ seed trước đó.
2. Trong **Khảo sát tính cách → Ngân hàng câu hỏi**, xem và sửa ba bản dịch, trục, chiều và trạng thái. Dùng **Xem trước** để kiểm tra thang Likert.
3. Trong **Bộ khảo sát**, kiểm tra bộ mặc định và chọn **Xuất bản**. Mỗi trục có bảy câu, với hai chiều chia 3/4. Phiên bản xuất bản cố định nội dung và cách tính điểm. Khi cần thay đổi, nhân bản để tạo bản nháp mới.
4. Trong **Cài đặt**, chọn phiên bản xuất bản làm mặc định, bật module và tùy chọn hiển thị lời mời cho tài khoản mới. Có thể giới hạn đối tượng bằng các OrgUnit và cây con, chọn thời gian nhắc lại, thời gian chờ làm lại và thời gian lưu. Để trống thời hạn lưu nếu muốn giữ lịch sử đến khi người dùng yêu cầu xóa.
5. Trong **Thống kê khảo sát**, chọn một tháng UTC đã kết thúc. Khu vực lấy từ các nhánh ngay dưới trụ sở `HQ` và các nút gốc độc lập. Khi cơ cấu có ít nhất hai khu vực, báo cáo chỉ trả các nhóm khu vực riêng, ngay cả khi một số bảng phải ẩn. Với cơ cấu đơn nhất, quản trị viên toàn quyền nhận số liệu cấp công ty. Backend khóa bộ lọc tùy ý theo cửa hàng, phiên bản và khoảng ngày để hạn chế đối chiếu các tập chồng lấn. Khi có ô dưới ngưỡng, báo cáo chỉ trả trạng thái ẩn cho bảng đó và không cung cấp dữ liệu xuất. Thống kê tính cách chỉ tính người đã đồng ý và lấy kết quả mới nhất trong kỳ.

Trong **Ngân hàng câu hỏi → Nhập Excel**, Admin có quyền tạo câu hỏi có thể tải mẫu, xem lỗi từng dòng và xác nhận nhập toàn bộ tệp hợp lệ. Các câu mới xuất hiện trong ngân hàng và có thể được chọn cho phiên bản nháp.

## Người dùng

Lời mời xuất hiện khi tài khoản mới đăng nhập đủ điều kiện. Có thể bắt đầu, thực hiện sau hoặc từ chối. Tài khoản cũ vào **Hồ sơ → Khảo sát tính cách**. Người dùng tiếp tục dùng LMS khi lời mời bị bỏ qua hoặc hệ thống khảo sát tạm lỗi.

Mỗi trang có bảy câu và bảy lựa chọn, với mức trung lập được lưu như các lựa chọn khác. Sau khi thấy **Đã lưu**, người dùng có thể thoát và tiếp tục trên thiết bị khác. Hồ sơ có kết quả mới nhất, lịch sử, nút tiếp tục hoặc khảo sát lại khi cài đặt cho phép, đồng ý đóng góp tổng hợp và xóa dữ liệu. Mặc định không đóng góp thống kê tính cách. Chỉ chính người dùng xem được kết quả chi tiết. Thu hồi đồng ý có hiệu lực ở lần đọc báo cáo tiếp theo. Dữ liệu MBTI tự khai cũ vẫn nằm ở trường hồ sơ riêng.

## Tính điểm

Điểm trả lời chạy từ +3 đến −3. Trục EI cộng theo chiều E và đảo dấu theo I, tương tự S/N, T/F và J/P. Tổng mỗi trục từ −21 đến +21, lưu nguyên trong kết quả. Ghép bốn chữ theo thứ tự EI, SN, TF, JP. Trục bằng 0 dùng X, bốn trục bằng 0 hiển thị chưa xác định. Phần trăm chiều dương là `(điểm + 21) / 42 × 100`. Chiều âm là phần bù. Điểm tuyệt đối từ 1 đến 3 được hiển thị là xu hướng chưa rõ rệt.

## API và quyền

| Đường dẫn                                                        | Phương thức và thao tác                          |
| ---------------------------------------------------------------- | ------------------------------------------------ |
| `/admin/personality/questions`                                   | GET tìm kiếm, lọc và phân trang, POST tạo        |
| `/admin/personality/questions/import/template`                   | GET tải mẫu XLSX                                 |
| `/admin/personality/questions/import/{preview,commit}`           | POST multipart xem trước hoặc xác nhận nhập XLSX |
| `/admin/personality/questions/:id`                               | PATCH sửa                                        |
| `/admin/personality/questions/:id/{duplicate,archive}`           | POST nhân bản hoặc lưu trữ                       |
| `/admin/personality/assessments`                                 | GET danh sách phiên bản, POST tạo bản nháp       |
| `/admin/personality/assessments/:id`                             | GET chi tiết, PUT cập nhật bản nháp              |
| `/admin/personality/assessments/:id/validation`                  | GET lỗi xuất bản                                 |
| `/admin/personality/assessments/:id/{duplicate,publish,archive}` | POST thực hiện thao tác                          |
| `/admin/personality/settings`                                    | GET cấu hình, PUT cập nhật                       |
| `/admin/personality/reports?month=YYYY-MM`                       | GET báo cáo tháng trong phạm vi cấp quyền        |
| `/personality/{overview,admin-access,history}`                   | GET tổng quan cá nhân, quyền và lịch sử          |
| `/personality/invitation/check`                                  | POST kiểm tra, không ghi nhận đã hiển thị         |
| `/personality/invitation`                                        | PUT trì hoãn hoặc từ chối                        |
| `/personality/consent`                                           | PUT đồng ý hoặc thu hồi đóng góp tổng hợp        |
| `/personality/data`                                              | DELETE xóa dữ liệu khảo sát của chính mình       |
| `/personality/attempts`                                          | POST tạo hoặc khôi phục lượt đang làm            |
| `/personality/attempts/:id`                                      | GET lượt đang làm                                |
| `/personality/attempts/:id/answers/:itemId`                      | PUT lưu câu trả lời và kiểm phiên bản ghi        |
| `/personality/attempts/:id/submit`                               | POST hoàn thành và trả ID kết quả để mở chi tiết |
| `/personality/results/:id`                                       | GET kết quả của chính người dùng                 |

Quyền bổ sung gồm `personality_question:view/create/update`, `personality_assessment:view/create/update/publish`, `personality_report:view` và `personality_settings:view/update`. Các endpoint quản trị và báo cáo yêu cầu tài khoản active có membership active trong `default-academic`. Quản lý có quyền báo cáo chỉ xem khu vực mà họ quản lý, kể cả khi chỉ quản một OrgUnit con. Quyền báo cáo không mở quyền đọc câu trả lời hay kết quả của từng người.

Mô hình, luồng hoạt động và giới hạn thống kê được mô tả trong [thiết kế đã duyệt](superpowers/specs/2026-12-10-personality-assessment-design.md).

## Mã nguồn và kiểm thử

| Phạm vi    | Tệp                                                                                                                                                                                                                                                                                                                           |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PostgreSQL | `backend/prisma/schema.prisma`, `backend/prisma/migrations/20261210120000_personality_assessment/migration.sql`                                                                                                                                                                                                               |
| Backend    | `backend/src/personality/` gồm controller, catalog, attempt, preference, report, erasure, retention, scoring và DTO. Tích hợp qua AppModule, AuthService, AuditInterceptor, RBAC và hai luồng xóa tài khoản.                                                                                                                  |
| Seed       | `backend/scripts/seed-personality.cjs`, `backend/scripts/personality-questions.cjs`                                                                                                                                                                                                                                           |
| Quản trị   | `frontend/app/admin/personality/`, `frontend/app/admin/layout.tsx`, `frontend/lib/admin-nav.ts`, `frontend/lib/admin-role-permissions.ts`, `frontend/types/admin-org-rbac.ts`, `frontend/components/admin/roles/PermissionMatrix.tsx`                                                                                         |
| Người dùng | `frontend/app/personality/`, `frontend/app/profile/page.tsx`, `frontend/app/profile/profile-personality.tsx`, `frontend/components/auth/{auth-provider,personality-invitation}.tsx`, `frontend/components/personality/likert-row.tsx`, `frontend/lib/personality.ts`, loại thông điệp và ba locale trong `frontend/lib/i18n/` |
| Kiểm thử   | `backend/src/personality/scoring.spec.ts`, `backend/src/personality/personality-import.spec.ts`, `backend/test/personality.e2e-spec.ts`, `backend/test/fl29-personality-assessment.e2e-spec.ts`, `frontend/tests/personality.spec.ts`, `frontend/tests/fl29-personality-assessment.spec.ts`, `frontend/tests/fl29-live-bff.spec.ts` |

## Kiểm tra ngưỡng báo cáo

Chín người đồng ý có tổng cộng mười lượt vẫn bị ẩn phân bố. Ngưỡng mười người không loại trừ suy luận khi so sánh các nhóm chồng lấn hoặc các lần truy vấn. Xem [FL-29](flows/FL-29-personality-assessment.md).
