import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const paths = ["", "/legal/privacy", "/legal/terms", "/legal/refunds", "/legal/contact"];
  return paths.map((p) => ({ url: `${SITE.url}${p}`, changeFrequency: "monthly" }));
}
