/**
 * Broker slugs that have moved, and where they now live.
 *
 * A slug is derived from the display name, so correcting a name can change the
 * URL. The old path is kept here and redirected permanently rather than left to
 * 404, since Search Console has the old URL indexed.
 */
export type BrokerSlugRedirect = { from: string; to: string };

export const brokerSlugRedirects: BrokerSlugRedirect[] = [
  {
    // SEBI's Trade Name column cut the name off at 50 characters, so the slug
    // was built from "... PRIVATE L".
    from: "incred-capital-wealth-portfolio-managers-private-l",
    to: "incred-capital-wealth-portfolio-managers-private-limited",
  },

  // Renamed on SEBI's 22 December 2026 list. These four are changes of
  // identity rather than wording, so the slug follows the new name and the
  // page still says what the broker was called before.
  {
    from: "idfc-securities-limited",
    to: "dam-capital-advisors-limited",
  },
  {
    from: "moneywise-finvest-limited",
    to: "stoxkart-fintech-limited",
  },
  {
    from: "iss-enterprise-limited",
    to: "daily-gong-financial-services-limited",
  },
  {
    from: "fortune-fiscal-ltd",
    to: "pramesh-fortune-fiscal-limited",
  },

  // Paths that were never slugs of ours but are indexed as 404s. Each names a
  // record plainly enough that the directory is the wrong answer: send the
  // reader to the page they were asking for.
  {
    from: "arham-share-gift",
    to: "arham-share",
  },
  {
    from: "choice-equity",
    to: "choice-broking",
  },
];

export const redirectedBrokerSlugs = new Set(brokerSlugRedirects.map(({ from }) => from));
