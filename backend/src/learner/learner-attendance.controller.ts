import { SignatureSizeFilter } from '../attendance/signature-size.filter';
import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Post,
  Query,
  Req,
  UploadedFile,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { StorageFile } from '../media-storage/media-storage.service';
import { AttendanceTokenDto } from '../attendance/attendance.dto';
import { LearnerAttendanceService } from './learner-attendance.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OfflineSessionsService } from '../attendance/offline-sessions.service';
import { extractClientIp } from '../audit/audit.service';

@Controller('learner')
@UseGuards(JwtAuthGuard)
export class LearnerAttendanceController {
  constructor(
    private readonly sessions: OfflineSessionsService,
    private readonly attendance: LearnerAttendanceService,
  ) {}
  @Get('attendance/resolve')
  @Header('Cache-Control', 'no-store')
  resolve(
    @Req() req: {
      user: { id: string };
      headers: Record<string, string | string[] | undefined>;
      ip?: string;
      socket?: { remoteAddress?: string };
      url: string;
    },
    @Query() dto: AttendanceTokenDto,
  ) {
    return this.attendance.resolve(req.user.id, dto.token, {
      ipAddress: extractClientIp(req),
      userAgent: req.headers['user-agent'],
      path: '/learner/attendance/resolve',
    });
  }
  @Post('attendance/submit')
  @UseFilters(SignatureSizeFilter)
  @UseInterceptors(
    FileInterceptor('signature', { limits: { fileSize: 512 * 1024 + 1 } }),
  )
  submit(
    @Req() req: { user: { id: string } },
    @Body() dto: AttendanceTokenDto,
    @UploadedFile() file?: StorageFile,
  ) {
    return this.attendance.submit(req.user.id, dto.token, file);
  }
  @Get('courses/:courseId/sessions')
  list(@Param('courseId') id: string, @Req() req: { user: { id: string } }) {
    return this.sessions.list(id, req.user.id);
  }
  @Post('offline-sessions/:id/register')
  register(@Param('id') id: string, @Req() req: { user: { id: string } }) {
    return this.sessions.register(id, req.user.id);
  }
  @Delete('offline-sessions/:id/register')
  cancel(@Param('id') id: string, @Req() req: { user: { id: string } }) {
    return this.sessions.cancel(id, req.user.id);
  }
}
