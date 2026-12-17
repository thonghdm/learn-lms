'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ButtonLoading } from '@/components/ui/loading';
import { downloadBlob } from '@/lib/blob-utils';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingRegion, Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, Download, Award, CheckCircle2, FileQuestion } from 'lucide-react';
import { useLocale } from '@/lib/i18n/use-locale';

// Fixed, print-safe palette for the certificate artwork (Ocean Blue brand, independent of theme).
const cert = {
  bgFrom: '#f4f8fd',
  bgTo: '#e3effc',
  border: '#a6c8ef',
  accent: '#1976d2',
  heading: '#0f2d52',
  body: '#1e3a5f',
};
import { 
  fetchCompletionCertificate,
} from '@/lib/api';

interface CertificateSnapshotData {
  learnerDisplayName?: string;
  courseTitle?: string;
  instructorName?: string | null;
  issuedAt?: string | null;
  renderContractVersion?: string;
}

interface CertificateRecord {
  id: string;
  courseId: string | null;
  courseTitle: string;
  instructorName?: string;
  approvalStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
  issuedAt: string | null;
  legacy: boolean;
  snapshotVersion?: number | null;
  renderContractVersion?: string | null;
  snapshot?: CertificateSnapshotData | null;
  isDynamicLegacyRender?: boolean;
}

interface CertificateProps {
  courseId: string;
}

