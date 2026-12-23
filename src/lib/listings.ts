import brokersData from "@/data/brokers.json";
import { Broker } from "@/lib/types";
import { BrokerIndexEntry, toBrokerIndex } from "@/lib/broker-index";
import { canonicalCity, cityNameFromSlug, citySlug } from "@/lib/cities";

/**
 * Shared data accessors for the three paginated listing families. Each
 * listing has a base route for page 1 and a `/page/[n]` route for the rest,
 * and both need the same slice of data, so it lives here rather than in
 * either route.
 */

export const brokers = brokersData as Broker[];

/**
 * Records that belong in the directory, city and exchange listings and in any
 * count shown to a reader.
 *
 * A record with a status has left SEBI's list or lost its equity-exchange
 * membership. Its page stays, because the registration number is what people
 * search for, but listing it alongside current brokers would present it as one.
 */
export const listedBrokers: Broker[] = brokers.filter((broker) => !broker.status);

const byTradeName = (a: BrokerIndexEntry, b: BrokerIndexEntry) =>
  a.tradeName.localeCompare(b.tradeName, "en");

/** Every listed record, A to Z. Also the client-side search index. */
export const brokerIndex: BrokerIndexEntry[] = toBrokerIndex(listedBrokers).sort(byTradeName);

/** Records whose canonical city slug matches, so merged labels land together. */
export function cityListing(slug: string): BrokerIndexEntry[] {
  return toBrokerIndex(
    listedBrokers.filter((broker) => citySlug(broker.city) === slug)
  ).sort(byTradeName);
}

/** Records carrying the given exchange code. */
export function exchangeListing(code: string): BrokerIndexEntry[] {
  return toBrokerIndex(
    listedBrokers.filter((broker) => broker.exchanges.includes(code))
  ).sort(byTradeName);
}

/** Display label for a city page, preferring a stored label over the slug. */
export function cityName(slug: string, entries: BrokerIndexEntry[]): string {
  return canonicalCity(entries[0]?.city) ?? cityNameFromSlug(slug);
}
