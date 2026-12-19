'use client';

import Link from 'next/link';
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
import { FileDropzone } from '@/components/ui/file-dropzone';
import { ImageLightbox } from '@/components/ui/image-lightbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ButtonLoading, CardSkeleton, InlineLoading } from '@/components/ui/loading';
import { PaginationBar } from '@/components/ui/pagination-bar';
import { Progress } from '@/components/ui/progress';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { CourseCover } from '@/components/courses/course-cover';
import { getLocalizedApiError } from '@/lib/api-error';
import { cn } from '@/lib/utils';
import { LearningCenterShell } from './LearningCenterShell';
import {
  type CertificateSourceFilter,
  EXTERNAL_CERTIFICATE_ACCEPT,
  EXTERNAL_CERTIFICATE_MAX_BYTES,
  getCertificateStatusBadge,
  type SessionStatus,
  useCertificatesCenter,
  useCertificatesCenterSession,
} from './useCertificatesCenter';

export function CertificatesCenterView() {
  const { sessionUserId, sessionStatus } = useCertificatesCenterSession();

  return (
    <CertificatesCenterContent
      key={sessionUserId ?? 'anonymous'}
      sessionStatus={sessionStatus}
    />
  );
}

function CertificatesCenterContent({ sessionStatus }: { sessionStatus: SessionStatus }) {
  const {
    t,
    intlTag,
    d,
    cert,
    query,
    source,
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
    unreadNotifications,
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
  } = useCertificatesCenter(sessionStatus);

  return (
    <LearningCenterShell unreadNotifications={unreadNotifications}>
      <main aria-busy={loading} id='main-content' className='flex-1'>
        <div className='container-page space-y-4 py-4 sm:space-y-6 sm:py-8'>
          <header className='flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between'>
            <div className='space-y-1'>
              <h1 className='text-xl font-semibold tracking-tight text-foreground sm:text-3xl'>
                {cert.title}
              </h1>
              <p className='text-sm text-muted-foreground'>
                {cert.summaryLine(counts.all, counts.course, counts.external)}
              </p>
            </div>

            <Button
              type='button'
              disabled={certificationsDisabled}
              onClick={openImportModal}
              className='w-full shrink-0 sm:w-auto'
            >
              <Upload aria-hidden='true' className='size-4' />
              {cert.importButton}
            </Button>
          </header>

          {certificationsDisabled ? (
            <p
              role='status'
              className='rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-foreground'
            >
              {cert.moduleDisabledNotice}
            </p>
          ) : null}

          <div className='flex flex-col gap-2.5 md:flex-row md:flex-wrap md:items-center'>
            <div className='relative min-w-0 flex-1 md:w-64 md:flex-none'>
              <Search
                aria-hidden='true'
                className='pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground'
              />
              <Input
                aria-label={cert.searchPlaceholder}
                placeholder={cert.searchPlaceholder}
                value={query}
                onChange={(event) => handleQueryChange(event.target.value)}
                className='h-9 bg-card pl-9 text-base md:text-sm [@media(pointer:coarse)]:min-h-11'
              />
            </div>

            <SegmentedControl<CertificateSourceFilter>
              ariaLabel={cert.title}
              wrap
              size='sm'
              surface='card'
              options={filterTabs}
              value={source}
              onValueChange={handleSourceChange}
            />
          </div>
          <InlineLoading active={isRefreshing} />
          {sessionStatus !== 'authenticated' || (loading && !data) ? (
            <CardSkeleton count={8} columns={4} />
          ) : error ? (
            <ErrorState
              title={cert.title}
              message={getLocalizedApiError(error, t, { fallback: d.common.loadError })}
              onRetry={reload}
              retryLabel={d.common.retry}
            />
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
                  <Button type='button' variant='outline' onClick={handleResetFilters}>
                    {d.catalog.resetFilters}
                  </Button>
                )}
              </CardContent>
            </Card>
          ) : (
            <div
              className={cn(
                'grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 transition-opacity',
                loading && 'opacity-60',
              )}
            >
              {items.map((item) => {
                const isExternal = item.source === 'EXTERNAL';
                const dateOptions: Intl.DateTimeFormatOptions = isExternal
                  ? { dateStyle: 'medium', timeZone: 'UTC' }
                  : { dateStyle: 'medium' };
                const statusBadge = getCertificateStatusBadge(item.approvalStatus, cert);

                return (
                  <Card key={item.id} className='group flex flex-col overflow-hidden rounded-xl'>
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
                          <Badge
                            variant={statusBadge.variant}
                            className='absolute top-2.5 right-2.5'
                          >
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
            onPageSizeChange={handlePageSizeChange}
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
                        <p className='truncate text-sm font-medium text-foreground'>
                          {course.title}
                        </p>
                        <div className='flex items-center gap-3'>
                          <Progress
                            value={course.progress}
                            aria-label={`${course.title} ${d.common.progressLabel(course.progress)}`}
                            className='h-1.5 max-w-xs flex-1'
                          />
                          <span className='text-xs tabular-nums text-muted-foreground'>
                            {course.progress}%
                          </span>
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

      <Dialog open={modalOpen} onOpenChange={handleModalOpenChange}>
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
                <Label className='font-semibold text-foreground' htmlFor='ext-cert-title'>
                  {cert.fieldTitle}
                </Label>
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
                <Label className='font-semibold text-foreground' htmlFor='ext-cert-issuer'>
                  {cert.fieldIssuer}
                </Label>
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
                  <Label className='font-semibold text-foreground' htmlFor='ext-cert-issued'>
                    {cert.fieldIssuedAt}
                  </Label>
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
                  <Label className='font-semibold text-foreground' htmlFor='ext-cert-expires'>
                    {cert.fieldExpiresAt}
                  </Label>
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
                  accept={EXTERNAL_CERTIFICATE_ACCEPT}
                  maxBytes={EXTERNAL_CERTIFICATE_MAX_BYTES}
                  uploading={submitting}
                  uploadProgress={uploadProgress}
                  onReject={handleFileReject}
                  onFileSelect={handleFileSelect}
                  className='border-2 bg-muted/30 text-center'
                >
                  <span className='flex min-w-0 flex-col items-center gap-1.5'>
                    <Upload aria-hidden='true' className='size-5 text-muted-foreground' />
                    <span className='max-w-full truncate text-sm font-medium'>
                      {file?.name ?? cert.dropzoneTitle}
                    </span>
                    <span className='text-xs text-muted-foreground'>{cert.dropzoneHint}</span>
                  </span>
                </FileDropzone>
              </div>

              {formError ? (
                <p
                  role='alert'
                  className='rounded-lg bg-destructive-soft px-3 py-2 text-xs font-medium text-destructive'
                >
                  {formError}
                </p>
              ) : null}
            </div>

            <DialogFooter className='grid shrink-0 grid-cols-2 gap-2 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))] [&_button]:h-auto [&_button]:min-h-11 [&_button]:whitespace-normal'>
              <Button
                type='button'
                variant='outline'
                disabled={submitting}
                onClick={closeImportModal}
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
        onClose={closePreviewImage}
      />
    </LearningCenterShell>
  );
}
