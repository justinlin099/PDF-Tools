import type { MetadataRoute } from "next";
import { getSiteOrigin } from "./seo-config.mjs";

export const dynamic="force-static";

export default function robots():MetadataRoute.Robots{
  const origin=getSiteOrigin();
  return {rules:{userAgent:"*",allow:"/"},sitemap:`${origin}/sitemap.xml`,host:origin};
}
