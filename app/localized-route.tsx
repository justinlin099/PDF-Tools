import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { Locale } from "./i18n";
import { ui } from "./i18n";
import { languageAlternates, localeMeta, locales } from "./locale-config";
import { canonicalPath, metaDescription } from "./seo-config.mjs";
import { HomeView, ToolView } from "./site-components";
import { getTool, getToolCopy, tools } from "./tools-data";

const publicBase=process.env.NEXT_PUBLIC_BASE_PATH||"";
const socialImage=`${publicBase}/og.png`;

function socialMetadata(locale:Locale,{title,description,url,siteName}:{title:string;description:string;url:string;siteName:string}){
  return {
    openGraph:{type:"website" as const,title,description,url,locale:localeMeta[locale].ogLocale,alternateLocale:locales.filter(item=>item!==locale).map(item=>localeMeta[item].ogLocale),siteName,images:[{url:socialImage,width:1536,height:1024,alt:siteName}]},
    twitter:{card:"summary_large_image" as const,title,description,images:[socialImage]},
  };
}

export function localizedHomeMetadata(locale:Locale):Metadata{
  const t=ui[locale],url=canonicalPath(locale),title=`${t.brand} | ${t.heroA} ${t.heroB}`,description=metaDescription(t.heroText);
  return {title:{absolute:title},description,alternates:{canonical:url,languages:languageAlternates()},other:{"content-language":localeMeta[locale].htmlLang},...socialMetadata(locale,{title,description,url,siteName:t.brand})};
}
export function LocalizedHome({locale}:{locale:Locale}){return <HomeView locale={locale}/>}
export function localizedToolParams(){return tools.map(tool=>({tool:tool.slug}))}
export async function localizedToolMetadata(locale:Locale,params:Promise<{tool:string}>):Promise<Metadata>{
  const {tool:slug}=await params,tool=getTool(slug);
  if(!tool)return{};
  const c=getToolCopy(tool,locale),url=canonicalPath(locale,slug),siteName=ui[locale].brand,title=`${c.name} | ${siteName}`,description=metaDescription(c.description);
  return {title:{absolute:title},description,alternates:{canonical:url,languages:languageAlternates(slug)},other:{"content-language":localeMeta[locale].htmlLang},...socialMetadata(locale,{title:c.title,description,url,siteName})};
}
export async function LocalizedTool({locale,params}:{locale:Locale;params:Promise<{tool:string}>}){const {tool:slug}=await params,tool=getTool(slug);if(!tool)notFound();return <ToolView tool={tool} locale={locale}/>}
