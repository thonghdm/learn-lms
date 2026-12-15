import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseGuards,
  Query,
  Request,
} from '@nestjs/common';
import { LessonsService } from './lessons.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/optional-jwt-auth.guard';

@Controller('lessons')
export class LessonsController {
  constructor(private readonly lessonsService: LessonsService) {}

  @UseGuards(JwtAuthGuard)
  @Post()
  create(
    @Body() createLessonDto: any,
    @Request() req: { user?: { id?: string } | null },
  ) {
    return this.lessonsService.create(createLessonDto, req.user?.id);
  }

  @UseGuards(OptionalJwtAuthGuard)
  @Get()
  findAll(
    @Query('courseId') courseId: string,
    @Request() req: { user?: { id?: string; role?: string } | null },
  ) {
    return this.lessonsService.findAll(courseId, req.user ?? null);
  }

  @UseGuards(OptionalJwtAuthGuard)
  @Get(':id')
  findOne(
    @Param('id') id: string,
    @Request() req: { user?: { id?: string; role?: string } | null },
  ) {
    return this.lessonsService.findOne(id, req.user ?? null);
  }

  @UseGuards(JwtAuthGuard)
  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() updateLessonDto: any,
    @Request() req: { user?: { id?: string } | null },
  ) {
    return this.lessonsService.update(id, updateLessonDto, req.user?.id);
  }

  @UseGuards(JwtAuthGuard)
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.lessonsService.remove(id);
  }
}
