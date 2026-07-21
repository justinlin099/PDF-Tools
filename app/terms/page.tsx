import type { Metadata } from "next";
import LegalPage from "../legal-page";
export const metadata:Metadata={title:"使用條款",description:"Just PDF 小工具的使用條款與責任說明。",alternates:{canonical:"/terms",languages:{"zh-Hant":"/terms",en:"/en/terms"}}};
export default function Page(){return <LegalPage locale="zh" kind="terms"/>;}
