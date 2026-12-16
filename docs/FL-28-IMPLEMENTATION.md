# FL-28 — Support navigation and contact
Repository: https://github.com/thonghdm/learn-lms
Dedicated branch: fix/fl-28-support-contact
Screens: S-01 through S-06 (resolve their exact current routes from PROJECT_OVERVIEW.md).
Related bug: B-018.
Status: Xem Phase 8 và biên bản cuối tài liệu.

## Execution prompt for Antigravity

Audit the current FL-28 implementation, reproduce confirmed defects, apply minimal fixes, run regression tests, update this plan and relevant source documentation, then commit and push the dedicated branch. Follow the existing project conventions. Return a Vietnamese handoff.

Keep this plan at docs/FL-28-IMPLEMENTATION.md, following the FL-25 convention. Preserve the original 18 acceptance criteria below. Do not substitute narrower passing criteria for unverified ones.

FL-28 is a public support/navigation flow. Contact is a client-side email draft through mailto. Preserve the existing functionality; never send email automatically, add a contact submission API, or create a new support-ticket system. Do not redesign the site.

## Phase 1 — Baseline, source and skills

- [x] Inspect working tree, remote branches, existing FL-28 PRs and relevant dependencies. Last reported FL-25 commit was e72f425a6a39c1c6e83898d8eb8f3c0ac3550bd8; last reported FL-27 commit was a6f56ad85fec4242c11c51d0fb8e971b56922dc7, with follow-up verification pending. Verify current remote state. Select the appropriate reviewed baseline, record the SHA and any stacked dependency. Do not silently include unresolved FL-27 work or implement FL-26, and do not merge unrelated branches.
- [x] Create or safely resume fix/fl-28-support-contact. Preserve local changes. Never force-push or modify main.
- [ ] Read applicable AGENTS.md instructions, the complete docs/PROJECT_OVERVIEW.md, PRODUCT.md, DESIGN.md, README.md, BUGS.md (B-018), current FL-28, related FL-19 locale/settings rules and the Phase 2.5 design notes. Read all tracked application source before evaluating, excluding generated dependencies, binary assets and build artifacts; trace FL-28 and shared layouts in depth. State actual review coverage.
- [ ] Locate the real .agents/skills entries and skills-lock.json. Load applicable skills, including lms-business-rules, diagnosing-bugs, tdd, permission-and-leak-audit, code-review, verification-before-completion, and the project's actual frontend/UI/mobile/accessibility instructions when available. Use brainstorming only for ambiguous product decisions. Record real names and paths. Do not invent skills or claim missing instructions were loaded.
- [x] Check runtime pin and commands from .nvmrc, packageManager and package scripts. Expected historical baseline: Node 24, pnpm 10.28.2. Use existing Playwright infrastructure.

## Phase 2 — Map routes, public settings and shared layout

- [x] Resolve current screen-to-route mapping S-01 through S-06 from PROJECT_OVERVIEW.md. Inventory header, mobile menu, public navigation, home registration CTA, legal pages, FAQ and contact links. Include catalog, sign-in, representative admin page and certificate print page for shared footer regression.
- [ ] Read full implementations of frontend/app/help/page.tsx, frontend/app/help/help-content.tsx, frontend/app/contact/contact-form.tsx, the actual contact page, root/nested layouts, footer, navigation components, locale provider, dictionaries, site settings readers/BFF and related public access/auth guard behavior. Discover actual paths and contract for supportEmail.
- [ ] Map route/data behavior for guest, authenticated learner and authorized admin, including direct links, refreshing, back navigation, FAQ anchor and resolved settings. Public help and contact must stay reachable by direct URL even where the current footer contains no navigation columns.
- [x] Record the current contract for missing, invalid, delayed or stale support settings. Respect public/private configuration boundaries and keep secrets out of client responses.
- [ ] For each finding document classification, severity, exact path/lines, reproduction, expected vs actual behavior, cause, minimum justified fix and regression. Use CONFIRMED DEFECT, VERIFIED CORRECT, POTENTIAL RISK, BUSINESS DECISION REQUIRED or UNVERIFIED. Do not treat missing evidence as a defect.

