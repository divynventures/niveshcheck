# NiveshCheck

A directory of SEBI-registered Indian stock brokers.

## Broker data: which file is the source of truth

Three files, in the order data moves through them.

| file | what it is | who writes it |
| --- | --- | --- |
| `src/data/sources/sebi-equity-brokers-<date>.<ext>` | An unmodified SEBI snapshot, named for the date SEBI states the list is current to, with its SHA-256 recorded in [the sources README](src/data/sources/README.md). Never edited. | SEBI, fetched by `scripts/import-sebi-brokers.py --fetch` |
| `data/brokers-staging.json` | **Importer output.** Every INZ registration in the newest snapshot, published or not, with review-only fields: why a record cannot be published, which address term produced its city, how it differs from the published set. | `scripts/import-sebi-brokers.py --write` |
| `src/data/brokers.json` | **The published set, and the only data the site reads.** Derived from staging by a reviewed decision to publish, never by a script. | a person, reviewing a diff |

The direction matters: staging is produced from a snapshot, and
`brokers.json` is produced from staging by someone looking at it. Nothing
writes `brokers.json` automatically, and nothing in `src/` may import the
staging table. It sits outside `src/` for that reason, and an ESLint rule
fails the build if an import appears anyway: the staging table holds
unpublished records, so importing it would either ship them to the browser or
render them as though a person had approved them.

### Running the importer

```bash
python3 scripts/import-sebi-brokers.py            # dry run against the newest snapshot
python3 scripts/import-sebi-brokers.py --fetch     # fetch the current list first
python3 scripts/import-sebi-brokers.py --write     # write the staging table
```

It writes nothing and exits non-zero when a run looks untrustworthy: exit 2 if
the snapshot does not cover every row of SEBI's list exactly once, exit 3 if
more than five published records are absent from one snapshot. Both are there
because a short fetch reads as mass deregistration.

### Checks

```bash
npm run validate:data    # the published set only
```

Among other things this fails when a stored city contradicts the record's own
address. The rule is that a broker's city is the city of its SEBI-registered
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
