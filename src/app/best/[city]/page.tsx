import { notFound, permanentRedirect } from "next/navigation";
import brokersData from "@/data/brokers.json";
import { Broker } from "@/lib/types";
import { canonicalCitySlug, citySlug, minimumIndexableCityListings } from "@/lib/cities";

const brokers = brokersData as Broker[];

export async function generateStaticParams() {
  const slugs = new Set(
    brokers.map((broker) => citySlug(broker.city)).filter((slug): slug is string => !!slug)
  );

  return [...slugs]
    .filter(
      (slug) =>
        brokers.filter((broker) => citySlug(broker.city) === slug).length >=
        minimumIndexableCityListings
    )
    .map((city) => ({ city }));
}

/**
 * Redirects the retired subjective city-page format to the neutral city
 * directory. The requested slug is canonicalised first, so a merged city such
 * as /best/new-delhi lands on /city/delhi in one hop instead of chaining
 * through /city/new-delhi.
 */
export default async function LegacyBestBrokersInCityPage({
  params,
}: {
  params: Promise<{ city: string }>;
}) {
  const { city } = await params;
  const canonicalSlug = canonicalCitySlug(city);
  const cityBrokerCount = brokers.filter(
    (broker) => citySlug(broker.city) === canonicalSlug
  ).length;

  if (cityBrokerCount === 0) notFound();

  permanentRedirect(
    cityBrokerCount >= minimumIndexableCityListings ? `/city/${canonicalSlug}` : "/brokers"
  );
}
