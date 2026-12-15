import { reconcileCoursePublication } from '../admin/assignments/assignment-reconciliation';
import { EnrollmentTargetsService } from '../admin/assignments/enrollment-targets.service';
import { RbacService, SessionActor, isAdmin } from '../rbac/rbac.service';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CourseStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { createLegacyDefaultHomeworkAssignment } from '../homework/homework-default';
import { finalizeTemporaryMediaAssets } from '../admin/media/media-finalization.helper';
import { getCourseLessonLockChecker } from '../progress/course-gate.util';
import { courseDisplayOrder } from './course-display-order';
import {
  assertOnlineChapterContentReady,
  assertSafeCourseUrl,
  deleteUnusedAcademicCourse,
  lockAcademicCourse,
  publicationUpdate,
  resolveCourseStatus,
} from './academic-course-lifecycle';

@Injectable()
export class CoursesService {
  constructor(
    private prisma: PrismaService,
    private readonly rbac: RbacService,
    private readonly targets: EnrollmentTargetsService,
  ) {}

  async create(data: any, authorId: string) {
    const title = typeof data?.title === 'string' ? data.title.trim() : '';
    if (!title || title.length > 200) {
      throw new BadRequestException('Course title must be 1..200 characters');
    }
    const description =
      typeof data?.description === 'string' ? data.description.trim() : '';
    const price = data?.price === undefined ? 0 : Number(data.price);
    if (!Number.isFinite(price) || price < 0) {
      throw new BadRequestException('Invalid course price');
    }
    assertSafeCourseUrl(data?.imageUrl, 'image');
    const imageUrl =
      typeof data?.imageUrl === 'string' ? data.imageUrl.trim() || null : null;
    if (
      data?.status !== undefined &&
      !Object.values(CourseStatus).includes(data.status)
    ) {
      throw new BadRequestException('Invalid course status');
    }
    if (
      data?.isPublished !== undefined &&
      typeof data.isPublished !== 'boolean'
    ) {
      throw new BadRequestException('Invalid publication flag');
    }
    if (data?.isPublic !== undefined && typeof data.isPublic !== 'boolean') {
      throw new BadRequestException('Invalid catalog visibility flag');
    }
    const status = resolveCourseStatus(
      data?.status,
      data?.isPublished,
      CourseStatus.DRAFT,
    );
    if (status !== CourseStatus.PUBLISHED && data?.isPublic === true) {
      throw new BadRequestException({
        code: 'COURSE_PUBLIC_REQUIRES_PUBLISHED',
        message:
          'Only published courses can be publicly visible in the catalog.',
      });
    }
    if (status === CourseStatus.PUBLISHED) {
      assertOnlineChapterContentReady([]);
    }

    return this.prisma.$transaction(async (tx) => {
      await finalizeTemporaryMediaAssets(tx, authorId, {
        texts: [imageUrl, description],
      });
      const course = await tx.course.create({
        data: {
          title,
          imageUrl,
          description,
          price,
          status,
          isPublic: false,
          publishedAt: null,
          authorId,
        },
        include: {
          author: {
            select: {
              id: true,
              username: true,
            },
          },
        },
      });
      await createLegacyDefaultHomeworkAssignment(tx, course);
      return course;
    });
  }

  async findAll() {
    return this.prisma.course.findMany({
      orderBy: courseDisplayOrder,
      where: {
        organizationId: 'default-academic',
        isPublic: true,
        status: CourseStatus.PUBLISHED,
      },
      select: {
        id: true,
        code: true,
        title: true,
        description: true,
        imageUrl: true,
        price: true,
        enrollmentMode: true,
        deliveryMode: true,
        certificationEnabled: true,
        status: true,
        isPublic: true,
        author: {
          select: {
            id: true,
            username: true,
          },
        },
        _count: {
          select: {
            lessons: true,
            enrollments: { where: { status: 'ACTIVE' } },
          },
        },
        courseTags: {
          select: {
            tag: {
              select: {
                id: true,
                nameI18n: true,
              },
            },
          },
        },
      },
    });
  }

