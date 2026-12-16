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
  RequirePermission,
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
  @RequirePermission('course_assignment', 'view')
  list(@Req() req, @Query() query: RequestsQueryDto) {
    return this.service.list(req.user.id, query);
  }
  @Post(':id/approve')
  @RequirePermission('course_assignment', 'update')
  approve(@Req() req, @Param('id') id: string, @Body() dto: ReviewRequestDto) {
    return this.service.review(req.user, id, true, dto);
  }
  @Post(':id/reject') @RequirePermission('course_assignment', 'update') reject(
    @Req() req,
    @Param('id') id: string,
    @Body() dto: ReviewRequestDto,
  ) {
    return this.service.review(req.user, id, false, dto);
  }
}
