const { resolve } = require('path');
const { PrismaClient } = require('@prisma/client');

const COURSE_ASSIGNMENT_ACTIONS = ['view', 'create', 'update', 'delete'];

const CENTRAL_LD_CODES = new Set([
  'hq_manager',
  'central_ld',
  'training_admin',
  'ld_admin',
  'learning_admin',
]);

const LOCAL_MANAGER_CODE_PATTERNS = [
  /^(store|regional|region|area|branch|shop|franchise|unit)_manager$/i,
  /^(store|regional|region|area|branch|shop|franchise)_mgr$/i,
];

const LOCAL_MANAGER_NAME_PATTERNS = [
  /\b(store|regional|region|area|branch|shop|franchise)\s+manager\b/i,
  /quản lý (cửa hàng|khu vực|vùng|chi nhánh|nhượng quyền)/i,
  /(門市|區域|加盟|分店)主管/,
];

function hasAnyCourseAssignment(permissions) {
  const ca = permissions && permissions.course_assignment;
  if (!ca || typeof ca !== 'object') return false;
  return COURSE_ASSIGNMENT_ACTIONS.some((action) => ca[action] === true);
}

function hasCourseAuthoring(permissions) {
  const course = permissions && permissions.course;
  if (!course || typeof course !== 'object') return false;
  return (
    course.create === true ||
    course.update === true ||
    course.delete === true
  );
}

function matchesLocalManager(role) {
  const code = String(role.code || '').trim();
  if (LOCAL_MANAGER_CODE_PATTERNS.some((re) => re.test(code))) return true;
  const names =
    role.nameI18n && typeof role.nameI18n === 'object'
      ? Object.values(role.nameI18n)
      : [];
  return names.some(
    (name) =>
      typeof name === 'string' &&
      LOCAL_MANAGER_NAME_PATTERNS.some((re) => re.test(name)),
  );
}

function computeTransitionedPermissions(permissions) {
  const next = JSON.parse(JSON.stringify(permissions || {}));
  const prevCa = next.course_assignment || {};
  const prevEm = next.enrollment_management || {};
  const nextEm = { ...prevEm };
  const nextCa = { ...prevCa };

  for (const action of COURSE_ASSIGNMENT_ACTIONS) {
    if (prevCa[action] === true) {
      nextEm[action] = true;
    }
    if (Object.prototype.hasOwnProperty.call(nextCa, action) || prevCa[action] === true) {
      nextCa[action] = false;
    }
  }

  next.enrollment_management = nextEm;
  next.course_assignment = nextCa;
  return next;
}

function classifyRole(role, options = {}) {
  const approveTransition = new Set(options.approveTransition || []);
  const approvePreserve = new Set(options.approvePreserve || []);
  const permissions =
    role.permissions && typeof role.permissions === 'object'
      ? role.permissions
      : {};

  if (role.isSystemAdmin) {
    return {
      id: role.id,
      code: role.code,
      level: role.level,
      classification: 'PRESERVE_SYSTEM_ADMIN',
      action: 'PRESERVE',
      reason: 'Role has isSystemAdmin=true',
    };
  }

  if (!hasAnyCourseAssignment(permissions)) {
    return {
      id: role.id,
      code: role.code,
      level: role.level,
      classification: 'PRESERVE_NO_GLOBAL_ASSIGNMENT',
      action: 'NO_OP',
      reason: 'Role has no global course_assignment permissions',
    };
  }

  if (approveTransition.has(role.id) || approveTransition.has(role.code)) {
    return {
      id: role.id,
      code: role.code,
      level: role.level,
      classification: 'APPROVED_TRANSITION',
      action: 'TRANSITION',
      reason: 'Explicitly approved for course_assignment -> enrollment_management transition',
      nextPermissions: computeTransitionedPermissions(permissions),
    };
  }

  if (approvePreserve.has(role.id) || approvePreserve.has(role.code)) {
    return {
      id: role.id,
      code: role.code,
      level: role.level,
      classification: 'APPROVED_PRESERVE',
      action: 'PRESERVE',
      reason: 'Explicitly approved to preserve course_assignment',
    };
  }

  const isLocalMgr = matchesLocalManager(role);
  const isCourseAuthor = hasCourseAuthoring(permissions);
  const isCentralCode = CENTRAL_LD_CODES.has(String(role.code || '').toLowerCase());

  if (isLocalMgr && !isCourseAuthor) {
    return {
      id: role.id,
      code: role.code,
      level: role.level,
      classification: 'TRANSITION_LOCAL_MANAGER',
      action: 'TRANSITION',
      reason: 'Regional/store/franchise manager must use scoped enrollment_management',
      nextPermissions: computeTransitionedPermissions(permissions),
    };
  }

  if (!isLocalMgr && (isCentralCode || isCourseAuthor)) {
    return {
      id: role.id,
      code: role.code,
      level: role.level,
      classification: 'PRESERVE_CENTRAL_LD',
      action: 'PRESERVE',
      reason: isCentralCode
        ? 'Central L&D / HQ role code preserved'
        : 'Role holds course authoring permissions (course:create/update/delete)',
    };
  }

  return {
    id: role.id,
    code: role.code,
    level: role.level,
    classification: 'AMBIGUOUS_REQUIRES_APPROVAL',
    action: 'REQUIRE_APPROVAL',
    reason: isLocalMgr && isCourseAuthor
      ? 'Local manager role also holds course authoring permissions'
      : 'Custom role holds course_assignment without central L&D or local manager markers',
  };
}

