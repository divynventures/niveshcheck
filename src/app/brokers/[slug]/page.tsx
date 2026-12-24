import { notFound } from "next/navigation";
import Link from "next/link";
import { JsonLd } from "@/components/JsonLd";
import brokersData from "@/data/brokers.json";
import {
  abbreviateLegalSuffixes,
  formatBrokerName,
  resolveTradeName,
} from "@/lib/format-broker-name";
import { absoluteUrl, createPageMetadata } from "@/lib/metadata";
import { formatSourceDate, sourceListDate } from "@/lib/source";
import { getSebiBrokerSearchUrl } from "@/lib/sebi";
import { Broker } from "@/lib/types";
import AnalyticsLink from "@/components/AnalyticsLink";
import { getExchangeDirectoryByCode } from "@/lib/exchanges";
import { canonicalCity, citySlug, minimumIndexableCityListings } from "@/lib/cities";
import { cityListing } from "@/lib/listings";
import {
  BrokerHistoryEvent,
  getBrokerHistory,
  lastCheckedOn,
} from "@/lib/broker-history";
import {
  cityNeighbours,
  exchangeNeighbours,
  similarlyNamedBrokers,
} from "@/lib/broker-relations";
import { BrokerIndexEntry } from "@/lib/broker-index";

const brokers = brokersData as Broker[];

/**
 * A city page is prerendered only where its listing is large enough to index,
 * so a city is linked only when there is a built page behind the link.
 */
function hasIndexableCityPage(city: string | null) {
  const slug = citySlug(city);
  if (!slug) return false;
  return cityListing(slug).length >= minimumIndexableCityListings;
}

const titleCharacterBudget = 60;

/**
 * Builds the page title. Entity suffixes are abbreviated here and only here,
 * to buy characters for the registration number, which is never dropped or
 * moved because it is what people search for. The H1, meta description and
 * structured data all keep the full legal name.
 */
function buildBrokerTitle(displayName: string, regNo: string) {
  const base = `${abbreviateLegalSuffixes(displayName)} SEBI Registration No. ${regNo}`;
  const withBrand = `${base} | NiveshCheck`;

  return withBrand.length > titleCharacterBudget ? base : withBrand;
}

/** Pulls a 6-digit Indian PIN code out of the recorded address, if present. */
function extractPostalCode(address: string | undefined) {
  const match = address?.match(/\b(\d{6})\b/);
  return match ? match[1] : undefined;
}

/**
 * Whether the page may be offered to search.
 *
 * A record is indexable only when it answers the query it would rank for:
 * SEBI's current list carries it, with an address and at least one equity
 * exchange. Anything thinner is kept and served, because the registration
 * number is what people search for, but is not put forward.
 *
 * `not_on_sebi_list` is the exception and stays indexable: the page is the
 * answer to that registration number, and a reader who searches it is better
 * served by a dated notice than by nothing.
 */
function isIndexable(broker: Broker) {
  if (broker.status === "not_on_sebi_list") return true;
  if (broker.status) return false;
  return Boolean(broker.address) && broker.exchanges.length > 0;
}

/** Every name SEBI has carried for this registration, besides the legal one. */
function alternateNames(broker: Broker, legalName: string, displayName: string) {
  const names = new Set<string>();
  if (broker.previousName) names.add(formatBrokerName(broker.previousName));
  if (displayName !== legalName) names.add(displayName);
  return [...names];
}

