import { Global, Injectable, Module } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  Observable,
  Subject,
  filter,
  from,
  interval,
  map,
  merge,
  startWith,
  switchMap,
} from 'rxjs';
import { PrismaService } from '../prisma/prisma.service';
import { activeAcademicUser } from '../team-center/team-scope.service';

export interface RealtimeNotificationPayload {
  userId: string;
  kind: string;
  createdAt: string;
}

export interface SseMessageEvent {
  type?: string;
  data: string;
}

interface SessionInvalidationEvent {
  sessionId?: string;
  userId?: string;
}

@Injectable()
export class NotificationRealtimeService {
  private readonly stream$ = new Subject<RealtimeNotificationPayload>();
  private readonly invalidation$ = new Subject<SessionInvalidationEvent>();

  constructor(private readonly db: PrismaService) {}

  async notifyInTransaction(
    _db: Prisma.TransactionClient,
    _userIds: string[],
    _kind: string,
  ): Promise<void> {
    return;
  }

  emitLocalFallback(userIds: string[], kind: string) {
    if (!userIds.length) return;
    const createdAt = new Date().toISOString();
    const uniqueIds = new Set(userIds);
    for (const userId of uniqueIds) {
      this.stream$.next({
        userId,
        kind,
        createdAt,
      });
    }
  }

  invalidateSession(sessionId: string) {
    if (!sessionId) return;
    this.invalidation$.next({ sessionId });
  }

  invalidateUser(userId: string) {
    if (!userId) return;
    this.invalidation$.next({ userId });
  }

  private async isSessionValid(
    userId: string,
    sessionId?: string,
  ): Promise<boolean> {
    if (!sessionId) {
      const user = await this.db.user.findFirst({
        where: { id: userId, ...activeAcademicUser },
        select: { id: true },
      });
      return Boolean(user);
    }
    const session = await this.db.authSession.findFirst({
      where: {
        id: sessionId,
        userId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
        user: activeAcademicUser,
      },
      select: { id: true },
    });
    return Boolean(session);
  }

  subscribeForUser(
    userId: string,
    sessionId?: string,
    revalidateIntervalMs = 25_000,
  ): Observable<SseMessageEvent> {
    return new Observable<SseMessageEvent>((subscriber) => {
      const notifications$ = this.stream$.pipe(
        filter((event) => event.userId === userId),
        map((event) => ({
          type: 'notification',
          data: JSON.stringify({
            kind: event.kind,
            createdAt: event.createdAt,
          }),
        })),
      );

      const heartbeat$ = interval(revalidateIntervalMs).pipe(
        startWith(-1),
        switchMap(() =>
          from(this.isSessionValid(userId, sessionId).catch(() => false)),
        ),
        map((valid) => {
          if (!valid) {
            return {
              type: 'auth-error',
              data: JSON.stringify({ code: 'SESSION_REVOKED' }),
            };
          }
          return {
            type: 'ping',
            data: '{}',
          };
        }),
      );

      const immediateInvalidation$ = this.invalidation$.pipe(
        filter(
          (event) =>
            (Boolean(sessionId) && event.sessionId === sessionId) ||
            event.userId === userId,
        ),
        map(() => ({
          type: 'auth-error',
          data: JSON.stringify({ code: 'SESSION_REVOKED' }),
        })),
      );

      const subscription = merge(
        notifications$,
        heartbeat$,
        immediateInvalidation$,
      ).subscribe({
        next: (event) => {
          subscriber.next(event);
          if (event.type === 'auth-error') {
            subscriber.complete();
          }
        },
        error: (error) => subscriber.error(error),
        complete: () => subscriber.complete(),
      });

      return () => {
        subscription.unsubscribe();
      };
    });
  }
}

@Global()
@Module({
  providers: [NotificationRealtimeService],
  exports: [NotificationRealtimeService],
})
export class NotificationRealtimeModule {}
