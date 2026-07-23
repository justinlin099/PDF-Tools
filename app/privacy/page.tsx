import LegalPage from "../legal-page";
import { legalMetadata } from "../legal-metadata";
export const metadata=legalMetadata("zh","privacy","隱私權政策","Just PDF 小工具的檔案處理、Cookie、Google AdSense 與隱私權說明。");
export default function Page(){return <LegalPage locale="zh" kind="privacy"/>;}
