import { Db } from '../../rbac/rbac.service';
import { sortedStringIds } from './smart-revoke-decision';

export interface BoundOfflineSeat {
  sessionId: string;
  attendanceId: string;
  updatedAtMs: number;
}

export interface ConsentedOfflineSeatGroup {
  userId: string;
  courseId: string;
  sessionIds: string[];
  seats?: BoundOfflineSeat[];
}

export interface ConsentedOfflineMapEntry {
  sessionIds: Set<string>;
  seatKeys: Set<string> | null;
}

export async function buildConsentedOfflineSeatsSnapshot(
  db: Db,
  previewId: string,
): Promise<Array<Required<ConsentedOfflineSeatGroup>>> {
  const items = await db.assignmentChangePreviewItem.findMany({
    where: {
      previewId,
      primaryProtectionCategory: 'OFFLINE_REGISTERED_SEAT',
    },
    select: {
      userId: true,
      courseId: true,
      offlineSessionIds: true,
    },
    orderBy: [{ userId: 'asc' }, { courseId: 'asc' }],
  });
  const normalized = items
    .map((item) => ({
      userId: item.userId,
      courseId: item.courseId,
      sessionIds: sortedStringIds(item.offlineSessionIds),
    }))
    .filter((item) => item.sessionIds.length > 0);
  if (normalized.length === 0) return [];

  const userIds = [...new Set(normalized.map((i) => i.userId))];
  const sessionIds = [...new Set(normalized.flatMap((i) => i.sessionIds))];
  const attendances = await db.offlineAttendance.findMany({
    where: {
      userId: { in: userIds },
      sessionId: { in: sessionIds },
      status: 'REGISTERED',
      checkedInAt: null,
      checkedOutAt: null,
      learnerSignatureKey: null,
    },
    select: {
      id: true,
      userId: true,
      sessionId: true,
      updatedAt: true,
      session: { select: { courseId: true } },
    },
  });

  const seatMap = new Map<string, BoundOfflineSeat[]>();
  for (const oa of attendances) {
    const pk = `${oa.userId}:${oa.session.courseId}`;
    const list = seatMap.get(pk) ?? [];
    list.push({
      sessionId: oa.sessionId,
      attendanceId: oa.id,
      updatedAtMs: oa.updatedAt.getTime(),
    });
    seatMap.set(pk, list);
  }

  return normalized.map((item) => {
    const allowedSessions = new Set(item.sessionIds);
    const seats = (seatMap.get(`${item.userId}:${item.courseId}`) ?? [])
      .filter((s) => allowedSessions.has(s.sessionId))
      .sort(
        (a, b) =>
          a.sessionId.localeCompare(b.sessionId) ||
          a.attendanceId.localeCompare(b.attendanceId),
      );
    return {
      userId: item.userId,
      courseId: item.courseId,
      sessionIds: item.sessionIds,
      seats,
    };
  });
}

export function parseConsentedOfflineSeats(
  raw: unknown,
): ConsentedOfflineSeatGroup[] {
  if (!Array.isArray(raw)) return [];
  const results: ConsentedOfflineSeatGroup[] = [];
  for (const item of raw as unknown[]) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (
      typeof rec.userId !== 'string' ||
      typeof rec.courseId !== 'string' ||
      !Array.isArray(rec.sessionIds)
    ) {
      continue;
    }
    const sessionIds = sortedStringIds(rec.sessionIds);
    const parsedSeats = Array.isArray(rec.seats)
      ? rec.seats.filter(
          (s): s is BoundOfflineSeat =>
            Boolean(
              s &&
                typeof s === 'object' &&
                typeof (s as { sessionId?: unknown }).sessionId === 'string' &&
                typeof (s as { attendanceId?: unknown }).attendanceId ===
                  'string' &&
                Number.isFinite((s as { updatedAtMs?: unknown }).updatedAtMs),
            ),
        )
      : undefined;
    results.push({
      userId: rec.userId,
      courseId: rec.courseId,
      sessionIds,
      ...(parsedSeats !== undefined ? { seats: parsedSeats } : {}),
    });
  }
  return results;
}

export function buildConsentedOfflineMap(
  raw: unknown,
): Map<string, ConsentedOfflineMapEntry> {
  const map = new Map<string, ConsentedOfflineMapEntry>();
  for (const entry of parseConsentedOfflineSeats(raw)) {
    map.set(`${entry.userId}:${entry.courseId}`, {
      sessionIds: new Set(entry.sessionIds),
      seatKeys:
        entry.seats !== undefined
          ? new Set(
              entry.seats.map(
                (s) => `${s.sessionId}:${s.attendanceId}:${s.updatedAtMs}`,
              ),
            )
          : null,
    });
  }
  return map;
}

export function hasBoundSeatConsent(
  offlineSeatConsent: boolean,
  consentedEntry: ConsentedOfflineMapEntry | undefined,
  seat: BoundOfflineSeat,
): boolean {
  if (
    !offlineSeatConsent ||
    !consentedEntry ||
    consentedEntry.seatKeys === null
  ) {
    return false;
  }
  return consentedEntry.seatKeys.has(
    `${seat.sessionId}:${seat.attendanceId}:${seat.updatedAtMs}`,
  );
}

export function hasAllRegisteredSeatsConsent(
  offlineSeatConsent: boolean,
  consentedEntry: ConsentedOfflineMapEntry | undefined,
  registeredSeats: BoundOfflineSeat[],
): boolean {
  if (!offlineSeatConsent) return false;
  if (registeredSeats.length === 0) return true;
  return registeredSeats.every((seat) =>
    hasBoundSeatConsent(offlineSeatConsent, consentedEntry, seat),
  );
}
