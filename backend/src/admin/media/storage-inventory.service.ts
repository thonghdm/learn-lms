import { Injectable, Optional } from '@nestjs/common';
import { constants } from 'node:fs';
import { access, lstat, realpath } from 'node:fs/promises';
import { isAbsolute, relative, resolve } from 'node:path';
import { PrismaService } from '../../prisma/prisma.service';
import { MediaStorageService } from '../../media-storage/media-storage.service';
import {
  StorageKeyClassification,
  StorageKeyContext,
  StorageKeyFactory,
} from '../../media-storage/storage-key.factory';
import { MediaFilesService } from './media-files.service';
import { assetUrl } from './media.service';

export type MigrationAction =
  | 'NONE'
  | 'DRY_RUN_MIGRATE_WITH_APPROVAL'
  | 'PRESERVE_LOCAL_ONLY'
  | 'MANUAL_REVIEW';

export interface StorageInventoryEntry {
  sourceTable: string;
  recordId: string;
  storageDriver: string;
  storageKey: string;
  classification: StorageKeyClassification | 'LOCAL_EXTERNAL_CERT';
  proposedPrefix: string | null;
  migrationAction: MigrationAction;
}

export interface StorageInventoryReport {
  generatedAt: string;
  readOnly: true;
  requiresApprovalForMigration: true;
  environment: string;
  activeDriver: 'local' | 'b2';
  remoteScanned: boolean;
  incompleteScan: boolean;
  scanWarnings: string[];
  ownedB2Namespaces: string[];
  summary: {
    totalRecordedReferences: number;
    structuredCount: number;
    unstructuredLegacyCount: number;
    missingPhysicalCount: number;
    inaccessibleCount: number;
    recentUncommittedCount: number;
    potentialOrphanCount: number;
    sharedReferenceCount: number;
    externalCertificatesLocalOnlyCount: number;
  };
  unstructuredLegacyKeys: StorageInventoryEntry[];
  missingPhysicalObjects: {
    sourceTable: string;
    recordId: string;
    storageDriver: string;
    storageKey: string;
    reason: string;
  }[];
  inaccessibleObjects: {
    sourceTable: string;
    recordId: string;
    storageDriver: string;
    storageKey: string;
    reason: string;
  }[];
  recentUncommittedObjects: {
    storageDriver: 'local' | 'b2';
    storageKey: string;
    sizeBytes?: number;
    lastModified?: string;
  }[];
  potentialOrphanObjects: {
    storageDriver: 'local' | 'b2';
    storageKey: string;
    sizeBytes?: number;
    legacyNamespace?: boolean;
    safeToDelete: false;
  }[];
  sharedPhysicalReferences: {
    storageDriver: string;
    storageKey: string;
    referenceCount: number;
    references: { sourceTable: string; recordId: string }[];
  }[];
  proposedMigrations: {
    sourceTable: string;
    recordId: string;
    storageDriver: string;
    sourceKey: string;
    proposedPrefix: string;
    requiresApproval: true;
    action: MigrationAction;
  }[];
}

@Injectable()
export class StorageInventoryService {
  private readonly keyFactory: StorageKeyFactory;

  constructor(
    private readonly db: PrismaService,
    private readonly files: MediaFilesService,
    private readonly b2: MediaStorageService,
    @Optional() keyFactory?: StorageKeyFactory,
  ) {
    this.keyFactory = keyFactory ?? new StorageKeyFactory();
  }

  private async inspectLocalPresence(
    key: string,
  ): Promise<'OK' | 'MISSING' | 'INACCESSIBLE'> {
    if (!this.files.isReadableStorageKey('local', key)) {
      return 'INACCESSIBLE';
    }
    const target = resolve(this.files.localRoot, key);
    try {
      const info = await lstat(target);
      if (info.isSymbolicLink() || !info.isFile()) return 'INACCESSIBLE';
      const [rootReal, targetReal] = await Promise.all([
        realpath(this.files.localRoot),
        realpath(target),
      ]);
      const inside = relative(rootReal, targetReal);
      if (inside.startsWith('..') || isAbsolute(inside)) return 'INACCESSIBLE';
      await access(targetReal, constants.R_OK);
      return 'OK';
    } catch (error) {
      const code = (error as NodeJS.ErrnoException)?.code;
      return code === 'ENOENT' ? 'MISSING' : 'INACCESSIBLE';
    }
  }

