import { readFileSync } from "node:fs";
import { deriveCity } from "./lib/locality.mjs";
import { brokerSlugRedirects } from "../src/lib/broker-redirects.ts";
import { citySlug, redirectedCitySlugs, retiredCitySlugs } from "../src/lib/cities.ts";
import { sourceListDate } from "../src/lib/source.ts";

const brokers = JSON.parse(
  readFileSync(new URL("../src/data/brokers.json", import.meta.url), "utf8")
);
const history = JSON.parse(
  readFileSync(new URL("../src/data/broker-history.json", import.meta.url), "utf8")
);
const errors = [];
const seenRegistrationNumbers = new Set();
const seenSlugs = new Set();
const registrationNumberPattern = /^INZ\d{9}$/;
// A broker slugged "page" would be shadowed by the /brokers/page/[n] route.
const reservedSlugs = new Set(["page"]);

// A slug that redirects elsewhere must not also be a live slug, or the
// redirect in next.config.ts would shadow a real page. Imported from the
// modules that define them, so the two cannot drift apart. Node strips the
// types on the way in.
const redirectedSlugs = new Set(brokerSlugRedirects.map(({ from }) => from));
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const brokerStatuses = new Set(["not_on_sebi_list", "no_equity_exchange"]);

function requireText(broker, field) {
  if (typeof broker[field] !== "string" || broker[field].trim() === "") {
    errors.push(`${broker.id ?? "unknown"}: missing ${field}`);
  }
}

for (const broker of brokers) {
  for (const field of [
    "id",
    "slug",
    "name",
    "tradeName",
    "sebiRegNo",
    "registrationSourceUrl",
    "registrationReviewedAt",
    "address",
    "city",
    "state",
  ]) {
    requireText(broker, field);
  }

  if (!registrationNumberPattern.test(broker.sebiRegNo)) {
    errors.push(`${broker.id}: invalid SEBI registration number ${broker.sebiRegNo}`);
  }

  if (seenRegistrationNumbers.has(broker.sebiRegNo)) {
    errors.push(`${broker.id}: duplicate SEBI registration number ${broker.sebiRegNo}`);
  }
  seenRegistrationNumbers.add(broker.sebiRegNo);

  if (seenSlugs.has(broker.slug)) {
    errors.push(`${broker.id}: duplicate slug ${broker.slug}`);
  }
  seenSlugs.add(broker.slug);

  if (reservedSlugs.has(broker.slug)) {
    errors.push(
      `${broker.id}: slug "${broker.slug}" is reserved by the pagination route and would be unreachable`
    );
  }

  if (redirectedSlugs.has(broker.slug)) {
    errors.push(
      `${broker.id}: slug "${broker.slug}" is redirected in broker-redirects.ts, so this page would never be reached`
    );
  }

  if (!datePattern.test(broker.registrationReviewedAt)) {
    errors.push(`${broker.id}: invalid review date ${broker.registrationReviewedAt}`);
  }

  try {
    const sourceUrl = new URL(broker.registrationSourceUrl);
    if (sourceUrl.hostname !== "www.sebi.gov.in") {
      errors.push(`${broker.id}: registration source must be on www.sebi.gov.in`);
    }
    if (sourceUrl.searchParams.get("regno") !== broker.sebiRegNo) {
      errors.push(`${broker.id}: registration source does not match SEBI registration number`);
    }
  } catch {
    errors.push(`${broker.id}: invalid registration source URL`);
  }

  if (broker.status !== undefined) {
    if (!brokerStatuses.has(broker.status)) {
      errors.push(`${broker.id}: unknown status "${broker.status}"`);
    }
    if (!datePattern.test(broker.statusAsOf ?? "")) {
      errors.push(`${broker.id}: status requires statusAsOf as YYYY-MM-DD`);
    }
  } else if (broker.statusAsOf !== undefined) {
    errors.push(`${broker.id}: statusAsOf is set without a status`);
  }

  if (broker.status === "not_on_sebi_list" && !datePattern.test(broker.lastListedOn ?? "")) {
    errors.push(
      `${broker.id}: a record off SEBI's list needs lastListedOn, so the page can say when it was last seen`
    );
  }

  if (broker.previousName !== undefined && String(broker.previousName).trim() === "") {
    errors.push(`${broker.id}: previousName is present but empty`);
  }

  if (broker.previousName !== undefined && broker.previousName === broker.name) {
    errors.push(`${broker.id}: previousName equals the current name, so it says nothing`);
  }

  // A stored city must not contradict the record's own address. The rule is
  // that city is the city of the SEBI-registered address, and the address is
  // printed on the page, so a mismatch is visible to any reader who looks.
  // Addresses the vocabulary cannot place, or places ambiguously, are left to
  // the stored value: absence of a signal is not a contradiction.
  if (typeof broker.address === "string" && typeof broker.city === "string") {
    const derived = deriveCity(broker.address);
    if (derived.city && derived.city !== broker.city) {
      errors.push(
        `${broker.id}: stored city "${broker.city}" contradicts its address, which resolves to ` +
          `"${derived.city}" via "${derived.matchedTerm}"`
      );
    }
  }

  // Every listed record needs an exchange. The one exception is a record kept
  // precisely because SEBI now records none for it.
  if (!Array.isArray(broker.exchanges)) {
    errors.push(`${broker.id}: exchanges must be an array`);
  } else if (broker.exchanges.length === 0 && broker.status !== "no_equity_exchange") {
    errors.push(`${broker.id}: at least one exchange is required`);
  }
}

