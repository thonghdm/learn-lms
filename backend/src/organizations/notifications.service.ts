import { WorkerDrain } from '../worker-drain';
import { sanitizeSmtpResponse } from './smtp-response';
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, Notification } from '@prisma/client';
import * as nodemailer from 'nodemailer';
import { PrismaService } from '../prisma/prisma.service';
import { DAY, reminderBucket } from './training-policy';
import { NotificationRealtimeService } from '../learner/notification-realtime.service';

export const DELIVERY_UNCERTAIN_MARKER = 'DELIVERY_UNCERTAIN';

const PRE_DATA_SMTP_COMMANDS = new Set([
  'CONN',
  'EHLO',
  'HELO',
  'STARTTLS',
  'AUTH',
  'MAIL FROM',
  'RCPT TO',
]);

const UNCERTAIN_NET_CODES = new Set([
  'ETIMEDOUT',
  'ESOCKET',
  'TIMEDOUT',
  'ECONNRESET',
  'EPIPE',
  'ECONNABORTED',
]);

function isUncertainSmtpError(error: unknown, sendMailStarted: boolean): boolean {
  if (!sendMailStarted || !error || typeof error !== 'object') return false;
  const err = error as { code?: unknown; command?: unknown; message?: unknown };
  const command =
    typeof err.command === 'string' ? err.command.toUpperCase() : '';
  if (command && PRE_DATA_SMTP_COMMANDS.has(command)) return false;
  const code = typeof err.code === 'string' ? err.code : '';
  const msg = typeof err.message === 'string' ? err.message : '';
  return (
    UNCERTAIN_NET_CODES.has(code) ||
    /timeout|timed out|socket close|unexpected close/i.test(msg)
  );
}

