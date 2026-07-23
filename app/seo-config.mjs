export const DEFAULT_SITE_ORIGIN = "https://pdf.justinl.in";

export const LOCALE_DEFINITIONS = Object.freeze([
  { locale: "zh", segment: "", hreflang: "zh-Hant", htmlLang: "zh-Hant", ogLocale: "zh_TW", direction: "ltr", label: "繁體中文", font: "Noto Sans TC" },
  { locale: "zh-CN", segment: "zh-cn", hreflang: "zh-Hans", htmlLang: "zh-Hans", ogLocale: "zh_CN", direction: "ltr", label: "简体中文", font: "Noto Sans SC" },
  { locale: "en", segment: "en", hreflang: "en", htmlLang: "en", ogLocale: "en_US", direction: "ltr", label: "English", font: "Noto Sans" },
  { locale: "ja", segment: "ja", hreflang: "ja", htmlLang: "ja", ogLocale: "ja_JP", direction: "ltr", label: "日本語", font: "Noto Sans JP" },
  { locale: "ko", segment: "ko", hreflang: "ko", htmlLang: "ko", ogLocale: "ko_KR", direction: "ltr", label: "한국어", font: "Noto Sans KR" },
  { locale: "es", segment: "es", hreflang: "es", htmlLang: "es", ogLocale: "es_ES", direction: "ltr", label: "Español", font: "Noto Sans" },
  { locale: "fr", segment: "fr", hreflang: "fr", htmlLang: "fr", ogLocale: "fr_FR", direction: "ltr", label: "Français", font: "Noto Sans" },
  { locale: "de", segment: "de", hreflang: "de", htmlLang: "de", ogLocale: "de_DE", direction: "ltr", label: "Deutsch", font: "Noto Sans" },
  { locale: "pt", segment: "pt", hreflang: "pt", htmlLang: "pt", ogLocale: "pt_PT", direction: "ltr", label: "Português", font: "Noto Sans" },
  { locale: "id", segment: "id", hreflang: "id", htmlLang: "id", ogLocale: "id_ID", direction: "ltr", label: "Indonesia", font: "Noto Sans" },
  { locale: "it", segment: "it", hreflang: "it", htmlLang: "it", ogLocale: "it_IT", direction: "ltr", label: "Italiano", font: "Noto Sans" },
  { locale: "nl", segment: "nl", hreflang: "nl", htmlLang: "nl", ogLocale: "nl_NL", direction: "ltr", label: "Nederlands", font: "Noto Sans" },
  { locale: "pl", segment: "pl", hreflang: "pl", htmlLang: "pl", ogLocale: "pl_PL", direction: "ltr", label: "Polski", font: "Noto Sans" },
  { locale: "ru", segment: "ru", hreflang: "ru", htmlLang: "ru", ogLocale: "ru_RU", direction: "ltr", label: "Русский", font: "Noto Sans" },
  { locale: "tr", segment: "tr", hreflang: "tr", htmlLang: "tr", ogLocale: "tr_TR", direction: "ltr", label: "Türkçe", font: "Noto Sans" },
  { locale: "vi", segment: "vi", hreflang: "vi", htmlLang: "vi", ogLocale: "vi_VN", direction: "ltr", label: "Tiếng Việt", font: "Noto Sans" },
  { locale: "th", segment: "th", hreflang: "th", htmlLang: "th", ogLocale: "th_TH", direction: "ltr", label: "ไทย", font: "Noto Sans Thai" },
  { locale: "hi", segment: "hi", hreflang: "hi", htmlLang: "hi", ogLocale: "hi_IN", direction: "ltr", label: "हिन्दी", font: "Noto Sans Devanagari" },
  { locale: "ne", segment: "ne", hreflang: "ne", htmlLang: "ne", ogLocale: "ne_NP", direction: "ltr", label: "नेपाली", font: "Noto Sans Devanagari" },
  { locale: "si", segment: "si", hreflang: "si", htmlLang: "si", ogLocale: "si_LK", direction: "ltr", label: "සිංහල", font: "Noto Sans Sinhala" },
  { locale: "am", segment: "am", hreflang: "am", htmlLang: "am", ogLocale: "am_ET", direction: "ltr", label: "አማርኛ", font: "Noto Sans Ethiopic" },
  { locale: "ur", segment: "ur", hreflang: "ur", htmlLang: "ur", ogLocale: "ur_PK", direction: "rtl", label: "اردو", font: "Noto Sans Arabic" },
  { locale: "bn", segment: "bn", hreflang: "bn", htmlLang: "bn", ogLocale: "bn_BD", direction: "ltr", label: "বাংলা", font: "Noto Sans Bengali" },
  { locale: "sw", segment: "sw", hreflang: "sw", htmlLang: "sw", ogLocale: "sw_KE", direction: "ltr", label: "Kiswahili", font: "Noto Sans" },
].map(definition => Object.freeze(definition)));

