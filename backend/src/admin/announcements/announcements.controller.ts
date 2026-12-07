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
  UpdateAnnouncementDto,
  AnnouncementsQueryDto,
} from './announcement.dto';

@Controller('admin/announcements')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class AnnouncementsController {
  constructor(private readonly service: AnnouncementsService) {}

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
  @Delete(':id') @RequirePermission('announcement', 'delete') remove(
    @Param('id') id: string,
  ) {
    return this.service.remove(id);
  }
}
