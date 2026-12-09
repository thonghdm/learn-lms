import { Global, Injectable, Module } from '@nestjs/common';
import { Observable, Subject, filter, interval, map, merge } from 'rxjs';

export interface RealtimeNotificationPayload {
  userId: string;
  kind: string;
  subject: string;
  preview?: string;
  createdAt: string;
}

export interface SseMessageEvent {
  type?: string;
  data: string;
}

@Injectable()
export class NotificationRealtimeService {
  private readonly stream$ = new Subject<RealtimeNotificationPayload>();

  emitToUsers(
    userIds: string[],
    payload: { kind: string; subject: string; preview?: string },
  ) {
    if (!userIds.length) return;
    const createdAt = new Date().toISOString();
    const uniqueIds = new Set(userIds);
    for (const userId of uniqueIds) {
      this.stream$.next({
        userId,
        kind: payload.kind,
        subject: payload.subject,
        preview: payload.preview,
        createdAt,
      });
    }
  }

  subscribeForUser(userId: string): Observable<SseMessageEvent> {
    const notifications$ = this.stream$.pipe(
      filter((event) => event.userId === userId),
      map((event) => ({
        type: 'notification',
        data: JSON.stringify({
          kind: event.kind,
          subject: event.subject,
          preview: event.preview ?? '',
          createdAt: event.createdAt,
        }),
      })),
    );

    const heartbeat$ = interval(25_000).pipe(
      map(() => ({
        type: 'ping',
        data: '{}',
      })),
    );

    return merge(notifications$, heartbeat$);
  }
}

@Global()
@Module({
  providers: [NotificationRealtimeService],
  exports: [NotificationRealtimeService],
})
export class NotificationRealtimeModule {}
