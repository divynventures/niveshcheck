import type { NextConfig } from "next";
import { redirectedCitySlugs } from "./src/lib/cities";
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
