import { MetadataRoute } from "next";
import brokersData from "@/data/brokers.json";
import { Broker } from "@/lib/types";
import { guides } from "@/lib/guides";
import { exchangeDirectories } from "@/lib/exchanges";
import { siteUrl } from "@/lib/metadata";
import { indexableCitySlugs } from "@/lib/city-routes";
import { cityListing, exchangeListing, listedBrokers } from "@/lib/listings";
import { sourceListDate } from "@/lib/source";
import { allPageNumbers, listingPath } from "@/lib/pagination";

const brokers = brokersData as Broker[];
const baseUrl = siteUrl;
const sourceReviewDate = new Date(sourceListDate);
const directoryUpdateDate = new Date(sourceListDate);

/**
 * Every paginated URL for a listing, page 1 included as the bare path.
 * Each page self-canonicalises, so each is its own indexable canonical URL.
 */
function paginatedEntries(
  basePath: string,
  itemCount: number,
  options: { lastModified: Date; changeFrequency: "weekly" | "monthly"; priority: number }
): MetadataRoute.Sitemap {
  return allPageNumbers(itemCount).map((page) => ({
    url: `${baseUrl}${listingPath(basePath, page)}`,
    lastModified: options.lastModified,
    changeFrequency: options.changeFrequency,
    // Deeper pages carry slightly less weight than the listing entry point.
    priority: page === 1 ? options.priority : Math.max(0.1, options.priority - 0.2),
  }));
}

export default function sitemap(): MetadataRoute.Sitemap {
  // Static pages
  const staticPages: MetadataRoute.Sitemap = [
    {
      url: baseUrl,
      lastModified: directoryUpdateDate,
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: `${baseUrl}/faq`,
      changeFrequency: "monthly",
      priority: 0.6,
    },
    {
      url: `${baseUrl}/guides`,
      lastModified: directoryUpdateDate,
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: `${baseUrl}/about`,
      changeFrequency: "monthly",
      priority: 0.5,
    },
    {
      url: `${baseUrl}/methodology`,
      lastModified: directoryUpdateDate,
      changeFrequency: "monthly",
      priority: 0.5,
    },
    {
      url: `${baseUrl}/contact`,
      changeFrequency: "monthly",
      priority: 0.5,
    },
    {
      url: `${baseUrl}/disclaimer`,
      changeFrequency: "yearly",
      priority: 0.3,
    },
    {
      url: `${baseUrl}/privacy-policy`,
      changeFrequency: "yearly",
      priority: 0.3,
    },
    {
      url: `${baseUrl}/terms`,
      changeFrequency: "yearly",
      priority: 0.3,
    },
  ];

  // Directory listing, paginated
  const directoryPages = paginatedEntries("/brokers", listedBrokers.length, {
    lastModified: directoryUpdateDate,
    changeFrequency: "weekly",
    priority: 0.9,
  });

  // City pages: canonical slugs only, excluding redirected aliases and thin
  // listings, which the page itself marks noindex.
  const cityPages: MetadataRoute.Sitemap = indexableCitySlugs().flatMap((slug) =>
    paginatedEntries(`/city/${slug}`, cityListing(slug).length, {
      lastModified: sourceReviewDate,
      changeFrequency: "weekly",
      priority: 0.7,
    })
  );

  // Broker detail pages
  // Every broker page is listed, including records that have left SEBI's list:
  // they stay indexable because the registration number is what people search
  // for. A record carrying noindex is the one exception.
  const brokerPages: MetadataRoute.Sitemap = brokers
    .filter((broker) => broker.status !== "no_equity_exchange")
    .map((broker) => ({
      url: `${baseUrl}/brokers/${broker.slug}`,
      lastModified: sourceReviewDate,
      changeFrequency: "monthly",
      priority: 0.6,
    }));

  const guidePages: MetadataRoute.Sitemap = guides.map((guide) => ({
    url: `${baseUrl}/guides/${guide.slug}`,
    lastModified: new Date(guide.updatedAt),
    changeFrequency: "monthly" as const,
    priority: 0.7,
  }));

  const exchangePages: MetadataRoute.Sitemap = exchangeDirectories.flatMap((exchange) =>
    paginatedEntries(`/exchange/${exchange.slug}`, exchangeListing(exchange.code).length, {
      lastModified: sourceReviewDate,
      changeFrequency: "weekly",
      priority: 0.7,
    })
  );

  return [
    ...staticPages,
    ...directoryPages,
    ...guidePages,
    ...exchangePages,
    ...cityPages,
    ...brokerPages,
  ];
}
