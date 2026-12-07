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
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { PermissionsGuard } from '../../rbac/permissions.guard';
import { RequirePermission } from '../../rbac/permissions.decorator';
import { CourseBuilderService } from './course-builder.service';
import {
  CreateChapterDto,
  UpdateChapterDto,
  OrderedIdsDto,
  HomeworkDto,
} from './course-builder.dto';
@Controller('admin/courses')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class CourseBuilderController {
  constructor(private readonly service: CourseBuilderService) {}
  @Put('learner-order')
  @RequirePermission('course', 'update')
  order(@Body() dto: OrderedIdsDto) {
    return this.service.learnerOrder(dto.orderedIds);
  }
  @Post(':id/chapters')
  @RequirePermission('course', 'update')
  create(@Param('id') id: string, @Body() dto: CreateChapterDto) {
    return this.service.create(id, dto);
  }
  @Patch(':id/chapters/:chapterId')
  @RequirePermission('course', 'update')
  update(
    @Param('id') id: string,
    @Param('chapterId') chapterId: string,
    @Body() dto: UpdateChapterDto,
  ) {
    return this.service.update(id, chapterId, dto);
  }
  @Delete(':id/chapters/:chapterId')
  @RequirePermission('course', 'update')
  remove(@Param('id') id: string, @Param('chapterId') chapterId: string) {
    return this.service.remove(id, chapterId);
  }
  @Put(':id/chapters/reorder')
  @RequirePermission('course', 'update')
  reorder(@Param('id') id: string, @Body() dto: OrderedIdsDto) {
    return this.service.reorder(id, dto.orderedIds);
  }
  @Post(':id/vectorize')
  @RequirePermission('course', 'update')
  vectorize(@Param('id') id: string, @Req() req) {
    return this.service.vectorize(id, req.user.id);
  }
  @Patch(':id/homework')
  @RequirePermission('course_homework', 'update')
  homework(@Param('id') id: string, @Body() dto: HomeworkDto) {
    return this.service.homework(id, dto);
  }
  @Get(':id/ai-usage')
  @RequirePermission('course', 'view')
  usage(@Param('id') id: string) {
    return this.service.usage(id);
  }
}