  async findOne(
    id: string,
    viewer?: { id?: string; isSystemAdmin?: boolean } | null,
  ) {
    const course = await this.prisma.course.findUnique({
      where: { id },
      include: {
        author: {
          select: {
            id: true,
            username: true,
          },
        },
        lessons: {
          orderBy: {
            order: 'asc',
          },
        },
        assessmentLinks: {
          where: {
            assessment: { status: CourseStatus.PUBLISHED },
          },
          orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
          select: {
            id: true,
            assessmentId: true,
            chapterId: true,
            sessionId: true,
            placement: true,
            order: true,
            requiredForCompletion: true,
            assessment: {
              select: {
                id: true,
                title: true,
                description: true,
                graded: true,
                passScore: true,
                timeLimitEnabled: true,
                timeLimitMinutes: true,
                availableFrom: true,
                allowRetake: true,
                _count: { select: { questions: true } },
                questions: { select: { points: true } },
              },
            },
          },
        },
        homeworkAssignments: {
          where: { status: 'PUBLISHED' },
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          select: {
            id: true,
            lessonId: true,
            sessionId: true,
            title: true,
            dueAt: true,
            availableFrom: true,
            requiredForCompletion: true,
          },
        },
        _count: {
          select: { enrollments: { where: { status: 'ACTIVE' } } },
        },
        courseTags: {
          select: {
            tag: {
              select: {
                id: true,
                nameI18n: true,
              },
            },
          },
        },
      },
    });
    const isAdmin = viewer?.isSystemAdmin === true;
    if (
      !course ||
      course.organizationId !== 'default-academic' ||
      (!isAdmin && course.status !== CourseStatus.PUBLISHED)
    ) {
      throw new NotFoundException('Course not found');
    }

    let hasLearningAccess = isAdmin;
    let isLocked: (lessonOrder: number) => boolean = () => true;
    if (isAdmin) {
      isLocked = () => false;
    } else if (viewer?.id) {
      const enrollment = await this.prisma.enrollment.findUnique({
        where: { userId_courseId: { userId: viewer.id, courseId: course.id } },
        select: { status: true },
      });
      if (enrollment?.status === 'ACTIVE') {
        hasLearningAccess = true;
        isLocked = await getCourseLessonLockChecker(
          this.prisma,
          viewer.id,
          course.id,
        );
      }
    }

    if (!course.isPublic && !hasLearningAccess)
      throw new NotFoundException('Course not found');

    const mediaIds = Array.from(
      new Set(
        course.lessons.flatMap((lesson) => {
          const ids: string[] = [];
          if (lesson.primaryMediaId) ids.push(lesson.primaryMediaId);
          if (
            !isLocked(lesson.order) &&
            Array.isArray(lesson.attachmentMediaIds)
          ) {
            for (const raw of lesson.attachmentMediaIds) {
              if (typeof raw === 'string' && raw) ids.push(raw);
            }
          }
          return ids;
        }),
      ),
    );

    const mediaAssets = mediaIds.length
      ? await this.prisma.mediaAsset.findMany({
          where: { id: { in: mediaIds } },
          select: {
            id: true,
            originalName: true,
            mimeType: true,
            sizeBytes: true,
            category: true,
          },
        })
      : [];

    const mediaMap = new Map(
      mediaAssets.map((asset) => [
        asset.id,
        {
          id: asset.id,
          originalName: asset.originalName,
          mimeType: asset.mimeType,
          sizeBytes: Number(asset.sizeBytes),
          category: asset.category,
          url: `/media/assets/${asset.id}`,
        },
      ]),
    );

    const mappedAssessmentLinks = hasLearningAccess
      ? course.assessmentLinks.map((link) => {
          const {
            questions,
            timeLimitEnabled,
            timeLimitMinutes,
            ...restAssessment
          } = link.assessment;
          return {
            ...link,
            assessment: {
              ...restAssessment,
              timeLimitMinutes: timeLimitEnabled ? timeLimitMinutes : null,
              totalPoints: questions.reduce((sum, q) => sum + q.points, 0),
            },
          };
        })
      : [];

    return {
      id: course.id,
      code: course.code,
      title: course.title,
      description: course.description,
      price: course.price,
      imageUrl: course.imageUrl,
      status: course.status,
      isPublic: course.isPublic,
      organizationId: course.organizationId,
      authorId: course.authorId,
      deliveryMode: course.deliveryMode,
      enrollmentMode: course.enrollmentMode,
      primaryLanguage: course.primaryLanguage,
      certificationEnabled: course.certificationEnabled,
      homeworkEnabled: course.homeworkEnabled,
      homeworkRequiredForCompletion: course.homeworkRequiredForCompletion,
      ...(hasLearningAccess
        ? {
            homeworkPrompt: course.homeworkPrompt,
            homeworkDueAt: course.homeworkDueAt,
          }
        : {}),
      trainingHours: course.trainingHours,
      validityMonths: course.validityMonths,
      renewalMode: course.renewalMode,
      learnerDisplayOrder: course.learnerDisplayOrder,
      publishedAt: course.publishedAt,
      createdAt: course.createdAt,
      updatedAt: course.updatedAt,
      author: course.author,
      _count: course._count,
      courseTags: course.courseTags,
      assessmentLinks: mappedAssessmentLinks,
      homeworkAssignments: hasLearningAccess ? course.homeworkAssignments : [],
      lessons: course.lessons.map((lesson) => {
        const locked = isLocked(lesson.order);
        const primaryAsset = lesson.primaryMediaId
          ? (mediaMap.get(lesson.primaryMediaId) ?? null)
          : null;
        const hasVideo = Boolean(
          lesson.videoUrl?.trim() ||
          primaryAsset?.mimeType.startsWith('video/'),
        );

        if (locked) {
          return {
            id: lesson.id,
            courseId: lesson.courseId,
            title: lesson.title,
            order: lesson.order,
            minReadMinutes: lesson.minReadMinutes,
            content: null,
            videoUrl: null,
            primaryMediaId: null,
            attachmentMediaIds: [],
            glossaryJson: [],
            primaryMedia: null,
            attachments: [],
            hasVideo,
            locked: true,
          };
        }

        return {
          ...lesson,
          primaryMedia: primaryAsset,
          attachments: Array.isArray(lesson.attachmentMediaIds)
            ? lesson.attachmentMediaIds
                .filter((raw): raw is string => typeof raw === 'string')
                .map((mediaId) => mediaMap.get(mediaId))
                .filter((item): item is NonNullable<typeof item> =>
                  Boolean(item),
                )
            : [],
          hasVideo,
          locked: false,
        };
      }),
    };
  }

