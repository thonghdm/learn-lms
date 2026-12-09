import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { LearnerDashboardController } from './learner-dashboard.controller';
import { LearnerDashboardService } from './learner-dashboard.service';
import { LearnerCatalogService } from './learner-catalog.service';
import { LearnerCertificatesService } from './learner-certificates.service';

@Module({
  imports: [PrismaModule],
  controllers: [LearnerDashboardController],
  providers: [
    LearnerDashboardService,
    LearnerCatalogService,
    LearnerCertificatesService,
  ],
})
export class LearnerModule {}
