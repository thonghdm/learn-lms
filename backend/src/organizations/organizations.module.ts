import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AiModule } from '../ai/ai.module';
import { NotificationsModule } from './notifications.module';
import { OrganizationAccess } from './organization-access.service';
import { OrganizationsController } from './organizations.controller';
import { OrganizationsService } from './organizations.service';
import { PrivateOrganizationsGuard } from './private-organizations.guard';
import { TrainingService } from './training.service';

@Module({
  imports: [PrismaModule, AiModule, NotificationsModule],
  controllers: [OrganizationsController],
  providers: [
    OrganizationAccess,
    OrganizationsService,
    PrivateOrganizationsGuard,
    TrainingService,
  ],
})
export class OrganizationsModule {}
