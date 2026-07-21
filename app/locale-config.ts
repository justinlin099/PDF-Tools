import type { Locale } from "./i18n";
import { hrefFor } from "./i18n";

export const locales:Locale[]=["zh","zh-CN","en","ja","ko","es","fr","de","pt","id","it","nl","pl","ru","tr","vi","th","hi","ne","si","am","ur","bn","sw"];
export const localeMeta:Record<Locale,{hreflang:string;htmlLang:string;label:string}>={
  zh:{hreflang:"zh-Hant",htmlLang:"zh-Hant",label:"繁體中文"},"zh-CN":{hreflang:"zh-Hans",htmlLang:"zh-Hans",label:"简体中文"},en:{hreflang:"en",htmlLang:"en",label:"English"},ja:{hreflang:"ja",htmlLang:"ja",label:"日本語"},ko:{hreflang:"ko",htmlLang:"ko",label:"한국어"},es:{hreflang:"es",htmlLang:"es",label:"Español"},fr:{hreflang:"fr",htmlLang:"fr",label:"Français"},de:{hreflang:"de",htmlLang:"de",label:"Deutsch"},pt:{hreflang:"pt",htmlLang:"pt",label:"Português"},id:{hreflang:"id",htmlLang:"id",label:"Indonesia"},it:{hreflang:"it",htmlLang:"it",label:"Italiano"},nl:{hreflang:"nl",htmlLang:"nl",label:"Nederlands"},pl:{hreflang:"pl",htmlLang:"pl",label:"Polski"},ru:{hreflang:"ru",htmlLang:"ru",label:"Русский"},tr:{hreflang:"tr",htmlLang:"tr",label:"Türkçe"},vi:{hreflang:"vi",htmlLang:"vi",label:"Tiếng Việt"},th:{hreflang:"th",htmlLang:"th",label:"ไทย"},hi:{hreflang:"hi",htmlLang:"hi",label:"हिन्दी"},ne:{hreflang:"ne",htmlLang:"ne",label:"नेपाली"},si:{hreflang:"si",htmlLang:"si",label:"සිංහල"},am:{hreflang:"am",htmlLang:"am",label:"አማርኛ"},ur:{hreflang:"ur",htmlLang:"ur",label:"اردو"},bn:{hreflang:"bn",htmlLang:"bn",label:"বাংলা"},sw:{hreflang:"sw",htmlLang:"sw",label:"Kiswahili"}
};
export const localeDirection=(locale:Locale):"ltr"|"rtl"=>locale==="ur"?"rtl":"ltr";
export function languageAlternates(path=""){const values=Object.fromEntries(locales.map(locale=>[localeMeta[locale].hreflang,hrefFor(locale,path)]));return{...values,"x-default":hrefFor("en",path)}}
