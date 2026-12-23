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
import { formatSourceDate } from "@/lib/source";
import { getSebiBrokerSearchUrl } from "@/lib/sebi";
import { Broker } from "@/lib/types";
import AnalyticsLink from "@/components/AnalyticsLink";
import { getExchangeDirectoryByCode } from "@/lib/exchanges";
import { canonicalCity, citySlug, minimumIndexableCityListings } from "@/lib/cities";

const brokers = brokersData as Broker[];

function hasIndexableCityPage(city: string | null) {
  const slug = citySlug(city);
  if (!slug) return false;
  return (
    brokers.filter((broker) => citySlug(broker.city) === slug).length >=
    minimumIndexableCityListings
  );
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
    // A record with no equity-exchange membership is kept for anyone
    // searching the registration number, but is not offered to search.
    ...(broker.status === "no_equity_exchange"
      ? { robots: { index: false, follow: true } }
      : {}),
  };
}

export default async function BrokerDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const broker = brokers.find((b) => b.slug === slug);

  if (!broker) notFound();

  const brokerName = formatBrokerName(resolveTradeName(broker.tradeName, broker.name));
  const legalName = formatBrokerName(broker.name);
  const sebiSearchUrl = broker.registrationSourceUrl ?? getSebiBrokerSearchUrl(broker.sebiRegNo);
  const cityIsIndexable = hasIndexableCityPage(broker.city);
  const registrationReviewedAt = formatSourceDate(broker.registrationReviewedAt);
  const statusAsOf = broker.statusAsOf ? formatSourceDate(broker.statusAsOf) : null;
  const lastListedOn = broker.lastListedOn ? formatSourceDate(broker.lastListedOn) : null;
  const city = canonicalCity(broker.city);
  const postalCode = extractPostalCode(broker.address);
  const faqItems = [
    {
      question: `What is ${brokerName}'s recorded SEBI registration number?`,
      answer: `${brokerName}'s recorded SEBI registration number on NiveshCheck is ${broker.sebiRegNo}. Check the current record directly with SEBI before relying on it.`,
    },
    {
      question: `How can I check ${brokerName}'s current SEBI record?`,
      answer: `Use the official SEBI registered stock-broker directory and search for ${broker.sebiRegNo}. The official record may change after NiveshCheck's review date.`,
    },
    {
      question: `Does NiveshCheck recommend ${brokerName}?`,
      answer: "No. NiveshCheck is an independent directory and does not recommend, endorse, certify, or assess the suitability of brokers.",
    },
  ];

  const schema = {
    "@context": "https://schema.org",
    "@type": "FinancialService",
    name: brokerName,
    legalName,
    ...(broker.previousName
      ? { alternateName: formatBrokerName(broker.previousName) }
      : {}),
    url: absoluteUrl(`/brokers/${broker.slug}`),
    sameAs: sebiSearchUrl,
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
  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: absoluteUrl("/") },
      { "@type": "ListItem", position: 2, name: "Brokers", item: absoluteUrl("/brokers") },
      {
        "@type": "ListItem",
        position: 3,
        name: brokerName,
        item: absoluteUrl(`/brokers/${broker.slug}`),
      },
    ],
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-12">
      <JsonLd data={breadcrumbSchema} />
      <JsonLd data={schema} />

      {/* Breadcrumb */}
      <nav className="text-sm text-gray-500 mb-8">
        <Link href="/" className="hover:text-blue-600 transition">
          Home
        </Link>
        <span className="mx-2">/</span>
        <Link href="/brokers" className="hover:text-blue-600 transition">
          Brokers
        </Link>
        <span className="mx-2">/</span>
        <span className="text-gray-800">{brokerName}</span>
      </nav>

      {/* Main Card */}
      <div className="bg-white border border-gray-200 rounded-2xl p-8 mb-8 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 mb-6">
          <div>
            <h1 className="text-3xl md:text-4xl font-bold text-gray-900 mb-2">
              {brokerName}
            </h1>
            <p className="text-gray-500">{legalName}</p>
            {broker.previousName ? (
              <p className="mt-1 text-sm text-gray-500">
                Formerly known as {formatBrokerName(broker.previousName)}
              </p>
            ) : null}
          </div>
        </div>

        {broker.status === "not_on_sebi_list" ? (
          <p className="mb-6 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900 font-semibold leading-relaxed">
            This registration number no longer appears on SEBI&apos;s stock-broker list as of{" "}
            {statusAsOf}.
          </p>
        ) : null}

        {broker.status === "no_equity_exchange" ? (
          <p className="mb-6 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900 font-semibold leading-relaxed">
            SEBI&apos;s list of {statusAsOf} records no equity-exchange membership for this
            registration number.
          </p>
        ) : null}

        {broker.status === "not_on_sebi_list" ? (
          <p className="text-gray-700 leading-relaxed text-lg">
            {legalName} held SEBI stock-broker registration{" "}
            <span className="font-semibold text-gray-900">{broker.sebiRegNo}</span>
            {lastListedOn ? `, last recorded on SEBI's list dated ${lastListedOn}` : ""}.
          </p>
        ) : (
          <p className="text-gray-700 leading-relaxed text-lg">
            {legalName} holds SEBI stock-broker registration{" "}
            <span className="font-semibold text-gray-900">{broker.sebiRegNo}</span>{" "}
            as per SEBI&apos;s list dated {registrationReviewedAt}.
          </p>
        )}
        <p className="mt-4 text-gray-600 leading-relaxed">
          {broker.status === "not_on_sebi_list"
            ? "A registration number can leave SEBI's list for several reasons, including surrender, transfer or an administrative change. Check the current position directly with SEBI."
            : "Registration details can change after the source date. Confirm the current record directly with SEBI before relying on it."}
        </p>
      </div>

      {/* Details Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-10">
        <div className="bg-white border border-gray-200 rounded-2xl p-6">
          <h2 className="font-bold text-lg text-gray-900 mb-5">
            Registration Details
          </h2>
          <dl className="space-y-4 text-sm">
            <div>
              <dt className="text-gray-500 mb-1">SEBI Registration No.</dt>
              <dd className="font-semibold text-lg text-gray-900">
                {broker.sebiRegNo}
              </dd>
            </div>
            <div>
              <dt className="text-gray-500 mb-1">Record reviewed</dt>
              <dd className="font-semibold text-gray-900">{registrationReviewedAt}</dd>
            </div>
            <div>
              <dt className="text-gray-500 mb-1">Official source</dt>
              <dd>
                <AnalyticsLink
                  href={sebiSearchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  eventName="sebi_lookup_click"
                  eventParameters={{ entry_point: "broker_record_source" }}
                  className="font-semibold text-blue-600 hover:underline"
                >
                  SEBI registered stock-broker directory
                </AnalyticsLink>
              </dd>
            </div>
          </dl>
        </div>

        <div className="bg-white border border-gray-200 rounded-2xl p-6">
          <h2 className="font-bold text-lg text-gray-900 mb-5">Recorded address</h2>
          <dl className="space-y-4 text-sm">
            <div>
              <dt className="text-gray-500 mb-1">Address in the source record</dt>
              <dd className="font-medium text-gray-900 leading-relaxed">
                {broker.address}
              </dd>
            </div>
            <div>
              <dt className="text-gray-500 mb-1">City</dt>
              <dd className="font-semibold">
                {cityIsIndexable && city ? (
                  <Link
                    href={`/city/${citySlug(city)}`}
                    className="text-blue-600 hover:underline"
                  >
                    View recorded broker listings in {city}
                  </Link>
                ) : (
                  <span className="text-gray-900">
                    {[city, broker.state].filter(Boolean).join(", ") || "Not recorded in the source"}
                  </span>
                )}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      <section className="bg-blue-50 border border-blue-100 rounded-2xl p-6 mb-10">
        <h2 className="font-bold text-lg text-gray-900 mb-3">
          Verify the current registration details
        </h2>
        <p className="text-gray-700 leading-relaxed mb-4">
          NiveshCheck records the SEBI registration number above from publicly available information. Registration status can change, so check the current record directly in SEBI&apos;s registered stock-broker directory before opening an account or making a decision.
        </p>
        <AnalyticsLink
          href={sebiSearchUrl}
          target="_blank"
          rel="noopener noreferrer"
          eventName="sebi_lookup_click"
          eventParameters={{ entry_point: "broker_verification_panel" }}
          className="inline-block bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 rounded-lg text-sm font-medium transition"
        >
          Search {broker.sebiRegNo} on SEBI →
        </AnalyticsLink>
      </section>

      <section className="bg-white border border-gray-200 rounded-2xl p-6 mb-10">
        <h2 className="font-bold text-lg text-gray-900 mb-3">Use this record responsibly</h2>
        <p className="text-gray-700 leading-relaxed mb-4">
          This profile is a record of published information, not an assessment of this broker. Use
          the official SEBI directory for the current record and read our neutral guide before
          relying on a registration number or broker name.
        </p>
        <div className="flex flex-col sm:flex-row sm:flex-wrap gap-x-5 gap-y-3 text-sm font-medium">
          <Link
            href="/guides/verify-sebi-registered-stock-broker"
            className="text-blue-700 hover:underline"
          >
            How to verify a broker&apos;s SEBI record
          </Link>
          {cityIsIndexable && city && (
            <Link href={`/city/${citySlug(city)}`} className="text-blue-700 hover:underline">
              Recorded broker listings in {city}
            </Link>
          )}
          <Link href="/brokers" className="text-blue-700 hover:underline">
            Browse all recorded broker listings
          </Link>
        </div>
      </section>

      {broker.website && (
        <section className="bg-white border border-gray-200 rounded-2xl p-6 mb-10">
          <h2 className="font-bold text-lg text-gray-900 mb-3">Broker website</h2>
          <p className="text-gray-600 leading-relaxed mb-4">
            This external link is provided for convenience. NiveshCheck does not receive
            a commission from it and does not recommend or endorse this broker.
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
      )}

      {/* Equity exchange memberships */}
      <div className="bg-white border border-gray-200 rounded-2xl p-6 mb-10">
        <h2 className="font-bold text-lg text-gray-900 mb-5">
          Recorded equity exchange memberships
        </h2>
        <div className="flex flex-wrap gap-2">
          {broker.exchanges.map((ex) => (
            (() => {
              const exchange = getExchangeDirectoryByCode(ex);
              return exchange ? (
                <Link
                  key={ex}
                  href={`/exchange/${exchange.slug}`}
                  className="px-3 py-1.5 bg-blue-50 text-blue-700 rounded-full text-sm font-medium hover:bg-blue-100"
                >
                  Recorded {ex} entry
                </Link>
              ) : (
                <span key={ex} className="px-3 py-1.5 bg-blue-50 text-blue-700 rounded-full text-sm font-medium">
                  {ex}
                </span>
              );
            })()
          ))}
        </div>
        <p className="mt-4 text-sm text-gray-600 leading-relaxed">
          These memberships are recorded from NiveshCheck&apos;s documented SEBI equity-source
          material. They do not establish membership in other market segments.
        </p>
      </div>

      <section className="border-t border-gray-200 pt-10">
        <h2 className="text-2xl font-bold text-gray-900 mb-8">Frequently asked questions</h2>
        <div className="space-y-7">
          {faqItems.map((item) => (
            <div key={item.question}>
              <h3 className="font-semibold text-lg text-gray-900 mb-2">{item.question}</h3>
              <p className="text-gray-600 leading-relaxed">{item.answer}</p>
            </div>
          ))}
        </div>
        <p className="mt-8 text-sm text-gray-600">
          See a factual error? <Link href="/contact" className="text-blue-600 hover:underline">Suggest a correction</Link> or read our{" "}
          <Link href="/methodology" className="text-blue-600 hover:underline">methodology</Link>.
        </p>
      </section>
    </div>
  );
}
