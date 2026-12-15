import { HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Db } from '../../rbac/rbac.service';
import type {
  MediaFilesService,
  StoredAssetFile,
} from './media-files.service';

export type RollbackOutcome =
  | 'STORAGE_FAILURE_BEFORE_DB'
  | 'CONFIRMED_ROLLBACK'
  | 'COMMIT_OUTCOME_UNCERTAIN'
  | 'UNKNOWN_OUTCOME';

const DETERMINISTIC_PRISMA_ROLLBACK_CODES = new Set([
  'P2000',
  'P2002',
  'P2003',
  'P2006',
  'P2011',
  'P2025',
]);

export function classifyTransactionFailure(
  error: unknown,
  callbackCompleted: boolean,
): RollbackOutcome {
  if (callbackCompleted) {
    return 'COMMIT_OUTCOME_UNCERTAIN';
  }
  if (error instanceof HttpException) {
    return 'CONFIRMED_ROLLBACK';
  }
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    DETERMINISTIC_PRISMA_ROLLBACK_CODES.has(error.code)
  ) {
    return 'CONFIRMED_ROLLBACK';
  }
  return 'UNKNOWN_OUTCOME';
}

export async function safeRollbackStoredFile(
  db: Partial<
    Pick<
      Db,
      | 'mediaAsset'
      | 'homeworkSubmissionAttempt'
      | 'homeworkAssignmentAttachment'
      | 'offlineSession'
      | 'offlineAttendance'
      | 'certificate'
    >
  >,
  files: Pick<MediaFilesService, 'remove'>,
  stored: StoredAssetFile,
  options?: { outcome?: RollbackOutcome },
): Promise<boolean> {
  const outcome = options?.outcome ?? 'CONFIRMED_ROLLBACK';
  if (outcome === 'COMMIT_OUTCOME_UNCERTAIN' || outcome === 'UNKNOWN_OUTCOME') {
    return false;
  }
  try {
    const [
      assetRef,
      attemptRef,
      attachmentRef,
      sessionRef,
      attendanceRef,
      certRef,
    ] = await Promise.all([
      db.mediaAsset?.findFirst
        ? db.mediaAsset.findFirst({
            where: {
              storageDriver: stored.storageDriver,
              storageKey: stored.storageKey,
            },
            select: { id: true },
          })
        : Promise.resolve(null),
      db.homeworkSubmissionAttempt?.findFirst
        ? db.homeworkSubmissionAttempt.findFirst({
            where: {
              storageDriver: stored.storageDriver,
              storageKey: stored.storageKey,
            },
            select: { id: true },
          })
        : Promise.resolve(null),
      db.homeworkAssignmentAttachment?.findFirst
        ? db.homeworkAssignmentAttachment.findFirst({
            where: {
              storageDriver: stored.storageDriver,
              storageKey: stored.storageKey,
            },
            select: { id: true },
          })
        : Promise.resolve(null),
      db.offlineSession?.findFirst
        ? db.offlineSession.findFirst({
            where: {
              proctorSignatureDriver: stored.storageDriver,
              proctorSignatureKey: stored.storageKey,
            },
            select: { id: true },
          })
        : Promise.resolve(null),
      db.offlineAttendance?.findFirst
        ? db.offlineAttendance.findFirst({
            where: {
              learnerSignatureDriver: stored.storageDriver,
              learnerSignatureKey: stored.storageKey,
            },
            select: { id: true },
          })
        : Promise.resolve(null),
      stored.storageDriver === 'local' && db.certificate?.findFirst
        ? db.certificate.findFirst({
            where: { fileStorageKey: stored.storageKey },
            select: { id: true },
          })
        : Promise.resolve(null),
    ]);
    if (
      assetRef ||
      attemptRef ||
      attachmentRef ||
      sessionRef ||
      attendanceRef ||
      certRef
    ) {
      return false;
    }
    await files.remove(stored);
    return true;
  } catch {
    return false;
  }
}