export const INDEXABLE_POLICY_PATHS = Object.freeze(["advertising"]);
export const NOINDEX_POLICY_PATHS = Object.freeze(["privacy", "terms"]);

export function isIndexablePolicyPath(path) {
  return INDEXABLE_POLICY_PATHS.includes(path);
}

export function getSiteOrigin() {
  return (process.env.NEXT_PUBLIC_SITE_URL || DEFAULT_SITE_ORIGIN).replace(/\/+$/, "");
}

export function getLocaleDefinition(locale) {
  const definition = LOCALE_DEFINITIONS.find(candidate => candidate.locale === locale);
  if (!definition) throw new RangeError(`Unsupported locale: ${locale}`);
  return definition;
}

export function localeHref(locale, path = "") {
  const clean = path.replace(/^\/+/, "");
  const { segment } = getLocaleDefinition(locale);
  return segment ? `/${segment}${clean ? `/${clean}` : ""}` : `/${clean}`;
}

export function canonicalPath(locale, path = "") {
  const pathname = path.split(/[?#]/, 1)[0].replace(/^\/+|\/+$/g, "");
  const { segment } = getLocaleDefinition(locale);
  const route = [segment, pathname].filter(Boolean).join("/");
  return route ? `/${route}/` : "/";
}

export function absoluteUrl(path = "/") {
  return `${getSiteOrigin()}${path.startsWith("/") ? path : `/${path}`}`;
}

export function metaDescription(text, maxLength = 160) {
  const normalized=text.replace(/\s+/g," ").trim();
  if(normalized.length<=maxLength)return normalized;
  const clipped=normalized.slice(0,maxLength-1).replace(/\s+\S*$/u,"").trimEnd();
  return `${clipped||normalized.slice(0,maxLength-1).trimEnd()}…`;
}

export function languageAlternatesFor(path = "") {
  const alternates = Object.fromEntries(LOCALE_DEFINITIONS.map(definition => [definition.hreflang, canonicalPath(definition.locale, path)]));
  return { ...alternates, "x-default": canonicalPath("en", path) };
}

export function policyLanguageAlternatesFor(path) {
  return { "zh-Hant": canonicalPath("zh",path), en: canonicalPath("en",path), "x-default": canonicalPath("en",path) };
}

export function localizedCanonicalPaths(toolSlugs) {
  return LOCALE_DEFINITIONS.flatMap(definition => [
    canonicalPath(definition.locale),
    ...toolSlugs.map(slug => canonicalPath(definition.locale, slug)),
  ]);
}

export function sitemapCanonicalPaths(toolSlugs) {
  const localized = localizedCanonicalPaths(toolSlugs);
  const policies = INDEXABLE_POLICY_PATHS.flatMap(path => [canonicalPath("zh", path), canonicalPath("en", path)]);
  return [...localized, ...policies];
}

export function documentAttributesForPath(pathname) {
  const segments = pathname.split("/").filter(Boolean);
  const definition = LOCALE_DEFINITIONS.find(candidate => candidate.segment && segments.includes(candidate.segment)) || getLocaleDefinition("zh");
  return { lang: definition.htmlLang, dir: definition.direction };
}
