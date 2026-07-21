import type { Metadata } from "next";
import LegalPage from "../legal-page";
export const metadata:Metadata={title:"廣告與 Cookie 聲明",description:"Just PDF 小工具的 Google AdSense、Offerwall、獎勵式廣告與 Cookie 聲明。",alternates:{canonical:"/advertising",languages:{"zh-Hant":"/advertising",en:"/en/advertising"}}};
export default function Page(){return <LegalPage locale="zh" kind="advertising"/>;}
