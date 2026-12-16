import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Req,
  Res,
  Query,
  Header,
  UploadedFile,
  UseInterceptors,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import type { StorageFile } from '../../media-storage/media-storage.service';
import { TeamAttendanceService } from '../../team-center/team-attendance.service';
import { SignatureSizeFilter } from '../../attendance/signature-size.filter';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { PermissionsGuard } from '../../rbac/permissions.guard';
import { RequirePermission } from '../../rbac/permissions.decorator';
import { OfflineSessionsService } from '../../attendance/offline-sessions.service';
import {
  CreateOfflineSessionDto,
  UpdateOfflineSessionDto,
  ReorderOfflineSessionsDto,
  SessionRosterDto,
  AttendanceRosterQuery,
  ManualAttendanceDto,
  CancelAttendanceDto,
} from '../../attendance/attendance.dto';

@Controller('admin/courses/:courseId/sessions')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class OfflineSessionsAdminController {
  constructor(
    private readonly sessions: OfflineSessionsService,
    private readonly attendance: TeamAttendanceService,
  ) {}
  @Put('reorder')
  @RequirePermission('course', 'update')
  reorder(
    @Param('courseId') courseId: string,
    @Req() req: { user: { id: string } },
    @Body() dto: ReorderOfflineSessionsDto,
  ) {
    return this.sessions.reorder(courseId, req.user.id, dto.orderedIds);
  }
  @Get(':sessionId/qr')
  @RequirePermission('course', 'update')
  @Header('Cache-Control', 'no-store')
  qr(
    @Param('courseId') courseId: string,
    @Param('sessionId') id: string,
    @Req() req: { user: { id: string } },
  ) {
    return this.attendance.qr(req.user.id, id, courseId);
  }
  @Get(':sessionId/roster')
  @RequirePermission('course', 'view')
  attendanceRoster(
    @Param('courseId') courseId: string,
    @Param('sessionId') id: string,
    @Req() req: { user: { id: string } },
    @Query() q: AttendanceRosterQuery,
  ) {
    return this.attendance.roster(req.user.id, id, q, courseId);
  }
  @Get(':sessionId/attendance-sheet')
  @RequirePermission('course', 'view')
  @Header('Cache-Control', 'private, no-store')
  sheet(
    @Param('courseId') courseId: string,
    @Param('sessionId') id: string,
    @Req() req: { user: { id: string } },
  ) {
    return this.attendance.sheet(req.user.id, id, courseId);
  }
  @Patch(':sessionId/roster/:userId')
  @RequirePermission('course', 'update')
  manual(
    @Param('courseId') courseId: string,
    @Param('sessionId') id: string,
    @Param('userId') userId: string,
    @Req() req: { user: { id: string } },
    @Body() dto: ManualAttendanceDto,
  ) {
    return this.attendance.manual(req.user.id, id, userId, dto, courseId);
  }
  @Patch(':sessionId/roster/:userId/cancel')
  @RequirePermission('course', 'update')
  cancelAttendance(
    @Param('courseId') courseId: string,
    @Param('sessionId') id: string,
    @Param('userId') userId: string,
    @Req() req: { user: { id: string } },
    @Body() dto: CancelAttendanceDto,
  ) {
    return this.attendance.cancel(req.user.id, id, userId, dto.note, courseId);
  }
  @Post(':sessionId/start-checkin')
  @RequirePermission('course', 'update')
  start(
    @Param('courseId') courseId: string,
    @Param('sessionId') id: string,
    @Req() req: { user: { id: string } },
  ) {
    return this.attendance.transition(
      req.user.id,
      id,
      'start-checkin',
      courseId,
    );
  }
  @Post(':sessionId/start-checkout')
  @RequirePermission('course', 'update')
  checkout(
    @Param('courseId') courseId: string,
    @Param('sessionId') id: string,
    @Req() req: { user: { id: string } },
  ) {
    return this.attendance.transition(
      req.user.id,
      id,
      'start-checkout',
      courseId,
    );
  }
  @Post(':sessionId/close')
  @RequirePermission('course', 'update')
  close(
    @Param('courseId') courseId: string,
    @Param('sessionId') id: string,
    @Req() req: { user: { id: string } },
  ) {
    return this.attendance.transition(req.user.id, id, 'close', courseId);
  }
  @Post(':sessionId/proctor-signature')
  @RequirePermission('course', 'update')
  @UseFilters(SignatureSizeFilter)
  @UseInterceptors(
    FileInterceptor('signature', { limits: { fileSize: 512 * 1024 + 1 } }),
  )
  sign(
    @Param('courseId') courseId: string,
    @Param('sessionId') id: string,
    @Req() req: { user: { id: string } },
    @UploadedFile() file?: StorageFile,
  ) {
    return this.attendance.sign(req.user.id, id, file, courseId);
  }
  @Get(':sessionId/roster/:userId/signature')
  @RequirePermission('course', 'view')
  async learnerSignature(
    @Param('courseId') courseId: string,
    @Param('sessionId') id: string,
    @Param('userId') userId: string,
    @Req() req: { user: { id: string } },
    @Res() res: Response,
  ) {
    const file = await this.attendance.learnerSignature(
      req.user.id,
      id,
      userId,
      courseId,
    );
    res.set({
      'Content-Type': 'image/png',
      'Cache-Control': 'private, no-store',
    });
    file
      .getStream()
      .on('error', () => res.destroy())
      .pipe(res);
  }
  @Get(':sessionId/proctor-signature')
  @RequirePermission('course', 'view')
  async signature(
    @Param('courseId') courseId: string,
    @Param('sessionId') id: string,
    @Req() req: { user: { id: string } },
    @Res() res: Response,
  ) {
    const file = await this.sessions.signature(courseId, id, req.user.id);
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
  options(@Param('courseId') id: string, @Req() req: { user: { id: string } }) {
    return this.sessions.options(id, req.user.id);
  }
  @Get()
  @RequirePermission('course', 'view')
  list(@Param('courseId') id: string, @Req() req: { user: { id: string } }) {
    return this.sessions.list(id, undefined, req.user.id);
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
    @Req() req: { user: { id: string } },
    @Body() dto: UpdateOfflineSessionDto,
  ) {
    return this.sessions.update(courseId, id, req.user.id, dto);
  }
  @Delete(':sessionId')
  @RequirePermission('course', 'delete')
  remove(
    @Param('courseId') courseId: string,
    @Param('sessionId') id: string,
    @Req() req: { user: { id: string } },
  ) {
    return this.sessions.remove(courseId, id, req.user.id);
  }
  @Post(':sessionId/roster')
  @RequirePermission('course', 'update')
  roster(
    @Param('courseId') courseId: string,
    @Param('sessionId') id: string,
    @Req() req: { user: { id: string } },
    @Body() dto: SessionRosterDto,
  ) {
    return this.sessions.roster(courseId, id, req.user.id, dto);
  }
  @Delete(':sessionId/roster/:userId')
  @RequirePermission('course', 'update')
  unassign(
    @Param('courseId') courseId: string,
    @Param('sessionId') id: string,
    @Param('userId') userId: string,
    @Req() req: { user: { id: string } },
  ) {
    return this.sessions.unassign(courseId, id, req.user.id, userId);
  }
}
