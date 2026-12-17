import { AdminLogsService } from './logs/admin-logs.service';
import { NotificationsModule } from '../organizations/notifications.module';
import { AdminLogsController } from './logs/admin-logs.controller';
import { AdminOverviewModule } from './overview/admin-overview.module';
import { AdminOverviewService } from './overview/admin-overview.service';
import { AdminOverviewController } from './overview/admin-overview.controller';
import { AnnouncementsService } from './announcements/announcements.service';
import { CertificatesModule } from './certificates/certificates.module';
import { TemplatesService } from './certificates/templates.service';
import { NotificationSettingsService } from './settings/notification-settings.service';
import { SiteSettingsService } from './settings/site-settings.service';
import { AnnouncementsController } from './announcements/announcements.controller';
import { CertificatesAdminController } from './certificates/certificates-admin.controller';
import { SurveysAdminTemplatesController } from './certificates/survey-templates.controller';
import { CertificatesAdminTemplatesController } from './certificates/certificate-templates.controller';
import { NotificationSettingsController } from './settings/notification-settings.controller';
import {
  SiteSettingsController,
  PublicSiteSettingsController,
} from './settings/site-settings.controller';
import { AiModule } from '../ai/ai.module';
import { AssessmentsModule } from './assessments/assessments.module';
import { AiWizardController } from './courses/ai-wizard.controller';
import { AiCourseWizardService } from '../ai/ai-course-wizard.service';
import { ChapterImportService } from './courses/chapter-import.service';
import { CourseBuilderController } from './courses/course-builder.controller';
import { CourseBuilderService } from './courses/course-builder.service';
import { ProgramsController } from './programs/programs.controller';
import { ProgramsService } from './programs/programs.service';
import { AssignmentsController } from './assignments/assignments.controller';
import { AssignmentsService } from './assignments/assignments.service';
import { AssignmentOperationsController } from './assignments/assignment-operations.controller';
import { AssignmentOperationsService } from './assignments/assignment-operations.service';
import { AssignmentOperationsWorker } from './assignments/assignment-operations.worker';
import { AssignmentPreviewController } from './assignments/assignment-preview.controller';
import { AssignmentPreviewService } from './assignments/assignment-preview.service';
import { AdminEnrollmentsController } from './assignments/admin-enrollments.controller';
import { AdminEnrollmentsService } from './assignments/admin-enrollments.service';
import { EnrollmentRequestsController } from './assignments/enrollment-requests.controller';
import { EnrollmentRequestsService } from './assignments/enrollment-requests.service';
import { EnrollmentTargetsService } from './assignments/enrollment-targets.service';
import { Module } from '@nestjs/common';
import { AttendanceModule } from '../attendance/attendance.module';
import { OfflineSessionsAdminController } from './courses/offline-sessions-admin.controller';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { RbacService } from '../rbac/rbac.service';
import { PermissionsGuard } from '../rbac/permissions.guard';
import { EnterpriseUsersService } from './enterprise-users/enterprise-users.service';
import { OrgUnitsController } from './org-units/org-units.controller';
import { OrgUnitsService } from './org-units/org-units.service';
import { OrgUnitTransferService } from './org-units/org-unit-transfer.service';
import { RolesController } from './roles/roles.controller';
import { RolesService } from './roles/roles.service';
import { LeaveDateService } from './enterprise-users/leave-date.service';
import { TagsController } from './tags/tags.controller';
import { TagsService } from './tags/tags.service';
import { MediaStorageModule } from '../media-storage/media-storage.module';
import { MediaFilesModule } from './media/media-files.module';
import { LearnerModule } from '../learner/learner.module';
import { MediaController } from './media/media.controller';
import { MediaAssetsController } from './media/media-assets.controller';
import { MediaService } from './media/media.service';
import { MediaFoldersService } from './media/media-folders.service';
import { MediaCleanupWorker } from './media/media-cleanup.worker';
import { StorageInventoryService } from './media/storage-inventory.service';

@Module({
  imports: [
    AttendanceModule,
    PrismaModule,
    AdminOverviewModule,
    CertificatesModule,
    AuthModule,
    MediaStorageModule,
    MediaFilesModule,
    AssessmentsModule,
    AiModule,
    LearnerModule,
    NotificationsModule,
  ],
  controllers: [
    OfflineSessionsAdminController,
    AdminOverviewController,
    AdminLogsController,
    SiteSettingsController,
    PublicSiteSettingsController,
    NotificationSettingsController,
    CertificatesAdminTemplatesController,
    SurveysAdminTemplatesController,
    CertificatesAdminController,
    AnnouncementsController,
    AiWizardController,
    CourseBuilderController,
    ProgramsController,
    AssignmentsController,
    AssignmentOperationsController,
    AssignmentPreviewController,
    AdminEnrollmentsController,
    EnrollmentRequestsController,
    AdminController,
    OrgUnitsController,
    RolesController,
    TagsController,
    MediaController,
    MediaAssetsController,
  ],
  providers: [
    AdminOverviewService,
    AdminLogsService,
    SiteSettingsService,
    NotificationSettingsService,
    TemplatesService,
    AnnouncementsService,
    AiCourseWizardService,
    ChapterImportService,
    CourseBuilderService,
    ProgramsService,
    AssignmentsService,
    AssignmentOperationsService,
    AssignmentOperationsWorker,
    AssignmentPreviewService,
    AdminEnrollmentsService,
    EnrollmentRequestsService,
    EnrollmentTargetsService,
    AdminService,
    RbacService,
    PermissionsGuard,
    EnterpriseUsersService,
    OrgUnitsService,
    OrgUnitTransferService,
    RolesService,
    LeaveDateService,
    TagsService,
    MediaService,
    MediaFoldersService,
    MediaCleanupWorker,
    StorageInventoryService,
  ],
})
export class AdminModule {}
