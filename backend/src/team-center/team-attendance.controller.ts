import { SignatureSizeFilter } from '../attendance/signature-size.filter';
import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import type { Response } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import type { StorageFile } from '../media-storage/media-storage.service';
import { TeamAttendanceService } from './team-attendance.service';
import {
  AttendanceRosterQuery,
  ManualAttendanceDto,
  CancelAttendanceDto,
} from '../attendance/attendance.dto';
type Request = { user: { id: string } };
// Every service method checks the assigned proctor; this intentionally does not use TeamManagerGuard.
@Controller('team-center/attendance/sessions')
@UseGuards(JwtAuthGuard)
export class TeamAttendanceController {
  constructor(private readonly service: TeamAttendanceService) {}
  @Get() list(@Req() req: Request) {
    return this.service.list(req.user.id);
  }
  @Post(':id/start-checkin') start(
    @Req() req: Request,
    @Param('id') id: string,
  ) {
    return this.service.transition(req.user.id, id, 'start-checkin');
  }
  @Post(':id/start-checkout') checkout(
    @Req() req: Request,
    @Param('id') id: string,
  ) {
    return this.service.transition(req.user.id, id, 'start-checkout');
  }
  @Post(':id/close') close(@Req() req: Request, @Param('id') id: string) {
    return this.service.transition(req.user.id, id, 'close');
  }
  @Get(':id/qr')
  @Header('Cache-Control', 'no-store')
  qr(@Req() req: Request, @Param('id') id: string) {
    return this.service.qr(req.user.id, id);
  }
  @Post(':id/proctor-signature')
  @UseFilters(SignatureSizeFilter)
  @UseInterceptors(
    FileInterceptor('signature', { limits: { fileSize: 512 * 1024 + 1 } }),
  )
  sign(
    @Req() req: Request,
    @Param('id') id: string,
    @UploadedFile() file?: StorageFile,
  ) {
    return this.service.sign(req.user.id, id, file);
  }
  @Get(':id/proctor-signature')
  @Header('Cache-Control', 'private, no-store')
  async signature(
    @Req() req: Request,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const file = await this.service.signature(req.user.id, id);
    res.set({
      'Content-Type': 'image/png',
      'Cache-Control': 'private, no-store',
    });
    file
      .getStream()
      .on('error', () => res.destroy())
      .pipe(res);
  }
  @Get(':id/roster') roster(
    @Req() req: Request,
    @Param('id') id: string,
    @Query() q: AttendanceRosterQuery,
  ) {
    return this.service.roster(req.user.id, id, q);
  }
  @Patch(':id/roster/:userId') manual(
    @Req() req: Request,
    @Param('id') id: string,
    @Param('userId') userId: string,
    @Body() dto: ManualAttendanceDto,
  ) {
    return this.service.manual(req.user.id, id, userId, dto);
  }
  @Patch(':id/roster/:userId/cancel') cancel(
    @Req() req: Request,
    @Param('id') id: string,
    @Param('userId') userId: string,
    @Body() dto: CancelAttendanceDto,
  ) {
    return this.service.cancel(req.user.id, id, userId, dto.note);
  }
}
