---
name: seed-and-fixtures
description: Dùng khi cần dữ liệu mẫu để chạy thử, kiểm thử hoặc rà soát Trung tâm nhóm. Cách chạy seed trên schema tạm và so với file đáp án.
---
# Quy tắc
- Seed chỉ chạy trên DB/schema tạm (tên chứa demo, seed, test hoặc tmp), cần cờ
  `--confirm-demo`, từ chối khi NODE_ENV=production.
- Dữ liệu seed có dấu nhận biết (email @seed.test, code SEED-); chạy lại thì xóa
  sạch rồi tạo lại; PRNG có seed cố định nên kết quả lặp lại.
- File đáp án (`seed-team-center-demo.expected.json`) tính độc lập từ dữ liệu trong bộ nhớ, KHÔNG query
  ngược DB và KHÔNG gọi chính service báo cáo, nếu không test chỉ so code với
  chính nó.
- Test so KPI báo cáo với `seed-team-center-demo.expected.json`. Mọi chỗ lệch là bug cần điều tra.
- Chạy seed hai lần liên tiếp: lần hai không lỗi và `seed-team-center-demo.expected.json` giống hệt.
- Số của manager quản hai đơn vị lồng nhau phải bằng số của đơn vị cha, không
  được đếm đôi.
- Đường dẫn script: `backend/scripts/seed-team-center-demo.ts`. Trong `backend/`,
  chạy `pnpm exec ts-node scripts/seed-team-center-demo.ts --confirm-demo`.
- Fixture: `backend/scripts/fixtures/seed-team-center-demo.expected.json`.