## Phase 3 — Public navigation and page states

- [x] Verify direct navigation and reload for /help, /contact and the actual public/legal pages for guest and authenticated user. Confirm no unexpected sign-in redirect or permission bypass into protected routes.
- [ ] Verify /help#faq on a fresh navigation and in-page anchor click; relevant content scrolls into view and is usable on mobile, including sticky header offsets if applicable. Verify topic/contact links, mobile navigation and back navigation against actual information architecture.
- [ ] Preserve home registration CTA for eligible guests, hide the final registration invitation for authenticated users. Do not change protected-page authorization or legal content.
- [ ] Exercise delayed or failed route/settings retrieval using controlled network conditions. Show the project's existing appropriate loading/error/retry states and avoid misleading success or blank UI. Do not invent backend dependencies for static pages.
- [ ] Confirm public support routes still work within their intended capabilities when SMTP or email-client functionality is unavailable. Use existing patterns; no server email sending.

## Phase 4 — FAQ search and locale (B-018)

- [ ] Verify actual search fields and behavior (question, answer, topic as applicable). Test empty, whitespace-only, meaningful term, no match, clear/reset, Unicode Vietnamese and Traditional Chinese, English case behavior and safe punctuation. Preserve designed match semantics; do not silently change accent-insensitive or fuzzy search policy if undocumented.
- [x] Verify results, empty state and controls are localized, consistent after clearing or changing language, and keyboard operable. Prevent stale locale content and hydration warnings if reproduced. Do not render untrusted input as raw HTML.
- [x] Verify B-018 with all three supported locales (vi, zh-TW, en), including client-side locale switching, repeated switches, reload according to existing persistence policy and navigation between public routes. Assert html[lang] matches actual active locale after the locale is applied. Check initial render behavior according to the current locale architecture; do not invent a new SSR or browser preference policy.
- [ ] Check labels, FAQ text, topic names, form validation, errors, empty states, drafts, and copyright against the existing dictionaries and DESIGN.md; distinguish intentional brand or legal text from missing translations. Use existing locale selection mechanisms.

## Phase 5 — Contact form, mailto and privacy

- [x] Trace supportEmail from public settings to contact UI and the generated destination. Test missing, empty, whitespace-only, invalid/malformed, and configured addresses. No usable mailto link or submit action may be generated without a valid configured destination under existing policy. Do not hardcode a real recipient or expose private config. Do not add new recipient-routing policies.
- [x] Verify required fields, whitespace-only fields, invalid email if present, maximum lengths based on the existing form contract, and boundary values. Do not invent arbitrary limits unless they are necessary and justified; document them. Keep validation accessible and localized.
- [x] Inspect the exact mailto composition. Verify the configured recipient, localized subject and draft body faithfully round-trip Unicode, spaces, punctuation, ampersands, hashes, plus signs, percent signs and newlines. Reject injected subject/body/cc/bcc parameters in configured recipient or header-bound values; correctly encode legitimate draft content. Assert the parsed target and decoded values, not just a prefix.
- [ ] Verify a successful user activation hands off a draft to the local mail client. Test pointer and keyboard form submit, repeated clicks, and invalid submission. Prevent duplicate handoff if a real double-submit defect is shown. Do not claim delivery or show a sent confirmation when the application only opens a draft.
- [ ] Simulate an absent or blocked default mail handler and a navigation failure where browser automation allows it. Verify the page remains usable and provides honest existing instructions or a minimal fallback when needed by the documented contract. Preserve draft fields where appropriate, keep a visible configured address or existing copy path. Do not claim reliable universal detection of installed mail handlers. Record browser vs physical OS limitations.
- [x] Intercept or inspect the generated mailto URI using test-safe fixtures. Never open an external email account or send real email. Confirm form values are not submitted to a backend, third-party analytics, or logs by this flow. Do not introduce SMTP, a server endpoint or a ticket system.

## Phase 6 — Phase 2.5 mobile/desktop and shared footer

