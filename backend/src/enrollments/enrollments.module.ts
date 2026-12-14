import { ProgressModule } from '../progress/progress.module';
import { RbacService } from '../rbac/rbac.service';
import { Module } from '@nestjs/common';
import { EnrollmentsService } from './enrollments.service';
import { EnrollmentsController } from './enrollments.controller';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule, ProgressModule],
  controllers: [EnrollmentsController],
  providers: [EnrollmentsService, RbacService],
})
export class EnrollmentsModule {}
