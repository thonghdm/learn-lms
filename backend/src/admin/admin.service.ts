import { reconcileCoursePublication } from './assignments/assignment-reconciliation';
import { EnrollmentTargetsService } from './assignments/enrollment-targets.service';
import { CourseBuilderService } from './courses/course-builder.service';
import { Db, RbacService, SessionActor } from '../rbac/rbac.service';
import {
  contentSnapshot,
  validateTags,
} from './courses/course-builder.helpers';
import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { CourseStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { lockTransactionKeyShared } from '../prisma/transaction-lock';
import { createLegacyDefaultHomeworkAssignment } from '../homework/homework-default';
import { finalizeTemporaryMediaAssets } from './media/media-finalization.helper';
import { CreateCourseDto } from '../courses/dto/create-course.dto';
import { UpdateCourseDto } from '../courses/dto/update-course.dto';
import {
  assertCourseStructureEditable,
  assertOnlineChapterContentReady,
  assertSafeCourseUrl,
  deleteAcademicLessonSafe,
  deleteUnusedAcademicCourse,
  getCourseStructureProtection,
  lockAcademicCourse,
  publicationUpdate,
  requireAcademicCourseActor,
  resolveCourseStatus,
} from '../courses/academic-course-lifecycle';
import {
  MediaFilesService,
  type StoredAssetFile,
} from './media/media-files.service';
import {
  classifyTransactionFailure,
  safeRollbackStoredFile,
} from './media/media-rollback.helper';
import type { StorageKeyContext } from '../media-storage/storage-key.factory';
import { randomUUID } from 'node:crypto';
import { courseDisplayOrder } from '../courses/course-display-order';
import { CreateLessonDto } from '../lessons/dto/create-lesson.dto';
import {
  AdminCourseSort,
  AdminCoursesQueryDto,
} from './dto/admin-courses-query.dto';

const COURSE_AUTHOR_SELECT = {
  id: true,
  username: true,
  email: true,
  firstName: true,
  lastName: true,
} as const;

const ADMIN_COURSE_INCLUDE = {
  courseTags: { include: { tag: { select: { id: true, nameI18n: true } } } },
  author: { select: COURSE_AUTHOR_SELECT },
  _count: {
    select: {
      lessons: true,
      offlineSessions: true,
      enrollments: true,
      assignments: true,
      assignmentRules: true,
      enrollmentRequests: true,
      videoProgress: true,
      reviews: true,
      surveyResponses: true,
      programCourses: true,
    },
  },
} as const;

function normalizeCourseCode(code?: string | null): string | null {
  if (code === undefined || code === null) return null;
  const trimmed = code.trim().toUpperCase();
  return trimmed.length ? trimmed : null;
}

function resolveCourseOrderBy(
  sort?: AdminCourseSort,
): Prisma.CourseOrderByWithRelationInput[] {
  switch (sort) {
    case 'created_desc':
      return [{ createdAt: 'desc' }, { id: 'asc' }];
    case 'title_asc':
      return [{ title: 'asc' }, { updatedAt: 'desc' }];
    case 'title_desc':
      return [{ title: 'desc' }, { updatedAt: 'desc' }];
    case 'updated_desc':
      return [{ updatedAt: 'desc' }, { createdAt: 'desc' }];
    default:
      return courseDisplayOrder;
  }
}

function extractMediaAssetIdsFromCourse(source: {
  imageUrl: string | null;
  lessons: Array<{
    primaryMediaId: string | null;
    attachmentMediaIds: Prisma.JsonValue;
    videoUrl: string | null;
    content: string | null;
  }>;
}): string[] {
  const ids = new Set<string>();
  const scanUrl = (text: string | null | undefined) => {
    if (!text) return;
    const regex =
      /\/media\/assets\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/gi;
    for (const match of text.matchAll(regex)) {
      ids.add(match[1]);
    }
  };
  scanUrl(source.imageUrl);
  for (const lesson of source.lessons) {
    if (lesson.primaryMediaId) ids.add(lesson.primaryMediaId);
    if (Array.isArray(lesson.attachmentMediaIds)) {
      for (const raw of lesson.attachmentMediaIds) {
        if (typeof raw === 'string' && raw) ids.add(raw);
      }
    }
    scanUrl(lesson.videoUrl);
    scanUrl(lesson.content);
  }
  return [...ids];
}

function rewriteMediaUrls(
  value: string | null,
  idMap: Map<string, string>,
): string | null {
  if (!value || idMap.size === 0) return value;
  let next = value;
  for (const [oldId, newId] of idMap.entries()) {
    next = next.split(`/media/assets/${oldId}`).join(`/media/assets/${newId}`);
  }
  return next;
}

@Injectable()
export class AdminService {
  constructor(
    private prisma: PrismaService,
    private readonly builder: CourseBuilderService,
    private readonly rbac: RbacService,
    private readonly mediaFiles: MediaFilesService,
    private readonly targets: EnrollmentTargetsService,
  ) {}

  private formatAdminCourse<
    T extends {
      status: CourseStatus;
      isPublic: boolean;
      author: {
        id: string;
        username: string;
        email: string;
        firstName: string | null;
        lastName: string | null;
      };
      courseTags: { tag: { id: string; nameI18n: Prisma.JsonValue } }[];
      _count?: {
        lessons: number;
        enrollments: number;
        assignments: number;
        assignmentRules?: number;
        enrollmentRequests?: number;
        videoProgress?: number;
        reviews?: number;
        surveyResponses?: number;
        programCourses?: number;
      };
    },
  >(course: T) {
    const enrollments = course._count?.enrollments ?? 0;
    const assignments = course._count?.assignments ?? 0;
    const assignmentRules = course._count?.assignmentRules ?? 0;
    const pendingRequests = course._count?.enrollmentRequests ?? 0;
    const videoProgress = course._count?.videoProgress ?? 0;
    const reviews = course._count?.reviews ?? 0;
    const surveyResponses = course._count?.surveyResponses ?? 0;
    const programCourses = course._count?.programCourses ?? 0;
    return {
      ...course,
      _count: course._count && {
        ...course._count,
        enrollmentRequests: undefined,
        videoProgress: undefined,
        reviews: undefined,
        surveyResponses: undefined,
        programCourses: undefined,
      },
      tags: course.courseTags.map((link) => link.tag),
      instructor: course.author,
      isPublished: course.status === CourseStatus.PUBLISHED,
      canDelete:
        enrollments === 0 &&
        assignments === 0 &&
        assignmentRules === 0 &&
        pendingRequests === 0 &&
        videoProgress === 0 &&
        reviews === 0 &&
        surveyResponses === 0 &&
        programCourses === 0,
    };
  }

  private async ensureUniqueCourseCode(
    db: Db,
    code: string | null,
    excludeId?: string,
  ) {
    if (!code) return;
    const existing = await db.course.findFirst({
      where: {
        code,
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException(`Course code "${code}" is already in use.`);
    }
  }

  private async buildDuplicateCourseCode(
    db: Db,
    sourceCode: string | null,
  ): Promise<string | null> {
    if (!sourceCode) return null;
    const base = `${sourceCode.slice(0, 40)}-COPY`;
    for (let suffix = 1; suffix <= 99; suffix++) {
      const candidate = suffix === 1 ? base : `${base}-${suffix}`;
      const existing = await db.course.findUnique({
        where: { code: candidate },
        select: { id: true },
      });
      if (!existing) return candidate;
    }
    return null;
  }

  private async validateActiveAcademicUser(db: Db, userId: string) {
    const user = await db.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        active: true,
        memberships: {
          where: { organizationId: 'default-academic', active: true },
          select: { id: true },
        },
      },
    });
    if (!user) {
      throw new NotFoundException('Author not found');
    }
    if (!user.active || !user.memberships.length) {
      throw new BadRequestException(
        'Selected instructor must be an active academic member',
      );
    }
  }

  private async validateActiveCertificateTemplate(
    db: Db,
    certificateTemplateId: string,
  ) {
    const template = await db.certificateTemplate.findUnique({
      where: { id: certificateTemplateId },
      select: { id: true, status: true },
    });
    if (!template) {
      throw new NotFoundException('Certificate template not found');
    }
    if (template.status !== 'ACTIVE') {
      throw new BadRequestException(
        'Archived certificate template cannot be attached to a course',
      );
    }
  }

  async getAllCourses(query: AdminCoursesQueryDto = {}) {
    const baseWhere: Prisma.CourseWhereInput = {
      organizationId: 'default-academic',
    };
    const where: Prisma.CourseWhereInput = { ...baseWhere };

    if (query.status && query.status !== 'ALL') {
      where.status = query.status;
    }
    if (query.instructorId) {
      where.authorId = query.instructorId;
    }
    if (query.search) {
      where.OR = [
        { title: { contains: query.search, mode: 'insensitive' } },
        { code: { contains: query.search, mode: 'insensitive' } },
        { description: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    for (const key of [
      'deliveryMode',
      'enrollmentMode',
      'creationMethod',
      'primaryLanguage',
    ] as const) {
      if (query[key]) Object.assign(where, { [key]: query[key] });
    }
    if (query.tagId) where.courseTags = { some: { tagId: query.tagId } };
    const orderBy = resolveCourseOrderBy(query.sort);
    const shouldPaginate =
      query.paginated === 'true' ||
      query.page !== undefined ||
      query.pageSize !== undefined;

    if (!shouldPaginate) {
      const courses = await this.prisma.course.findMany({
        where,
        include: {
          ...ADMIN_COURSE_INCLUDE,
          lessons: { orderBy: { order: 'asc' } },
        },
        orderBy,
      });
      return courses.map((course) => this.formatAdminCourse(course));
    }

    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(50, Math.max(1, query.pageSize ?? 10));
    const skip = (page - 1) * pageSize;

    const [total, items, groupedCounts] = await Promise.all([
      this.prisma.course.count({ where }),
      this.prisma.course.findMany({
        where,
        include: ADMIN_COURSE_INCLUDE,
        orderBy,
        skip,
        take: pageSize,
      }),
      this.prisma.course.groupBy({
        by: ['status'],
        where: baseWhere,
        _count: { _all: true },
      }),
    ]);

    const counts = { all: 0, published: 0, draft: 0, archived: 0 };
    for (const row of groupedCounts) {
      const n = row._count._all;
      counts.all += n;
      if (row.status === CourseStatus.PUBLISHED) counts.published = n;
      if (row.status === CourseStatus.DRAFT) counts.draft = n;
      if (row.status === CourseStatus.ARCHIVED) counts.archived = n;
    }

    return {
      items: items.map((course) => this.formatAdminCourse(course)),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
      counts,
    };
  }

  async getCourseById(id: string) {
    const course = await this.prisma.course.findFirst({
      where: { id, organizationId: 'default-academic' },
      include: {
        ...ADMIN_COURSE_INCLUDE,
        lessons: { orderBy: { order: 'asc' } },
      },
    });

    if (!course) {
      throw new NotFoundException('Course not found');
    }

    const [builderDetail, protection] = await Promise.all([
      this.builder.detail(id),
      getCourseStructureProtection(this.prisma, course),
    ]);

    return {
      ...this.formatAdminCourse(course),
      ...builderDetail,
      structureProtected: protection.protected,
    };
  }

  async createCourse(actorId: string, createCourseDto: CreateCourseDto) {
    const {
      instructorId,
      isPublished,
      status: requestedStatus,
      isPublic: requestedIsPublic,
      code: rawCode,
      tagIds,
      ...courseData
    } = createCourseDto;

    if (
      courseData.requireAttendanceForCompletion &&
      courseData.deliveryMode !== 'OFFLINE'
    )
      throw new BadRequestException(
        'Attendance-based course completion is only supported for OFFLINE courses',
      );
    if (
      courseData.trainingHours != null &&
      courseData.deliveryMode !== 'OFFLINE'
    )
      throw new BadRequestException('Training hours require an OFFLINE course');
    assertSafeCourseUrl(courseData.imageUrl, 'image');
    const code = normalizeCourseCode(rawCode);
    const status = resolveCourseStatus(
      requestedStatus,
      isPublished,
      CourseStatus.DRAFT,
    );
    if (status !== CourseStatus.PUBLISHED && requestedIsPublic === true) {
      throw new BadRequestException({
        code: 'COURSE_PUBLIC_REQUIRES_PUBLISHED',
        message:
          'Only published courses can be publicly visible in the catalog.',
      });
    }
    if (
      status === CourseStatus.PUBLISHED &&
      (courseData.deliveryMode ?? 'ONLINE') === 'ONLINE'
    ) {
      assertOnlineChapterContentReady([]);
    }
    const isPublic =
      status === CourseStatus.PUBLISHED ? requestedIsPublic === true : false;
    const course = await this.rbac.mutate(async (db) => {
      await requireAcademicCourseActor(db, actorId, 'course', 'create');
      await this.validateActiveAcademicUser(db, instructorId);
      await this.ensureUniqueCourseCode(db, code);
      await validateTags(db, tagIds);
      if (courseData.certificateTemplateId) {
        await this.validateActiveCertificateTemplate(
          db,
          courseData.certificateTemplateId,
        );
      }
      if (courseData.surveyTemplateId) {
        await this.validateActiveSurveyTemplate(
          db,
          courseData.surveyTemplateId,
        );
      }
      await finalizeTemporaryMediaAssets(db, actorId, {
        texts: [courseData.imageUrl, courseData.description],
      });
      const created = await db.course.create({
        data: {
          code,
          deliveryMode: courseData.deliveryMode,
          enrollmentMode: courseData.enrollmentMode,
          primaryLanguage: courseData.primaryLanguage,
          trainingHours: courseData.trainingHours,
          certificationEnabled: courseData.certificationEnabled,
          requireAttendanceForCompletion:
            courseData.deliveryMode === 'OFFLINE'
              ? Boolean(courseData.requireAttendanceForCompletion)
              : false,
          certificateTemplateId: courseData.certificateTemplateId,
          surveyTemplateId: courseData.surveyTemplateId,
          courseTags: { create: (tagIds ?? []).map((tagId) => ({ tagId })) },
          publishedAt: status === CourseStatus.PUBLISHED ? new Date() : null,
          status,
          isPublic,
          organizationId: 'default-academic',
          title: courseData.title.trim(),
          imageUrl: courseData.imageUrl?.trim() || null,
          description: courseData.description.trim(),
          price: courseData.price ?? 0,
          authorId: instructorId,
        },
        include: ADMIN_COURSE_INCLUDE,
      });
      await createLegacyDefaultHomeworkAssignment(db, created);
      return created;
    });

    return this.formatAdminCourse(course);
  }

  private async validateActiveSurveyTemplate(db: Db, surveyTemplateId: string) {
    await lockTransactionKeyShared(db, 'survey-template', surveyTemplateId);
    const template = await db.surveyTemplate.findUnique({
      where: { id: surveyTemplateId },
      select: { id: true, status: true },
    });
    if (!template) {
      throw new NotFoundException('Survey template not found');
    }
    if (template.status !== 'ACTIVE') {
      throw new BadRequestException(
        'Archived survey template cannot be attached to a course',
      );
    }
  }

  async updateCourse(
    session: SessionActor,
    id: string,
    updateDto: UpdateCourseDto,
  ) {
    return this.rbac.mutateAcademic(
      session,
      'course',
      'update',
      async (db, actor) => {
        const course = await lockAcademicCourse(db, id);

        const {
          instructorId,
          isPublished,
          status: requestedStatus,
          isPublic: requestedIsPublic,
          code: rawCode,
          imageUrl,
          tagIds,
          deliveryMode,
          ...rest
        } = updateDto;

        if (deliveryMode !== undefined && deliveryMode !== course.deliveryMode)
          throw new BadRequestException('deliveryMode is immutable');
        const data: Prisma.CourseUpdateInput = {};
        if (
          rest.requireAttendanceForCompletion !== undefined &&
          rest.requireAttendanceForCompletion !==
            course.requireAttendanceForCompletion
        ) {
          if (
            rest.requireAttendanceForCompletion &&
            course.deliveryMode !== 'OFFLINE'
          ) {
            throw new BadRequestException(
              'Attendance-based course completion is only supported for OFFLINE courses',
            );
          }
          await assertCourseStructureEditable(db, course);
          data.requireAttendanceForCompletion =
            rest.requireAttendanceForCompletion;
        }
        if (rest.trainingHours != null && course.deliveryMode !== 'OFFLINE')
          throw new BadRequestException(
            'Training hours require an OFFLINE course',
          );
        assertSafeCourseUrl(imageUrl, 'image');
        if (rest.title !== undefined && !rest.title.trim()) {
          throw new BadRequestException('Course title cannot be empty');
        }
        if (rest.description !== undefined && !rest.description.trim()) {
          throw new BadRequestException('Course description cannot be empty');
        }
        if (rest.trainingHours !== undefined)
          data.trainingHours = rest.trainingHours;
        for (const key of [
          'enrollmentMode',
          'primaryLanguage',
          'certificationEnabled',
          'certificateTemplateId',
          'surveyTemplateId',
        ] as const) {
          if (rest[key] !== undefined)
            Object.assign(data, { [key]: rest[key] });
        }
        if (rest.certificateTemplateId || rest.surveyTemplateId) {
          const currentCourse = await db.course.findUnique({
            where: { id },
            select: { certificateTemplateId: true, surveyTemplateId: true },
          });
          if (
            rest.certificateTemplateId &&
            rest.certificateTemplateId !== currentCourse?.certificateTemplateId
          ) {
            await this.validateActiveCertificateTemplate(
              db,
              rest.certificateTemplateId,
            );
          }
          if (
            rest.surveyTemplateId &&
            rest.surveyTemplateId !== currentCourse?.surveyTemplateId
          ) {
            await this.validateActiveSurveyTemplate(db, rest.surveyTemplateId);
          }
        }
        if (rest.title !== undefined) data.title = rest.title.trim();
        if (rest.description !== undefined)
          data.description = rest.description.trim();
        if (rest.price !== undefined) data.price = rest.price;
        if (imageUrl !== undefined) data.imageUrl = imageUrl.trim() || null;

        if (rawCode !== undefined) {
          const normalizedCode = normalizeCourseCode(rawCode);
          await this.ensureUniqueCourseCode(db, normalizedCode, id);
          data.code = normalizedCode;
        }

        if (instructorId !== undefined) {
          await this.validateActiveAcademicUser(db, instructorId);
          data.author = { connect: { id: instructorId } };
        }

        if (
          requestedStatus !== undefined ||
          isPublished !== undefined ||
          requestedIsPublic !== undefined
        ) {
          const nextStatus = resolveCourseStatus(
            requestedStatus,
            isPublished,
            course.status,
          );
          Object.assign(
            data,
            await publicationUpdate(db, course, nextStatus, requestedIsPublic),
          );
        }

        await validateTags(db, tagIds);
        if (tagIds !== undefined) {
          await db.courseTag.deleteMany({ where: { courseId: id } });
          data.courseTags = { create: tagIds.map((tagId) => ({ tagId })) };
        }
        await finalizeTemporaryMediaAssets(db, actor.id, {
          texts: [
            typeof data.imageUrl === 'string' ? data.imageUrl : undefined,
            typeof data.description === 'string' ? data.description : undefined,
          ],
        });
        const updated = await db.course.update({
          where: { id },
          data,
          include: ADMIN_COURSE_INCLUDE,
        });

        await reconcileCoursePublication(
          db,
          this.targets,
          actor,
          course,
          updated.status,
        );
        return this.formatAdminCourse(updated);
      },
    );
  }

  async updateCourseStatus(
    session: SessionActor,
    id: string,
    status: CourseStatus,
    isPublic?: boolean,
  ) {
    return this.rbac.mutateAcademic(
      session,
      'course',
      'update',
      async (db, actor) => {
        const course = await lockAcademicCourse(db, id);
        const updated = await db.course.update({
          where: { id },
          data: await publicationUpdate(db, course, status, isPublic),
          include: ADMIN_COURSE_INCLUDE,
        });

        await reconcileCoursePublication(
          db,
          this.targets,
          actor,
          course,
          updated.status,
        );
        return this.formatAdminCourse(updated);
      },
    );
  }

  async duplicateCourse(actorId: string, id: string) {
    const preSource = await this.prisma.course.findFirst({
      where: { id, organizationId: 'default-academic' },
      select: {
        id: true,
        imageUrl: true,
        lessons: {
          select: {
            id: true,
            primaryMediaId: true,
            attachmentMediaIds: true,
            videoUrl: true,
            content: true,
          },
        },
      },
    });
    if (!preSource) {
      throw new NotFoundException('Course not found');
    }
    const newCourseId = randomUUID();
    const lessonIdMap = new Map<string, string>(
      preSource.lessons.map((lesson) => [lesson.id, randomUUID()]),
    );
    const referencedMediaIds = extractMediaAssetIdsFromCourse(preSource);
    const preAssets = referencedMediaIds.length
      ? await this.prisma.mediaAsset.findMany({
          where: { id: { in: referencedMediaIds } },
        })
      : [];
    const copiedFiles = new Map<
      string,
      {
        stored: StoredAssetFile;
        source: (typeof preAssets)[number];
      }
    >();
    const resolveDuplicateContext = (
      asset: (typeof preAssets)[number],
    ): StorageKeyContext => {
      const assetPath = `/media/assets/${asset.id}`;
      if (preSource.imageUrl?.includes(assetPath)) {
        return {
          purpose: 'COURSE_COVER',
          workspaceId: 'default-academic',
          courseId: newCourseId,
        };
      }
      const matchedLesson = preSource.lessons.find(
        (lesson) =>
          lesson.primaryMediaId === asset.id ||
          (Array.isArray(lesson.attachmentMediaIds) &&
            lesson.attachmentMediaIds.includes(asset.id)) ||
          lesson.videoUrl?.includes(assetPath) ||
          lesson.content?.includes(assetPath),
      );
      if (matchedLesson) {
        const targetLessonId = lessonIdMap.get(matchedLesson.id)!;
        const purpose = asset.mimeType.startsWith('video/')
          ? 'LESSON_VIDEO'
          : asset.mimeType.startsWith('image/')
            ? 'LESSON_IMAGE'
            : 'LESSON_ATTACHMENT';
        return {
          purpose,
          workspaceId: 'default-academic',
          courseId: newCourseId,
          lessonId: targetLessonId,
        };
      }
      if (asset.mimeType.startsWith('image/')) {
        return {
          purpose: 'COURSE_COVER',
          workspaceId: 'default-academic',
          courseId: newCourseId,
        };
      }
      if (preSource.lessons.length > 0) {
        return {
          purpose: 'LESSON_ATTACHMENT',
          workspaceId: 'default-academic',
          courseId: newCourseId,
          lessonId: lessonIdMap.get(preSource.lessons[0].id)!,
        };
      }
      return {
        purpose: 'LIBRARY_DOCUMENT',
        workspaceId: 'default-academic',
      };
    };
    try {
      for (const asset of preAssets) {
        if (
          asset.category === 'MEDIA' &&
          asset.ownerCourseId === preSource.id
        ) {
          const stored = await this.mediaFiles.copy(
            asset,
            resolveDuplicateContext(asset),
          );
          copiedFiles.set(asset.id, { stored, source: asset });
        }
      }
    } catch {
      await Promise.allSettled(
        [...copiedFiles.values()].map((item) =>
          safeRollbackStoredFile(this.prisma, this.mediaFiles, item.stored, {
            outcome: 'STORAGE_FAILURE_BEFORE_DB',
          }),
        ),
      );
      throw new ConflictException({
        code: 'COURSE_DUPLICATE_MEDIA_RESTRICTED',
        message:
          'Cannot duplicate course because course-owned media could not be safely copied.',
      });
    }

    let callbackCompleted = false;
    try {
      const duplicated = await this.rbac.mutate(async (db) => {
        await requireAcademicCourseActor(db, actorId, 'course', 'create');
        await lockAcademicCourse(db, id);
        const source = await db.course.findFirst({
          where: { id, organizationId: 'default-academic' },
          include: {
            lessons: { orderBy: [{ order: 'asc' }, { id: 'asc' }] },
            courseTags: { select: { tagId: true } },
          },
        });
        if (!source) {
          throw new NotFoundException('Course not found');
        }

        const liveMediaIds = [...extractMediaAssetIdsFromCourse(source)].sort();
        if (liveMediaIds.length) {
          await db.$queryRaw`
            SELECT id FROM "MediaAsset"
            WHERE id = ANY(${liveMediaIds}::text[])
            ORDER BY id
            FOR UPDATE
          `;
        }
        const liveAssets = liveMediaIds.length
          ? await db.mediaAsset.findMany({
              where: { id: { in: liveMediaIds } },
            })
          : [];
        if (liveAssets.length !== liveMediaIds.length) {
          throw new ConflictException({
            code: 'COURSE_DUPLICATE_MEDIA_RESTRICTED',
            message:
              'Cannot duplicate course because one or more referenced media assets are missing.',
          });
        }
        const ownedToClone: (typeof liveAssets)[number][] = [];
        for (const asset of liveAssets) {
          if (asset.category !== 'MEDIA') {
            throw new ConflictException({
              code: 'COURSE_DUPLICATE_MEDIA_RESTRICTED',
              message:
                'Cannot duplicate course because referenced media is outside the allowed media library.',
            });
          }
          if (
            asset.ownerCourseId !== null &&
            asset.ownerCourseId !== source.id
          ) {
            throw new ConflictException({
              code: 'COURSE_DUPLICATE_MEDIA_RESTRICTED',
              message:
                'Cannot duplicate course because it references private media owned by another course.',
            });
          }
          if (asset.ownerCourseId === source.id) {
            if (!copiedFiles.has(asset.id)) {
              throw new ConflictException({
                code: 'COURSE_DUPLICATE_MEDIA_RESTRICTED',
                message:
                  'Course media changed during duplication; please retry.',
              });
            }
            ownedToClone.push(asset);
          }
        }

        const sourceAuthor = await db.user.findUnique({
          where: { id: source.authorId },
          select: {
            active: true,
            memberships: {
              where: { organizationId: 'default-academic', active: true },
              select: { id: true },
            },
          },
        });
        const duplicateAuthorId =
          sourceAuthor?.active && sourceAuthor.memberships.length > 0
            ? source.authorId
            : actorId;

        const copyCode = await this.buildDuplicateCourseCode(db, source.code);
        const [certTemplate, surveyTemplate] = await Promise.all([
          source.certificateTemplateId
            ? db.certificateTemplate.findUnique({
                where: { id: source.certificateTemplateId },
                select: { id: true, status: true },
              })
            : null,
          source.surveyTemplateId
            ? db.surveyTemplate.findUnique({
                where: { id: source.surveyTemplateId },
                select: { id: true, status: true },
              })
            : null,
        ]);

        const created = await db.course.create({
          data: {
            id: newCourseId,
            code: copyCode,
            status: CourseStatus.DRAFT,
            isPublic: false,
            publishedAt: null,
            organizationId: 'default-academic',
            title: `${source.title} (Copy)`.slice(0, 200),
            description: source.description,
            imageUrl: source.imageUrl,
            price: source.price,
            authorId: duplicateAuthorId,
            deliveryMode: source.deliveryMode,
            enrollmentMode: source.enrollmentMode,
            primaryLanguage: source.primaryLanguage,
            trainingHours: source.trainingHours,
            certificationEnabled: source.certificationEnabled,
            requireAttendanceForCompletion:
              source.deliveryMode === 'OFFLINE'
                ? source.requireAttendanceForCompletion
                : false,
            certificateTemplateId:
              certTemplate?.status === 'ACTIVE' ? certTemplate.id : null,
            surveyTemplateId:
              surveyTemplate?.status === 'ACTIVE' ? surveyTemplate.id : null,
            courseTags: {
              create: source.courseTags.map((t) => ({ tagId: t.tagId })),
            },
          },
          select: { id: true },
        });

        const clonedIdMap = new Map<string, string>();
        for (const asset of ownedToClone) {
          const entry = copiedFiles.get(asset.id)!;
          const clonedAsset = await db.mediaAsset.create({
            data: {
              folderId: asset.folderId,
              originalName: asset.originalName,
              storageDriver: entry.stored.storageDriver,
              storageKey: entry.stored.storageKey,
              mimeType: asset.mimeType,
              sizeBytes: asset.sizeBytes,
              category: 'MEDIA',
              ownerCourseId: created.id,
              createdById: actorId,
            },
            select: { id: true },
          });
          clonedIdMap.set(asset.id, clonedAsset.id);
        }

        if (clonedIdMap.size > 0) {
          await db.course.update({
            where: { id: created.id },
            data: {
              imageUrl: rewriteMediaUrls(source.imageUrl, clonedIdMap),
            },
          });
        }

        for (const lesson of source.lessons) {
          const nextAttachments = Array.isArray(lesson.attachmentMediaIds)
            ? lesson.attachmentMediaIds.map((raw) =>
                typeof raw === 'string' ? (clonedIdMap.get(raw) ?? raw) : raw,
              )
            : [];
          await db.lesson.create({
            data: {
              ...(lessonIdMap.has(lesson.id)
                ? { id: lessonIdMap.get(lesson.id) }
                : {}),
              courseId: created.id,
              title: lesson.title,
              description: lesson.description,
              content: rewriteMediaUrls(lesson.content, clonedIdMap),
              videoUrl: rewriteMediaUrls(lesson.videoUrl, clonedIdMap),
              minReadMinutes: lesson.minReadMinutes,
              videoCompletionPercent: lesson.videoCompletionPercent,
              videoDurationSeconds: lesson.videoDurationSeconds,
              glossaryJson: lesson.glossaryJson as Prisma.InputJsonValue,
              primaryMediaId: lesson.primaryMediaId
                ? (clonedIdMap.get(lesson.primaryMediaId) ??
                  lesson.primaryMediaId)
                : null,
              attachmentMediaIds: nextAttachments as Prisma.InputJsonValue,
              order: lesson.order,
              contentHash: lesson.contentHash,
            },
          });
        }

        const fullCreated = await db.course.findUniqueOrThrow({
          where: { id: created.id },
          include: ADMIN_COURSE_INCLUDE,
        });
        await createLegacyDefaultHomeworkAssignment(db, fullCreated);
        callbackCompleted = true;
        return fullCreated;
      });

      return this.formatAdminCourse(duplicated);
    } catch (error) {
      const outcome = classifyTransactionFailure(error, callbackCompleted);
      await Promise.allSettled(
        [...copiedFiles.values()].map((item) =>
          safeRollbackStoredFile(this.prisma, this.mediaFiles, item.stored, {
            outcome,
          }),
        ),
      );
      throw error;
    }
  }

  async deleteCourse(actorId: string, id: string): Promise<void> {
    await this.rbac.mutate(async (db) => {
      await requireAcademicCourseActor(db, actorId, 'course', 'delete');
      await deleteUnusedAcademicCourse(db, id);
    });
  }

  async getAllLessons() {
    return this.prisma.lesson.findMany({
      where: { course: { organizationId: 'default-academic' } },
      include: {
        course: {
          select: {
            id: true,
            title: true,
          },
        },
      },
    });
  }

  async createLesson(actorId: string, createLessonDto: CreateLessonDto) {
    const { courseId, ...lessonData } = createLessonDto;
    const trimmedTitle = lessonData.title.trim();
    if (!trimmedTitle || trimmedTitle.length > 200) {
      throw new BadRequestException('Lesson title must be 1..200 characters');
    }
    assertSafeCourseUrl(lessonData.videoUrl, 'video');

    return this.rbac.mutate(async (db) => {
      await requireAcademicCourseActor(db, actorId, 'course', 'update');
      const course = await lockAcademicCourse(db, courseId);
      await assertCourseStructureEditable(db, course);

      const lastLesson = await db.lesson.findFirst({
        where: { courseId },
        orderBy: { order: 'desc' },
        select: { order: true },
      });

      const content = lessonData.content ?? lessonData.description;
      return db.lesson.create({
        data: {
          title: trimmedTitle,
          content,
          videoUrl: lessonData.videoUrl?.trim() || null,
          videoDurationSeconds: lessonData.videoDurationSeconds ?? null,
          order: (lastLesson?.order ?? 0) + 1,
          courseId,
          contentHash: contentSnapshot({ title: trimmedTitle, content }).hash,
        },
        include: {
          course: {
            select: {
              id: true,
              title: true,
            },
          },
        },
      });
    });
  }

  async updateLesson(actorId: string, id: string, updateData: any) {
    if (updateData.title !== undefined) {
      const trimmed = String(updateData.title).trim();
      if (!trimmed || trimmed.length > 200) {
        throw new BadRequestException('Lesson title must be 1..200 characters');
      }
      updateData = { ...updateData, title: trimmed };
    }
    assertSafeCourseUrl(updateData.videoUrl, 'video');

    return this.rbac.mutate(async (db) => {
      await requireAcademicCourseActor(db, actorId, 'course', 'update');
      const lesson = await db.lesson.findUnique({
        where: { id },
      });
      if (!lesson) {
        throw new NotFoundException('Lesson not found');
      }
      if (updateData.courseId && updateData.courseId !== lesson.courseId) {
        throw new BadRequestException(
          'Moving a lesson across courses is not supported',
        );
      }
      const course = await lockAcademicCourse(db, lesson.courseId);

      const safeUpdate: Prisma.LessonUpdateInput = {};
      if (updateData.title !== undefined) safeUpdate.title = updateData.title;
      if (updateData.content !== undefined)
        safeUpdate.content = updateData.content;
      if (updateData.description !== undefined)
        safeUpdate.description = updateData.description;
      if (updateData.videoUrl !== undefined)
        safeUpdate.videoUrl = updateData.videoUrl?.trim() || null;
      if (updateData.videoDurationSeconds !== undefined)
        safeUpdate.videoDurationSeconds = updateData.videoDurationSeconds;

      const substantiveChanged =
        (safeUpdate.content !== undefined &&
          safeUpdate.content !== lesson.content) ||
        (safeUpdate.videoUrl !== undefined &&
          safeUpdate.videoUrl !== lesson.videoUrl) ||
        (safeUpdate.videoDurationSeconds !== undefined &&
          safeUpdate.videoDurationSeconds !== lesson.videoDurationSeconds);
      if (substantiveChanged) {
        await assertCourseStructureEditable(db, course);
      }

      const hash = contentSnapshot({
        title: (safeUpdate.title as string | undefined) ?? lesson.title,
        description:
          (safeUpdate.description as string | null | undefined) ??
          lesson.description,
        content:
          (safeUpdate.content as string | null | undefined) ?? lesson.content,
        glossaryJson: lesson.glossaryJson,
      }).hash;
      safeUpdate.contentHash = hash;
      if (hash !== lesson.contentHash) {
        safeUpdate.vectorizedAt = null;
      }

      return db.lesson.update({
        where: { id },
        data: safeUpdate,
        include: {
          course: {
            select: {
              id: true,
              title: true,
            },
          },
        },
      });
    });
  }

  async deleteLesson(actorId: string, id: string): Promise<void> {
    await this.rbac.mutate(async (db) => {
      await requireAcademicCourseActor(db, actorId, 'course', 'update');
      const lesson = await db.lesson.findUnique({
        where: { id },
        select: { id: true, courseId: true },
      });
      if (!lesson) {
        throw new NotFoundException('Lesson not found');
      }
      await deleteAcademicLessonSafe(db, lesson.courseId, id);
    });
  }

  async getDashboardStats() {
    const [users, courses, lessons, enrollments] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.course.count(),
      this.prisma.lesson.count(),
      this.prisma.enrollment.count(),
    ]);
    return { users, courses, lessons, enrollments };
  }
}
