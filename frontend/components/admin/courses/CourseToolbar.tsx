'use client';

import { RotateCcw, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SelectField } from '@/components/ui/select-field';
import { AdminCoursesMessages } from '@/lib/i18n';
import { AdminCourseSort, AdminInstructor, CourseStatus } from '@/types';

export interface CourseToolbarProps {
  dict: AdminCoursesMessages;
  searchInput: string;
  onSearchInputChange: (value: string) => void;
  status: 'ALL' | CourseStatus;
  onStatusChange: (value: 'ALL' | CourseStatus) => void;
  instructorId: string;
  onInstructorChange: (value: string) => void;
  sort: AdminCourseSort;
  onSortChange: (value: AdminCourseSort) => void;
  instructors: AdminInstructor[];
  counts: { all: number; published: number; draft: number; archived: number };
  hasActiveFilters: boolean;
  onResetFilters: () => void;
}

export function CourseToolbar({
  dict,
  searchInput,
  onSearchInputChange,
  status,
  onStatusChange,
  instructorId,
  onInstructorChange,
  sort,
  onSortChange,
  instructors,
  counts,
  hasActiveFilters,
  onResetFilters,
}: CourseToolbarProps) {
  const statusOptions = [
    { value: 'ALL', label: `${dict.toolbar.statusAll} (${counts.all})` },
    { value: 'PUBLISHED', label: `${dict.status.PUBLISHED} (${counts.published})` },
    { value: 'DRAFT', label: `${dict.status.DRAFT} (${counts.draft})` },
    { value: 'ARCHIVED', label: `${dict.status.ARCHIVED} (${counts.archived})` },
  ];

  const instructorOptions = [
    { value: 'ALL', label: dict.toolbar.instructorAll },
    ...instructors.map(inst => ({
      value: inst.id,
      label: [inst.firstName, inst.lastName].filter(Boolean).join(' ') || inst.username,
    })),
  ];

  const sortOptions: { value: AdminCourseSort; label: string }[] = [
    { value: 'display_order', label: dict.toolbar.sortOptions.display_order },
    { value: 'updated_desc', label: dict.toolbar.sortOptions.updated_desc },
    { value: 'created_desc', label: dict.toolbar.sortOptions.created_desc },
    { value: 'title_asc', label: dict.toolbar.sortOptions.title_asc },
    { value: 'title_desc', label: dict.toolbar.sortOptions.title_desc },
  ];

  return (
    <div className='mb-4 flex flex-col gap-3 rounded-xl border bg-card p-3 sm:p-4 lg:flex-row lg:items-center lg:justify-between'>
      <div className='relative w-full lg:max-w-sm'>
        <Search
          aria-hidden='true'
          className='pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground'
        />
        <Input
          type='search'
          value={searchInput}
          onChange={e => onSearchInputChange(e.target.value)}
          placeholder={dict.toolbar.searchPlaceholder}
          aria-label={dict.toolbar.searchAriaLabel}
          className='pl-9 pr-9'
        />
        {searchInput ? (
          <button
            type='button'
            onClick={() => onSearchInputChange('')}
            aria-label={dict.toolbar.clearSearch}
            className='absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground'
          >
            <X aria-hidden='true' className='size-3.5' />
          </button>
        ) : null}
      </div>

      <div className='flex flex-wrap items-center gap-2'>
        <div className='w-full sm:w-44'>
          <SelectField
            aria-label={dict.toolbar.statusFilterLabel}
            value={status}
            onValueChange={val => onStatusChange(val as 'ALL' | CourseStatus)}
            placeholder={dict.toolbar.statusAll}
            options={statusOptions}
          />
        </div>

        <div className='w-full sm:w-44'>
          <SelectField
            aria-label={dict.toolbar.instructorFilterLabel}
            value={instructorId || 'ALL'}
            onValueChange={val => onInstructorChange(val === 'ALL' ? '' : val)}
            placeholder={dict.toolbar.instructorAll}
            options={instructorOptions}
          />
        </div>

        <div className='w-full sm:w-44'>
          <SelectField
            aria-label={dict.toolbar.sortLabel}
            value={sort}
            onValueChange={val => onSortChange(val as AdminCourseSort)}
            placeholder={dict.toolbar.sortLabel}
            options={sortOptions}
          />
        </div>

        {hasActiveFilters ? (
          <Button
            type='button'
            variant='ghost'
            size='sm'
            onClick={onResetFilters}
            className='text-muted-foreground hover:text-foreground'
          >
            <RotateCcw aria-hidden='true' className='size-3.5' />
            {dict.toolbar.resetFilters}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
