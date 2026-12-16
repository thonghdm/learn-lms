import {
  Body,
  Controller,
  Header,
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
import {
  AcademicAccess,
  RequirePermission,
} from '../../rbac/permissions.decorator';
import { ProgramsService } from './programs.service';
import {
  CreateProgramDto,
  ProgramPinDto,
  ProgramReorderDto,
  ProgramsQueryDto,
  UpdateProgramDto,
} from './program.dto';
@Controller('admin/programs')
@AcademicAccess()
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ProgramsController {
  constructor(private readonly service: ProgramsService) {}
  @Header('Cache-Control', 'private, no-store')
  @Get('course-options')
  @RequirePermission('course', 'view')
  courseOptions() {
    return this.service.courseOptions();
  }
  @Patch('reorder') @RequirePermission('course', 'update') reorder(
    @Req() req,
    @Body() dto: ProgramReorderDto,
  ) {
    return this.service.reorder(req.user, dto.orderedIds);
  }
  @Header('Cache-Control', 'private, no-store')
  @Get()
  @RequirePermission('course', 'view')
  async list(@Req() req, @Query() query: ProgramsQueryDto) {
    return {
      ...(await this.service.list(query)),
      capabilities: req.capabilities,
    };
  }
  @Header('Cache-Control', 'private, no-store')
  @Get(':id')
  @RequirePermission('course', 'view')
  get(@Param('id') id: string) {
    return this.service.get(id);
  }
  @Post() @RequirePermission('course', 'create') create(
    @Req() req,
    @Body() dto: CreateProgramDto,
  ) {
    return this.service.save(req.user, dto);
  }
  @Patch(':id') @RequirePermission('course', 'update') update(
    @Req() req,
    @Param('id') id: string,
    @Body() dto: UpdateProgramDto,
  ) {
    return this.service.save(req.user, dto, id);
  }
  @Patch(':id/pin') @RequirePermission('course', 'update') pin(
    @Req() req,
    @Param('id') id: string,
    @Body() dto: ProgramPinDto,
  ) {
    return this.service.pin(req.user, id, dto.pinned);
  }
  @Post(':id/duplicate') @RequirePermission('course', 'create') duplicate(
    @Req() req,
    @Param('id') id: string,
  ) {
    return this.service.duplicate(req.user, id);
  }
  @Delete(':id') @RequirePermission('course', 'delete') remove(
    @Req() req,
    @Param('id') id: string,
  ) {
    return this.service.remove(req.user, id);
  }
}
