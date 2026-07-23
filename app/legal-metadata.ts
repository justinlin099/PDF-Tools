import type { Metadata } from "next";
import { localeMeta } from "./locale-config";
import { canonicalPath, isIndexablePolicyPath, policyLanguageAlternatesFor } from "./seo-config.mjs";

type LegalLocale="zh"|"en";
type LegalKind="privacy"|"advertising"|"terms";

const publicBase=process.env.NEXT_PUBLIC_BASE_PATH||"";
const socialImage=`${publicBase}/og.png`;

export function legalMetadata(locale:LegalLocale,kind:LegalKind,title:string,description:string):Metadata{
  const siteName=locale==="zh"?"Just PDF 小工具":"Just PDF Tools";
  const url=canonicalPath(locale,kind);
  const isIndexable=isIndexablePolicyPath(kind);
  return {
    title:{absolute:`${title} | ${siteName}`},
    description,
    alternates:{canonical:url,languages:policyLanguageAlternatesFor(kind)},
    robots:{index:isIndexable,follow:true},
    other:{"content-language":localeMeta[locale].htmlLang},
    openGraph:{type:"website",title,description,url,locale:localeMeta[locale].ogLocale,alternateLocale:[localeMeta[locale==="zh"?"en":"zh"].ogLocale],siteName,images:[{url:socialImage,width:1536,height:1024,alt:siteName}]},
    twitter:{card:"summary_large_image",title,description,images:[socialImage]},
  };
}
