import type { NextConfig } from "next";
import { redirectedCitySlugs, retiredCitySlugs } from "./src/lib/cities";
import { brokerSlugRedirects } from "./src/lib/broker-redirects";

const nextConfig: NextConfig = {
  async redirects() {
    return [
      // Duplicate city labels collapse onto one canonical city page.
      // Next emits 308 (permanent) rather than 301; Google treats both as a
      // permanent redirect and consolidates signals identically.
      ...redirectedCitySlugs().map(({ from, to }) => ({
        source: `/city/${from}`,
        destination: `/city/${to}`,
        permanent: true,
      })),
      // City paths we hold no record for. The directory is a real answer to
      // "brokers in <city>"; a 404 is not.
      ...retiredCitySlugs.map((from) => ({
        source: `/city/${from}`,
        destination: "/brokers",
        permanent: true,
      })),
      // A corrected display name changes the slug; the old path still has to
      // resolve for anything already indexed.
      ...brokerSlugRedirects.map(({ from, to }) => ({
        source: `/brokers/${from}`,
        destination: `/brokers/${to}`,
        permanent: true,
      })),
    ];
  },
};

export default nextConfig;
