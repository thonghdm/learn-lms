import { Prisma } from '@prisma/client';
import type { PreparedCertificateAssets } from './certificate-asset-staging';
import { rewriteLayoutWithFrozenAssets } from './certificate-layout-assets';

export const RENDER_CONTRACT_VERSION = 'cert-v1';

export const PINNED_FONTS = [
  { family: 'Inter', weight: '400;600;700', subset: 'latin,vietnamese' },
  {
    family: 'Noto Sans TC',
    weight: '400;600;700',
    subset: 'chinese-traditional',
  },
  {
    family: 'Playfair Display',
    weight: '600;700',
    subset: 'latin,vietnamese',
  },
];

export type SnapshotUserRef = {
  id: string;
  username: string;
  firstName?: string | null;
  lastName?: string | null;
  employeeCode?: string | null;
  orgUnit?: {
    id: string;
    code: string;
    nameI18n: Prisma.JsonValue;
  } | null;
};

export type SnapshotApproverRef = {
  id: string;
  username: string;
  firstName?: string | null;
  lastName?: string | null;
};

export type SnapshotCertificateRef = {
  id: string;
  organizationId: string;
  courseId?: string | null;
  courseTitle: string;
  issuerName?: string | null;
  createdAt: Date;
  issuedAt?: Date | null;
  expiresAt?: Date | null;
  reviewedAt?: Date | null;
  approvedById?: string | null;
  reviewNote?: string | null;
  fileStorageKey?: string | null;
  fileName?: string | null;
  fileMimeType?: string | null;
  fileSizeBytes?: number | null;
  user: SnapshotUserRef;
};

export type SnapshotCourseRef = {
  id: string;
  title: string;
  code?: string | null;
  trainingHours?: number | null;
  author?: {
    username: string;
    firstName?: string | null;
    lastName?: string | null;
  } | null;
};

export type SnapshotTemplateRef = {
  id: string;
  nameI18n: Prisma.JsonValue;
  backgroundUrl?: string | null;
  configJson: unknown;
};

export function formatCertificateDisplayName(user: {
  firstName?: string | null;
  lastName?: string | null;
  username: string;
}): string {
  const full = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
  return full || user.username;
}

export function buildExternalCertificateSnapshotPayload(params: {
  cert: SnapshotCertificateRef;
  approver: SnapshotApproverRef | null;
}): Prisma.InputJsonValue {
  const { cert, approver } = params;
  return {
    schemaVersion: 1,
    renderContractVersion: 'external-v1',
    certificateId: cert.id,
    source: 'EXTERNAL',
    organizationId: cert.organizationId,
    learnerDisplayName: formatCertificateDisplayName(cert.user),
    username: cert.user.username,
    employeeCode: cert.user.employeeCode ?? null,
    orgUnitId: cert.user.orgUnit?.id ?? null,
    orgUnitCode: cert.user.orgUnit?.code ?? null,
    orgUnitNameI18n: cert.user.orgUnit?.nameI18n ?? null,
    courseTitle: cert.courseTitle,
    issuerName: cert.issuerName ?? null,
    issuedAt: cert.issuedAt?.toISOString() ?? null,
    expiresAt: cert.expiresAt?.toISOString() ?? null,
    reviewedAt: cert.reviewedAt?.toISOString() ?? null,
    approvedById: approver?.id ?? cert.approvedById ?? null,
    approvedByDisplayName: approver
      ? formatCertificateDisplayName(approver)
      : null,
    reviewNote: cert.reviewNote ?? null,
    fileStorageKey: cert.fileStorageKey ?? null,
    fileName: cert.fileName ?? null,
    fileMimeType: cert.fileMimeType ?? null,
    fileSizeBytes: cert.fileSizeBytes ?? null,
  } as Prisma.InputJsonValue;
}

export function buildCourseCertificateSnapshotPayload(params: {
  cert: SnapshotCertificateRef;
  course: SnapshotCourseRef | null;
  template: SnapshotTemplateRef | null;
  approver: SnapshotApproverRef | null;
  assetMap: PreparedCertificateAssets;
}): Prisma.InputJsonValue {
  const { cert, course, template, approver, assetMap } = params;
  const bgInfo =
    template?.backgroundUrl && assetMap.has(template.backgroundUrl.trim())
      ? assetMap.get(template.backgroundUrl.trim())!
      : null;
  const frozenBackgroundUrl = bgInfo
    ? `/learner/certificates/${cert.id}/snapshot-assets/${bgInfo.assetHash}`
    : (template?.backgroundUrl ?? null);

  const layoutConfig = template
    ? rewriteLayoutWithFrozenAssets(cert.id, template.configJson, assetMap)
    : {};

  return {
    schemaVersion: 1,
    renderContractVersion: RENDER_CONTRACT_VERSION,
    pinnedFonts: PINNED_FONTS,
    certificateId: cert.id,
    source: 'COURSE',
    organizationId: cert.organizationId,
    learnerDisplayName: formatCertificateDisplayName(cert.user),
    username: cert.user.username,
    employeeCode: cert.user.employeeCode ?? null,
    orgUnitId: cert.user.orgUnit?.id ?? null,
    orgUnitCode: cert.user.orgUnit?.code ?? null,
    orgUnitNameI18n: cert.user.orgUnit?.nameI18n ?? null,
    courseId: cert.courseId ?? null,
    courseTitle: course?.title ?? cert.courseTitle,
    courseCode: course?.code ?? null,
    trainingHours: course?.trainingHours ?? null,
    instructorName: course?.author
      ? formatCertificateDisplayName(course.author)
      : null,
    completedAt: cert.createdAt.toISOString(),
    issuedAt: cert.issuedAt?.toISOString() ?? null,
    expiresAt: cert.expiresAt?.toISOString() ?? null,
    reviewedAt: cert.reviewedAt?.toISOString() ?? null,
    approvedById: approver?.id ?? cert.approvedById ?? null,
    approvedByDisplayName: approver
      ? formatCertificateDisplayName(approver)
      : null,
    reviewNote: cert.reviewNote ?? null,
    templateId: template?.id ?? null,
    templateNameI18n: template?.nameI18n ?? null,
    backgroundUrl: frozenBackgroundUrl,
    layoutConfig,
    frozenAssetHashes: [...assetMap.values()].map((a) => ({
      assetHash: a.assetHash,
      role: a.role,
      mimeType: a.mimeType,
      sizeBytes: a.sizeBytes,
    })),
  } as Prisma.InputJsonValue;
}
