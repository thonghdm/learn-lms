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
import { SiteSettingsService } from './site-settings.service';
import { SiteSettingsDto } from './settings.dto';
@Controller('admin/settings')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class SiteSettingsController {
  constructor(private readonly service: SiteSettingsService) {}

  @Get() @RequirePermission('site_settings', 'view') get() {
    return this.service.get();
  }
  @Patch() @RequirePermission('site_settings', 'update') update(
    @Body() dto: SiteSettingsDto,
    @Req() req: { user: { id: string } },
  ) {
    return this.service.update(dto, req.user.id);
  }
  @Post('reset-defaults')
  @RequirePermission('site_settings', 'update')
  reset() {
    return this.service.reset();
  }
}

@Controller('site-settings')
export class PublicSiteSettingsController {
  constructor(private readonly service: SiteSettingsService) {}
  @Get('public') get() {
    return this.service.publicSettings();
  }
}