// A /city/<slug> redirect shadows the city page at that slug, because
// redirects are matched before the filesystem routes. Such a redirect is only
// safe while no record resolves to the slug. Publishing a wave can make one
// resolve, at which point the redirect has to go, and this is what says so.
//
// The test is one listed record, not the five a city page needs to be indexed:
// a page with fewer is still generated and still served, just noindexed, so a
// redirect would hide it from readers as well as crawlers.
const citiesWithListings = new Set(
  brokers
    .filter((broker) => !broker.status)
    .map((broker) => citySlug(broker.city))
    .filter((slug) => !!slug)
);

for (const slug of retiredCitySlugs) {
  if (citiesWithListings.has(slug)) {
    const count = brokers.filter(
      (broker) => !broker.status && citySlug(broker.city) === slug
    ).length;
    errors.push(
      `/city/${slug} redirects to /brokers in cities.ts, but ${count} record(s) now resolve ` +
        `to that city, so the redirect would shadow a real city page. ` +
        `Remove it from retiredCitySlugs.`
    );
  }
}

// Every published record prints a record history, and the trail is keyed by
// registration number. A published record missing from it would render a
// history with no first-recorded line, which is why this is checked here
// rather than left to the page.
const untracked = brokers
  .filter((broker) => !history.records[broker.sebiRegNo])
  .map((broker) => `${broker.id} (${broker.sebiRegNo})`);

if (untracked.length > 0) {
  errors.push(
    `${untracked.length} published record(s) are absent from ` +
      `src/data/broker-history.json, so their pages would have no record ` +
      `history: ${untracked.slice(0, 10).join(", ")}. Rebuild the trail with ` +
      `"python3 scripts/import-sebi-brokers.py --rebuild-history", then publish ` +
      `it with "node scripts/publish-broker-history.mjs".`
  );
}

// The published trail must not run ahead of the published list. The trail in
// data/ does run ahead — the weekly job appends to it — and
// scripts/publish-broker-history.mjs is what cuts it back; this is the check
// that the cut actually happened, because an event dated after the source list
// is a change no reader can go and verify on the list the site cites.
const future = [];
for (const [registrationNumber, record] of Object.entries(history.records)) {
  for (const event of record.events) {
    if (event.on > sourceListDate) {
      future.push(`${registrationNumber} ${event.type} on ${event.on}`);
    }
  }
}

if (future.length > 0) {
  errors.push(
    `${future.length} event(s) in src/data/broker-history.json are dated after ` +
      `${sourceListDate}, the list src/lib/source.ts says the site is built from: ` +
      `${future.slice(0, 10).join(", ")}. Publish the trail with ` +
      `"node scripts/publish-broker-history.mjs" instead of copying data/broker-history.json.`
  );
}

for (const { from, to } of redirectedCitySlugs()) {
  if (citiesWithListings.has(from)) {
    errors.push(
      `/city/${from} redirects to /city/${to}, but records still resolve to "${from}", ` +
        `so the redirect would shadow their city page`
    );
  }
}

if (errors.length > 0) {
  console.error(`Broker data validation failed with ${errors.length} issue(s):`);
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log(
  `Broker data validation passed: ${brokers.length} unique, source-linked records, ` +
    `each in the record trail of ${history.snapshots.length} SEBI list(s).`
);
