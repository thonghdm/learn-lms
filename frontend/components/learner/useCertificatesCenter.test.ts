import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EXTERNAL_CERTIFICATE_MAX_BYTES,
  getCertificateStatusBadge,
  validateExternalCertificateForm,
} from './useCertificatesCenter';

const messages = {
  metadataRequiredError: 'METADATA_REQUIRED',
  futureIssuedAtError: 'FUTURE_ISSUED_AT',
  fileRequiredError: 'FILE_REQUIRED',
  fileEmptyError: 'FILE_EMPTY',
  fileTooLargeError: 'FILE_TOO_LARGE',
  dateRangeError: 'DATE_RANGE',
};

const statusLabels = {
  statusApproved: 'Approved',
  statusRejected: 'Rejected',
  statusPending: 'Pending',
};

test('validateExternalCertificateForm preserves exact validation order and trimming', () => {
  const emptyMeta = validateExternalCertificateForm(
    {
      title: '   ',
      issuerName: 'Issuer',
      issuedAt: '2026-10-01',
      expiresAt: '',
      file: { size: 100 },
      todayUtc: '2026-12-19',
    },
    messages,
  );
  assert.equal(emptyMeta.error, 'METADATA_REQUIRED');

  const futureDate = validateExternalCertificateForm(
    {
      title: ' Cert ',
      issuerName: ' Org ',
      issuedAt: '2026-12-20',
      expiresAt: '',
      file: { size: 100 },
      todayUtc: '2026-12-19',
    },
    messages,
  );
  assert.equal(futureDate.error, 'FUTURE_ISSUED_AT');

  const missingFile = validateExternalCertificateForm(
    {
      title: 'Cert',
      issuerName: 'Org',
      issuedAt: '2026-12-19',
      expiresAt: '',
      file: null,
      todayUtc: '2026-12-19',
    },
    messages,
  );
  assert.equal(missingFile.error, 'FILE_REQUIRED');

  const emptyFile = validateExternalCertificateForm(
    {
      title: 'Cert',
      issuerName: 'Org',
      issuedAt: '2026-12-19',
      expiresAt: '',
      file: { size: 0 },
      todayUtc: '2026-12-19',
    },
    messages,
  );
  assert.equal(emptyFile.error, 'FILE_EMPTY');

  const tooLarge = validateExternalCertificateForm(
    {
      title: 'Cert',
      issuerName: 'Org',
      issuedAt: '2026-12-19',
      expiresAt: '',
      file: { size: EXTERNAL_CERTIFICATE_MAX_BYTES + 1 },
      todayUtc: '2026-12-19',
    },
    messages,
  );
  assert.equal(tooLarge.error, 'FILE_TOO_LARGE');

  const badRange = validateExternalCertificateForm(
    {
      title: 'Cert',
      issuerName: 'Org',
      issuedAt: '2026-12-19',
      expiresAt: '2026-12-18',
      file: { size: EXTERNAL_CERTIFICATE_MAX_BYTES },
      todayUtc: '2026-12-19',
    },
    messages,
  );
  assert.equal(badRange.error, 'DATE_RANGE');

  const valid = validateExternalCertificateForm(
    {
      title: '  Cloud Architect  ',
      issuerName: '  CNCF  ',
      issuedAt: '2026-12-19',
      expiresAt: '2026-12-19',
      file: { size: 512 },
      todayUtc: '2026-12-19',
    },
    messages,
  );
  assert.equal(valid.error, null);
  assert.equal(valid.trimmedTitle, 'Cloud Architect');
  assert.equal(valid.trimmedIssuer, 'CNCF');
});

test('getCertificateStatusBadge maps approvalStatus consistently', () => {
  assert.deepEqual(getCertificateStatusBadge('APPROVED', statusLabels), {
    label: 'Approved',
    variant: 'success',
  });
  assert.deepEqual(getCertificateStatusBadge('REJECTED', statusLabels), {
    label: 'Rejected',
    variant: 'destructive',
  });
  assert.deepEqual(getCertificateStatusBadge('PENDING', statusLabels), {
    label: 'Pending',
    variant: 'warning',
  });
});
