import { notFound, permanentRedirect } from "next/navigation";
import BrokersDirectory from "@/components/listings/BrokersDirectory";
import { createPageMetadata } from "@/lib/metadata";
import { brokerIndex, brokers } from "@/lib/listings";
import { allPageNumbers, listingPath, parsePageSegment, totalPagesFor } from "@/lib/pagination";

/** Only the page numbers below exist; anything else 404s. */
export const dynamicParams = false;

type PageProps = { params: Promise<{ n: string }> };

export function generateStaticParams() {
  return allPageNumbers(brokerIndex.length).map((n) => ({ n: String(n) }));
}

export async function generateMetadata({ params }: PageProps) {
  const { n } = await params;
  const page = parsePageSegment(n);
  if (page === null) return {};

  const totalPages = totalPagesFor(brokerIndex.length);

  return createPageMetadata({
    title: `SEBI Registered Stock Brokers List: ${brokers.length} Recorded Entries – Page ${page} of ${totalPages}`,
    description: `Page ${page} of ${totalPages} of NiveshCheck's ${brokers.length} recorded stock-broker entries from SEBI's 21 August 2026 equity-segment source.`,
    pathname: listingPath("/brokers", page),
  });
}

export default async function BrokersDirectoryPage({ params }: PageProps) {
  const { n } = await params;
  const page = parsePageSegment(n);

  if (page === null || page > totalPagesFor(brokerIndex.length)) notFound();
  // Page 1 lives at the base path, so there is exactly one canonical entry point.
  if (page === 1) permanentRedirect("/brokers");

  return <BrokersDirectory page={page} />;
}
