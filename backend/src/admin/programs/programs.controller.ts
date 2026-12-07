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
  ProgramsQueryDto,
  UpdateProgramDto,
} from './program.dto';
@Controller('admin/programs')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ProgramsController {
  constructor(private readonly service: ProgramsService) {}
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
  @Delete(':id') @RequirePermission('course', 'delete') remove(
    @Param('id') id: string,
  ) {
    return this.service.remove(id);
  }
}
