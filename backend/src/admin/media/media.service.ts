import { getCourseLessonLockChecker } from '../../progress/course-gate.util';
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { MediaAsset, MediaCategory } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { Db, hasPermission, RbacService } from '../../rbac/rbac.service';
import {
  MediaQueryDto,
  TransferAssetsDto,
  UploadMediaDto,
} from './dto/media.dto';
import { MediaFilesService, StoredAssetFile } from './media-files.service';
import { MediaFoldersService } from './media-folders.service';
import { validateMediaFile } from './media-file-policy';
import type { StorageFile } from '../../media-storage/media-storage.service';

export const assetUrl = (id: string) => `/media/assets/${id}`;
export const serializeAsset = (asset: MediaAsset, inUse = false) => ({
  ...asset,
  sizeBytes: Number(asset.sizeBytes),
  url: assetUrl(asset.id),
  inUse,
});
@Injectable()
export class MediaService {
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
    private readonly files: MediaFilesService,
    private readonly folders: MediaFoldersService,
  ) {}
  async get(id: string, db: Db = this.db) {
    const asset = await db.mediaAsset.findUnique({ where: { id } });
    if (!asset) throw new NotFoundException('Media asset not found');
    return asset;
  }
  async inUse(asset: MediaAsset, db: Db = this.db) {
    if (asset.ownerCourseId !== null) return true;
    const url = assetUrl(asset.id);
    const lessons = await db.lesson.count({
      where: this.lessonReferences(asset.id),
    });
    return lessons > 0 || this.hasOtherReference(url, db, false);
  }

  private lessonReferences(id: string) {
    return {
      OR: [
        { videoUrl: { contains: assetUrl(id) } },
        { content: { contains: assetUrl(id) } },
        { primaryMediaId: id },
        { attachmentMediaIds: { array_contains: [id] } },
      ],
    };
  }

  async forViewer(id: string, userId?: string) {
    const asset = await this.get(id);
    const lessons = await this.db.lesson.findMany({
      where: this.lessonReferences(id),
      select: {
        courseId: true,
        order: true,
        course: { select: { organizationId: true } },
      },
    });
    if (
      (!lessons.length && asset.ownerCourseId === null) ||
      (await this.hasOtherReference(assetUrl(id), this.db, true))
    )
      return asset;
    if (!lessons.length && asset.ownerCourseId !== null) {
      if (userId) {
        if (hasPermission(await this.rbac.user(userId), 'media', 'view'))
          return asset;
        const ownedEnrollment = await this.db.enrollment.findFirst({
          where: {
            userId,
            courseId: asset.ownerCourseId,
            status: 'ACTIVE',
            course: { organizationId: 'default-academic', status: 'PUBLISHED' },
            user: {
              active: true,
              memberships: {
                some: { organizationId: 'default-academic', active: true },
              },
            },
          },
          select: { id: true },
        });
        if (ownedEnrollment) return asset;
      }
      throw new NotFoundException('Media asset not found');
    }
    const academic = lessons.filter(
      (l) => l.course.organizationId === 'default-academic',
    );
    if (userId && academic.length) {
      if (hasPermission(await this.rbac.user(userId), 'media', 'view'))
        return asset;
      const enrollments = await this.db.enrollment.findMany({
        where: {
          userId,
          status: 'ACTIVE',
          courseId: { in: academic.map((l) => l.courseId) },
          course: { organizationId: 'default-academic', status: 'PUBLISHED' },
          user: {
            active: true,
            memberships: {
              some: { organizationId: 'default-academic', active: true },
            },
          },
        },
        select: { courseId: true },
      });
      for (const { courseId } of enrollments) {
        const locked = await getCourseLessonLockChecker(
          this.db,
          userId,
          courseId,
        );
        if (academic.some((l) => l.courseId === courseId && !locked(l.order)))
          return asset;
      }
    }
    throw new NotFoundException('Media asset not found');
  }

  private async hasOtherReference(url: string, db: Db, publicOnly: boolean) {
    const [courses, programs] = await Promise.all([
      db.course.count({
        where: {
          ...(publicOnly && {
            organizationId: 'default-academic',
            isPublic: true,
            status: 'PUBLISHED',
          }),
          imageUrl: { endsWith: url },
        },
      }),
      db.learningProgram.count({
        where: {
          ...(publicOnly && { status: 'PUBLISHED' }),
          coverUrl: { endsWith: url },
        },
      }),
    ]);
    const [settings, templates] = await Promise.all([
      db.siteSettings.count({
        where: {
          OR: [
            'logoUrl',
            'defaultCourseCoverUrl',
            'defaultProgramCoverUrl',
            'watermarkImageUrl',
          ].map((field) => ({ [field]: { endsWith: url } })),
        },
      }),
      publicOnly
        ? 0
        : db.certificateTemplate.count({
            where: { backgroundUrl: { endsWith: url } },
          }),
    ]);
    return courses > 0 || programs > 0 || settings > 0 || templates > 0;
  }
  private async usedAssetIds(assets: MediaAsset[]) {
    if (!assets.length) return new Set<string>();
    const [courses, lessons, programs] = await Promise.all([
      this.db.course.findMany({
        where: { imageUrl: { contains: '/media/assets/' } },
        select: { imageUrl: true },
      }),
      this.db.lesson.findMany({
        select: {
          videoUrl: true,
          primaryMediaId: true,
          attachmentMediaIds: true,
        },
      }),
      this.db.learningProgram.findMany({
        where: { coverUrl: { contains: '/media/assets/' } },
        select: { coverUrl: true },
      }),
    ]);
    const [settings, templates] = await Promise.all([
      this.db.siteSettings.findMany(),
      this.db.certificateTemplate.findMany({ select: { backgroundUrl: true } }),
    ]);
    const refs = [
      ...settings.flatMap((s) =>
        [
          s.logoUrl,
          s.defaultCourseCoverUrl,
          s.defaultProgramCoverUrl,
          s.watermarkImageUrl,
        ].filter((v): v is string => typeof v === 'string'),
      ),
      ...templates.map((t) => t.backgroundUrl ?? ''),
      ...courses.map((c) => c.imageUrl ?? ''),
      ...lessons.map((l) => l.videoUrl ?? ''),
      ...programs.map((p) => p.coverUrl ?? ''),
    ];
    const direct = new Set(
      lessons.flatMap((l) => [
        l.primaryMediaId,
        ...(Array.isArray(l.attachmentMediaIds) ? l.attachmentMediaIds : []),
      ]),
    );
    return new Set(
      assets
        .filter(
          (a) =>
            direct.has(a.id) ||
            refs.some((ref) => ref.endsWith(assetUrl(a.id))),
        )
        .map((a) => a.id),
    );
  }

  async list(query: MediaQueryDto) {
    const folderId = query.folderId ?? null;
    const currentFolder = folderId
      ? await this.folders.get(this.db, folderId)
      : null;
    const breadcrumbs: { id: string; name: string }[] = [];
    let cursor = currentFolder;
    while (cursor) {
      breadcrumbs.unshift({ id: cursor.id, name: cursor.name });
      cursor = cursor.parentId
        ? await this.folders.get(this.db, cursor.parentId)
        : null;
    }
    const [folders, assets, groups] = await Promise.all([
      this.db.mediaFolder.findMany({
        where: {
          parentId: folderId,
          ...(query.search
            ? { name: { contains: query.search, mode: 'insensitive' } }
            : {}),
        },
        include: { _count: { select: { assets: true, children: true } } },
        orderBy: [{ isLocked: 'desc' }, { name: 'asc' }],
      }),
      this.db.mediaAsset.findMany({
        where: {
          folderId,
          ...(query.search
            ? { originalName: { contains: query.search, mode: 'insensitive' } }
            : {}),
          ...(query.category ? { category: query.category } : {}),
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      }),
      this.db.mediaAsset.groupBy({
        by: ['category'],
        _sum: { sizeBytes: true },
      }),
    ]);
    const usedIds = await this.usedAssetIds(assets);
    const breakdownByCategory = Object.fromEntries(
      Object.values(MediaCategory).map((category) => [
        category,
        Number(
          groups.find((group) => group.category === category)?._sum.sizeBytes ??
            0n,
        ),
      ]),
    );
    return {
      breadcrumbs,
      currentFolder,
      folders: folders.map(({ _count, ...folder }) => ({
        ...folder,
        assetCount: _count.assets,
        childCount: _count.children,
      })),
      assets: assets.map((asset) =>
        serializeAsset(
          asset,
          asset.ownerCourseId !== null || usedIds.has(asset.id),
        ),
      ),
      storageSummary: {
        totalBytes: Object.values(breakdownByCategory).reduce(
          (sum, size) => sum + size,
          0,
        ),
        breakdownByCategory,
      },
    };
  }
  async upload(input: StorageFile, dto: UploadMediaDto, actorId: string) {
    const file = validateMediaFile(input);
    if (dto.folderId) await this.folders.get(this.db, dto.folderId);
    const stored = await this.files.upload(file);
    try {
      return await this.rbac.mutate(async (db) => {
        if (dto.folderId) await this.folders.get(db, dto.folderId);
        const asset = await db.mediaAsset.create({
          data: {
            ...stored,
            folderId: dto.folderId ?? null,
            originalName: file.originalname,
            mimeType: file.mimetype,
            sizeBytes: BigInt(file.buffer.length),
            category: dto.category ?? MediaCategory.MEDIA,
            createdById: actorId,
          },
        });
        return serializeAsset(asset);
      });
    } catch (error) {
      await this.files.remove(stored);
      throw error;
    }
  }
  move(dto: TransferAssetsDto) {
    return this.rbac.mutate(async (db) => {
      if (dto.targetFolderId) await this.folders.get(db, dto.targetFolderId);
      const assets = await db.mediaAsset.findMany({
        where: { id: { in: dto.assetIds } },
      });
      if (assets.length !== dto.assetIds.length)
        throw new NotFoundException('One or more media assets were not found');
      await db.mediaAsset.updateMany({
        where: { id: { in: dto.assetIds } },
        data: { folderId: dto.targetFolderId },
      });
      return {
        moved: assets.length,
        assetIds: dto.assetIds,
        targetFolderId: dto.targetFolderId,
      };
    });
  }
  async copy(dto: TransferAssetsDto, actorId: string) {
    if (dto.targetFolderId) await this.folders.get(this.db, dto.targetFolderId);
    const sources = await this.db.mediaAsset.findMany({
      where: { id: { in: dto.assetIds } },
    });
    if (sources.length !== dto.assetIds.length)
      throw new NotFoundException('One or more media assets were not found');
    const stored: StoredAssetFile[] = [];
    try {
      // Remote transfers must not hold the tenant's database lock.
      for (const source of sources) stored.push(await this.files.copy(source));
      return await this.rbac.mutate(async (db) => {
        if (dto.targetFolderId) await this.folders.get(db, dto.targetFolderId);
        if (
          (await db.mediaAsset.count({
            where: { id: { in: dto.assetIds } },
          })) !== sources.length
        )
          throw new NotFoundException(
            'One or more media assets were not found',
          );
        const copies: ReturnType<typeof serializeAsset>[] = [];
        for (const [index, source] of sources.entries()) {
          const file = stored[index];
          const asset = await db.mediaAsset.create({
            data: {
              ...file,
              folderId: dto.targetFolderId,
              originalName: source.originalName,
              mimeType: source.mimeType,
              sizeBytes: source.sizeBytes,
              category: source.category,
              createdById: actorId,
            },
          });
          copies.push(serializeAsset(asset));
        }
        return { items: copies };
      });
    } catch (error) {
      await Promise.allSettled(stored.map((file) => this.files.remove(file)));
      throw error;
    }
  }
  remove(id: string, expiredOnly = false) {
    return this.rbac.mutate(async (db) => {
      const asset = await this.get(id, db);
      // The legacy course/lesson APIs store string URLs; table locks protect the usage check from concurrent writes.
      await db.$executeRaw`LOCK TABLE "Course", "Lesson", "LearningProgram", "SiteSettings", "CertificateTemplate" IN SHARE MODE`;
      if (
        expiredOnly &&
        (!asset.scheduledDeleteAt || asset.scheduledDeleteAt > new Date())
      )
        return { deleted: false, id };
      if (await this.inUse(asset, db)) {
        if (expiredOnly) return { deleted: false, id };
        throw new ConflictException('Media asset is in use');
      }
      await this.files.remove(asset);
      await db.mediaAsset.delete({ where: { id } });
      return { deleted: true, id };
    });
  }
}
