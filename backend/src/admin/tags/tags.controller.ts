import {
  Body,
  Controller,
  Header,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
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
import { TagDto, TagsQueryDto } from './dto/tag.dto';
import { TagsService } from './tags.service';
@Controller('admin/tags')
@AcademicAccess()
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class TagsController {
  constructor(private readonly service: TagsService) {}
  @Header('Cache-Control', 'private, no-store')
  @Get()
  @RequirePermission('tag', 'view')
  async list(@Req() req, @Query() query: TagsQueryDto) {
    return {
      ...(await this.service.list(query)),
      capabilities: req.capabilities,
    };
  }
  @Post() @RequirePermission('tag', 'create') create(
    @Req() req,
    @Body() dto: TagDto,
  ) {
    return this.service.create(req.user, dto.nameI18n);
  }
  @Patch(':id') @RequirePermission('tag', 'update') update(
    @Req() req,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TagDto,
  ) {
    return this.service.update(req.user, id, dto.nameI18n);
  }
  @Delete(':id') @RequirePermission('tag', 'delete') remove(
    @Req() req,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.remove(req.user, id);
  }
}
