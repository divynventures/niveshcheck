# SEBI source snapshots

## `sebi-equity-brokers-2026-07-24.xls`

- **Source:** SEBI, “Registered Stock Brokers in equity segment as on Jul 24, 2026”
- **Imported unchanged:** 4 August 2026
- **SHA-256:** `f7af563cf1e596d2247f22f2462d1636cb0c4c29c3bac5ed6cb2fd93df18082b`
- **Rows:** 4,971 broker/exchange rows
- **Local-directory coverage:** all 375 registration numbers matched the snapshot

The workbook is an equity-segment snapshot. It is authoritative for the listed legal name, trade name, registered/correspondence contact details, validity, and equity-exchange memberships as of its stated date. It does **not** establish F&O, currency, commodity, broker-type, active-client, or editorial-description data.

## Reconciliation rules

1. The live SEBI registration lookup remains the newer source for the registration-number review date and legal-name corrections made after the snapshot date.
2. Consumer-facing brand names may differ from SEBI trade-name values. The directory retains those brands only when the legal entity and registration number are source-backed.
3. Snapshot addresses that differ materially from the current directory require a separate address review; they are not bulk-overwritten.
4. Two missing equity-exchange memberships identified by the snapshot were added: Aryaman Capital and Afco Investments now include NSE as well as BSE.
5. A city label may normalise a clearly identified locality in the official address where the workbook's city column is blank. For Batches 3 and 4, Mumbai labels are limited to records with a reviewed Mumbai locality such as Fort, Nariman Point, Andheri, Bandra, Parel, or Dalal Street; the original address remains visible on every profile.
6. All 350 matched records show a validity end date of `Perpetual` in this snapshot. This should not be treated as a substitute for a current SEBI lookup.

## `sebi-equity-brokers-2026-08-21.xls`

- **Source:** SEBI, “Registered Stock Brokers in equity segment as on Aug 21, 2026”
- **Imported unchanged:** 22 August 2026
- **SHA-256:** `62646666bfddb2fd526745992027a595e96c1fa5fbc877c8dc5b26d9aa5ddd5e`
- **Rows:** 4,989 broker/exchange rows
- **Local-directory coverage:** all 350 registration numbers matched the snapshot

This later equity-segment snapshot is the source for the directory's 21 August 2026 review date. It is used for the recorded legal name, trade name, address, and equity-exchange memberships. Clearing-corporation entries appearing in the workbook are not shown as equity-exchange memberships on NiveshCheck.

## `sebi-equity-brokers-2026-12-22.html.gz`

- **Source:** SEBI, “Registered Stock Brokers in equity segment”, the list view at
  `https://www.sebi.gov.in/sebiweb/other/OtherAction.do?doRecognisedFpi=yes&intmId=30`,
  which states “Registered intermediaries as on date Dec 22, 2026”
- **Retrieved:** 23 December 2026
- **SHA-256, as stored (gzipped):** `c41f1f2fe1c6a46f05091cb86cbdad7b505174c737e0c618bfcae9ba350958b0`
- **SHA-256, uncompressed:** `ab91b29b75179e3bc8bf427af12670da3d4b56d1f9d63a37b41a7267755bfd46`
- **Rows:** 5,029 broker/exchange rows — 2,739 registration numbers (1,476 INZ, 1,263 INB)

### Why this one is HTML and not `.xls`

SEBI no longer offers an Excel export for this list; the page has no download
control, and no export parameter produces one. The list is served only by its
own AJAX view, `POST /sebiweb/ajax/other/getintmfpiinfo.jsp`, 25 records a page.
This file is the concatenated response of all 202 pages, retrieved in order and
saved unchanged. Every row number from 1 to 5,029 is present exactly once, with
no gaps and no overlapping pages.

The HTML view carries fewer columns than the earlier workbooks. It gives name,
trade name, registration number, e-mail, telephone, fax, address, validity and
exchange name — but no contact person and no correspondence address. None of
the missing columns is used by the directory.

Nor could they be. The workbooks print both headings, but Contact Person,
Correspondence Address and the City, State, Pincode and Country columns are
empty in every one of the 4,989 rows of the August 2026 workbook and every one
of the 4,971 rows of the July 2026 workbook. The HTML view therefore loses no
data at all against the workbooks: every field either format supplies for an
equity-segment registration is name, trade name, registration number, e-mail,
telephone, fax, address, validity and exchange name. Nothing in the directory
needs a workbook as a fallback for a field the list view omits, because there
is no such field.

`scripts/import-sebi-brokers.py` reads either format and is the only thing that
parses these files.

### Why these are stored gzipped

One list is about 5.9 MB of HTML and every week's is kept, because the record
history is built from them. Stored raw that would add roughly 300 MB a year to
the repository to carry about 12 MB of content. Gzipped, each is about 230 kB.

The importer reads `.html.gz` and `.html` alike, so nothing else needs to know.
Compression is written with no timestamp in the gzip header, which keeps a
snapshot's checksum a function of its contents alone; otherwise the same
snapshot would hash differently on every run and a recorded hash would say
nothing. Both checksums are recorded: the stored file, and the HTML inside it,
so a file can be checked either before or after decompressing.

The two 2026 `.xls` workbooks are left uncompressed. They are frozen historical
sources rather than part of the weekly series, so they do not grow, and the
hashes already published for them stay valid.

## `sebi-equity-brokers-2026-12-23.html.gz`

- **Source:** SEBI, “Registered Stock Brokers in equity segment”, the list view at
  `https://www.sebi.gov.in/sebiweb/other/OtherAction.do?doRecognisedFpi=yes&intmId=30`,
  which states “Registered intermediaries as on date Dec 23, 2026”
- **Retrieved:** 24 December 2026, by `.github/workflows/sebi-data-refresh.yml`
- **SHA-256, as stored (gzipped):** `1749e44e103e5cce2ac981aa3de2684e254c6c6868a6c87da45f18f4e27cf4b2`
- **SHA-256, uncompressed:** `dc36a41914bcf286ea09ff6b8096da8afb3d9e56257b8e9fdc52c5b1ac9a9220`
- **Rows:** 5,033 broker/exchange rows — 2,739 registration numbers (1,476 INZ, 1,263 INB)
- **Coverage:** every row present exactly once

Retrieved and recorded automatically. The parsing notes under the 22 December 2026 snapshot apply to this file too.
