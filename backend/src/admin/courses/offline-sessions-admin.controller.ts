import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { PermissionsGuard } from '../../rbac/permissions.guard';
import { RequirePermission } from '../../rbac/permissions.decorator';
import { OfflineSessionsService } from '../../attendance/offline-sessions.service';
import {
  CreateOfflineSessionDto,
  UpdateOfflineSessionDto,
  SessionRosterDto,
} from '../../attendance/attendance.dto';

@Controller('admin/courses/:courseId/sessions')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class OfflineSessionsAdminController {
  constructor(private readonly sessions: OfflineSessionsService) {}
  @Get(':sessionId/proctor-signature')
  @RequirePermission('course', 'view')
  async signature(
    @Param('courseId') courseId: string,
    @Param('sessionId') id: string,
    @Res() res: Response,
  ) {
    const file = await this.sessions.signature(courseId, id);
    res.set({
      'Content-Type': 'image/png',
      'Cache-Control': 'private, no-store',
    });
    file
      .getStream()
      .on('error', () => res.destroy())
      .pipe(res);
  }
  @Get('options')
  @RequirePermission('course', 'view')
  options(@Param('courseId') id: string) {
    return this.sessions.options(id);
  }
  @Get()
  @RequirePermission('course', 'view')
  list(@Param('courseId') id: string) {
    return this.sessions.list(id);
  }
  @Post()
  @RequirePermission('course', 'create')
  create(
    @Param('courseId') id: string,
    @Req() req: { user: { id: string } },
    @Body() dto: CreateOfflineSessionDto,
  ) {
    return this.sessions.create(id, req.user.id, dto);
  }
  @Patch(':sessionId')
  @RequirePermission('course', 'update')
  update(
    @Param('courseId') courseId: string,
    @Param('sessionId') id: string,
    @Body() dto: UpdateOfflineSessionDto,
  ) {
    return this.sessions.update(courseId, id, dto);
  }
  @Delete(':sessionId')
  @RequirePermission('course', 'delete')
  remove(@Param('courseId') courseId: string, @Param('sessionId') id: string) {
    return this.sessions.remove(courseId, id);
  }
  @Post(':sessionId/roster')
  @RequirePermission('course', 'update')
  roster(
    @Param('courseId') courseId: string,
    @Param('sessionId') id: string,
    @Body() dto: SessionRosterDto,
  ) {
    return this.sessions.roster(courseId, id, dto);
  }
}
