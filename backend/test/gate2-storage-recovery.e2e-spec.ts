import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { CourseBuilderService } from '../src/admin/courses/course-builder.service';
import { AdminService } from '../src/admin/admin.service';
import { EnrollmentTargetsService } from '../src/admin/assignments/enrollment-targets.service';
import { MediaCleanupWorker } from '../src/admin/media/media-cleanup.worker';
import { MediaFilesService } from '../src/admin/media/media-files.service';
import { MediaFoldersService } from '../src/admin/media/media-folders.service';
import { MediaService } from '../src/admin/media/media.service';
import { StorageInventoryService } from '../src/admin/media/storage-inventory.service';
import { CoursesService } from '../src/courses/courses.service';
import { EnrollmentsService } from '../src/enrollments/enrollments.service';
import { MediaStorageService } from '../src/media-storage/media-storage.service';
import { StorageKeyFactory } from '../src/media-storage/storage-key.factory';
import { CourseCompletionService } from '../src/progress/course-completion.service';
import { RbacService } from '../src/rbac/rbac.service';
import {
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
} from './postgres-test-db';

const PNG_BUFFER = Buffer.from([
  137, 80, 78, 71, 13, 10, 26, 10,
  0, 0, 0, 13, 73, 72, 68, 82,
  0, 0, 0, 1, 0, 0, 0, 1,
  8, 2, 0, 0, 0, 144, 119, 83, 222,
]);

function sha256(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex');
}

