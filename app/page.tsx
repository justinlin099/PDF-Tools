import { LocalizedHome, localizedHomeMetadata } from "./localized-route";
export const metadata=localizedHomeMetadata("zh");
export default function Page() { return <LocalizedHome locale="zh" />; }
