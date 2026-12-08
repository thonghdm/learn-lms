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
  targetOptions(@Query() dto: TargetOptionsQueryDto) {
    return this.service.targetOptions(dto.search);
  }

  @Get() @RequirePermission('announcement', 'view') list(
    @Query() dto: AnnouncementsQueryDto,
  ) {
    return this.service.list(dto);
  }
  @Post() @RequirePermission('announcement', 'create') create(
    @Req() req,
    @Body() dto: AnnouncementDto,
  ) {
    return this.service.create(req.user.id, dto);
  }
  @Patch(':id') @RequirePermission('announcement', 'update') update(
    @Param('id') id: string,
    @Body() dto: UpdateAnnouncementDto,
  ) {
    return this.service.update(id, dto);
  }
  @Post(':id/publish') @RequirePermission('announcement', 'update') publish(
    @Param('id') id: string,
  ) {
    return this.service.publish(id);
  }
  @Post(':id/unpublish')
  @RequirePermission('announcement', 'update')
  unpublish(@Param('id') id: string) {
    return this.service.unpublish(id);
  }
  @Post(':id/duplicate')
  @RequirePermission('announcement', 'create')
  duplicate(@Req() req, @Param('id') id: string) {
    return this.service.duplicate(id, req.user.id);
  }
  @Delete(':id') @RequirePermission('announcement', 'delete') remove(
    @Param('id') id: string,
  ) {
    return this.service.remove(id);
  }
}
