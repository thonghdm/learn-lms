import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { RbacService } from '../../rbac/rbac.service';
import { NotificationSettingsDto } from './settings.dto';
@Injectable()
export class NotificationSettingsService {
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
  ) {}
  get() {
    return this.db.notificationSettings.upsert({
      where: { id: 'default' },
      create: { id: 'default' },
      update: {},
    });
  }
  update(dto: NotificationSettingsDto) {
    return this.rbac.mutate((db) =>
      db.notificationSettings.upsert({
        where: { id: 'default' },
        create: { id: 'default', ...dto },
        update: dto,
      }),
    );
  }
}