export default function Certificate({ courseId }: CertificateProps) {
  const { data: session, status } = useSession();
  const { t, intlTag } = useLocale();
  const copy = t.learningCenter.certificates;
  const learnerName = session?.user?.name || copy.learnerName;
  const router = useRouter();
  const certificateRef = useRef<HTMLDivElement>(null);
  const sessionUserId =
    (session?.user as { id?: string } | undefined)?.id ?? session?.user?.email ?? '';
  const token =
    (session as { user?: { accessToken?: string }; accessToken?: string } | null)?.user
      ?.accessToken ??
    (session as { accessToken?: string } | null)?.accessToken ??
    '';
  const tokenRef = useRef(token);
  const activeKey = sessionUserId ? `${sessionUserId}:${courseId}` : '';
  const activeKeyRef = useRef(activeKey);

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  useEffect(() => {
    activeKeyRef.current = activeKey;
  }, [activeKey]);
  
  const [certificateData, setCertificateData] = useState<CertificateRecord | null>(null);
  const [redirecting, setRedirecting] = useState(false);
  const certificateRequest = useRef<AbortController | null>(null);
  const downloadLock = useRef(false);
  const [isLoading, setIsLoading] = useState(true);
  const [completedAt, setCompletedAt] = useState<string>('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const loadCertificateData = useCallback(async () => {
    certificateRequest.current?.abort();
    const controller = new AbortController();
    certificateRequest.current = controller;
    const { signal } = controller;
    const requestKey = `${sessionUserId}:${courseId}`;
    try {
      setIsLoading(true);
      setLoadError(false);
      setRedirecting(false);
      setCertificateData(null);
      setCompletedAt('');

      const record = await fetchCompletionCertificate(courseId, tokenRef.current, signal);
      if (signal.aborted || activeKeyRef.current !== requestKey) return;
      if (record.approvalStatus !== 'APPROVED') {
        setRedirecting(true);
        toast.error(t.learningCenter.certificates.emptyEarned);
        router.push(`/courses/${courseId}`);
        return;
      }
      setCertificateData(record);
      const effectiveIssuedAt = record.snapshot?.issuedAt ?? record.issuedAt;
      setCompletedAt(
        effectiveIssuedAt
          ? new Intl.DateTimeFormat(intlTag, { dateStyle: 'long' }).format(
              new Date(effectiveIssuedAt),
            )
          : '',
      );
    } catch (error) {
      if (signal.aborted || activeKeyRef.current !== requestKey) return;
      const statusCode =
        error && typeof error === 'object' && 'response' in error
          ? (error as { response?: { status?: number } }).response?.status
          : undefined;
      if (statusCode === 404) {
        setRedirecting(true);
        toast.error(t.learningCenter.certificates.emptyEarned);
        router.push(`/courses/${courseId}`);
        return;
      }
      console.error('Error loading certificate data:', error);
      setLoadError(true);
    } finally {
      if (!signal.aborted && activeKeyRef.current === requestKey) setIsLoading(false);
    }
  }, [courseId, sessionUserId, router, intlTag, t.learningCenter.certificates.emptyEarned]);

  useEffect(() => {
    if (status === 'loading') return;
    if (!session) {
      router.push('/auth/signin');
      return;
    }
    
    let disposed = false;
    void Promise.resolve().then(() => {
      if (!disposed) return loadCertificateData();
    });
    return () => {
      disposed = true;
      certificateRequest.current?.abort();
    };
  }, [status, session, sessionUserId, courseId, router, loadCertificateData]);

  const generateCertificate = async () => {
    const artwork = certificateRef.current;
    if (!artwork || !certificateData || downloadLock.current) return;
    const exportKey = `${sessionUserId}:${courseId}`;
    downloadLock.current = true;
    const style = document.createElement('style');

    setIsGenerating(true);
    
    try {
      await document.fonts.ready;
      const html2canvas = (await import('html2canvas')).default;
      style.textContent = `
        .certificate-override,
        .certificate-override * {
          outline-color: transparent !important;
          box-shadow: none !important;
          text-decoration-color: currentColor !important;
        }
      `;
      document.head.appendChild(style);
      artwork.classList.add('certificate-override');
      const canvas = await html2canvas(artwork, {
        scale: 2,
        backgroundColor: '#ffffff',
        useCORS: true,
        allowTaint: false,
        logging: false,
        ignoreElements: (element) => element.tagName === 'SCRIPT' || element.tagName === 'STYLE',
      });
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error();
      if (activeKeyRef.current !== exportKey) return;
      const slug = certificateData.courseTitle
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/gi, '-')
        .replace(/^-+|-+$/g, '')
        .toLowerCase();
      downloadBlob(blob, `certificate-${slug || courseId}.png`);
      toast.success(copy.downloadSuccess);
    } catch (error) {
      artwork.classList.remove('certificate-override');
      style.remove();
      console.error('Error generating certificate:', error);
      toast.error(copy.downloadPrintFallback);
      
      try {
        const printWindow = window.open('', '_blank');
        if (printWindow && certificateRef.current) {
          printWindow.document.write(`
            <html>
              <head>
                <title>${copy.downloadButton}</title>
                <style>
                  body { font-family: system-ui, -apple-system, Segoe UI, Arial, sans-serif; margin: 0; padding: 20px; }
                  .certificate { 
                    background: linear-gradient(135deg, ${cert.bgFrom}, ${cert.bgTo});
                    border: 4px solid ${cert.border};
                    border-radius: 8px;
                    padding: 48px;
                    text-align: center;
                    min-height: 500px;
                    display: flex;
                    flex-direction: column;
                    justify-content: center;
                  }
                  .icon { 
                    background: ${cert.accent};
                    color: white;
                    width: 80px;
                    height: 80px;
                    border-radius: 50%;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    margin: 0 auto 24px;
                    font-size: 24px;
                  }
                  .title { font-size: 32px; font-weight: bold; color: ${cert.heading}; margin-bottom: 24px; }
                  .text { font-size: 18px; color: ${cert.body}; margin-bottom: 12px; }
                  .name { font-size: 24px; font-weight: bold; color: ${cert.heading}; margin: 16px 0; }
                  .course { font-size: 24px; font-weight: bold; color: ${cert.heading}; margin: 16px 0 24px; }
                  .details { display: flex; justify-content: center; gap: 32px; color: ${cert.body}; margin-top: 24px; }
                  .detail { text-align: center; }
                  .detail-label { font-weight: bold; margin-bottom: 4px; }
                  .footer { margin-top: 32px; padding-top: 24px; border-top: 2px solid ${cert.border}; font-size: 14px; color: ${cert.accent}; }
                </style>
              </head>
              <body>
                <div class="certificate">
                  <div class="icon">🏆</div>
                  <h1 class="title">${copy.artworkTitle}</h1>
                  <p class="text">${copy.artworkCertifies}</p>
                  <p class="name" data-print-field="name"></p>
                  <p class="text">${copy.artworkCompleted}</p>
                  <p class="course" data-print-field="course"></p>
                  <div class="details">
                    <div class="detail">
                      <div class="detail-label">${copy.artworkInstructor}</div>
                      <div data-print-field="instructor"></div>
                    </div>
                    <div class="detail">
                      <div class="detail-label">${copy.artworkDate}</div>
                      <div data-print-field="date"></div>
                    </div>
                    <div class="detail">
                      <div class="detail-label">${copy.artworkProgress}</div>
                      <div>100%</div>
                    </div>
                  </div>
                  <div class="footer">
                    Let's Learn
                  </div>
                </div>
              </body>
            </html>
          `);
          printWindow.document.close();
          const printFields = {
            name: certificateData.snapshot?.learnerDisplayName || learnerName,
            course: certificateData.snapshot?.courseTitle || certificateData.courseTitle,
            instructor:
              certificateData.snapshot?.instructorName ??
              certificateData.instructorName ??
              '',
            date: completedAt,
          };
          for (const [field, value] of Object.entries(printFields)) {
            const node = printWindow.document.querySelector(`[data-print-field="${field}"]`);
            if (node) node.textContent = value;
          }
          printWindow.print();
        }
      } catch (printError) {
        console.error('Print fallback also failed:', printError);
      }
    } finally {
      artwork.classList.remove('certificate-override');
      style.remove();
      downloadLock.current = false;
      setIsGenerating(false);
    }
  };

  if (isLoading || redirecting) {
    return (
      <LoadingRegion label={t.common.loading.section} className='mx-auto max-w-4xl space-y-6'>
        <div className='flex justify-between'>
          <Skeleton className='h-8 w-36' />
          <Skeleton className='h-6 w-32' />
        </div>
        <Skeleton className='h-10 w-72' />
        <Skeleton className='h-[500px] w-full rounded-xl' />
      </LoadingRegion>
    );
  }

  if (loadError) {
    return (
      <ErrorState
        title={copy.pageHeading}
        message={t.common.loading.errorFallback}
        onRetry={loadCertificateData}
        action={
          <Button variant='ghost' asChild>
            <Link href={`/courses/${courseId}`}>{copy.backToCourse}</Link>
          </Button>
        }
      />
    );
  }

  if (!certificateData) {
    return (
      <EmptyState
        icon={FileQuestion}
        title={t.common.admin.notFound}
        action={
          <Button asChild>
            <Link href='/courses'>{copy.browseCourses}</Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className='mx-auto max-w-4xl space-y-8'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <Button variant='ghost' size='sm' asChild className='-ml-2 text-muted-foreground'>
          <Link href='/dashboard/certificates'>
            <ArrowLeft aria-hidden='true' />
            {t.learningCenter.certificates.title}
          </Link>
        </Button>
        <div className='flex flex-wrap items-center gap-2'>
          {certificateData.isDynamicLegacyRender ? (
            <Badge variant='secondary'>{copy.legacyDynamicBadge}</Badge>
          ) : null}
          <Badge variant='success'>
            <CheckCircle2 aria-hidden='true' />
            {t.learningCenter.common.statusCompleted}
          </Badge>
        </div>
      </div>

      <div className='flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between'>
        <div>
          <h1 className='page-title'>{t.learningCenter.certificates.pageHeading}</h1>
          <p className='page-description mt-2'>
            {t.learningCenter.certificates.congratsLine(
              certificateData.snapshot?.courseTitle || certificateData.courseTitle,
            )}
          </p>
        </div>
        <ButtonLoading onClick={generateCertificate} loading={isGenerating} loadingText={t.learningCenter.certificates.downloading} size='lg'>
          <Download aria-hidden='true' />
          {t.learningCenter.certificates.downloadButton}
        </ButtonLoading>
      </div>

      {/* Certificate artwork: fixed colors so it looks the same in any theme and when exported. */}
      <div className='overflow-x-auto rounded-xl'>
        <div
          ref={certificateRef}
          role='img'
          aria-label={`${t.learningCenter.certificates.artworkTitle}: ${certificateData.snapshot?.learnerDisplayName || learnerName} - ${certificateData.snapshot?.courseTitle || certificateData.courseTitle} (${completedAt}).`}
          className='min-w-[36rem] rounded-xl border-4 p-8 text-center sm:p-12'
          style={{
            minHeight: '500px',
            background: `linear-gradient(135deg, ${cert.bgFrom}, ${cert.bgTo})`,
            borderColor: cert.border,
          }}
        >
          <div className='space-y-6' aria-hidden='true'>
            <div className='mb-6 flex justify-center'>
              <div className='rounded-full p-4' style={{ backgroundColor: cert.accent, color: '#ffffff' }}>
                <Award className='size-12' />
              </div>
            </div>

            <p className='mb-4 text-4xl font-bold' style={{ color: cert.heading }}>
              {t.learningCenter.certificates.artworkTitle}
            </p>

            <div className='text-lg' style={{ color: cert.body }}>
              <p className='mb-2'>{t.learningCenter.certificates.artworkCertifies}</p>
              <p className='mb-4 text-2xl font-bold' style={{ color: cert.heading }}>
                {certificateData.snapshot?.learnerDisplayName || learnerName}
              </p>
              <p className='mb-2'>{t.learningCenter.certificates.artworkCompleted}</p>
              <p className='mb-6 text-2xl font-bold' style={{ color: cert.heading }}>
                {certificateData.snapshot?.courseTitle || certificateData.courseTitle}
              </p>
            </div>

            <div className='flex items-center justify-center gap-8' style={{ color: cert.body }}>
              <div className='text-center'>
                <p className='font-semibold'>{t.learningCenter.certificates.artworkInstructor}</p>
                <p>
                  {certificateData.snapshot?.instructorName ??
                    certificateData.instructorName ??
                    ''}
                </p>
              </div>
              <div className='text-center'>
                <p className='font-semibold'>{t.learningCenter.certificates.artworkDate}</p>
                <p>{completedAt}</p>
              </div>
              <div className='text-center'>
                <p className='font-semibold'>{t.learningCenter.certificates.artworkProgress}</p>
                <p>100%</p>
              </div>
            </div>

            <div className='mt-8 border-t-2 pt-6' style={{ borderColor: cert.border }}>
              <p className='text-sm' style={{ color: cert.accent }}>
                Let&apos;s Learn — Online Learning Platform
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