async function runRolePermissionTransition(db, options = {}) {
  const apply = Boolean(options.apply);
  const roles = await db.role.findMany({
    orderBy: [{ level: 'asc' }, { id: 'asc' }],
  });

  const plan = roles.map((role) => classifyRole(role, options));
  const toTransition = plan.filter((item) => item.action === 'TRANSITION');
  const ambiguous = plan.filter((item) => item.action === 'REQUIRE_APPROVAL');

  let appliedCount = 0;
  if (apply && toTransition.length > 0) {
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "TenantConfig" WHERE "id" = 'default' FOR UPDATE`;
      for (const item of toTransition) {
        const current = await tx.role.findUnique({ where: { id: item.id } });
        if (!current || current.isSystemAdmin) continue;
        const currentPerms =
          current.permissions && typeof current.permissions === 'object'
            ? current.permissions
            : {};
        if (!hasAnyCourseAssignment(currentPerms)) continue;
        const nextPerms = computeTransitionedPermissions(currentPerms);
        await tx.role.update({
          where: { id: current.id },
          data: { permissions: nextPerms },
        });
        await tx.auditLog.create({
          data: {
            actorId: options.actorId || null,
            action: 'ROLE_PERMISSION_TRANSITION',
            resourceType: 'Role',
            resourceId: current.id,
            source: 'SYSTEM',
            auditScope: 'ACADEMIC',
            organizationId: 'default-academic',
            metadataJson: {
              roleCode: current.code,
              classification: item.classification,
              beforeCourseAssignment: currentPerms.course_assignment || null,
              afterCourseAssignment: nextPerms.course_assignment,
              afterEnrollmentManagement: nextPerms.enrollment_management,
            },
          },
        });
        appliedCount++;
      }
    });
  }

  return {
    mode: apply ? 'APPLY' : 'DRY_RUN',
    totalRoles: roles.length,
    transitionCount: toTransition.length,
    appliedCount,
    ambiguousCount: ambiguous.length,
    items: plan.map(({ nextPermissions: _next, ...summary }) => summary),
  };
}

function parseListArg(prefix) {
  const arg = process.argv.find((a) => a.startsWith(prefix));
  if (!arg) return [];
  return arg
    .slice(prefix.length)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

if (require.main === module) {
  require('dotenv').config({ path: resolve(__dirname, '../.env') });
  const apply = process.argv.includes('--apply');
  const approveTransition = parseListArg('--approve-transition=');
  const approvePreserve = parseListArg('--approve-preserve=');
  const db = new PrismaClient();
  runRolePermissionTransition(db, {
    apply,
    approveTransition,
    approvePreserve,
  })
    .then((report) => {
      console.log(JSON.stringify(report, null, 2));
    })
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    })
    .finally(() => db.$disconnect());
}

module.exports = {
  classifyRole,
  computeTransitionedPermissions,
  runRolePermissionTransition,
};
