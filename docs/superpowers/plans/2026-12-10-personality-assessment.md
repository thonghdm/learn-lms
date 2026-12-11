# Personality Assessment Implementation Plan

**Goal** · Triển khai khảo sát MBTI tự nguyện, có phiên bản, lịch sử riêng tư và báo cáo tổng hợp.

**Architecture** · NestJS module riêng, dữ liệu PostgreSQL và UI tích hợp admin/profile. Prisma giữ snapshot và ràng buộc cạnh tranh. RBAC cấp quyền thao tác, OrgUnit giới hạn báo cáo.

**Tech Stack** · NestJS, Prisma 6, PostgreSQL, Next.js, Jest, Playwright.

**Spec** · `docs/superpowers/specs/2026-12-10-personality-assessment-design.md`

## Ràng buộc và ca trọng điểm

Academic, VI/EN/ZH-TW, 28 câu, mỗi trục 7 câu chia 3/4, điểm nguyên −3…+3, tối thiểu 10 người. Tài khoản cũ giữ dữ liệu tự khai. Kiểm đồng thời save/submit, snapshot khi ngân hàng thay đổi, đăng nhập khi API lỗi, thu hồi chia sẻ và triệt tiêu tổng của nhóm ẩn.

### 1. Migration và scoring

- [x] `backend/src/personality/scoring.spec.ts` kiểm toàn bộ 16 mã, X, đảo chiều, −21/+21, trung lập, bản dịch thiếu, sai phân bổ và điểm ngoài phạm vi. Chạy `pnpm --filter lets-learn test scoring.spec --runInBand`, ban đầu báo thiếu scoring.
- [x] `backend/prisma/schema.prisma` và migration `20261210120000_personality_assessment` thêm question, assessment, version, item snapshot, attempt, answer, result, preference và settings. Thêm unique một attempt mở, điểm hợp lệ, item thuộc phiên bản, con trỏ mặc định. Lưu mốc rollout một lần. Chạy migrate deploy trên hai schema cô lập, một rỗng và một có dữ liệu. Commit riêng schema/migration `4ab8545`.
- [x] `backend/src/personality/scoring.ts` xuất `scorePersonality(items, answers)`, `validatePersonalityItems(items)`, hỗ trợ scoring version 1.
- [x] `backend/scripts/seed-personality.cjs` và fixture `backend/scripts/personality-questions.cjs` tạo Q01…Q28 và draft. Chạy seed hai lần, đối chiếu 28 câu và một bản nháp.

### 2. API quản trị

- [ ] `backend/src/personality/admin-personality.controller.ts`, `personality-catalog.service.ts`, `personality.dto.ts`, `personality.module.ts` và `backend/src/app.module.ts` cung cấp questions list/create/patch/duplicate/archive và assessments/version draft/clone/validate/publish/archive dưới `/admin/personality`. Chỉ sách câu hỏi hoạt động được đưa vào bản mới, publish snapshot và khóa phiên bản. Reuse AuditLog metadata.
- [ ] `backend/src/rbac/rbac.constants.ts`, `frontend/types/admin-org-rbac.ts` và `frontend/lib/admin-role-permissions.ts` thêm action publish cùng bốn nhóm quyền đã duyệt. Kiểm 403 khi chỉ có update và 409 khi sửa phiên bản đã publish trong `backend/test/personality.e2e-spec.ts`.
- [ ] `GET/PATCH /admin/personality/settings` dùng settings service và transaction khi archive/đổi con trỏ; kiểm chỉ PUBLISHED hoạt động được chọn.

### 3. API learner và onboarding

- [ ] `backend/src/personality/personality.controller.ts` và `personality-attempt.service.ts` cung cấp overview, POST attempts, GET attempts/:id, PUT attempts/:id/answers/:itemId, POST attempts/:id/submit, history và GET results/:id. E2E kiểm ownership 404, 0 được lưu, item sai phiên bản, thiếu câu 422 và nộp đồng thời trả cùng ID.
- [ ] `backend/src/personality/personality-preferences.service.ts`, `backend/src/auth/auth.service.ts` và controller learner thêm onboarding, consent, xóa dữ liệu, cooldown/retention. E2E kiểm login lỗi module vẫn trả JWT, rollout, defer, decline, hai thiết bị, phiên bản mới giữ attempt cũ và thu hồi consent.

### 4. Bốn màn quản trị

- [ ] `frontend/app/admin/personality/{questions,assessments,reports,settings}/page.tsx`, `frontend/app/admin/layout.tsx`, `frontend/components/admin/AdminSubNav.tsx` tích hợp quyền theo từng trang. Dùng bảng, phân trang, modal, multi-lang input và picker có sẵn. Kiểm CRUD, validation publish và các trạng thái tải/rỗng/lỗi.

### 5. Giao diện learner và kết quả

- [ ] `frontend/app/personality/page.tsx`, `frontend/app/personality/results/[id]/page.tsx`, `frontend/app/profile/profile-personality.tsx`, `frontend/app/profile/page.tsx` và `frontend/components/auth/personality-invitation.tsx` tương ứng màn làm bài, kết quả, hồ sơ và lời mời. Dùng radio native, đồng bộ mỗi câu có xác nhận, retry online, giữ callback đăng nhập và đọc lịch sử phân trang. Bổ sung keys vào types và ba locale hiện có, đủ 16 mô tả. Playwright trong `frontend/tests/personality.spec.ts` kiểm 360/768/1024/1440px, bàn phím, mất mạng, reload, lỗi API, hồ sơ và không ghi đè MBTI cũ.

### 6. Báo cáo, lưu trữ và nghiệm thu

- [ ] `backend/src/personality/personality-report.service.ts` tái sử dụng TeamScopeService, phân hoạch cố định theo tháng, nhánh aggregate/suppressed và không cache dữ liệu riêng. E2E kiểm 9/10 thành viên, ô nhỏ, tổng/phần trăm không xuất hiện, toàn công ty với khu vực không công bố đồng thời, scope ngoài quyền và consent thu hồi.
- [ ] Nối retention với tác vụ nền hiện có, kiểm xóa đúng chủ sở hữu/hạn, giữ snapshot. Hoàn thiện hướng dẫn admin/learner và danh sách route/quyền trong `docs/personality-assessment.md`.
- [ ] Dùng Node 24 ≥24.9 và ghi phiên bản pnpm. Chạy backend build/tsc, frontend lint/tsc/build và tất cả suite mục tiêu. Chạy live PostgreSQL trên schema cô lập ở port khác 5432. Ghi từng kết quả thực chạy.
