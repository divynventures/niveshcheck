import { notFound } from "next/navigation";
import ExchangeDirectoryListing from "@/components/listings/ExchangeDirectoryListing";
import { createPageMetadata } from "@/lib/metadata";
import { exchangeDirectories, getExchangeDirectoryBySlug } from "@/lib/exchanges";

export const dynamicParams = false;

type PageProps = { params: Promise<{ exchange: string }> };

export function generateStaticParams() {
  return exchangeDirectories.map((exchange) => ({ exchange: exchange.slug }));
}

export async function generateMetadata({ params }: PageProps) {
  const { exchange: exchangeSlug } = await params;
  const exchange = getExchangeDirectoryBySlug(exchangeSlug);

  if (!exchange) return {};

  return createPageMetadata({
    title: `Stock Brokers with Recorded ${exchange.code} Equity Memberships`,
    description: `Browse NiveshCheck records with a ${exchange.code} entry in SEBI's equity-segment source, then check the current official record directly with SEBI.`,
    pathname: `/exchange/${exchange.slug}`,
  });
}

export default async function ExchangePage({ params }: PageProps) {
  const { exchange: exchangeSlug } = await params;
  const exchange = getExchangeDirectoryBySlug(exchangeSlug);

  if (!exchange) notFound();

  return <ExchangeDirectoryListing exchange={exchange} page={1} />;
}
