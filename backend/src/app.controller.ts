import { RegisterDto } from './auth/register.dto';
import {
  Controller,
  Request,
  Post,
  UseGuards,
  Get,
  Body,
  HttpCode,
} from '@nestjs/common';
import { AuthService } from './auth/auth.service';
import { AuthRateLimit, AuthRateLimitGuard } from './auth/auth-rate-limit.guard';
import { LocalAuthGuard } from './auth/local-auth.guard';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { AppService } from './app.service';
import { extractClientIp } from './audit/audit.service';

@Controller()
export class AppController {
  constructor(
    private authService: AuthService,
    private readonly appService: AppService,
  ) {}

  @UseGuards(AuthRateLimitGuard, LocalAuthGuard)
  @AuthRateLimit('login')
  @Post('auth/login')
  async login(@Request() req) {
    return this.authService.login(req.user, extractClientIp(req));
  }

  @UseGuards(AuthRateLimitGuard)
  @AuthRateLimit('register')
  @Post('auth/register')
  async register(@Request() req, @Body() registerDto: RegisterDto) {
    return this.authService.register(registerDto, extractClientIp(req));
  }

  @UseGuards(JwtAuthGuard)
  @Post('auth/logout')
  @HttpCode(200)
  async logout(@Request() req) {
    return this.authService.logout(req.user, extractClientIp(req));
  }

  @UseGuards(JwtAuthGuard)
  @Get('profile')
  getProfile(@Request() req) {
    return req.user;
  }

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Get('health')
  getHealth() {
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
    };
  }
}
