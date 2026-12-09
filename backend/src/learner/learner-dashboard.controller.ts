import { Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/optional-jwt-auth.guard';
import { LearnerDashboardService } from './learner-dashboard.service';
import { LearnerCatalogService } from './learner-catalog.service';
import { CatalogQueryDto, MyCoursesQueryDto } from './learner-catalog.dto';

@Controller('learner')
export class LearnerDashboardController {
  constructor(
    private readonly dashboard: LearnerDashboardService,
    private readonly catalog: LearnerCatalogService,
  ) {}

  @UseGuards(OptionalJwtAuthGuard)
  @Get('catalog')
  getCatalog(
    @Req() request: { user?: { id: string } | null },
    @Query() query: CatalogQueryDto,
  ) {
    return this.catalog.getCatalog(request.user?.id ?? null, query);
  }

  @UseGuards(OptionalJwtAuthGuard)
  @Get('programs/:id')
  getProgramDetail(
    @Req() request: { user?: { id: string } | null },
    @Param('id') programId: string,
  ) {
    return this.catalog.getProgramDetail(programId, request.user?.id ?? null);
  }

  @UseGuards(JwtAuthGuard)
  @Post('programs/:id/enroll')
  enrollInProgram(
    @Req() request: { user: { id: string } },
    @Param('id') programId: string,
  ) {
    return this.catalog.enrollInProgram(request.user.id, programId);
  }

  @UseGuards(JwtAuthGuard)
  @Get('my-courses')
  getMyCourses(
    @Req() request: { user: { id: string } },
    @Query() query: MyCoursesQueryDto,
  ) {
    return this.catalog.getMyCourses(request.user.id, query);
  }

  @UseGuards(JwtAuthGuard)
  @Get('dashboard')
  getDashboard(@Req() request: { user: { id: string } }) {
    return this.dashboard.getDashboard(request.user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Get('notifications')
  getNotifications(@Req() request: { user: { id: string } }) {
    return this.dashboard.getNotifications(request.user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Post('notifications/:id/read')
  markNotificationRead(
    @Req() request: { user: { id: string } },
    @Param('id') notificationId: string,
  ) {
    return this.dashboard.markNotificationRead(request.user.id, notificationId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('notifications/read-all')
  markAllNotificationsRead(@Req() request: { user: { id: string } }) {
    return this.dashboard.markAllNotificationsRead(request.user.id);
  }
}
