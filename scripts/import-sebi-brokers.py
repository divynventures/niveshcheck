#!/usr/bin/env python3
"""
Builds the staging table of SEBI-registered equity-segment stock brokers.

Reads the newest snapshot in src/data/sources/, maps every field the snapshot
offers onto one record per SEBI registration number, and writes
src/data/brokers-staging.json.

Non-interactive and deterministic: the same input always yields byte-identical
output, so a scheduled job can run it, commit the result, and let the diff
speak for itself.

    python3 scripts/import-sebi-brokers.py            # dry run, writes nothing
    python3 scripts/import-sebi-brokers.py --write     # writes the staging file

Scope decisions this script encodes:
  - INZ registrations only. INB rows are the pre-2017 segment-wise regime and
    carry no contact data at all; they are counted, not imported.
  - A record may be published only with a recorded address and at least one
    real equity-exchange membership. Clearing-corporation rows are not
    exchange memberships.
  - New records arrive unpublished. Records already live keep is_published.
  - City is derived from the address free text, because SEBI's City, State and
    Pincode columns are empty in every row. The vocabulary lives in
    scripts/data/locality-city-map.json. No confident match leaves city null,
    which never blocks publishing.
  - Nothing about an existing record is overwritten. Differences against the
    live directory are reported for review.

Snapshot formats:
  .xls   the legacy workbook SEBI used to supply, read with xlrd.
  .html  the saved response of SEBI's own list view, which is the only
         machine-readable form the site offers today. It carries fewer columns
         than the workbook: no contact person, fax or correspondence address.
"""

from __future__ import annotations

import argparse
import gzip
import html as html_module
import json
import random
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE_DIR = ROOT / "src" / "data" / "sources"
LIVE_DATA = ROOT / "src" / "data" / "brokers.json"
# Deliberately outside src/: the staging table is the importer's working
# output, not application data, and nothing the app builds may import it.
STAGING_FILE = ROOT / "data" / "brokers-staging.json"
VOCABULARY_FILE = Path(__file__).resolve().parent / "data" / "locality-city-map.json"
REDIRECTS_FILE = ROOT / "src" / "lib" / "broker-redirects.ts"
# The full record trail: what every snapshot said about every registration
# number, and when. Deliberately outside src/ alongside the staging table,
# because it runs ahead of the published list — it covers snapshots that no
# one has reviewed yet. scripts/publish-broker-history.mjs copies the reviewed
# part of it into src/data/broker-history.json, which is what the pages read.
HISTORY_FILE = ROOT / "data" / "broker-history.json"

# Sample size for the spot-check of locality-derived cities, and a fixed seed
# so the dry run stays reproducible.
LOCALITY_SAMPLE_SIZE = 30
LOCALITY_SAMPLE_SEED = 20261223

# How many live records may leave SEBI's list in one run before the result is
# treated as suspect. A handful of surrenders a quarter is ordinary; a sudden
# cliff is far more likely to be a bad fetch or a changed page than thirty
# brokers deregistering at once, and acting on it would wreck the directory.
MAX_LIVE_DROPOFF = 5

# SEBI serves this list only through its own pagination, 25 records a page.
SEBI_LIST_URL = (
    "https://www.sebi.gov.in/sebiweb/other/OtherAction.do?doRecognisedFpi=yes&intmId=30"
)
SEBI_AJAX_URL = "https://www.sebi.gov.in/sebiweb/ajax/other/getintmfpiinfo.jsp"
SEBI_PAGE_SIZE = 25

# Identifies the client and where to complain, with no personal detail in it.
USER_AGENT = "niveshcheck-data-sync/1.0 (+https://www.niveshcheck.in)"

# One request every POLITE_DELAY seconds, and a few patient retries. SEBI is a
# public regulator's site serving a file we fetch once a week; there is no
# reason to lean on it.
POLITE_DELAY = 1.5
FETCH_ATTEMPTS = 4
BACKOFF_BASE = 3.0

HEADER_ROW = 2
XLS_COL = {
    "name": 0, "regNo": 1, "contactPerson": 2, "address": 3, "email": 4,
    "telephone": 5, "fax": 6, "city": 7, "state": 8, "pincode": 9,
    "corrAddress": 10, "corrEmail": 11, "corrTelephone": 12, "corrFax": 13,
    "corrCity": 14, "corrState": 15, "corrPincode": 16,
    "validityFrom": 17, "validityTo": 18, "country": 19,
    "exchange": 20, "tradeName": 21,
}

HTML_LABELS = {
    "Name": "name", "Trade Name": "tradeName", "Registration No.": "regNo",
    "E-mail": "email", "Telephone": "telephone", "Address": "address",
    "Exchange Name": "exchange", "Contact Person": "contactPerson",
    "Fax": "fax", "Fax No.": "fax", "Validity": "validity",
}

ROW_FIELDS = (
    "name", "regNo", "contactPerson", "address", "email", "telephone", "fax",
    "corrAddress", "validityFrom", "validityTo", "exchange", "tradeName",
)

# Exchange names in the snapshot mapped to the codes the directory uses.
EXCHANGE_CODES = {
    "NATIONAL STOCK EXCHANGE OF INDIA LIMITED": "NSE",
    "BOMBAY STOCK EXCHANGE LIMITED": "BSE",
    "METROPOLITAN STOCK EXCHANGE": "MSEI",
    "CALCUTTA STOCK EXCHANGE": "CSE",
    "INDIA INTERNATIONAL EXCHANGE (IFSC) LIMITED": "INDIA INX",
    "NSE IFSC LIMITED": "NSE IFSC",
    "NATIONAL COMMODITY & DERIVATIVES EXCHANGE LTD.": "NCDEX",
    "CAPITAL STOCK EXCHANGE OF KERALA LTD.": "CSEK",
}

