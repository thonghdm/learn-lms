# Frontend

Giao diện Next.js cho học viên, quản trị viên và workspace đào tạo. Hướng dẫn tổng quan nằm trong [README dự án](../README.md).

## Chạy local

Yêu cầu Node.js 24, pnpm và backend đang chạy.

```powershell
Copy-Item .env.example .env.local
pnpm install
pnpm dev
```

Giữ lại `.env.local` nếu đã có cấu hình. Đặt `NEXTAUTH_SECRET` riêng. `NEXT_PUBLIC_SUPPORT_EMAIL` là địa chỉ liên hệ công khai tùy chọn; để trống thì form liên hệ không gửi thư.

Ứng dụng mặc định chạy tại http://localhost:3000.

## Kiểm tra

```powershell
pnpm lint
pnpm build
```

## Ảnh minh họa

Script `pnpm screenshots:readme demo.learner` tạo ảnh từ dữ liệu tài khoản đã tồn tại. Chỉ dùng tài khoản demo và xem lại tên, email, chứng chỉ trong ảnh trước khi chia sẻ. Thư mục ảnh sinh ra và các file session được loại khỏi Git.

Giấy phép của source nằm tại [LICENSE](../LICENSE).

Tại thư mục gốc, chạy `pnpm dev` để khởi động cả hai ứng dụng; dùng `pnpm dev:be` hoặc `pnpm dev:fe` để chạy riêng.
