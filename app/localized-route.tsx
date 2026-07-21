import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { Locale } from "./i18n";
import { hrefFor, ui } from "./i18n";
import { languageAlternates, localeMeta } from "./locale-config";
import { HomeView, ToolView } from "./site-components";
import { getTool, getToolCopy, tools } from "./tools-data";

export function localizedHomeMetadata(locale:Locale):Metadata{const t=ui[locale],url=hrefFor(locale);return{title:{absolute:`${t.brand} | ${t.heroA} ${t.heroB}`},description:t.heroText,alternates:{canonical:url,languages:languageAlternates()},openGraph:{title:t.brand,description:t.heroText,url,locale:localeMeta[locale].htmlLang,siteName:t.brand}}}
export function LocalizedHome({locale}:{locale:Locale}){return <HomeView locale={locale}/>}
export function localizedToolParams(){return tools.map(tool=>({tool:tool.slug}))}
export async function localizedToolMetadata(locale:Locale,params:Promise<{tool:string}>):Promise<Metadata>{const {tool:slug}=await params,tool=getTool(slug);if(!tool)return{};const c=getToolCopy(tool,locale),url=hrefFor(locale,slug);return{title:{absolute:`${c.name} | ${ui[locale].brand}`},description:c.description,alternates:{canonical:url,languages:languageAlternates(slug)},openGraph:{title:c.title,description:c.description,url,locale:localeMeta[locale].htmlLang,siteName:ui[locale].brand}}}
export async function LocalizedTool({locale,params}:{locale:Locale;params:Promise<{tool:string}>}){const {tool:slug}=await params,tool=getTool(slug);if(!tool)notFound();return <ToolView tool={tool} locale={locale}/>}
