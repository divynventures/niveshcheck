/**
 * The SEBI source list the directory currently reflects.
 *
 * Kept in one place because the date appears in page copy, metadata and the
 * sitemap, and a refresh that updated some of those and not others would make
 * the site contradict itself.
 */
export const sourceListDate = "2026-12-22";

/** "2026-12-22" -> "22 December 2026" */
export function formatSourceDate(value: string): string {
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export const sourceListDateLabel = formatSourceDate(sourceListDate);
