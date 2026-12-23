"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BrokerIndexEntry } from "@/lib/broker-index";
import { trackAnalyticsEvent } from "@/lib/analytics";
import BrokerCard from "./BrokerCard";

/**
 * Client-side filtering over the slim broker index.
 *
 * With no query, `children` is shown: the server-rendered, paginated and
 * crawlable listing. Typing a query swaps in matches from the whole index, so
 * search still covers every record while the HTML a crawler receives stays
 * one page long.
 */
export default function BrokerSearch({
  brokers,
  children,
}: {
  brokers: BrokerIndexEntry[];
  children: React.ReactNode;
}) {
  const [search, setSearch] = useState("");
  const lastTrackedSearch = useRef("");
  const query = search.trim().toLowerCase();
  const isSearching = query.length > 0;

  const filteredBrokers = useMemo(() => {
    if (!isSearching) return [];
    return brokers.filter((broker) =>
      broker.tradeName.toLowerCase().includes(query) ||
      (broker.name?.toLowerCase().includes(query) ?? false) ||
      (broker.city?.toLowerCase().includes(query) ?? false) ||
      broker.sebiRegNo.toLowerCase().includes(query) ||
      (broker.type?.toLowerCase().includes(query) ?? false)
    );
  }, [brokers, query, isSearching]);

  useEffect(() => {
    if (query.length < 2 || query === lastTrackedSearch.current) return;

    const timeout = window.setTimeout(() => {
      trackAnalyticsEvent("search", {
        search_location: "broker_directory",
        results_count: filteredBrokers.length,
      });
      lastTrackedSearch.current = query;
    }, 700);

    return () => window.clearTimeout(timeout);
  }, [filteredBrokers.length, query]);

  return (
    <div>
      <div className="mb-8">
        <label htmlFor="broker-search" className="sr-only">
          Search broker records
        </label>
        <input
          id="broker-search"
          type="search"
          placeholder="Search all records by name, city or SEBI number..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="w-full max-w-xl px-5 py-3.5 border border-gray-300 rounded-xl text-base focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
        />
        {!isSearching && (
          <p className="mt-2 text-sm text-gray-500">
            Searches all {brokers.length} records, not just this page.
          </p>
        )}
      </div>

      {!isSearching ? (
        children
      ) : filteredBrokers.length > 0 ? (
        <>
          <p className="text-gray-600 mb-6">
            {filteredBrokers.length} broker{filteredBrokers.length !== 1 ? "s" : ""} found
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredBrokers.map((broker) => (
              <BrokerCard key={broker.slug} broker={broker} />
            ))}
          </div>
        </>
      ) : (
        <div className="text-center py-16 text-gray-500">
          No brokers found matching &ldquo;{search}&rdquo;
        </div>
      )}
    </div>
  );
}