describe('Gate 2 — Storage integrity, historical preservation, and recovery', () => {
  jest.setTimeout(60_000);
  let fixture: IsolatedPostgresTestDb;
  let db: IsolatedPostgresTestDb['db'];
  let sandboxDir: string;
  let files: MediaFilesService;
  let media: MediaService;
  let worker: MediaCleanupWorker;
  let inventory: StorageInventoryService;
  let admin: AdminService;
  let courses: CoursesService;
  let enrollments: EnrollmentsService;
  let adminUser: { id: string; sessionId: string };
  let learnerUser: { id: string };

  beforeAll(async () => {
    fixture = createIsolatedPostgresTestDb('gate2');
    db = fixture.db;
    sandboxDir = await mkdtemp(join(tmpdir(), 'gate2-storage-'));
    const config = new ConfigService({
      MEDIA_STORAGE_DRIVER: 'local',
      MEDIA_LOCAL_DIR: sandboxDir,
      STORAGE_ENV: 'test',
      STORAGE_APP_PREFIX: 'lms',
    });
    const keyFactory = new StorageKeyFactory(config);
    const b2 = new MediaStorageService(config, keyFactory);
    files = new MediaFilesService(config, b2, keyFactory);
    const rbac = new RbacService(db);
    const folders = new MediaFoldersService(rbac);
    media = new MediaService(db, rbac, files, folders, keyFactory);
    worker = new MediaCleanupWorker(db, media);
    inventory = new StorageInventoryService(db, files, b2);
    const targets = new EnrollmentTargetsService(db);
    const builder = new CourseBuilderService(db, rbac);
    admin = new AdminService(db, builder, rbac, files, targets);
    courses = new CoursesService(db, rbac, targets);
    const completion = new CourseCompletionService();
    enrollments = new EnrollmentsService(db, completion, rbac);

    const role = await db.role.findFirstOrThrow({
      where: { isSystemAdmin: true },
    });
    const createdAdmin = await db.user.create({
      data: {
        username: 'gate2-admin',
        email: 'gate2-admin@test.invalid',
        password: 'unused',
        memberships: {
          create: {
            organizationId: 'default-academic',
            role: 'admin',
            active: true,
          },
        },
      },
      select: { id: true },
    });
    await db.userRole.create({
      data: { userId: createdAdmin.id, roleId: role.id },
    });
    const adminSession = await db.authSession.create({
      data: {
        userId: createdAdmin.id,
        expiresAt: new Date(Date.now() + 3_600_000),
      },
      select: { id: true },
    });
    adminUser = { id: createdAdmin.id, sessionId: adminSession.id };

    learnerUser = await db.user.create({
      data: {
        username: 'gate2-learner',
        email: 'gate2-learner@test.invalid',
        password: 'unused',
        memberships: {
          create: {
            organizationId: 'default-academic',
            role: 'member',
            active: true,
          },
        },
      },
      select: { id: true },
    });
  }, 60_000);

  afterAll(async () => {
    await fixture?.cleanup();
    if (sandboxDir) {
      await rm(sandboxDir, { recursive: true, force: true });
    }
  });

  it('MediaCleanupWorker defaults to disabled and dry-run, and dry-run never deletes files', async () => {
    expect(MediaCleanupWorker.isScheduledRunEnabled({})).toBe(false);
    expect(MediaCleanupWorker.isScheduledRunDryRun({})).toBe(true);
    expect(
      MediaCleanupWorker.isScheduledRunDryRun({
        MEDIA_CLEANUP_DRY_RUN: 'false',
      }),
    ).toBe(false);

    const unreferenced = await media.upload(
      { originalname: 'expired-unowned.png', mimetype: 'image/png', buffer: PNG_BUFFER },
      { purpose: 'LIBRARY_IMAGE' },
      adminUser.id,
    );
    const referenced = await media.upload(
      { originalname: 'expired-owned.png', mimetype: 'image/png', buffer: PNG_BUFFER },
      { purpose: 'LIBRARY_IMAGE' },
      adminUser.id,
    );
    const past = new Date(Date.now() - 120_000);
    await db.mediaAsset.updateMany({
      where: { id: { in: [unreferenced.id, referenced.id] } },
      data: { scheduledDeleteAt: past },
    });
    await courses.create(
      { title: 'Gate2 Ref Course', price: 0, imageUrl: referenced.url },
      adminUser.id,
    );

    const dry = await worker.cleanupExpired({ dryRun: true });
    expect(dry.dryRun).toBe(true);
    expect(dry.candidates).toBeGreaterThanOrEqual(1);
    expect(dry.deleted).toBe(0);
    expect(
      await db.mediaAsset.findUnique({ where: { id: unreferenced.id } }),
    ).not.toBeNull();
    expect(existsSync(join(sandboxDir, unreferenced.storageKey))).toBe(true);

    const live = await worker.cleanupExpired({ dryRun: false });
    expect(live.dryRun).toBe(false);
    expect(live.deleted).toBe(1);
    expect(
      await db.mediaAsset.findUnique({ where: { id: unreferenced.id } }),
    ).toBeNull();
    expect(existsSync(join(sandboxDir, unreferenced.storageKey))).toBe(false);
    expect(
      await db.mediaAsset.findUnique({ where: { id: referenced.id } }),
    ).not.toBeNull();
    expect(existsSync(join(sandboxDir, referenced.storageKey))).toBe(true);

    const rerun = await worker.cleanupExpired({ dryRun: false });
    expect(rerun.deleted).toBe(0);
  });

  it('G2-08: physically missing object surfaces NotFoundException instead of bogus success', async () => {
    const uploaded = await media.upload(
      { originalname: 'missing-disk.png', mimetype: 'image/png', buffer: PNG_BUFFER },
      { purpose: 'LIBRARY_IMAGE' },
      adminUser.id,
    );
    await rm(join(sandboxDir, uploaded.storageKey), { force: true });

    await expect(files.localFile(uploaded.storageKey)).rejects.toThrow(
      NotFoundException,
    );

    const report = await inventory.generateReport();
    expect(report.summary.missingPhysicalCount).toBeGreaterThanOrEqual(1);

    await db.mediaAsset.delete({ where: { id: uploaded.id } });
  });

  it('G2-11 & G2-12: course archive and learner cancellation preserve all historical files and hashes', async () => {
    const cover = await media.upload(
      { originalname: 'hist-cover.png', mimetype: 'image/png', buffer: PNG_BUFFER },
      { purpose: 'COURSE_COVER' },
      adminUser.id,
    );
    const course = await courses.create(
      {
        title: 'Gate2 Historical Course',
        price: 0,
        imageUrl: cover.url,
        deliveryMode: 'OFFLINE',
      },
      adminUser.id,
    );
    const lesson = await db.lesson.create({
      data: {
        courseId: course.id,
        title: 'Gate2 Lesson 1',
        content: 'Historical lesson content',
        order: 1,
      },
    });
    const hwAssignment = await db.homeworkAssignment.create({
      data: {
        courseId: course.id,
        title: 'Gate2 Homework',
        prompt: 'Submit work',
        status: 'PUBLISHED',
        requiredForCompletion: true,
      },
    });

    const hwAttachmentKey = 'lms/test/homework/assignments/gate2-prompt.pdf';
    const hwAttachmentBytes = Buffer.from('%PDF-1.4\ngate2-assignment');
    await mkdir(dirname(join(sandboxDir, hwAttachmentKey)), { recursive: true });
    await writeFile(join(sandboxDir, hwAttachmentKey), hwAttachmentBytes);
    const hwAttachment = await db.homeworkAssignmentAttachment.create({
      data: {
        assignmentId: hwAssignment.id,
        displayName: 'Gate2 Prompt',
        originalName: 'gate2-prompt.pdf',
        mimeType: 'application/pdf',
        size: hwAttachmentBytes.length,
        storageDriver: 'local',
        storageKey: hwAttachmentKey,
      },
    });

    const enrollment = await db.enrollment.create({
      data: {
        userId: learnerUser.id,
        courseId: course.id,
        status: 'ACTIVE',
      },
    });
    const submission = await db.homeworkSubmission.create({
      data: {
        assignmentId: hwAssignment.id,
        userId: learnerUser.id,
        currentStatus: 'SUBMITTED',
        currentAttemptNumber: 1,
      },
    });
    const hwSubKey = 'lms/test/homework/submissions/gate2-sub.pdf';
    const hwSubBytes = Buffer.from('%PDF-1.4\ngate2-submission');
    await mkdir(dirname(join(sandboxDir, hwSubKey)), { recursive: true });
    await writeFile(join(sandboxDir, hwSubKey), hwSubBytes);
    const attempt = await db.homeworkSubmissionAttempt.create({
      data: {
        submissionId: submission.id,
        attemptNumber: 1,
        status: 'SUBMITTED',
        originalName: 'gate2-sub.pdf',
        mimeType: 'application/pdf',
        size: hwSubBytes.length,
        storageDriver: 'local',
        storageKey: hwSubKey,
      },
    });

    const extCertKey = 'external-certificates/gate2-cert.pdf';
    const extCertBytes = Buffer.from('%PDF-1.4\ngate2-cert');
    await mkdir(dirname(join(sandboxDir, extCertKey)), { recursive: true });
    await writeFile(join(sandboxDir, extCertKey), extCertBytes);
    const cert = await db.certificate.create({
      data: {
        userId: learnerUser.id,
        organizationId: 'default-academic',
        source: 'EXTERNAL',
        approvalStatus: 'APPROVED',
        courseTitle: 'Gate2 External Cert',
        issuerName: 'Huiyitea QA',
        fileName: 'gate2-cert.pdf',
        fileMimeType: 'application/pdf',
        fileSizeBytes: extCertBytes.length,
        fileStorageKey: extCertKey,
      },
    });

    const proctorSigKey = 'lms/test/signatures/proctor-gate2.png';
    const learnerSigKey = 'lms/test/signatures/learner-gate2.png';
    await mkdir(dirname(join(sandboxDir, proctorSigKey)), { recursive: true });
    await writeFile(join(sandboxDir, proctorSigKey), PNG_BUFFER);
    await writeFile(join(sandboxDir, learnerSigKey), PNG_BUFFER);
    const session = await db.offlineSession.create({
      data: {
        courseId: course.id,
        title: 'Gate2 Offline Session',
        startsAt: new Date(Date.now() - 7_200_000),
        endsAt: new Date(Date.now() - 3_600_000),
        capacity: 10,
        proctorUserId: adminUser.id,
        qrSecret: 'gate2-qr-secret',
        status: 'CLOSED',
        proctorSignatureDriver: 'local',
        proctorSignatureKey: proctorSigKey,
      },
    });
    const attendance = await db.offlineAttendance.create({
      data: {
        sessionId: session.id,
        userId: learnerUser.id,
        status: 'CHECKED_OUT',
        checkedInAt: new Date(Date.now() - 7_000_000),
        learnerSignatureDriver: 'local',
        learnerSignatureKey: learnerSigKey,
      },
    });

    const preHashes = {
      cover: sha256(await readFile(join(sandboxDir, cover.storageKey))),
      hwAttachment: sha256(await readFile(join(sandboxDir, hwAttachmentKey))),
      hwSub: sha256(await readFile(join(sandboxDir, hwSubKey))),
      extCert: sha256(await readFile(join(sandboxDir, extCertKey))),
      proctorSig: sha256(await readFile(join(sandboxDir, proctorSigKey))),
      learnerSig: sha256(await readFile(join(sandboxDir, learnerSigKey))),
    };

    await db.course.update({
      where: { id: course.id },
      data: { status: 'PUBLISHED', isPublic: true, publishedAt: new Date() },
    });
    await enrollments.unenroll(learnerUser.id, course.id);
    await expect(admin.deleteCourse(adminUser.id, course.id)).rejects.toThrow();
    await admin.updateCourse(adminUser, course.id, { status: 'ARCHIVED' });

    const archivedCourse = await db.course.findUniqueOrThrow({
      where: { id: course.id },
    });
    expect(archivedCourse.status).toBe('ARCHIVED');
    const cancelledEnrollment = await db.enrollment.findUniqueOrThrow({
      where: { id: enrollment.id },
    });
    expect(cancelledEnrollment.status).toBe('CANCELLED');

    expect(
      await db.lesson.findUnique({ where: { id: lesson.id } }),
    ).not.toBeNull();
    expect(
      await db.homeworkAssignmentAttachment.findUnique({
        where: { id: hwAttachment.id },
      }),
    ).not.toBeNull();
    expect(
      await db.homeworkSubmissionAttempt.findUnique({
        where: { id: attempt.id },
      }),
    ).not.toBeNull();
    expect(
      await db.certificate.findUnique({ where: { id: cert.id } }),
    ).not.toBeNull();
    expect(
      await db.offlineAttendance.findUnique({ where: { id: attendance.id } }),
    ).not.toBeNull();

    const restoreDir = await mkdtemp(join(tmpdir(), 'gate2-restore-'));
    try {
      await cp(sandboxDir, restoreDir, { recursive: true });
      expect(
        sha256(await readFile(join(restoreDir, cover.storageKey))),
      ).toBe(preHashes.cover);
      expect(
        sha256(await readFile(join(restoreDir, hwAttachmentKey))),
      ).toBe(preHashes.hwAttachment);
      expect(
        sha256(await readFile(join(restoreDir, hwSubKey))),
      ).toBe(preHashes.hwSub);
      expect(
        sha256(await readFile(join(restoreDir, extCertKey))),
      ).toBe(preHashes.extCert);
      expect(
        sha256(await readFile(join(restoreDir, proctorSigKey))),
      ).toBe(preHashes.proctorSig);
      expect(
        sha256(await readFile(join(restoreDir, learnerSigKey))),
      ).toBe(preHashes.learnerSig);
    } finally {
      await rm(restoreDir, { recursive: true, force: true });
    }
  });
});
