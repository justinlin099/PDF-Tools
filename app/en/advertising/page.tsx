import type { Metadata } from "next";
import LegalPage from "../../legal-page";
export const metadata:Metadata={title:{absolute:"Advertising & Cookie Notice | Just PDF Tools"},description:"Google AdSense, Offerwall, rewarded advertising, and cookie disclosures for Just PDF Tools.",alternates:{canonical:"/en/advertising",languages:{"zh-Hant":"/advertising",en:"/en/advertising"}}};
export default function Page(){return <LegalPage locale="en" kind="advertising"/>;}