  private async inspectExternalCertPresence(
    fileStorageKey: string,
  ): Promise<'OK' | 'MISSING' | 'INACCESSIBLE'> {
    if (
      !fileStorageKey ||
      fileStorageKey.includes('/') ||
      fileStorageKey.includes('\\') ||
      fileStorageKey.includes('..') ||
      fileStorageKey.includes('\0')
    ) {
      return 'INACCESSIBLE';
    }
    const target = resolve(
      this.files.localRoot,
      'external-certificates',
      fileStorageKey,
    );
    try {
      const info = await lstat(target);
      if (info.isSymbolicLink() || !info.isFile()) return 'INACCESSIBLE';
      await access(target, constants.R_OK);
      return 'OK';
    } catch (error) {
      const code = (error as NodeJS.ErrnoException)?.code;
      return code === 'ENOENT' ? 'MISSING' : 'INACCESSIBLE';
    }
  }

  async generateReport(
    options?: {
      includeRemote?: boolean;
      maxRemotePages?: number;
      graceMinutes?: number;
    },
  ): Promise<StorageInventoryReport> {
    const includeRemote =
      Boolean(options?.includeRemote) && this.files.driver === 'b2';
    const graceMs = Math.max(0, (options?.graceMinutes ?? 15) * 60_000);
    const recentCutoff = Date.now() - graceMs;
    const scanWarnings: string[] = [];
    let incompleteScan = !includeRemote && this.files.driver === 'b2';
    const [
      assets,
      courses,
      lessons,
      programs,
      settings,
      templates,
      announcements,
      attempts,
      attachments,
      sessions,
      attendances,
      externalCerts,
    ] = await Promise.all([
      this.db.mediaAsset.findMany({
        select: {
          id: true,
          storageDriver: true,
          storageKey: true,
          mimeType: true,
          ownerCourseId: true,
          scheduledDeleteAt: true,
        },
      }),
      this.db.course.findMany({
        where: {
          organizationId: 'default-academic',
          OR: [
            { imageUrl: { contains: '/media/assets/' } },
            { description: { contains: '/media/assets/' } },
          ],
        },
        select: { id: true, imageUrl: true, description: true },
      }),
      this.db.lesson.findMany({
        where: { course: { organizationId: 'default-academic' } },
        select: {
          id: true,
          courseId: true,
          videoUrl: true,
          content: true,
          description: true,
          primaryMediaId: true,
          attachmentMediaIds: true,
        },
      }),
      this.db.learningProgram.findMany({
        where: {
          coverUrl: { contains: '/media/assets/' },
          courses: { every: { course: { organizationId: 'default-academic' } } },
        },
        select: { id: true, coverUrl: true },
      }),
      this.db.siteSettings.findMany({
        select: {
          logoUrl: true,
          defaultCourseCoverUrl: true,
          defaultProgramCoverUrl: true,
          watermarkImageUrl: true,
        },
      }),
      this.db.certificateTemplate.findMany({
        select: { id: true, backgroundUrl: true, configJson: true },
      }),
      this.db.announcement?.findMany
        ? this.db.announcement.findMany({
            where: { contentHtml: { contains: '/media/assets/' } },
            select: { id: true, contentHtml: true },
          })
        : Promise.resolve([]),
      this.db.homeworkSubmissionAttempt.findMany({
        select: {
          id: true,
          storageDriver: true,
          storageKey: true,
          submissionId: true,
          submission: { select: { assignmentId: true } },
        },
      }),
      this.db.homeworkAssignmentAttachment.findMany({
        select: {
          id: true,
          assignmentId: true,
          storageDriver: true,
          storageKey: true,
        },
      }),
      this.db.offlineSession.findMany({
        where: { proctorSignatureKey: { not: null } },
        select: {
          id: true,
          proctorSignatureDriver: true,
          proctorSignatureKey: true,
        },
      }),
      this.db.offlineAttendance.findMany({
        where: { learnerSignatureKey: { not: null } },
        select: {
          id: true,
          sessionId: true,
          learnerSignatureDriver: true,
          learnerSignatureKey: true,
        },
      }),
      this.db.certificate.findMany({
        where: {
          organizationId: 'default-academic',
          source: 'EXTERNAL',
          fileStorageKey: { not: null },
        },
        select: { id: true, fileStorageKey: true },
      }),
    ]);

    const remoteKeys = new Set<string>();
    const remoteObjects: { key: string; size?: number; lastModified?: string }[] = [];
    if (includeRemote) {
      for (const ns of this.keyFactory.ownedB2Namespaces()) {
        try {
          if (typeof this.b2.listObjectsPage === 'function') {
            const page = await this.b2.listObjectsPage(ns, {
              maxPages: options?.maxRemotePages ?? 5,
            });
            if (page.truncated) {
              incompleteScan = true;
              scanWarnings.push(
                `Remote listing truncated for namespace ${ns} after ${page.pagesScanned} pages`,
              );
            }
            for (const obj of page.items) {
              if (!remoteKeys.has(obj.key)) {
                remoteKeys.add(obj.key);
                remoteObjects.push(obj);
              }
            }
          } else {
            const listed = await this.b2.listObjects(ns);
            for (const obj of listed) {
              if (!remoteKeys.has(obj.key)) {
                remoteKeys.add(obj.key);
                remoteObjects.push(obj);
              }
            }
          }
        } catch {
          incompleteScan = true;
          scanWarnings.push(
            `Remote listing failed or timed out for namespace ${ns}`,
          );
        }
      }
    }

    const resolveAssetProposedContext = (
      asset: (typeof assets)[number],
    ): StorageKeyContext => {
      const url = assetUrl(asset.id);
      const matchedCourse = courses.find(
        (c) => c.imageUrl?.endsWith(url) || c.description?.includes(url),
      );
      if (matchedCourse) {
        return { purpose: 'COURSE_COVER', courseId: matchedCourse.id };
      }
      const matchedLesson = lessons.find(
        (l) =>
          l.primaryMediaId === asset.id ||
          (Array.isArray(l.attachmentMediaIds) &&
            l.attachmentMediaIds.includes(asset.id)) ||
          l.videoUrl?.includes(url) ||
          l.content?.includes(url) ||
          l.description?.includes(url),
      );
      if (matchedLesson) {
        return {
          purpose: asset.mimeType.startsWith('video/')
            ? 'LESSON_VIDEO'
            : asset.mimeType.startsWith('image/')
              ? 'LESSON_IMAGE'
              : 'LESSON_ATTACHMENT',
          courseId: matchedLesson.courseId,
          lessonId: matchedLesson.id,
        };
      }
      const matchedProgram = programs.find((p) => p.coverUrl?.endsWith(url));
      if (matchedProgram) {
        return { purpose: 'PROGRAM_COVER', programId: matchedProgram.id };
      }
      if (
        templates.some(
          (t) =>
            t.backgroundUrl?.endsWith(url) ||
            JSON.stringify(t.configJson ?? '').includes(url),
        )
      ) {
        return { purpose: 'CERTIFICATE_TEMPLATE' };
      }
      if (
        settings.some(
          (s) =>
            s.logoUrl?.endsWith(url) || s.watermarkImageUrl?.endsWith(url),
        )
      ) {
        return { purpose: 'SITE_LOGO' };
      }
      if (
        settings.some(
          (s) =>
            s.defaultCourseCoverUrl?.endsWith(url) ||
            s.defaultProgramCoverUrl?.endsWith(url),
        )
      ) {
        return { purpose: 'SITE_BANNER' };
      }
      if (asset.ownerCourseId && asset.mimeType.startsWith('image/')) {
        return { purpose: 'COURSE_COVER', courseId: asset.ownerCourseId };
      }
      if (announcements.some((a) => a.contentHtml?.includes(url))) {
        return { purpose: this.keyFactory.resolveLibraryPurpose(asset.mimeType) };
      }
      if (asset.scheduledDeleteAt) {
        return { purpose: 'TEMPORARY' };
      }
      return { purpose: this.keyFactory.resolveLibraryPurpose(asset.mimeType) };
    };

    const recordedMap = new Map<
      string,
      {
        storageDriver: string;
        storageKey: string;
        references: { sourceTable: string; recordId: string }[];
      }
    >();
    const addReference = (
      sourceTable: string,
      recordId: string,
      storageDriver: string,
      storageKey: string,
    ) => {
      const composite = `${storageDriver}:${storageKey}`;
      const existing = recordedMap.get(composite);
      if (existing) {
        existing.references.push({ sourceTable, recordId });
      } else {
        recordedMap.set(composite, {
          storageDriver,
          storageKey,
          references: [{ sourceTable, recordId }],
        });
      }
    };

    const unstructuredLegacyKeys: StorageInventoryEntry[] = [];
    const missingPhysicalObjects: StorageInventoryReport['missingPhysicalObjects'] =
      [];
    const inaccessibleObjects: StorageInventoryReport['inaccessibleObjects'] =
      [];
    const proposedMigrations: StorageInventoryReport['proposedMigrations'] = [];
    let structuredCount = 0;
    let totalRecordedReferences = 0;

    const inspectRecord = async (
      sourceTable: string,
      recordId: string,
      storageDriver: string,
      storageKey: string,
      proposedContext: StorageKeyContext,
    ) => {
      totalRecordedReferences++;
      addReference(sourceTable, recordId, storageDriver, storageKey);
      const classification = this.keyFactory.classifyKey(
        storageDriver,
        storageKey,
      );
      if (classification === 'STRUCTURED') {
        structuredCount++;
      } else {
        const proposedPrefix = this.keyFactory.buildPrefix(proposedContext);
        const action: MigrationAction =
          classification === 'UNEXPECTED'
            ? 'MANUAL_REVIEW'
            : 'DRY_RUN_MIGRATE_WITH_APPROVAL';
        unstructuredLegacyKeys.push({
          sourceTable,
          recordId,
          storageDriver,
          storageKey,
          classification,
          proposedPrefix,
          migrationAction: action,
        });
        proposedMigrations.push({
          sourceTable,
          recordId,
          storageDriver,
          sourceKey: storageKey,
          proposedPrefix,
          requiresApproval: true,
          action,
        });
      }
      if (storageDriver === 'local') {
        const status = await this.inspectLocalPresence(storageKey);
        if (status === 'MISSING') {
          missingPhysicalObjects.push({
            sourceTable,
            recordId,
            storageDriver,
            storageKey,
            reason: 'Missing local file',
          });
        } else if (status === 'INACCESSIBLE') {
          inaccessibleObjects.push({
            sourceTable,
            recordId,
            storageDriver,
            storageKey,
            reason: 'Local file inaccessible or unsafe symlink',
          });
        }
      } else if (storageDriver === 'b2' && includeRemote && !incompleteScan) {
        if (!remoteKeys.has(storageKey)) {
          missingPhysicalObjects.push({
            sourceTable,
            recordId,
            storageDriver,
            storageKey,
            reason: 'Missing B2 object',
          });
        }
      }
    };

    for (const asset of assets) {
      await inspectRecord(
        'MediaAsset',
        asset.id,
        asset.storageDriver,
        asset.storageKey,
        resolveAssetProposedContext(asset),
      );
    }
    for (const attempt of attempts) {
      await inspectRecord(
        'HomeworkSubmissionAttempt',
        attempt.id,
        attempt.storageDriver,
        attempt.storageKey,
        {
          purpose: 'HOMEWORK_SUBMISSION',
          assignmentId: attempt.submission.assignmentId,
          submissionId: attempt.submissionId,
        },
      );
    }
    for (const attachment of attachments) {
      await inspectRecord(
        'HomeworkAssignmentAttachment',
        attachment.id,
        attachment.storageDriver,
        attachment.storageKey,
        {
          purpose: 'HOMEWORK_ATTACHMENT',
          assignmentId: attachment.assignmentId,
        },
      );
    }
    for (const session of sessions) {
      if (!session.proctorSignatureKey || !session.proctorSignatureDriver) {
        continue;
      }
      await inspectRecord(
        'OfflineSession',
        session.id,
        session.proctorSignatureDriver,
        session.proctorSignatureKey,
        { purpose: 'ATTENDANCE_SIGNATURE', sessionId: session.id },
      );
    }
    for (const attendance of attendances) {
      if (
        !attendance.learnerSignatureKey ||
        !attendance.learnerSignatureDriver
      ) {
        continue;
      }
      await inspectRecord(
        'OfflineAttendance',
        attendance.id,
        attendance.learnerSignatureDriver,
        attendance.learnerSignatureKey,
        { purpose: 'ATTENDANCE_SIGNATURE', sessionId: attendance.sessionId },
      );
    }

    for (const cert of externalCerts) {
      if (!cert.fileStorageKey) continue;
      totalRecordedReferences++;
      addReference(
        'Certificate',
        cert.id,
        'local-external-certificates',
        cert.fileStorageKey,
      );
      const certPresence = await this.inspectExternalCertPresence(
        cert.fileStorageKey,
      );
      if (certPresence === 'MISSING') {
        missingPhysicalObjects.push({
          sourceTable: 'Certificate',
          recordId: cert.id,
          storageDriver: 'local',
          storageKey: `external-certificates/${cert.fileStorageKey}`,
          reason: 'Missing local external certificate file',
        });
      } else if (certPresence === 'INACCESSIBLE') {
        inaccessibleObjects.push({
          sourceTable: 'Certificate',
          recordId: cert.id,
          storageDriver: 'local',
          storageKey: `external-certificates/${cert.fileStorageKey}`,
          reason: 'External certificate file inaccessible or unsafe symlink',
        });
      }
    }

    const recentUncommittedObjects: StorageInventoryReport['recentUncommittedObjects'] =
      [];
    const potentialOrphanObjects: StorageInventoryReport['potentialOrphanObjects'] =
      [];
    const localFiles = await this.files.listLocalOwnedFiles();
    for (const file of localFiles) {
      if (!recordedMap.has(`local:${file.key}`)) {
        const mtime = Date.parse(file.updatedAt);
        if (Number.isFinite(mtime) && mtime >= recentCutoff) {
          recentUncommittedObjects.push({
            storageDriver: 'local',
            storageKey: file.key,
            sizeBytes: file.sizeBytes,
            lastModified: file.updatedAt,
          });
        } else {
          potentialOrphanObjects.push({
            storageDriver: 'local',
            storageKey: file.key,
            sizeBytes: file.sizeBytes,
            legacyNamespace: false,
            safeToDelete: false,
          });
        }
      }
    }
    if (includeRemote) {
      for (const obj of remoteObjects) {
        if (!recordedMap.has(`b2:${obj.key}`)) {
          const mtime = obj.lastModified ? Date.parse(obj.lastModified) : NaN;
          if (Number.isFinite(mtime) && mtime >= recentCutoff) {
            recentUncommittedObjects.push({
              storageDriver: 'b2',
              storageKey: obj.key,
              sizeBytes: obj.size,
              lastModified: obj.lastModified,
            });
          } else {
            potentialOrphanObjects.push({
              storageDriver: 'b2',
              storageKey: obj.key,
              sizeBytes: obj.size,
              legacyNamespace:
                obj.key.startsWith('lets-learn/') ||
                this.keyFactory.trustedReadPrefixes.some((p) =>
                  obj.key.startsWith(p),
                ),
              safeToDelete: false,
            });
          }
        }
      }
    }

    const sharedPhysicalReferences = [...recordedMap.values()]
      .filter((entry) => entry.references.length > 1)
      .map((entry) => ({
        storageDriver: entry.storageDriver,
        storageKey: entry.storageKey,
        referenceCount: entry.references.length,
        references: entry.references,
      }));

    return {
      generatedAt: new Date().toISOString(),
      readOnly: true,
      requiresApprovalForMigration: true,
      environment: this.keyFactory.env,
      activeDriver: this.files.driver,
      remoteScanned: includeRemote,
      incompleteScan,
      scanWarnings,
      ownedB2Namespaces: this.keyFactory.ownedB2Namespaces(),
      summary: {
        totalRecordedReferences,
        structuredCount,
        unstructuredLegacyCount: unstructuredLegacyKeys.length,
        missingPhysicalCount: missingPhysicalObjects.length,
        inaccessibleCount: inaccessibleObjects.length,
        recentUncommittedCount: recentUncommittedObjects.length,
        potentialOrphanCount: potentialOrphanObjects.length,
        sharedReferenceCount: sharedPhysicalReferences.length,
        externalCertificatesLocalOnlyCount: externalCerts.length,
      },
      unstructuredLegacyKeys,
      missingPhysicalObjects,
      inaccessibleObjects,
      recentUncommittedObjects,
      potentialOrphanObjects,
      sharedPhysicalReferences,
      proposedMigrations,
    };
  }
}