  async update(id: string, data: any, session: SessionActor) {
    if (data && Object.hasOwn(data, 'learnerDisplayOrder'))
      throw new BadRequestException('Use the admin course ordering endpoint');
    const {
      title: rawTitle,
      description: rawDescription,
      price: rawPrice,
      imageUrl: rawImageUrl,
      code: rawCode,
      instructorId,
      status,
      isPublished,
      isPublic,
    } = data;
    if (instructorId !== undefined)
      throw new BadRequestException(
        'Use the admin endpoint to change the course instructor',
      );
    if (status !== undefined && !Object.values(CourseStatus).includes(status))
      throw new BadRequestException('Invalid course status');
    if (isPublished !== undefined && typeof isPublished !== 'boolean')
      throw new BadRequestException('Invalid publication flag');
    if (isPublic !== undefined && typeof isPublic !== 'boolean')
      throw new BadRequestException('Invalid catalog visibility flag');

    let title: string | undefined;
    if (rawTitle !== undefined) {
      title = typeof rawTitle === 'string' ? rawTitle.trim() : '';
      if (!title || title.length > 200) {
        throw new BadRequestException('Course title must be 1..200 characters');
      }
    }
    let description: string | undefined;
    if (rawDescription !== undefined) {
      if (typeof rawDescription !== 'string') {
        throw new BadRequestException('Invalid course description');
      }
      description = rawDescription.trim();
    }
    let price: number | undefined;
    if (rawPrice !== undefined) {
      price = Number(rawPrice);
      if (!Number.isFinite(price) || price < 0) {
        throw new BadRequestException('Invalid course price');
      }
    }
    assertSafeCourseUrl(rawImageUrl, 'image');
    const imageUrl =
      rawImageUrl === undefined
        ? undefined
        : typeof rawImageUrl === 'string'
          ? rawImageUrl.trim() || null
          : null;

    let code: string | null | undefined;
    if (rawCode !== undefined) {
      const trimmed =
        typeof rawCode === 'string' ? rawCode.trim().toUpperCase() : '';
      if (
        trimmed &&
        (!/^[A-Za-z0-9._-]+$/.test(trimmed) || trimmed.length > 50)
      ) {
        throw new BadRequestException('Invalid course code');
      }
      code = trimmed || null;
    }

    return this.rbac.mutate(async (db) => {
      const actor = await this.rbac.sessionActor(db, session);
      const course = await lockAcademicCourse(db, id);
      if (
        !isAdmin(actor) &&
        !(await db.course.findFirst({
          where: {
            id,
            authorId: actor.id,
            author: {
              memberships: {
                some: {
                  organizationId: 'default-academic',
                  active: true,
                  role: 'instructor',
                },
              },
            },
          },
          select: { id: true },
        }))
      )
        throw new ForbiddenException('Course author required');
      if (code) {
        const dup = await db.course.findFirst({
          where: { code, id: { not: id } },
          select: { id: true },
        });
        if (dup) {
          throw new ConflictException(
            `Course code "${code}" is already in use.`,
          );
        }
      }
      const publication =
        status !== undefined ||
        isPublished !== undefined ||
        isPublic !== undefined
          ? await publicationUpdate(
              db,
              course,
              resolveCourseStatus(status, isPublished, course.status),
              isPublic,
            )
          : {};
      await finalizeTemporaryMediaAssets(db, actor.id, {
        texts: [imageUrl, description],
      });
      const updated = await db.course.update({
        where: { id },
        data: { title, description, price, imageUrl, code, ...publication },
      });
      await reconcileCoursePublication(
        db,
        this.targets,
        actor,
        course,
        updated.status,
      );
      return updated;
    });
  }

  async remove(id: string) {
    return this.prisma.$transaction((db) => deleteUnusedAcademicCourse(db, id));
  }
}