# Clearing corporations are not exchange memberships and never satisfy the gate.
CLEARING_CORPORATIONS = {
    "INDIAN CLEARING CORPORATION LIMITED(ICCL)": "ICCL",
    "NSE CLEARING LIMITED": "NSE CLEARING",
    "METROPOLITAN CLEARING CORPORATION": "MCCIL",
}

# Values SEBI lists in the exchange column that are not exchanges at all.
# Recorded as anomalies rather than mapped or silently dropped.
KNOWN_SOURCE_ANOMALIES = {
    "GREENLAKE ASIA HOLDINGS II PTE. LIMITED.":
        "Not an exchange or clearing corporation; appears to be a SEBI data-entry error.",
}

PIN_PATTERN = re.compile(r"\b(\d{6})\b")
TRUNCATED_TRADE_NAME_LENGTH = 50

HTML_PAIR_PATTERN = re.compile(
    r"<div class='title'><span>(.*?)</span></div>\s*"
    r"<div class='value[^']*'><span>(.*?)</span></div>",
    re.S,
)
TAG_PATTERN = re.compile(r"<[^>]+>")


# ---------------------------------------------------------------- vocabulary

def load_vocabulary() -> tuple[dict, dict]:
    """Loads the city and locality vocabulary and checks it is self-consistent."""
    data = json.loads(VOCABULARY_FILE.read_text())
    cities, localities = data["cities"], data["localities"]

    unknown = sorted({c for c in localities.values() if c not in cities})
    if unknown:
        sys.exit(f"locality map points at cities that are not defined: {unknown}")
    overlap = sorted(set(localities) & set(cities))
    if overlap:
        sys.exit(f"keys appear as both a city and a locality: {overlap}")

    return cities, localities


def build_matchers(cities: dict, localities: dict) -> list[tuple[str, str, re.Pattern]]:
    """One whole-word matcher per vocabulary term, longest term first."""
    terms = [(term, term, "city") for term in cities]
    terms += [(term, city, "locality") for term, city in localities.items()]
    terms.sort(key=lambda t: -len(t[0]))
    return [
        (term, city_key, kind, re.compile(rf"(?<![A-Z]){re.escape(term)}(?![A-Z])"))
        for term, city_key, kind in terms
    ]


def derive_city(address: str, cities: dict, matchers: list) -> dict:
    """
    Reads a city out of an address.

    Terms are matched whole-word. Where one match sits inside a longer one the
    longer wins, so "NAVI MUMBAI" is never read as "MUMBAI". Where two matches
    that do not overlap point at different cities the address is treated as
    ambiguous and the city is left null, rather than picking a winner.
    """
    blank = {"city": None, "state": None, "matchedTerm": None,
             "matchKind": None, "conflict": None}
    if not address:
        return blank

    haystack = address.upper()
    spans: list[tuple[int, int, str, str, str]] = []
    for term, city_key, kind, pattern in matchers:
        for found in pattern.finditer(haystack):
            start, end = found.span()
            # Skip anything contained in a longer term already matched.
            if any(s <= start and end <= e for s, e, _, _, _ in spans):
                continue
            spans.append((start, end, term, city_key, kind))

    if not spans:
        return blank

    # Compare the cities the terms resolve to, not the terms themselves:
    # "NEW DELHI" and "DELHI" are different vocabulary keys for one city.
    distinct = {cities[city_key]["city"] for _, _, _, city_key, _ in spans}
    if len(distinct) > 1:
        return {**blank, "conflict": sorted(distinct)}

    spans.sort(key=lambda s: s[0])
    _, _, term, city_key, kind = spans[0]
    return {
        "city": cities[city_key]["city"],
        "state": cities[city_key]["state"],
        "matchedTerm": term,
        "matchKind": kind,
        "conflict": None,
    }


# ------------------------------------------------------------------ snapshot

def snapshot_format(path: Path) -> str:
    """
    A snapshot's real format, ignoring any compression suffix, so that
    sebi-equity-brokers-2026-12-23.html.gz reads as an HTML snapshot.
    """
    name = path.name.lower()
    if name.endswith(".gz"):
        name = name[: -len(".gz")]
    return Path(name).suffix


def snapshot_bytes(path: Path) -> bytes:
    """
    A snapshot's bytes exactly as SEBI served them, un-gzipping if stored so.

    Deliberately bytes, and deliberately not read_text: text mode translates
    CRLF to LF, and SEBI's HTML is full of CRLF. Decoding and re-encoding would
    rewrite roughly 1.2 kB of every snapshot, so a stored copy would no longer
    be the thing that was downloaded and its recorded checksum would never
    match the original.
    """
    raw = path.read_bytes()
    return gzip.decompress(raw) if path.name.lower().endswith(".gz") else raw


def read_document(path: Path) -> str:
    """A snapshot decoded for parsing. Storage is handled in bytes."""
    return snapshot_bytes(path).decode("utf-8", errors="replace")


def write_gzip(path: Path, data: bytes) -> None:
    """
    Writes bytes gzipped, with no timestamp in the header.

    gzip records the time of compression by default, which would give the same
    snapshot a different checksum on every run and make a recorded hash say
    nothing about the content. mtime=0 keeps the file a function of its bytes.
    """
    with gzip.GzipFile(filename=str(path), mode="wb", compresslevel=9, mtime=0) as handle:
        handle.write(data)


def snapshot_series() -> list[Path]:
    """Every snapshot in sources/, oldest list date first."""
    return sorted(
        (p for p in SOURCE_DIR.glob("sebi-equity-brokers-*")
         if snapshot_format(p) in {".xls", ".html"}),
        key=lambda p: (source_list_date(p), p.name),
    )


def newest_snapshot() -> Path:
    snapshots = snapshot_series()
    if not snapshots:
        sys.exit(f"no snapshot found in {SOURCE_DIR}")
    return snapshots[-1]


def source_list_date(path: Path) -> str:
    match = re.search(r"(\d{4}-\d{2}-\d{2})", path.name)
    if not match:
        sys.exit(f"cannot read a source date from {path.name}")
    return match.group(1)


