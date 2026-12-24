/**
 * Fails when a rendered page has lost a space at an interpolation boundary.
 *
 * JSX strips the leading whitespace of a text node that spans more than one
 * line, so `{count} unique records\n  reconciled against ...` renders as
 * "372unique". The defect is invisible in the source, which reads correctly,
 * and invisible in a diff. It is only visible in the output, which is where
 * this looks.
 *
 * React marks the seam between an interpolated value and adjacent text with an
 * empty comment. A seam with a word character hard against it on both sides is
 * a missing space; anything else -- punctuation, a real space, a tag -- is
 * left alone. Run after a build, over what the build actually produced.
 */
import { globSync, readFileSync } from "node:fs";

const SEAM = "<!-- -->";
const pages = globSync("**/*.html", { cwd: ".next/server/app" });

if (pages.length === 0) {
  console.error("No prerendered pages found. Run next build first.");
  process.exit(1);
}

const isWord = (c) => /[\p{L}\p{N}]/u.test(c);
const findings = new Map();

for (const page of pages) {
  const raw = readFileSync(`.next/server/app/${page}`, "utf8");
  // Keep the seam, drop the tags, so text either side of it sits together.
  const text = raw.replaceAll(SEAM, "\u0000").replace(/<[^>]+>/g, "");

  for (let i = text.indexOf("\u0000"); i !== -1; i = text.indexOf("\u0000", i + 1)) {
    const before = text[i - 1];
    const after = text[i + 1];
    if (!before || !after || !isWord(before) || !isWord(after)) continue;

    const context =
      text.slice(Math.max(0, i - 50), i).replaceAll("\u0000", "") +
      " ⟨missing space⟩ " +
      text.slice(i + 1, i + 50).replaceAll("\u0000", "");
    if (!findings.has(context)) findings.set(context, new Set());
    findings.get(context).add(page);
  }
}

if (findings.size > 0) {
  console.error(`Rendered spacing check failed with ${findings.size} issue(s):`);
  for (const [context, where] of findings) {
    const pageList = [...where].sort();
    console.error(`- ...${context.trim()}...`);
    console.error(
      `    on ${pageList.length} page(s): ${pageList.slice(0, 3).join(", ")}` +
        (pageList.length > 3 ? ", ..." : "")
    );
    console.error(`    add {" "} after the interpolation in the component that renders this`);
  }
  process.exit(1);
}

console.log(`Rendered spacing check passed: ${pages.length} pages, no lost spaces.`);
