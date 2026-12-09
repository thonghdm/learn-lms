'use client';

import { PaginationBar } from '@/components/ui/pagination-bar';

export function LearnerPagination({
  page,
  totalPages,
  onPageChange,
  ariaLabel,
}: {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  ariaLabel: string;
}) {
  return (
    <PaginationBar
      compact
      page={page}
      totalPages={totalPages}
      onPageChange={onPageChange}
      ariaLabel={ariaLabel}
    />
  );
}
