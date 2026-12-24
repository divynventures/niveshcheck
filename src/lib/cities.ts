/**
 * Single source of truth for city labels, slugs and cross-links.
 *
 * The city on a listing is derived from the recorded source address. SEBI's
 * equity-segment workbook leaves its City/State/Pincode columns empty, so a
 * city is only ever a normalised reading of the address free text — never an
 * authoritative field. Records with no confident match carry a null city and
 * render without a city link.
 */

/** A listing needs this many records before its city page may be indexed. */
export const minimumIndexableCityListings = 5;

/**
 * Duplicate city labels that must collapse onto one canonical page.
 * Keys are compared case-insensitively against the stored label.
 */
const cityAliases: Record<string, string> = {
  "new delhi": "Delhi",
};

/**
 * Cities that stay separate but should point at each other, because a reader
 * looking at one is very likely looking for the other. GIFT City sits inside
 * Gandhinagar district but is a distinct IFSC jurisdiction, so the two pages
 * are not merged.
 */
const relatedCities: Record<string, string[]> = {
  "gift-city": ["Gandhinagar"],
  gandhinagar: ["GIFT City"],
};

/** Collapses a stored city label onto its canonical label. */
export function canonicalCity(city: string | null | undefined): string | null {
  if (!city) return null;
  const trimmed = city.trim();
  if (!trimmed) return null;
  return cityAliases[trimmed.toLowerCase()] ?? trimmed;
}

/** URL slug for a city label, after canonicalisation. */
export function citySlug(city: string | null | undefined): string | null {
  const canonical = canonicalCity(city);
  if (!canonical) return null;
  return canonical
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * City slugs with no listing behind them that must not 404, because something
 * has them indexed. They go to the full directory, which is the honest answer:
 * we hold no record in that city.
 *
 * A slug belongs here only while no record resolves to it. The moment one does,
 * the city page becomes real and the redirect would shadow it, so
 * validate-broker-data.mjs fails if a slug here matches a generated city page.
 */
export const retiredCitySlugs: string[] = ["visakhapatnam"];

/** Slugs that must 301 to another city page, as source/destination pairs. */
export function redirectedCitySlugs(): { from: string; to: string }[] {
  return Object.entries(cityAliases)
    .map(([alias, canonical]) => ({
      from: slugify(alias),
      to: citySlug(canonical) as string,
    }))
    .filter((pair) => pair.from !== pair.to);
}

/**
 * Maps a requested city slug onto the slug that should serve it, so callers
 * can redirect straight to the final destination instead of chaining through
 * an intermediate 30x.
 */
export function canonicalCitySlug(slug: string): string {
  const match = redirectedCitySlugs().find((pair) => pair.from === slug);
  return match ? match.to : slug;
}

/** Cities to cross-link from the given city slug. */
export function getRelatedCities(slug: string): { name: string; slug: string }[] {
  return (relatedCities[slug] ?? [])
    .map((name) => ({ name, slug: citySlug(name) as string }))
    .filter((entry) => Boolean(entry.slug));
}

/** Turns a label into a slug without canonicalising it. */
export function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Title-cases a slug for display when no record supplies the label. */
export function cityNameFromSlug(slug: string): string {
  return slug
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}