export async function generateStaticParams() {
  return brokers.map((broker) => ({
    slug: broker.slug,
  }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const broker = brokers.find((b) => b.slug === slug);

  if (!broker) return { title: "Broker Not Found" };

  const brokerName = formatBrokerName(resolveTradeName(broker.tradeName, broker.name));
  const legalName = formatBrokerName(broker.name);
  const sourceDate = formatSourceDate(broker.registrationReviewedAt);
  const city = canonicalCity(broker.city);
  const exchanges = broker.exchanges.join(", ");

  return {
    ...createPageMetadata({
      title: buildBrokerTitle(brokerName, broker.sebiRegNo),
      description:
        broker.status === "not_on_sebi_list"
          ? `${broker.sebiRegNo} no longer appears on SEBI's stock-broker list as of ` +
            `${formatSourceDate(broker.statusAsOf ?? broker.registrationReviewedAt)}. ` +
            `${legalName} was last recorded on the list dated ` +
            `${formatSourceDate(broker.lastListedOn ?? broker.registrationReviewedAt)}. ` +
            "Check the current position with SEBI."
          : `${broker.sebiRegNo}, SEBI list dated ${sourceDate}. ${legalName}` +
            `${city ? ` has a recorded address in ${city}` : " has a recorded source address"}` +
            `${exchanges ? ` and recorded ${exchanges} equity memberships` : ""}. ` +
            "Check the current record with SEBI.",
      pathname: `/brokers/${broker.slug}`,
    }),
    title: { absolute: buildBrokerTitle(brokerName, broker.sebiRegNo) },
    ...(isIndexable(broker) ? {} : { robots: { index: false, follow: true } }),
  };
}

/** One bullet of the record trail, newest first on the page. */
function historyLine(event: BrokerHistoryEvent): string {
  const listed = `SEBI list dated ${formatSourceDate(event.on)}`;

  switch (event.type) {
    case "name_changed":
      return (
        `Name changed from ${formatBrokerName(event.from ?? "")} to ` +
        `${formatBrokerName(event.to ?? "")} (${listed})`
      );
    case "address_changed":
      return `Address changed (${listed})`;
    case "exchange_added":
      return `${event.exchange} membership first recorded (${listed})`;
    case "exchange_removed":
      return `${event.exchange} membership no longer recorded (${listed})`;
    case "absent_from_list":
      return `Registration number not found on the ${listed}`;
    case "returned_to_list":
      return `Registration number found again on the ${listed}`;
  }
}

/** A row of the quick-facts list. Rendered only where there is a value. */
function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-gray-500 mb-1">{label}</dt>
      <dd className="font-medium text-gray-900">{children}</dd>
    </div>
  );
}

/** A linked record in one of the cross-link blocks. */
function RelatedBroker({ entry }: { entry: BrokerIndexEntry }) {
  return (
    <li>
      <Link href={`/brokers/${entry.slug}`} className="text-blue-700 hover:underline font-medium">
        {formatBrokerName(entry.tradeName)}
      </Link>
      <span className="block text-sm text-gray-600">
        {entry.sebiRegNo}
        {entry.city ? ` · ${entry.city}` : ""}
      </span>
    </li>
  );
}

