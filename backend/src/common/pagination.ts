export interface PaginationQuery {
  page?: number | string;
  pageSize?: number | string;
}

export interface PaginationOptions {
  defaultPageSize?: number;
  maxPageSize?: number;
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResult<T> {
  items: T[];
  pagination: PaginationMeta;
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

export function parsePagination(
  query: PaginationQuery,
  options: PaginationOptions = {},
) {
  const defaultPageSize = options.defaultPageSize ?? 12;
  const maxPageSize = options.maxPageSize ?? 50;
  const page = clampInt(query.page, 1, 1, 10_000);
  const pageSize = clampInt(query.pageSize, defaultPageSize, 1, maxPageSize);
  return {
    page,
    pageSize,
    skip: (page - 1) * pageSize,
    take: pageSize,
  };
}

export function buildPaginationMeta(
  total: number,
  page: number,
  pageSize: number,
): PaginationMeta {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.max(1, Math.min(page, totalPages));
  return {
    page: safePage,
    pageSize,
    total,
    totalPages,
  };
}

export function paginateArray<T>(
  allItems: T[],
  query: PaginationQuery,
  options: PaginationOptions = {},
): PaginatedResult<T> {
  const { page, pageSize } = parsePagination(query, options);
  const pagination = buildPaginationMeta(allItems.length, page, pageSize);
  const start = (pagination.page - 1) * pagination.pageSize;
  return {
    items: allItems.slice(start, start + pagination.pageSize),
    pagination,
  };
}
