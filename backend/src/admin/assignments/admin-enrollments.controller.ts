import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import {
  AcademicAccess,
  RequireAnyPermission,
} from '../../rbac/permissions.decorator';
import { PermissionsGuard } from '../../rbac/permissions.guard';
import {
  AdminCancelEnrollmentDto,
  AdminEnrollmentsQueryDto,
  AdminReactivateEnrollmentDto,
} from './admin-enrollments.dto';
import { AdminEnrollmentsService } from './admin-enrollments.service';

@Controller('admin/enrollments')
@AcademicAccess()
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class AdminEnrollmentsController {
  constructor(private readonly enrollments: AdminEnrollmentsService) {}

  @Header('Cache-Control', 'private, no-store')
  @Get()
  @RequireAnyPermission(
    { module: 'enrollment_management', action: 'view' },
    { module: 'course_assignment', action: 'view' },
  )
  listEnrollments(@Req() req, @Query() query: AdminEnrollmentsQueryDto) {
    return this.enrollments.listEnrollments(req.user, query);
  }

  @Header('Cache-Control', 'private, no-store')
  @Post(':id/cancel')
  @HttpCode(200)
  @RequireAnyPermission(
    { module: 'enrollment_management', action: 'delete' },
    { module: 'course_assignment', action: 'delete' },
  )
  cancelEnrollment(
    @Req() req,
    @Param('id') id: string,
    @Body() dto: AdminCancelEnrollmentDto,
  ) {
    return this.enrollments.cancelEnrollment(req.user, id, dto);
  }

  @Header('Cache-Control', 'private, no-store')
  @Post(':id/reactivate')
  @HttpCode(200)
  @RequireAnyPermission(
    { module: 'enrollment_management', action: 'create' },
    { module: 'course_assignment', action: 'create' },
  )
  reactivateEnrollment(
    @Req() req,
    @Param('id') id: string,
    @Body() dto: AdminReactivateEnrollmentDto,
  ) {
    return this.enrollments.reactivateEnrollment(req.user, id, dto);
  }
}
