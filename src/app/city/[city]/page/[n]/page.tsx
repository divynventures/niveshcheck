import { notFound, permanentRedirect } from "next/navigation";
import CityDirectory from "@/components/listings/CityDirectory";
import { createPageMetadata } from "@/lib/metadata";
import { cityListing, cityName } from "@/lib/listings";
import { indexableCitySlugs } from "@/lib/city-routes";
import { allPageNumbers, listingPath, parsePageSegment, totalPagesFor } from "@/lib/pagination";

export const dynamicParams = false;

type PageProps = { params: Promise<{ city: string; n: string }> };

export function generateStaticParams() {
  return indexableCitySlugs().flatMap((city) =>
    allPageNumbers(cityListing(city).length).map((n) => ({ city, n: String(n) }))
  );
}

export async function generateMetadata({ params }: PageProps) {
  const { city, n } = await params;
  const page = parsePageSegment(n);
  if (page === null) return {};

  const cityBrokers = cityListing(city);
  const totalPages = totalPagesFor(cityBrokers.length);
  const name = cityName(city, cityBrokers);

  return createPageMetadata({
    title: `Stock Brokers in ${name} – Page ${page} of ${totalPages}`,
    description: `Page ${page} of ${totalPages} of NiveshCheck records with an address in ${name}. Each profile shows the recorded SEBI registration number and a link to check the current official record.`,
    pathname: listingPath(`/city/${city}`, page),
  });
}

export default async function CityDirectoryPage({ params }: PageProps) {
  const { city, n } = await params;
  const page = parsePageSegment(n);
  const cityBrokers = cityListing(city);

  if (page === null || cityBrokers.length === 0) notFound();
  if (page > totalPagesFor(cityBrokers.length)) notFound();
  if (page === 1) permanentRedirect(`/city/${city}`);

  return <CityDirectory citySlug={city} page={page} />;
}
