import { LocalizedTool, localizedToolMetadata, localizedToolParams } from "../../localized-route";
export const dynamicParams=false;
export const generateStaticParams=localizedToolParams;
export function generateMetadata({params}:{params:Promise<{tool:string}>}){return localizedToolMetadata("ur",params)}
export default function Page({params}:{params:Promise<{tool:string}>}){return <LocalizedTool locale="ur" params={params}/>}
