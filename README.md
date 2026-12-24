# NiveshCheck

A directory of SEBI-registered Indian stock brokers.

## State of the project

Where things stand, for anyone (or any session) picking this up cold.

### What the site is

A directory of SEBI-registered Indian stock brokers at
`https://www.niveshcheck.in`. It reports what SEBI's published equity-segment
list says, and nothing else: no ratings, no recommendations, no claim about a
broker's current status. Next.js App Router, deployed on Vercel, every page
statically generated.

### How data moves

```
SEBI's list view  ──fetch──>  src/data/sources/sebi-equity-brokers-<date>.html.gz
                                        │
                        import-sebi-brokers.py --write
                                        ├──────────────────> data/broker-history.json
                                        ↓                    what each list said, and when
                              data/brokers-staging.json      every INZ registration,
                                        │                    published or not
                            a person reviewing a diff        ├─ publish-broker-history.mjs
                                        ↓                    ↓
                              src/data/brokers.json          src/data/broker-history.json
                                 what the site publishes     the trail up to the published list
```

The arrows only go one way, and neither arrow into `src/data/` is automated.
Nothing inside `src/data/` is written by a job: a script may propose the bytes,
but a person reviews the diff and commits it. The two files in `data/` run ahead
of the site on purpose — they cover registrations and snapshots nobody has
reviewed yet — and each has a published counterpart in `src/data/`. See the next
section for what each file is.

Today: **375** published records (372 listed, 3 carrying a status), reviewed
against SEBI's **22 December 2026** list. **1,476** staged, of which **904** new
records clear the publish gate and none has been released. Publishing happens in
waves, by hand.

### Publish gate

A staged record may be published when it has an INZ registration number, a
recorded address, and at least one real equity exchange. Clearing-corporation
rows do not count as an exchange. INB numbers are the pre-2017 segment-wise
regime and are never imported.

### Statuses

A published record can carry a status, which takes it out of every listing and
count while keeping its page alive, because the URL is indexed:

| status | means | page |
| --- | --- | --- |
| *(none)* | on SEBI's list, listed normally | indexable |
| `not_on_sebi_list` | the registration number is no longer on SEBI's list | kept, **indexable**, shows a dated notice and reads in the past tense |
| `no_equity_exchange` | on the list, but SEBI records no equity exchange | kept, **noindex** |

`not_on_sebi_list` never says "cancelled". We know the number is absent from a
list; we do not know why.

### Scripts

| script | does |
| --- | --- |
| `scripts/import-sebi-brokers.py` | fetches SEBI's list, parses `.xls`/`.html`/`.html.gz`, writes the staging table and a change report, and folds the snapshot into `data/broker-history.json` (`--rebuild-history` rebuilds the trail from every snapshot) |
| `scripts/publish-broker-history.mjs` | copies the record trail from `data/` into `src/data/`, cut off at `sourceListDate`; the trail's half of the reviewed step that publishes `brokers.json`. `--check` reports without writing |
| `scripts/record-snapshot.py` | appends a snapshot's date, row count and both checksums to the sources README |
| `scripts/render-refresh-pr.py` | renders the weekly pull-request body from the staging file |
| `scripts/validate-broker-data.mjs` | validates the published set (`npm run validate:data`, and `prebuild`) |
| `scripts/check-rendered-spacing.mjs` | after a build, finds spaces JSX dropped at interpolation seams (`postbuild`) |
| `scripts/lib/locality.mjs` | resolves a city from an address, for the validator |
| `scripts/data/locality-city-map.json` | the city/locality vocabulary, shared by the Python and Node resolvers |

The city resolver exists twice, in Python for the importer and in JavaScript for
the validator, because the importer must be Python to read `.xls` and the
validator is a plain Node script. The vocabulary — the part that changes — is
shared, and the two were checked to agree on all 1,476 staged records.

### The weekly job

`.github/workflows/sebi-data-refresh.yml`. Mondays at 06:00 IST, and on demand
from the Actions tab. It fetches the current list, rewrites the staging table, folds the snapshot
into the record trail, records the snapshot, and opens or updates **one** pull
request. It may change `data/` and `src/data/sources/` and nothing else — nothing
the site reads. It never commits to `main`, never approves and never merges.
`main` requires a pull request.

### Guards

Each of these exists because of something that actually went wrong, or would
have:

- **Coverage (exit 2).** SEBI's pages each state the slice they hold; those
  slices must tile 1..N exactly once. A short fetch would otherwise read as mass
  deregistration.
- **Drop-off (exit 3).** If more than five published records are absent from one
  snapshot, the report prints and nothing is written. Records already marked
  `not_on_sebi_list` are expected to be absent and do not count, or the budget
  would shrink permanently.
- **Path guard.** The job fails if anything outside `data/` and
  `src/data/sources/` moved.
- **City contradiction.** The build fails when a stored city contradicts the
  locality resolution of the record's own address. A city is the city of the
  SEBI-registered address, which is printed on the page.
- **Redirect shadowing.** Redirects are matched before filesystem routes, so the
  build fails if a `/city/<slug>` redirect has listings behind it.
