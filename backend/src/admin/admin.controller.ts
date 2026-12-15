import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  UseGuards,
  Req,
  Header,
} from '@nestjs/common';
import { EnterpriseUsersService } from './enterprise-users/enterprise-users.service';
import { UsersQueryDto, UserStatusDto } from './enterprise-users/user.dto';
import { ImportDto } from './import.dto';
import { PermissionsGuard } from '../rbac/permissions.guard';
import { RequirePermission } from '../rbac/permissions.decorator';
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

@Controller('admin')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class AdminController {
  constructor(
    private readonly adminService: AdminService,
    private readonly users: EnterpriseUsersService,
  ) {}

  @Get('dashboard')
  getDashboardStats() {
    return this.adminService.getDashboardStats();
  }

  @Get('users')
  @RequirePermission('employee', 'view')
  @Header('Cache-Control', 'private, no-store')
  getAllUsers(@Query() query: UsersQueryDto) {
    return this.users.list(query);
  }

  @Post('users')
  @RequirePermission('employee', 'create')
  createUser(@Req() req, @Body() createUserDto: CreateUserDto) {
    return this.users.create(req.user.id, createUserDto);
  }

  @Patch('users/:id')
  @RequirePermission('employee', 'update')
  updateUser(
    @Req() req,
    @Param('id') id: string,
    @Body() updateData: UpdateUserDto,
  ) {
    return this.users.update(req.user.id, id, updateData);
  }

  @Delete('users/:id')
  @RequirePermission('employee', 'delete')
  deleteUser(@Req() req, @Param('id') id: string) {
    return this.users.remove(req.user.id, id);
  }

  @Get('users/export.csv')
  @RequirePermission('employee', 'view')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="users.csv"')
  @Header('Cache-Control', 'private, no-store')
  exportUsers(@Query() query: UsersQueryDto) {
    return this.users.export(query);
  }

  @Get('users/:id')
  @RequirePermission('employee', 'view')
  @Header('Cache-Control', 'private, no-store')
  getUser(@Param('id') id: string) {
    return this.users.profile(id);
  }

  @Post('users/import')
  @RequirePermission('employee', 'create')
  importUsers(@Req() req, @Body() dto: ImportDto) {
    return this.users.import(req.user.id, dto);
  }

  @Patch('users/:id/status')
  @RequirePermission('employee', 'update')
  userStatus(@Req() req, @Param('id') id: string, @Body() dto: UserStatusDto) {
    return this.users.update(req.user.id, id, dto);
  }

  @Post('users/:id/transfer-admin')
  @RequirePermission('employee', 'update')
  transferAdmin(@Req() req, @Param('id') id: string) {
    return this.users.transferAdmin(req.user.id, id);
  }

  @Get('courses')
  @RequirePermission('course', 'view')
  getAllCourses(@Query() query: AdminCoursesQueryDto) {
    return this.adminService.getAllCourses(query);
  }

  @Get('courses/:id')
  @RequirePermission('course', 'view')
  getCourseById(@Param('id') id: string) {
    return this.adminService.getCourseById(id);
  }

  @Post('courses')
  @RequirePermission('course', 'create')
  createCourse(@Req() req, @Body() createCourseDto: CreateCourseDto) {
    return this.adminService.createCourse(req.user.id, createCourseDto);
  }

  @Patch('courses/:id')
  @RequirePermission('course', 'update')
  updateCourse(
    @Req() req,
    @Param('id') id: string,
    @Body() updateData: UpdateCourseDto,
  ) {
    return this.adminService.updateCourse(req.user.id, id, updateData);
  }

  @Patch('courses/:id/status')
  @RequirePermission('course', 'update')
  updateCourseStatus(
    @Req() req,
    @Param('id') id: string,
    @Body() dto: UpdateCourseStatusDto,
  ) {
    return this.adminService.updateCourseStatus(
      req.user.id,
      id,
      dto.status,
      dto.isPublic,
    );
  }

  @Post('courses/:id/duplicate')
  @RequirePermission('course', 'create')
  duplicateCourse(@Req() req, @Param('id') id: string) {
    return this.adminService.duplicateCourse(req.user.id, id);
  }

  @Delete('courses/:id')
  @RequirePermission('course', 'delete')
  deleteCourse(@Req() req, @Param('id') id: string) {
    return this.adminService.deleteCourse(req.user.id, id);
  }

  @Get('lessons')
  @RequirePermission('course', 'view')
  getAllLessons() {
    return this.adminService.getAllLessons();
  }

  @Post('lessons')
  @RequirePermission('course', 'update')
  createLesson(@Req() req, @Body() createLessonDto: CreateLessonDto) {
    return this.adminService.createLesson(req.user.id, createLessonDto);
  }

  @Patch('lessons/:id')
  @RequirePermission('course', 'update')
  updateLesson(
    @Req() req,
    @Param('id') id: string,
    @Body() updateData: UpdateLessonDto,
  ) {
    return this.adminService.updateLesson(req.user.id, id, updateData);
  }

  @Delete('lessons/:id')
  @RequirePermission('course', 'update')
  deleteLesson(@Req() req, @Param('id') id: string) {
    return this.adminService.deleteLesson(req.user.id, id);
  }
}
