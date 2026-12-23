import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/metadata";

/**
 * Allows all crawlers and declares the canonical sitemap.
 * The sitemap itself is restricted to published, indexable, canonical URLs.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
      },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
