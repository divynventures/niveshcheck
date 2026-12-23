import Link from "next/link";
import { formatBrokerName } from "@/lib/format-broker-name";
import { BrokerIndexEntry, indexEntryLegalName } from "@/lib/broker-index";

/**
 * Accepts the slim index shape, which a full `Broker` also satisfies, so the
 * same card renders on server-paginated listings and in client-side search
 * results without shipping full records to the browser.
 */
export default function BrokerCard({ broker }: { broker: BrokerIndexEntry }) {
  const legalName = indexEntryLegalName(broker);

  return (
    <Link
      href={`/brokers/${broker.slug}`}
      className="block bg-white border border-gray-200 rounded-2xl p-6 hover:border-blue-400 hover:shadow-lg transition group"
    >
      <div className="mb-4">
        <div>
          <h3 className="text-lg font-bold text-gray-900 group-hover:text-blue-600 transition">
            {formatBrokerName(broker.tradeName)}
          </h3>
          <p className="text-sm text-gray-500 mt-0.5">{formatBrokerName(legalName)}</p>
        </div>
      </div>

      <div className="space-y-2 text-sm text-gray-600">
        {broker.city && (
          <div className="flex justify-between">
            <span className="text-gray-500">City</span>
            <span className="font-medium text-gray-800">{broker.city}</span>
          </div>
        )}
        <div className="flex justify-between">
          <span className="text-gray-500">SEBI Reg.</span>
          <span className="font-medium text-gray-800 text-xs">{broker.sebiRegNo}</span>
        </div>
      </div>

      <div className="mt-5 pt-4 border-t border-gray-100 flex items-center justify-between">
        <span className="text-sm text-blue-600 font-medium group-hover:underline">
          View details →
        </span>
      </div>
    </Link>
  );
}
