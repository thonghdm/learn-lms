import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { RbacService } from '../rbac/rbac.service';
import { PermissionsGuard } from '../rbac/permissions.guard';
import { EnterpriseUsersService } from './enterprise-users/enterprise-users.service';
import { OrgUnitsController } from './org-units/org-units.controller';
import { OrgUnitsService } from './org-units/org-units.service';
import { RolesController } from './roles/roles.controller';
import { RolesService } from './roles/roles.service';
import { LeaveDateService } from './enterprise-users/leave-date.service';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [AdminController, OrgUnitsController, RolesController],
  providers: [
    AdminService,
    RbacService,
    PermissionsGuard,
    EnterpriseUsersService,
    OrgUnitsService,
    RolesService,
    LeaveDateService,
  ],
})
export class AdminModule {}
