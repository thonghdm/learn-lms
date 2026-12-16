import { EnrollmentTargetsService } from '../admin/assignments/enrollment-targets.service';
import { RbacService } from '../rbac/rbac.service';
import { Module } from '@nestjs/common';
import { CoursesService } from './courses.service';
import { CoursesController } from './courses.controller';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [CoursesController],
  providers: [CoursesService, RbacService, EnrollmentTargetsService],
  exports: [CoursesService],
})
export class CoursesModule {}
