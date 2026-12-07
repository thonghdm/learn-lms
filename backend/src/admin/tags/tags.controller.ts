import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { PermissionsGuard } from '../../rbac/permissions.guard';
import { RequirePermission } from '../../rbac/permissions.decorator';
import { TagDto, TagsQueryDto } from './dto/tag.dto';
import { TagsService } from './tags.service';
@Controller('admin/tags')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class TagsController {
  constructor(private readonly service: TagsService) {}
  @Get() @RequirePermission('tag', 'view') list(@Query() query: TagsQueryDto) {
    return this.service.list(query);
  }
  @Post() @RequirePermission('tag', 'create') create(@Body() dto: TagDto) {
    return this.service.create(dto.nameI18n);
  }
  @Patch(':id') @RequirePermission('tag', 'update') update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TagDto,
  ) {
    return this.service.update(id, dto.nameI18n);
  }
  @Delete(':id') @RequirePermission('tag', 'delete') remove(
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.remove(id);
  }
}
