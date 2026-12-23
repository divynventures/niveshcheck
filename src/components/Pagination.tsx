import Link from "next/link";
import { listingPath, paginationWindow } from "@/lib/pagination";

/**
 * Crawlable pagination. Every control is a real `<a href>` so search engines
 * can walk the full listing, and page 1 always links to the bare path.
 */
export default function Pagination({
  basePath,
  page,
  totalPages,
  label,
}: {
  basePath: string;
  page: number;
  totalPages: number;
  label: string;
}) {
  if (totalPages <= 1) return null;

  const linkClass =
    "px-3.5 py-2 rounded-lg border border-gray-200 bg-white text-sm font-medium text-gray-700 hover:border-blue-400 hover:text-blue-700 transition";

  return (
    <nav className="mt-12 flex flex-wrap items-center gap-2" aria-label={label}>
      {page > 1 ? (
        <Link href={listingPath(basePath, page - 1)} rel="prev" className={linkClass}>
          ← Previous
        </Link>
      ) : (
        <span className={`${linkClass} opacity-40 pointer-events-none`} aria-hidden="true">
          ← Previous
        </span>
      )}

      {paginationWindow(page, totalPages).map((entry, index) =>
        entry === null ? (
          <span key={`gap-${index}`} className="px-2 text-gray-400" aria-hidden="true">
            …
          </span>
        ) : entry === page ? (
          <span
            key={entry}
            aria-current="page"
            className="px-3.5 py-2 rounded-lg border border-blue-600 bg-blue-600 text-sm font-semibold text-white"
          >
            {entry}
          </span>
        ) : (
          <Link key={entry} href={listingPath(basePath, entry)} className={linkClass}>
            {entry}
          </Link>
        )
      )}

      {page < totalPages ? (
        <Link href={listingPath(basePath, page + 1)} rel="next" className={linkClass}>
          Next →
        </Link>
      ) : (
        <span className={`${linkClass} opacity-40 pointer-events-none`} aria-hidden="true">
          Next →
        </span>
      )}

      <p className="w-full mt-3 text-sm text-gray-500">
        Page {page} of {totalPages}
      </p>
    </nav>
  );
}