export default async function BrokerDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const broker = brokers.find((b) => b.slug === slug);

  if (!broker) notFound();

  const displayName = resolveTradeName(broker.tradeName, broker.name);
  const brokerName = formatBrokerName(displayName);
  const legalName = formatBrokerName(broker.name);
  const sebiSearchUrl = broker.registrationSourceUrl ?? getSebiBrokerSearchUrl(broker.sebiRegNo);
  const city = canonicalCity(broker.city);
  const cityIsIndexable = hasIndexableCityPage(broker.city);
  const cityHref = cityIsIndexable && city ? `/city/${citySlug(city)}` : null;
  const registrationReviewedAt = formatSourceDate(broker.registrationReviewedAt);
  const statusAsOf = broker.statusAsOf ? formatSourceDate(broker.statusAsOf) : null;
  const lastListedOn = broker.lastListedOn ? formatSourceDate(broker.lastListedOn) : null;
  const postalCode = extractPostalCode(broker.address);

  // The trail is keyed by registration number and covers every registration in
  // the snapshots, so a record published between two imports still has one.
  //
  // Nothing here may name a list later than the published one. The trail in
  // src/data/ is already cut off at it by scripts/publish-broker-history.mjs,
  // but the page does not take that on trust: a trail copied in ahead of the
  // published list would otherwise have the site reporting checks it has not
  // made and changes no reader can look up on SEBI's current list.
  const history = getBrokerHistory(broker.sebiRegNo);
  const lastChecked =
    lastCheckedOn && lastCheckedOn < sourceListDate ? lastCheckedOn : sourceListDate;
  const publishedEvents = (history?.events ?? []).filter(
    (event) => event.on <= sourceListDate
  );
  const email = history?.source.email;
  const phone = history?.source.phone;
  const validFrom = history?.source.validFrom;
  const hasContactDetails = Boolean(email || phone);

  // Newest first: the last thing we did, then what changed, then the first
  // list we hold the number on.
  const trail: string[] = [
    `Last checked against SEBI's list dated ${formatSourceDate(lastChecked)}`,
    ...[...publishedEvents].reverse().map(historyLine),
    ...(history && history.firstRecordedOn <= sourceListDate
      ? [`First recorded from SEBI's list dated ${formatSourceDate(history.firstRecordedOn)}`]
      : []),
  ];

  const similarNames = similarlyNamedBrokers(broker.slug, displayName, broker.name);
  const citySlugValue = citySlug(broker.city);
  const cityRelated = citySlugValue
    ? cityNeighbours(citySlugValue, broker.slug)
    : { entries: [], total: 0 };
  const primaryExchange = broker.exchanges[0];
  const exchangeDirectory = primaryExchange
    ? getExchangeDirectoryByCode(primaryExchange)
    : undefined;
  const exchangeRelated = exchangeDirectory
    ? exchangeNeighbours(exchangeDirectory.code, broker.slug)
    : { entries: [], total: 0 };

  const faqItems: { question: string; answer: React.ReactNode }[] = [];

  faqItems.push({
    question: `Is ${brokerName} registered with SEBI?`,
    answer: (
      <>
        {broker.status === "not_on_sebi_list"
          ? `${broker.sebiRegNo} is not on SEBI's stock-broker list dated ${statusAsOf}. It was last recorded on the list dated ${lastListedOn}.`
          : broker.status === "no_equity_exchange"
            ? `${broker.sebiRegNo} is on SEBI's stock-broker list dated ${registrationReviewedAt}, but the list records no equity exchange membership for it.`
            : `${broker.sebiRegNo} is on SEBI's stock-broker list dated ${registrationReviewedAt}.`}{" "}
        <AnalyticsLink
          href={sebiSearchUrl}
          target="_blank"
          rel="noopener noreferrer"
          eventName="sebi_lookup_click"
          eventParameters={{ entry_point: "broker_faq" }}
          className="text-blue-600 hover:underline"
        >
          Check {broker.sebiRegNo} on SEBI
        </AnalyticsLink>
        .
      </>
    ),
  });

  faqItems.push({
    question: `What is ${brokerName}'s SEBI registration number?`,
    answer: `${broker.sebiRegNo}, as recorded on SEBI's list dated ${registrationReviewedAt}.`,
  });

  if (broker.exchanges.length > 0) {
    faqItems.push({
      question: `Which stock exchanges is ${brokerName} a member of?`,
      answer: `SEBI's list dated ${registrationReviewedAt} records ${broker.exchanges.join(", ")} for ${broker.sebiRegNo}. It does not establish membership in any other market segment.`,
    });
  }

  if (broker.address) {
    faqItems.push({
      question: `Where is ${brokerName}'s registered office?`,
      answer: `SEBI's record gives ${broker.address}${city ? `, ${city}` : ""}.`,
    });
  }

  if (broker.previousName) {
    faqItems.push({
      question: `Has ${brokerName} changed its name?`,
      answer: `SEBI carried ${broker.sebiRegNo} as ${formatBrokerName(broker.previousName)} before ${legalName}.`,
    });
  }

  const schema = {
    "@context": "https://schema.org",
    "@type": "FinancialService",
    name: brokerName,
    legalName,
    ...(alternateNames(broker, legalName, brokerName).length > 0
      ? { alternateName: alternateNames(broker, legalName, brokerName) }
      : {}),
    url: absoluteUrl(`/brokers/${broker.slug}`),
    sameAs: sebiSearchUrl,
    dateModified: lastChecked,
    ...(email ? { email: email.value } : {}),
    ...(phone ? { telephone: phone.value } : {}),
    identifier: {
      "@type": "PropertyValue",
      name: "SEBI Registration Number",
      value: broker.sebiRegNo,
    },
    ...(broker.address
      ? {
          address: {
            "@type": "PostalAddress",
            streetAddress: broker.address,
            ...(city ? { addressLocality: city } : {}),
            ...(broker.state ? { addressRegion: broker.state } : {}),
            ...(postalCode ? { postalCode } : {}),
            addressCountry: "IN",
          },
        }
      : {}),
  };

  // Matches the rendered breadcrumb exactly: the city sits in both or in
  // neither, and a crumb that is not a link carries no `item`.
  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: absoluteUrl("/") },
      { "@type": "ListItem", position: 2, name: "Brokers", item: absoluteUrl("/brokers") },
      ...(city
        ? [
            {
              "@type": "ListItem",
              position: 3,
              name: city,
              ...(cityHref ? { item: absoluteUrl(cityHref) } : {}),
            },
          ]
        : []),
      {
        "@type": "ListItem",
        position: city ? 4 : 3,
        name: brokerName,
        item: absoluteUrl(`/brokers/${broker.slug}`),
      },
    ],
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-12">
      <JsonLd data={breadcrumbSchema} />
      <JsonLd data={schema} />

      <nav className="text-sm text-gray-500 mb-8" aria-label="Breadcrumb">
        <Link href="/" className="hover:text-blue-600 transition">
          Home
        </Link>
        <span className="mx-2">/</span>
        <Link href="/brokers" className="hover:text-blue-600 transition">
          Brokers
        </Link>
        {city ? (
          <>
            <span className="mx-2">/</span>
            {cityHref ? (
              <Link href={cityHref} className="hover:text-blue-600 transition">
                {city}
              </Link>
            ) : (
              <span>{city}</span>
            )}
          </>
        ) : null}
        <span className="mx-2">/</span>
        <span className="text-gray-800">{brokerName}</span>
      </nav>

      <div className="mb-8">
        <h1 className="text-3xl md:text-4xl font-bold text-gray-900">{brokerName}</h1>
        {/* Never the same name twice: a subtitle only where SEBI's trade name
            and legal name genuinely differ. */}
        {brokerName !== legalName ? (
          <p className="mt-2 text-gray-500">Trading as {brokerName}, registered as {legalName}</p>
        ) : null}
        {broker.previousName ? (
          <p className="mt-1 text-sm text-gray-500">
            Formerly known as {formatBrokerName(broker.previousName)}
          </p>
        ) : null}
      </div>

      <section
        aria-labelledby="quick-facts"
        className="bg-white border border-gray-200 rounded-2xl p-6 md:p-8 mb-10 shadow-sm"
      >
        <h2 id="quick-facts" className="sr-only">
          SEBI registration at a glance
        </h2>

        {broker.status === "not_on_sebi_list" ? (
          <>
            <p className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900 font-semibold leading-relaxed">
              This registration number no longer appears on SEBI&apos;s stock-broker list as of{" "}
              {statusAsOf}.
            </p>
            <p className="text-gray-700 leading-relaxed text-lg">
              {legalName} held SEBI stock-broker registration{" "}
              <span className="font-semibold text-gray-900">{broker.sebiRegNo}</span>
              {lastListedOn ? `, last recorded on SEBI's list dated ${lastListedOn}` : ""}.
            </p>
          </>
        ) : broker.status === "no_equity_exchange" ? (
          <p className="text-gray-700 leading-relaxed text-lg">
            {brokerName} appears on SEBI&apos;s list dated {registrationReviewedAt} under{" "}
            <span className="font-semibold text-gray-900">{broker.sebiRegNo}</span> but no equity
            exchange membership is recorded.
          </p>
        ) : (
          <p className="text-gray-700 leading-relaxed text-lg">
            {brokerName} appears on SEBI&apos;s stock-broker list dated {registrationReviewedAt}{" "}
            with registration number{" "}
            <span className="font-semibold text-gray-900">{broker.sebiRegNo}</span>.
          </p>
        )}

        <dl className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4 text-sm">
          <Fact label="SEBI registration no.">
            <span className="font-semibold text-base">{broker.sebiRegNo}</span>
          </Fact>
          <Fact label="Status on SEBI list">
            {broker.status === "not_on_sebi_list"
              ? `Not on the list dated ${statusAsOf}`
              : broker.status === "no_equity_exchange"
                ? `On the list dated ${registrationReviewedAt}, no equity exchange recorded`
                : `On the list dated ${registrationReviewedAt}`}
          </Fact>
          {validFrom ? (
            <Fact label="Registration valid from">
              {formatSourceDate(validFrom.value)}
            </Fact>
          ) : null}
          {broker.exchanges.length > 0 ? (
            <Fact label="Equity exchanges">
              <span className="flex flex-wrap gap-2">
                {broker.exchanges.map((code) => {
                  const exchange = getExchangeDirectoryByCode(code);
                  return exchange ? (
                    <Link
                      key={code}
                      href={`/exchange/${exchange.slug}`}
                      className="px-3 py-1 bg-blue-50 text-blue-700 rounded-full text-sm font-medium hover:bg-blue-100"
                    >
                      {code}
                    </Link>
                  ) : (
                    <span
                      key={code}
                      className="px-3 py-1 bg-gray-100 text-gray-700 rounded-full text-sm font-medium"
                    >
                      {code}
                    </span>
                  );
                })}
              </span>
            </Fact>
          ) : null}
          {city ? (
            <Fact label="City">
              {cityHref ? (
                <Link href={cityHref} className="text-blue-700 hover:underline">
                  {city}
                </Link>
              ) : (
                [city, broker.state].filter(Boolean).join(", ")
              )}
            </Fact>
          ) : null}
          <Fact label="Last checked">{formatSourceDate(lastChecked)}</Fact>
        </dl>

        <AnalyticsLink
          href={sebiSearchUrl}
          target="_blank"
          rel="noopener noreferrer"
          eventName="sebi_lookup_click"
          eventParameters={{ entry_point: "broker_quick_facts" }}
          className="mt-6 inline-block bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 rounded-lg text-sm font-medium transition"
        >
          Check {broker.sebiRegNo} on SEBI →
        </AnalyticsLink>
      </section>

      {broker.address || hasContactDetails ? (
        <section className="bg-white border border-gray-200 rounded-2xl p-6 mb-10">
          <h2 className="font-bold text-lg text-gray-900 mb-4">
            {hasContactDetails
              ? "Contact details on SEBI's record"
              : "Address on SEBI's record"}
          </h2>
          {hasContactDetails ? (
            <>
              <dl className="space-y-4 text-sm mb-4">
                {email ? (
                  <Fact label="E-mail">
                    {/* Plain text, not a mailto: link. This is a copy of a
                        regulator's record for checking against, not a way to
                        get in touch, and a live link would make it read as one. */}
                    <span className="break-all">{email.value}</span>
                    {/* Older than the last list checked, never newer: a date
                        from a list the site does not yet reflect is not a date
                        a reader could go and check. */}
                    {email.asOf < lastChecked ? (
                      <span className="block text-gray-500 font-normal">
                        Last recorded on the list dated {formatSourceDate(email.asOf)}
                      </span>
                    ) : null}
                  </Fact>
                ) : null}
                {phone ? (
                  <Fact label="Telephone">
                    <span>{phone.value}</span>
                    {phone.asOf < lastChecked ? (
                      <span className="block text-gray-500 font-normal">
                        Last recorded on the list dated {formatSourceDate(phone.asOf)}
                      </span>
                    ) : null}
                  </Fact>
                ) : null}
              </dl>
              <p className="text-sm text-gray-600 leading-relaxed mb-4">
                Use these to check anyone who contacts you claiming to represent {brokerName}.
                NiveshCheck has not verified them independently.
              </p>
            </>
          ) : null}
          {broker.address ? (
            <dl className="text-sm">
              <Fact label="Registered address">
                <span className="leading-relaxed">
                  {broker.address}
                  {city ? `, ${city}` : ""}
                  {broker.state ? `, ${broker.state}` : ""}
                </span>
              </Fact>
            </dl>
          ) : null}
        </section>
      ) : null}

      <section className="bg-white border border-gray-200 rounded-2xl p-6 mb-10">
        <h2 className="font-bold text-lg text-gray-900 mb-4">
          Record history on NiveshCheck
        </h2>
        <ul className="space-y-2 text-sm text-gray-700 list-disc pl-5">
          {trail.map((line) => (
            <li key={line} className="leading-relaxed">
              {line}
            </li>
          ))}
        </ul>
      </section>

      {similarNames.length > 0 ? (
        <section className="bg-white border border-gray-200 rounded-2xl p-6 mb-10">
          <h2 className="font-bold text-lg text-gray-900 mb-4">Brokers with similar names</h2>
          <ul className="space-y-3">
            {similarNames.map((entry) => (
              <RelatedBroker key={entry.slug} entry={entry} />
            ))}
          </ul>
          <p className="mt-4 text-sm text-gray-600 leading-relaxed">
            Check the registration number, not just the name. Names can be similar.
          </p>
        </section>
      ) : null}

      {cityRelated.entries.length > 0 || exchangeRelated.entries.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-10">
          {cityRelated.entries.length > 0 && city ? (
            <section className="bg-white border border-gray-200 rounded-2xl p-6">
              <h2 className="font-bold text-lg text-gray-900 mb-4">
                Other brokers in {city}
              </h2>
              <ul className="space-y-3">
                {cityRelated.entries.map((entry) => (
                  <RelatedBroker key={entry.slug} entry={entry} />
                ))}
              </ul>
              {cityHref ? (
                <Link
                  href={cityHref}
                  className="mt-4 inline-block text-sm font-medium text-blue-700 hover:underline"
                >
                  See all {cityRelated.total} in {city} →
                </Link>
              ) : null}
            </section>
          ) : null}

          {exchangeRelated.entries.length > 0 && exchangeDirectory ? (
            <section className="bg-white border border-gray-200 rounded-2xl p-6">
              <h2 className="font-bold text-lg text-gray-900 mb-4">
                Other {exchangeDirectory.code} members
              </h2>
              <ul className="space-y-3">
                {exchangeRelated.entries.map((entry) => (
                  <RelatedBroker key={entry.slug} entry={entry} />
                ))}
              </ul>
              <Link
                href={`/exchange/${exchangeDirectory.slug}`}
                className="mt-4 inline-block text-sm font-medium text-blue-700 hover:underline"
              >
                See all {exchangeRelated.total} with a recorded {exchangeDirectory.code} entry →
              </Link>
            </section>
          ) : null}
        </div>
      ) : null}

      <section className="border-t border-gray-200 pt-10 mb-10">
        <h2 className="text-2xl font-bold text-gray-900 mb-8">Frequently asked questions</h2>
        <div className="space-y-7">
          {faqItems.map((item) => (
            <div key={item.question}>
              <h3 className="font-semibold text-lg text-gray-900 mb-2">{item.question}</h3>
              <p className="text-gray-600 leading-relaxed">{item.answer}</p>
            </div>
          ))}
        </div>
      </section>

      {broker.website ? (
        <section className="bg-white border border-gray-200 rounded-2xl p-6 mb-10">
          <h2 className="font-bold text-lg text-gray-900 mb-2">Broker website</h2>
          <p className="text-sm text-gray-600 leading-relaxed mb-4">
            An external link, with no commission and no endorsement.
          </p>
          <AnalyticsLink
            href={broker.website}
            target="_blank"
            rel="noopener noreferrer"
            eventName="broker_website_click"
            eventParameters={{ entry_point: "broker_record" }}
            className="inline-block text-blue-600 font-medium hover:underline"
          >
            Open broker website →
          </AnalyticsLink>
        </section>
      ) : null}

      <section className="bg-blue-50 border border-blue-100 rounded-2xl p-6">
        <p className="text-gray-700 leading-relaxed">
          NiveshCheck is an independent directory built from SEBI&apos;s published list. It
          doesn&apos;t recommend brokers or confirm current status. Always check the registration
          number on SEBI before opening an account.
        </p>
        <p className="mt-4 text-sm font-medium">
          <Link href="/methodology" className="text-blue-700 hover:underline">
            Methodology
          </Link>
          <span className="mx-2 text-gray-400">·</span>
          <Link href="/contact" className="text-blue-700 hover:underline">
            Suggest a correction
          </Link>
        </p>
      </section>
    </div>
  );
}
