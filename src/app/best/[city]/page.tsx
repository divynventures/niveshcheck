import { permanentRedirect } from "next/navigation";
import { listedBrokers as brokers } from "@/lib/listings";
import { canonicalCitySlug, citySlug, minimumIndexableCityListings } from "@/lib/cities";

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
 *
 * Nothing under /best/ returns a 404. The format is retired, so every path in
 * it is by definition a legacy URL somebody still holds, and an unrecognised
 * city is the ordinary case rather than an error: the directory answers it.
 * That makes this route the catch-all, so individual retired /best/ paths need
 * no entry in next.config.ts.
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

  permanentRedirect(
    cityBrokerCount >= minimumIndexableCityListings ? `/city/${canonicalSlug}` : "/brokers"
  );
}
