import type { Locale } from "./i18n";

const notoSansFamily:Record<Locale,string>={
  zh:"Noto Sans TC",
  "zh-CN":"Noto Sans SC",
  en:"Noto Sans",
  ja:"Noto Sans JP",
  ko:"Noto Sans KR",
  es:"Noto Sans",
  fr:"Noto Sans",
  de:"Noto Sans",
  pt:"Noto Sans",
  id:"Noto Sans",
  it:"Noto Sans",
  nl:"Noto Sans",
  pl:"Noto Sans",
  ru:"Noto Sans",
  tr:"Noto Sans",
  vi:"Noto Sans",
  th:"Noto Sans Thai",
  hi:"Noto Sans Devanagari",
  ne:"Noto Sans Devanagari",
  si:"Noto Sans Sinhala",
  am:"Noto Sans Ethiopic",
  ur:"Noto Sans Arabic",
  bn:"Noto Sans Bengali",
  sw:"Noto Sans",
};

export default function LocaleFont({locale}:{locale:Locale}){
  const family=notoSansFamily[locale].replaceAll(" ","+");
  const href=`https://fonts.googleapis.com/css2?family=${family}:wght@400;500;600;700;800;900&display=swap`;
  return <link rel="stylesheet" href={href} precedence="locale-font"/>;
}
