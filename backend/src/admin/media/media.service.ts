import { getCourseLessonLockChecker } from '../../progress/course-gate.util';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { MediaAsset, MediaCategory } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { Db, hasPermission, RbacService } from '../../rbac/rbac.service';
import {
  MediaQueryDto,
  TransferAssetsDto,
  UPLOADABLE_MEDIA_CATEGORIES,
  UploadMediaDto,
} from './dto/media.dto';
import { MediaFilesService, StoredAssetFile } from './media-files.service';
import { MediaFoldersService } from './media-folders.service';
import { validateMediaFile } from './media-file-policy';
import { safeRollbackStoredFile } from './media-rollback.helper';
import type { StorageFile } from '../../media-storage/media-storage.service';
import {
  StorageKeyContext,
  StorageKeyFactory,
} from '../../media-storage/storage-key.factory';

export const assetUrl = (id: string) => `/media/assets/${id}`;
export const serializeAsset = (asset: MediaAsset, inUse = false) => ({
  ...asset,
  sizeBytes: Number(asset.sizeBytes),
  url: assetUrl(asset.id),
  inUse,
});
const TEMP_UPLOAD_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const IMAGE_PURPOSES = new Set([
  'LIBRARY_IMAGE',
  'COURSE_COVER',
  'LESSON_IMAGE',
  'PROGRAM_COVER',
  'CERTIFICATE_TEMPLATE',
  'USER_AVATAR',
  'SITE_LOGO',
  'SITE_BANNER',
]);
const VIDEO_PURPOSES = new Set(['LIBRARY_VIDEO', 'LESSON_VIDEO']);

