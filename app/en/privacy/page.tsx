import type { Metadata } from "next";
import LegalPage from "../../legal-page";
export const metadata:Metadata={title:{absolute:"Privacy Policy | Just PDF Tools"},description:"How Just PDF Tools handles local files, cookies, Google AdSense, and privacy.",alternates:{canonical:"/en/privacy",languages:{"zh-Hant":"/privacy",en:"/en/privacy"}}};
export default function Page(){return <LegalPage locale="en" kind="privacy"/>;}
