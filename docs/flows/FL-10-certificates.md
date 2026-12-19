# FL-10 — Cấp, duyệt và xem chứng chỉ

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**Màn hình** [S-12](../PROJECT_OVERVIEW.md#s-12), [S-18](../PROJECT_OVERVIEW.md#s-18), [S-37](../PROJECT_OVERVIEW.md#s-37), [S-25](../PROJECT_OVERVIEW.md#s-25). **Phát hiện** [B-024](../BUGS.md#b-024).

## Điều kiện và kết quả

- **Đầu vào** Các điều kiện hoàn thành đã được đánh giá, có cấu hình chứng chỉ phù hợp.
- **Đầu ra** Chứng chỉ lưu đúng nguồn và quyền, hiển thị/trình in khi đủ điều kiện.

```mermaid
sequenceDiagram
  actor U as Học viên
  actor V as Người duyệt
  participant A as Completion và Certificates API
  participant D as PostgreSQL
  U->>A: Hoàn thành điều kiện học
  A->>D: Đọc tiến độ, bài tập và bài thi
  alt Đủ điều kiện và bật cấp chứng chỉ
    A->>D: Ghi lại chứng chỉ idempotent
    opt Cần duyệt
      V->>A: Duyệt hoặc từ chối trong scope
      A->>D: Cập nhật approvalStatus
    end
  else Chưa đủ điều kiện
    A-->>U: Chưa có chứng chỉ
  end
  U->>A: Đọc chứng chỉ
  A-->>U: Dữ liệu đủ điều kiện hiển thị
```

## Các bước và nhánh lỗi

| Bước | Xử lý | Nhánh lỗi và việc cần đối soát | Bằng chứng |
| --- | --- | --- | --- |
| 1 | Tính đủ bài/đề/bài tập | Thiếu điều kiện hoặc không có enrollment không cấp. | `backend/src/progress/course-completion.service.ts:26` |
| 2 | Đối soát enrollment và bản ghi chứng chỉ | Test hai luồng reconcile và trạng thái chứng chỉ đã cấp. | `backend/src/progress/course-completion.service.ts:188` |
| 3 | Quản trị duyệt hoặc từ chối nếu cần | Kiểm tra quyền và review lặp. | `backend/src/admin/certificates/certificates-admin.controller.ts:55` |
| 4 | Manager duyệt trong cây của mình | Kiểm phạm vi, tài khoản tự duyệt và race. | `backend/src/team-center/team-center.controller.ts:146` |
| 5 | Hiển thị và tải PNG/in | UI có nhánh không đủ điều kiện và lỗi tải ảnh. | `frontend/components/courses/certificate.tsx:45` |

**Dữ liệu biên** Không bật cấp chứng chỉ, approval pending, template đổi, cấp lặp, manager self.

## Hành vi trên worktree

Khóa fixture muốn cấp chứng chỉ phải bật certificationEnabled. Hoàn thành khóa vẫn tách với việc cấp chứng chỉ. [B-024](../BUGS.md#b-024).

## Trạng thái tải ở màn học viên

Trang chứng chỉ khóa hủy yêu cầu đọc khi rời trang và giữ khung chờ nếu cần chuyển về khóa. Nút tải giữ trạng thái chờ đến khi mã hóa PNG hoàn tất. Khi xuất ảnh lỗi, trang dọn CSS tạm và mở bản in nếu trình duyệt cho phép.

## Trạng thái tải ở màn hình quản trị

Danh sách duyệt giữ hàng khi đổi trang. Khu cấu hình và xem trước hiển thị skeleton theo dạng biểu mẫu, thẻ hoặc chi tiết. [Trạng thái tải và lỗi dùng chung ở frontend](../PROJECT_OVERVIEW.md#trạng-thái-tải-và-lỗi-dùng-chung-ở-frontend).

## Phase 2.5 · Bố cục mobile và nhãn dùng chung

Bố cục mobile từng ảnh hưởng cả desktop. Thử các bước dưới đây ở 767px. Tại 768px và 1280px, so sánh bố cục và thao tác với e6a2505. Trên cả hai phiên bản, kiểm tra [nhãn](../../DESIGN.md) đậm vừa, không bị cắt hoặc lẫn với mô tả. Từ 48rem giữ bố cục cũ.

Trang /dashboard/certificates dùng bộ chọn nguồn gạch chân, cho phép xóa lọc khi không khớp. Mục khóa đang học thu gọn mặc định, mở ra để tiếp tục học.

## Checklist QA

- [ ] Lọc theo nguồn, nhập chuỗi không khớp và xóa lọc. Mở khóa đang học, xem chứng chỉ đã cấp, xác nhận không thay đổi điều kiện cấp.

- [ ] **B10** — Mở trang chứng chỉ (`certificate.tsx`) trên mạng chậm rồi chuyển sang khóa khác hoặc rời màn hình. Trước đây lần đọc được khởi động qua timer 0 ms. Giờ vòng đời đọc khởi động trực tiếp và dọn yêu cầu đang chạy qua AbortSignal. Kiểm tra trong Network rằng yêu cầu cũ bị hủy và phản hồi trễ không cập nhật màn hình mới.

- [ ] Giảm tốc độ mạng rồi đổi trang danh sách duyệt và mở bản xem trước.

- [ ] Trì hoãn tạo PNG, kiểm tra nút tải còn khóa. Buộc tạo PNG lỗi rồi kiểm tra CSS tạm được gỡ và thử lại tải. Cho API cấp chứng chỉ trả 404 rồi kiểm tra chuyển về chi tiết khóa mà không lóe trạng thái thiếu khóa.

- [ ] **Happy path** — Hoàn thành và duyệt để xem chứng chỉ.
- [ ] **Validation** — ID sai, review note quá dài.
- [ ] **Mất mạng hoặc timeout** — Timeout khi duyệt và tải PNG.
- [ ] **Phân quyền** — Manager khác scope không thấy preview.
- [ ] **Thao tác lặp** — Reconcile/approve đồng thời.
- [ ] **Dữ liệu cũ hoặc rỗng** — Template cũ, chứng chỉ legacy hoặc rỗng.
- [ ] **Ca đặc thù** — Rà cấp bất biến và fallback in.

### Ca hồi quy đã chạy trên worktree

- [x] **PASS** · B-024 · Jest homework.e2e-spec.ts và course-gates-completion.verify.cjs, giữ ca hoàn thành khóa khi certificationEnabled=false.

## Giao diện Phase 3

Thanh thao tác chứng chỉ dùng token theo giao diện. Rê chuột vào nút tải PNG và nút in của tổ chức. Cả hai đổi nền tại chỗ rồi trở về màu ban đầu khi rời chuột, kể cả khi giảm chuyển động. Bảng màu bản vẽ chứng chỉ khóa học được giữ nguyên. Khi tải chứng chỉ tổ chức ở chiều rộng 320px, khung chờ trước đây có thể rộng 440px. Kiểm tra khung chờ vừa màn hình, tải PNG khóa học và in chứng chỉ tổ chức ở cả hai chế độ sáng tối.

## Hồi quy liên quan [FL-06](FL-06-lesson.md)

Khi nhiều điều kiện cuối được ghi đồng thời, đối soát phải khóa hàng ghi danh trước khi đọc lại. Kiểm tra không cấp trùng, không cấp cho khóa chưa xuất bản, không tự thu hồi và không điều hướng từ trình phát khi chưa APPROVED.

## Đối chiếu FL-06 ngày 15/12/2026

Đối soát khóa không bài có tiến độ 100% không cấp mới và giữ lịch sử chứng chỉ. Kiểm tra một chứng chỉ khi bài cuối và lượt thi đạt cùng commit. Xem [QA bài học](FL-06-lesson.md).

## Hồi quy [FL-07](FL-07-homework.md)

Chấm đạt đồng thời với bài học cuối phải tạo tối đa một chứng chỉ. Tắt chứng chỉ vẫn hoàn thành khóa. Mở lại giữ chứng chỉ đã cấp.

## Kiểm toán và khắc phục FL-10 ngày 15/12/2026

Xem chi tiết phát hiện, bảng chuyển trạng thái và 8 bảng chuẩn hóa tại [Báo cáo kiểm toán FL-10](../FL-10-AUDIT-AND-IMPLEMENTATION-PLAN.md).

- **Truy cập chứng chỉ học viên (`FL10-01`, `FL10-02`, `FL10-05`, `D10-03`)**: `GET /enrollments/:courseId/certificate` chỉ trả chứng chỉ `source = 'COURSE'` ở trạng thái `APPROVED`, gắn `Cache-Control: private, no-store`, trả kèm `instructorName` và bảo toàn quyền xem chứng chỉ `APPROVED` lịch sử ngay cả khi khóa đã `ARCHIVED` hoặc khi `certificationEnabled`/module `certifications` bị tắt (không cấp mới hay duyệt `PENDING` mới). `GET /learner/certificates/:id/file` phân quyền theo chủ sở hữu, `Role.isSystemAdmin` hoặc cây `OrgUnit` quản lý (`D10-01`).
- **Khóa giao dịch, phạm vi quản trị, tái kiểm tra hoàn thành và chống tự duyệt (`FL10-03`, `FL10-04`, `D10-01`, `D10-02`, `D10-04`)**: `CertificatesAdminService` áp dụng phạm vi từ chối mặc định (chỉ `Role.isSystemAdmin` xem toàn cục `default-academic`; người khác cần quyền `certificate` + cây `OrgUnit` quản lý khác rỗng). `review` giữ thứ tự khóa `TenantConfig -> Enrollment -> Certificate` (`FOR UPDATE`), tái kiểm tra phạm vi/quyền sống, chặn tự duyệt (`userId === actorId` -> `403`) cho mọi vai trò kể cả System Admin, tái kiểm tra `CourseCompletionService.evaluateCourseCompletion` + trạng thái `PUBLISHED` + `certificationEnabled` + module `certifications` trước khi duyệt `COURSE` (`409` nếu chưa đủ), bảo toàn `issuedAt` gốc cho `EXTERNAL`, và luôn ghi `AuditLog`.
- **Mẫu chứng chỉ và giao diện (`FL10-06`, `FL10-07`, `FL10-08`, `FL10-09`)**: `preview` ưu tiên `Course.certificateTemplateId` trước mẫu mặc định `ACTIVE`; `/dashboard/certificates` (desktop & mobile) ẩn nút mở chứng chỉ khóa khi chưa `APPROVED` và hiện badge trạng thái; `certificate.tsx` tách tải theo `sessionUserId:courseId` không tải lại khi refresh token, chờ `document.fonts.ready`, khóa xuất PNG theo `exportKey`, chuẩn hóa tên tệp và màu fallback in; khung chờ chứng chỉ tổ chức vừa viewport `320px`.
- **Thiết kế tương lai (`D10-05` — Design-Only)**: Đã lập tài liệu thiết kế [Snapshot Chứng chỉ Bất biến](../superpowers/specs/2026-12-15-certificate-snapshot-design.md) (chỉ thiết kế, không thêm migration hay cài đặt snapshot trong FL-10; riêng việc giữ nguyên `issuedAt` gốc cho chứng chỉ `EXTERNAL` khi duyệt đã được áp dụng trong FL-10).
- **Kiểm chứng trên worktree**: `certificates-fl10.verify.cjs` (PostgreSQL thật trên `fl08pg:55438` gồm đồng thời `reopenSubmission` vs `review`, `D10-01`–`D10-04`) PASS; `course-gates-completion.verify.cjs` (9/9) PASS; backend `nest build` + `tsc --noEmit` PASS; frontend `eslint`, `tsc --noEmit`, `next build` và Playwright `tests/fl10-certificates.spec.ts` (4/4 ca trên Chromium, API mock, xuất PNG `html2canvas` thật, viewport 320px) PASS.
- **Liên kết FL-11**: Xóa chứng chỉ ngoài (`removeExternal`) dùng chung thứ tự khóa `TenantConfig -> Certificate FOR UPDATE` với `CertificatesAdminService.review` để tránh xung đột duyệt-vs-xóa; `review` đồng thời kiểm tra `D11-01` (chặn duyệt `EXTERNAL` có `issuedAt` tương lai `409`) và `D11-02` (chặn duyệt `EXTERNAL` khi tắt module `certifications` `409`). Xem [FL-11](FL-11-external-certs.md).

## Cập nhật Gate 3 (M13 · BIZ-08 · BIZ-09)

- **Snapshot bất biến khi cấp/duyệt (`CertificateSnapshot` + `FrozenAsset`):** Khi `CourseCompletionService.reconcileEnrollment` cấp tự động hoặc `CertificatesAdminService.review` duyệt `PENDING -> APPROVED`, hệ thống chụp `CertificateSnapshot` bất biến (tên học viên, mã nhân viên, `OrgUnit`, tên khóa, giảng viên, ngày cấp/duyệt, cấu hình mẫu, `pinnedFonts` và tài sản ảnh đóng băng).
- **Bảo vệ tài sản đóng băng:** Tải tài sản trước transaction (chống SSRF, giới hạn 10 MB, kiểm magic bytes PNG/JPEG/WEBP), lưu append-only dưới `certificate-snapshots/<sha256>.<ext>`, khóa xóa `FrozenAsset` bằng `CertificateSnapshotAsset` (`RESTRICT`), phục vụ qua `GET /learner/certificates/:id/snapshot-assets/:assetHash` (tái kiểm tra `User.active` + quyền sở hữu/Admin/`managedOrgUnitIds`, `Cache-Control: private, no-store`, `lstat`/`realpath`, fail-closed `500` nếu thiếu/hỏng).
- **Chứng chỉ cũ (`BIZ-08`):** Chứng chỉ `APPROVED` trước snapshot giữ nguyên `snapshot = null` và gắn `isDynamicLegacyRender = true`. (`gate3-learning-data-integrity.e2e-spec.ts` PASS trên PostgreSQL 16.)

## Cập nhật Wave 5 (Tái cấu trúc tham chiếu tài sản mẫu chứng chỉ)

- **Phạm vi và nguồn:** Tách `collectTemplateAssetUrls` và `rewriteLayoutWithFrozenAssets` cùng bộ khóa có thứ tự `CERTIFICATE_LAYOUT_ASSET_KEYS` (`['src', 'imageUrl', 'url']`) từ [`backend/src/progress/certificate-snapshot.service.ts`](../../backend/src/progress/certificate-snapshot.service.ts) sang module thuần [`backend/src/progress/certificate-layout-assets.ts`](../../backend/src/progress/certificate-layout-assets.ts).
- **Bảo toàn hành vi & an toàn:** Giữ nguyên thứ tự quét nền trước rồi đến phần tử, cắt khoảng trắng hai đầu, giữ nguyên phần tử trùng khi thu thập, sao chép sâu (`JSON.parse(JSON.stringify(...))`), đường dẫn `/learner/certificates/:id/snapshot-assets/:assetHash`, hành vi với layout rỗng/lỗi cấu trúc và lỗi thiếu tài sản. Toàn bộ kiểm tra SSRF, magic bytes, ghi đĩa, `createSnapshotInTx` và phân quyền `getSnapshotAsset` tiếp tục nằm trong `CertificateSnapshotService`.
- **Hồi quy:** `certificate-layout-assets.spec.ts` (`5/5`), `gate3-learning-data-integrity.e2e-spec.ts` (`5/5` trên PG16 cô lập), `fl10-certificates.spec.ts` (`4/4` Playwright mock). Xem chi tiết tại [Báo cáo Wave 5](../refactoring/wave-5.md).

## Cập nhật Wave B2A (Hợp nhất logic frontend Trung tâm chứng chỉ)

1. **Vị trí triển khai trước đây:** Logic trạng thái, tải dữ liệu, lọc/tìm kiếm, phân trang và mở xem/xóa chứng chỉ của Trung tâm chứng chỉ nằm trùng lặp trong [`frontend/components/learner/CertificatesCenterView.tsx`](../../frontend/components/learner/CertificatesCenterView.tsx) (`701` LOC) và [`frontend/components/learner/mobile/CertificatesCenterView.tsx`](../../frontend/components/learner/mobile/CertificatesCenterView.tsx) (`661` LOC).
2. **Vị trí triển khai mới:** Tách logic dùng chung vào [`frontend/components/learner/useCertificatesCenter.ts`](../../frontend/components/learner/useCertificatesCenter.ts) (`374` LOC); bản desktop (`549` LOC) và mobile (`508` LOC) giữ nguyên JSX và bố cục riêng.
3. **Trách nhiệm đã tách:** `useCertificatesCenterSession` (điều hướng khi `unauthenticated`), `useCertificatesCenter` (state danh sách/bộ lọc/phân trang, `useAsyncResource`, `handleSubmitExternal`, `handleViewExternalFile`, `handleConfirmDelete`, vòng đời `AbortController` và `URL.revokeObjectURL`), `getCertificateStatusBadge`.
4. **Logic trùng lặp đã loại bỏ:** `16` `useState`, `4` `useEffect`, hàm ánh xạ badge trạng thái và luồng tải/hiển thị danh sách chứng chỉ trùng giữa desktop và mobile.
5. **Hành vi hiện có được bảo toàn:** Giữ nguyên liên kết `/courses/:courseId/certificate` cho chứng chỉ `COURSE` ở trạng thái `APPROVED`, ẩn nút mở khi `PENDING`/`REJECTED`, giữ nguyên khung in-progress desktop (`Card` + `Progress`) và mobile (`details` thu gọn mặc định + `CourseListRow`), giữ nguyên `CertificateSnapshot`/`FrozenAsset`/legacy render.
6. **Ranh giới bảo mật & quyền sở hữu:** Giữ nguyên `key={sessionUserId ?? 'anonymous'}` để xóa sạch state khi đổi tài khoản; không thay đổi backend, API hay BFF route.
7. **Bằng chứng hồi quy:** `useCertificatesCenter.test.ts` (`2/2`), `fl10-certificates.spec.ts` (`4/4`), `certificates-center-b2a.spec.ts` (`27/27` gồm ma trận `320–1440px` × `light/dark` × `vi/en/zh-TW` và ca đổi tài khoản), `gate3-learning-data-integrity.e2e-spec.ts` (`5/5` trên PG16 `55451`), và live smoke (`LIVE_SMOKE_PASS`, `403` cross-account). Xem [Báo cáo Wave B2A](../refactoring/release-b/wave-B2A.md).
8. **Hành vi còn lại:** Không thay đổi `frontend/components/courses/certificate.tsx` (ngoài phạm vi B2A).

## Tái cấu trúc Release B · Wave B6 — Tách staging tài sản và dựng payload snapshot (`CertificateSnapshotService`)

- **Phạm vi cấu trúc:** Tách `backend/src/progress/certificate-snapshot.service.ts` (`608 → 338` LOC) sang [`certificate-asset-staging.ts`](../../backend/src/progress/certificate-asset-staging.ts) (`221` LOC) và [`certificate-snapshot-payload.ts`](../../backend/src/progress/certificate-snapshot-payload.ts) (`183` LOC), kèm unit test `certificate-asset-staging.spec.ts` (`79` LOC) và `certificate-snapshot-payload.spec.ts` (`114` LOC).
- **Hành vi được bảo toàn:** Giữ nguyên chống SSRF, kiểm magic bytes, giới hạn `10 MB`, `lstat`/`realpath` containment, staging `FrozenAsset` ngoài lock giao dịch, `createSnapshotInTx` trong giao dịch của caller, `PINNED_FONTS`, chứng chỉ lịch sử (`isDynamicLegacyRender`), và kiểm tra toàn vẹn SHA-256 fail-closed khi phục vụ tài sản. Xem [Báo cáo Wave B5–B6](../refactoring/release-b/wave-B5-B6.md) · [Tổng quan](../PROJECT_OVERVIEW.md).

## Cập nhật Release B · Step 0 — Khôi phục phản hồi nhị phân `StreamableFile` (`4e59b02`)

- **Điều kiện tái hiện:** `GET /learner/certificates/:id/snapshot-assets/:assetHash` trả về JSON `{ options, stream }` thay vì byte ảnh nhị phân do `LegacyAccessInterceptor.redact` duyệt `Object.entries(...)` trên `StreamableFile`.
- **Hành vi đúng sau khi sửa:** `LegacyAccessInterceptor.redact` bỏ qua `StreamableFile` và `Buffer`; endpoint trả đúng byte ảnh nhị phân, `Content-Type` khớp ảnh, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store` và SHA-256 khớp `FrozenAsset.assetHash` (vẫn từ chối `403` ngoài chủ sở hữu/phạm vi và fail-closed `500` khi thiếu/hỏng tệp).
- **Ca kiểm tra hồi quy:** `backend/test/gate3-learning-data-integrity.e2e-spec.ts` (`5/5` PASS trên PG16 cô lập). Xem [Báo cáo B7A–B7B](../refactoring/release-b/wave-B7A-B7B.md).
