import { Module } from '@nestjs/common';
import { PermissionsGuard } from '../rbac/permissions.guard';
import { RbacService } from '../rbac/rbac.service';
import { AdminPersonalityController } from './admin-personality.controller';
import { PersonalityCatalogService } from './personality-catalog.service';
import { PersonalityAttemptService } from './personality-attempt.service';
import { PersonalityPreferencesService } from './personality-preferences.service';
import { PersonalityController } from './personality.controller';
import { PersonalityReportService } from './personality-report.service';
import { PersonalityRetentionWorker } from './personality-retention.worker';
import { TeamCenterModule } from '../team-center/team-center.module';
import { PersonalityImportController } from './personality-import.controller';

@Module({
  imports: [TeamCenterModule],
  controllers: [AdminPersonalityController, PersonalityController, PersonalityImportController],
  providers: [
    PersonalityCatalogService,
    PersonalityAttemptService,
    PersonalityPreferencesService,
    PersonalityReportService,
    PersonalityRetentionWorker,
    PermissionsGuard,
    RbacService,
  ],
})
export class PersonalityModule {}
