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
import { NotificationSettingsService } from './notification-settings.service';
import { NotificationSettingsDto } from './settings.dto';
@Controller('admin/notification-settings')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class NotificationSettingsController {
  constructor(private readonly service: NotificationSettingsService) {}

  @Get() @RequirePermission('notification_settings', 'view') get() {
    return this.service.get();
  }
  @Patch() @RequirePermission('notification_settings', 'update') update(
    @Body() dto: NotificationSettingsDto,
  ) {
    return this.service.update(dto);
  }
}
