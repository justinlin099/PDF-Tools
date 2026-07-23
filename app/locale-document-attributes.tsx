import { getLocaleDefinition, LOCALE_DEFINITIONS } from "./seo-config.mjs";

export default function LocaleDocumentAttributes(){
  const segmentAttributes=Object.fromEntries(LOCALE_DEFINITIONS.filter(definition=>definition.segment).map(definition=>[definition.segment,[definition.htmlLang,definition.direction]]));
  const fallback=getLocaleDefinition("zh");
  const script=`(()=>{const m=${JSON.stringify(segmentAttributes)};const s=location.pathname.split('/').filter(Boolean);const a=s.map(x=>m[x]).find(Boolean)||${JSON.stringify([fallback.htmlLang,fallback.direction])};document.documentElement.lang=a[0];document.documentElement.dir=a[1]})()`;
  return <script id="locale-document-attributes" dangerouslySetInnerHTML={{__html:script.replace(/</g,"\\u003c")}}/>;
}
