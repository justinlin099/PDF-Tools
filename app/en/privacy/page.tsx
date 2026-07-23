import LegalPage from "../../legal-page";
import { legalMetadata } from "../../legal-metadata";
export const metadata=legalMetadata("en","privacy","Privacy Policy","How Just PDF Tools handles local files, cookies, Google AdSense, and privacy.");
export default function Page(){return <LegalPage locale="en" kind="privacy"/>;}
