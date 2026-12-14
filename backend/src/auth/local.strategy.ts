import { Strategy } from 'passport-local';
import { PassportStrategy } from '@nestjs/passport';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { extractClientIp } from '../audit/audit.service';

@Injectable()
export class LocalStrategy extends PassportStrategy(Strategy) {
  constructor(private authService: AuthService) {
    super({ passReqToCallback: true });
  }

  async validate(req: any, username: string, password: string): Promise<any> {
    const user = await this.authService.validateUser(
      username,
      password,
      extractClientIp(req),
    );
    if (!user) {
      throw new UnauthorizedException();
    }
    return user;
  }
}
