import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { PermissionsGuard } from '../../rbac/permissions.guard';
import { RequirePermission } from '../../rbac/permissions.decorator';
import { ProgramsService } from './programs.service';
import {
  CreateProgramDto,
  ProgramPinDto,
  ProgramReorderDto,
  ProgramsQueryDto,
  UpdateProgramDto,
} from './program.dto';
@Controller('admin/programs')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ProgramsController {
  constructor(private readonly service: ProgramsService) {}
  @Get('course-options') @RequirePermission('course', 'view') courseOptions() {
    return this.service.courseOptions();
  }
  @Patch('reorder') @RequirePermission('course', 'update') reorder(
    @Body() dto: ProgramReorderDto,
  ) {
    return this.service.reorder(dto.orderedIds);
  }
  @Get() @RequirePermission('course', 'view') list(
    @Query() query: ProgramsQueryDto,
  ) {
    return this.service.list(query);
  }
  @Get(':id') @RequirePermission('course', 'view') get(
    @Param('id') id: string,
  ) {
    return this.service.get(id);
  }
  @Post() @RequirePermission('course', 'create') create(
    @Body() dto: CreateProgramDto,
  ) {
    return this.service.save(dto);
  }
  @Patch(':id') @RequirePermission('course', 'update') update(
    @Param('id') id: string,
    @Body() dto: UpdateProgramDto,
  ) {
    return this.service.save(dto, id);
  }
  @Patch(':id/pin') @RequirePermission('course', 'update') pin(
    @Param('id') id: string,
    @Body() dto: ProgramPinDto,
  ) {
    return this.service.pin(id, dto.pinned);
  }
  @Post(':id/duplicate') @RequirePermission('course', 'create') duplicate(
    @Param('id') id: string,
  ) {
    return this.service.duplicate(id);
  }
  @Delete(':id') @RequirePermission('course', 'delete') remove(
    @Param('id') id: string,
  ) {
    return this.service.remove(id);
  }
}
