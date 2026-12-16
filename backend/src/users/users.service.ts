import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Optional,
} from '@nestjs/common';
import { AuditScope, AuditSource, AuditStatus } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationRealtimeService } from '../learner/notification-realtime.service';
import { erasePersonalityAccount } from '../personality/personality-erasure';
import { ChangePasswordDto } from './dto/change-password.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UpdateUserDto } from './dto/update-user.dto';

const profileFields = {
  id: true,
  username: true,
  email: true,
  firstName: true,
  lastName: true,
  role: true,
  employeeCode: true,
  active: true,
  createdAt: true,
  phone: true,
  mbtiType: true,
  orgUnit: { select: { nameI18n: true } },
} as const;

@Injectable()
export class UsersService {
  constructor(
    private prisma: PrismaService,
    private auditService: AuditService,
    @Optional() private readonly realtime?: NotificationRealtimeService,
  ) {}

  getProfile(id: string) {
    return this.prisma.user.findUniqueOrThrow({
      where: { id },
      select: profileFields,
    });
  }

  async updateProfile(id: string, dto: UpdateProfileDto) {
    const firstName = dto.firstName === undefined ? undefined : dto.firstName.trim();
    const lastName = dto.lastName === undefined ? undefined : dto.lastName.trim();
    if (firstName !== undefined && !firstName) {
      throw new BadRequestException('First name cannot be empty');
    }
    if (lastName !== undefined && !lastName) {
      throw new BadRequestException('Last name cannot be empty');
    }
    if (dto.mbtiType != null) {
      const settings = await this.prisma.siteSettings.findUnique({
        where: { id: 'default' },
        select: { mbtiEnabled: true },
      });
      if (settings?.mbtiEnabled === false) throw new ForbiddenException();
    }
    return this.prisma.user.update({
      where: { id },
      data: {
        firstName,
        lastName,
        phone: dto.phone === undefined ? undefined : dto.phone?.trim() || null,
        mbtiType: dto.mbtiType ?? undefined,
      },
      select: profileFields,
    });
  }

  async changePassword(
    id: string,
    dto: ChangePasswordDto,
    ipAddress?: string | null,
  ) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id },
      select: { password: true, email: true, username: true },
    });
    const recordAudit = (status: AuditStatus, errorMessage?: string) => {
      void this.auditService.record({
        actorId: id,
        actorEmail: user.email ?? user.username ?? null,
        action: 'AUTH.PASSWORD_CHANGE',
        resourceType: 'User',
        resourceId: id,
        resourceName: user.username,
        source: AuditSource.HTTP,
        httpMethod: 'PUT',
        path: '/users/profile/password',
        ipAddress: ipAddress ?? null,
        status,
        auditScope: AuditScope.PLATFORM,
        organizationId: null,
        errorMessage,
      });
    };
    if (Buffer.byteLength(dto.newPassword, 'utf8') > 72) {
      recordAudit(AuditStatus.FAILED, 'PASSWORD_TOO_LONG');
      throw new BadRequestException({ code: 'PASSWORD_TOO_LONG' });
    }
    if (!(await bcrypt.compare(dto.currentPassword, user.password))) {
      recordAudit(AuditStatus.FAILED, 'INCORRECT_CURRENT_PASSWORD');
      throw new BadRequestException({ code: 'INCORRECT_CURRENT_PASSWORD' });
    }
    if (await bcrypt.compare(dto.newPassword, user.password)) {
      recordAudit(AuditStatus.FAILED, 'PASSWORD_UNCHANGED');
      throw new BadRequestException({ code: 'PASSWORD_UNCHANGED' });
    }
    const password = await bcrypt.hash(dto.newPassword, 10);
    const updatedCount = await this.prisma.$transaction(async (tx) => {
      const result = await tx.user.updateMany({
        where: { id, active: true, password: user.password },
        data: { password },
      });
      if (!result.count) {
        return 0;
      }
      await tx.authSession.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return result.count;
    });
    if (!updatedCount) {
      recordAudit(AuditStatus.FAILED, 'Conflict');
      throw new ConflictException();
    }
    this.realtime?.invalidateUser(id);
    recordAudit(AuditStatus.SUCCESS);
    return { success: true };
  }

  async findAll() {
    return this.prisma.user.findMany({
      select: {
        id: true,
        username: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
      },
    });
  }

  async findOne(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        username: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
      },
    });
  }

  async update(id: string, updateUserDto: UpdateUserDto) {
    const shouldRevokeSessions =
      updateUserDto.password !== undefined || updateUserDto.active === false;
    const updated = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id },
        data: updateUserDto,
        select: {
          id: true,
          username: true,
          email: true,
          firstName: true,
          lastName: true,
          role: true,
        },
      });
      if (shouldRevokeSessions) {
        await tx.authSession.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      return updated;
    });
    if (shouldRevokeSessions) {
      this.realtime?.invalidateUser(id);
    }
    return updated;
  }

  async remove(id: string) {
    return this.prisma.$transaction(async (tx) => {
      await erasePersonalityAccount(tx, id);
      return tx.user.delete({ where: { id } });
    });
  }
}
