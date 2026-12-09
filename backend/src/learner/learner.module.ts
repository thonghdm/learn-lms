import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { LearnerDashboardController } from './learner-dashboard.controller';
import { LearnerDashboardService } from './learner-dashboard.service';
import { LearnerCatalogService } from './learner-catalog.service';
import { LearnerCertificatesService } from './learner-certificates.service';
import { LearnerWorkService } from './learner-work.service';

@Module({
  imports: [PrismaModule],
  controllers: [LearnerDashboardController],
  providers: [
    LearnerDashboardService,
    LearnerCatalogService,
    LearnerCertificatesService,
    LearnerWorkService,
  ],
})
export class LearnerModule {}
