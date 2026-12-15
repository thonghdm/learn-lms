import {
  Body,
  Controller,
  Get,
  Header,
  Patch,
  Post,
  Req,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { PermissionsGuard } from '../../rbac/permissions.guard';
import {
  AcademicAccess,
  RequirePermission,
} from '../../rbac/permissions.decorator';
import type { SessionActor } from '../../rbac/rbac.service';
import { SiteSettingsService } from './site-settings.service';
import { ResetSiteSettingsDto, SiteSettingsDto } from './settings.dto';
@Controller('admin/settings')
@AcademicAccess()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@UsePipes(
  new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  }),
)
export class SiteSettingsController {
  constructor(private readonly service: SiteSettingsService) {}

  @Header('Cache-Control', 'private, no-store')
  @Get()
  @RequirePermission('site_settings', 'view')
  async get(@Req() req: { capabilities?: Record<string, boolean> }) {
    return {
      ...(await this.service.get()),
      capabilities: req.capabilities,
    };
  }
  @Patch() @RequirePermission('site_settings', 'update') update(
    @Body() dto: SiteSettingsDto,
    @Req() req: { user: SessionActor },
  ) {
    return this.service.update(dto, req.user);
  }
  @Post('reset-defaults')
  @RequirePermission('site_settings', 'update')
  reset(
    @Req() req: { user: SessionActor },
    @Body() dto?: ResetSiteSettingsDto,
  ) {
    return this.service.reset(req.user, dto);
  }
}

@Controller('site-settings')
export class PublicSiteSettingsController {
  constructor(private readonly service: SiteSettingsService) {}
  @Header('Cache-Control', 'no-store')
  @Get('public')
  get() {
    return this.service.publicSettings();
  }
}
