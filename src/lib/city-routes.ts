import { citySlug, minimumIndexableCityListings, redirectedCitySlugs } from "@/lib/cities";
import { cityListing, listedBrokers } from "@/lib/listings";

/**
 * City slugs that may be prerendered and indexed: canonical slugs only, with
 * redirected aliases and thin listings excluded.
 */
export function indexableCitySlugs(): string[] {
  const redirected = new Set(redirectedCitySlugs().map((pair) => pair.from));
  const slugs = new Set(
    listedBrokers
      .map((broker) => citySlug(broker.city))
      .filter((slug): slug is string => !!slug && !redirected.has(slug))
  );

  return [...slugs].filter(
    (slug) => cityListing(slug).length >= minimumIndexableCityListings
  );
}
