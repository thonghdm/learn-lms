# Backend

API NestJS cho quản lý khóa học, tài khoản và đào tạo theo tổ chức. Database dùng Prisma với PostgreSQL.

Hướng dẫn đầy đủ nằm trong [README dự án](../README.md).

## Chạy local

Yêu cầu Node.js 24 và pnpm. Tạo `.env` từ `.env.example` nếu chưa có, sau đó đặt secret riêng.

```powershell
pnpm install
pnpm exec prisma generate
pnpm start:dev
```

Mặc định cờ `AUTO_MIGRATE=true` sẽ tự chạy `prisma migrate deploy` mỗi khi backend khởi động (kể cả khi chạy trực tiếp `node dist/main` trong Docker/CI-CD). Đặt `AUTO_MIGRATE=false` nếu muốn tắt và chạy thủ công bằng `pnpm run db:migrate`.

API mặc định: http://localhost:3001. Swagger: http://localhost:3001/api.

## Kiểm tra

```powershell
pnpm test --runInBand
pnpm test:e2e --runInBand --watchman=false
pnpm build
```

Kiểm thử E2E sử dụng schema tạm trên PostgreSQL (`TEST_DATABASE_URL` hoặc `DATABASE_URL`) và tự động dọn dẹp sau khi chạy. Không commit `.env`, database, khóa bí mật hoặc dữ liệu xuất của người dùng.

## Tiện ích

- `pnpm admin:create`: tạo quản trị viên từ các biến `ADMIN_EMAIL`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`.
- `pnpm seed:sample demo.learner`: nạp dữ liệu minh họa cho tài khoản đã tồn tại.
- `pnpm preview:organizations`: chạy workspace tạm với các tài khoản `demo.*` và email `@example.test`; chỉ phục vụ preview local.

Giấy phép của source nằm tại [LICENSE](../LICENSE).

Tại thư mục gốc, chạy `pnpm dev` để khởi động cả hai ứng dụng; dùng `pnpm dev:be` hoặc `pnpm dev:fe` để chạy riêng.
