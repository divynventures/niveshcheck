/**
 * Publishes the reviewed part of the record trail.
 *
 * The weekly job appends to data/broker-history.json, which therefore runs
 * ahead of the site: it covers snapshots nobody has reviewed yet. This script
 * copies that trail into src/data/broker-history.json, cut off at the SEBI
 * list the site is actually built from — sourceListDate in src/lib/source.ts,
 * the same constant the pages and the validator read, so the three cannot
 * disagree about which list is published.
 *
 * It is the trail's half of the step that publishes src/data/brokers.json: run
 * it, read the diff, commit it. Nothing here exercises judgement, which is why
 * it can be a script at all — the judgement is in the review of its diff and
 * in moving sourceListDate.
 *
 * It writes src/data/broker-history.json and nothing else. Running it twice
 * against the same inputs writes the same bytes.
 *
 *   node scripts/publish-broker-history.mjs            # write
 *   node scripts/publish-broker-history.mjs --check    # report, write nothing
 */

import { readFileSync, writeFileSync } from "node:fs";
import { sourceListDate } from "../src/lib/source.ts";

const FULL_TRAIL = new URL("../data/broker-history.json", import.meta.url);
const PUBLISHED_TRAIL = new URL("../src/data/broker-history.json", import.meta.url);
const checkOnly = process.argv.includes("--check");

const full = JSON.parse(readFileSync(FULL_TRAIL, "utf8"));

const snapshots = full.snapshots.filter((date) => date <= sourceListDate);
if (snapshots.length === 0) {
  console.error(
    `No snapshot in data/broker-history.json is dated on or before ${sourceListDate}. ` +
      `The trail covers ${full.snapshots.join(", ")}.`
  );
  process.exit(1);
}
if (!full.snapshots.includes(sourceListDate)) {
  console.error(
    `data/broker-history.json has no entry for ${sourceListDate}, the list src/lib/source.ts ` +
      `says the site is built from. Import that snapshot, or rebuild the trail with ` +
      `"python3 scripts/import-sebi-brokers.py --rebuild-history", before publishing.`
  );
  process.exit(1);
}

const newest = snapshots[snapshots.length - 1];

/**
 * When a registration was last seen on a published list.
 *
 * It cannot simply be carried over: the stored value may name a list later
 * than the one published. It is derived instead from the events that survive
 * the cut, which say when a number left the list and when it came back. A
 * number with no such event outstanding was on every list through the newest
 * published one.
 */
function lastSeenOn(firstRecordedOn, events) {
  const presence = events.filter(
    (event) => event.type === "absent_from_list" || event.type === "returned_to_list"
  );
  const latest = presence[presence.length - 1];
  if (latest?.type !== "absent_from_list") return newest;
  const before = snapshots.filter((date) => date < latest.on);
  // A number absent from the very first list it could appear on has no list
  // to have been seen on; the trail does not record such a number at all, so
  // this falls back to its own first sighting rather than inventing a date.
  return before.length > 0 ? before[before.length - 1] : firstRecordedOn;
}

/**
 * A source value's date, held to the published lists.
 *
 * The trail records the newest list a value was seen on, not every list it
 * appeared on, so once later lists are cut off the only date left to stand
 * behind is the newest published one. The page prints "last recorded on the
 * list dated X" only where X is older than the last-checked date, so a value
 * clamped to the newest list simply says nothing about its own age rather
 * than claiming a list the reader cannot see.
 */
function publishedSource(source) {
  const published = {};
  for (const [field, recorded] of Object.entries(source ?? {})) {
    published[field] = {
      value: recorded.value,
      asOf: recorded.asOf > newest ? newest : recorded.asOf,
    };
  }
  return published;
}

const records = {};
let droppedRecords = 0;
let droppedEvents = 0;

for (const [registrationNumber, record] of Object.entries(full.records)) {
  // First recorded after the published list means the number appears only on
  // a snapshot the site does not yet reflect. It has no published history.
  if (record.firstRecordedOn > sourceListDate) {
    droppedRecords += 1;
    continue;
  }
  const events = record.events.filter((event) => event.on <= sourceListDate);
  droppedEvents += record.events.length - events.length;
  records[registrationNumber] = {
    firstRecordedOn: record.firstRecordedOn,
    lastSeenOn: lastSeenOn(record.firstRecordedOn, events),
    source: publishedSource(record.source),
    events,
  };
}

const payload = {
  generatedBy: "scripts/publish-broker-history.mjs",
  snapshots,
  lastCheckedOn: newest,
  recordCount: Object.keys(records).length,
  records,
};

const next = JSON.stringify(payload, null, 2) + "\n";
let current = null;
try {
  current = readFileSync(PUBLISHED_TRAIL, "utf8");
} catch {
  current = null;
}

console.log(
  `Published list     : ${sourceListDate} (src/lib/source.ts)\n` +
    `Trail on disk      : ${full.snapshots.length} list(s), ${full.snapshots[0]} to ` +
    `${full.snapshots[full.snapshots.length - 1]}\n` +
    `Publishing         : ${snapshots.length} list(s), ${snapshots[0]} to ${newest}\n` +
    `Records            : ${payload.recordCount} published, ${droppedRecords} held back\n` +
    `Events             : ${droppedEvents} dated after ${sourceListDate} held back`
);

if (current === next) {
  console.log("src/data/broker-history.json is already what this run would write.");
  process.exit(0);
}

if (checkOnly) {
  console.error(
    "src/data/broker-history.json is out of date. Run " +
      '"node scripts/publish-broker-history.mjs" and review the diff.'
  );
  process.exit(1);
}

writeFileSync(PUBLISHED_TRAIL, next);
console.log("Wrote src/data/broker-history.json. Review the diff before committing.");