- **Reserved and redirected slugs.** A record may not take the slug `page`, or
  any slug that redirects elsewhere.
- **Rendered spacing.** JSX silently drops the leading space of a text node
  spanning several lines; this reads the built HTML instead of the source.
- **Record-trail coverage.** Every published registration number must appear
  in `src/data/broker-history.json`, because every broker page prints a record
  history. A record published without rebuilding the trail fails the build
  rather than rendering a history with nothing in it.
- **A trail that runs ahead of the published list.** The build fails if the
  published trail holds an event dated after `sourceListDate` — a change no
  reader could look up on the list the site cites. The broker page holds its
  own dates to that list as well, so even a trail copied in by hand cannot put
  a future date on a page.
- **Snapshot checksums.** Snapshots are stored gzipped with no timestamp in the
  header, so a snapshot's hash is a function of its bytes, and both the stored
  and uncompressed hashes are recorded.

### Routing notes

Pagination is path-based (`/brokers/page/2`), 50 a page, page 1 at the bare
path, `?page=` gone. City pages need five listed records to be indexed; thinner
ones render `noindex`. `/best/<city>` is retired and redirects everything,
including cities we have never heard of, so nothing under it 404s. Unknown
`/city/<slug>` still 404s. Renamed brokers keep their old slug alive with a 308.

---

## Broker data: which file is the source of truth

Five files, in the order data moves through them.

| file | what it is | who writes it |
| --- | --- | --- |
| `src/data/sources/sebi-equity-brokers-<date>.<ext>` | An unmodified SEBI snapshot, named for the date SEBI states the list is current to, with its SHA-256 recorded in [the sources README](src/data/sources/README.md). Never edited. | SEBI, fetched by `scripts/import-sebi-brokers.py --fetch` |
| `data/brokers-staging.json` | **Importer output.** Every INZ registration in the newest snapshot, published or not, with review-only fields: why a record cannot be published, which address term produced its city, how it differs from the published set. | `scripts/import-sebi-brokers.py --write` |
| `src/data/brokers.json` | **The published set: which records the site carries, and what it says about them.** Derived from staging by a reviewed decision to publish, never by a script. | a person, reviewing a diff |
| `data/broker-history.json` | **The full record trail.** For every INZ registration in every snapshot, keyed by registration number: when it was first and last seen, the e-mail, telephone and validity date each list carried with the date of that list, and the changes between one list and the next. Runs ahead of the site, because the weekly job appends each new snapshot to it. Derivable from the snapshots at any time, and rebuilt by `--rebuild-history` if it is ever in doubt. | `scripts/import-sebi-brokers.py --write` |
| `src/data/broker-history.json` | **The published trail**: the same file cut off at `sourceListDate`, which is what the broker pages read. Holds nothing dated after the list the site says it reflects. | a person, reviewing a diff, running `scripts/publish-broker-history.mjs` |

The direction matters: both files in `data/` are produced from the snapshots,
and both files in `src/data/` are produced from them by someone looking at a
diff. No job writes anything the site reads. Nothing in `src/` may import
either file in `data/`; they sit outside `src/` for that reason, and an ESLint
rule fails the build if such an import appears anyway. The staging table holds
unpublished records, and the full trail holds snapshots nobody has reviewed, so
importing either would ship them to the browser or render them as though a
person had approved them.

### Running the importer

```bash
python3 scripts/import-sebi-brokers.py            # dry run against the newest snapshot
python3 scripts/import-sebi-brokers.py --fetch     # fetch the current list first
python3 scripts/import-sebi-brokers.py --write     # write the staging table and the trail
python3 scripts/import-sebi-brokers.py --rebuild-history   # rebuild the trail and stop
```

A `--write` run folds the snapshot it read onto `data/broker-history.json`,
reading only that snapshot and the one before it, and does nothing at all if
that list is already in the trail. Folding one list on gives the same file as
rebuilding from every snapshot, so a weekly run never drifts from what the
sources say.

### Publishing the record trail

The importer never touches what the site reads. Once `sourceListDate` in
`src/lib/source.ts` names the list being published:

```bash
node scripts/publish-broker-history.mjs --check   # is the published trail current?
node scripts/publish-broker-history.mjs           # write it, then read the diff
```

It copies `data/broker-history.json` into `src/data/broker-history.json` with
everything dated after `sourceListDate` cut off: later events, later snapshots,
and registrations first recorded on a list the site does not yet reflect. It
writes that one file, and twice over the same inputs it writes the same bytes.

It writes nothing and exits non-zero when a run looks untrustworthy: exit 2 if
the snapshot does not cover every row of SEBI's list exactly once, exit 3 if
more than five published records are absent from one snapshot. Both are there
because a short fetch reads as mass deregistration.

### Checks

```bash
npm run validate:data    # the published set only
```

Among other things this fails when a stored city contradicts the record's own
address, when a published record is missing from the record trail, and when the
published trail holds an event dated after `sourceListDate`. The rule on cities
is that a broker's city is the city of its SEBI-registered
address, and that address is printed on the page, so a mismatch is something a
reader can see.

---

This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
