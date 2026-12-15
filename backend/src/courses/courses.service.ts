import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { CourseStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { createLegacyDefaultHomeworkAssignment } from '../homework/homework-default';
import { getCourseLessonLockChecker } from '../progress/course-gate.util';
import { courseDisplayOrder } from './course-display-order';
import {
  deleteUnusedAcademicCourse,
  lockAcademicCourse,
  publicationUpdate,
  resolveCourseStatus,
} from './academic-course-lifecycle';

@Injectable()
export class CoursesService {
  constructor(private prisma: PrismaService) {}

  async create(data: any, authorId: string) {
    return this.prisma.$transaction(async (tx) => {
      const course = await tx.course.create({
        data: {
          title: data.title,
          imageUrl: data.imageUrl || null,
          description: data.description,
          price: data.price || 0,
          status: CourseStatus.PUBLISHED,
          isPublic: true,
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
          select: { lessons: true, enrollments: { where: { status: 'ACTIVE' } } },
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
      (!isAdmin &&
        course.status !== CourseStatus.PUBLISHED)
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

    if (!course.isPublic && !hasLearningAccess) throw new NotFoundException('Course not found');

    const mediaIds = Array.from(
      new Set(
        course.lessons.flatMap((lesson) => {
          const ids: string[] = [];
          if (lesson.primaryMediaId) ids.push(lesson.primaryMediaId);
          if (!isLocked(lesson.order) && Array.isArray(lesson.attachmentMediaIds)) {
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
          const { questions, timeLimitEnabled, timeLimitMinutes, ...restAssessment } =
            link.assessment;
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
                .filter((item): item is NonNullable<typeof item> => Boolean(item))
            : [],
          hasVideo,
          locked: false,
        };
      }),
    };
  }

  async update(id: string, data: any) {
    if (data && Object.hasOwn(data, 'learnerDisplayOrder'))
      throw new BadRequestException('Use the admin course ordering endpoint');
    const { title, description, price, imageUrl, code, instructorId, status, isPublished } = data;
    if (instructorId !== undefined)
      throw new BadRequestException('Use the admin endpoint to change the course instructor');
    if (status !== undefined && !Object.values(CourseStatus).includes(status))
      throw new BadRequestException('Invalid course status');
    if (isPublished !== undefined && typeof isPublished !== 'boolean')
      throw new BadRequestException('Invalid publication flag');
    return this.prisma.$transaction(async (db) => {
      const course = await lockAcademicCourse(db, id);
      const publication =
        status !== undefined || isPublished !== undefined
          ? await publicationUpdate(db, course, resolveCourseStatus(status, isPublished, course.status))
          : { isPublic: course.status === CourseStatus.PUBLISHED };
      return db.course.update({
        where: { id },
        data: { title, description, price, imageUrl, code, ...publication },
      });
    });
  }

  async remove(id: string) {
    return this.prisma.$transaction((db) => deleteUnusedAcademicCourse(db, id));
  }
}
