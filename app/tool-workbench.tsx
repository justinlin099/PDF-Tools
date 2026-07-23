"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { DragEvent } from "react";
import type { Locale } from "./i18n";
import { hrefFor, ui } from "./i18n";
import { localeDirection, localeMeta } from "./locale-config";
import type { ToolInfo } from "./tools-data";
import { requestRewardedAd } from "./rewarded-ad";
import ToolIconMark from "./tool-icon-mark";
import { recompressEmbeddedJpegs } from "./jpeg-pdf-compressor";
import PdfExtraWorkbench from "./pdf-extra-workbench";
import PdfOrganizerWorkbench from "./pdf-organizer-workbench";
import PdfCompareWorkbench from "./pdf-compare-workbench";
import PdfFormWorkbench from "./pdf-form-workbench";
import PdfSignatureWorkbench from "./pdf-signature-workbench";
import PdfCodeWorkbench from "./pdf-code-workbench";
import PdfOcrWorkbench from "./pdf-ocr-workbench";
import PdfMergeWorkbench from "./pdf-merge-workbench";
import PdfWatermarkWorkbench from "./pdf-watermark-workbench";
import { parsePageSelection } from "./pdf-extra-helpers.mjs";
import { getCompressionCopy, getImageCompressionPreset, selectCompressionResult } from "./compression-helpers.mjs";
import { PDF_SECURITY_FAILURES, PDF_SECURITY_ISSUES, buildProtectQpdfArgs, buildUnlockQpdfArgs, classifyPdfSecurityError, getQpdfAssetUrls, pdfSecurityErrorMessage, securityPasswordIssue } from "./pdf-security-helpers.mjs";
import { PDF_TASKS, PdfResourceError, assertPdfOutputBudget, assertPdfPageBudget, getPdfTaskLimits, pdfResourceErrorMessage, validatePdfTaskFile } from "./pdf-resource-helpers.mjs";
import { assertInputBudget as enforceInputBudget, FileProcessingError, formatBytes as bytes, getMemoryProfile, imageLoadMessage, imagePageSize, isEncryptedPdfError, isMemoryError, loadPdfFile, mergePdfFiles, parseSplitGroups, pdfLoadMessage, qpdfCompressionArgs, safeScale } from "./processing-helpers.mjs";

const save = (data: BlobPart | Uint8Array, type: string, name: string) => { const part: BlobPart=data instanceof Uint8Array ? data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength) as ArrayBuffer : data; const url=URL.createObjectURL(new Blob([part],{type})); const a=document.createElement("a"); a.href=url; a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000); };
const deviceMemory=()=>typeof navigator!=="undefined"&&"deviceMemory" in navigator?Number((navigator as Navigator&{deviceMemory?:number}).deviceMemory)||4:4;
const memoryProfile=()=>getMemoryProfile(deviceMemory());
const safeRenderScale=(width:number,height:number,requested:number)=>safeScale(width,height,requested,memoryProfile().maxCanvasPixels);
const releaseCanvas=(canvas:HTMLCanvasElement)=>{canvas.width=1;canvas.height=1};
const yieldToBrowser=()=>new Promise<void>(resolve=>setTimeout(resolve,0));
const assertInputBudget=(files:File[],locale:Locale)=>enforceInputBudget(files,locale,deviceMemory());
const resourceFailure=(error:unknown,file:File,locale:Locale):never=>{if(error instanceof PdfResourceError)throw new Error(`USER:${pdfResourceErrorMessage(error,locale,file.name)}`);throw error};
const validateTaskFile=(file:File,task:string,locale:Locale)=>{try{return validatePdfTaskFile(file,task,deviceMemory())}catch(error){return resourceFailure(error,file,locale)}};
const validateTaskPages=(file:File,pages:number,task:string,locale:Locale)=>{try{return assertPdfPageBudget(pages,task,deviceMemory())}catch(error){return resourceFailure(error,file,locale)}};
const validateTaskOutput=(file:File,size:number,limits:ReturnType<typeof getPdfTaskLimits>,locale:Locale)=>{try{return assertPdfOutputBudget(size,limits)}catch(error){return resourceFailure(error,file,locale)}};
const saveCompressionResult=(original:File,candidate:Uint8Array)=>{const result=selectCompressionResult(original.size,candidate.byteLength);save(result.useCandidate?candidate:original,"application/pdf","compressed.pdf");return result};
async function createLocalQpdfRunner(timeoutMs=60000){const {createQpdfRunner}=await import("qpdf-run");const assets=getQpdfAssetUrls(window.location.origin,process.env.NEXT_PUBLIC_BASE_PATH||"");return createQpdfRunner({...assets,timeoutMs});}

type ImageCompressionStrength="high"|"balanced"|"smaller";
type CompressionResult=ReturnType<typeof selectCompressionResult>;

