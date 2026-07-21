import type { MetadataRoute } from "next";
import { hrefFor } from "./i18n";
import { languageAlternates, locales } from "./locale-config";
import { tools } from "./tools-data";
export const dynamic="force-static";
export default function sitemap():MetadataRoute.Sitemap{const base=process.env.NEXT_PUBLIC_SITE_URL||"https://example.github.io/pdf-tools",absoluteAlternates=(path="")=>Object.fromEntries(Object.entries(languageAlternates(path)).map(([language,url])=>[language,`${base}${url}`])),localized=locales.flatMap(locale=>[hrefFor(locale),...tools.map(tool=>hrefFor(locale,tool.slug))]),policies=["privacy","advertising","terms"].flatMap(path=>[`/${path}`,`/en/${path}`]);return[...localized,...policies].map(path=>{const slug=tools.find(tool=>path.endsWith(`/${tool.slug}`))?.slug||"";return{url:`${base}${path}`,changeFrequency:"monthly" as const,priority:slug?.length?0.8:path.includes("privacy")||path.includes("terms")||path.includes("advertising")?0.5:1,...(!policies.includes(path)?{alternates:{languages:absoluteAlternates(slug)}}:{})}})}
