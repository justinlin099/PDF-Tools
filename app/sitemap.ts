import type { MetadataRoute } from "next";
import { languageAlternates } from "./locale-config";
import { absoluteUrl, INDEXABLE_POLICY_PATHS, policyLanguageAlternatesFor, sitemapCanonicalPaths } from "./seo-config.mjs";
import { tools } from "./tools-data";

export const dynamic="force-static";

export default function sitemap():MetadataRoute.Sitemap{
  const slugs=tools.map(tool=>tool.slug);
  return sitemapCanonicalPaths(slugs).map(path=>{
    const slug=slugs.find(candidate=>path.endsWith(`/${candidate}/`));
    const policy=INDEXABLE_POLICY_PATHS.find(candidate=>path.endsWith(`/${candidate}/`));
    const alternates=policy?policyLanguageAlternatesFor(policy):languageAlternates(slug||"");
    return {
      url:absoluteUrl(path),
      changeFrequency:"monthly" as const,
      priority:slug?0.8:policy?0.5:1,
      alternates:{languages:Object.fromEntries(Object.entries(alternates).map(([language,url])=>[language,absoluteUrl(url)]))},
    };
  });
}
