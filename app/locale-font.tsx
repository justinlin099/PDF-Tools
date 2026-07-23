import type { Locale } from "./i18n";
import { localeMeta } from "./locale-config";

export default function LocaleFont({locale}:{locale:Locale}){
  const family=localeMeta[locale].font.replaceAll(" ","+");
  const href=`https://fonts.googleapis.com/css2?family=${family}:wght@400;500;600;700;800;900&display=swap`;
  return <link rel="stylesheet" href={href} precedence="locale-font"/>;
}
