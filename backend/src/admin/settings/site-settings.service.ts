import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { Prisma, WatermarkOpacity, WatermarkStyle } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { RbacService, type SessionActor } from '../../rbac/rbac.service';
import {
  collectMediaAssetIds,
  finalizeTemporaryMediaAssets,
} from '../media/media-finalization.helper';
import {
  CertificateSettingsDto,
  ResetSiteSettingsDto,
  SiteSettingsDto,
} from './settings.dto';

export const SITE_SETTINGS_DISPLAY_DEFAULTS = {
  siteName: "Let's Learn LMS",
  companySubdomain: null as string | null,
  showLogo: true,
  showLegacyOrganizationsNav: false,
  logoUrl: null as string | null,
  defaultCourseCoverUrl: null as string | null,
  defaultProgramCoverUrl: null as string | null,
  mbtiEnabled: true,
  myCoursesDefaultTab: 'PROGRAMS',
  videoIdleTimeoutSeconds: 900,
  watermarkEnabled: false,
  watermarkStyle: WatermarkStyle.DIAGONAL_TILE,
  watermarkOpacity: WatermarkOpacity.MEDIUM,
  watermarkFields: ['employeeCode', 'fullName', 'viewDate'],
  watermarkCustomText: null as string | null,
  watermarkImageUrl: null as string | null,
};

const nullableTextFields = [
  'companySubdomain',
  'logoUrl',
  'defaultCourseCoverUrl',
  'defaultProgramCoverUrl',
  'watermarkCustomText',
  'watermarkImageUrl',
] as const;

