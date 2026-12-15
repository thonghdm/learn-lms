'use client';

import { SegmentedControl } from '@/components/ui/segmented-control';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import {
  Award,
  Building2,
  Calendar,
  ExternalLink,
  FileText,
  Play,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ErrorState } from '@/components/ui/error-state';
import { ImageLightbox } from '@/components/ui/image-lightbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PaginationBar } from '@/components/ui/pagination-bar';
import { Progress } from '@/components/ui/progress';
import { CardSkeleton, InlineLoading, ButtonLoading } from '@/components/ui/loading';
import { FileDropzone } from '@/components/ui/file-dropzone';
import { useKeyedBusy } from '@/hooks/useAsyncLifecycle';
import { classifyApiError, getLocalizedApiError, isCanceledError } from '@/lib/api-error';
import { CourseCover } from '@/components/courses/course-cover';
import {
  deleteExternalCertificate,
  fetchExternalCertificateFile,
  fetchLearnerCertificates,
  fetchLearnerDashboard,
  uploadExternalCertificate,
} from '@/lib/api';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { openBlobInNewTab } from '@/lib/blob-utils';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/utils';
import type { LearnerCertificateItem } from '@/types/learner-dashboard';
import { LearningCenterShell } from './LearningCenterShell';

type SourceFilter = 'ALL' | 'COURSE' | 'EXTERNAL';

const MAX_FILE_BYTES = 10 * 1024 * 1024;

export function CertificatesCenterView() {
  const router = useRouter();
  const { data: session, status: sessionStatus } = useSession();
  const sessionUserId = session?.user?.id ?? null;

  useEffect(() => {
    if (sessionStatus === 'unauthenticated') router.replace('/auth/signin');
  }, [router, sessionStatus]);

  return (
    <CertificatesCenterContent
      key={sessionUserId ?? 'anonymous'}
      sessionStatus={sessionStatus}
    />
  );
}

