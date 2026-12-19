import { ActivityRetentionService } from './activity-retention.service';
import { ReadinessController } from './readiness.controller';
import { OrganizationsModule } from './organizations/organizations.module';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { LegacyAccessInterceptor } from './organizations/legacy-access.interceptor';
import { InternalApiKeyGuard } from './auth/internal-api-key.guard';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { UsersModule } from './users/users.module';
import { CoursesModule } from './courses/courses.module';
import { AuthModule } from './auth/auth.module';
import { LessonsModule } from './lessons/lessons.module';
import { EnrollmentsModule } from './enrollments/enrollments.module';
import { ProgressModule } from './progress/progress.module';
import { AdminModule } from './admin/admin.module';
import { PrismaModule } from './prisma/prisma.module';
import { AiModule } from './ai/ai.module';
import { AuditModule } from './audit/audit.module';
import { AuditInterceptor } from './audit/audit.interceptor';
import { MediaStorageModule } from './media-storage/media-storage.module';
import { HomeworkModule } from './homework/homework.module';
import { LearnerModule } from './learner/learner.module';
import { NotificationRealtimeModule } from './learner/notification-realtime.service';
import { TeamCenterModule } from './team-center/team-center.module';
import { PersonalityModule } from './personality/personality.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    PrismaModule,
    AuditModule,
    OrganizationsModule,
    UsersModule,
    CoursesModule,
    AuthModule,
    LessonsModule,
    EnrollmentsModule,
    ProgressModule,
    AdminModule,
    HomeworkModule,
    NotificationRealtimeModule,
    LearnerModule,
    AiModule,
    MediaStorageModule,
    TeamCenterModule,
    PersonalityModule,
  ],
  controllers: [AppController, ReadinessController],
  providers: [
    ActivityRetentionService,
    AppService,
    { provide: APP_GUARD, useClass: InternalApiKeyGuard },
    { provide: APP_INTERCEPTOR, useClass: LegacyAccessInterceptor },
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
  ],
})
export class AppModule {}
