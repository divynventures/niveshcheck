import { notFound, permanentRedirect } from "next/navigation";
import ExchangeDirectoryListing from "@/components/listings/ExchangeDirectoryListing";
import { createPageMetadata } from "@/lib/metadata";
import { exchangeDirectories, getExchangeDirectoryBySlug } from "@/lib/exchanges";
import { exchangeListing } from "@/lib/listings";
import { allPageNumbers, listingPath, parsePageSegment, totalPagesFor } from "@/lib/pagination";

export const dynamicParams = false;

type PageProps = { params: Promise<{ exchange: string; n: string }> };

export function generateStaticParams() {
  return exchangeDirectories.flatMap((exchange) =>
    allPageNumbers(exchangeListing(exchange.code).length).map((n) => ({
      exchange: exchange.slug,
      n: String(n),
    }))
  );
}

export async function generateMetadata({ params }: PageProps) {
  const { exchange: exchangeSlug, n } = await params;
  const exchange = getExchangeDirectoryBySlug(exchangeSlug);
  const page = parsePageSegment(n);

  if (!exchange || page === null) return {};

  const totalPages = totalPagesFor(exchangeListing(exchange.code).length);

  return createPageMetadata({
    title: `Stock Brokers with Recorded ${exchange.code} Equity Memberships – Page ${page} of ${totalPages}`,
    description: `Page ${page} of ${totalPages} of NiveshCheck records with a ${exchange.code} entry in SEBI's equity-segment source.`,
    pathname: listingPath(`/exchange/${exchange.slug}`, page),
  });
}

export default async function ExchangeDirectoryPage({ params }: PageProps) {
  const { exchange: exchangeSlug, n } = await params;
  const exchange = getExchangeDirectoryBySlug(exchangeSlug);
  const page = parsePageSegment(n);

  if (!exchange || page === null) notFound();
  if (page > totalPagesFor(exchangeListing(exchange.code).length)) notFound();
  if (page === 1) permanentRedirect(`/exchange/${exchange.slug}`);

  return <ExchangeDirectoryListing exchange={exchange} page={page} />;
}
