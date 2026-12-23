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
];

export const redirectedBrokerSlugs = new Set(brokerSlugRedirects.map(({ from }) => from));
