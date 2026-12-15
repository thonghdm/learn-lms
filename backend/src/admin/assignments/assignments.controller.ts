import {
  Body,
  Controller,
  Header,
  HttpCode,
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
import {
  AcademicAccess,
  RequirePermission,
} from '../../rbac/permissions.decorator';
import { AssignmentsService } from './assignments.service';
import {
  AssignmentOptionsQueryDto,
  AssignmentsQueryDto,
  CreateAssignmentDto,
  SyncAssignmentDto,
} from './assignment.dto';
@Controller('admin/course-assignments')
@AcademicAccess()
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class AssignmentsController {
  constructor(private readonly service: AssignmentsService) {}
  @Header('Cache-Control', 'private, no-store')
  @Get('options')
  @RequirePermission('course_assignment', 'view')
  options(@Query() query: AssignmentOptionsQueryDto) {
    return this.service.options(query.type);
  }
  @Header('Cache-Control', 'private, no-store')
  @Get()
  @RequirePermission('course_assignment', 'view')
  async list(@Req() req, @Query() query: AssignmentsQueryDto) {
    return {
      ...(await this.service.list(query)),
      capabilities: req.capabilities,
    };
  }
  @Post() @RequirePermission('course_assignment', 'create') create(
    @Req() req,
    @Body() dto: CreateAssignmentDto,
  ) {
    return this.service.create(req.user, dto);
  }
  @Post(':id/sync')
  @HttpCode(200)
  @RequirePermission('course_assignment', 'create')
  sync(@Req() req, @Param('id') id: string, @Body() dto: SyncAssignmentDto) {
    return this.service.sync(req.user, id, dto?.after);
  }
  @Delete(':id') @RequirePermission('course_assignment', 'delete') remove(
    @Req() req,
    @Param('id') id: string,
  ) {
    return this.service.remove(req.user, id);
  }
}
