import { BrokerIndexEntry } from "@/lib/broker-index";
import { brokerIndex, cityListing, exchangeListing } from "@/lib/listings";

/**
 * The cross-links on a broker page: other records whose name could be mistaken
 * for this one, and the record's neighbours in its city and exchange listings.
 *
 * Every one of these reads the listing accessors in src/lib/listings.ts rather
 * than src/data/brokers.json, so a record that has left the listings is absent
 * here too and a count shown here equals the count on the page it links to.
 */

/**
 * Words that say what kind of company a broker is, not which one.
 *
 * Both spellings of each are listed rather than stemmed, so the rule can be
 * read off the page: a name token matches only when it is not one of these and
 * is at least three letters, which also drops the initials so many registered
 * names begin with.
 */
const genericNameTokens = new Set([
  "securities", "security", "capital", "broking", "broker", "brokers",
  "stock", "stocks", "share", "shares", "finance", "financial",
  "services", "service", "limited", "ltd", "private", "pvt", "india",
  "equity", "equities", "market", "markets", "llp", "company",
  "and", "the", "for",
]);

/** The shortest token that can carry a brand; below this it is an initial. */
const shortestDistinctiveToken = 3;

/** How many name matches a page shows, and how many listing neighbours. */
export const similarNameLimit = 5;
export const relatedListingLimit = 6;

/**
 * The tokens of a name that could identify one company rather than another.
 *
 * A plural is folded onto its singular, so "Investments" and "Investment" are
 * one token; four letters and under are left alone, where an "s" is as likely
 * to belong to the word.
 */
export function distinctiveNameTokens(...names: (string | undefined)[]): Set<string> {
  const tokens = new Set<string>();

  for (const name of names) {
    if (!name) continue;
    for (const raw of name.toLowerCase().split(/[^a-z0-9]+/)) {
      if (raw.length < shortestDistinctiveToken) continue;
      if (genericNameTokens.has(raw)) continue;
      const token = raw.length > 4 && raw.endsWith("s") ? raw.slice(0, -1) : raw;
      if (genericNameTokens.has(token)) continue;
      tokens.add(token);
    }
  }

  return tokens;
}

export type SimilarNameMatch = BrokerIndexEntry & { sharedTokens: number };

/**
 * Listed records sharing at least one distinctive token with this name, the
 * ones sharing most first.
 *
 * The point is not that these brokers are related — they are not — but that a
 * name is a weak identifier, so a page that answers a name query should show
 * what else that name could reach.
 */
export function similarlyNamedBrokers(
  slug: string,
  ...names: (string | undefined)[]
): SimilarNameMatch[] {
  const tokens = distinctiveNameTokens(...names);
  if (tokens.size === 0) return [];

  return brokerIndex
    .filter((entry) => entry.slug !== slug)
    .map((entry) => {
      const other = distinctiveNameTokens(entry.tradeName, entry.name);
      let shared = 0;
      for (const token of tokens) if (other.has(token)) shared += 1;
      return { ...entry, sharedTokens: shared };
    })
    .filter((entry) => entry.sharedTokens > 0)
    .sort(
      (a, b) =>
        b.sharedTokens - a.sharedTokens ||
        a.tradeName.localeCompare(b.tradeName, "en")
    )
    .slice(0, similarNameLimit);
}

/**
 * A record's neighbours in an alphabetical listing, centred on its own
 * position.
 *
 * Taking the first few of a listing instead would point every page in a city
 * at the same half-dozen records; neighbours spread the links across the
 * listing and give a reader somewhere to go from where they are.
 */
export function alphabeticalNeighbours(
  entries: BrokerIndexEntry[],
  slug: string,
  limit: number = relatedListingLimit
): BrokerIndexEntry[] {
  const position = entries.findIndex((entry) => entry.slug === slug);
  const others = entries.filter((entry) => entry.slug !== slug);

  if (others.length <= limit) return others;
  // A record that has left the listings is not in `entries` at all, so there
  // is no position to centre on and the head of the listing is as good as any.
  if (position < 0) return others.slice(0, limit);

  const start = Math.min(
    Math.max(position - Math.floor(limit / 2), 0),
    others.length - limit
  );
  return others.slice(start, start + limit);
}

/** Neighbours in a city listing, with the full size of that listing. */
export function cityNeighbours(citySlugValue: string, slug: string) {
  const entries = cityListing(citySlugValue);
  return { entries: alphabeticalNeighbours(entries, slug), total: entries.length };
}

/** Neighbours in an exchange listing, with the full size of that listing. */
export function exchangeNeighbours(code: string, slug: string) {
  const entries = exchangeListing(code);
  return { entries: alphabeticalNeighbours(entries, slug), total: entries.length };
}
