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
import html as html_module
import json
import random
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE_DIR = ROOT / "src" / "data" / "sources"
LIVE_DATA = ROOT / "src" / "data" / "brokers.json"
STAGING_FILE = ROOT / "src" / "data" / "brokers-staging.json"
VOCABULARY_FILE = Path(__file__).resolve().parent / "data" / "locality-city-map.json"

# Sample size for the spot-check of locality-derived cities, and a fixed seed
# so the dry run stays reproducible.
LOCALITY_SAMPLE_SIZE = 30
LOCALITY_SAMPLE_SEED = 20261223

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

    distinct = {city_key for _, _, _, city_key, _ in spans}
    if len(distinct) > 1:
        conflicting = sorted({cities[k]["city"] for k in distinct})
        return {**blank, "conflict": conflicting}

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

def newest_snapshot() -> Path:
    snapshots = sorted(
        p for p in SOURCE_DIR.glob("sebi-equity-brokers-*")
        if p.suffix.lower() in {".xls", ".html"}
    )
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

    sheet = xlrd.open_workbook(str(path)).sheet_by_index(0)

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
    document = path.read_text(encoding="utf-8", errors="replace")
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


def read_rows(path: Path) -> list[dict]:
    return read_xls_rows(path) if path.suffix.lower() == ".xls" else read_html_rows(path)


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
    taken_slugs = set(live_slugs)

    for reg_no in sorted(records):
        record = records[reg_no]
        display_trade_name = resolve_trade_name(
            record["sourceTradeName"], record["legalName"]
        )
        location = derive_city(record["address"], cities, matchers)
        pin = PIN_PATTERN.search(record["address"] or "")
        exchanges = sorted(record["exchanges"])
        live = live_by_reg.get(reg_no)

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
            # Live records keep their published state; new records wait.
            "is_published": bool(live),
            "isNew": live is None,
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
    return re.sub(r"[^A-Z0-9]+", " ", (value or "").upper()).strip()


def change_report(records: dict, live: list[dict]) -> dict:
    """Differences against the live directory. Nothing here is auto-applied."""
    report = {"missingFromSnapshot": [], "nameChanged": [], "addressChanged": [],
              "exchangesChanged": [], "cosmeticOnly": []}
    site_codes = {"NSE", "BSE", "MSEI"}

    for broker in live:
        reg_no = broker["sebiRegNo"]
        record = records.get(reg_no)
        if record is None:
            report["missingFromSnapshot"].append(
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
    args = parser.parse_args()

    snapshot = args.source or newest_snapshot()
    if not snapshot.exists():
        sys.exit(f"snapshot not found: {snapshot}")
    list_date = source_list_date(snapshot)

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
    }
    STAGING_FILE.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n")
    print()
    print(f"Wrote {STAGING_FILE.relative_to(ROOT)} ({len(staged)} records)")


if __name__ == "__main__":
    main()