- [x] Read DESIGN.md and compare documented Phase 2.5 breakpoint behavior with e6a2505 where that reference is available. Use read-only inspection or isolated checkout of the reference, without overwriting working changes. Record if it cannot be obtained; use current documented requirements as the acceptance baseline. Preserve desktop layout at and above 48rem.
- [ ] Test 390px and 767px mobile, 768px boundary, and 1280px desktop in vi/en/zh-TW. Include another narrow viewport if required by actual design constraints. Use realistic viewport heights; assert horizontal overflow, legible label wrapping, controls, menu access and layout integrity. Mobile changes must not regress desktop.
- [x] Verify shared footer on home, catalog, sign-in, help, contact, legal public pages and a representative authorized admin page across locales. The intended footer contains one centered copyright line (© 2026 Let's Learn. All rights reserved. according to supplied flow and existing locale policy); do not restore Platform/Resources/Legal link columns. Respect intended year/branding behavior if actual project documents differ, and report the discrepancy before changing it.
- [x] Verify root flex layout places footer near bottom for short pages, without fixed/overlapping footer, redundant vertical scroll or double padding when content fits. Long content must scroll naturally. Account for mobile navigation/safe area where present. Do not hide overflow to conceal layout defects.
- [x] Emulate print media on the actual certificate print route. Verify footer is hidden (print:hidden or equivalent), while intended certificate content remains visible. Preserve legal content and certificate appearance.
- [ ] Preserve white/brand design context and existing themes. Test actual supported themes when they affect this flow; avoid redesign or new styles for unrelated components.

## Phase 7 — Reproducible regression verification

- [x] Reuse or extend existing Playwright suites, otherwise add a tracked frontend/tests/fl28-support-contact.spec.ts following actual repo conventions.
- [x] Build a reproducible guest/authenticated fixture and test-safe public settings with missing and valid supportEmail, three locales and representative viewports. Separate mocked BFF/auth coverage from live integration. Avoid dependence on developer local secrets or OS mail programs.
- [ ] Execute targeted browser tests for direct public routes, FAQ search and anchor, locale switching/html lang, contact validation/URI encoding and no-email configuration, error/timeout behavior, duplicate handoff, footer, short layout and print.
- [ ] Use full locale/breakpoint coverage for relevant layout assertions while keeping behavioral tests focused. Check accessibility basics (labels, focus order, keyboard, accessible validation and no clipping).
- [x] Run existing B-018/FL-19 locale and relevant public/auth/layout/certificate regression tests when affected. Run frontend TypeScript, targeted lint on changed files, and frontend production build. Backend tests only when backend behavior or shared contracts change. Do not repair unrelated pre-existing lint failures; document baseline.
- [ ] Record exact commands, test count, exit code, browser/data/auth mode, changed files, baseline failures, manual or OS-level limitations. Do not require live SMTP or actual mail sending. Never mark unexecuted tests PASS.

## Phase 8 — Original acceptance criteria

| AC | Acceptance criterion | Status | Bằng chứng và giới hạn |
|---|---|---|---|
| 01 | Baseline, dedicated branch, source coverage and actual skills documented | PARTIAL | git log origin/main..HEAD, kiểm kê nguồn và skill bên dưới. Chưa đọc thủ công toàn bộ. |
| 02 | /help and /contact direct/reload navigation works for guest and authenticated users without authorization regressions | PASS | app/admin/layout.tsx:63–75, navigation guest/student. Mock phiên và chuyển hướng khách. |
| 03 | FAQ anchor, topic/support links and mobile navigation work according to current design | PASS | app/help/desktop-help.tsx:40–85, mobile-help-content.tsx:11–36. layout and FAQ, navigation. Chủ đề tĩnh. |
| 04 | FAQ search matches documented content, handles Unicode, no results, blank and clear/reset | PASS | app/help/help-content.tsx:10–94, layout and FAQ. Sáu mục, tìm cả câu trả lời. |
| 05 | Three locales, translations and B-018 html lang sync/persistence verified | PASS | lib/site-settings-context.tsx:50, navigation, FL-19 B-018:478–489. Sau hydration. |
| 06 | Configured supportEmail is sourced from public settings; missing/blank/invalid config creates no usable mailto | PASS | lib/site-config.ts:1–18, recipient configuration và draft. Thiếu/trống kiểm tra hàm, cấu hình sai kiểm tra browser. |
| 07 | Required/invalid/whitespace/overlong contact input handled according to existing validation contract | PASS | app/contact/contact-form.tsx:24–34, draft và dark mode. 9/10 ký tự và chuỗi dài, không có trần. |
| 08 | Mailto destination, localized subject/body and Unicode/reserved-character URI encoding verified | PASS | contact-form.tsx:81–92, draft vi/zh-TW/en. Subject do người dùng nhập, nhãn body theo locale. |
| 09 | Header/recipient parameter injection prevented, private configuration and user data not sent or logged by the contact flow | PASS | site-config.ts:1–18, contact-form.tsx:81–106. recipient configuration, draft, dark mode. Theo dõi request và console bằng marker. |
| 10 | Single user activation, keyboard, repeated submission and no misleading send-success state verified; no actual email sent | PASS | contact-form.tsx:92–106,235–249. draft Enter và dblclick. URI bị chặn. |
| 11 | Missing/default mail handler and route/settings failure conditions handled honestly with documented OS limitations | PARTIAL | contact-form.tsx:235–249, draft và navigation. Chặn click, lỗi settings trễ. Chưa thử sự cố route toàn trang hoặc OS. |
| 12 | Guest/authenticated home registration CTA and public/legal content preserved | PASS | app/mobile-cta.tsx:7–10, navigation. Không đổi file pháp lý. |
| 13 | Phase 2.5 mobile/desktop breakpoint behavior at 390/767/768/1280 and three locales verified | PASS | components/layout/mobile-layout.tsx:5–25, layout and FAQ 12 tổ hợp. So nguồn e6a2505. |
| 14 | Exactly one intended centered copyright footer across public, sign-in and representative admin layouts | PASS | components/layout/footer.tsx:5–12, layout and FAQ, short sign-in. Admin mock có trường site name. |
| 15 | Short pages have no redundant scroll, long content scrolls naturally, certificate footer hidden in print | PASS | app/layout.tsx:51–65, short sign-in, layout and FAQ, tests/fl10-certificates.spec.ts:162–170 print media. |
| 16 | Accessible labels, keyboard/focus, localized validation/loading/empty/error states and no clipping or overflow | PARTIAL | contact-form.tsx:108–249, layout and FAQ, draft, dark mode. Chưa kiểm chứng mọi nhãn, thứ tự Tab và trạng thái lỗi toàn trang. |
| 17 | Durable Playwright, affected B-018/FL-19 regression, build/typecheck/targeted lint and documentation evidence | PASS | tests/fl28-support-contact.spec.ts, FL-19, FL-10, lệnh và kết quả bên dưới. |
| 18 | Dedicated branch committed and pushed with verified remote SHA, no merge | PASS | git ls-remote origin refs/heads/fix/fl-28-support-contact trùng HEAD c5260b7bcffe96e32ca52f571a41a52dafe6c87c. Commit tài liệu ghi AC18 được đối chiếu riêng trong bàn giao. |
Replace PENDING only with PASS, FAIL, PARTIAL or UNVERIFIED, and add source refs, test name, executed result and limitation for each. Preserve all criteria. A composite criterion stays PARTIAL if a required part is unverified. If physical mail-handler interaction cannot be automated, accurately distinguish intercepted browser handoff tests from an OS-level end-to-end claim.

## Phase 9 — Documentation and handoff

- [x] Update actual FL-28 flow file, PROJECT_OVERVIEW.md, this plan and BUGS.md only where verified behavior warrants it. Keep the B-018 contract and Phase 2.5 design unchanged unless justified. Mark checklist items only after verification.
- [x] Review complete diff, exclude secrets, generated artifacts, local config, unrelated styling, migrations and backend changes that lack justification. Commit justified changes on fix/fl-28-support-contact. Push to origin and verify final remote SHA. Do not merge or force-push.
- [ ] Final Vietnamese report: executive summary, baseline and dependency, actual skills and scope, source paths and confirmed findings, before/after behavior, B-018 proof, FAQ and mailto validation, public authorization, footer/breakpoint/print results, all 18 acceptance rows, commands, limitations, changed files and final remote SHA. Record AC18 after successful push. Use READY FOR REVIEW, NEEDS CHANGES or BLOCKED. Do not claim independent approval, actual email delivery, or complete platform coverage without evidence.

## Biên bản FL-28

[Tổng quan](PROJECT_OVERVIEW.md) · [Luồng và checklist](flows/FL-28-support.md) · [B-018](BUGS.md#b-018)

### Baseline và phạm vi

- Worktree riêng từ origin/fix/fl-19-site-config tại 9953c3c03292e04fee97471d396120c8f17e8377 để dùng đúng SiteSettingsProvider và suite FL-19. Nhánh này có 7 commit FL-17 đến FL-19 ngoài origin/main 71ab8eba11848d09585d9a3f276f4c818d05bce2. Review diff từ FL-19. Không đưa FL-25, FL-26, FL-27 hay thay đổi cục bộ vào nhánh. Không thấy PR qua gh pr list --head fix/fl-28-support-contact --state all. Không xác nhận phê duyệt độc lập.
- Node v24.24.0 khớp .nvmrc 24, pnpm 10.28.2. Quét toàn văn tự động 961 tệp tracked TS/TSX/JS/JSX/CSS/Prisma/Markdown/JSON, bao gồm tài liệu sản phẩm, thiết kế và tổng quan. Đọc sâu theo phạm vi dưới đây, chưa đọc thủ công từng dòng toàn ứng dụng. Không tính dữ liệu giao diện trình duyệt sau Phase 9 vào tài liệu gốc.
- Skill đã nạp từ .agents/skills/<tên>/SKILL.md gồm lms-business-rules, diagnosing-bugs, tdd, permission-and-leak-audit, code-review, impeccable. Từ C:/Users/Hoang/.agents/skills/<tên>/SKILL.md gồm verification-before-completion, frontend-design, web-design-guidelines. Đối chiếu thêm DESIGN.md và Phase 2.5 trong luồng. Không thay đổi quyền backend, luật LMS hay schema.
- S-01 đến S-06 lần lượt là /, /about, /help, /contact, /privacy, /terms. Thêm /courses, /auth/signin, /admin/settings, /courses/c-1/certificate. Bố cục dùng frontend/components/layout/mobile-layout.tsx:5–25. So sánh nguồn bằng git diff e6a2505 9953c3c -- frontend/app/help frontend/app/contact, giữ lưới desktop và ngưỡng 48rem. Không so ảnh từng pixel.

### Kết quả điều tra

Các đường dẫn mã dưới đây tương đối với frontend/. Dòng trước sửa tính tại 9953c3c.

- CONFIRMED DEFECT · High khi cấu hình bị sửa sai. lib/site-config.ts:2 chỉ trim. Đặt QA address kèm ?bcc=... từng giữ nguyên chuỗi trong app/contact/contact-form.tsx:69 và mobile-contact-form.tsx:88. Test recipient configuration đỏ trước sửa. lib/site-config.ts:1–18 kiểm tra một địa chỉ ASCII với local part thông dụng và domain nhiều nhãn, từ chối dấu phân tách, escape và ký tự điều khiển. Địa chỉ quốc tế, quoted local part và một số ký tự RFC hiếm không được hỗ trợ. Không có BFF cấp địa chỉ, không đổi hợp đồng settings. Khi tải settings chậm hoặc lỗi, địa chỉ vẫn phụ thuộc bản build.
- CONFIRMED DEFECT · Medium. Chọn vi hoặc zh-TW ở 768px. app/help/page.tsx:23–161, app/help/help-content.tsx:25–77 và app/contact/contact-form.tsx:16–159 từng giữ nội dung Anh. Dùng chung app/help/help-content.tsx:10–94, app/contact/contact-form.tsx:24–249, desktop-help và desktop-contact với lib/i18n/locales/{vi,zh-TW,en}.ts. Metadata giữ nguyên. Lỗi form lưu theo khóa. Không thay thuật toán tìm hoặc chính sách locale.
- CONFIRMED DEFECT · Medium. Nhấp đúp với zh-TW 390px trong lượt kiểm thử trung gian thu được hai URI, lần hai chỉ có người nhận. Thông báo trên form đẩy liên kết dự phòng vào vùng nhấp. app/contact/contact-form.tsx:92–106,235–249 chặn URI trùng trong 750ms, đặt hướng dẫn dưới nút và cho chọn địa chỉ. Không báo gửi thành công.
- CONFIRMED DEFECT · Low, chỉ test. tests/fl19-site-settings.spec.ts:660–678 khớp cả toast tạo bài và tên bài. Dùng exact cho hai tên để tránh strict mode violation, giữ assertion nghiệp vụ.
- VERIFIED CORRECT qua mã. app/mobile-cta.tsx:7–10 ẩn CTA khi đang tải hoặc có user. app/layout.tsx:51–65 và components/layout/footer.tsx:5–12 giữ footer duy nhất. lib/site-settings-context.tsx:50 đặt lang sau hydration. app/admin/layout.tsx:63–75 chuyển khách về đăng nhập. Không sửa nội dung pháp lý.
- POTENTIAL RISK. Mail client có thể giới hạn độ dài URI. Không có maxlength ban đầu, không thêm giới hạn tùy ý. BUSINESS DECISION REQUIRED nếu cần hỗ trợ địa chỉ quốc tế hoặc ấn định trần URI. UNVERIFIED với ứng dụng mail thật, xác thực thật, SMTP, thiết bị vật lý và sự cố mạng toàn trang.

### Tái hiện

Từ root chạy pnpm install --frozen-lockfile --offline. PowerShell, mỗi cấu hình chạy từ root trong shell riêng. Playwright khởi động Next trên loopback, sinh khóa tạm, mock auth/BFF, chặn click mailto trước điều hướng. Không dùng tài khoản hay địa chỉ nhận thật.

```powershell
$env:NEXT_BUILD_DIR='.next-empty'
$env:NEXT_PUBLIC_SUPPORT_EMAIL='invalid?bcc=qa@example.test'
pnpm --filter lets-learn-web-frontend build
$env:FL28_EMPTY='1'
$env:LMS_TEST_WEB_URL='http://127.0.0.1:3188'
Set-Location frontend
pnpm exec playwright test -c playwright.fl28.config.ts --reporter=line --workers=3 -g 'draft |recipient configuration'
```

```powershell
$env:NEXT_PUBLIC_SUPPORT_EMAIL='qa+support@example.test'
pnpm --filter lets-learn-web-frontend build
$env:LMS_TEST_WEB_URL='http://127.0.0.1:3188'
Set-Location frontend
pnpm exec playwright test -c playwright.fl28.config.ts --reporter=line --workers=3 --fully-parallel
pnpm exec tsc --noEmit
pnpm exec eslint app/contact/*.tsx app/help/*.tsx lib/site-config.ts lib/i18n/types.ts lib/i18n/locales/en.ts lib/i18n/locales/vi.ts lib/i18n/locales/zh-TW.ts playwright.fl28.config.ts tests/fl28-support-contact.spec.ts tests/fl10-certificates.spec.ts tests/fl19-site-settings.spec.ts
```

Kết quả Chromium production, exit 0. Build cấu hình sai và 4/4 ca qua. Build hợp lệ và 34/34 qua gồm 22 FL-28, 8 FL-19 và 4 FL-10. TypeScript và ESLint mục tiêu exit 0. Lượt đầu 29/31 do mock courses sai kiểu và selector FL-19. Lượt kế 32/33 phát hiện nhấp đúp zh-TW. Không chạy backend do không thay đổi backend hoặc hợp đồng chung.
