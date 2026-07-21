import { LocalizedTool, localizedToolMetadata, localizedToolParams } from "../../localized-route";
export const dynamicParams=false;
export const generateStaticParams=localizedToolParams;
export function generateMetadata({params}:{params:Promise<{tool:string}>}){return localizedToolMetadata("sw",params)}
export default function Page({params}:{params:Promise<{tool:string}>}){return <LocalizedTool locale="sw" params={params}/>}
