'use client';

import { Badge } from '@/components/ui/badge';
import { AdminCoursesMessages } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { CourseStatus } from '@/types';

const STATUS_STYLE: Record<
  CourseStatus,
  { variant: 'success' | 'secondary' | 'outline'; dotClass: string }
> = {
  PUBLISHED: { variant: 'success', dotClass: 'bg-success' },
  DRAFT: { variant: 'secondary', dotClass: 'bg-muted-foreground/70' },
  ARCHIVED: { variant: 'outline', dotClass: 'bg-muted-foreground/45' },
};

export function CourseStatusBadge({
  status,
  isPublic,
  dict,
  className,
}: {
  status: CourseStatus;
  isPublic?: boolean;
  dict: AdminCoursesMessages;
  className?: string;
}) {
  const style = STATUS_STYLE[status] ?? STATUS_STYLE.DRAFT;
  const visibilitySuffix =
    status === 'PUBLISHED' && isPublic !== undefined
      ? ` · ${isPublic ? dict.visibilityPublic : dict.visibilityInternal}`
      : '';
  return (
    <Badge
      variant={style.variant}
      className={cn(
        'whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium',
        status === 'ARCHIVED' && 'text-muted-foreground',
        className,
      )}
    >
      <span aria-hidden='true' className={cn('size-1.5 shrink-0 rounded-full', style.dotClass)} />
      {dict.status[status]}
      {visibilitySuffix}
    </Badge>
  );
}
