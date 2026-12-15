import type { Db } from '../../rbac/rbac.service';
import type {
  MediaFilesService,
  StoredAssetFile,
} from './media-files.service';

export async function safeRollbackStoredFile(
  db: Pick<
    Db,
    | 'mediaAsset'
    | 'homeworkSubmissionAttempt'
    | 'homeworkAssignmentAttachment'
    | 'offlineSession'
    | 'offlineAttendance'
    | 'certificate'
  >,
  files: Pick<MediaFilesService, 'remove'>,
  stored: StoredAssetFile,
): Promise<boolean> {
  try {
    const [
      assetRef,
      attemptRef,
      attachmentRef,
      sessionRef,
      attendanceRef,
      certRef,
    ] = await Promise.all([
      db.mediaAsset.findFirst({
        where: {
          storageDriver: stored.storageDriver,
          storageKey: stored.storageKey,
        },
        select: { id: true },
      }),
      db.homeworkSubmissionAttempt.findFirst({
        where: {
          storageDriver: stored.storageDriver,
          storageKey: stored.storageKey,
        },
        select: { id: true },
      }),
      db.homeworkAssignmentAttachment.findFirst({
        where: {
          storageDriver: stored.storageDriver,
          storageKey: stored.storageKey,
        },
        select: { id: true },
      }),
      db.offlineSession.findFirst({
        where: {
          proctorSignatureDriver: stored.storageDriver,
          proctorSignatureKey: stored.storageKey,
        },
        select: { id: true },
      }),
      db.offlineAttendance.findFirst({
        where: {
          learnerSignatureDriver: stored.storageDriver,
          learnerSignatureKey: stored.storageKey,
        },
        select: { id: true },
      }),
      stored.storageDriver === 'local'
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
