#!/usr/bin/env python3
"""
Writes the body of the weekly data-refresh pull request, to stdout.

Reads only data/brokers-staging.json, which the importer has just rewritten.
Everything a reviewer needs is in that file, so the body is a rendering of the
run rather than a scrape of its console output.

The job this serves never touches src/data/brokers.json. The published set is
changed by a person, reading this report and deciding; the body says so,
because that is the one thing a reader of the PR most needs to know.
"""
from __future__ import annotations

import json
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STAGING = ROOT / "data" / "brokers-staging.json"
MAX_ROWS = 25


def human(iso: str) -> str:
    try:
        parsed = date.fromisoformat(iso)
    except ValueError:
        return iso
    return f"{parsed.day} {parsed:%B} {parsed.year}"


def table(headers: list[str], rows: list[list[str]]) -> list[str]:
    if not rows:
        return ["_None._"]
    shown = rows[:MAX_ROWS]
    out = ["| " + " | ".join(headers) + " |",
           "| " + " | ".join("---" for _ in headers) + " |"]
    out += ["| " + " | ".join(str(cell).replace("|", "\\|") for cell in row) + " |"
            for row in shown]
    if len(rows) > MAX_ROWS:
        out.append("")
        out.append(f"_{len(rows) - MAX_ROWS} more; see the diff._")
    return out


def main() -> None:
    data = json.loads(STAGING.read_text())
    report = data["changeReport"]
    anomalies = data.get("sourceAnomalies", {})
    records = data["records"]
    as_on = human(data["sourceListDate"])

    new_records = [r for r in records if r["isNew"]]
    publishable = [r for r in new_records if r["publishable"]]
    blocked = [r for r in new_records if not r["publishable"]]

    lines: list[str] = []
    add = lines.append

    add(f"SEBI's stock-broker list as on **{as_on}**, read from "
        f"`src/data/sources/{data['source']}`.")
    add("")
    add("| | |")
    add("| --- | --- |")
    add(f"| Registrations in the snapshot | {data['recordCount']} |")
    add(f"| Already published | {len(records) - len(new_records)} |")
    add(f"| New to the staging table | {len(new_records)} |")
    add(f"| New and clearing the publish gate | {len(publishable)} |")
    add(f"| New but held back | {len(blocked)} |")
    add("")
    add("> **This PR changes staged data only.** `src/data/brokers.json` is the "
        "published set and is not touched here. Nothing on the site changes when "
        "this merges. Applying any of the changes below to live records is a "
        "separate, manual review.")
    add("")

    add("## No longer on SEBI's list")
    add("")
    add("Each of these is published on the site today and absent from this "
        "snapshot. Confirm against SEBI's own per-registration lookup before "
        "acting: a record missing from one fetch is more often a bad fetch than "
        "a deregistration.")
    add("")
    lines.extend(table(
        ["Registration", "Name on the site", "Slug"],
        [[r["sebiRegNo"], r["name"], f"`{r['slug']}`"] for r in report["missingFromSnapshot"]],
    ))
    add("")
    already = report.get("alreadyMarkedAbsent", [])
    if already:
        add(f"{len(already)} further record(s) are absent and already marked "
            "`not_on_sebi_list` on the site, so they are expected and are not "
            "counted against the drop-off guard: "
            + ", ".join(r["sebiRegNo"] for r in already) + ".")
        add("")

    add("## Name changes")
    add("")
    lines.extend(table(
        ["Registration", "On the site", "On SEBI's list"],
        [[r["sebiRegNo"], r["live"], r["source"]] for r in report["nameChanged"]],
    ))
    add("")

    add("## Exchange changes")
    add("")
    lines.extend(table(
        ["Registration", "On the site", "On SEBI's list"],
        [[r["sebiRegNo"], ", ".join(r["live"]) or "—", ", ".join(r["source"]) or "—"]
         for r in report["exchangesChanged"]],
    ))
    add("")

    add("## Address changes")
    add("")
    add(f"Substantive only. {len(report['cosmeticOnly'])} further record(s) differ "
        "by punctuation, spacing or an abbreviation alone and are not listed.")
    add("")
    lines.extend(table(
        ["Registration", "On the site", "On SEBI's list"],
        [[r["sebiRegNo"], r["live"], r["source"]] for r in report["addressChanged"]],
    ))
    add("")

    add("## New records clearing the publish gate")
    add("")
    add(f"{len(publishable)} of {len(new_records)} new registrations have an "
        "address and at least one real equity exchange. All are staged with "
        "`is_published: false`; none is on the site.")
    add("")
    lines.extend(table(
        ["Registration", "Name", "City", "Exchanges"],
        [[r["sebiRegNo"], r["displayTradeName"], r["city"] or "—", ", ".join(r["exchanges"])]
         for r in publishable],
    ))
    add("")
    if blocked:
        reasons: dict[str, int] = {}
        for record in blocked:
            for reason in record["publishBlockers"]:
                reasons[reason] = reasons.get(reason, 0) + 1
        add(f"<details><summary>{len(blocked)} held back</summary>")
        add("")
        lines.extend(table(["Reason", "Records"],
                           [[k, v] for k, v in sorted(reasons.items(), key=lambda kv: -kv[1])]))
        add("")
        add("</details>")
        add("")

    add("## Source anomalies")
    add("")
    any_anomaly = False

    truncated = anomalies.get("truncatedTradeNames", [])
    if truncated:
        any_anomaly = True
        add(f"**Trade name cut off in the source ({len(truncated)}).** The legal "
            "name is displayed instead.")
        add("")
        lines.extend(table(["Registration", "Trade name as supplied"],
                           [[t["sebiRegNo"], t["sourceTradeName"]] for t in truncated]))
        add("")

    for name, info in anomalies.get("nonExchangeValues", {}).items():
        any_anomaly = True
        add(f"**Non-exchange value in the exchange column: `{name}`.** {info['note']} "
            f"{info['rows']} row(s): {', '.join(info['regNos'])}. Counted, not imported "
            "as a membership.")
        add("")

    unmapped = anomalies.get("unmappedExchanges", {})
    if unmapped:
        any_anomaly = True
        add("**Exchange names with no code yet.** These count for nothing until "
            "mapped, so a record may look as though it has no exchange.")
        add("")
        lines.extend(table(["Name in the source", "Rows"],
                           [[k, v] for k, v in unmapped.items()]))
        add("")

    if anomalies.get("rowsWithNoRegistrationNumber"):
        any_anomaly = True
        add(f"**{anomalies['rowsWithNoRegistrationNumber']} row(s) carry no "
            "registration number** and were skipped.")
        add("")

    if not any_anomaly:
        add("_None._")
        add("")

    add("---")
    add("")
    add("Opened by `.github/workflows/sebi-data-refresh.yml`. The branch is "
        "rebuilt from `main` on every run, so this PR always shows the latest "
        "fetch rather than an accumulation.")

    print("\n".join(lines))


if __name__ == "__main__":
    main()
