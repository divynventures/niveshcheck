/**
 * Formats all-caps official source text for display without changing stored
 * source data.
 *
 * Acronyms are decided by an explicit allowlist, not by word length. The
 * previous length heuristic preserved any all-caps word of 1-4 letters, which
 * both shouted real words ("AXIS", "DHAN", "AND") and title-cased genuine
 * acronyms of five letters or more ("ICICI" -> "Icici").
 */

/** Rendered upper case: brand and institutional acronyms, and initialisms. */
const keepUpper = new Set([
  // DAM Capital Advisors, from the December 2026 renames.
  "DAM",
  // Brand and institutional acronyms
  "ICICI", "HDFC", "IIFL", "SBI", "SBICAP", "SMC", "BNP", "HSBC", "ITI", "AUM", "LLP", "JM",
  "IDBI", "PNB", "UTI", "JSW", "KJMC", "DBS", "BOB", "GEPL", "LKP", "VCK", "ASE", "MSEI",
  "NSE", "BSE", "IFSC", "BOFA", "CLSA", "IDFC", "CIMB", "UAE", "NDA", "HRTI", "ICAP", "IMC",
  "SPFL", "KIFS", "NHBT", "AFCO", "LGT", "VLS",
  // Initialisms in registered entity names
  "A", "ARJ", "HEM", "ANS", "QI", "ACK", "AFN", "AKD", "AMU", "IL", "INA",
  "ISF", "ISJ", "ISK", "ISS",
]);

/**
 * Rendered in title case even though the source shouts them: ordinary words,
 * personal names and entity suffixes.
 */
const forceTitleCase = new Set([
  "LTD", "PVT", "LIMITED", "PRIVATE", "AND", "OR", "THE", "OF", "FOR",
  "ONE", "TECH", "INDIA", "HOME", "LIM", "CO", "SER",
  "JADE", "BABA", "ARYA", "AXIS", "BLUE", "DHAN", "JUMP", "PURE", "PACE", "APEX", "DEEP",
  "DEAL", "BANK", "DEBT", "FOUR", "ACME", "ARCH", "WISE", "SHAH", "SHRI", "ARUN", "SON",
  "VORA", "AMIT", "AMOL", "AJAY", "VAID", "ASIT", "ENAM", "DAS", "ADI", "STAR", "GOLD",
  "EDGE", "CARE", "TRUE", "WELL", "RISE", "MAX", "WAY", "FORT", "SKY", "ZEN",
]);

/** Lower-cased when they appear anywhere but the first word. */
/**
 * Brands whose own spelling has an internal capital. SEBI stores names in
 * upper case, so the capital cannot be recovered from the source; without an
 * entry here "INCRED" title-cases to "Incred".
 */
const brandSpellings = new Map<string, string>([
  ["INCRED", "InCred"],
]);

const lowerCaseConnectors = new Set(["and", "or", "of", "the", "for", "to", "in"]);

/** Abbreviations whose trailing period is part of the abbreviation. */
const keepTrailingPeriod = new Set([
  "LTD", "PVT", "CO", "NO", "JR", "SR", "MR", "MRS", "DR", "PTE", "INC", "NA", "MFG",
]);

/** Matches initials such as "D.P." or "N.A." */
const initialsPattern = /^(?:[A-Z]\.){2,}[A-Z]?\.?$/;

function titleCase(value: string): string {
  return value
    .toLowerCase()
    .replace(
      /(^|[\s\-/.()&])([a-z])/g,
      (_, separator: string, letter: string) => `${separator}${letter.toUpperCase()}`
    );
}

function formatWord(word: string, isFirstWord: boolean): string {
  const letters = word.replace(/[^A-Za-z&]/g, "");
  if (!letters) return word;

  // Leave mixed-case brand spellings (ProStocks, mStock) exactly as stored.
  if (letters !== letters.toUpperCase()) return word;

  const bare = letters.toUpperCase();

  if (initialsPattern.test(word)) return word;

  const brand = brandSpellings.get(bare);
  if (brand) return word.replace(/[A-Za-z]+/, brand);

  if (keepUpper.has(bare)) return word.toUpperCase();

  if (forceTitleCase.has(bare)) {
    if (!isFirstWord && lowerCaseConnectors.has(bare.toLowerCase())) return word.toLowerCase();
    return titleCase(word);
  }

  // Short all-caps runs with no vowel are acronyms rather than words.
  if (bare.length <= 5 && !/[AEIOU]/.test(bare)) return word.toUpperCase();

  return titleCase(word);
}

/** Drops stray trailing punctuation, keeping it for real abbreviations. */
function trimTrailingPunctuation(name: string): string {
  return name
    .replace(/\.+$/, (_match, offset: number) => {
      const previousWord = name
        .slice(0, offset)
        .split(/[\s(]/)
        .pop();
      const bare = (previousWord ?? "").replace(/[^A-Za-z]/g, "").toUpperCase();
      return keepTrailingPeriod.has(bare) ? "." : "";
    })
    .replace(/[,;:\-]+$/, "")
    .trim();
}

export function formatBrokerName(name: string): string {
  const formatted = name
    .split(/(\s+)/)
    .map((token, index) => (/^\s+$/.test(token) ? " " : formatWord(token, index === 0)))
    .join("")
    .replace(/\s+/g, " ")
    // "(INDIA)" lower-cases to "(india)" unless the opening bracket counts as a separator.
    .replace(/\(\s*([A-Za-z])/g, (_match, letter: string) => `(${letter.toUpperCase()}`)
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")");

  return trimTrailingPunctuation(formatted);
}

/**
 * SEBI's own Trade Name column is cut off at 50 characters in some rows,
 * leaving a value like "... PRIVATE L" while the Name column carries the
 * whole legal name. Where the trade name is a strict prefix of the legal name
 * and long enough to look cut off, the legal name is displayed instead.
 *
 * The length floor matters: plenty of records have a genuinely shorter trade
 * name that happens to be a prefix of the legal name ("Upstox" for "Upstox
 * Securities Private Limited"), and those must keep the short brand.
 */
export const truncatedTradeNameLength = 50;

export function resolveTradeName(tradeName: string, legalName: string): string {
  if (!tradeName) return legalName;
  if (!legalName || tradeName.length < truncatedTradeNameLength) return tradeName;
  if (tradeName.length >= legalName.length) return tradeName;

  return legalName.toUpperCase().startsWith(tradeName.toUpperCase()) ? legalName : tradeName;
}

/**
 * Shortens entity suffixes for the page <title> only, where the registration
 * number competes for a tight character budget. The H1, meta description and
 * structured data keep the full legal name.
 */
export function abbreviateLegalSuffixes(name: string): string {
  return name
    .replace(/\bLimited Liability Partnership\b/gi, "LLP")
    .replace(/\bPrivate Limited\b/gi, "Pvt Ltd")
    .replace(/\bLimited\b/gi, "Ltd");
}
