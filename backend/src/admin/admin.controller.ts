import { Controller, Get, Post, Body, Patch, Param, Delete, Query, UseGuards } from '@nestjs/common';
import { AdminService } from './admin.service';
import { CreateUserDto } from '../users/dto/create-user.dto';
import { UpdateUserDto } from '../users/dto/update-user.dto';
import { CreateCourseDto } from '../courses/dto/create-course.dto';
import { UpdateCourseDto } from '../courses/dto/update-course.dto';
import { CreateLessonDto } from '../lessons/dto/create-lesson.dto';
import { UpdateLessonDto } from '../lessons/dto/update-lesson.dto';
import { AdminCoursesQueryDto } from './dto/admin-courses-query.dto';
import { UpdateCourseStatusDto } from './dto/update-course-status.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import RolesGuard from '../auth/guards/roles.guard';
import Roles from '../auth/decorators/roles.decorator';

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('dashboard')
  getDashboardStats() {
    return this.adminService.getDashboardStats();
  }

  @Get('users')
  getAllUsers() {
    return this.adminService.getAllUsers();
  }

  @Post('users')
  createUser(@Body() createUserDto: CreateUserDto) {
    return this.adminService.createUser(createUserDto);
  }

  @Patch('users/:id')
  updateUser(@Param('id') id: string, @Body() updateData: UpdateUserDto) {
    return this.adminService.updateUser(id, updateData);
  }

  @Delete('users/:id')
  deleteUser(@Param('id') id: string) {
    return this.adminService.deleteUser(id);
  }

  @Get('courses')
  getAllCourses(@Query() query: AdminCoursesQueryDto) {
    return this.adminService.getAllCourses(query);
  }

  @Get('courses/:id')
  getCourseById(@Param('id') id: string) {
    return this.adminService.getCourseById(id);
  }

  @Post('courses')
  createCourse(@Body() createCourseDto: CreateCourseDto) {
    return this.adminService.createCourse(createCourseDto);
  }

  @Patch('courses/:id')
  updateCourse(@Param('id') id: string, @Body() updateData: UpdateCourseDto) {
    return this.adminService.updateCourse(id, updateData);
  }

  @Patch('courses/:id/status')
  updateCourseStatus(@Param('id') id: string, @Body() dto: UpdateCourseStatusDto) {
    return this.adminService.updateCourseStatus(id, dto.status);
  }

  @Post('courses/:id/duplicate')
  duplicateCourse(@Param('id') id: string) {
    return this.adminService.duplicateCourse(id);
  }

  @Delete('courses/:id')
  deleteCourse(@Param('id') id: string) {
    return this.adminService.deleteCourse(id);
  }

  @Get('lessons')
  getAllLessons() {
    return this.adminService.getAllLessons();
  }

  @Post('lessons')
  createLesson(@Body() createLessonDto: CreateLessonDto) {
    return this.adminService.createLesson(createLessonDto);
  }

  @Patch('lessons/:id')
  updateLesson(@Param('id') id: string, @Body() updateData: UpdateLessonDto) {
    return this.adminService.updateLesson(id, updateData);
  }

  @Delete('lessons/:id')
  deleteLesson(@Param('id') id: string) {
    return this.adminService.deleteLesson(id);
  }
}
