import { SetMetadata } from '@nestjs/common';
import { RbacAction, RbacModuleKey } from './rbac.constants';
export const PERMISSION_KEY = 'rbac:permission';
export const PERMISSION_ANY_KEY = 'rbac:permissionsAny';
export type PermissionRequirement = { module: RbacModuleKey; action: RbacAction };
export const RequirePermission = (module: RbacModuleKey, action: RbacAction) =>
  SetMetadata(PERMISSION_KEY, { module, action });
export const RequireAnyPermission = (...requirements: PermissionRequirement[]) =>
  SetMetadata(PERMISSION_ANY_KEY, requirements);
export const AcademicAccess = () => SetMetadata('academicAccess', true);
