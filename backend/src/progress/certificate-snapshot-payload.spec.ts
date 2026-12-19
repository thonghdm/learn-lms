import type { PreparedCertificateAssets } from './certificate-asset-staging';
import {
  PINNED_FONTS,
  RENDER_CONTRACT_VERSION,
  buildCourseCertificateSnapshotPayload,
  buildExternalCertificateSnapshotPayload,
  formatCertificateDisplayName,
} from './certificate-snapshot-payload';

describe('certificate-snapshot-payload', () => {
  const baseCert = {
    id: 'cert-1',
    organizationId: 'default-academic',
    courseId: 'course-1',
    courseTitle: 'Safety 101',
    issuerName: 'Safety Board',
    createdAt: new Date('2026-12-01T00:00:00Z'),
    issuedAt: new Date('2026-12-01T00:00:00Z'),
    expiresAt: null,
    reviewedAt: new Date('2026-12-02T00:00:00Z'),
    approvedById: 'admin-1',
    reviewNote: 'Approved',
    fileStorageKey: 'ext/cert.pdf',
    fileName: 'cert.pdf',
    fileMimeType: 'application/pdf',
    fileSizeBytes: 1234,
    user: {
      id: 'user-1',
      username: 'alice',
      firstName: 'Alice',
      lastName: 'Nguyen',
      employeeCode: 'E001',
      orgUnit: { id: 'ou-1', code: 'OU-1', nameI18n: { en: 'Ops' } },
    },
  };

  it('formats display name with fallback to username', () => {
    expect(
      formatCertificateDisplayName({
        firstName: 'Alice',
        lastName: 'Nguyen',
        username: 'alice',
      }),
    ).toBe('Alice Nguyen');
    expect(formatCertificateDisplayName({ username: 'alice' })).toBe('alice');
  });

  it('builds external certificate snapshot payload', () => {
    const payload = buildExternalCertificateSnapshotPayload({
      cert: baseCert,
      approver: {
        id: 'admin-1',
        username: 'admin',
        firstName: 'System',
        lastName: 'Admin',
      },
    }) as Record<string, unknown>;

    expect(payload.renderContractVersion).toBe('external-v1');
    expect(payload.source).toBe('EXTERNAL');
    expect(payload.learnerDisplayName).toBe('Alice Nguyen');
    expect(payload.approvedByDisplayName).toBe('System Admin');
    expect(payload.fileStorageKey).toBe('ext/cert.pdf');
  });

  it('builds course certificate snapshot payload with pinned fonts and frozen assets', () => {
    const assetMap: PreparedCertificateAssets = new Map([
      [
        '/images/bg.png',
        {
          frozenAssetId: 'fa-1',
          assetHash: 'abc123',
          mimeType: 'image/png',
          sizeBytes: 512,
          role: 'BACKGROUND',
        },
      ],
    ]);

    const payload = buildCourseCertificateSnapshotPayload({
      cert: baseCert,
      course: {
        id: 'course-1',
        title: 'Safety 101',
        code: 'SAF-101',
        trainingHours: 4,
        author: { username: 'inst', firstName: 'Bob', lastName: 'Tran' },
      },
      template: {
        id: 'tpl-1',
        nameI18n: { en: 'Default' },
        backgroundUrl: '/images/bg.png',
        configJson: { elements: [] },
      },
      approver: null,
      assetMap,
    }) as Record<string, unknown>;

    expect(payload.renderContractVersion).toBe(RENDER_CONTRACT_VERSION);
    expect(payload.pinnedFonts).toEqual(PINNED_FONTS);
    expect(payload.backgroundUrl).toBe(
      '/learner/certificates/cert-1/snapshot-assets/abc123',
    );
    expect(payload.frozenAssetHashes).toEqual([
      {
        assetHash: 'abc123',
        role: 'BACKGROUND',
        mimeType: 'image/png',
        sizeBytes: 512,
      },
    ]);
  });
});
