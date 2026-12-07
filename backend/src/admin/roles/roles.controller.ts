import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { PermissionsGuard } from '../../rbac/permissions.guard';
import { RequirePermission } from '../../rbac/permissions.decorator';
import { RolesService } from './roles.service';
import { CreateRoleDto, ReorderRolesDto, UpdateRoleDto } from './dto/role.dto';
@Controller('admin/roles')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class RolesController {
  constructor(private readonly service: RolesService) {}
  @Get() @RequirePermission('role', 'view') list() {
    return this.service.list();
  }
  @Get(':id') @RequirePermission('role', 'view') findOne(
    @Param('id') id: string,
  ) {
    return this.service.findOne(id);
  }
  @Post() @RequirePermission('role', 'create') create(
    @Req() req,
    @Body() dto: CreateRoleDto,
  ) {
    return this.service.create(req.user.id, dto);
  }
  @Patch('reorder') @RequirePermission('role', 'update') reorder(
    @Req() req,
    @Body() dto: ReorderRolesDto,
  ) {
    return this.service.reorder(req.user.id, dto.orderedIds);
  }
  @Patch(':id/set-default') @RequirePermission('role', 'update') setDefault(
    @Req() req,
    @Param('id') id: string,
  ) {
    return this.service.setDefault(req.user.id, id);
  }
  @Patch(':id') @RequirePermission('role', 'update') update(
    @Req() req,
    @Param('id') id: string,
    @Body() dto: UpdateRoleDto,
  ) {
    return this.service.update(req.user.id, id, dto);
  }
  @Delete(':id') @RequirePermission('role', 'delete') remove(
    @Req() req,
    @Param('id') id: string,
  ) {
    return this.service.remove(req.user.id, id);
  }
}
