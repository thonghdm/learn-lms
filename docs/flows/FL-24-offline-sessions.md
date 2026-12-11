# FL-24 — Lập buổi và đăng ký học offline

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**Màn hình** [S-31](../PROJECT_OVERVIEW.md#s-31), [S-10](../PROJECT_OVERVIEW.md#s-10). **Phát hiện** —.

## Điều kiện và kết quả

- **Đầu vào** Khóa offline hợp lệ, sinh viên/nhân sự đủ điều kiện.
- **Đầu ra** Buổi học, roster và trạng thái đăng ký đồng bộ.

```mermaid
flowchart TD
  A["Bắt đầu"] --> B["Kiểm tra điều kiện"]
  B --> C{"Điều kiện phù hợp?"}
  C -->|Có| D["Thực hiện các bước ghi bên dưới"]
  S1["Lấy lựa chọn phân công và quản lý buổi"]
  S2["Tạo buổi theo lịch và khóa"]
  S3["Đăng ký seat và cập nhật roster"]
  S4["Xử lý hủy theo trạng thái hiện tại"]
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
| 1 | Lấy lựa chọn phân công và quản lý buổi | Lỗi scope/cấu hình hoặc danh sách user rỗng. | `backend/src/attendance/offline-sessions.service.ts:40` |
| 2 | Tạo buổi theo lịch và khóa | Kiểm giờ kết thúc và khóa offline. | `backend/src/attendance/offline-sessions.service.ts:197` |
| 3 | Đăng ký seat và cập nhật roster | Kiểm capacity và đăng ký cạnh tranh. | `backend/src/attendance/offline-sessions.service.ts:282` |
| 4 | Xử lý hủy theo trạng thái hiện tại | Kiểm đã bắt đầu hoặc hủy lặp. | `backend/src/attendance/offline-sessions.service.ts:334` |

**Dữ liệu biên** Hết chỗ, trùng enrollment, lịch qua ngày, thứ tự đổi.

## Trạng thái tải ở màn học viên

Học viên đã đăng nhập mở danh sách buổi trực tiếp từ khóa học. Nút đăng ký hoặc hủy báo đang xử lý theo buổi. Khi tải lại sau thao tác, danh sách hiện tại vẫn hiển thị cùng chỉ báo cập nhật.

## Trạng thái tải ở màn hình quản trị

Polling giữ danh sách khi làm mới hoặc lỗi nền. Bản xem trước bảng điểm danh hủy tải chữ ký khi đóng và báo tiến độ theo số ảnh đã xử lý. [Trạng thái tải và lỗi dùng chung ở frontend](../PROJECT_OVERVIEW.md#trạng-thái-tải-và-lỗi-dùng-chung-ở-frontend).

## Checklist QA

- [ ] **B9** — Mở `OfflineSessionsTab` trong builder, ẩn tab hoặc cho lần poll thất bại. Giờ chu kỳ 30 giây tạm dừng ở tab ẩn và dữ liệu cũ còn khi tải lại hoặc lỗi nền. Kiểm tra Network và các hàng đã tải trong cả hai trường hợp.

- [ ] Mô phỏng lỗi polling khi đang xem danh sách rồi đóng bản xem trước khi chữ ký còn tải.

- [ ] Trì hoãn đăng ký một buổi, bấm hai lần vào cùng nút và kiểm tra buổi khác có thể thao tác trước lần tải lại. Kiểm tra danh sách không bị thay bằng khung chờ sau khi gửi.

- [ ] Mở danh sách buổi học trực tiếp trong trình chỉnh sửa khóa. Kiểm tra tải lại theo chu kỳ 30 giây khi tab hiển thị và tạm dừng khi tab bị ẩn.

- [ ] **Happy path** — Tạo buổi, gán proctor rồi học viên đăng ký/hủy.
- [ ] **Validation** — Ngày sai/rỗng/quá dài và capacity.
- [ ] **Mất mạng hoặc timeout** — Timeout khi giữ chỗ.
- [ ] **Phân quyền** — Learner ngoài scope hoặc actor thiếu quyền.
- [ ] **Thao tác lặp** — Hai learner tranh chỗ cuối.
- [ ] **Dữ liệu cũ hoặc rỗng** — Không có buổi hoặc buổi cũ đóng.
- [ ] **Ca đặc thù** — Kiểm lịch timezone và roster admin.
