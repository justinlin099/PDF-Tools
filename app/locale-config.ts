import type { Locale } from "./i18n";
import { languageAlternatesFor, LOCALE_DEFINITIONS } from "./seo-config.mjs";

type LocaleMetadata = {
  hreflang: string;
  htmlLang: string;
  ogLocale: string;
  label: string;
  font: string;
  direction: "ltr" | "rtl";
};

export const locales = LOCALE_DEFINITIONS.map(definition => definition.locale) as Locale[];

export const localeMeta = Object.fromEntries(LOCALE_DEFINITIONS.map(definition => [definition.locale, {
  hreflang: definition.hreflang,
  htmlLang: definition.htmlLang,
  ogLocale: definition.ogLocale,
  label: definition.label,
  font: definition.font,
  direction: definition.direction,
}])) as Record<Locale, LocaleMetadata>;

export const localeDirection = (locale: Locale): "ltr" | "rtl" => localeMeta[locale].direction;

export function languageAlternates(path = "") {
  return languageAlternatesFor(path);
}
