import { SetMetadata } from '@nestjs/common';
import { RbacAction, RbacModuleKey } from './rbac.constants';
export const PERMISSION_KEY = 'rbac:permission';
export const RequirePermission = (module: RbacModuleKey, action: RbacAction) =>
  SetMetadata(PERMISSION_KEY, { module, action });
export const AcademicAccess = () => SetMetadata('academicAccess', true);
