import Link from "next/link";
import { JsonLd } from "@/components/JsonLd";
import { absoluteUrl } from "@/lib/metadata";
import AnalyticsLink from "@/components/AnalyticsLink";
import BrokerSearch from "@/components/BrokerSearch";
import BrokerCard from "@/components/BrokerCard";
import Pagination from "@/components/Pagination";
import { exchangeDirectories } from "@/lib/exchanges";
import { brokerIndex, listedBrokers } from "@/lib/listings";
import { sourceListDateLabel } from "@/lib/source";
import { brokersPerPage, paginate } from "@/lib/pagination";

/**
 * The /brokers directory body, shared by the base route (page 1) and the
 * /brokers/page/[n] route, so both render identically apart from the slice.
 */
export default function BrokersDirectory({ page }: { page: number }) {
  const { items, totalPages, total } = paginate(brokerIndex, page);
  const firstShown = (page - 1) * brokersPerPage + 1;
  const lastShown = Math.min(page * brokersPerPage, total);
  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: absoluteUrl("/") },
      { "@type": "ListItem", position: 2, name: "Brokers", item: absoluteUrl("/brokers") },
    ],
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-12">
      <JsonLd data={breadcrumbSchema} />
      <div className="mb-8 max-w-3xl">
        <h1 className="text-3xl md:text-4xl font-bold text-gray-900 mb-3">
          SEBI Registered Stock Brokers List in India
        </h1>
        <p className="text-gray-600 leading-relaxed">
          Search {listedBrokers.length} recorded stock-broker entries by name, city, or SEBI registration number. This is an independent reference directory, not a verification or recommendation service.
        </p>
      </div>

      <section className="bg-blue-50 border border-blue-100 rounded-2xl p-6 mb-10 max-w-4xl">
        <h2 className="text-xl font-semibold text-gray-900 mb-3">Check the current official record before deciding</h2>
        <p className="text-gray-700 leading-relaxed mb-4">
          NiveshCheck&apos;s entries are based on published SEBI equity-segment material dated {sourceListDateLabel}. Registration details can change. Compare the broker&apos;s name and registration number with the current official SEBI directory before opening an account or relying on a listing.
        </p>
        <p className="text-sm text-gray-600 leading-relaxed mb-4">
          The directory records names, registration numbers, source addresses, and recorded equity
          exchange memberships. It does not assess current status, broker quality, prices,
          features, suitability, or activity. <Link href="/methodology" className="text-blue-700 hover:underline font-medium">Read the source scope and limitations</Link>.
        </p>
        <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
          <AnalyticsLink
            href="https://www.sebi.gov.in/sebiweb/other/OtherAction.do?doRecognised=yes"
            target="_blank"
            rel="noopener noreferrer"
            eventName="sebi_lookup_click"
            eventParameters={{ entry_point: "broker_directory" }}
            className="inline-block bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 rounded-lg text-sm font-medium transition text-center"
          >
            Open SEBI&apos;s official directory ↗
          </AnalyticsLink>
          <Link href="/guides/verify-sebi-registered-stock-broker" className="text-blue-700 hover:underline font-medium text-sm text-center">
            How to check a broker
          </Link>
        </div>
      </section>

      <section className="bg-white border border-gray-200 rounded-2xl p-6 mb-10 max-w-4xl">
        <h2 className="text-xl font-semibold text-gray-900 mb-3">Directory data update</h2>
        <p className="text-gray-700 leading-relaxed">
          The directory currently contains {listedBrokers.length}{" "}
          unique registration-number records reconciled against SEBI&apos;s published equity-segment source
          dated {sourceListDateLabel}. The source is a snapshot,
          so a listing may change after that date. <Link href="/methodology" className="text-blue-700 hover:underline font-medium">Read the source scope, review method, and limitations</Link>.
        </p>
      </section>

      <section className="mb-10 max-w-4xl" aria-labelledby="exchange-directory-heading">
        <h2 id="exchange-directory-heading" className="text-xl font-semibold text-gray-900 mb-3">
          Browse by recorded equity exchange
        </h2>
        <p className="text-sm text-gray-600 leading-relaxed mb-4">
          These pages group records that include the named exchange in SEBI&apos;s {sourceListDateLabel}{" "}
          equity-segment source. They do not establish a broker&apos;s current status, services, or
          membership in another market segment.
        </p>
        <div className="flex flex-wrap gap-3">
          {exchangeDirectories.map((exchange) => (
            <Link
              key={exchange.code}
              href={`/exchange/${exchange.slug}`}
              className="inline-flex items-center rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-medium text-blue-700 hover:bg-blue-100"
            >
              Recorded {exchange.code} entries
            </Link>
          ))}
        </div>
      </section>

      <BrokerSearch brokers={brokerIndex}>
        <div>
          <p className="text-gray-600 mb-6">
            Showing {firstShown}&ndash;{lastShown} of {total} records, A to Z.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {items.map((broker) => (
              <BrokerCard key={broker.slug} broker={broker} />
            ))}
          </div>
          <Pagination
            basePath="/brokers"
            page={page}
            totalPages={totalPages}
            label="Broker records pagination"
          />
        </div>
      </BrokerSearch>
    </div>
  );
}
