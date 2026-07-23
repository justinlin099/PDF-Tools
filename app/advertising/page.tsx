import LegalPage from "../legal-page";
import { legalMetadata } from "../legal-metadata";
export const metadata=legalMetadata("zh","advertising","廣告與 Cookie 聲明","Just PDF 小工具的 Google AdSense、Offerwall、獎勵式廣告與 Cookie 聲明。");
export default function Page(){return <LegalPage locale="zh" kind="advertising"/>;}
