/** Records shown per paginated listing page. */
export const brokersPerPage = 50;

/**
 * The URL segment used for paginated listings. A broker slug equal to this
 * would be unreachable at /brokers/page, so the data validator rejects it.
 */
export const paginationSegment = "page";

export type Paginated<T> = {
  items: T[];
  page: number;
  totalPages: number;
  total: number;
};

/** Total pages for a listing of this size; always at least 1. */
export function totalPagesFor(count: number, perPage: number = brokersPerPage): number {
  return Math.max(1, Math.ceil(count / perPage));
}

/**
 * Reads an `/page/[n]` segment. Returns null for anything that is not a plain
 * positive integer, so the route can 404 rather than guess.
 */
export function parsePageSegment(raw: string): number | null {
  if (!/^[1-9]\d*$/.test(raw)) return null;
  const parsed = Number.parseInt(raw, 10);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

/** Slices a list for an already-validated page number. */
export function paginate<T>(
  items: T[],
  page: number,
  perPage: number = brokersPerPage
): Paginated<T> {
  const total = items.length;
  const start = (page - 1) * perPage;

  return {
    items: items.slice(start, start + perPage),
    page,
    totalPages: totalPagesFor(total, perPage),
    total,
  };
}

/**
 * Canonical path for a page of a listing. Page 1 lives at the base path, so
 * each listing has exactly one entry point; `/page/1` 308s to the base path.
 */
export function listingPath(basePath: string, page: number): string {
  return page <= 1 ? basePath : `${basePath}/${paginationSegment}/${page}`;
}

/** Page numbers to render, with nulls marking elided ranges. */
export function paginationWindow(page: number, totalPages: number): (number | null)[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }

  const pages = new Set<number>([1, totalPages, page]);
  if (page - 1 > 1) pages.add(page - 1);
  if (page + 1 < totalPages) pages.add(page + 1);

  const sorted = [...pages].sort((a, b) => a - b);
  const output: (number | null)[] = [];
  let previous = 0;

  for (const current of sorted) {
    if (previous && current - previous > 1) output.push(null);
    output.push(current);
    previous = current;
  }

  return output;
}

/** Every page number for a listing, for generateStaticParams. */
export function allPageNumbers(count: number, perPage: number = brokersPerPage): number[] {
  return Array.from({ length: totalPagesFor(count, perPage) }, (_, index) => index + 1);
}