@Injectable()
export class MediaService {
  private readonly keyFactory: StorageKeyFactory;
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
    private readonly files: MediaFilesService,
    private readonly folders: MediaFoldersService,
    @Optional() keyFactory?: StorageKeyFactory,
  ) {
    this.keyFactory = keyFactory ?? new StorageKeyFactory();
  }
  async get(id: string, db: Db = this.db) {
    const asset = await db.mediaAsset.findUnique({ where: { id } });
    if (!asset) throw new NotFoundException('Media asset not found');
    return asset;
  }
  async hasPhysicalStorageReference(asset: MediaAsset, db: Db = this.db) {
    const [
      siblingAsset,
      homeworkAttempt,
      homeworkAttachment,
      proctorSession,
      learnerAttendance,
      externalCertificate,
    ] = await Promise.all([
      db.mediaAsset?.findFirst
        ? db.mediaAsset.findFirst({
            where: {
              id: { not: asset.id },
              storageKey: asset.storageKey,
              storageDriver: asset.storageDriver,
            },
            select: { id: true },
          })
        : null,
      db.homeworkSubmissionAttempt.findFirst({
        where: {
          storageKey: asset.storageKey,
          storageDriver: asset.storageDriver,
        },
        select: { id: true },
      }),
      db.homeworkAssignmentAttachment.findFirst({
        where: {
          storageKey: asset.storageKey,
          storageDriver: asset.storageDriver,
        },
        select: { id: true },
      }),
      db.offlineSession.findFirst({
        where: {
          proctorSignatureKey: asset.storageKey,
          proctorSignatureDriver: asset.storageDriver,
        },
        select: { id: true },
      }),
      db.offlineAttendance.findFirst({
        where: {
          learnerSignatureKey: asset.storageKey,
          learnerSignatureDriver: asset.storageDriver,
        },
        select: { id: true },
      }),
      asset.storageDriver === 'local'
        ? db.certificate.findFirst({
            where: { fileStorageKey: asset.storageKey },
            select: { id: true },
          })
        : null,
    ]);
    return Boolean(
      siblingAsset ||
        homeworkAttempt ||
        homeworkAttachment ||
        proctorSession ||
        learnerAttendance ||
        externalCertificate,
    );
  }
  async inUse(asset: MediaAsset, db: Db = this.db) {
    if (asset.ownerCourseId !== null) return true;
    const url = assetUrl(asset.id);
    const [lessons, other, physical] = await Promise.all([
      db.lesson.count({
        where: this.lessonReferences(asset.id),
      }),
      this.hasOtherReference(url, db, false),
      this.hasPhysicalStorageReference(asset, db),
    ]);
    return lessons > 0 || other || physical;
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

  private async getActiveAcademicActor(userId?: string, db: Db = this.db) {
    if (!userId) return null;
    try {
      const actor = await this.rbac.user(userId, db);
      if (!actor.active) return null;
      const membership = await db.membership.findFirst({
        where: {
          userId,
          organizationId: 'default-academic',
          active: true,
        },
        select: { id: true },
      });
      return membership ? actor : null;
    } catch (error) {
      if (error instanceof NotFoundException) return null;
      throw error;
    }
  }

  async requireAcademicActor(actorId: string, db: Db = this.db) {
    const actor = await this.rbac.user(actorId, db);
    if (!actor.active) {
      throw new ForbiddenException('Active account required');
    }
    const membership = await db.membership.findFirst({
      where: {
        userId: actorId,
        organizationId: 'default-academic',
        active: true,
      },
      select: { id: true },
    });
    if (!membership) {
      throw new ForbiddenException('Active academic membership required');
    }
    return actor;
  }

  async assertSystemAdmin(actorId: string) {
    const actor = await this.requireAcademicActor(actorId, this.db);
    this.rbac.assertSystemAdmin(actor);
    return actor;
  }

  async forViewer(id: string, userId?: string) {
    const asset = await this.get(id);
    const url = assetUrl(id);
    const actor = await this.getActiveAcademicActor(userId);
    if (asset.category !== MediaCategory.MEDIA) {
      if (!actor) throw new NotFoundException('Media asset not found');
      const isSystemAdmin = actor.userRoles.some((r) => r.role.isSystemAdmin);
      if (
        asset.category === MediaCategory.ATTENDANCE_SIGNATURE ||
        asset.category === MediaCategory.HOMEWORK_SIGNATURE
      ) {
        if (!isSystemAdmin) throw new NotFoundException('Media asset not found');
        return asset;
      }
      if (!hasPermission(actor, 'media', 'view')) {
        throw new NotFoundException('Media asset not found');
      }
      return asset;
    }
    if (asset.scheduledDeleteAt !== null) {
      if (
        actor &&
        (asset.createdById === actor.id || hasPermission(actor, 'media', 'view'))
      ) {
        return asset;
      }
      throw new NotFoundException('Media asset not found');
    }
    if (await this.hasOtherReference(url, this.db, true)) {
      return asset;
    }
    const lessons = await this.db.lesson.findMany({
      where: this.lessonReferences(id),
      select: {
        courseId: true,
        order: true,
        course: { select: { organizationId: true } },
      },
    });
    if (!lessons.length && asset.ownerCourseId === null) {
      const [privateCourse, privateProgram, templateRef] = await Promise.all([
        this.db.course.findFirst({
          where: { imageUrl: { endsWith: url }, organizationId: 'default-academic' },
          select: { id: true, status: true },
        }),
        this.db.learningProgram.findFirst({
          where: { coverUrl: { endsWith: url } },
          select: { id: true },
        }),
        this.db.certificateTemplate.findFirst({
          where: { backgroundUrl: { endsWith: url } },
          select: { id: true },
        }),
      ]);
      if (privateCourse || privateProgram || templateRef) {
        if (!actor) throw new NotFoundException('Media asset not found');
        if (hasPermission(actor, 'media', 'view') || templateRef) {
          return asset;
        }
        if (privateCourse && privateCourse.status === 'PUBLISHED') {
          const enrolled = await this.db.enrollment.findFirst({
            where: {
              userId: actor.id,
              courseId: privateCourse.id,
              status: 'ACTIVE',
            },
            select: { id: true },
          });
          if (enrolled) return asset;
        }
        throw new NotFoundException('Media asset not found');
      }
      return asset;
    }
    if (!lessons.length && asset.ownerCourseId !== null) {
      if (actor) {
        if (hasPermission(actor, 'media', 'view')) return asset;
        const ownedEnrollment = await this.db.enrollment.findFirst({
          where: {
            userId: actor.id,
            courseId: asset.ownerCourseId,
            status: 'ACTIVE',
            course: { organizationId: 'default-academic', status: 'PUBLISHED' },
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
    if (actor && academic.length) {
      if (hasPermission(actor, 'media', 'view')) return asset;
      const enrollments = await this.db.enrollment.findMany({
        where: {
          userId: actor.id,
          status: 'ACTIVE',
          courseId: { in: academic.map((l) => l.courseId) },
          course: { organizationId: 'default-academic', status: 'PUBLISHED' },
        },
        select: { courseId: true },
      });
      for (const { courseId } of enrollments) {
        const locked = await getCourseLessonLockChecker(
          this.db,
          actor.id,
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
    const [settings, templates, announcements] = await Promise.all([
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
      !publicOnly && db.announcement?.count
        ? db.announcement.count({
            where: { contentHtml: { contains: url } },
          })
        : 0,
    ]);
    return courses > 0 || programs > 0 || settings > 0 || templates > 0 || announcements > 0;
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
          content: true,
          primaryMediaId: true,
          attachmentMediaIds: true,
        },
      }),
      this.db.learningProgram.findMany({
        where: { coverUrl: { contains: '/media/assets/' } },
        select: { coverUrl: true },
      }),
    ]);
    const [settings, templates, announcements] = await Promise.all([
      this.db.siteSettings.findMany(),
      this.db.certificateTemplate.findMany({ select: { backgroundUrl: true } }),
      this.db.announcement?.findMany
        ? this.db.announcement.findMany({
            where: { contentHtml: { contains: '/media/assets/' } },
            select: { contentHtml: true },
          })
        : Promise.resolve([]),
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
    const htmlRefs = [
      ...lessons.map((l) => l.content ?? ''),
      ...announcements.map((a) => a.contentHtml ?? ''),
    ];
    const direct = new Set(
      lessons.flatMap((l) => [
        l.primaryMediaId,
        ...(Array.isArray(l.attachmentMediaIds) ? l.attachmentMediaIds : []),
      ]),
    );
    return new Set(
      assets
        .filter((a) => {
          const url = assetUrl(a.id);
          return (
            direct.has(a.id) ||
            refs.some((ref) => ref.endsWith(url)) ||
            htmlRefs.some((html) => html.includes(url))
          );
        })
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
  private async resolveUploadRouting(
    file: StorageFile,
    dto: UploadMediaDto,
    actorId?: string,
    db: Db = this.db,
  ): Promise<{ context: StorageKeyContext; scheduledDeleteAt: Date | null }> {
    const workspaceId = 'default-academic';
    const tempExpiry = new Date(Date.now() + TEMP_UPLOAD_TTL_MS);
    if (
      dto.category &&
      !UPLOADABLE_MEDIA_CATEGORIES.includes(
        dto.category as (typeof UPLOADABLE_MEDIA_CATEGORIES)[number],
      )
    ) {
      throw new BadRequestException('Upload category is restricted');
    }
    const actor = actorId
      ? await this.requireAcademicActor(actorId, db)
      : null;
    if (actor && !hasPermission(actor, 'media', 'create')) {
      throw new ForbiddenException('Missing media:create permission');
    }
    if (!dto.purpose) {
      return {
        context: {
          purpose: this.keyFactory.resolveLibraryPurpose(file.mimetype),
          workspaceId,
        },
        scheduledDeleteAt: null,
      };
    }
    if (IMAGE_PURPOSES.has(dto.purpose) && !file.mimetype.startsWith('image/')) {
      throw new BadRequestException(
        'Image file required for selected upload purpose',
      );
    }
    if (VIDEO_PURPOSES.has(dto.purpose) && !file.mimetype.startsWith('video/')) {
      throw new BadRequestException(
        'Video file required for selected upload purpose',
      );
    }
    switch (dto.purpose) {
      case 'COURSE_COVER': {
        if (
          actor &&
          !(dto.courseId
            ? hasPermission(actor, 'course', 'update')
            : hasPermission(actor, 'course', 'create') ||
              hasPermission(actor, 'course', 'update'))
        ) {
          throw new ForbiddenException('Missing course permission');
        }
        if (!dto.courseId) {
          return {
            context: { purpose: 'TEMPORARY', workspaceId },
            scheduledDeleteAt: tempExpiry,
          };
        }
        const course = await db.course.findFirst({
          where: { id: dto.courseId, organizationId: workspaceId },
          select: { id: true },
        });
        if (!course) throw new NotFoundException('Course not found');
        return {
          context: {
            purpose: 'COURSE_COVER',
            workspaceId,
            courseId: course.id,
          },
          scheduledDeleteAt: null,
        };
      }
      case 'LESSON_VIDEO':
      case 'LESSON_IMAGE':
      case 'LESSON_ATTACHMENT': {
        if (
          actor &&
          !(dto.courseId
            ? hasPermission(actor, 'course', 'update')
            : hasPermission(actor, 'course', 'create') ||
              hasPermission(actor, 'course', 'update'))
        ) {
          throw new ForbiddenException('Missing course permission');
        }
        if (dto.lessonId && !dto.courseId) {
          throw new BadRequestException(
            'courseId is required when lessonId is provided',
          );
        }
        if (dto.courseId && dto.lessonId) {
          const lesson = await db.lesson.findFirst({
            where: {
              id: dto.lessonId,
              courseId: dto.courseId,
              course: { organizationId: workspaceId },
            },
            select: { id: true },
          });
          if (!lesson) throw new NotFoundException('Lesson not found');
          return {
            context: {
              purpose: dto.purpose,
              workspaceId,
              courseId: dto.courseId,
              lessonId: lesson.id,
            },
            scheduledDeleteAt: null,
          };
        }
        if (dto.courseId) {
          const course = await db.course.findFirst({
            where: { id: dto.courseId, organizationId: workspaceId },
            select: { id: true },
          });
          if (!course) throw new NotFoundException('Course not found');
        }
        return {
          context: { purpose: 'TEMPORARY', workspaceId },
          scheduledDeleteAt: tempExpiry,
        };
      }
      case 'PROGRAM_COVER': {
        if (
          actor &&
          !(dto.programId
            ? hasPermission(actor, 'course', 'update')
            : hasPermission(actor, 'course', 'create') ||
              hasPermission(actor, 'course', 'update'))
        ) {
          throw new ForbiddenException('Missing course permission');
        }
        if (!dto.programId) {
          return {
            context: { purpose: 'TEMPORARY', workspaceId },
            scheduledDeleteAt: tempExpiry,
          };
        }
        const program = await db.learningProgram.findFirst({
          where: {
            id: dto.programId,
            courses: { every: { course: { organizationId: workspaceId } } },
          },
          select: { id: true },
        });
        if (!program) throw new NotFoundException('Learning program not found');
        return {
          context: {
            purpose: 'PROGRAM_COVER',
            workspaceId,
            programId: program.id,
          },
          scheduledDeleteAt: null,
        };
      }
      case 'CERTIFICATE_TEMPLATE': {
        if (
          actor &&
          !hasPermission(actor, 'certificate', 'create') &&
          !hasPermission(actor, 'site_settings', 'update')
        ) {
          throw new ForbiddenException('Missing certificate template permission');
        }
        return {
          context: { purpose: 'CERTIFICATE_TEMPLATE', workspaceId },
          scheduledDeleteAt: null,
        };
      }
      case 'SITE_LOGO':
      case 'SITE_BANNER': {
        if (actor && !hasPermission(actor, 'site_settings', 'update')) {
          throw new ForbiddenException('Missing site settings permission');
        }
        return {
          context: { purpose: dto.purpose, workspaceId },
          scheduledDeleteAt: null,
        };
      }
      case 'USER_AVATAR': {
        if (!dto.userId) {
          throw new BadRequestException('userId is required for USER_AVATAR');
        }
        if (actor && dto.userId !== actorId) {
          if (!hasPermission(actor, 'employee', 'update')) {
            throw new ForbiddenException('Missing employee:update permission');
          }
          const targetActor = await this.rbac.user(dto.userId, db);
          this.rbac.assertCanControl(actor, targetActor);
        }
        const user = await db.user.findFirst({
          where: {
            id: dto.userId,
            active: true,
            memberships: {
              some: { organizationId: workspaceId, active: true },
            },
          },
          select: { id: true },
        });
        if (!user) throw new NotFoundException('User not found');
        return {
          context: { purpose: 'USER_AVATAR', workspaceId, userId: user.id },
          scheduledDeleteAt: null,
        };
      }
      case 'TEMPORARY':
        return {
          context: { purpose: 'TEMPORARY', workspaceId },
          scheduledDeleteAt: tempExpiry,
        };
      default:
        return {
          context: { purpose: dto.purpose, workspaceId },
          scheduledDeleteAt: null,
        };
    }
  }
  async upload(input: StorageFile, dto: UploadMediaDto, actorId: string) {
    const file = validateMediaFile(input);
    if (dto.folderId) await this.folders.get(this.db, dto.folderId);
    const routing = await this.resolveUploadRouting(file, dto, actorId, this.db);
    const stored = await this.files.upload(file, routing.context);
    try {
      return await this.rbac.mutate(async (db) => {
        await this.resolveUploadRouting(file, dto, actorId, db);
        if (dto.folderId) await this.folders.get(db, dto.folderId);
        const asset = await db.mediaAsset.create({
          data: {
            ...stored,
            folderId: dto.folderId ?? null,
            originalName: file.originalname,
            mimeType: file.mimetype,
            sizeBytes: BigInt(file.buffer.length),
            category: dto.category ?? MediaCategory.MEDIA,
            scheduledDeleteAt: routing.scheduledDeleteAt,
            createdById: actorId,
          },
        });
        return serializeAsset(asset);
      });
    } catch (error) {
      await safeRollbackStoredFile(this.db, this.files, stored);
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
    if (
      sources.some(
        (s) =>
          s.ownerCourseId !== null ||
          !UPLOADABLE_MEDIA_CATEGORIES.includes(
            s.category as (typeof UPLOADABLE_MEDIA_CATEGORIES)[number],
          ),
      )
    ) {
      throw new ConflictException('Restricted media assets cannot be copied');
    }
    const stored: StoredAssetFile[] = [];
    try {
      // Remote transfers must not hold the tenant's database lock.
      for (const source of sources)
        stored.push(
          await this.files.copy(source, {
            purpose: this.keyFactory.resolveLibraryPurpose(source.mimeType),
            workspaceId: 'default-academic',
          }),
        );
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
      await Promise.allSettled(
        stored.map((file) => safeRollbackStoredFile(this.db, this.files, file)),
      );
      throw error;
    }
  }
  async remove(id: string, expiredOnly = false) {
    const decision = await this.rbac.mutate(async (db) => {
      if (typeof db.$queryRaw === 'function') {
        const locked = expiredOnly
          ? await db.$queryRaw<{ id: string }[]>`
              SELECT id FROM "MediaAsset" WHERE id = ${id} FOR UPDATE SKIP LOCKED
            `
          : await db.$queryRaw<{ id: string }[]>`
              SELECT id FROM "MediaAsset" WHERE id = ${id} FOR UPDATE
            `;
        if (!locked.length) {
          if (expiredOnly) {
            return { deleted: false as const, id, unlinkTarget: null };
          }
          throw new NotFoundException('Media asset not found');
        }
      }
      const asset = await this.get(id, db);
      if (!this.files.isOwnedStorageKey(asset.storageDriver, asset.storageKey))
        throw new BadRequestException('Unmanaged storage key');
      if (
        expiredOnly &&
        (!asset.scheduledDeleteAt || asset.scheduledDeleteAt > new Date())
      )
        return { deleted: false as const, id, unlinkTarget: null };
      if (await this.inUse(asset, db)) {
        if (expiredOnly) {
          return { deleted: false as const, id, unlinkTarget: null };
        }
        throw new ConflictException('Media asset is in use');
      }
      await db.mediaAsset.delete({ where: { id } });
      return {
        deleted: true as const,
        id,
        unlinkTarget: {
          storageDriver: asset.storageDriver,
          storageKey: asset.storageKey,
        },
      };
    });
    if (decision.deleted && decision.unlinkTarget) {
      await this.files.remove(decision.unlinkTarget);
    }
    return { deleted: decision.deleted, id: decision.id };
  }
}