@Injectable()
export class SiteSettingsService {
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
  ) {}

  async get() {
    const existing = await this.db.siteSettings.findUnique({
      where: { id: 'default' },
    });
    if (existing) return existing;
    try {
      return await this.db.siteSettings.create({ data: { id: 'default' } });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        return this.db.siteSettings.findUniqueOrThrow({
          where: { id: 'default' },
        });
      }
      throw error;
    }
  }

  async publicSettings() {
    const s = await this.get();
    return {
      siteName: s.siteName,
      companySubdomain: s.companySubdomain,
      showLogo: s.showLogo,
      showLegacyOrganizationsNav: s.showLegacyOrganizationsNav,
      logoUrl: s.logoUrl,
      defaultCourseCoverUrl: s.defaultCourseCoverUrl,
      defaultProgramCoverUrl: s.defaultProgramCoverUrl,
      mbtiEnabled: s.mbtiEnabled,
      myCoursesDefaultTab: s.myCoursesDefaultTab,
      videoIdleTimeoutSeconds: s.videoIdleTimeoutSeconds,
      watermarkEnabled: s.watermarkEnabled,
      watermarkStyle: s.watermarkStyle,
      watermarkOpacity: s.watermarkOpacity,
      watermarkFields: s.watermarkFields,
      watermarkCustomText: s.watermarkCustomText,
      watermarkImageUrl: s.watermarkImageUrl,
    };
  }

  private assertExpectedVersion(
    existingUpdatedAt: Date | undefined,
    expectedUpdatedAt: string | undefined,
  ) {
    if (typeof expectedUpdatedAt !== 'string' || !expectedUpdatedAt.trim()) {
      throw new BadRequestException({
        code: 'EXPECTED_UPDATED_AT_REQUIRED',
        message: 'expectedUpdatedAt is required for site settings updates',
      });
    }
    const parsed = new Date(expectedUpdatedAt);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException({
        code: 'INVALID_EXPECTED_UPDATED_AT',
        message: 'expectedUpdatedAt must be a valid ISO-8601 timestamp',
      });
    }
    if (
      !existingUpdatedAt ||
      existingUpdatedAt.toISOString() !== parsed.toISOString()
    ) {
      throw new ConflictException({
        code: 'SITE_SETTINGS_CONFLICT',
        message:
          'Site settings were modified by another session. Reload and try again.',
      });
    }
  }

  private normalizeDto(dto: SiteSettingsDto) {
    const { expectedUpdatedAt: _ignored, ...rest } = dto;
    const data: Record<string, unknown> = { ...rest };
    if (typeof data.siteName === 'string') {
      data.siteName = data.siteName.trim();
    }
    for (const key of nullableTextFields) {
      if (key in data && data[key] !== undefined) {
        data[key] =
          typeof data[key] === 'string' ? data[key].trim() || null : null;
      }
    }
    return data;
  }

  private validateEffectiveWatermark(effective: {
    watermarkEnabled: boolean;
    watermarkStyle: WatermarkStyle;
    watermarkFields: unknown;
    watermarkCustomText: string | null;
    watermarkImageUrl: string | null;
  }) {
    if (!effective.watermarkEnabled) return;
    if (
      effective.watermarkStyle === WatermarkStyle.IMAGE &&
      !effective.watermarkImageUrl
    ) {
      throw new BadRequestException({
        code: 'WATERMARK_IMAGE_REQUIRED',
        message: 'watermarkImageUrl is required when watermarkStyle is IMAGE',
      });
    }
    const fields = Array.isArray(effective.watermarkFields)
      ? effective.watermarkFields
      : [];
    const hasTextField = fields.some((field) => field !== 'image');
    if (
      !effective.watermarkImageUrl &&
      !effective.watermarkCustomText &&
      !hasTextField
    ) {
      throw new BadRequestException({
        code: 'WATERMARK_CONTENT_REQUIRED',
        message:
          'At least one watermark field, custom text, or image is required when watermark is enabled',
      });
    }
  }

  update(dto: SiteSettingsDto, actor: SessionActor) {
    return this.rbac.mutateAcademic(
      actor,
      'site_settings',
      'update',
      async (db, current) => {
        const existing = await db.siteSettings.findUnique({
          where: { id: 'default' },
        });
        this.assertExpectedVersion(existing?.updatedAt, dto.expectedUpdatedAt);

        const data = this.normalizeDto(dto);
        const effective = {
          ...SITE_SETTINGS_DISPLAY_DEFAULTS,
          ...(existing ?? {}),
          ...data,
        };
        this.validateEffectiveWatermark({
          watermarkEnabled: Boolean(effective.watermarkEnabled),
          watermarkStyle: effective.watermarkStyle,
          watermarkFields: effective.watermarkFields,
          watermarkCustomText: effective.watermarkCustomText ?? null,
          watermarkImageUrl: effective.watermarkImageUrl ?? null,
        });

        const urlFields = [
          data.logoUrl as string | null | undefined,
          data.defaultCourseCoverUrl as string | null | undefined,
          data.defaultProgramCoverUrl as string | null | undefined,
          data.watermarkImageUrl as string | null | undefined,
        ];
        const assetIds = collectMediaAssetIds({ texts: urlFields });
        if (assetIds.length > 0) {
          const assets = await db.mediaAsset.findMany({
            where: { id: { in: assetIds } },
            select: { id: true, mimeType: true },
          });
          if (assets.some((asset) => !asset.mimeType.startsWith('image/'))) {
            throw new BadRequestException(
              'Site branding and watermark assets must be images',
            );
          }
          await finalizeTemporaryMediaAssets(
            db,
            current.id,
            { texts: urlFields },
            { courseId: null },
          );
        }

        return db.siteSettings.upsert({
          where: { id: 'default' },
          create: { id: 'default', ...(data as Prisma.SiteSettingsCreateInput) },
          update: data as Prisma.SiteSettingsUpdateInput,
        });
      },
    );
  }

  updateCertificateSettings(
    dto: CertificateSettingsDto,
    actor?: SessionActor,
  ) {
    const run = async (db: Prisma.TransactionClient) =>
      db.siteSettings.upsert({
        where: { id: 'default' },
        create: {
          id: 'default',
          autoIssueCertificates: dto.autoIssueCertificates,
        },
        update: { autoIssueCertificates: dto.autoIssueCertificates },
      });
    if (actor?.sessionId) {
      return this.rbac.mutateAcademic(actor, 'certificate', 'create', run);
    }
    return this.rbac.mutate(run);
  }

  reset(actor: SessionActor, dto: ResetSiteSettingsDto) {
    return this.rbac.mutateAcademic(
      actor,
      'site_settings',
      'update',
      async (db) => {
        const existing = await db.siteSettings.findUnique({
          where: { id: 'default' },
        });
        this.assertExpectedVersion(existing?.updatedAt, dto?.expectedUpdatedAt);
        return db.siteSettings.upsert({
          where: { id: 'default' },
          create: { id: 'default', ...SITE_SETTINGS_DISPLAY_DEFAULTS },
          update: SITE_SETTINGS_DISPLAY_DEFAULTS,
        });
      },
    );
  }
}
