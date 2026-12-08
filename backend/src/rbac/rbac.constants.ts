export const RBAC_ACTIONS = ['view', 'create', 'update', 'delete'] as const;
export type RbacAction = (typeof RBAC_ACTIONS)[number] | 'review';
export const RBAC_MODULES = {
  employee: RBAC_ACTIONS,
  org_unit: RBAC_ACTIONS,
  role: RBAC_ACTIONS,
  course: RBAC_ACTIONS,
  course_assignment: RBAC_ACTIONS,
  course_homework: ['view', 'update', 'review', 'delete'],
  quiz: RBAC_ACTIONS,
  quiz_assignment: ['view', 'create', 'delete'],
  tag: RBAC_ACTIONS,
  media: RBAC_ACTIONS,
  site_settings: ['view', 'update'],
  notification_settings: ['view', 'update'],
  audit_log: ['view'],
  email_log: ['view'],
  certificate: ['view', 'create', 'delete'],
  announcement: RBAC_ACTIONS,
  dashboard: ['view'],
} as const satisfies Record<string, readonly RbacAction[]>;
export type RbacModuleKey = keyof typeof RBAC_MODULES;
