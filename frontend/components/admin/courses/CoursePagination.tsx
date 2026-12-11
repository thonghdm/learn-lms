'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SelectField } from '@/components/ui/select-field';
import { AdminCoursesMessages } from '@/lib/i18n';

export function CoursePagination({
  disabled = false,
  page,
  pageSize,
  total,
  totalPages,
  onPageChange,
  onPageSizeChange,
  dict,
}: {
  disabled?: boolean;
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange: (nextPageSize: number) => void;
  dict: AdminCoursesMessages;
}) {
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);

  return (
    <div className='mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between'>
      <p className='text-sm text-muted-foreground tabular-nums'>
        {dict.pagination.summary(from, to, total)}
      </p>

      <div className='flex flex-wrap items-center gap-3'>
        <div className='flex items-center gap-2'>
          <span className='text-xs text-muted-foreground'>{dict.pagination.rowsPerPage}</span>
          <div className='w-20'>
            <SelectField
              aria-label={dict.pagination.rowsPerPage}
              disabled={disabled}
              value={String(pageSize)}
              onValueChange={val => onPageSizeChange(Number(val))}
              options={[
                { value: '10', label: '10' },
                { value: '20', label: '20' },
                { value: '50', label: '50' },
              ]}
            />
          </div>
        </div>

        <div className='flex items-center gap-1.5'>
          <Button
            type='button'
            variant='outline'
            size='sm'
            onClick={() => onPageChange(page - 1)}
            disabled={disabled || page <= 1}
          >
            <ChevronLeft aria-hidden='true' className='size-4' />
            <span className='hidden sm:inline'>{dict.pagination.previous}</span>
          </Button>
          <span className='px-2 text-sm tabular-nums text-muted-foreground'>
            {dict.pagination.pageOf(page, totalPages)}
          </span>
          <Button
            type='button'
            variant='outline'
            size='sm'
            onClick={() => onPageChange(page + 1)}
            disabled={disabled || page >= totalPages}
          >
            <span className='hidden sm:inline'>{dict.pagination.next}</span>
            <ChevronRight aria-hidden='true' className='size-4' />
          </Button>
        </div>
      </div>
    </div>
  );
}
