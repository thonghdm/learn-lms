import {
  CanActivate,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

@Injectable()
export class PrivateOrganizationsGuard implements CanActivate {
  canActivate(): boolean {
    if (process.env.PRIVATE_ORGANIZATIONS_ENABLED === 'true') {
      return true;
    }
    throw new NotFoundException('Private organizations module is disabled');
  }
}
