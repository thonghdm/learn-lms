import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { PermissionsGuard } from '../../rbac/permissions.guard';
import { RequirePermission } from '../../rbac/permissions.decorator';

import { AnnouncementsService } from './announcements.service';
import {
  AnnouncementDto,
  TargetOptionsQueryDto,
  UpdateAnnouncementDto,
  AnnouncementsQueryDto,
} from './announcement.dto';

@Controller('admin/announcements')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class AnnouncementsController {
  constructor(private readonly service: AnnouncementsService) {}

  @Get('target-options')
  @RequirePermission('announcement', 'view')
  targetOptions(@Req() req, @Query() dto: TargetOptionsQueryDto) {
    return this.service.targetOptions(req.user.id, dto.search);
  }

  @Get() @RequirePermission('announcement', 'view') list(
    @Req() req,
    @Query() dto: AnnouncementsQueryDto,
  ) {
    return this.service.list(req.user.id, dto);
  }
  @Post() @RequirePermission('announcement', 'create') create(
    @Req() req,
    @Body() dto: AnnouncementDto,
  ) {
    return this.service.create(req.user.id, dto);
  }
  @Patch(':id') @RequirePermission('announcement', 'update') update(
    @Req() req,
    @Param('id') id: string,
    @Body() dto: UpdateAnnouncementDto,
  ) {
    return this.service.update(req.user.id, id, dto);
  }
  @Post(':id/publish') @RequirePermission('announcement', 'update') publish(
    @Req() req,
    @Param('id') id: string,
  ) {
    return this.service.publish(req.user.id, id);
  }
  @Post(':id/unpublish')
  @RequirePermission('announcement', 'update')
  unpublish(@Req() req, @Param('id') id: string) {
    return this.service.unpublish(req.user.id, id);
  }
  @Post(':id/duplicate')
  @RequirePermission('announcement', 'create')
  duplicate(@Req() req, @Param('id') id: string) {
    return this.service.duplicate(req.user.id, id);
  }
  @Delete(':id') @RequirePermission('announcement', 'delete') remove(
    @Req() req,
    @Param('id') id: string,
  ) {
    return this.service.remove(req.user.id, id);
  }
}