export default function ToolWorkbench(props: { tool: ToolInfo; locale: Locale }) {
  if (props.tool.kind === "merge") return <PdfMergeWorkbench locale={props.locale}/>;
  if (props.tool.kind === "watermark") return <PdfWatermarkWorkbench locale={props.locale}/>;
  if (props.tool.kind === "ocr") return <PdfOcrWorkbench locale={props.locale}/>;
  if (props.tool.kind === "code") return <PdfCodeWorkbench locale={props.locale}/>;
  if (props.tool.kind === "signature") return <PdfSignatureWorkbench locale={props.locale}/>;
  if (props.tool.kind === "form") return <PdfFormWorkbench locale={props.locale}/>;
  if (props.tool.kind === "compare") return <PdfCompareWorkbench locale={props.locale}/>;
  if (props.tool.kind === "organize") return <PdfOrganizerWorkbench locale={props.locale}/>;
  if (props.tool.kind === "rotate" || props.tool.kind === "metadata" || props.tool.kind === "extract-text" || props.tool.kind === "screenshot") {
    return <PdfExtraWorkbench kind={props.tool.kind} locale={props.locale}/>;
  }
  return <StandardToolWorkbench {...props}/>;
}

function StandardToolWorkbench({ tool, locale }: { tool: ToolInfo; locale: Locale }) {
  const t=ui[locale], compressionCopy=getCompressionCopy(locale), input=useRef<HTMLInputElement>(null); const [files,setFiles]=useState<File[]>([]); const [fileIssues,setFileIssues]=useState<Map<File,string>>(()=>new Map()); const [checkingFiles,setCheckingFiles]=useState<Set<File>>(()=>new Set()); const [status,setStatus]=useState(""); const [busy,setBusy]=useState(false); const [quality,setQuality]=useState(()=>tool.kind==="pdf-image"?"standard":tool.kind==="compress"?"maximum":"balanced"); const [splitMode,setSplitMode]=useState<"each"|"ranges"|"extract"|"every">("each"); const [splitRanges,setSplitRanges]=useState(""); const [splitEvery,setSplitEvery]=useState(2); const [draggedIndex,setDraggedIndex]=useState<number|null>(null); const [password,setPassword]=useState(""); const [confirmPassword,setConfirmPassword]=useState(""); const [highUnlocked,setHighUnlocked]=useState(false); const [pendingQuality,setPendingQuality]=useState("high"); const [rewardPrompt,setRewardPrompt]=useState(false); const [rewardState,setRewardState]=useState<"idle"|"loading"|"unavailable">("idle"); const [imageCompressionStrength,setImageCompressionStrength]=useState<ImageCompressionStrength>("balanced"); const [compressionResult,setCompressionResult]=useState<CompressionResult|null>(null);
  const [pdfDpi,setPdfDpi]=useState(150); const [pdfImageQuality,setPdfImageQuality]=useState(90); const [pdfPageRange,setPdfPageRange]=useState("all"); const [imagePageMode,setImagePageMode]=useState<"image"|"a4"|"letter"|"legal"|"custom">("image"); const [customPageWidth,setCustomPageWidth]=useState(210); const [customPageHeight,setCustomPageHeight]=useState(297);
  const [ownerPassword,setOwnerPassword]=useState(""); const [allowPrint,setAllowPrint]=useState(true); const [allowCopy,setAllowCopy]=useState(true); const [allowModify,setAllowModify]=useState(true);
  const rewardedAdUnit=process.env.NEXT_PUBLIC_GAM_REWARDED_AD_UNIT?.trim()||""; const rewardedConfigured=/^\/\d+\/.+/.test(rewardedAdUnit)&&process.env.NEXT_PUBLIC_ADSENSE_CONSENT_READY==="true";
  const canReorder=tool.kind==="image-pdf"||tool.kind==="merge";
  const validateMergePdfs=async(candidates:File[])=>{setCheckingFiles(current=>new Set([...current,...candidates]));try{const {PDFDocument}=await import("pdf-lib");for(const file of candidates){try{await loadPdfFile(PDFDocument,file,locale);setFileIssues(current=>{const next=new Map(current);next.delete(file);return next})}catch(error){if(error instanceof FileProcessingError)setFileIssues(current=>new Map(current).set(file,error.reason));else console.error(error)}finally{setCheckingFiles(current=>{const next=new Set(current);next.delete(file);return next});await yieldToBrowser()}}}catch(error){console.error(error);setCheckingFiles(current=>{const next=new Set(current);candidates.forEach(file=>next.delete(file));return next})}};
  const add=(list:FileList|null)=>{if(!list)return;const added=Array.from(list),accepted=tool.kind==="image-pdf"||tool.kind==="merge"?added:added.slice(0,1);setFiles(current=>tool.kind==="image-pdf"||tool.kind==="merge"?[...current,...accepted]:accepted);setFileIssues(current=>tool.kind==="image-pdf"||tool.kind==="merge"?new Map(current):new Map());setStatus("");setCompressionResult(null);if(tool.kind==="merge")void validateMergePdfs(accepted)};
  const drop=(e:DragEvent)=>{e.preventDefault();add(e.dataTransfer.files)};
  const moveFile=(from:number,to:number)=>{if(from===to||to<0||to>=files.length)return;setFiles(current=>{const next=[...current];const [moved]=next.splice(from,1);next.splice(to,0,moved);return next});setDraggedIndex(null)};
  const chooseQuality=(value:string)=>{setCompressionResult(null);const requiresReward=tool.kind==="pdf-image"?value==="high":tool.kind==="compress"?value!=="maximum":false;if(!requiresReward||highUnlocked){setQuality(value);return}setPendingQuality(value);setRewardState("idle");setRewardPrompt(true)};
  const choosePdfDpi=(value:number)=>{if(value!==300||highUnlocked){setPdfDpi(value);return}setPendingQuality(String(value));setRewardState("idle");setRewardPrompt(true)};
  const closeRewardPrompt=()=>{if(tool.kind==="pdf-image"){setPdfDpi(150);setQuality(JSON.stringify({dpi:150,imageQuality:pdfImageQuality,pageRange:pdfPageRange}))}setRewardPrompt(false)};
  const unlockRewardedFeature=()=>{setHighUnlocked(true);if(tool.kind==="pdf-image")setPdfDpi(Number(pendingQuality)||300);else setQuality(pendingQuality);setRewardPrompt(false)};
  const watchRewardedAd=async()=>{if(!rewardedConfigured){unlockRewardedFeature();setStatus(t.rewardSetupReady);return}setRewardState("loading");const result=await requestRewardedAd(rewardedAdUnit);if(result==="granted"){unlockRewardedFeature();setStatus(tool.kind==="compress"?t.rewardCompressReady:t.rewardImageReady)}else setRewardState("unavailable")};
  // closeRewardPrompt intentionally captures the current pending conversion settings.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(()=>{if(!rewardPrompt)return;const previous=document.body.style.overflow;document.body.style.overflow="hidden";const close=(event:KeyboardEvent)=>{if(event.key==="Escape"&&rewardState!=="loading")closeRewardPrompt()};window.addEventListener("keydown",close);return()=>{document.body.style.overflow=previous;window.removeEventListener("keydown",close)}},[rewardPrompt,rewardState]);
  useEffect(()=>{if(tool.kind==="pdf-image")setQuality(JSON.stringify({dpi:pdfDpi,imageQuality:pdfImageQuality,pageRange:pdfPageRange}))},[tool.kind,pdfDpi,pdfImageQuality,pdfPageRange]);
  useEffect(()=>{if(tool.kind==="image-pdf")setQuality(JSON.stringify({pageMode:imagePageMode,customWidth:customPageWidth,customHeight:customPageHeight}))},[tool.kind,imagePageMode,customPageWidth,customPageHeight]);
  const run=async()=>{if(!files.length){setStatus(t.selectFirst);return}if(files.some(file=>checkingFiles.has(file)||fileIssues.has(file))){setStatus("");return}if(tool.kind==="protect"||tool.kind==="unlock"){const issue=securityPasswordIssue(tool.kind,password,confirmPassword);if(issue){setStatus(issue===PDF_SECURITY_ISSUES.passwordMismatch?t.passwordMismatch:t.passwordRequired);return}}if(tool.kind==="split"&&(splitMode==="ranges"||splitMode==="extract")&&!/^\s*\d+(?:\s*-\s*\d+)?(?:\s*,\s*\d+(?:\s*-\s*\d+)?)*\s*$/.test(splitRanges)){setStatus(t.splitInvalid);return}setCompressionResult(null);setBusy(true);setStatus(t.working);try{assertInputBudget(files,locale);const result=await processFiles(tool,files,quality,{password,ownerPassword,allowPrint,allowCopy,allowModify,locale,splitMode,splitRanges,splitEvery,imageCompressionStrength});if(result)setCompressionResult(result);setStatus(t.ready)}catch(e){console.error(e);if(e instanceof FileProcessingError){setFileIssues(current=>new Map(current).set(e.file,e.reason));setStatus("")}else setStatus(e instanceof Error&&e.message.startsWith("USER:")?e.message.slice(5):isMemoryError(e)?t.memoryError:t.error)}finally{setBusy(false)}};
  return <div className="workbench"><div className="dropzone" onDragOver={e=>e.preventDefault()} onDrop={drop} onClick={()=>input.current?.click()} role="button" tabIndex={0} onKeyDown={e=>{if(e.key==="Enter"||e.key===" ")input.current?.click()}}><input ref={input} type="file" accept={tool.accept} multiple={canReorder} onChange={e=>{add(e.target.files);e.currentTarget.value=""}} /><ToolIconMark tool={tool} className="upload-icon"/><strong>{canReorder&&files.length?t.addMore:t.drop}</strong><small>{t.browse}</small></div>
    {files.length>0&&<div className={`file-list${canReorder?" file-list--sortable":""}`}><label>{t.selected}</label>{canReorder&&<p className="file-list-hint">{tool.kind==="image-pdf"?t.imageReorderHint:t.reorderHint}</p>}{files.map((f,i)=>{const issue=fileIssues.get(f),checking=checkingFiles.has(f),canUnlock=Boolean(issue&&(issue.includes("PDF 解鎖")||issue.includes("PDF Unlock")));return <div className={`${draggedIndex===i?"is-dragging ":""}${issue?"file-item--error":checking?"file-item--checking":""}`} draggable={canReorder&&!issue&&!checking} onDragStart={()=>setDraggedIndex(i)} onDragEnd={()=>setDraggedIndex(null)} onDragOver={e=>{if(canReorder)e.preventDefault()}} onDrop={e=>{e.preventDefault();if(draggedIndex!==null)moveFile(draggedIndex,i)}} key={`${f.name}-${f.size}-${f.lastModified}-${i}`}>{canReorder&&<span className="drag-handle" aria-hidden="true">⠿</span>}<span className="file-badge">{issue?"!":f.name.split(".").pop()?.toUpperCase()}</span><p><b>{f.name}</b><small>{bytes(f.size)}</small>{checking&&<small className="file-checking">{t.checkingPdf}</small>}{issue&&<small className="file-error" role="alert">{issue}{canUnlock&&<Link className="file-error-link" href={hrefFor(locale,"unlock-pdf")}>{locale==="zh"?"前往 PDF 解鎖":"Open PDF Unlock"}<span aria-hidden="true">→</span></Link>}</small>}</p><span className="file-actions">{canReorder&&<><button disabled={i===0||Boolean(issue)||checking} onClick={()=>moveFile(i,i-1)} aria-label={locale==="zh"?"向上移動":"Move up"}>↑</button><button disabled={i===files.length-1||Boolean(issue)||checking} onClick={()=>moveFile(i,i+1)} aria-label={locale==="zh"?"向下移動":"Move down"}>↓</button></>}<button onClick={()=>{setFiles(x=>x.filter((_,j)=>i!==j));setFileIssues(current=>{const next=new Map(current);next.delete(f);return next});setCompressionResult(null)}} aria-label={t.remove}>×</button></span></div>})}</div>}
    {tool.kind==="compress"&&<div className="settings settings--compression"><label>{t.compression}</label><div className="segmented segmented--compression">{[["maximum",t.maximum],["clear",`${t.clear}${highUnlocked?" ✓":" · AD"}`],["balanced",`${t.balanced}${highUnlocked?" ✓":" · AD"}`],["compact",`${t.compact}${highUnlocked?" ✓":" · AD"}`],["smallest",`${t.smallest}${highUnlocked?" ✓":" · AD"}`]].map(([v,l])=><button className={quality===v?"active":""} onClick={()=>chooseQuality(v)} key={v}>{l}</button>)}</div><p className={`compression-hint${quality!=="maximum"&&quality!=="clear"?" compression-hint--raster":""}`}>{quality==="maximum"?t.compressionLosslessHint:quality==="clear"?t.compressionVectorHint:t.compressionRasterHint}</p>{quality==="clear"&&<div className="image-compression-strength"><label>{compressionCopy.imageStrength}</label><div>{(["high","balanced","smaller"] as const).map(value=>{const title=value==="high"?compressionCopy.imageHigh:value==="balanced"?compressionCopy.imageBalanced:compressionCopy.imageSmaller;const hint=value==="high"?compressionCopy.imageHighHint:value==="balanced"?compressionCopy.imageBalancedHint:compressionCopy.imageSmallerHint;return <button type="button" className={imageCompressionStrength===value?"active":""} aria-pressed={imageCompressionStrength===value} onClick={()=>{setImageCompressionStrength(value);setCompressionResult(null)}} key={value}><b>{title}</b><small>{hint}</small></button>})}</div></div>}</div>}
    {tool.kind==="pdf-image"&&<div className="pdf-image-settings"><div className="settings"><label>DPI</label><div className="segmented">{[72,150,300].map(value=><button type="button" className={pdfDpi===value?"active":""} onClick={()=>choosePdfDpi(value)} key={value}>{value}{value===300&&!highUnlocked?" · AD":""}</button>)}</div></div><label className="pdf-image-range"><span>{locale==="zh"?"頁碼":"Pages"}</span><input value={pdfPageRange} onChange={event=>setPdfPageRange(event.target.value)} placeholder="all / 1-3,5"/><small>{locale==="zh"?"輸入 all、1-3 或 1,3,5":"Use all, 1-3, or 1,3,5"}</small></label>{tool.output!=="png"&&<label className="pdf-image-quality"><span>{locale==="zh"?"圖片品質":"Image quality"}</span><input type="range" min={45} max={100} value={pdfImageQuality} onChange={event=>setPdfImageQuality(Number(event.target.value))}/><b>{pdfImageQuality}%</b></label>}</div>}
    {tool.kind==="image-pdf"&&<div className="image-pdf-settings"><div className="settings"><label>{locale==="zh"?"頁面尺寸":"Page size"}</label><div className="segmented segmented--wrap">{(["image","a4","letter","legal","custom"] as const).map(value=><button type="button" className={imagePageMode===value?"active":""} onClick={()=>setImagePageMode(value)} key={value}>{value==="image"?(locale==="zh"?"符合圖片":"Fit image"):value.toUpperCase()}</button>)}</div></div>{imagePageMode==="custom"&&<div className="custom-page-size"><label><span>{locale==="zh"?"寬度（mm）":"Width (mm)"}</span><input type="number" min={25} max={1000} value={customPageWidth} onChange={event=>setCustomPageWidth(Math.max(25,Math.min(1000,Number(event.target.value)||210)))}/></label><label><span>{locale==="zh"?"高度（mm）":"Height (mm)"}</span><input type="number" min={25} max={1000} value={customPageHeight} onChange={event=>setCustomPageHeight(Math.max(25,Math.min(1000,Number(event.target.value)||297)))}/></label></div>}<p>{imagePageMode==="image"?(locale==="zh"?"預設直接依每張圖片比例建立頁面，不加 A4 白邊。":"Default: each page matches its image ratio without an A4 margin."):(locale==="zh"?"圖片會等比例縮放到紙張內，不裁切或拉伸。":"Images are contained within the chosen paper size without cropping or stretching.")}</p></div>}
    {tool.kind==="split"&&<div className="split-settings"><label>{t.splitMethod}</label><div className="segmented segmented--wrap">{(["each","ranges","extract","every"] as const).map(value=><button className={splitMode===value?"active":""} onClick={()=>setSplitMode(value)} key={value}>{value==="each"?t.splitEach:value==="ranges"?t.splitRanges:value==="extract"?t.splitExtract:t.splitEvery}</button>)}</div>{(splitMode==="ranges"||splitMode==="extract")&&<label className="split-input"><span>{splitMode==="extract"?t.splitExtractLabel:t.splitRanges}</span><input value={splitRanges} onChange={e=>setSplitRanges(e.target.value)} placeholder={t.rangePlaceholder} inputMode="numeric"/><small>{splitMode==="extract"?t.splitExtractHint:t.splitRangeHint}</small></label>}{splitMode==="every"&&<label className="split-input split-input--number"><span>{t.everyPages}</span><span><input type="number" min={1} max={100} value={splitEvery} onChange={e=>setSplitEvery(Math.max(1,Math.min(100,Number(e.target.value)||1)))}/>{t.pagesUnit}</span></label>}</div>}
    {tool.kind==="protect"&&<div className="tool-fields"><label><span>{locale==="zh"?"開啟密碼":"Open password"}</span><input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder={t.passwordPlaceholder} autoComplete="new-password"/></label><label><span>{t.confirmPassword}</span><input type="password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} placeholder={t.confirmPassword} autoComplete="new-password"/></label><label><span>{locale==="zh"?"權限密碼（選填）":"Permission password (optional)"}</span><input type="password" value={ownerPassword} onChange={e=>setOwnerPassword(e.target.value)} placeholder={locale==="zh"?"用於變更列印、複製與編輯權限":"Required to change permissions"} autoComplete="new-password"/></label><fieldset className="permission-fields"><legend>{locale==="zh"?"允許的操作":"Allowed actions"}</legend><label><input type="checkbox" checked={allowPrint} onChange={e=>setAllowPrint(e.target.checked)}/><span>{locale==="zh"?"列印":"Printing"}</span></label><label><input type="checkbox" checked={allowCopy} onChange={e=>setAllowCopy(e.target.checked)}/><span>{locale==="zh"?"複製文字與圖片":"Copying content"}</span></label><label><input type="checkbox" checked={allowModify} onChange={e=>setAllowModify(e.target.checked)}/><span>{locale==="zh"?"修改 PDF":"Document changes"}</span></label></fieldset></div>}
    {tool.kind==="unlock"&&<div className="tool-fields"><label><span>{t.currentPassword}</span><input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder={t.passwordPlaceholder} autoComplete="current-password"/></label></div>}
    {(tool.kind==="pdf-image"||tool.kind==="compress")&&rewardPrompt&&typeof document!=="undefined"&&createPortal(<div className="reward-backdrop" lang={localeMeta[locale].htmlLang} dir={localeDirection(locale)} role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget&&rewardState!=="loading")closeRewardPrompt()}}><section className="reward-dialog" role="dialog" aria-modal="true" aria-labelledby="reward-title"><span className="reward-badge">{t.rewardBadge}</span><h2 id="reward-title">{tool.kind==="compress"?t.rewardCompressTitle:t.rewardImageTitle}</h2><p>{tool.kind==="compress"?t.rewardCompressText:t.rewardImageText}</p>{!rewardedConfigured&&<p className="reward-note">{t.rewardSetup}</p>}{rewardState==="unavailable"&&<p className="reward-error" role="alert">{t.rewardUnavailable}</p>}<div className="reward-actions"><button className="reward-primary" disabled={rewardState==="loading"} onClick={watchRewardedAd}>{rewardState==="loading"?t.rewardPreparing:rewardedConfigured?t.rewardWatch:t.rewardUse}</button><button className="reward-secondary" disabled={rewardState==="loading"} onClick={()=>{setQuality(tool.kind==="compress"?"maximum":"standard");closeRewardPrompt()}}>{tool.kind==="compress"?t.rewardContinueDefault:t.rewardContinueStandard}</button></div><small>{t.rewardFootnote}</small></section></div>,document.body)}
    <button className="run-button" disabled={busy||files.some(file=>checkingFiles.has(file)||fileIssues.has(file))} onClick={run}>{busy?<span className="spinner"/>:"→"} {busy?t.working:t.run}</button>{compressionResult&&<section className={`compression-result${compressionResult.keptOriginal?" compression-result--kept":""}`} aria-live="polite"><header><span aria-hidden="true">{compressionResult.keptOriginal?"↩":"✓"}</span><div><h3>{compressionCopy.resultTitle}</h3><p>{compressionResult.keptOriginal?compressionCopy.keptOriginal:compressionCopy.usedCandidate}</p></div></header><dl><div><dt>{compressionCopy.before}</dt><dd>{bytes(compressionResult.inputSize)}</dd></div><div><dt>{compressionCopy.after}</dt><dd>{bytes(compressionResult.outputSize)}</dd></div><div><dt>{compressionCopy.saved}</dt><dd>{bytes(compressionResult.savedBytes)} <small>({compressionResult.savedPercent.toFixed(compressionResult.savedPercent>0&&compressionResult.savedPercent<10?1:0)}%)</small></dd></div></dl></section>}{status&&<p className={`status${status===t.ready?" status--success":""}`} aria-live="polite">{status}</p>}
  </div>;
}