function CertificatesCenterContent({
  sessionStatus,
}: {
  sessionStatus: 'loading' | 'authenticated' | 'unauthenticated';
}) {
  const { t, intlTag } = useLocale();
  const d = t.learningCenter;
  const cert = d.certificates;

  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query.trim(), 220);
  const [source, setSource] = useState<SourceFilter>('ALL');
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
    (signal) => fetchLearnerCertificates({ source, q: debouncedQuery || undefined, page, pageSize }, signal),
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

  const handleSubmitExternal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLock.current) return;
    setFormError(null);
    const trimmedTitle = title.trim();
    const trimmedIssuer = issuerName.trim();
    const todayUtc = new Date().toISOString().slice(0, 10);
    if (!trimmedTitle || !trimmedIssuer) {
      setFormError(cert.metadataRequiredError);
      return;
    }
    if (issuedAt && issuedAt > todayUtc) {
      setFormError(cert.futureIssuedAtError);
      return;
    }
    if (!file) {
      setFormError(cert.fileRequiredError);
      return;
    }
    if (file.size === 0) {
      setFormError(cert.fileEmptyError);
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setFormError(cert.fileTooLargeError);
      return;
    }
    if (expiresAt && issuedAt && expiresAt < issuedAt) {
      setFormError(cert.dateRangeError);
      return;
    }
    submitLock.current = true;
    setSubmitting(true);
    setUploadProgress(null);
    try {
      const formData = new FormData();
      formData.append('title', trimmedTitle);
      formData.append('issuerName', trimmedIssuer);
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
    } catch (error) {
      const classified = classifyApiError(error);
      setFormError(
        getLocalizedApiError(error, t, { isCriticalNonIdempotent: true }),
      );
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

  const handleViewExternalFile = (item: LearnerCertificateItem) => runKeyed('view:' + item.id, async () => {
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
    } catch (error) {
      if (isCanceledError(error)) return;
      toast.error(getLocalizedApiError(error, t));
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

  const items = data?.items ?? [];
  const pagination = data?.pagination ?? { page: 1, pageSize, total: 0, totalPages: 1 };
  const counts = data?.counts ?? { all: 0, course: 0, external: 0, pending: 0 };
  const certificationsDisabled = data?.certificationsEnabled === false;
  const todayUtc = new Date().toISOString().slice(0, 10);
  const inProgress = (dashboard?.courseHistory ?? []).filter(
    (course) => course.status === 'IN_PROGRESS',
  );

  const filterTabs: { value: SourceFilter; label: string }[] = [
    { value: 'ALL', label: cert.tabAll },
    { value: 'COURSE', label: cert.tabCourse },
    { value: 'EXTERNAL', label: cert.tabExternal },
  ];

  return (
    <LearningCenterShell unreadNotifications={dashboard?.unreadNotifications ?? 0}>
      <main aria-busy={loading} id='main-content' className='flex-1'>
        <div className='container-page space-y-4 py-4 sm:space-y-6 sm:py-8'>
          <header className='flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between'>
            <div className='space-y-1'>
              <h1 className='text-xl font-semibold tracking-tight text-foreground sm:text-3xl'>{cert.title}</h1>
              <p className='text-sm text-muted-foreground'>
                {cert.summaryLine(counts.all, counts.course, counts.external)}
              </p>
            </div>

            <Button
              type='button'
              disabled={certificationsDisabled}
              onClick={() => {
                resetModal();
                setModalOpen(true);
              }}
              className='w-full shrink-0 sm:w-auto'
            >
              <Upload aria-hidden='true' className='size-4' />
              {cert.importButton}
            </Button>
          </header>

          {certificationsDisabled ? (
            <p role='status' className='rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-foreground'>
              {cert.moduleDisabledNotice}
            </p>
          ) : null}

          <div className='flex flex-col gap-2.5 md:flex-row md:flex-wrap md:items-center'>
            <div className='relative min-w-0 flex-1 md:w-64 md:flex-none'>
              <Search aria-hidden='true' className='pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground' />
              <Input
                aria-label={cert.searchPlaceholder}
                placeholder={cert.searchPlaceholder}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
                className='h-9 bg-card pl-9 text-base md:text-sm [@media(pointer:coarse)]:min-h-11'
              />
            </div>

            <SegmentedControl<SourceFilter>
              ariaLabel={cert.title}
              wrap
              size='sm'
              surface='card'
              options={filterTabs}
              value={source}
              onValueChange={(value) => {
                setSource(value);
                setPage(1);
              }}
            />
          </div>
          <InlineLoading active={isRefreshing} />
          {sessionStatus !== 'authenticated' || (loading && !data) ? (
            <CardSkeleton count={8} columns={4} />
          ) : error ? (
            <ErrorState title={cert.title} message={getLocalizedApiError(error, t, { fallback: d.common.loadError })} onRetry={reload} retryLabel={d.common.retry} />
          ) : loading && items.length === 0 ? null : items.length === 0 ? (
            <Card className='rounded-xl'>
              <CardContent className='flex flex-col items-center gap-3 py-16 text-center'>
                <span className='flex size-12 items-center justify-center rounded-xl bg-muted text-muted-foreground'>
                  <Award aria-hidden='true' className='size-6' />
                </span>
                <p className='max-w-md text-sm text-muted-foreground'>
                  {source === 'ALL' && !query ? cert.emptyEarned : d.courseHistory.noMatches}
                </p>
                {(source !== 'ALL' || query) && (
                  <Button
                    type='button'
                    variant='outline'
                    onClick={() => {
                      setQuery('');
                      setPage(1);
                      setSource('ALL');
                    }}
                  >
                    {d.catalog.resetFilters}
                  </Button>
                )}
              </CardContent>
            </Card>
          ) : (
            <div className={cn('grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 transition-opacity', loading && 'opacity-60')}>
              {items.map((item) => {
                const isExternal = item.source === 'EXTERNAL';
                const dateOptions: Intl.DateTimeFormatOptions = isExternal
                  ? { dateStyle: 'medium', timeZone: 'UTC' }
                  : { dateStyle: 'medium' };
                const statusBadge =
                  item.approvalStatus === 'APPROVED'
                    ? { label: cert.statusApproved, variant: 'success' as const }
                    : item.approvalStatus === 'REJECTED'
                      ? { label: cert.statusRejected, variant: 'destructive' as const }
                      : { label: cert.statusPending, variant: 'warning' as const };

                return (
                  <Card
                    key={item.id}
                    className='group flex flex-col overflow-hidden rounded-xl'
                  >
                    {!isExternal ? (
                      <div className='relative overflow-hidden bg-muted'>
                        <CourseCover
                          src={item.courseImageUrl}
                          title={item.title}
                          alt=''
                          className='aspect-[16/10]'
                        />
                        <span className='absolute top-2.5 left-2.5 inline-flex items-center rounded-full bg-success/90 px-2.5 py-0.5 text-[11px] font-semibold text-success-foreground backdrop-blur-md'>
                          {cert.tabCourse}
                        </span>
                        {item.approvalStatus !== 'APPROVED' ? (
                          <Badge variant={statusBadge.variant} className='absolute top-2.5 right-2.5'>
                            {statusBadge.label}
                          </Badge>
                        ) : null}
                      </div>
                    ) : (
                      <div className='flex items-center justify-between border-b bg-muted px-4 py-3'>
                        <span className='inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground'>
                          <FileText aria-hidden='true' className='size-4' />
                          {cert.tabExternal}
                        </span>
                        <Badge variant={statusBadge.variant}>{statusBadge.label}</Badge>
                      </div>
                    )}

                    <CardContent className='flex flex-1 flex-col justify-between gap-4 p-4'>
                      <div className='space-y-2'>
                        <h2 className='line-clamp-2 min-h-[2.5rem] text-[15px] font-semibold leading-snug text-foreground'>
                          {item.title}
                        </h2>
                        {item.issuerName ? (
                          <p className='inline-flex max-w-full items-center gap-1.5 text-xs text-muted-foreground'>
                            <Building2 aria-hidden='true' className='size-3.5 shrink-0' />
                            <span className='truncate'>{item.issuerName}</span>
                          </p>
                        ) : null}
                        <div className='space-y-1 text-xs text-muted-foreground'>
                          {item.issuedAt ? (
                            <p className='inline-flex items-center gap-1.5'>
                              <Calendar aria-hidden='true' className='size-3.5 shrink-0' />
                              <span>
                                {cert.issuedLabel}:{' '}
                                {new Intl.DateTimeFormat(intlTag, dateOptions).format(
                                  new Date(item.issuedAt),
                                )}
                              </span>
                            </p>
                          ) : null}
                          {item.expiresAt ? (
                            <p className='text-[11px]'>
                              {cert.expiresLabel}:{' '}
                              {new Intl.DateTimeFormat(intlTag, dateOptions).format(
                                new Date(item.expiresAt),
                              )}
                            </p>
                          ) : null}
                        </div>
                        {item.approvalStatus === 'REJECTED' && item.reviewNote ? (
                          <p className='rounded-lg bg-destructive-soft px-2.5 py-1.5 text-xs text-destructive'>
                            {item.reviewNote}
                          </p>
                        ) : null}
                      </div>

                      <div className='flex items-center gap-2 border-t pt-3'>
                        {!isExternal && item.courseId && item.approvalStatus === 'APPROVED' ? (
                          <Button
                            asChild
                            size='sm'
                            variant='outline'
                            className='flex-1 whitespace-normal'
                          >
                            <Link href={`/courses/${item.courseId}/certificate`}>
                              <Award aria-hidden='true' className='size-4' />
                              {d.courseHistory.certificate}
                              <ExternalLink aria-hidden='true' className='size-3.5' />
                            </Link>
                          </Button>
                        ) : !isExternal ? (
                          <Badge variant={statusBadge.variant}>{statusBadge.label}</Badge>
                        ) : item.hasFile ? (
                          <ButtonLoading
                            type='button'
                            size='sm'
                            variant='outline'
                            loading={isBusy('view:' + item.id)}
                            preserveWidth
                            onClick={() => void handleViewExternalFile(item)}
                            className='flex-1'
                          >
                            <ExternalLink aria-hidden='true' className='size-3.5' />
                            {cert.viewFile}
                          </ButtonLoading>
                        ) : null}

                        {isExternal && item.approvalStatus !== 'APPROVED' ? (
                          <ButtonLoading
                            type='button'
                            size='icon-sm'
                            variant='ghost'
                            loading={isBusy('delete:' + item.id)}
                            onClick={() => setDeleteTarget(item)}
                            aria-label={cert.deleteLabel}
                            className='text-muted-foreground hover:bg-destructive-soft hover:text-destructive'
                          >
                            <Trash2 aria-hidden='true' className='size-4' />
                          </ButtonLoading>
                        ) : null}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}

          <PaginationBar
            disabled={loading}
            page={pagination.page}
            totalPages={pagination.totalPages}
            total={pagination.total}
            pageSize={pageSize}
            itemCount={items.length}
            onPageChange={setPage}
            onPageSizeChange={(nextSize) => {
              setPageSize(nextSize);
              setPage(1);
            }}
            ariaLabel={cert.title}
          />

          {inProgress.length > 0 ? (
            <Card className='rounded-xl'>
              <CardHeader>
                <CardTitle className='text-base'>{cert.inProgressSection}</CardTitle>
              </CardHeader>
              <CardContent>
                <div className='divide-y lg:max-h-[22rem] lg:overflow-y-auto'>
                  {inProgress.map((course) => (
                    <div
                      key={course.courseId}
                      className='flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between'
                    >
                      <div className='min-w-0 flex-1 space-y-1.5'>
                        <p className='truncate text-sm font-medium text-foreground'>{course.title}</p>
                        <div className='flex items-center gap-3'>
                          <Progress
                            value={course.progress}
                            aria-label={`${course.title} ${d.common.progressLabel(course.progress)}`}
                            className='h-1.5 max-w-xs flex-1'
                          />
                          <span className='text-xs tabular-nums text-muted-foreground'>{course.progress}%</span>
                        </div>
                      </div>
                      <Button asChild size='sm' variant='outline' className='w-fit shrink-0'>
                        <Link
                          href={
                            course.nextLessonId
                              ? `/courses/${course.courseId}/lessons/${course.nextLessonId}`
                              : `/courses/${course.courseId}`
                          }
                        >
                          <Play aria-hidden='true' />
                          {d.courseHistory.continue}
                        </Link>
                      </Button>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          ) : null}
        </div>
      </main>

      <Dialog
        open={modalOpen}
        onOpenChange={(open) => {
          if (submitLock.current) return;
          setModalOpen(open);
          if (!open) resetModal();
        }}
      >
        <DialogContent
          closeLabel={t.common.admin.close}
          onEscapeKeyDown={(event) => {
            if (submitLock.current) event.preventDefault();
          }}
          onInteractOutside={(event) => {
            if (submitLock.current) event.preventDefault();
          }}
          className='overflow-hidden viewport-dialog p-0 sm:max-w-md'
        >
          <DialogHeader className='shrink-0 flex-row items-start gap-3 space-y-0 border-b p-4 pr-14 text-left'>
            <span className='flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground'>
              <Upload aria-hidden='true' className='size-5' />
            </span>
            <div className='space-y-0.5'>
              <DialogTitle className='text-base font-semibold'>{cert.importTitle}</DialogTitle>
              <DialogDescription className='text-xs'>{cert.importSubtitle}</DialogDescription>
            </div>
          </DialogHeader>

          <form onSubmit={handleSubmitExternal} className='flex min-h-0 flex-col'>
            <div className='min-h-0 space-y-4 overflow-y-auto p-4'>
              <div className='space-y-1.5'>
                <Label className='font-semibold text-foreground' htmlFor='ext-cert-title'>{cert.fieldTitle}</Label>
                <Input
                  id='ext-cert-title'
                  disabled={submitting}
                  required
                  maxLength={200}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={cert.fieldTitlePlaceholder}
                />
              </div>

              <div className='space-y-1.5'>
                <Label className='font-semibold text-foreground' htmlFor='ext-cert-issuer'>{cert.fieldIssuer}</Label>
                <Input
                  id='ext-cert-issuer'
                  disabled={submitting}
                  required
                  maxLength={160}
                  value={issuerName}
                  onChange={(e) => setIssuerName(e.target.value)}
                  placeholder={cert.fieldIssuerPlaceholder}
                />
              </div>

              <div className='grid grid-cols-1 gap-3 sm:grid-cols-2'>
                <div className='space-y-1.5'>
                  <Label className='font-semibold text-foreground' htmlFor='ext-cert-issued'>{cert.fieldIssuedAt}</Label>
                  <Input
                    id='ext-cert-issued'
                    disabled={submitting}
                    type='date'
                    required
                    max={todayUtc}
                    value={issuedAt}
                    onChange={(e) => setIssuedAt(e.target.value)}
                  />
                </div>
                <div className='space-y-1.5'>
                  <Label className='font-semibold text-foreground' htmlFor='ext-cert-expires'>{cert.fieldExpiresAt}</Label>
                  <Input
                    id='ext-cert-expires'
                    disabled={submitting}
                    type='date'
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                  />
                </div>
              </div>

              <div className='space-y-1.5'>
                <Label className='font-semibold text-foreground'>{cert.fieldFile}</Label>
                <FileDropzone
                  accept='application/pdf,image/jpeg,image/png'
                  maxBytes={MAX_FILE_BYTES}
                  uploading={submitting}
                  uploadProgress={uploadProgress}
                  onReject={(reason) => setFormError(reason === 'size' ? cert.fileTooLargeError : cert.invalidFileTypeError)}
                  onFileSelect={(candidate) => {
                    if (candidate.size === 0) {
                      setFile(null);
                      setFormError(cert.fileEmptyError);
                      return;
                    }
                    setFormError(null);
                    setFile(candidate);
                  }}
                  className='border-2 bg-muted/30 text-center'
                >
                  <span className='flex min-w-0 flex-col items-center gap-1.5'>
                    <Upload aria-hidden='true' className='size-5 text-muted-foreground' />
                    <span className='max-w-full truncate text-sm font-medium'>{file?.name ?? cert.dropzoneTitle}</span>
                    <span className='text-xs text-muted-foreground'>{cert.dropzoneHint}</span>
                  </span>
                </FileDropzone>
              </div>

              {formError ? (
                <p role='alert' className='rounded-lg bg-destructive-soft px-3 py-2 text-xs font-medium text-destructive'>
                  {formError}
                </p>
              ) : null}
            </div>

            <DialogFooter className='grid shrink-0 grid-cols-2 gap-2 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))] [&_button]:h-auto [&_button]:min-h-11 [&_button]:whitespace-normal'>
              <Button
                type='button'
                variant='outline'
                disabled={submitting}
                onClick={() => {
                  setModalOpen(false);
                  resetModal();
                }}
              >
                {cert.cancel}
              </Button>
              <ButtonLoading type='submit' loading={submitting} loadingText={cert.submitting}>
                {cert.submitReview}
              </ButtonLoading>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={cert.deleteConfirmTitle}
        description={cert.deleteConfirmDescription(deleteTarget?.title ?? '')}
        confirmLabel={cert.deleteConfirmButton}
        destructive
        onConfirm={handleConfirmDelete}
      />

      <ImageLightbox
        key={previewImage?.url ?? 'closed'}
        src={previewImage?.url ?? null}
        alt={previewImage?.alt}
        onClose={() => {
          if (previewImage?.url) URL.revokeObjectURL(previewImage.url);
          setPreviewImage(null);
        }}
      />
    </LearningCenterShell>
  );
}
