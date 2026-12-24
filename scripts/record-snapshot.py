#!/usr/bin/env python3
"""
Records a snapshot in src/data/sources/README.md.

That README is the register of what the directory is built from: for each
snapshot, the date SEBI states it is current to, how many rows it holds, and
its checksum. The register only means something if it is kept up to date, and
a weekly job that adds a snapshot without recording it would quietly hollow it
out. So the job runs this, and the entry lands in the same pull request as the
file it describes.

Re-running on a snapshot already recorded changes nothing, so a re-run of the
job is safe.

    python3 scripts/record-snapshot.py src/data/sources/sebi-equity-brokers-2026-12-24.html.gz
"""
from __future__ import annotations

import datetime
import hashlib
import importlib.util
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
README = ROOT / "src" / "data" / "sources" / "README.md"


def importer():
    """The importer module, so this reads a snapshot exactly as it does."""
    spec = importlib.util.spec_from_file_location(
        "sebi_importer", ROOT / "scripts" / "import-sebi-brokers.py"
    )
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def human(iso: str) -> str:
    day = datetime.date.fromisoformat(iso)
    return f"{day.day} {day:%B} {day.year}"


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit("usage: record-snapshot.py <snapshot path>")
    snapshot = Path(sys.argv[1])
    if not snapshot.exists():
        sys.exit(f"no such snapshot: {snapshot}")

    imp = importer()
    text = README.read_text()

    if f"## `{snapshot.name}`" in text:
        print(f"{snapshot.name} is already recorded; leaving the README alone.")
        return

    list_date = imp.source_list_date(snapshot)
    document = imp.read_document(snapshot)
    rows = imp.read_rows(snapshot)
    coverage = imp.verify_coverage(snapshot)

    reg_nos = {row["regNo"] for row in rows if row.get("regNo")}
    inz = {r for r in reg_nos if r.startswith("INZ")}
    inb = {r for r in reg_nos if r.startswith("INB")}

    stored_hash = hashlib.sha256(snapshot.read_bytes()).hexdigest()
    plain_hash = hashlib.sha256(document.encode("utf-8")).hexdigest()
    as_on = datetime.date.fromisoformat(list_date)

    entry = [
        "",
        f"## `{snapshot.name}`",
        "",
        "- **Source:** SEBI, “Registered Stock Brokers in equity segment”, the list view at",
        "  `https://www.sebi.gov.in/sebiweb/other/OtherAction.do?doRecognisedFpi=yes&intmId=30`,",
        f"  which states “Registered intermediaries as on date {as_on:%b} {as_on.day}, {as_on.year}”",
        f"- **Retrieved:** {human(datetime.date.today().isoformat())}, "
        "by `.github/workflows/sebi-data-refresh.yml`",
    ]
    if snapshot.name.endswith(".gz"):
        entry += [
            f"- **SHA-256, as stored (gzipped):** `{stored_hash}`",
            f"- **SHA-256, uncompressed:** `{plain_hash}`",
        ]
    else:
        entry.append(f"- **SHA-256:** `{stored_hash}`")
    entry += [
        f"- **Rows:** {len(rows):,} broker/exchange rows — {len(reg_nos):,} registration "
        f"numbers ({len(inz):,} INZ, {len(inb):,} INB)",
        f"- **Coverage:** {coverage['reason']}",
        "",
        "Retrieved and recorded automatically. The parsing notes under the "
        "22 December 2026 snapshot apply to this file too.",
    ]

    README.write_text(text.rstrip("\n") + "\n" + "\n".join(entry) + "\n")
    print(f"Recorded {snapshot.name} in {README.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
