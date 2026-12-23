import Link from "next/link";
import { JsonLd } from "@/components/JsonLd";
import { absoluteUrl } from "@/lib/metadata";
import BrokerCard from "@/components/BrokerCard";
import Pagination from "@/components/Pagination";
import { getRelatedCities } from "@/lib/cities";
import { cityListing, cityName as resolveCityName } from "@/lib/listings";
import { brokersPerPage, listingPath, paginate } from "@/lib/pagination";

/**
 * The /city/[city] body, shared by the base route (page 1) and the
 * /city/[city]/page/[n] route.
 */
export default function CityDirectory({
  citySlug,
  page,
}: {
  citySlug: string;
  page: number;
}) {
  const cityBrokers = cityListing(citySlug);
  const cityName = resolveCityName(citySlug, cityBrokers);
  const { items, totalPages, total } = paginate(cityBrokers, page);
  const firstShown = (page - 1) * brokersPerPage + 1;
  const lastShown = Math.min(page * brokersPerPage, total);
  const relatedCities = getRelatedCities(citySlug);
  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: absoluteUrl("/") },
      {
        "@type": "ListItem",
        position: 2,
        name: `Stock Brokers in ${cityName}`,
        item: absoluteUrl(listingPath(`/city/${citySlug}`, page)),
      },
    ],
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-12">
      <JsonLd data={breadcrumbSchema} />
      {/* Breadcrumb */}
      <nav className="text-sm text-gray-500 mb-8">
        <Link href="/" className="hover:text-blue-600 transition">
          Home
        </Link>
        <span className="mx-2">/</span>
        <span className="text-gray-800">{cityName}</span>
      </nav>

      {/* Header */}
      <div className="mb-10">
        <h1 className="text-3xl md:text-4xl font-bold text-gray-900 mb-5 leading-tight">
          Stock Brokers in {cityName}
        </h1>

        <div className="prose prose-gray max-w-3xl text-gray-600 leading-relaxed space-y-4">
          <p>
            This page lists NiveshCheck records whose recorded address is in {cityName}.
            Open any profile to see its recorded SEBI registration number, source link, and review date.
          </p>
          <p>
            NiveshCheck is an independent directory and does not determine a broker&apos;s current
            status, suitability, or ranking. Confirm the latest record directly with SEBI.
          </p>
          <p>
            A city is taken from the recorded source address. It does not establish a broker&apos;s
            service area, branch network, or current operating location. <Link href="/methodology" className="text-blue-700 hover:underline font-medium">Read the source scope and limitations</Link>.
          </p>
        </div>
      </div>

      {/* Stats */}
      <div className="bg-blue-50 border border-blue-100 rounded-2xl p-6 mb-12">
        <p className="text-gray-700 text-lg">
          <span className="font-bold text-blue-700 text-xl">{total}</span>{" "}
          source-backed broker records in {cityName}
        </p>
      </div>

      {/* Broker List */}
      <p className="text-gray-600 mb-6">
        Showing {firstShown}&ndash;{lastShown} of {total} records, A to Z.
      </p>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {items.map((broker) => (
          <BrokerCard key={broker.slug} broker={broker} />
        ))}
      </div>
      <div className="mb-16">
        <Pagination
          basePath={`/city/${citySlug}`}
          page={page}
          totalPages={totalPages}
          label={`Broker records in ${cityName} pagination`}
        />
      </div>

      {relatedCities.length > 0 && (
        <section className="bg-white border border-gray-200 rounded-2xl p-6 mb-16">
          <h2 className="font-bold text-lg text-gray-900 mb-3">Nearby recorded locations</h2>
          <p className="text-gray-600 leading-relaxed mb-4">
            {cityName} is recorded separately from the locations below, which sit in the same
            area but are distinct in the source address. Records are not shared between them.
          </p>
          <div className="flex flex-wrap gap-3">
            {relatedCities.map((related) => (
              <Link
                key={related.slug}
                href={`/city/${related.slug}`}
                className="inline-flex items-center rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-medium text-blue-700 hover:bg-blue-100"
              >
                Recorded broker listings in {related.name}
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* FAQ */}
      <section className="border-t border-gray-200 pt-14">
        <h2 className="text-2xl font-bold text-gray-900 mb-8">
          Frequently Asked Questions
        </h2>

        <div className="space-y-8">
          <div>
            <h3 className="font-semibold text-lg text-gray-900 mb-2">
              How many broker records does NiveshCheck list for {cityName}?
            </h3>
            <p className="text-gray-600 leading-relaxed">
              NiveshCheck currently lists {total} source-backed broker records with
              a recorded address in {cityName}. This is a directory count, not a count of all
              brokers operating in the city.
            </p>
          </div>

          <div>
            <h3 className="font-semibold text-lg text-gray-900 mb-2">
              What does the city shown on this page mean?
            </h3>
            <p className="text-gray-600 leading-relaxed">
              It is the city recorded from the source address used for the listing. It does not
              establish a broker&apos;s service area, branch network, or current operating location.
            </p>
          </div>

          <div>
            <h3 className="font-semibold text-lg text-gray-900 mb-2">
              How do I verify a broker’s registration?
            </h3>
            <p className="text-gray-600 leading-relaxed">
              Note the registration number on the broker&apos;s profile and use its official SEBI link
              to check the current record. NiveshCheck organises public information and does not
              independently certify or recommend brokers.
            </p>
          </div>
        </div>
      </section>

      {/* Related Links */}
      <section className="mt-14 pt-10 border-t border-gray-200">
        <h2 className="text-xl font-bold text-gray-900 mb-5">Related Pages</h2>
        <div className="flex flex-wrap gap-3">
          <Link href="/brokers" className="px-4 py-2 bg-white border border-gray-200 rounded-lg text-sm hover:border-blue-400 transition">
            All Broker Records
          </Link>
          <Link href="/methodology" className="px-4 py-2 bg-white border border-gray-200 rounded-lg text-sm hover:border-blue-400 transition">
            Methodology
          </Link>
          <Link
            href="/faq"
            className="px-4 py-2 bg-white border border-gray-200 rounded-lg text-sm hover:border-blue-400 transition"
          >
            FAQ
          </Link>
        </div>
      </section>
    </div>
  );
}