async function processFiles(tool:ToolInfo,files:File[],quality:string,options:{password:string;ownerPassword:string;allowPrint:boolean;allowCopy:boolean;allowModify:boolean;locale:Locale;splitMode:"each"|"ranges"|"extract"|"every";splitRanges:string;splitEvery:number;imageCompressionStrength:ImageCompressionStrength}){
  const { PDFDocument }=await import("pdf-lib");
  if(tool.kind==="protect"||tool.kind==="unlock"){
    validateTaskFile(files[0],PDF_TASKS.qpdf,options.locale);
    let runner:Awaited<ReturnType<typeof createLocalQpdfRunner>>|null=null;
    try{
      runner=await createLocalQpdfRunner();
      const input=new Uint8Array(await files[0].arrayBuffer());
      const outputName=tool.kind==="protect"?"protected.pdf":"unlocked.pdf";
      const args=tool.kind==="protect"?buildProtectQpdfArgs({openPassword:options.password,ownerPassword:options.ownerPassword,fallbackOwnerPassword:crypto.randomUUID()+crypto.randomUUID(),allowPrint:options.allowPrint,allowCopy:options.allowCopy,allowModify:options.allowModify,outputName}):buildUnlockQpdfArgs({password:options.password,outputName});
      const output=await runner.runOne({input,inputName:"input.pdf",outputName,args});
      save(output,"application/pdf",outputName);
    }catch(error){
      console.error(error);
      throw new Error(`USER:${pdfSecurityErrorMessage(classifyPdfSecurityError(error,tool.kind),tool.kind,options.locale)}`);
    }finally{try{await runner?.destroy()}catch(error){console.warn("qpdf cleanup failed",error)}}
    return;
  }
  if(tool.kind==="merge"){
    save(await mergePdfFiles(PDFDocument,files,options.locale,yieldToBrowser),"application/pdf","merged.pdf");return;
  }
  if(tool.kind==="split"){
    const JSZip=(await import("jszip")).default,src=await loadPdfFile(PDFDocument,files[0],options.locale),pageCount=src.getPageCount(),groups:number[][]=parseSplitGroups(options.splitMode,options.splitRanges,options.splitEvery,pageCount,options.locale);
    const makeOutput=async(indices:number[])=>{const out=await PDFDocument.create(),pages=await out.copyPages(src,indices);pages.forEach(page=>out.addPage(page));const first=indices[0]+1,last=indices[indices.length-1]+1;return{name:first===last?`page-${String(first).padStart(3,"0")}.pdf`:`pages-${String(first).padStart(3,"0")}-${String(last).padStart(3,"0")}.pdf`,data:await out.save()}};
    if(groups.length===1){const output=await makeOutput(groups[0]);save(output.data,"application/pdf",options.splitMode==="extract"?"extracted-pages.pdf":output.name);return}
    let zip=new JSZip(),zipBytes=0,part=1,hasParts=false;const zipLimit=memoryProfile().zipBatchBytes;
    for(let index=0;index<groups.length;index++){const output=await makeOutput(groups[index]);zip.file(output.name,output.data);zipBytes+=output.data.byteLength;if(zipBytes>=zipLimit&&index<groups.length-1){hasParts=true;save(await zip.generateAsync({type:"blob",streamFiles:true}),"application/zip",`split-pages-part-${String(part).padStart(3,"0")}.zip`);part++;zip=new JSZip();zipBytes=0;await yieldToBrowser()}}
    save(await zip.generateAsync({type:"blob",streamFiles:true}),"application/zip",hasParts?`split-pages-part-${String(part).padStart(3,"0")}.zip`:"split-pages.zip");return;
  }
  if(tool.kind==="image-pdf"){
    let pageSettings={pageMode:"image",customWidth:210,customHeight:297};try{const parsed=JSON.parse(quality) as Partial<typeof pageSettings>;pageSettings={pageMode:["image","a4","letter","legal","custom"].includes(String(parsed.pageMode))?String(parsed.pageMode):"image",customWidth:Math.max(25,Math.min(1000,Number(parsed.customWidth)||210)),customHeight:Math.max(25,Math.min(1000,Number(parsed.customHeight)||297))}}catch{/* Keep image-sized pages for legacy state. */}
    const out=await PDFDocument.create();
    for(const f of files){
      try{
        let data:ArrayBuffer,encodedAsPng=false;const extension=f.name.split(".").pop()?.toLowerCase(),isPng=f.type==="image/png"||extension==="png",isJpeg=f.type==="image/jpeg"||extension==="jpg"||extension==="jpeg";
        if(!isJpeg||isPng){
          const bitmap=await createImageBitmap(f);
          try{
            const scale=safeRenderScale(bitmap.width,bitmap.height,1);
            if(!isPng||scale<1){
              const canvas=document.createElement("canvas");
              try{canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));const ctx=canvas.getContext("2d");
                if(!ctx)throw new Error("Canvas is unavailable");
                if(!isPng){ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height)}
                ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
                const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error("Image encoding failed")),isPng?"image/png":"image/jpeg",isPng?undefined:.92));data=await blob.arrayBuffer();encodedAsPng=isPng;
              }finally{releaseCanvas(canvas)}
            }else{data=await f.arrayBuffer();encodedAsPng=true}
          }finally{bitmap.close()}
        }else data=await f.arrayBuffer();
        const img=encodedAsPng?await out.embedPng(data):await out.embedJpg(data),natural=imagePageSize(img.width,img.height);let size={width:natural.width,height:natural.height};
        if(pageSettings.pageMode!=="image"){const presets={a4:[595.28,841.89],letter:[612,792],legal:[612,1008],custom:[pageSettings.customWidth*72/25.4,pageSettings.customHeight*72/25.4]} as const,chosen=presets[pageSettings.pageMode as keyof typeof presets]||presets.a4;size={width:chosen[0],height:chosen[1]};if(pageSettings.pageMode!=="custom"&&img.width>img.height&&size.height>size.width)size={width:size.height,height:size.width}}
        const page=out.addPage([size.width,size.height]),scale=Math.min(size.width/img.width,size.height/img.height),drawWidth=img.width*scale,drawHeight=img.height*scale;page.drawImage(img,{x:(size.width-drawWidth)/2,y:(size.height-drawHeight)/2,width:drawWidth,height:drawHeight});await yieldToBrowser();
      }catch(error){
        if(error instanceof Error&&error.message.startsWith("USER:"))throw error;
        throw new FileProcessingError(f,imageLoadMessage(f.name,options.locale));
      }
    }
    save(await out.save(),"application/pdf",`${tool.slug}.pdf`);return;
  }
  if(tool.kind==="compress"&&quality==="clear"){
    try{
      const limits=validateTaskFile(files[0],PDF_TASKS.imageCompression,options.locale);
      const original=new Uint8Array(await files[0].arrayBuffer());
      const preset=getImageCompressionPreset(options.imageCompressionStrength);
      const output=(await recompressEmbeddedJpegs(original,{...preset,maxDecodePixels:limits.maxCanvasPixels,maxImageBytes:Math.min(48*1048576,Math.floor(limits.maxFileBytes/2))})).bytes;
      validateTaskOutput(files[0],Math.min(output.byteLength,files[0].size),limits,options.locale);
      return saveCompressionResult(files[0],output);
    }catch(error){if(error instanceof Error&&error.message.startsWith("USER:"))throw error;console.error(error);const outOfMemory=isMemoryError(error),encrypted=isEncryptedPdfError(error);throw new Error(`USER:${options.locale==="zh"?(outOfMemory?"這份 PDF 的內嵌圖片超過瀏覽器可用記憶體。請先關閉其他分頁後重試，或改用較少頁數的檔案。":encrypted?`「${files[0].name}」是加密的 PDF。請先使用「PDF 解鎖」移除密碼，再進行壓縮。`:`「${files[0].name}」的內嵌圖片無法安全重新壓縮，可能使用不支援的色彩或 PDF 結構。`):(outOfMemory?"The embedded images exceed the browser's available memory. Close other tabs and retry, or process a shorter document.":encrypted?`“${files[0].name}” is encrypted. Use PDF Unlock before compressing it.`:`The embedded images in “${files[0].name}” could not be safely recompressed because of an unsupported color or PDF structure.`)}`)}
  }
  if(tool.kind==="compress"&&quality==="maximum"){
    validateTaskFile(files[0],PDF_TASKS.qpdf,options.locale);
    let runner:Awaited<ReturnType<typeof createLocalQpdfRunner>>|null=null;
    try{
      runner=await createLocalQpdfRunner(120000);
      const args=qpdfCompressionArgs();
      const output=await runner.runOne({input:new Uint8Array(await files[0].arrayBuffer()),inputName:"input.pdf",outputName:"compressed.pdf",args});
      return saveCompressionResult(files[0],output);
    }catch(error){console.error(error);const classified=classifyPdfSecurityError(error,"protect");if(classified===PDF_SECURITY_FAILURES.workerLoad)throw new Error(`USER:${pdfSecurityErrorMessage(classified,"protect",options.locale)}`);const outOfMemory=isMemoryError(error),encrypted=isEncryptedPdfError(error);throw new Error(`USER:${options.locale==="zh"?(outOfMemory?"這份 PDF 展開後超過瀏覽器可用記憶體。請先關閉其他分頁後重試，或改用高畫質平面化／高壓縮模式。":encrypted?`「${files[0].name}」是加密的 PDF。請先使用「PDF 解鎖」移除密碼，再進行壓縮。`:`「${files[0].name}」無法整理，可能已損毀或使用不相容的 PDF 效果；請重新取得檔案，或嘗試高壓縮模式。`):(outOfMemory?"This PDF expands beyond the browser's available memory. Close other tabs and retry, or use High-quality flatten or High compression.":encrypted?`“${files[0].name}” is encrypted. Use PDF Unlock before compressing it.`:`“${files[0].name}” could not be optimized. It may be damaged or use incompatible PDF effects; obtain a new copy or try High compression.`)}`)}finally{try{await runner?.destroy()}catch(error){console.warn("qpdf cleanup failed",error)}}
  }
  const pdfjs=await import("pdfjs-dist");pdfjs.GlobalWorkerOptions.workerSrc=new URL("pdfjs-dist/build/pdf.worker.min.mjs",import.meta.url).toString();let source;
  try{source=await pdfjs.getDocument({data:new Uint8Array(await files[0].arrayBuffer())}).promise}catch(error){throw new FileProcessingError(files[0],pdfLoadMessage(files[0].name,options.locale,error))}
  try{
    if(tool.kind==="pdf-image"){
      let conversion={dpi:150,imageQuality:90,pageRange:"all"};try{const parsed=JSON.parse(quality) as Partial<typeof conversion>;conversion={dpi:[72,150,300].includes(Number(parsed.dpi))?Number(parsed.dpi):150,imageQuality:Math.max(45,Math.min(100,Number(parsed.imageQuality)||90)),pageRange:String(parsed.pageRange||"all")}}catch{/* Keep safe defaults for legacy state. */}
      let selectedPages:number[];try{selectedPages=(parsePageSelection(conversion.pageRange,source.numPages) as number[]).map(index=>index+1)}catch{throw new Error(`USER:${options.locale==="zh"?`頁碼格式錯誤。請輸入 all、1-3 或 1,3,5；PDF 共 ${source.numPages} 頁。`:`Invalid pages. Use all, 1-3, or 1,3,5. This document has ${source.numPages} pages.`}`)}
      const JSZip=(await import("jszip")).default,mime=tool.output==="png"?"image/png":tool.output==="webp"?"image/webp":"image/jpeg",zipLimit=memoryProfile().zipBatchBytes;let zip=new JSZip(),zipBytes=0,part=1,hasParts=false,only:Blob|null=null;
      for(let pageIndex=0;pageIndex<selectedPages.length;pageIndex++){const n=selectedPages[pageIndex];
        const page=await source.getPage(n),canvas=document.createElement("canvas");let blob:Blob|null=null;
        try{
          const base=page.getViewport({scale:1}),scale=safeRenderScale(base.width,base.height,conversion.dpi/72),viewport=page.getViewport({scale});canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);const ctx=canvas.getContext("2d");
          if(!ctx)throw new Error("Canvas is unavailable");
          ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);await page.render({canvas,canvasContext:ctx,viewport}).promise;blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error("Image encoding failed")),mime,tool.output==="png"?undefined:conversion.imageQuality/100));
          if(tool.output==="webp"&&blob.type!=="image/webp")throw new Error(`USER:${options.locale==="zh"?"此瀏覽器不支援輸出 WebP，請改用最新版瀏覽器或選擇 JPG／PNG。":"This browser cannot export WebP. Use an up-to-date browser or choose JPG/PNG."}`);
        }finally{releaseCanvas(canvas);page.cleanup()}
        if(!blob)throw new Error("Image encoding failed");only=blob;if(selectedPages.length>1){zip.file(`page-${String(n).padStart(3,"0")}.${tool.output}`,blob);zipBytes+=blob.size;if(zipBytes>=zipLimit&&pageIndex<selectedPages.length-1){hasParts=true;save(await zip.generateAsync({type:"blob",streamFiles:true}),"application/zip",`${tool.slug}-part-${String(part).padStart(3,"0")}.zip`);part++;zip=new JSZip();zipBytes=0;await yieldToBrowser()}}
      }
      if(selectedPages.length===1&&only)save(only,mime,`page-${String(selectedPages[0]).padStart(3,"0")}.${tool.output}`);else save(await zip.generateAsync({type:"blob",streamFiles:true}),"application/zip",hasParts?`${tool.slug}-part-${String(part).padStart(3,"0")}.zip`:`${tool.slug}.zip`);return;
    }
    const limits=validateTaskFile(files[0],PDF_TASKS.flatten,options.locale);validateTaskPages(files[0],source.numPages,PDF_TASKS.flatten,options.locale);
    const config=quality==="balanced"?{scale:2.75,q:.9}:quality==="smallest"?{scale:.72,q:.42}:{scale:1.05,q:.64},out=await PDFDocument.create();let estimatedOutputBytes=0;
    for(let n=1;n<=source.numPages;n++){
      const pageSource=await source.getPage(n),canvas=document.createElement("canvas");
      try{
        const original=pageSource.getViewport({scale:1}),scale=safeRenderScale(original.width,original.height,config.scale),view=pageSource.getViewport({scale});canvas.width=Math.ceil(view.width);canvas.height=Math.ceil(view.height);const ctx=canvas.getContext("2d");
        if(!ctx)throw new Error("Canvas is unavailable");
        ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);await pageSource.render({canvas,canvasContext:ctx,viewport:view}).promise;const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error("Image encoding failed")),"image/jpeg",config.q));estimatedOutputBytes+=blob.size;validateTaskOutput(files[0],estimatedOutputBytes,limits,options.locale);const img=await out.embedJpg(await blob.arrayBuffer()),page=out.addPage([original.width,original.height]);page.drawImage(img,{x:0,y:0,width:original.width,height:original.height});
      }finally{releaseCanvas(canvas);pageSource.cleanup()}
      await yieldToBrowser();
    }
    const compressed=await out.save();validateTaskOutput(files[0],compressed.byteLength,limits,options.locale);
    return saveCompressionResult(files[0],compressed);
  }finally{await source.destroy()}
}
