'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import { useKeyedBusy } from '@/hooks/useAsyncLifecycle';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import {
  deleteExternalCertificate,
  fetchExternalCertificateFile,
  fetchLearnerCertificates,
  fetchLearnerDashboard,
  uploadExternalCertificate,
} from '@/lib/api';
import { classifyApiError, getLocalizedApiError, isCanceledError } from '@/lib/api-error';
import { openBlobInNewTab } from '@/lib/blob-utils';
import { useLocale } from '@/lib/i18n/use-locale';
import type { LearnerCertificateItem } from '@/types/learner-dashboard';

export type CertificateSourceFilter = 'ALL' | 'COURSE' | 'EXTERNAL';
export type SessionStatus = 'loading' | 'authenticated' | 'unauthenticated';

export const EXTERNAL_CERTIFICATE_MAX_BYTES = 10 * 1024 * 1024;
export const EXTERNAL_CERTIFICATE_ACCEPT = 'application/pdf,image/jpeg,image/png';

export interface ExternalCertificateValidationMessages {
  metadataRequiredError: string;
  futureIssuedAtError: string;
  fileRequiredError: string;
  fileEmptyError: string;
  fileTooLargeError: string;
  dateRangeError: string;
}

export interface ExternalCertificateValidationResult {
  error: string | null;
  trimmedTitle: string;
  trimmedIssuer: string;
}

export function validateExternalCertificateForm(
  input: {
    title: string;
    issuerName: string;
    issuedAt: string;
    expiresAt: string;
    file: Pick<File, 'size'> | null;
    todayUtc: string;
  },
  messages: ExternalCertificateValidationMessages,
): ExternalCertificateValidationResult {
  const trimmedTitle = input.title.trim();
  const trimmedIssuer = input.issuerName.trim();
  if (!trimmedTitle || !trimmedIssuer) {
    return { error: messages.metadataRequiredError, trimmedTitle, trimmedIssuer };
  }
  if (input.issuedAt && input.issuedAt > input.todayUtc) {
    return { error: messages.futureIssuedAtError, trimmedTitle, trimmedIssuer };
  }
  if (!input.file) {
    return { error: messages.fileRequiredError, trimmedTitle, trimmedIssuer };
  }
  if (input.file.size === 0) {
    return { error: messages.fileEmptyError, trimmedTitle, trimmedIssuer };
  }
  if (input.file.size > EXTERNAL_CERTIFICATE_MAX_BYTES) {
    return { error: messages.fileTooLargeError, trimmedTitle, trimmedIssuer };
  }
  if (input.expiresAt && input.issuedAt && input.expiresAt < input.issuedAt) {
    return { error: messages.dateRangeError, trimmedTitle, trimmedIssuer };
  }
  return { error: null, trimmedTitle, trimmedIssuer };
}

export function getCertificateStatusBadge(
  approvalStatus: LearnerCertificateItem['approvalStatus'],
  labels: {
    statusApproved: string;
    statusRejected: string;
    statusPending: string;
  },
) {
  if (approvalStatus === 'APPROVED') {
    return { label: labels.statusApproved, variant: 'success' as const };
  }
  if (approvalStatus === 'REJECTED') {
    return { label: labels.statusRejected, variant: 'destructive' as const };
  }
  return { label: labels.statusPending, variant: 'warning' as const };
}

export function useCertificatesCenterSession() {
  const router = useRouter();
  const { data: session, status: sessionStatus } = useSession();
  const sessionUserId = session?.user?.id ?? null;

  useEffect(() => {
    if (sessionStatus === 'unauthenticated') router.replace('/auth/signin');
  }, [router, sessionStatus]);

  return { sessionUserId, sessionStatus };
}

