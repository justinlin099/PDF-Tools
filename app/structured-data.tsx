import type { Locale } from "./i18n";
import { hrefFor, ui } from "./i18n";
import type { ToolInfo } from "./tools-data";
import { getToolCopy } from "./tools-data";

const siteUrl=process.env.NEXT_PUBLIC_SITE_URL||"https://example.github.io/pdf-tools";
export function StructuredData({locale,tool}:{locale:Locale;tool?:ToolInfo}){const t=ui[locale],copy=tool?getToolCopy(tool,locale):null,url=`${siteUrl}${hrefFor(locale,tool?.slug||"")}`;const graph=tool&&copy?[{"@type":"WebApplication","@id":`${url}#app`,name:copy.name,url,description:copy.description,applicationCategory:"UtilitiesApplication",operatingSystem:"Any",browserRequirements:"JavaScript enabled",offers:{"@type":"Offer",price:"0",priceCurrency:"USD"},isAccessibleForFree:true,creator:{"@type":"Person",name:"JustinLin099",url:"https://github.com/JustinLin099"}},{"@type":"FAQPage",mainEntity:copy.faq.map(item=>({"@type":"Question",name:item.q,acceptedAnswer:{"@type":"Answer",text:item.a}}))}]:[{"@type":"WebSite","@id":`${url}#website`,name:t.brand,url,description:t.heroText,inLanguage:locale,publisher:{"@type":"Person",name:"JustinLin099",url:"https://github.com/JustinLin099"}}];return <script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify({"@context":"https://schema.org","@graph":graph}).replace(/</g,"\\u003c")}}/>}
