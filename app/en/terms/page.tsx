import LegalPage from "../../legal-page";
import { legalMetadata } from "../../legal-metadata";
export const metadata=legalMetadata("en","terms","Terms of Use","Terms for using Just PDF Tools.");
export default function Page(){return <LegalPage locale="en" kind="terms"/>;}
