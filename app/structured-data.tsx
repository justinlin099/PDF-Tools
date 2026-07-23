import type { Locale } from "./i18n";
import { ui } from "./i18n";
import { localeMeta } from "./locale-config";
import { absoluteUrl, canonicalPath } from "./seo-config.mjs";
import { buildHomeStructuredData, buildToolStructuredData, serializeStructuredData } from "./structured-data-helpers.mjs";
import type { ToolInfo } from "./tools-data";
import { getToolCopy } from "./tools-data";

export function StructuredData({locale,tool}:{locale:Locale;tool?:ToolInfo}){
  const t=ui[locale];
  const copy=tool?getToolCopy(tool,locale):null;
  const url=absoluteUrl(canonicalPath(locale,tool?.slug||""));
  const language=localeMeta[locale].htmlLang;
  const graph=tool&&copy
    ?buildToolStructuredData({url,siteName:t.brand,language,copy})
    :buildHomeStructuredData({url,siteName:t.brand,language,description:t.heroText});
  return <script type="application/ld+json" dangerouslySetInnerHTML={{__html:serializeStructuredData(graph)}}/>;
}
