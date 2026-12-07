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
import { ImportDto } from '../import.dto';
import { UsersQueryDto } from '../enterprise-users/user.dto';
import { OrgUnitsService } from './org-units.service';
import {
  CreateOrgUnitDto,
  ReorderOrgUnitDto,
  UpdateOrgUnitDto,
} from './dto/org-unit.dto';
@Controller('admin/org-units')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class OrgUnitsController {
  constructor(private readonly service: OrgUnitsService) {}
  @Get() @RequirePermission('org_unit', 'view') list(
    @Query() query: UsersQueryDto,
  ) {
    return this.service.list(query);
  }
  @Post('import') @RequirePermission('org_unit', 'create') import(
    @Req() req,
    @Body() dto: ImportDto,
  ) {
    return this.service.import(req.user.id, dto);
  }
  @Post() @RequirePermission('org_unit', 'create') create(
    @Req() req,
    @Body() dto: CreateOrgUnitDto,
  ) {
    return this.service.create(req.user.id, dto);
  }
  @Patch(':id/reorder') @RequirePermission('org_unit', 'update') reorder(
    @Param('id') id: string,
    @Body() dto: ReorderOrgUnitDto,
  ) {
    return this.service.reorder(id, dto.direction);
  }
  @Patch(':id') @RequirePermission('org_unit', 'update') update(
    @Param('id') id: string,
    @Body() dto: UpdateOrgUnitDto,
  ) {
    return this.service.update(id, dto);
  }
  @Delete(':id') @RequirePermission('org_unit', 'delete') remove(
    @Param('id') id: string,
  ) {
    return this.service.remove(id);
  }
}