export function useCertificatesCenter(sessionStatus: SessionStatus) {
  const { t, intlTag } = useLocale();
  const d = t.learningCenter;
  const cert = d.certificates;

  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query.trim(), 220);
  const [source, setSource] = useState<CertificateSourceFilter>('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);

  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [issuerName, setIssuerName] = useState('');
  const [issuedAt, setIssuedAt] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submitLock = useRef(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const { isBusy, runKeyed } = useKeyedBusy();
  const [deleteTarget, setDeleteTarget] = useState<LearnerCertificateItem | null>(null);
  const viewControllers = useRef<Set<AbortController>>(new Set());

  const [previewImage, setPreviewImage] = useState<{ url: string; alt: string } | null>(null);

  const enabled = sessionStatus === 'authenticated';
  const { data, error, loading, isRefreshing, reload } = useAsyncResource(
    (signal) =>
      fetchLearnerCertificates({ source, q: debouncedQuery || undefined, page, pageSize }, signal),
    [source, debouncedQuery, page, pageSize],
    { enabled, keepPreviousData: true },
  );
  const { data: dashboard, reload: reloadDashboard } = useAsyncResource(
    fetchLearnerDashboard,
    [],
    { enabled, keepPreviousData: true, preserveDataOnError: true },
  );

  useEffect(() => {
    return () => {
      if (previewImage?.url) URL.revokeObjectURL(previewImage.url);
    };
  }, [previewImage]);

  useEffect(() => {
    const controllers = viewControllers.current;
    return () => {
      for (const controller of controllers) {
        controller.abort();
      }
      controllers.clear();
    };
  }, []);

  const resetModal = () => {
    setTitle('');
    setIssuerName('');
    setIssuedAt('');
    setExpiresAt('');
    setFile(null);
    setFormError(null);
    setUploadProgress(null);
  };

  const openImportModal = () => {
    resetModal();
    setModalOpen(true);
  };

  const closeImportModal = () => {
    setModalOpen(false);
    resetModal();
  };

  const handleModalOpenChange = (open: boolean) => {
    if (submitLock.current) return;
    setModalOpen(open);
    if (!open) resetModal();
  };

  const handleQueryChange = (nextQuery: string) => {
    setQuery(nextQuery);
    setPage(1);
  };

  const handleSourceChange = (nextSource: CertificateSourceFilter) => {
    setSource(nextSource);
    setPage(1);
  };

  const handleResetFilters = () => {
    setQuery('');
    setPage(1);
    setSource('ALL');
  };

  const handlePageSizeChange = (nextSize: number) => {
    setPageSize(nextSize);
    setPage(1);
  };

  const handleFileReject = (reason: 'size' | 'type') => {
    setFormError(reason === 'size' ? cert.fileTooLargeError : cert.invalidFileTypeError);
  };

  const handleFileSelect = (candidate: File) => {
    if (candidate.size === 0) {
      setFile(null);
      setFormError(cert.fileEmptyError);
      return;
    }
    setFormError(null);
    setFile(candidate);
  };

  const handleSubmitExternal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLock.current) return;
    setFormError(null);
    const todayUtc = new Date().toISOString().slice(0, 10);
    const validation = validateExternalCertificateForm(
      { title, issuerName, issuedAt, expiresAt, file, todayUtc },
      cert,
    );
    if (validation.error) {
      setFormError(validation.error);
      return;
    }
    if (!file) return;
    submitLock.current = true;
    setSubmitting(true);
    setUploadProgress(null);
    try {
      const formData = new FormData();
      formData.append('title', validation.trimmedTitle);
      formData.append('issuerName', validation.trimmedIssuer);
      formData.append('issuedAt', issuedAt);
      if (expiresAt) formData.append('expiresAt', expiresAt);
      formData.append('file', file);
      await uploadExternalCertificate(formData, setUploadProgress);
      toast.success(cert.submitSuccess);
      setModalOpen(false);
      resetModal();
      setPage(1);
      reload();
      reloadDashboard();
    } catch (err) {
      const classified = classifyApiError(err);
      setFormError(getLocalizedApiError(err, t, { isCriticalNonIdempotent: true }));
      if (classified.isUncertainOutcome) {
        reload();
        reloadDashboard();
      }
    } finally {
      submitLock.current = false;
      setSubmitting(false);
      setUploadProgress(null);
    }
  };

  const handleViewExternalFile = (item: LearnerCertificateItem) =>
    runKeyed('view:' + item.id, async () => {
      const controller = new AbortController();
      viewControllers.current.add(controller);
      try {
        const blob = await fetchExternalCertificateFile(item.id, controller.signal);
        if (controller.signal.aborted) return;
        if (item.fileMimeType?.startsWith('image/')) {
          if (previewImage?.url) URL.revokeObjectURL(previewImage.url);
          setPreviewImage({ url: URL.createObjectURL(blob), alt: item.title });
        } else {
          openBlobInNewTab(blob);
        }
      } catch (err) {
        if (isCanceledError(err)) return;
        toast.error(getLocalizedApiError(err, t));
      } finally {
        viewControllers.current.delete(controller);
      }
    });

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const targetId = deleteTarget.id;
    await runKeyed('delete:' + targetId, async () => {
      await deleteExternalCertificate(targetId);
      toast.success(cert.deleteSuccess);
      reload();
      reloadDashboard();
    });
  };

  const closePreviewImage = () => {
    if (previewImage?.url) URL.revokeObjectURL(previewImage.url);
    setPreviewImage(null);
  };

  const items = data?.items ?? [];
  const pagination = data?.pagination ?? { page: 1, pageSize, total: 0, totalPages: 1 };
  const counts = data?.counts ?? { all: 0, course: 0, external: 0, pending: 0 };
  const certificationsDisabled = data?.certificationsEnabled === false;
  const todayUtc = new Date().toISOString().slice(0, 10);
  const inProgress = (dashboard?.courseHistory ?? []).filter(
    (course) => course.status === 'IN_PROGRESS',
  );
  const filterTabs: { value: CertificateSourceFilter; label: string }[] = [
    { value: 'ALL', label: cert.tabAll },
    { value: 'COURSE', label: cert.tabCourse },
    { value: 'EXTERNAL', label: cert.tabExternal },
  ];

  return {
    t,
    intlTag,
    d,
    cert,
    query,
    source,
    page,
    setPage,
    pageSize,
    modalOpen,
    title,
    setTitle,
    issuerName,
    setIssuerName,
    issuedAt,
    setIssuedAt,
    expiresAt,
    setExpiresAt,
    file,
    formError,
    submitting,
    submitLock,
    uploadProgress,
    isBusy,
    deleteTarget,
    setDeleteTarget,
    previewImage,
    data,
    error,
    loading,
    isRefreshing,
    reload,
    unreadNotifications: dashboard?.unreadNotifications ?? 0,
    items,
    pagination,
    counts,
    certificationsDisabled,
    todayUtc,
    inProgress,
    filterTabs,
    openImportModal,
    closeImportModal,
    handleModalOpenChange,
    handleQueryChange,
    handleSourceChange,
    handleResetFilters,
    handlePageSizeChange,
    handleFileReject,
    handleFileSelect,
    handleSubmitExternal,
    handleViewExternalFile,
    handleConfirmDelete,
    closePreviewImage,
  };
}