@Injectable()
export class NotificationsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationsService.name);
  private timer?: ReturnType<typeof setInterval>;
  private running = false;
  private transport?: ReturnType<typeof nodemailer.createTransport>;
  constructor(
    private readonly db: PrismaService,
    private readonly config: ConfigService,
    @Optional() private readonly realtime?: NotificationRealtimeService,
  ) {}
  get emailEnabled() {
    return this.config.get('EMAIL_ENABLED') === 'true';
  }
  get deliveryConfigured() {
    return (
      this.emailEnabled &&
      !!this.config.get('SMTP_HOST') &&
      !!this.config.get('SMTP_FROM')
    );
  }
  onModuleInit() {
    if (this.config.get('TRAINING_WORKER_ENABLED') === 'false') return;
    this.timer = setInterval(
      () =>
        void this.drain.run(() => this.dispatch()).catch(() =>
          this.logger.error(
            'Email worker failed; pending messages will be retried',
          ),
        ),
      60000,
    );
    this.timer.unref();
  }
  private readonly drain = new WorkerDrain();

  async onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    await this.drain.stop();
    this.transport?.close();
  }
  async queue(
    db: Prisma.TransactionClient,
    data: Omit<Prisma.NotificationUncheckedCreateInput, 'emailStatus'>,
  ) {
    const existing = await db.notification.findUnique({
      where: { dedupeKey: data.dedupeKey },
      select: { id: true },
    });
    const row = await db.notification.upsert({
      where: { dedupeKey: data.dedupeKey },
      update: {},
      create: {
        ...data,
        emailStatus: this.emailEnabled ? 'pending' : 'disabled',
      },
    });
    if (!existing && data.organizationId === 'default-academic' && data.userId) {
      await this.realtime?.notifyInTransaction(db, [data.userId], data.kind);
    }
    return row;
  }
  async trainingNotice(
    db: Prisma.TransactionClient,
    cycle: any,
    kind: string,
    now = new Date(),
  ) {
    const assignment = cycle.assignment;
    const org = await db.organization.findUnique({
      where: { id: assignment.organizationId },
    });
    if (!org || !JSON.parse(org.modules).includes('reminders')) return;
    const member = await db.membership.findUnique({
      where: {
        organizationId_userId: {
          organizationId: org.id,
          userId: assignment.userId,
        },
      },
      include: { user: true },
    });
    if (!member?.active || !member.user.active || cycle.completedAt || assignment.cancelledAt) return;
    const snapshot = JSON.parse(cycle.snapshot);
    const title =
      kind === 'assigned'
        ? 'Training assigned'
        : kind.startsWith('overdue')
          ? 'Training overdue'
          : 'Training reminder';
    const due = cycle.dueAt
      ? new Intl.DateTimeFormat('en', {
          dateStyle: 'medium',
          timeStyle: 'short',
          timeZone: org.timezone,
        }).format(cycle.dueAt)
      : 'No deadline';
    await this.queue(db, {
      organizationId: org.id,
      userId: member.userId,
      recipient: member.user.email,
      cycleId: cycle.id,
      kind,
      dedupeKey: `${cycle.id}:${kind}`,
      subject: `${title}: ${snapshot.title}`,
      message: `${snapshot.title}\nDue: ${due} (${org.timezone})\n${this.config.get('FRONTEND_URL') || 'http://localhost:3000'}/organizations/${org.id}?cycle=${cycle.id}`,
      createdAt: now,
    });
  }
  async generateReminders(now = new Date()) {
    if (process.env.PRIVATE_ORGANIZATIONS_ENABLED !== 'true') return;
    const cycles = await this.db.trainingCycle.findMany({
      where: {
        completedAt: null,
        dueAt: { not: null },
        assignment: { cancelledAt: null },
      },
      include: { assignment: true },
    });
    for (const cycle of cycles) {
      const bucket = reminderBucket(cycle.dueAt!, now, !!cycle.renewalOfId);
      if (bucket) await this.trainingNotice(this.db, cycle, bucket, now);
    }
  }
  async isEligibleForDelivery(
    db: Prisma.TransactionClient | PrismaService,
    row: Notification,
  ): Promise<boolean> {
    if (
      row.kind === 'announcement' &&
      row.organizationId === 'default-academic'
    ) {
      const settings = await db.notificationSettings.findUnique({
        where: { id: 'default' },
      });
      if (settings?.announcementPublished === false) return false;
      const member =
        row.userId &&
        (await db.membership.findUnique({
          where: {
            organizationId_userId: {
              organizationId: 'default-academic',
              userId: row.userId,
            },
          },
          include: { user: true },
        }));
      if (!member?.active || !member.user.active) return false;
      const parts = row.dedupeKey.split(':');
      const announcementId = parts[0] === 'announcement' ? parts[1] : null;
      if (!announcementId) return false;
      const announcement = await db.announcement.findUnique({
        where: { id: announcementId },
        select: { status: true, expiresAt: true },
      });
      if (
        !announcement ||
        announcement.status !== 'PUBLISHED' ||
        (announcement.expiresAt && announcement.expiresAt <= new Date())
      ) {
        return false;
      }
      return true;
    }

    if (row.invitationId) {
      if (process.env.PRIVATE_ORGANIZATIONS_ENABLED !== 'true') return false;
      const invitation = await db.invitation.findUnique({
        where: { id: row.invitationId },
      });
      return (
        !!invitation &&
        !invitation.acceptedAt &&
        invitation.expiresAt > new Date()
      );
    }

    if (row.organizationId === 'default-academic') {
      const member =
        row.userId &&
        (await db.membership.findUnique({
          where: {
            organizationId_userId: {
              organizationId: 'default-academic',
              userId: row.userId,
            },
          },
          include: { user: true },
        }));
      return !!member?.active && member.user.active;
    }

    if (process.env.PRIVATE_ORGANIZATIONS_ENABLED !== 'true') return false;

    const member =
      row.userId &&
      (await db.membership.findUnique({
        where: {
          organizationId_userId: {
            organizationId: row.organizationId,
            userId: row.userId,
          },
        },
        include: { organization: true, user: { select: { active: true } } },
      }));
    if (
      !member ||
      !member.active ||
      !member.user?.active ||
      !JSON.parse(member.organization.modules).includes('reminders')
    )
      return false;
    if (!row.cycleId) return true;
    const cycle = await db.trainingCycle.findUnique({
      where: { id: row.cycleId },
      include: { assignment: true },
    });
    return !!cycle && !cycle.completedAt && !cycle.assignment.cancelledAt;
  }

  async dispatch() {
    if (this.running || !this.emailEnabled) return;
    this.running = true;
    try {
      const now = new Date();
      const staleBefore = new Date(now.getTime() - 5 * 60000);
      await this.db.notification.updateMany({
        where: {
          emailStatus: 'sending',
          lockedAt: { lt: staleBefore },
        },
        data: {
          emailStatus: 'failed',
          lockedAt: null,
          lastError: `${DELIVERY_UNCERTAIN_MARKER}: Worker lease expired before delivery outcome was persisted; manual verification required before retry.`,
        },
      });

      const rows = await this.db.notification.findMany({
        where: {
          emailStatus: 'pending',
          nextAttemptAt: { lte: now },
          attempts: { lt: 5 },
          lockedAt: null,
        },
        take: 50,
        orderBy: { createdAt: 'asc' },
      });

      for (const row of rows) {
        if (!this.emailEnabled) break;
        const claimTime = new Date();
        const claim = await this.db.notification.updateMany({
          where: {
            id: row.id,
            emailStatus: 'pending',
            nextAttemptAt: { lte: claimTime },
            attempts: { lt: 5 },
            lockedAt: null,
          },
          data: {
            emailStatus: 'sending',
            lockedAt: claimTime,
            attempts: { increment: 1 },
          },
        });
        if (!claim.count) continue;

        if (!(await this.isEligibleForDelivery(this.db, row))) {
          const cancelled = await this.db.notification.updateMany({
            where: {
              id: row.id,
              emailStatus: 'sending',
              lockedAt: claimTime,
            },
            data: { emailStatus: 'cancelled', lockedAt: null },
          });
          if (!cancelled.count) {
            this.logger.warn(
              `Lost email claim lease before cancel for ${row.id}`,
            );
          }
          continue;
        }

        let smtpAccepted = false;
        let sanitizedSmtpResponse: string | null = null;
        let sendMailStarted = false;

        try {
          if (!this.deliveryConfigured)
            throw new Error('SMTP configuration missing');
          if (!this.transport) {
            const port = Number(this.config.get('SMTP_PORT') || 587);
            this.transport = nodemailer.createTransport({
              host: this.config.get('SMTP_HOST'),
              port,
              secure: port === 465,
              requireTLS: this.config.get('SMTP_REQUIRE_TLS') !== 'false',
              auth: this.config.get('SMTP_USER')
                ? {
                    user: this.config.get('SMTP_USER'),
                    pass: this.config.get('SMTP_PASSWORD'),
                  }
                : undefined,
              connectionTimeout: 10000,
              greetingTimeout: 10000,
              socketTimeout: 15000,
              disableFileAccess: true,
              disableUrlAccess: true,
            });
            await this.transport.verify();
          }
          sendMailStarted = true;
          const info = await this.transport.sendMail({
            from: this.config.get('SMTP_FROM'),
            to: row.recipient,
            subject: row.subject,
            text: row.message,
            messageId: `<${row.id}@lets-learn.notifications>`,
          });
          smtpAccepted = true;
          sanitizedSmtpResponse = sanitizeSmtpResponse(info.response, [
            this.config.get('SMTP_PASSWORD'),
            this.config.get('SMTP_USER'),
          ]);
        } catch (error) {
          this.transport?.close();
          this.transport = undefined;
          const attempts = row.attempts + 1;
          const responseCode = (error as { responseCode?: number } | null)
            ?.responseCode;
          const isPermanentRejection =
            typeof responseCode === 'number' &&
            responseCode >= 500 &&
            responseCode < 600;
          const isUncertain = isUncertainSmtpError(error, sendMailStarted);
          const rawMsg =
            error instanceof Error ? error.message : String(error);
          const sanitizedDiag = sanitizeSmtpResponse(rawMsg, [
            this.config.get('SMTP_PASSWORD'),
            this.config.get('SMTP_USER'),
          ]);

          const nextStatus =
            isPermanentRejection || isUncertain || attempts >= 5
              ? 'failed'
              : 'pending';
          const lastError = isUncertain
            ? `${DELIVERY_UNCERTAIN_MARKER}: ${sanitizedDiag ?? 'SMTP connection interrupted after send started; delivery outcome uncertain.'}`
            : this.deliveryConfigured
              ? isPermanentRejection
                ? `SMTP permanent rejection (${responseCode}): ${sanitizedDiag ?? 'Rejected'}`
                : 'Email delivery failed; check SMTP service logs.'
              : 'SMTP configuration missing.';

          const updated = await this.db.notification.updateMany({
            where: { id: row.id, emailStatus: 'sending', lockedAt: claimTime },
            data: {
              emailStatus: nextStatus,
              lockedAt: null,
              lastError,
              nextAttemptAt: new Date(
                claimTime.getTime() + Math.min(DAY, 60000 * 2 ** attempts),
              ),
            },
          });
          if (!updated.count) {
            this.logger.warn(
              `Lost email claim lease on failure update for ${row.id}`,
            );
          }
          continue;
        }

        if (smtpAccepted) {
          try {
            const updated = await this.db.notification.updateMany({
              where: {
                id: row.id,
                emailStatus: 'sending',
                lockedAt: claimTime,
              },
              data: {
                emailStatus: 'sent',
                lockedAt: null,
                lastError: null,
                smtpResponse: sanitizedSmtpResponse,
                deliveryStatus: 'delivered',
              },
            });
            if (!updated.count) {
              this.logger.warn(
                `Lost email claim lease after SMTP send for ${row.id}`,
              );
            }
          } catch (dbError) {
            this.logger.error(
              `Database completion update failed after SMTP acceptance for ${row.id}`,
              dbError,
            );
            try {
              await this.db.notification.updateMany({
                where: {
                  id: row.id,
                  emailStatus: 'sending',
                  lockedAt: claimTime,
                },
                data: {
                  emailStatus: 'failed',
                  lockedAt: null,
                  lastError: `${DELIVERY_UNCERTAIN_MARKER}: SMTP accepted message but database completion update failed.`,
                },
              });
            } catch {
              this.logger.error(
                `Failed to mark uncertain delivery after DB failure for ${row.id}`,
              );
            }
          }
        }
      }
    } finally {
      this.running = false;
    }
  }
}
