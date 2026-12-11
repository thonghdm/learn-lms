---
name: permission-and-leak-audit
description: Dùng khi thêm hoặc sửa endpoint, guard, phạm vi dữ liệu theo OrgUnit/Manager/Proctor, hoặc rà soát bảo mật và rò dữ liệu.
---
# Checklist
- dùng cùng skill code-review
- IDOR: đổi id trong URL/body (đơn vị, nhân viên, chứng chỉ, buổi học, bản ghi
  điểm danh). Phải bị 403 hoặc 404, không trả dữ liệu.
- Phạm vi Manager: gộp cây con của mọi đơn vị user quản, loại trùng. Manager con
  không thấy cấp cha. Manager A không thấy đơn vị B kể cả gọi API trực tiếp.
  User không quản đơn vị nào nhận 403.
- Proctor chỉ thấy và thao tác buổi học của mình.
- Kiểm cả list, detail, export CSV và bản in.
- Endpoint ghi duyệt/ký/mở/đóng: chặn race (hai người cùng thao tác) và chặn
  làm hai lần.
- Phải có test tự động cho từng ca rò dữ liệu ở trên, so với file đáp án
  `mustNotSeeUnitCodes` nếu có.
