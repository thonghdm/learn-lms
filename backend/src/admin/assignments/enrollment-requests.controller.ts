import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { PermissionsGuard } from '../../rbac/permissions.guard';
import {
  AcademicAccess,
  RequireAnyPermission,
} from '../../rbac/permissions.decorator';
import { EnrollmentRequestsService } from './enrollment-requests.service';
import { RequestsQueryDto, ReviewRequestDto } from './assignment.dto';
@Controller('admin/enrollment-requests')
@AcademicAccess()
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class EnrollmentRequestsController {
  constructor(private readonly service: EnrollmentRequestsService) {}
  @Header('Cache-Control', 'private, no-store')
  @Get()
  @RequireAnyPermission(
    { module: 'enrollment_management', action: 'view' },
    { module: 'course_assignment', action: 'view' },
  )
  list(@Req() req, @Query() query: RequestsQueryDto) {
    return this.service.list(req.user.id, query);
  }
  @Post(':id/approve')
  @RequireAnyPermission(
    { module: 'enrollment_management', action: 'update' },
    { module: 'course_assignment', action: 'update' },
  )
  approve(@Req() req, @Param('id') id: string, @Body() dto: ReviewRequestDto) {
    return this.service.review(req.user, id, true, dto);
  }
  @Post(':id/reject')
  @RequireAnyPermission(
    { module: 'enrollment_management', action: 'update' },
    { module: 'course_assignment', action: 'update' },
  )
  reject(
    @Req() req,
    @Param('id') id: string,
    @Body() dto: ReviewRequestDto,
  ) {
    return this.service.review(req.user, id, false, dto);
  }
}
