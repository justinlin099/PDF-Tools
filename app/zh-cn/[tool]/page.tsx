import { LocalizedTool, localizedToolMetadata, localizedToolParams } from "../../localized-route";
export const dynamicParams=false;export const generateStaticParams=localizedToolParams;
export function generateMetadata({params}:{params:Promise<{tool:string}>}){return localizedToolMetadata("zh-CN",params)}
export default function Page({params}:{params:Promise<{tool:string}>}){return <LocalizedTool locale="zh-CN" params={params}/>}
