import { notFound } from "next/navigation";
import CityDirectory from "@/components/listings/CityDirectory";
import { createPageMetadata } from "@/lib/metadata";
import { cityListing, cityName } from "@/lib/listings";
import { indexableCitySlugs } from "@/lib/city-routes";
import { minimumIndexableCityListings } from "@/lib/cities";

type PageProps = { params: Promise<{ city: string }> };

export async function generateStaticParams() {
  return indexableCitySlugs().map((city) => ({ city }));
}

export async function generateMetadata({ params }: PageProps) {
  const { city } = await params;
  const cityBrokers = cityListing(city);
  const metadata = createPageMetadata({
    title: `Stock Brokers in ${cityName(city, cityBrokers)}`,
    description: `Browse NiveshCheck records with an address in ${cityName(city, cityBrokers)}. Each profile shows the recorded SEBI registration number and a link to check the current official record.`,
    pathname: `/city/${city}`,
  });

  return cityBrokers.length >= minimumIndexableCityListings
    ? metadata
    : { ...metadata, robots: { index: false, follow: true } };
}

export default async function CityPage({ params }: PageProps) {
  const { city } = await params;

  if (cityListing(city).length === 0) notFound();

  return <CityDirectory citySlug={city} page={1} />;
}
