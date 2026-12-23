import { readFileSync } from "node:fs";

/**
 * Reads a city out of a SEBI address, using the same vocabulary and the same
 * rules as derive_city in scripts/import-sebi-brokers.py.
 *
 * There are deliberately two implementations: the importer produces the city
 * for a staged record in Python, and the validator checks the published data
 * in Node. They share the vocabulary file, which is the part that changes.
 * If the two ever disagreed about the algorithm, the validator would fail on
 * data the importer had just produced, so drift surfaces on real records
 * rather than hiding.
 */

const vocabularyUrl = new URL("../data/locality-city-map.json", import.meta.url);
const vocabulary = JSON.parse(readFileSync(vocabularyUrl, "utf8"));

const { cities, localities } = vocabulary;

function escapeForRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\-]/g, "\\$&");
}

/** One matcher per term, longest term first so the longest match can win. */
const matchers = [
  ...Object.keys(cities).map((term) => ({ term, cityKey: term, kind: "city" })),
  ...Object.entries(localities).map(([term, cityKey]) => ({
    term,
    cityKey,
    kind: "locality",
  })),
]
  .sort((a, b) => b.term.length - a.term.length)
  .map((matcher) => ({
    ...matcher,
    pattern: new RegExp(`(?<![A-Z])${escapeForRegExp(matcher.term)}(?![A-Z])`, "g"),
  }));

/**
 * Returns { city, state, matchedTerm, matchKind, conflict }.
 *
 * A term contained inside a longer match is ignored, so "NAVI MUMBAI" is never
 * read as "MUMBAI". Where two independent matches point at different cities the
 * address is ambiguous and city comes back null, rather than guessed.
 */
export function deriveCity(address) {
  const blank = { city: null, state: null, matchedTerm: null, matchKind: null, conflict: null };
  if (!address) return blank;

  const haystack = address.toUpperCase();
  const spans = [];

  for (const { term, cityKey, kind, pattern } of matchers) {
    pattern.lastIndex = 0;
    let found;
    while ((found = pattern.exec(haystack)) !== null) {
      const start = found.index;
      const end = start + found[0].length;
      if (spans.some((span) => span.start <= start && end <= span.end)) continue;
      spans.push({ start, end, term, cityKey, kind });
    }
  }

  if (spans.length === 0) return blank;

  // Compare the cities the terms resolve to, not the terms themselves:
  // "NEW DELHI" and "DELHI" are different keys for one city.
  const distinct = new Set(spans.map((span) => cities[span.cityKey].city));
  if (distinct.size > 1) return { ...blank, conflict: [...distinct].sort() };

  spans.sort((a, b) => a.start - b.start);
  const [first] = spans;
  return {
    city: cities[first.cityKey].city,
    state: cities[first.cityKey].state,
    matchedTerm: first.term,
    matchKind: first.kind,
    conflict: null,
  };
}
