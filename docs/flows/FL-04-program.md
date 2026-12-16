# FL-04 — Lộ trình và Khóa học của tôi

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**Màn hình** [S-13](../PROJECT_OVERVIEW.md#s-13), [S-15](../PROJECT_OVERVIEW.md#s-15). **Phát hiện** [B-005](../BUGS.md#b-005), [B-011](../BUGS.md#b-011).

## Điều kiện và kết quả

- **Đầu vào** Khách có thể xem chi tiết. Đăng ký yêu cầu học viên đăng nhập và chương trình đã xuất bản. Chương trình cần duyệt có yêu cầu riêng.
- **Đầu ra** Cấp khóa tự đăng ký, mở yêu cầu riêng cho khóa cần duyệt và chờ phân công với khóa chỉ giao. Tiến độ hiện có được giữ.

```mermaid
flowchart TD
  A["Bắt đầu"] --> B["Kiểm tra điều kiện"]
  B --> C{"Điều kiện phù hợp?"}
  C -->|Có| D["Thực hiện các bước ghi bên dưới"]
  S1["Tải chi tiết và hiển thị khóa bắt buộc/tự chọn"]
  S2["Xử lý đăng ký các khóa của chương trình"]
  S3["Tổng hợp và phân trang lộ trình/khóa"]
  C -->|Có| S1
  C -->|Không| E["Trả trạng thái lỗi hoặc rỗng"]
  S1 --> S2
  S2 --> P{"Chương trình cần duyệt?"}
  P -->|Có, chưa được duyệt| Q["Tạo hoặc giữ yêu cầu chương trình đang chờ"]
  Q -->|Được duyệt| K{"Chính sách từng khóa đã xuất bản"}
  P -->|Được tự đăng ký hoặc đã duyệt| K
  K -->|PUBLIC| U["Tạo enrollment nếu chưa có"]
  K -->|APPROVAL_REQUIRED| V["Tạo hoặc giữ yêu cầu duyệt riêng"]
  K -->|ASSIGNED_ONLY| W["Chờ phân công riêng"]
  U --> S3
  V --> S3
  W --> S3
  S3 --> F["Hiển thị hoặc lưu kết quả"]
```

## Các bước và nhánh lỗi

| Bước | Xử lý | Nhánh lỗi và việc cần đối soát | Bằng chứng |
| --- | --- | --- | --- |
| 1 | Tải chi tiết và hiển thị khóa bắt buộc/tự chọn | Lỗi hiện trạng thái tải lại. | `frontend/components/learner/ProgramDetailView.tsx:33` |
| 2 | Xử lý đăng ký các khóa của chương trình | Kiểm tra dữ liệu nguồn và điều kiện đăng ký từng khóa. | `backend/src/enrollments/program-registration.ts:36` |
| 3 | Tổng hợp và phân trang lộ trình/khóa | Danh sách có thể trống hoặc được lọc về trống. | `backend/src/enrollments/program-registration.ts:36` |

**Dữ liệu biên** Khóa tùy chọn, khóa chưa mở, khóa bị archive sau đăng ký.

## Hành vi trên worktree

Tự đăng ký và duyệt chương trình áp cùng chính sách khóa. Duyệt chương trình chưa cấp quyền cho khóa cần duyệt riêng. Nhãn chính sách nằm trên từng khóa chưa có enrollment. API giữ status ENROLLED sau khi xử lý và trả enrolledCourseCount để biểu thị số khóa đang học thực tế. Giao theo gói là thao tác phân công có quyền riêng. [B-005](../BUGS.md#b-005), [B-011](../BUGS.md#b-011).

## Trạng thái tải ở màn học viên

Khóa học của tôi giữ danh sách khi tìm kiếm, lọc và phân trang. Trang chi tiết lộ trình hiển thị khung chờ khi tải lần đầu. Khi học viên đủ điều kiện đăng ký, nút khóa trong lúc gửi và chi tiết vẫn hiển thị trong lần cập nhật sau gửi. Nếu tải lại thất bại, trang giữ chi tiết và hiện nút thử lại.

## Trạng thái tải ở màn hình quản trị

Danh sách chương trình giữ dữ liệu khi lọc, đổi trang hoặc tải lại và khóa phân trang trong lúc tải. Khi thao tác ghim hoặc nhân bản trên cùng một chương trình đang chạy, hàng tương ứng khóa thao tác trùng và hiển thị trạng thái đang xử lý. [Trạng thái tải và lỗi dùng chung ở frontend](../PROJECT_OVERVIEW.md#trạng-thái-tải-và-lỗi-dùng-chung-ở-frontend).

## Phase 2.5 · Bố cục mobile và nhãn dùng chung

Bố cục mobile từng ảnh hưởng cả desktop. Thử các bước dưới đây ở 767px. Tại 768px và 1280px, so sánh bố cục và thao tác với e6a2505. Trên cả hai phiên bản, kiểm tra [nhãn](../../DESIGN.md) đậm vừa, không bị cắt hoặc lẫn với mô tả. Từ 48rem giữ bố cục cũ.

Ở /dashboard/courses, Khóa học đứng trước Lộ trình. Chọn loại bằng hai mục gạch chân, dùng Bộ lọc để đổi trạng thái và cách xem trên mobile. Trong /programs/[id], hàng mở được dẫn tới bài tiếp theo hoặc chi tiết khóa, hàng khóa giữ điều kiện mở.

## Checklist QA

- [ ] Thử cả hai loại, đổi bộ lọc rồi hủy, kiểm tra danh sách và lưới. Với lộ trình nhiều giai đoạn, hàng khóa không có liên kết học.

- [ ] **B10** — Mở `MyCoursesView` hoặc `ProgramDetailView` trên mạng chậm; với `MyCoursesView` đổi bộ lọc/từ khóa/trang hoặc rời màn hình, còn với `ProgramDetailView` đổi lộ trình, đổi trạng thái phiên hoặc rời màn hình. Trước đây lần đọc được khởi động qua timer 0 ms. Giờ vòng đời đọc khởi động trực tiếp và dọn yêu cầu đang chạy qua AbortSignal. Kiểm tra trong Network rằng yêu cầu cũ bị hủy và phản hồi trễ không cập nhật màn hình mới.

- [ ] Thử ghim rồi nhân bản trên cùng một hàng khi yêu cầu ghim vẫn đang chờ phản hồi.

- [ ] Lọc khi đang ở trang sau của Khóa học của tôi. Trên chi tiết lộ trình, bấm đăng ký nhanh hai lần rồi trì hoãn lần tải sau gửi. Kiểm tra dữ liệu hiện có vẫn hiển thị và có thể tải lại khi lỗi.

- [ ] **Happy path** — Mở và đăng ký lộ trình nhiều khóa.
- [ ] **Validation** — ID sai và query quá dài.
- [ ] **Mất mạng hoặc timeout** — Timeout đăng ký.
- [ ] **Phân quyền** — Khách chỉ xem và cần signin để ghi.
- [ ] **Thao tác lặp** — Đăng ký lặp.
- [ ] **Dữ liệu cũ hoặc rỗng** — Lộ trình rỗng và enrollment từ trước.
- [ ] **Ca đặc thù** — Kiểm tra hiển thị khóa bắt buộc chưa hoàn thành.

### Ca hồi quy đã chạy trên worktree

- [x] **PASS** · B-011 · Jest admin-courses.e2e-spec.ts bốn POST cùng chương trình, một PENDING.

- [x] **PASS** · B-005 · Jest admin-courses.e2e-spec.ts kiểm lộ trình trộn chính sách, giữ tiến độ và yêu cầu riêng. Playwright mock kiểm thông báo hạn chế và đăng ký khóa PUBLIC mới sau duyệt.

### Chân thẻ dạng lưới

Chọn lưới lộ trình trong /dashboard/courses và kiểm tra liên kết xem lộ trình. Trước đây chân thẻ thư viện và tổ chức có thêm icon đầu và thiếu gạch chân so với danh mục. Kiểm tra [CardFooterAction](../FE_CHECKLIST.md) canh phải, chỉ có mũi tên cuối, gạch chân khi hover và bỏ gạch chân khi rời chuột. Khi giảm chuyển động, mũi tên đứng yên.

## Hồi quy đăng ký chương trình

Đăng ký và duyệt yêu cầu kiểm tài khoản và membership học thuật. Loại khóa ẩn khỏi tự đăng ký, giữ quyền xem chi tiết khóa nội bộ đã được cấp ACTIVE. Nếu không có khóa công khai hợp lệ, cả hai thao tác trả 409, không cấp ENROLLED hay hoàn thành 0/0. Khi mới học một phần, API danh mục vẫn giữ trạng thái yêu cầu chương trình. Xem [FL-03](FL-03-enrollment.md).

- [x] Thiếu membership trả 403. Cấp membership và kiểm B-005, B-011.
- [x] Chương trình rỗng trả 409, yêu cầu cũ vẫn PENDING. Học lại PUBLIC dùng cùng hàng, khóa cần duyệt vẫn phải chờ.
- [ ] Thử mất phản hồi trên cả hai giao diện và kiểm tra không có POST lặp.

## Kết quả kiểm toán FL-04

[Báo cáo và bằng chứng](../FL-04-AUDIT-AND-IMPLEMENTATION-PLAN.md) · [Danh mục](FL-02-catalog.md) · [Ghi danh](FL-03-enrollment.md) · [Bài học](FL-06-lesson.md)

1. Khách mở /programs/[id] của lộ trình PUBLISHED, kể cả loại chỉ phân công. Chỉ trả khóa công khai của default-academic hoặc khóa nội bộ đã cấp ACTIVE cho thành viên học thuật hợp lệ. Hàng khóa và hàng chưa ghi danh không trả nextLessonId. Khóa đã xong từ nơi khác vẫn được tính. Chỉ khóa bắt buộc chưa xong chặn hàng sau khi staged bật.
2. Học viên mở /dashboard/courses. Khóa học đứng trước Lộ trình. Tab khóa chỉ dùng ACTIVE. Tab lộ trình giữ các chương trình đã xuất bản có khóa ACTIVE hiển thị được. Khi chưa có khóa ACTIVE hiển thị được, cần yêu cầu PENDING của chính học viên cho lộ trình, phân công lộ trình áp dụng cho học viên, hoặc yêu cầu lộ trình đã APPROVED của học viên kèm khóa hiển thị được đang chờ duyệt riêng hoặc chỉ phân công. PENDING cấp khóa đơn lẻ không chứng minh tham gia lộ trình. Trạng thái chờ thuộc nhóm chưa bắt đầu khi chưa có hoạt động. Không suy quyền học từ nhãn. SELF_ENROLL có thể chủ động đăng ký theo chính sách. AUTO_ENROLL mới tạo nghĩa vụ bắt buộc.
3. Tính trên thành viên hiện hiển thị. Mục tiêu gồm toàn bộ khóa bắt buộc và hạn mức tự chọn tối đa bằng số khóa tự chọn. Nếu toàn tự chọn và cấu hình 0, mục tiêu là một. Tử số gồm khóa bắt buộc xong cộng số tự chọn xong giới hạn theo hạn mức. Làm tròn phần trăm, rỗng trả 0 và chưa hoàn thành. Trước sửa, toàn tự chọn có thể hoàn thành ngay ở 0%. Hủy mềm giữ lịch sử, chỉ tính lại tiến độ khi ACTIVE.
4. Sửa thứ tự, thêm, bỏ hoặc lưu trữ làm thay đổi thành viên hoặc thứ tự ở lần đọc mới. Giữ ghi danh và chứng chỉ. Quản trị không thể đọc hay nhân bản lộ trình chứa liên kết workspace riêng. Bản sao hợp lệ ở DRAFT và không có lịch sử học.
5. Khi mất phản hồi ghi, tải lại bằng GET, không gửi lại tự động. Lỗi truy vấn khác bộ lọc hiện nút thử lại. Chuyển tài khoản xóa ngay dữ liệu cũ. Thẻ chứng chỉ chỉ hiện trong My Courses khi hoàn thành, có chứng chỉ được duyệt và bật module.

### Hồi quy bổ sung

- [ ] Gửi đăng ký từ hai lộ trình chung khóa, kiểm tra cùng ID, hạn và tiến độ. Hủy mềm rồi đăng ký lại.
- [ ] Đổi tài khoản khi yêu cầu cũ còn chạy, thử mất mạng lúc lọc và sau khi ghi. Kiểm tra thứ tự tab, bộ lọc, hành động thẻ và tràn ngang ở 390, 767, 768 và 1280px.
- [ ] Kiểm tra chỉ tiêu 0 với danh sách rỗng và toàn tự chọn. Đối chiếu trạng thái chờ đúng người, quyền học độc lập khi hàng bị khóa và tiến độ sau khi gỡ khóa bắt buộc.
- [ ] Kiểm tra quản trị với liên kết tổ chức riêng, nhân bản, ghim và thay đổi thứ tự. Đối chiếu kết quả tự động trong báo cáo.

### Rà soát cuối P04-05 và P04-02

- [x] Hai lộ trình dùng chung khóa cần duyệt. Trước sửa, gửi yêu cầu cho khóa làm xuất hiện cả hai. Sau sửa, danh sách và tổng không đổi, kể cả khi người khác yêu cầu lộ trình thứ hai. Duyệt lộ trình thứ nhất cho đúng người thì chỉ lộ trình này hiện chờ. Khi khóa ACTIVE, cả hai xuất hiện như trước.
- [x] Chuyển từ A sang B trong cùng trang khi truy vấn tìm kiếm của A chưa trả về. Playwright xác nhận liên kết A biến mất trước khi B tải xong, yêu cầu A bị hủy và phản hồi muộn không thay thế B.

Yêu cầu cấp khóa chỉ lưu đích khóa. Nếu đăng ký lộ trình mở chỉ sinh yêu cầu cấp khóa, không có phân công hay yêu cầu cấp lộ trình, hệ thống không xác định được lộ trình nguồn. Học viên vẫn xem được trạng thái khóa trên trang chi tiết. Không tạo bản ghi suy đoán hay migration.

## Đối chiếu FL-06 ngày 15/12/2026

Với một khóa bắt buộc không bài có tiến độ cũ 100%, kiểm tra số khóa hoàn thành và tiến độ lộ trình đều bằng 0. Xem [QA bài học](FL-06-lesson.md).

### Đối chiếu [FL-17](FL-17-training-rules.md)

Khi quản trị xuất bản hoặc thay danh sách đang xuất bản, tất cả khóa phải PUBLISHED, kể cả nội bộ. Có thể giao trước DRAFT. Thêm khóa vào gói AUTO_ENROLL hoặc khôi phục gói từ ARCHIVED cần thêm quyền giao và đồng bộ trong giao dịch. Kiểm quota sau sửa tiêu đề, bỏ khóa và khôi phục. Tiến độ chương trình tính lại theo cấu hình live.

[FL-17 · D17-07](FL-17-training-rules.md) · Gói DRAFT chỉ lưu quy tắc. Kiểm khi xuất bản lần đầu mới cấp quyền theo người hiện khớp và khi lưu trữ chỉ dừng nghĩa vụ của gói.
