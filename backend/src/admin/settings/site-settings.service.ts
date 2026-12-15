import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { RbacService } from '../../rbac/rbac.service';
import { finalizeTemporaryMediaAssets } from '../media/media-finalization.helper';
import { CertificateSettingsDto, SiteSettingsDto } from './settings.dto';
@Injectable()
export class SiteSettingsService {
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
  ) {}
  get() {
    return this.db.siteSettings.upsert({
      where: { id: 'default' },
      create: { id: 'default' },
      update: {},
    });
  }
  async publicSettings() {
    const { id, updatedAt, autoIssueCertificates, ...display } =
      await this.get();
    return display;
  }
  update(dto: SiteSettingsDto | CertificateSettingsDto, actorId?: string) {
    return this.rbac.mutate(async (db) => {
      if (actorId && 'logoUrl' in dto) {
        await finalizeTemporaryMediaAssets(db, actorId, {
          texts: [
            dto.logoUrl,
            dto.defaultCourseCoverUrl,
            dto.defaultProgramCoverUrl,
            dto.watermarkImageUrl,
          ],
        });
      }
      return db.siteSettings.upsert({
        where: { id: 'default' },
        create: { id: 'default', ...dto },
        update: dto,
      });
    });
  }
  reset() {
    return this.rbac.mutate(async (db) => {
      await db.siteSettings.deleteMany({ where: { id: 'default' } });
      return db.siteSettings.create({ data: { id: 'default' } });
    });
  }
}