def blank_row() -> dict:
    return {field: "" for field in ROW_FIELDS}


def read_xls_rows(path: Path) -> list[dict]:
    try:
        import xlrd
    except ImportError:
        sys.exit("reading a .xls snapshot needs xlrd: pip install 'xlrd==1.2.0'")

    book = (xlrd.open_workbook(file_contents=snapshot_bytes(path))
            if path.name.lower().endswith(".gz")
            else xlrd.open_workbook(str(path)))
    sheet = book.sheet_by_index(0)

    def cell(row: int, col: int) -> str:
        value = sheet.cell_value(row, col)
        if isinstance(value, float):
            return str(int(value)) if value == int(value) else str(value)
        return str(value).strip()

    rows = []
    for index in range(HEADER_ROW + 1, sheet.nrows):
        row = blank_row()
        for field in ROW_FIELDS:
            if field in XLS_COL:
                row[field] = cell(index, XLS_COL[field])
        rows.append(row)
    return rows


def clean_html_value(raw: str) -> str:
    """SEBI entity-escapes e-mail addresses, so unescape before trimming."""
    return html_module.unescape(TAG_PATTERN.sub("", raw)).strip()


def read_html_rows(path: Path) -> list[dict]:
    """
    Parses SEBI's own list view. Each record is a run of label/value pairs that
    begins at the "Name" label, so a repeat of that label starts a new record.
    """
    document = read_document(path)
    rows: list[dict] = []
    current: dict | None = None
    unknown_labels: set[str] = set()

    for raw_label, raw_value in HTML_PAIR_PATTERN.findall(document):
        label = clean_html_value(raw_label)
        value = clean_html_value(raw_value)

        if label == "Name":
            if current is not None:
                rows.append(current)
            current = blank_row()
        if current is None:
            continue

        field = HTML_LABELS.get(label)
        if field is None:
            unknown_labels.add(label)
            continue

        if field == "validity":
            # "Apr 09, 2026 - Perpetual"
            parts = [part.strip() for part in value.split("-", 1)]
            current["validityFrom"] = parts[0] if parts else ""
            current["validityTo"] = parts[1] if len(parts) > 1 else ""
        else:
            current[field] = value

    if current is not None:
        rows.append(current)
    if unknown_labels:
        print(f"note: unmapped labels in snapshot: {sorted(unknown_labels)}",
              file=sys.stderr)
    return rows


COVERAGE_PATTERN = re.compile(r"(\d+) to (\d+) of (\d+) records")
AS_ON_PATTERN = re.compile(r"as on date ([A-Z][a-z]{2} \d{1,2}, \d{4})")


def http_post(url: str, data: dict, cookie: str | None) -> tuple[str, str | None]:
    """One POST with the identifying User-Agent, returning body and any cookie."""
    request = urllib.request.Request(
        url,
        data=urllib.parse.urlencode(data).encode(),
        headers={
            "User-Agent": USER_AGENT,
            "X-Requested-With": "XMLHttpRequest",
            "Referer": SEBI_LIST_URL,
            **({"Cookie": cookie} if cookie else {}),
        },
    )
    with urllib.request.urlopen(request, timeout=90) as response:
        body = response.read().decode("utf-8", errors="replace")
        set_cookie = response.headers.get("Set-Cookie")
    return body, (set_cookie.split(";", 1)[0] if set_cookie else None)


def with_retries(describe: str, call):
    """Retries a request a few times, backing off, before giving up."""
    last: Exception | None = None
    for attempt in range(1, FETCH_ATTEMPTS + 1):
        try:
            return call()
        except (urllib.error.URLError, TimeoutError, OSError) as error:
            last = error
            if attempt == FETCH_ATTEMPTS:
                break
            pause = BACKOFF_BASE * (2 ** (attempt - 1))
            print(f"  {describe}: {error} — retrying in {pause:.0f}s "
                  f"({attempt}/{FETCH_ATTEMPTS - 1})", file=sys.stderr)
            time.sleep(pause)
    raise SystemExit(f"{describe} failed after {FETCH_ATTEMPTS} attempts: {last}")


