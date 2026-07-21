import type { Metadata } from "next";
import LegalPage from "../../legal-page";
export const metadata:Metadata={title:{absolute:"Terms of Use | Just PDF Tools"},description:"Terms for using Just PDF Tools.",alternates:{canonical:"/en/terms",languages:{"zh-Hant":"/terms",en:"/en/terms"}}};
export default function Page(){return <LegalPage locale="en" kind="terms"/>;}
