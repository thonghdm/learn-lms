import { Injectable } from '@nestjs/common';
import { CourseStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { createLegacyDefaultHomeworkAssignment } from '../homework/homework-default';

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
      where: {
        organizationId: 'default-academic',
        isPublic: true,
        status: CourseStatus.PUBLISHED,
      },
      include: {
        author: {
          select: {
            id: true,
            username: true,
          },
        },
        _count: {
          select: { lessons: true, enrollments: true },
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

  async findOne(id: string) {
    return this.prisma.course.findUnique({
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
        _count: {
          select: { enrollments: true },
        },
      },
    });
  }

  async update(id: string, data: any) {
    return this.prisma.course.update({
      where: { id },
      data,
    });
  }

  async remove(id: string) {
    return this.prisma.course.delete({
      where: { id },
    });
  }
}
