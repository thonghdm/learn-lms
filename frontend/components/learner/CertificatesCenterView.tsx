'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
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
  Trash2,
  Upload,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
import { LoadingRegion, Skeleton } from '@/components/ui/skeleton';
import { CourseCover } from '@/components/courses/course-cover';
import {
  deleteExternalCertificate,
  fetchExternalCertificateFile,
  fetchLearnerCertificates,
  fetchLearnerDashboard,
  uploadExternalCertificate,
} from '@/lib/api';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/utils';
import type {
  LearnerCertificateItem,
  LearnerCertificatesResponse,
  LearnerDashboard,
} from '@/types/learner-dashboard';
import { LearningCenterShell } from './LearningCenterShell';

type SourceFilter = 'ALL' | 'COURSE' | 'EXTERNAL';

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png']);

export function CertificatesCenterView() {
  const router = useRouter();
  const { status: sessionStatus } = useSession();
  const { t, intlTag } = useLocale();
  const d = t.learningCenter;
  const cert = d.certificates;

  const [data, setData] = useState<LearnerCertificatesResponse | null>(null);
  const [dashboard, setDashboard] = useState<LearnerDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const [source, setSource] = useState<SourceFilter>('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);

  // Import External Certificate Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [issuerName, setIssuerName] = useState('');
  const [issuedAt, setIssuedAt] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Lightbox preview for uploaded JPG/PNG external certificates
  const [previewImage, setPreviewImage] = useState<{ url: string; alt: string } | null>(null);
  const [openingFileId, setOpeningFileId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (sessionStatus === 'unauthenticated') router.replace('/auth/signin');
  }, [router, sessionStatus]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const [certsRes, dashRes] = await Promise.all([
        fetchLearnerCertificates({ source, page, pageSize }),
        fetchLearnerDashboard().catch(() => null),
      ]);
      setData(certsRes);
      if (dashRes) setDashboard(dashRes);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [source, page, pageSize]);

  useEffect(() => {
    if (sessionStatus !== 'authenticated') return;
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load, sessionStatus]);

  useEffect(() => {
    return () => {
      if (previewImage?.url) URL.revokeObjectURL(previewImage.url);
    };
  }, [previewImage]);

  const resetModal = () => {
    setTitle('');
    setIssuerName('');
    setIssuedAt('');
    setExpiresAt('');
    setFile(null);
    setFormError(null);
    setDragActive(false);
  };

  const handleSelectFile = (candidate: File | null) => {
    setFormError(null);
    if (!candidate) {
      setFile(null);
      return;
    }
    if (!ALLOWED_TYPES.has(candidate.type)) {
      setFormError(cert.invalidFileTypeError);
      return;
    }
    if (candidate.size > MAX_FILE_BYTES) {
      setFormError(cert.fileTooLargeError);
      return;
    }
    setFile(candidate);
  };

  const handleSubmitExternal = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!file) {
      setFormError(cert.fileRequiredError);
      return;
    }
    if (expiresAt && issuedAt && expiresAt < issuedAt) {
      setFormError(cert.dateRangeError);
      return;
    }
    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('title', title.trim());
      formData.append('issuerName', issuerName.trim());
      formData.append('issuedAt', issuedAt);
      if (expiresAt) formData.append('expiresAt', expiresAt);
      formData.append('file', file);
      await uploadExternalCertificate(formData);
      toast.success(cert.submitSuccess);
      setModalOpen(false);
      resetModal();
      setPage(1);
      await load();
    } catch {
      setFormError(d.common.loadError);
    } finally {
      setSubmitting(false);
    }
  };

  const handleViewExternalFile = async (item: LearnerCertificateItem) => {
    setOpeningFileId(item.id);
    try {
      const blob = await fetchExternalCertificateFile(item.id);
      const blobUrl = URL.createObjectURL(blob);
      if (item.fileMimeType?.startsWith('image/')) {
        if (previewImage?.url) URL.revokeObjectURL(previewImage.url);
        setPreviewImage({ url: blobUrl, alt: item.title });
      } else {
        window.open(blobUrl, '_blank', 'noopener,noreferrer');
      }
    } catch {
      toast.error(d.common.loadError);
    } finally {
      setOpeningFileId(null);
    }
  };

  const handleDeleteExternal = async (id: string) => {
    setDeletingId(id);
    try {
      await deleteExternalCertificate(id);
      await load();
    } catch {
      toast.error(d.common.loadError);
    } finally {
      setDeletingId(null);
    }
  };

  if (sessionStatus === 'loading' || (loading && !data)) {
    return (
      <LearningCenterShell unreadNotifications={0}>
        <main className='container-page flex-1 space-y-6 py-8'>
          <LoadingRegion label={d.common.loading}>
            <Skeleton className='h-8 w-56' />
            <div className='mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'>
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className='h-60 rounded-2xl' />
              ))}
            </div>
          </LoadingRegion>
        </main>
      </LearningCenterShell>
    );
  }

  if (error) {
    return (
      <LearningCenterShell unreadNotifications={0}>
        <main className='container-page flex-1 py-10'>
          <ErrorState title={cert.title} message={d.common.loadError} onRetry={load} retryLabel={d.common.retry} />
        </main>
      </LearningCenterShell>
    );
  }

  const items = data?.items ?? [];
  const pagination = data?.pagination ?? { page: 1, pageSize, total: 0, totalPages: 1 };
  const counts = data?.counts ?? { all: 0, course: 0, external: 0, pending: 0 };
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
      <main id='main-content' className='flex-1'>
        <div className='container-page space-y-7 py-7 sm:py-8'>
          {/* Header + Source Filter Tabs + Import External CTA */}
          <header className='flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between'>
            <div className='space-y-1'>
              <h1 className='text-2xl font-bold tracking-tight text-foreground'>{cert.title}</h1>
              <p className='text-sm text-muted-foreground'>
                {cert.summaryLine(counts.all, counts.course, counts.external)}
              </p>
            </div>

            <div className='flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center'>
              <div
                className='no-scrollbar flex items-center gap-1.5 overflow-x-auto'
                role='group'
                aria-label={cert.title}
              >
                {filterTabs.map((tab) => {
                  const active = source === tab.value;
                  return (
                    <button
                      key={tab.value}
                      type='button'
                      onClick={() => {
                        setSource(tab.value);
                        setPage(1);
                      }}
                      className={cn(
                        'shrink-0 rounded-lg border px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-all',
                        active
                          ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                          : 'border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground',
                      )}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <Button
                type='button'
                onClick={() => {
                  resetModal();
                  setModalOpen(true);
                }}
                className='w-full shrink-0 sm:w-auto'
              >
                <Upload aria-hidden='true' className='size-4' />
                {cert.importButton}
              </Button>
            </div>
          </header>

          {/* Certificates Grid */}
          {items.length === 0 ? (
            <Card className='rounded-2xl'>
              <CardContent className='flex flex-col items-center gap-3 py-16 text-center'>
                <span className='flex size-12 items-center justify-center rounded-2xl bg-accent text-primary'>
                  <Award aria-hidden='true' className='size-6' />
                </span>
                <p className='max-w-md text-sm text-muted-foreground'>{cert.emptyEarned}</p>
              </CardContent>
            </Card>
          ) : (
            <div className={cn('grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 transition-opacity', loading && 'opacity-60')}>
              {items.map((item) => {
                const isExternal = item.source === 'EXTERNAL';
                const statusBadge =
                  item.approvalStatus === 'APPROVED'
                    ? { label: cert.statusApproved, variant: 'success' as const }
                    : item.approvalStatus === 'REJECTED'
                      ? { label: cert.statusRejected, variant: 'destructive' as const }
                      : { label: cert.statusPending, variant: 'warning' as const };

                return (
                  <Card
                    key={item.id}
                    className='group flex flex-col overflow-hidden rounded-2xl transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md'
                  >
                    {!isExternal ? (
                      <div className='relative overflow-hidden bg-muted'>
                        <CourseCover
                          src={item.courseImageUrl}
                          title={item.title}
                          alt=''
                          className='aspect-[16/10] transition-transform duration-300 group-hover:scale-[1.03]'
                        />
                        <span className='absolute top-2.5 left-2.5 inline-flex items-center rounded-full bg-success/90 px-2.5 py-0.5 text-[11px] font-semibold text-success-foreground backdrop-blur-md shadow-xs'>
                          {cert.tabCourse}
                        </span>
                      </div>
                    ) : (
                      <div className='flex items-center justify-between border-b bg-accent/40 px-4 py-3'>
                        <span className='inline-flex items-center gap-1.5 text-xs font-semibold text-primary'>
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
                          <p className='inline-flex items-center gap-1.5 text-xs text-muted-foreground'>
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
                                {new Intl.DateTimeFormat(intlTag, { dateStyle: 'medium' }).format(
                                  new Date(item.issuedAt),
                                )}
                              </span>
                            </p>
                          ) : null}
                          {item.expiresAt ? (
                            <p className='text-[11px]'>
                              {cert.expiresLabel}:{' '}
                              {new Intl.DateTimeFormat(intlTag, { dateStyle: 'medium' }).format(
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
                        {!isExternal && item.courseId ? (
                          <Button
                            asChild
                            size='sm'
                            variant='outline'
                            className='flex-1 border-primary/30 text-primary hover:bg-primary hover:text-primary-foreground'
                          >
                            <Link href={`/courses/${item.courseId}/certificate`}>
                              <Award aria-hidden='true' className='size-4' />
                              {d.courseHistory.certificate}
                              <ExternalLink aria-hidden='true' className='size-3.5' />
                            </Link>
                          </Button>
                        ) : item.hasFile ? (
                          <Button
                            type='button'
                            size='sm'
                            variant='outline'
                            disabled={openingFileId === item.id}
                            onClick={() => void handleViewExternalFile(item)}
                            className='flex-1'
                          >
                            <ExternalLink aria-hidden='true' className='size-3.5' />
                            {cert.viewFile}
                          </Button>
                        ) : null}

                        {isExternal && item.approvalStatus !== 'APPROVED' ? (
                          <Button
                            type='button'
                            size='icon-sm'
                            variant='ghost'
                            disabled={deletingId === item.id}
                            onClick={() => void handleDeleteExternal(item.id)}
                            aria-label={cert.deleteLabel}
                            className='text-muted-foreground hover:bg-destructive-soft hover:text-destructive'
                          >
                            <Trash2 aria-hidden='true' className='size-4' />
                          </Button>
                        ) : null}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}

          <PaginationBar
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

          {/* In-progress Courses */}
          {inProgress.length > 0 ? (
            <Card className='rounded-2xl'>
              <CardHeader>
                <CardTitle className='text-base'>{cert.inProgressSection}</CardTitle>
              </CardHeader>
              <CardContent>
                <div className='max-h-[22rem] divide-y overflow-y-auto rounded-xl border'>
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

      {/* Import External Certificate Modal */}
      <Dialog
        open={modalOpen}
        onOpenChange={(open) => {
          setModalOpen(open);
          if (!open) resetModal();
        }}
      >
        <DialogContent className='max-w-md rounded-2xl'>
          <DialogHeader className='flex-row items-start gap-3 space-y-0 text-left'>
            <span className='flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-primary'>
              <Upload aria-hidden='true' className='size-5' />
            </span>
            <div className='space-y-0.5'>
              <DialogTitle className='text-base font-semibold'>{cert.importTitle}</DialogTitle>
              <DialogDescription className='text-xs'>{cert.importSubtitle}</DialogDescription>
            </div>
          </DialogHeader>

          <form onSubmit={handleSubmitExternal} className='space-y-4'>
            <div className='space-y-1.5'>
              <Label htmlFor='ext-cert-title'>{cert.fieldTitle}</Label>
              <Input
                id='ext-cert-title'
                required
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={cert.fieldTitlePlaceholder}
              />
            </div>

            <div className='space-y-1.5'>
              <Label htmlFor='ext-cert-issuer'>{cert.fieldIssuer}</Label>
              <Input
                id='ext-cert-issuer'
                required
                maxLength={160}
                value={issuerName}
                onChange={(e) => setIssuerName(e.target.value)}
                placeholder={cert.fieldIssuerPlaceholder}
              />
            </div>

            <div className='grid grid-cols-1 gap-3 sm:grid-cols-2'>
              <div className='space-y-1.5'>
                <Label htmlFor='ext-cert-issued'>{cert.fieldIssuedAt}</Label>
                <Input
                  id='ext-cert-issued'
                  type='date'
                  required
                  value={issuedAt}
                  onChange={(e) => setIssuedAt(e.target.value)}
                />
              </div>
              <div className='space-y-1.5'>
                <Label htmlFor='ext-cert-expires'>{cert.fieldExpiresAt}</Label>
                <Input
                  id='ext-cert-expires'
                  type='date'
                  value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                />
              </div>
            </div>

            <div className='space-y-1.5'>
              <Label>{cert.fieldFile}</Label>
              <input
                ref={fileInputRef}
                type='file'
                accept='.pdf,image/jpeg,image/png'
                className='hidden'
                onChange={(e) => handleSelectFile(e.target.files?.[0] ?? null)}
              />
              <div
                role='button'
                tabIndex={0}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  handleSelectFile(e.dataTransfer.files?.[0] ?? null);
                }}
                className={cn(
                  'flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors',
                  dragActive
                    ? 'border-primary bg-accent/50'
                    : 'border-border bg-muted/30 hover:border-primary/50 hover:bg-muted/50',
                )}
              >
                <Upload aria-hidden='true' className='size-5 text-muted-foreground' />
                {file ? (
                  <p className='max-w-full truncate text-sm font-medium text-foreground'>
                    {file.name}
                  </p>
                ) : (
                  <p className='text-sm font-medium text-foreground'>{cert.dropzoneTitle}</p>
                )}
                <p className='text-[11px] text-muted-foreground'>{cert.dropzoneHint}</p>
              </div>
            </div>

            {formError ? (
              <p className='rounded-lg bg-destructive-soft px-3 py-2 text-xs font-medium text-destructive'>
                {formError}
              </p>
            ) : null}

            <DialogFooter className='grid grid-cols-2 gap-2 sm:gap-2'>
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
              <Button type='submit' disabled={submitting}>
                {submitting ? cert.submitting : cert.submitReview}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Lightbox for JPG/PNG external certificate files */}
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
