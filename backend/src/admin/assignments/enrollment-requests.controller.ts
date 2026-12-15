import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { PermissionsGuard } from '../../rbac/permissions.guard';
import { RequirePermission } from '../../rbac/permissions.decorator';
import { EnrollmentRequestsService } from './enrollment-requests.service';
import { RequestsQueryDto, ReviewRequestDto } from './assignment.dto';
@Controller('admin/enrollment-requests')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class EnrollmentRequestsController {
  constructor(private readonly service: EnrollmentRequestsService) {}
  @Get() @RequirePermission('course_assignment', 'view') list(
    @Req() req,
    @Query() query: RequestsQueryDto,
  ) {
    return this.service.list(req.user.id, query);
  }
  @Post(':id/approve')
  @RequirePermission('course_assignment', 'update')
  approve(@Req() req, @Param('id') id: string, @Body() dto: ReviewRequestDto) {
    return this.service.review(req.user.id, id, true, dto);
  }
  @Post(':id/reject') @RequirePermission('course_assignment', 'update') reject(
    @Req() req,
    @Param('id') id: string,
    @Body() dto: ReviewRequestDto,
  ) {
    return this.service.review(req.user.id, id, false, dto);
  }
}
