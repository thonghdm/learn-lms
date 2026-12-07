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
import { TagsController } from './tags/tags.controller';
import { TagsService } from './tags/tags.service';
import { MediaStorageModule } from '../media-storage/media-storage.module';
import { MediaController } from './media/media.controller';
import { MediaAssetsController } from './media/media-assets.controller';
import { MediaService } from './media/media.service';
import { MediaFilesService } from './media/media-files.service';
import { MediaFoldersService } from './media/media-folders.service';
import { MediaCleanupWorker } from './media/media-cleanup.worker';

@Module({
  imports: [PrismaModule, AuthModule, MediaStorageModule],
  controllers: [
    AdminController,
    OrgUnitsController,
    RolesController,
    TagsController,
    MediaController,
    MediaAssetsController,
  ],
  providers: [
    AdminService,
    RbacService,
    PermissionsGuard,
    EnterpriseUsersService,
    OrgUnitsService,
    RolesService,
    LeaveDateService,
    TagsService,
    MediaService,
    MediaFilesService,
    MediaFoldersService,
    MediaCleanupWorker,
  ],
})
export class AdminModule {}
