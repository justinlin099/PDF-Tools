import type { Metadata } from "next";
import LegalPage from "../legal-page";
export const metadata:Metadata={title:"隱私權政策",description:"Just PDF 小工具的檔案處理、Cookie、Google AdSense 與隱私權說明。",alternates:{canonical:"/privacy",languages:{"zh-Hant":"/privacy",en:"/en/privacy"}}};
export default function Page(){return <LegalPage locale="zh" kind="privacy"/>;}
