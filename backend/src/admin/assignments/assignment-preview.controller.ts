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
  DeleteAssignmentPreviewDto,
  EditAssignmentPreviewDto,
  PreviewItemsQueryDto,
  ValidateAssignmentPreviewDto,
} from './assignment-preview.dto';
import { AssignmentPreviewService } from './assignment-preview.service';

@Controller('admin')
@AcademicAccess()
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class AssignmentPreviewController {
  constructor(private readonly previewService: AssignmentPreviewService) {}

  @Header('Cache-Control', 'private, no-store')
  @Post('course-assignments/:id/edit-preview')
  @HttpCode(200)
  @RequirePermission('course_assignment', 'update')
  editPreview(
    @Req() req,
    @Param('id') id: string,
    @Body() dto: EditAssignmentPreviewDto,
  ) {
    return this.previewService.createEditPreview(req.user, id, dto);
  }

  @Header('Cache-Control', 'private, no-store')
  @Post('course-assignments/:id/delete-preview')
  @HttpCode(200)
  @RequirePermission('course_assignment', 'delete')
  deletePreview(
    @Req() req,
    @Param('id') id: string,
    @Body() dto: DeleteAssignmentPreviewDto,
  ) {
    return this.previewService.createDeletePreview(req.user, id, dto);
  }

  @Header('Cache-Control', 'private, no-store')
  @Get('assignment-previews/:previewId')
  @RequirePermission('course_assignment', 'view')
  getPreview(@Req() req, @Param('previewId') previewId: string) {
    return this.previewService.getPreview(req.user, previewId);
  }

  @Header('Cache-Control', 'private, no-store')
  @Get('assignment-previews/:previewId/items')
  @RequirePermission('course_assignment', 'view')
  listPreviewItems(
    @Req() req,
    @Param('previewId') previewId: string,
    @Query() query: PreviewItemsQueryDto,
  ) {
    return this.previewService.listPreviewItems(req.user, previewId, query);
  }

  @Header('Cache-Control', 'private, no-store')
  @Post('assignment-previews/:previewId/validate')
  @HttpCode(200)
  @RequirePermission('course_assignment', 'view')
  validatePreview(
    @Req() req,
    @Param('previewId') previewId: string,
    @Body() dto: ValidateAssignmentPreviewDto,
  ) {
    return this.previewService.validatePreview(req.user, previewId, dto);
  }
}
