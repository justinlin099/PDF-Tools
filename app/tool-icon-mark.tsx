import type { ToolInfo } from "./tools-data";

export default function ToolIconMark({tool,className=""}:{tool:ToolInfo;className?:string}){
  const classes=(...names:string[])=>["tool-icon","vector-icon",...names,className].filter(Boolean).join(" ");
  const webp=tool.slug.includes("webp");
  if(tool.kind==="pdf-image")return <span className={classes("vector-icon--convert",webp?"vector-icon--webp":"")} aria-hidden="true"><span className="vector-doc"><i/><i/><small>PDF</small></span><span className="vector-flow"/><span className="vector-image"><i/>{webp&&<em>W</em>}</span></span>;
  if(tool.kind==="image-pdf")return <span className={classes("vector-icon--convert","vector-icon--reverse",webp?"vector-icon--webp":"")} aria-hidden="true"><span className="vector-image"><i/>{webp&&<em>W</em>}</span><span className="vector-flow"/><span className="vector-doc"><i/><i/><small>PDF</small></span></span>;
  if(tool.kind==="compress")return <span className={classes("vector-icon--compress")} aria-hidden="true"><span className="vector-inward vector-inward--left"/><span className="vector-doc"><i/><i/><small>PDF</small></span><span className="vector-inward vector-inward--right"/></span>;
  if(tool.kind==="merge")return <span className={classes("vector-icon--merge")} aria-hidden="true"><span className="vector-doc vector-doc--back"><i/><i/><small>PDF</small></span><span className="vector-doc vector-doc--front"><i/><i/><small>PDF</small></span><span className="vector-plus"/></span>;
  if(tool.kind==="split")return <span className={classes("vector-icon--split")} aria-hidden="true"><span className="vector-split-half vector-split-half--left"/><span className="vector-split-line"/><span className="vector-split-half vector-split-half--right"/></span>;
  if(tool.kind==="protect"||tool.kind==="unlock")return <span className={classes("vector-icon--security",tool.kind==="unlock"?"vector-icon--unlock":"")} aria-hidden="true"><span className="vector-doc"><i/><i/><small>PDF</small></span><span className="vector-lock"><i/></span></span>;
  if(tool.kind==="watermark")return <span className={classes("vector-icon--watermark")} aria-hidden="true"><span className="vector-doc"><i/><i/><small>PDF</small></span><span className="vector-watermark">W</span></span>;
  const mark=tool.kind==="organize"?"▦":tool.kind==="compare"?"≠":tool.kind==="form"?"☑":tool.kind==="signature"?"✎":tool.kind==="code"?"▤":tool.kind==="ocr"?"A":tool.kind==="rotate"?"↻":tool.kind==="metadata"?"i":tool.kind==="extract-text"?"T":tool.kind==="screenshot"?"▣":"•";
  return <span className={classes("vector-icon--utility",`vector-icon--${tool.kind}`)} aria-hidden="true"><span className="vector-doc"><i/><i/><small>PDF</small></span><span className="vector-utility-mark">{mark}</span></span>;
}
