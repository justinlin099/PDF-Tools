import LegalPage from "../legal-page";
import { legalMetadata } from "../legal-metadata";
export const metadata=legalMetadata("zh","terms","使用條款","Just PDF 小工具的使用條款與責任說明。");
export default function Page(){return <LegalPage locale="zh" kind="terms"/>;}
