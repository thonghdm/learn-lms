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
  RequirePermission,
} from '../../rbac/permissions.decorator';
import { PermissionsGuard } from '../../rbac/permissions.guard';
import {
  ConfirmDeleteAssignmentOperationDto,
  ConfirmEditAssignmentOperationDto,
  CreateDeadlineReconcileOperationDto,
  OperationItemsQueryDto,
  RetryAssignmentOperationDto,
} from './assignment-operations.dto';
import { AssignmentOperationsService } from './assignment-operations.service';

@Controller('admin')
@AcademicAccess()
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class AssignmentOperationsController {
  constructor(private readonly operations: AssignmentOperationsService) {}

  @Header('Cache-Control', 'private, no-store')
  @Post('course-assignments/:id/operations/deadline-reconcile')
  @RequirePermission('course_assignment', 'update')
  createDeadlineReconcile(
    @Req() req,
    @Param('id') id: string,
    @Body() dto: CreateDeadlineReconcileOperationDto,
  ) {
    return this.operations.createDeadlineReconcileOperation(req.user, id, dto);
  }

  @Header('Cache-Control', 'private, no-store')
  @Post('course-assignments/:id/operations/delete')
  @RequirePermission('course_assignment', 'delete')
  confirmDeleteRule(
    @Req() req,
    @Param('id') id: string,
    @Body() dto: ConfirmDeleteAssignmentOperationDto,
  ) {
    return this.operations.createDeleteRuleOperation(req.user, id, dto);
  }

  @Header('Cache-Control', 'private, no-store')
  @Post('course-assignments/:id/operations/edit')
  @RequirePermission('course_assignment', 'update')
  confirmEditRule(
    @Req() req,
    @Param('id') id: string,
    @Body() dto: ConfirmEditAssignmentOperationDto,
  ) {
    return this.operations.createEditRuleOperation(req.user, id, dto);
  }

  @Header('Cache-Control', 'private, no-store')
  @Get('assignment-operations/:id')
  @RequirePermission('course_assignment', 'view')
  getOperation(@Param('id') id: string) {
    return this.operations.getOperation(id);
  }

  @Header('Cache-Control', 'private, no-store')
  @Get('assignment-operations/:id/items')
  @RequirePermission('course_assignment', 'view')
  listOperationItems(
    @Param('id') id: string,
    @Query() query: OperationItemsQueryDto,
  ) {
    return this.operations.listOperationItems(id, query);
  }

  @Header('Cache-Control', 'private, no-store')
  @Get('assignment-operations/:id/remaining-preview')
  @RequirePermission('course_assignment', 'view')
  getRemainingImpactPreview(@Param('id') id: string) {
    return this.operations.getRemainingImpactPreview(id);
  }

  @Header('Cache-Control', 'private, no-store')
  @Post('assignment-operations/:id/retry')
  @HttpCode(200)
  @RequirePermission('course_assignment', 'view')
  retryOperation(
    @Req() req,
    @Param('id') id: string,
    @Body() dto?: RetryAssignmentOperationDto,
  ) {
    return this.operations.retryOperation(req.user, id, dto);
  }

  @Header('Cache-Control', 'private, no-store')
  @Post('assignment-operations/:id/cancel')
  @HttpCode(200)
  @RequirePermission('course_assignment', 'view')
  cancelOperation(@Req() req, @Param('id') id: string) {
    return this.operations.cancelOperation(req.user, id);
  }
}