def fetch_snapshot() -> Path:
    """
    Downloads SEBI's current list and saves it under its stated "as on" date.

    SEBI offers no export for this list, so it is assembled from the pages of
    its own view, one request at a time with a pause between them. The saved
    file keeps every page's stated record range, which is what lets
    verify_html_coverage audit it afterwards.
    """
    first_request = urllib.request.Request(SEBI_LIST_URL, headers={"User-Agent": USER_AGENT})

    def open_list():
        with urllib.request.urlopen(first_request, timeout=90) as response:
            set_cookie = response.headers.get("Set-Cookie")
            return response.read().decode("utf-8", errors="replace"), (
                set_cookie.split(";", 1)[0] if set_cookie else None
            )

    landing, cookie = with_retries("opening the list page", open_list)

    as_on = AS_ON_PATTERN.search(landing)
    if not as_on:
        raise SystemExit("cannot read SEBI's \"as on\" date from the list page")
    stated = as_on.group(1)
    try:
        from datetime import datetime
        list_date = datetime.strptime(stated, "%b %d, %Y").date().isoformat()
    except ValueError:
        raise SystemExit(f"cannot parse SEBI's stated date: {stated!r}")

    def page_params(index: int) -> dict:
        return {
            "nextValue": "1", "next": "n", "intmId": "30", "contPer": "", "name": "",
            "regNo": "", "email": "", "location": "", "exchange": "", "affiliate": "",
            "alp": "", "language": "2", "model": "", "esgCategory": "",
            "doDirect": str(index), "intmIds": "",
        }

    print(f"Fetching SEBI's list as on {stated} ({list_date})")
    first_page, _ = with_retries(
        "page 1", lambda: http_post(SEBI_AJAX_URL, page_params(0), cookie)
    )
    found = COVERAGE_PATTERN.search(first_page)
    if not found:
        raise SystemExit("the first page states no record range; the page has changed")
    total = int(found.group(3))
    pages = -(-total // SEBI_PAGE_SIZE)
    print(f"  {total} records across {pages} pages, "
          f"{POLITE_DELAY}s between requests")

    bodies = [first_page]
    for index in range(1, pages):
        time.sleep(POLITE_DELAY)
        body, _ = with_retries(
            f"page {index + 1}", lambda i=index: http_post(SEBI_AJAX_URL, page_params(i), cookie)
        )
        bodies.append(body)
        if (index + 1) % 25 == 0 or index + 1 == pages:
            print(f"  {index + 1}/{pages}")

    # Stored gzipped: one list is ~6 MB of HTML and every week's is kept, so
    # raw would add ~300 MB a year to the repository for ~12 MB of content.
    target = SOURCE_DIR / f"sebi-equity-brokers-{list_date}.html.gz"
    write_gzip(target, "".join(bodies).encode("utf-8"))
    print(f"  saved {target.relative_to(ROOT)}")

    audit = verify_html_coverage(target)
    print(f"  coverage: {audit['reason']}")
    if not audit["ok"]:
        raise SystemExit("refusing to keep an incomplete snapshot; delete it and retry")
    return target


def verify_html_coverage(path: Path) -> dict:
    """
    Checks that a saved list covers every row exactly once.

    Each of SEBI's pages states the slice it holds, so a snapshot assembled
    from them can be audited without trusting the fetch: the stated slices must
    tile 1..N with no gap and no overlap. A snapshot that fails this is short
    of records, and importing it would read missing rows as deregistrations.
    """
    document = read_document(path)
    # Each page prints its range twice, above and below the records, so
    # identical ranges collapse. A page that wrongly repeated another page's
    # records still shows up, as the range it should have held goes missing.
    slices = sorted({
        (int(a), int(b), int(total))
        for a, b, total in COVERAGE_PATTERN.findall(document)
    })
    if not slices:
        return {"ok": False, "reason": "no page states a record range", "total": None}

    totals = {total for _, _, total in slices}
    if len(totals) > 1:
        return {"ok": False, "reason": f"pages disagree on the total: {sorted(totals)}",
                "total": None}

    total = totals.pop()
    seen: dict[int, int] = {}
    for start, end, _ in slices:
        for row in range(start, end + 1):
            seen[row] = seen.get(row, 0) + 1

    missing = sorted(set(range(1, total + 1)) - set(seen))
    duplicated = sorted(row for row, count in seen.items() if count > 1)
    if missing or duplicated:
        return {
            "ok": False,
            "reason": (f"{len(missing)} row(s) missing, {len(duplicated)} duplicated"),
            "total": total, "missing": missing[:10], "duplicated": duplicated[:10],
        }
    return {"ok": True, "reason": "every row present exactly once", "total": total,
            "pages": len(slices)}


def verify_coverage(path: Path) -> dict:
    if snapshot_format(path) == ".html":
        return verify_html_coverage(path)
    # A workbook is one sheet read start to finish; there is nothing to tile.
    return {"ok": True, "reason": "workbook read whole; no pagination to verify",
            "total": None}


def read_rows(path: Path) -> list[dict]:
    return read_xls_rows(path) if snapshot_format(path) == ".xls" else read_html_rows(path)


# -------------------------------------------------------------------- history

MONTH_NAMES = {
    "Jan": 1, "Feb": 2, "Mar": 3, "Apr": 4, "May": 5, "Jun": 6,
    "Jul": 7, "Aug": 8, "Sep": 9, "Oct": 10, "Nov": 11, "Dec": 12,
}
SOURCE_DATE_PATTERN = re.compile(r"^([A-Z][a-z]{2}) (\d{1,2}), (\d{4})$")

# Fields whose value and source date the trail carries forward, because the
# page prints them and a reader is entitled to know which list they came from.
HISTORY_SOURCE_FIELDS = ("email", "phone", "validFrom", "validTo")


def iso_date(value: str) -> str | None:
    """SEBI writes dates as "Mar 11, 2016"; the trail stores 2016-03-11."""
    match = SOURCE_DATE_PATTERN.match((value or "").strip())
    if not match:
        return None
    month = MONTH_NAMES.get(match.group(1))
    if not month:
        return None
    return f"{int(match.group(3)):04d}-{month:02d}-{int(match.group(2)):02d}"


def validity_end(value: str) -> str | None:
    """A validity end date, or None where the list says the registration runs on."""
    cleaned = (value or "").strip()
    return None if cleaned.lower() in {"", "perpetual"} else cleaned


def snapshot_records(path: Path) -> dict[str, dict]:
    """
    One snapshot reduced to the fields the trail compares, by registration
    number. Reads the snapshot through the same parser the staging table uses,
    so the two can never disagree about what a snapshot said.
    """
    records, _ = aggregate(read_rows(path), source_list_date(path))
    reduced = {}
    for reg_no, record in records.items():
        reduced[reg_no] = {
            "legalName": record["legalName"],
            "address": record["address"],
            "email": record["email"] or None,
            "phone": record["phone"] or None,
            "validFrom": iso_date(record["validityFrom"]),
            # Every record in every list so far reads "Perpetual", so storing
            # it would add a constant column to 1,500 records and say nothing.
            # A real end date, which would matter, is kept.
            "validTo": validity_end(record["validityTo"]),
            "exchanges": sorted(record["exchanges"]),
        }
    return reduced


def changes_between(before: dict | None, after: dict | None, list_date: str) -> list[dict]:
    """
    What one snapshot says that the one before it did not, for a single
    registration number.

    Differences in spacing, casing or the spelling of an entity suffix are not
    events: the comparison is the same normalisation the change report uses, so
    the trail records only what a reader would call a change.
    """
    if after is None:
        # Absent from this snapshot. Why is not knowable from the list, so the
        # event says only that the number was not found on it.
        return [] if before is None else [{"on": list_date, "type": "absent_from_list"}]
    if before is None:
        return []

    events: list[dict] = []
    if comparable(before["legalName"]) != comparable(after["legalName"]):
        events.append({
            "on": list_date, "type": "name_changed",
            "from": before["legalName"], "to": after["legalName"],
        })
    if (before["address"] or "") and (after["address"] or "") and \
            comparable(before["address"]) != comparable(after["address"]):
        events.append({"on": list_date, "type": "address_changed"})
    for exchange in sorted(set(after["exchanges"]) - set(before["exchanges"])):
        events.append({"on": list_date, "type": "exchange_added", "exchange": exchange})
    for exchange in sorted(set(before["exchanges"]) - set(after["exchanges"])):
        events.append({"on": list_date, "type": "exchange_removed", "exchange": exchange})
    return events


def blank_entry(list_date: str) -> dict:
    return {"firstRecordedOn": list_date, "lastSeenOn": list_date,
            "source": {}, "events": []}


def apply_snapshot(records: dict[str, dict], previous: dict[str, dict] | None,
                   current: dict[str, dict], list_date: str) -> None:
    """Folds one snapshot into the trail, in place."""
    for reg_no in sorted(set(current) | set(previous or {})):
        before = (previous or {}).get(reg_no)
        after = current.get(reg_no)
        entry = records.get(reg_no)

        if after is not None and entry is None:
            entry = records[reg_no] = blank_entry(list_date)
        if entry is None:
            continue

        if after is not None:
            # Only the first list after an absence records the return. Asking
            # whether the number has ever been absent would record one on every
            # list thereafter, because that stays true forever; what matters is
            # whether it is absent now, which is what the latest of the two
            # presence events says.
            latest_presence = next(
                (event["type"] for event in reversed(entry["events"])
                 if event["type"] in {"absent_from_list", "returned_to_list"}),
                None,
            )
            if entry["lastSeenOn"] < list_date and latest_presence == "absent_from_list":
                entry["events"].append({"on": list_date, "type": "returned_to_list"})
            entry["lastSeenOn"] = list_date
            # A field's value is the newest one the lists carry, and it keeps
            # the date of the list that carried it: SEBI drops a contact field
            # from a record now and then, and the last recorded value is more
            # use than a blank as long as the page says when it was recorded.
            for field in HISTORY_SOURCE_FIELDS:
                if after[field]:
                    entry["source"][field] = {"value": after[field], "asOf": list_date}

        entry["events"].extend(changes_between(before, after, list_date))


def build_history(snapshots: list[Path]) -> dict:
    """The whole trail, rebuilt from every snapshot on disk."""
    records: dict[str, dict] = {}
    previous: dict[str, dict] | None = None
    dates: list[str] = []

    for snapshot in snapshots:
        list_date = source_list_date(snapshot)
        print(f"  reading {snapshot.name}")
        current = snapshot_records(snapshot)
        apply_snapshot(records, previous, current, list_date)
        previous = current
        dates.append(list_date)

    return history_payload(records, dates)


def history_payload(records: dict, dates: list[str]) -> dict:
    return {
        "generatedBy": "scripts/import-sebi-brokers.py",
        # Every list the trail has been folded through, oldest first. A record
        # absent from one of these was looked for and not found, which is why
        # "last checked" is a property of the trail and not of a record.
        "snapshots": dates,
        "lastCheckedOn": dates[-1] if dates else None,
        "recordCount": len(records),
        "records": {
            reg_no: {
                "firstRecordedOn": entry["firstRecordedOn"],
                "lastSeenOn": entry["lastSeenOn"],
                "source": {
                    field: entry["source"][field]
                    for field in HISTORY_SOURCE_FIELDS if field in entry["source"]
                },
                "events": entry["events"],
            }
            for reg_no, entry in sorted(records.items())
        },
    }


def extend_history(snapshot: Path) -> dict:
    """
    Folds one newly imported snapshot onto the stored trail.

    Only this snapshot and the one before it are read, so a weekly run costs
    two parses however many snapshots have accumulated. Re-running against a
    list already in the trail changes nothing, which is what lets the scheduled
    job run twice on the same day without inventing events.
    """
    list_date = source_list_date(snapshot)
    if not HISTORY_FILE.exists():
        print("  no stored trail yet; rebuilding from every snapshot")
        return build_history(snapshot_series())

    stored = json.loads(HISTORY_FILE.read_text())
    dates = list(stored["snapshots"])
    if list_date in dates:
        print(f"  {list_date} is already in the trail; nothing to add")
        return stored
    if dates and list_date < dates[-1]:
        sys.exit(f"refusing to fold {list_date} in behind {dates[-1]}: "
                 "rebuild the trail instead")

    series = snapshot_series()
    position = [p.name for p in series].index(snapshot.name)
    previous = snapshot_records(series[position - 1]) if position else None

    records = {
        reg_no: {**entry, "source": dict(entry["source"]), "events": list(entry["events"])}
        for reg_no, entry in stored["records"].items()
    }
    apply_snapshot(records, previous, snapshot_records(snapshot), list_date)
    return history_payload(records, dates + [list_date])


def write_history(payload: dict) -> None:
    HISTORY_FILE.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n")


def summarise_history(payload: dict) -> None:
    counts: dict[str, int] = {}
    for entry in payload["records"].values():
        for event in entry["events"]:
            counts[event["type"]] = counts.get(event["type"], 0) + 1
    print(f"Record trail       : {payload['recordCount']} registrations across "
          f"{len(payload['snapshots'])} lists "
          f"({payload['snapshots'][0]} to {payload['snapshots'][-1]})")
    if counts:
        for event_type, count in sorted(counts.items(), key=lambda kv: -kv[1]):
            print(f"  {event_type:<20} {count}")
    else:
        print("  no changes recorded between the lists held")


# -------------------------------------------------------------------- naming

def resolve_trade_name(trade_name: str, legal_name: str) -> str:
    """Mirrors resolveTradeName in src/lib/format-broker-name.ts."""
    if not trade_name:
        return legal_name
    if not legal_name or len(trade_name) < TRUNCATED_TRADE_NAME_LENGTH:
        return trade_name
    if len(trade_name) >= len(legal_name):
        return trade_name
    return legal_name if legal_name.upper().startswith(trade_name.upper()) else trade_name


def reserved_slugs() -> set[str]:
    """
    Slugs a new record must not take: the pagination segment, and every slug
    that now redirects elsewhere. Taking one would put a page behind a
    redirect, where nothing could reach it.
    """
    reserved = {"page"}
    if REDIRECTS_FILE.exists():
        source = REDIRECTS_FILE.read_text()
        reserved.update(re.findall(r'^\s*from: "([^"]+)",$', source, re.M))
    return reserved


def slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return re.sub(r"-{2,}", "-", slug)


# ----------------------------------------------------------------- assembly

def aggregate(rows: list[dict], list_date: str) -> tuple[dict, dict]:
    """One record per registration number; also returns parse-level tallies."""
    records: dict[str, dict] = {}
    tally = {"rows": len(rows), "inb": set(), "noRegNo": 0,
             "unmappedExchanges": {}, "anomalies": {}}

    for row in rows:
        reg_no = row["regNo"].strip()
        if not reg_no:
            tally["noRegNo"] += 1
            continue
        if not reg_no.startswith("INZ"):
            tally["inb"].add(reg_no)
            continue

        record = records.setdefault(reg_no, {
            "sebiRegNo": reg_no, "legalName": "", "sourceTradeName": "",
            "address": "", "email": "", "phone": "", "fax": "",
            "correspondenceAddress": "", "contactPerson": "",
            "validityFrom": "", "validityTo": "",
            "exchanges": set(), "clearingCorporations": set(),
            "unmappedExchanges": set(), "anomalousExchanges": set(),
            "sourceListDate": list_date,
        })

        # A record repeats across its exchange rows with the contact columns
        # blank on all but one, so take the first value seen for each field.
        for key, field in (
            ("name", "legalName"), ("tradeName", "sourceTradeName"),
            ("address", "address"), ("email", "email"), ("telephone", "phone"),
            ("fax", "fax"), ("corrAddress", "correspondenceAddress"),
            ("contactPerson", "contactPerson"),
            ("validityFrom", "validityFrom"), ("validityTo", "validityTo"),
        ):
            if row[key] and not record[field]:
                record[field] = row[key]

        exchange = row["exchange"].strip()
        if not exchange:
            continue
        key = exchange.upper()
        if key in EXCHANGE_CODES:
            record["exchanges"].add(EXCHANGE_CODES[key])
        elif key in CLEARING_CORPORATIONS:
            record["clearingCorporations"].add(CLEARING_CORPORATIONS[key])
        elif key in KNOWN_SOURCE_ANOMALIES:
            record["anomalousExchanges"].add(exchange)
            tally["anomalies"].setdefault(exchange, {"rows": 0, "regNos": set()})
            tally["anomalies"][exchange]["rows"] += 1
            tally["anomalies"][exchange]["regNos"].add(reg_no)
        else:
            record["unmappedExchanges"].add(exchange)
            tally["unmappedExchanges"][exchange] = (
                tally["unmappedExchanges"].get(exchange, 0) + 1
            )

    return records, tally


def finalise(records: dict, live_by_reg: dict, live_slugs: set,
             cities: dict, matchers: list) -> list[dict]:
    """Applies derivation and the publish gate; returns records sorted by regno."""
    output = []
    taken_slugs = set(live_slugs) | reserved_slugs()

    for reg_no in sorted(records):
        record = records[reg_no]
        display_trade_name = resolve_trade_name(
            record["sourceTradeName"], record["legalName"]
        )
        location = derive_city(record["address"], cities, matchers)
        pin = PIN_PATTERN.search(record["address"] or "")
        exchanges = sorted(record["exchanges"])
        live = live_by_reg.get(reg_no)
        live_status = live.get("status") if live else None

        blockers = []
        if not record["address"]:
            blockers.append("no recorded address")
        if not exchanges:
            blockers.append(
                "clearing-corporation rows only"
                if record["clearingCorporations"] else "no equity exchange recorded"
            )
        publishable = not blockers

        if live:
            slug = live["slug"]
        else:
            # Derived from the display name, so a truncated trade name never
            # becomes a truncated URL.
            base = slugify(display_trade_name) or slugify(record["legalName"]) or reg_no.lower()
            slug = base
            suffix = 2
            while slug in taken_slugs:
                slug = f"{base}-{suffix}"
                suffix += 1
            taken_slugs.add(slug)

        output.append({
            "sebiRegNo": reg_no,
            "slug": slug,
            "legalName": record["legalName"],
            "sourceTradeName": record["sourceTradeName"],
            "displayTradeName": display_trade_name,
            "tradeNameWasTruncated": display_trade_name != record["sourceTradeName"],
            "address": record["address"] or None,
            "correspondenceAddress": record["correspondenceAddress"] or None,
            "contactPerson": record["contactPerson"] or None,
            "email": record["email"] or None,
            "phone": record["phone"] or None,
            "fax": record["fax"] or None,
            # City and state are read out of the address text, never from the
            # source: its City/State/Pincode columns are empty in every row.
            "city": location["city"],
            "state": location["state"],
            "cityMatchedTerm": location["matchedTerm"],
            "cityMatchKind": location["matchKind"],
            "cityConflict": location["conflict"],
            "postalCode": pin.group(1) if pin else None,
            "validityFrom": record["validityFrom"] or None,
            "validityTo": record["validityTo"] or None,
            "exchanges": exchanges,
            "clearingCorporations": sorted(record["clearingCorporations"]),
            "unmappedExchanges": sorted(record["unmappedExchanges"]),
            "anomalousExchanges": sorted(record["anomalousExchanges"]),
            "sourceListDate": record["sourceListDate"],
            "publishable": publishable,
            "publishBlockers": blockers,
            # Mirrors what the site actually shows: a live record that has
            # since gained a status has left the listings, so it is not
            # published either. New records wait.
            "is_published": bool(live) and not live.get("status"),
            "isNew": live is None,
            "liveStatus": live_status,
        })
    return output


def comparable(value: str) -> str:
    """
    Normalises text for change detection.

    Live records are hand-tidied copies of the source: casing corrected, runs of
    spaces collapsed, commas added. Comparing raw strings reports all of that as
    a change every run and buries anything real, so differences are judged on
    letters and digits alone.
    """
    folded = re.sub(r"[^A-Z0-9]+", " ", (value or "").upper()).strip()
    # SEBI writes the same entity suffix either way from one list to the next,
    # so fold the abbreviations together. Note this folds the spelling only:
    # a record that drops PRIVATE altogether still reads as a change, because
    # going from private limited to limited is a real change of legal form.
    for long, short in (("LIMITED", "LTD"), ("PRIVATE", "PVT"),
                        ("LIMITED LIABILITY PARTNERSHIP", "LLP")):
        folded = re.sub(rf"\b{long}\b", short, folded)
    return folded


def change_report(records: dict, live: list[dict]) -> dict:
    """Differences against the live directory. Nothing here is auto-applied."""
    report = {"missingFromSnapshot": [], "alreadyMarkedAbsent": [], "nameChanged": [],
              "addressChanged": [], "exchangesChanged": [], "cosmeticOnly": []}
    site_codes = {"NSE", "BSE", "MSEI"}

    for broker in live:
        reg_no = broker["sebiRegNo"]
        record = records.get(reg_no)
        if record is None:
            # A record already carrying not_on_sebi_list is absent because we
            # recorded it as absent. Reporting it again every week would bury
            # the real news, and counting it against the drop-off guard would
            # shrink that budget permanently as more are confirmed gone.
            bucket = ("alreadyMarkedAbsent"
                      if broker.get("status") == "not_on_sebi_list"
                      else "missingFromSnapshot")
            report[bucket].append(
                {"sebiRegNo": reg_no, "slug": broker["slug"], "name": broker["name"]}
            )
            continue

        if comparable(record["legalName"]) != comparable(broker["name"]):
            report["nameChanged"].append({
                "sebiRegNo": reg_no, "slug": broker["slug"],
                "live": broker["name"], "source": record["legalName"],
            })

        source_address = record["address"] or ""
        live_address = broker.get("address", "")
        if source_address:
            if comparable(source_address) != comparable(live_address):
                report["addressChanged"].append({
                    "sebiRegNo": reg_no, "slug": broker["slug"],
                    "live": live_address, "source": source_address,
                })
            elif source_address.strip() != live_address.strip():
                report["cosmeticOnly"].append(
                    {"sebiRegNo": reg_no, "slug": broker["slug"], "field": "address"}
                )

        source_exchanges = {e for e in record["exchanges"] if e in site_codes}
        live_exchanges = {e for e in broker.get("exchanges", []) if e in site_codes}
        if source_exchanges != live_exchanges:
            report["exchangesChanged"].append({
                "sebiRegNo": reg_no, "slug": broker["slug"],
                "live": sorted(live_exchanges), "source": sorted(source_exchanges),
                "added": sorted(source_exchanges - live_exchanges),
                "removed": sorted(live_exchanges - source_exchanges),
            })

    return report


# -------------------------------------------------------------------- report

def print_report(snapshot: Path, list_date: str, staged: list[dict],
                 tally: dict, report: dict) -> None:
    new_records = [r for r in staged if r["isNew"]]
    publishable_new = [r for r in new_records if r["publishable"]]

    print(f"Source            : {snapshot.name}")
    print(f"Source list date  : {list_date}")
    print(f"Rows read         : {tally['rows']}")
    print()
    print(f"INB skipped       : {len(tally['inb'])} registration numbers (legacy regime)")
    print(f"INZ records       : {len(staged)}")
    print(f"  already live    : {len(staged) - len(new_records)}")
    print(f"  new             : {len(new_records)}")
    print()
    print("Publish gate (address AND at least one real equity exchange)")
    print(f"  new & publishable   : {len(publishable_new)}")
    print(f"  new & held back     : {len(new_records) - len(publishable_new)}")
    blockers: dict[str, int] = {}
    for record in new_records:
        for blocker in record["publishBlockers"]:
            blockers[blocker] = blockers.get(blocker, 0) + 1
    for blocker, count in sorted(blockers.items(), key=lambda kv: -kv[1]):
        print(f"      {blocker}: {count}")

    print()
    print("City derived from address")
    by_city_name = [r for r in staged if r["cityMatchKind"] == "city"]
    by_locality = [r for r in staged if r["cityMatchKind"] == "locality"]
    conflicts = [r for r in staged if r["cityConflict"]]
    resolved = len(by_city_name) + len(by_locality)
    print(f"  resolved            : {resolved} of {len(staged)}")
    print(f"    by city name      : {len(by_city_name)}")
    print(f"    by locality       : {len(by_locality)}")
    print(f"  left null           : {len(staged) - resolved}")
    print(f"    of which ambiguous: {len(conflicts)} (two cities matched; not guessed)")
    print(f"  postal code found   : {sum(1 for r in staged if r['postalCode'])}")

    print()
    print("Change report vs the live directory (nothing auto-applied)")
    print(f"  missing from snapshot : {len(report['missingFromSnapshot'])}")
    print(f"  legal name differs    : {len(report['nameChanged'])}")
    print(f"  address differs       : {len(report['addressChanged'])}")
    print(f"  exchanges differ      : {len(report['exchangesChanged'])}")
    print(f"  (cosmetic only, ignored: {len(report['cosmeticOnly'])} "
          f"— spacing or casing, same address)")

    print()
    print(f"Locality-derived city spot check ({LOCALITY_SAMPLE_SIZE} sampled "
          f"at random, seed {LOCALITY_SAMPLE_SEED})")
    sample = sorted(by_locality, key=lambda r: r["sebiRegNo"])
    picked = random.Random(LOCALITY_SAMPLE_SEED).sample(
        sample, min(LOCALITY_SAMPLE_SIZE, len(sample))
    )
    for record in sorted(picked, key=lambda r: (r["city"] or "", r["sebiRegNo"])):
        address = re.sub(r"\s+", " ", record["address"] or "")[:72]
        print(f"  {record['city']:<12} ← {record['cityMatchedTerm']:<22} {address}")

    truncated = [r for r in staged if r["tradeNameWasTruncated"]]
    anomalies = tally["anomalies"]
    print()
    print("Source anomalies")
    print(f"  trade name cut off at {TRUNCATED_TRADE_NAME_LENGTH} chars, "
          f"legal name used: {len(truncated)}")
    for record in truncated[:10]:
        print(f"      {record['sebiRegNo']}  {record['sourceTradeName']}")
    if anomalies:
        for name, info in sorted(anomalies.items()):
            print(f"  exchange column holds a non-exchange: \"{name}\"")
            print(f"      {KNOWN_SOURCE_ANOMALIES[name]}")
            print(f"      rows: {info['rows']}  registrations: "
                  f"{', '.join(sorted(info['regNos']))}")
    if tally["unmappedExchanges"]:
        print("  exchange names with no code yet (they count for nothing):")
        for name, count in sorted(tally["unmappedExchanges"].items(), key=lambda kv: -kv[1]):
            print(f"      {count:>4}  {name}")
    if tally["noRegNo"]:
        print(f"  rows with no registration number: {tally['noRegNo']}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true",
                        help="write the staging file; omit for a dry run")
    parser.add_argument("--source", type=Path, default=None,
                        help="snapshot to read; defaults to the newest in sources/")
    parser.add_argument("--fetch", action="store_true",
                        help="download SEBI's current list first and read that")
    parser.add_argument("--rebuild-history", action="store_true",
                        help="rebuild the record trail from every snapshot and exit")
    args = parser.parse_args()

    if args.rebuild_history:
        print("Rebuilding the record trail from every snapshot in sources/")
        payload = build_history(snapshot_series())
        summarise_history(payload)
        write_history(payload)
        print(f"Wrote {HISTORY_FILE.relative_to(ROOT)}")
        return

    snapshot = fetch_snapshot() if args.fetch else (args.source or newest_snapshot())
    if not snapshot.exists():
        sys.exit(f"snapshot not found: {snapshot}")
    list_date = source_list_date(snapshot)

    # Guard one: a snapshot missing rows would read as mass deregistration.
    coverage = verify_coverage(snapshot)
    print(f"Coverage check    : {coverage['reason']}")
    if not coverage["ok"]:
        print()
        print("Refusing to go on: the snapshot does not cover every row exactly once.")
        for key in ("missing", "duplicated"):
            if coverage.get(key):
                print(f"  {key}: {coverage[key]}")
        print("Re-fetch the list before importing.")
        raise SystemExit(2)

    cities, localities = load_vocabulary()
    matchers = build_matchers(cities, localities)

    rows = read_rows(snapshot)
    live = json.loads(LIVE_DATA.read_text())
    live_by_reg = {broker["sebiRegNo"]: broker for broker in live}
    live_slugs = {broker["slug"] for broker in live}

    records, tally = aggregate(rows, list_date)
    staged = finalise(records, live_by_reg, live_slugs, cities, matchers)
    report = change_report(records, live)

    print_report(snapshot, list_date, staged, tally, report)

    # Guard two: a cliff of departures is far more likely to be a bad fetch
    # than a real event, so the report still prints but nothing is written.
    dropoff = len(report["missingFromSnapshot"])
    if dropoff > MAX_LIVE_DROPOFF:
        print()
        print(f"Refusing to write: {dropoff} live records are absent from this snapshot, "
              f"more than the {MAX_LIVE_DROPOFF} allowed in one run.")
        print("The report above stands; check the source before applying any of it.")
        raise SystemExit(3)

    if not args.write:
        print()
        print("Dry run: nothing written. Re-run with --write to create")
        print(f"  {STAGING_FILE.relative_to(ROOT)}")
        return

    payload = {
        "source": snapshot.name,
        "sourceListDate": list_date,
        "generatedBy": "scripts/import-sebi-brokers.py",
        "recordCount": len(staged),
        "records": staged,
        "changeReport": report,
        # Carried into the file, not just printed, so a review of this run can
        # be assembled from the file alone -- which is what the weekly job does
        # to write its pull request.
        "sourceAnomalies": {
            "truncatedTradeNames": [
                {"sebiRegNo": record["sebiRegNo"],
                 "sourceTradeName": record["sourceTradeName"]}
                for record in staged if record["tradeNameWasTruncated"]
            ],
            "nonExchangeValues": {
                name: {
                    "note": KNOWN_SOURCE_ANOMALIES[name],
                    "rows": info["rows"],
                    "regNos": sorted(info["regNos"]),
                }
                for name, info in sorted(tally["anomalies"].items())
            },
            "unmappedExchanges": dict(
                sorted(tally["unmappedExchanges"].items(), key=lambda kv: -kv[1])
            ),
            "rowsWithNoRegistrationNumber": tally["noRegNo"],
        },
    }
    STAGING_FILE.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n")
    print()
    print(f"Wrote {STAGING_FILE.relative_to(ROOT)} ({len(staged)} records)")

    # The trail is appended to in the same run that accepts the snapshot, so a
    # list can never be imported without the pages recording that it was read.
    print()
    print("Record trail")
    history = extend_history(snapshot)
    write_history(history)
    summarise_history(history)
    print(f"Wrote {HISTORY_FILE.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
