import {
  Body,
  Controller,
  Delete,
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
import { AssignmentsService } from './assignments.service';
import {
  AssignmentOptionsQueryDto,
  AssignmentsQueryDto,
  CreateAssignmentDto,
} from './assignment.dto';
@Controller('admin/course-assignments')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class AssignmentsController {
  constructor(private readonly service: AssignmentsService) {}
  @Get('options') @RequirePermission('course_assignment', 'view') options(
    @Query() query: AssignmentOptionsQueryDto,
  ) {
    return this.service.options(query.type);
  }
  @Get() @RequirePermission('course_assignment', 'view') list(
    @Query() query: AssignmentsQueryDto,
  ) {
    return this.service.list(query);
  }
  @Post() @RequirePermission('course_assignment', 'create') create(
    @Req() req,
    @Body() dto: CreateAssignmentDto,
  ) {
    return this.service.create(req.user.id, dto);
  }
  @Delete(':id') @RequirePermission('course_assignment', 'delete') remove(
    @Param('id') id: string,
  ) {
    return this.service.remove(id);
  }
}
