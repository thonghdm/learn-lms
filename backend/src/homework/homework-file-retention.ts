import { Prisma } from '@prisma/client';
import type { Db } from '../rbac/rbac.service';

export const ACTIVE_PURGE_STATUSES = [
  'PENDING',
  'PROCESSING',
  'FAILED',
] as const;

const AMBIGUOUS_DB_ERROR_CODES = new Set([
  'ECONNRESET',
  'ETIMEDOUT',
  'EPIPE',
  '57P01',
  '08006',
  '08003',
  '08000',
]);

export interface StoredFileRef {
  storageKey: string;
  storageDriver: string;
}

export interface MediaRemover {
  remove(stored: StoredFileRef): Promise<unknown>;
}

export function isAmbiguousTransactionOutcome(
  error: unknown,
  commitPending: boolean,
): boolean {
  if (commitPending) return true;
  if (
    error instanceof Prisma.PrismaClientInitializationError ||
    error instanceof Prisma.PrismaClientRustPanicError
  ) {
    return true;
  }
  const code = (error as { code?: unknown })?.code;
  return typeof code === 'string' && AMBIGUOUS_DB_ERROR_CODES.has(code);
}

export async function isPurgePending(
  db: Db,
  ownerType: string,
  ownerId: string,
): Promise<boolean> {
  return !!(await db.homeworkFileDeletion.findFirst({
    where: {
      ownerType,
      ownerId,
      status: { in: [...ACTIVE_PURGE_STATUSES] },
    },
    select: { id: true },
  }));
}

export function isSubmissionPurgePending(
  db: Db,
  submissionId: string,
): Promise<boolean> {
  return isPurgePending(db, 'HomeworkSubmission', submissionId);
}

export function isAttachmentPurgePending(
  db: Db,
  attachmentId: string,
): Promise<boolean> {
  return isPurgePending(db, 'HomeworkAssignmentAttachment', attachmentId);
}

export async function removeUnreferencedStoredFile(
  db: Db,
  media: MediaRemover,
  stored: StoredFileRef,
): Promise<boolean> {
  const where = {
    storageKey: stored.storageKey,
    storageDriver: stored.storageDriver,
  };
  const [
    attempts,
    attachments,
    assets,
    proctorSessions,
    learnerAttendances,
    externalCertificates,
  ] = await Promise.all([
    db.homeworkSubmissionAttempt.count({ where }),
    db.homeworkAssignmentAttachment.count({ where }),
    db.mediaAsset.count({ where }),
    db.offlineSession?.count
      ? db.offlineSession.count({
          where: {
            proctorSignatureKey: stored.storageKey,
            proctorSignatureDriver: stored.storageDriver,
          },
        })
      : Promise.resolve(0),
    db.offlineAttendance?.count
      ? db.offlineAttendance.count({
          where: {
            learnerSignatureKey: stored.storageKey,
            learnerSignatureDriver: stored.storageDriver,
          },
        })
      : Promise.resolve(0),
    stored.storageDriver === 'local' && db.certificate?.count
      ? db.certificate.count({
          where: { fileStorageKey: stored.storageKey },
        })
      : Promise.resolve(0),
  ]);

  if (
    !attempts &&
    !attachments &&
    !assets &&
    !proctorSessions &&
    !learnerAttendances &&
    !externalCertificates
  ) {
    await media.remove(stored);
    return true;
  }
  return false;
}

export async function cleanupUploadOnError(
  db: Db,
  media: MediaRemover,
  stored: StoredFileRef,
  error: unknown,
  commitPending: boolean,
): Promise<boolean> {
  if (isAmbiguousTransactionOutcome(error, commitPending)) {
    return false;
  }
  return removeUnreferencedStoredFile(db, media, stored);
}
