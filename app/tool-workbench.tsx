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
import { assertInputBudget as enforceInputBudget, FileProcessingError, formatBytes as bytes, getMemoryProfile, imageLoadMessage, imagePageSize, isEncryptedPdfError, isMemoryError, loadPdfFile, mergePdfFiles, parseSplitGroups, pdfLoadMessage, safeScale } from "./processing-helpers.mjs";

const save = (data: BlobPart | Uint8Array, type: string, name: string) => { const part: BlobPart=data instanceof Uint8Array ? data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength) as ArrayBuffer : data; const url=URL.createObjectURL(new Blob([part],{type})); const a=document.createElement("a"); a.href=url; a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000); };
const deviceMemory=()=>typeof navigator!=="undefined"&&"deviceMemory" in navigator?Number((navigator as Navigator&{deviceMemory?:number}).deviceMemory)||4:4;
const memoryProfile=()=>getMemoryProfile(deviceMemory());
const safeRenderScale=(width:number,height:number,requested:number)=>safeScale(width,height,requested,memoryProfile().maxCanvasPixels);
const releaseCanvas=(canvas:HTMLCanvasElement)=>{canvas.width=1;canvas.height=1};
const yieldToBrowser=()=>new Promise<void>(resolve=>setTimeout(resolve,0));
const assertInputBudget=(files:File[],locale:Locale)=>enforceInputBudget(files,locale,deviceMemory());
async function createLocalQpdfRunner(timeoutMs=60000){const {createQpdfRunner}=await import("qpdf-run");const basePath=process.env.NEXT_PUBLIC_BASE_PATH?.replace(/\/$/,"")||"";const assetUrl=(fileName:string)=>new URL(`${basePath}/qpdf/${fileName}`,window.location.origin).href;return createQpdfRunner({workerUrl:assetUrl("worker.js"),qpdfJsUrl:assetUrl("qpdf.js"),wasmUrl:assetUrl("qpdf.wasm"),timeoutMs});}

type WatermarkPreset="confidential"|"draft"|"sample"|"custom";
type WatermarkPattern="diagonal"|"tiled"|"stamp"|"footer";
type WatermarkColor="red"|"gray"|"blue"|"green"|"black";
type PendingWatermark={kind:"preset";value:WatermarkPreset}|{kind:"pattern";value:WatermarkPattern}|{kind:"color";value:WatermarkColor};

export default function ToolWorkbench({ tool, locale }: { tool: ToolInfo; locale: Locale }) {
  const t=ui[locale], input=useRef<HTMLInputElement>(null); const [files,setFiles]=useState<File[]>([]); const [fileIssues,setFileIssues]=useState<Map<File,string>>(()=>new Map()); const [checkingFiles,setCheckingFiles]=useState<Set<File>>(()=>new Set()); const [status,setStatus]=useState(""); const [busy,setBusy]=useState(false); const [quality,setQuality]=useState(()=>tool.kind==="pdf-image"?"standard":tool.kind==="compress"?"maximum":"balanced"); const [splitMode,setSplitMode]=useState<"each"|"ranges"|"every">("each"); const [splitRanges,setSplitRanges]=useState(""); const [splitEvery,setSplitEvery]=useState(2); const [draggedIndex,setDraggedIndex]=useState<number|null>(null); const [password,setPassword]=useState(""); const [confirmPassword,setConfirmPassword]=useState(""); const [watermarkPreset,setWatermarkPreset]=useState<WatermarkPreset>("confidential"); const [watermarkPattern,setWatermarkPattern]=useState<WatermarkPattern>("diagonal"); const [watermarkColor,setWatermarkColor]=useState<WatermarkColor>("red"); const [customWatermark,setCustomWatermark]=useState(""); const [highUnlocked,setHighUnlocked]=useState(false); const [watermarkUnlocked,setWatermarkUnlocked]=useState(false); const [pendingWatermark,setPendingWatermark]=useState<PendingWatermark|null>(null); const [pendingQuality,setPendingQuality]=useState("high"); const [rewardPrompt,setRewardPrompt]=useState(false); const [rewardState,setRewardState]=useState<"idle"|"loading"|"unavailable">("idle");
  const rewardedAdUnit=process.env.NEXT_PUBLIC_GAM_REWARDED_AD_UNIT?.trim()||""; const rewardedConfigured=/^\/\d+\/.+/.test(rewardedAdUnit)&&process.env.NEXT_PUBLIC_ADSENSE_CONSENT_READY==="true";
  const canReorder=tool.kind==="image-pdf"||tool.kind==="merge";
  const validateMergePdfs=async(candidates:File[])=>{setCheckingFiles(current=>new Set([...current,...candidates]));try{const {PDFDocument}=await import("pdf-lib");for(const file of candidates){try{await loadPdfFile(PDFDocument,file,locale);setFileIssues(current=>{const next=new Map(current);next.delete(file);return next})}catch(error){if(error instanceof FileProcessingError)setFileIssues(current=>new Map(current).set(file,error.reason));else console.error(error)}finally{setCheckingFiles(current=>{const next=new Set(current);next.delete(file);return next});await yieldToBrowser()}}}catch(error){console.error(error);setCheckingFiles(current=>{const next=new Set(current);candidates.forEach(file=>next.delete(file));return next})}};
  const add=(list:FileList|null)=>{if(!list)return;const added=Array.from(list),accepted=tool.kind==="image-pdf"||tool.kind==="merge"?added:added.slice(0,1);setFiles(current=>tool.kind==="image-pdf"||tool.kind==="merge"?[...current,...accepted]:accepted);setFileIssues(current=>tool.kind==="image-pdf"||tool.kind==="merge"?new Map(current):new Map());setStatus("");if(tool.kind==="merge")void validateMergePdfs(accepted)};
  const drop=(e:DragEvent)=>{e.preventDefault();add(e.dataTransfer.files)};
  const moveFile=(from:number,to:number)=>{if(from===to||to<0||to>=files.length)return;setFiles(current=>{const next=[...current];const [moved]=next.splice(from,1);next.splice(to,0,moved);return next});setDraggedIndex(null)};
  const chooseQuality=(value:string)=>{const requiresReward=tool.kind==="pdf-image"?value==="high":tool.kind==="compress"?value!=="maximum":false;if(!requiresReward||highUnlocked){setQuality(value);return}setPendingQuality(value);setRewardState("idle");setRewardPrompt(true)};
  const applyWatermarkOption=(option:PendingWatermark)=>{if(option.kind==="preset")setWatermarkPreset(option.value);else if(option.kind==="color")setWatermarkColor(option.value);else setWatermarkPattern(option.value)};
  const chooseWatermarkOption=(option:PendingWatermark,requiresReward:boolean)=>{if(!requiresReward||watermarkUnlocked){applyWatermarkOption(option);return}setPendingWatermark(option);setRewardState("idle");setRewardPrompt(true)};
  const closeRewardPrompt=()=>{setRewardPrompt(false);setPendingWatermark(null)};
  const unlockRewardedFeature=()=>{if(tool.kind==="watermark"){setWatermarkUnlocked(true);if(pendingWatermark)applyWatermarkOption(pendingWatermark);setPendingWatermark(null)}else{setHighUnlocked(true);setQuality(pendingQuality)}setRewardPrompt(false)};
  const watchRewardedAd=async()=>{if(!rewardedConfigured){unlockRewardedFeature();setStatus(t.rewardSetupReady);return}setRewardState("loading");const result=await requestRewardedAd(rewardedAdUnit);if(result==="granted"){unlockRewardedFeature();setStatus(tool.kind==="watermark"?t.rewardWatermarkReady:tool.kind==="compress"?t.rewardCompressReady:t.rewardImageReady)}else setRewardState("unavailable")};
  useEffect(()=>{if(!rewardPrompt)return;const previous=document.body.style.overflow;document.body.style.overflow="hidden";const close=(event:KeyboardEvent)=>{if(event.key==="Escape"&&rewardState!=="loading")closeRewardPrompt()};window.addEventListener("keydown",close);return()=>{document.body.style.overflow=previous;window.removeEventListener("keydown",close)}},[rewardPrompt,rewardState]);
  const run=async()=>{if(!files.length){setStatus(t.selectFirst);return}if(files.some(file=>checkingFiles.has(file)||fileIssues.has(file))){setStatus("");return}if((tool.kind==="protect"||tool.kind==="unlock")&&!password){setStatus(t.passwordRequired);return}if(tool.kind==="protect"&&password!==confirmPassword){setStatus(t.passwordMismatch);return}if(tool.kind==="watermark"&&watermarkPreset==="custom"&&!customWatermark.trim()){setStatus(t.watermarkPlaceholder);return}if(tool.kind==="split"&&splitMode==="ranges"&&!/^\s*\d+(?:\s*-\s*\d+)?(?:\s*,\s*\d+(?:\s*-\s*\d+)?)*\s*$/.test(splitRanges)){setStatus(t.splitInvalid);return}setBusy(true);setStatus(t.working);try{assertInputBudget(files,locale);await processFiles(tool,files,quality,{password,watermarkText:watermarkPreset==="custom"?customWatermark.trim():t[watermarkPreset],watermarkPattern,watermarkColor,locale,splitMode,splitRanges,splitEvery});setStatus(t.ready)}catch(e){console.error(e);if(e instanceof FileProcessingError){setFileIssues(current=>new Map(current).set(e.file,e.reason));setStatus("")}else setStatus(e instanceof Error&&e.message.startsWith("USER:")?e.message.slice(5):isMemoryError(e)?t.memoryError:t.error)}finally{setBusy(false)}};
  return <div className="workbench"><div className="dropzone" onDragOver={e=>e.preventDefault()} onDrop={drop} onClick={()=>input.current?.click()} role="button" tabIndex={0} onKeyDown={e=>{if(e.key==="Enter"||e.key===" ")input.current?.click()}}><input ref={input} type="file" accept={tool.accept} multiple={canReorder} onChange={e=>{add(e.target.files);e.currentTarget.value=""}} /><ToolIconMark tool={tool} className="upload-icon"/><strong>{canReorder&&files.length?t.addMore:t.drop}</strong><small>{t.browse}</small></div>
    {files.length>0&&<div className={`file-list${canReorder?" file-list--sortable":""}`}><label>{t.selected}</label>{canReorder&&<p className="file-list-hint">{tool.kind==="image-pdf"?t.imageReorderHint:t.reorderHint}</p>}{files.map((f,i)=>{const issue=fileIssues.get(f),checking=checkingFiles.has(f),canUnlock=Boolean(issue&&(issue.includes("PDF 解鎖")||issue.includes("PDF Unlock")));return <div className={`${draggedIndex===i?"is-dragging ":""}${issue?"file-item--error":checking?"file-item--checking":""}`} draggable={canReorder&&!issue&&!checking} onDragStart={()=>setDraggedIndex(i)} onDragEnd={()=>setDraggedIndex(null)} onDragOver={e=>{if(canReorder)e.preventDefault()}} onDrop={e=>{e.preventDefault();if(draggedIndex!==null)moveFile(draggedIndex,i)}} key={`${f.name}-${f.size}-${f.lastModified}-${i}`}>{canReorder&&<span className="drag-handle" aria-hidden="true">⠿</span>}<span className="file-badge">{issue?"!":f.name.split(".").pop()?.toUpperCase()}</span><p><b>{f.name}</b><small>{bytes(f.size)}</small>{checking&&<small className="file-checking">{t.checkingPdf}</small>}{issue&&<small className="file-error" role="alert">{issue}{canUnlock&&<Link className="file-error-link" href={hrefFor(locale,"unlock-pdf")}>{locale==="zh"?"前往 PDF 解鎖":"Open PDF Unlock"}<span aria-hidden="true">→</span></Link>}</small>}</p><span className="file-actions">{canReorder&&<><button disabled={i===0||Boolean(issue)||checking} onClick={()=>moveFile(i,i-1)} aria-label={locale==="zh"?"向上移動":"Move up"}>↑</button><button disabled={i===files.length-1||Boolean(issue)||checking} onClick={()=>moveFile(i,i+1)} aria-label={locale==="zh"?"向下移動":"Move down"}>↓</button></>}<button onClick={()=>{setFiles(x=>x.filter((_,j)=>i!==j));setFileIssues(current=>{const next=new Map(current);next.delete(f);return next})}} aria-label={t.remove}>×</button></span></div>})}</div>}
    {(tool.kind==="pdf-image"||tool.kind==="compress")&&<div className={`settings${tool.kind==="compress"?" settings--compression":""}`}><label>{tool.kind==="compress"?t.compression:t.resolution}</label><div className={`segmented${tool.kind==="compress"?" segmented--compression":""}`}>{(tool.kind==="compress"?[["maximum",t.maximum],["clear",`${t.clear}${highUnlocked?" ✓":" · AD"}`],["balanced",`${t.balanced}${highUnlocked?" ✓":" · AD"}`],["compact",`${t.compact}${highUnlocked?" ✓":" · AD"}`],["smallest",`${t.smallest}${highUnlocked?" ✓":" · AD"}`]]:[["standard",t.standard],["high",`${t.high}${highUnlocked?" ✓":" · AD"}`]]).map(([v,l])=><button className={quality===v?"active":""} onClick={()=>chooseQuality(v)} key={v}>{l}</button>)}</div>{tool.kind==="compress"&&<p className={`compression-hint${quality!=="maximum"&&quality!=="clear"?" compression-hint--raster":""}`}>{quality==="maximum"?t.compressionLosslessHint:quality==="clear"?t.compressionVectorHint:t.compressionRasterHint}</p>}</div>}
    {tool.kind==="split"&&<div className="split-settings"><label>{t.splitMethod}</label><div className="segmented segmented--wrap">{(["each","ranges","every"] as const).map(value=><button className={splitMode===value?"active":""} onClick={()=>setSplitMode(value)} key={value}>{value==="each"?t.splitEach:value==="ranges"?t.splitRanges:t.splitEvery}</button>)}</div>{splitMode==="ranges"&&<label className="split-input"><span>{t.splitRanges}</span><input value={splitRanges} onChange={e=>setSplitRanges(e.target.value)} placeholder={t.rangePlaceholder} inputMode="numeric"/></label>}{splitMode==="every"&&<label className="split-input split-input--number"><span>{t.everyPages}</span><span><input type="number" min={1} max={100} value={splitEvery} onChange={e=>setSplitEvery(Math.max(1,Math.min(100,Number(e.target.value)||1)))}/>{t.pagesUnit}</span></label>}</div>}
    {tool.kind==="protect"&&<div className="tool-fields"><label><span>{t.password}</span><input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder={t.passwordPlaceholder} autoComplete="new-password"/></label><label><span>{t.confirmPassword}</span><input type="password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} placeholder={t.confirmPassword} autoComplete="new-password"/></label></div>}
    {tool.kind==="unlock"&&<div className="tool-fields"><label><span>{t.currentPassword}</span><input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder={t.passwordPlaceholder} autoComplete="current-password"/></label></div>}
    {tool.kind==="watermark"&&<div className="watermark-settings"><label>{t.watermarkTemplate}</label><div className="segmented segmented--wrap">{(["confidential","draft","sample","custom"] as const).map(value=><button className={watermarkPreset===value?"active":""} onClick={()=>chooseWatermarkOption({kind:"preset",value},value!=="confidential")} key={value}>{t[value]}{value!=="confidential"&&(watermarkUnlocked?" ✓":" · AD")}</button>)}</div>{watermarkPreset==="custom"&&<label className="watermark-custom"><span>{t.watermarkText}</span><input value={customWatermark} maxLength={48} onChange={e=>setCustomWatermark(e.target.value)} placeholder={t.watermarkPlaceholder}/></label>}<label className="watermark-color-label">{t.watermarkColor}</label><div className="watermark-colors">{(["red","gray","blue","green","black"] as const).map(value=><button className={watermarkColor===value?"active":""} onClick={()=>chooseWatermarkOption({kind:"color",value},value!=="red")} key={value} aria-pressed={watermarkColor===value} aria-label={value==="red"?t.colorRed:value==="gray"?t.colorGray:value==="blue"?t.colorBlue:value==="green"?t.colorGreen:t.colorBlack}><span className={`watermark-swatch watermark-swatch--${value}`} aria-hidden="true"/><span>{value==="red"?t.colorRed:value==="gray"?t.colorGray:value==="blue"?t.colorBlue:value==="green"?t.colorGreen:t.colorBlack}{value!=="red"&&(watermarkUnlocked?" ✓":" · AD")}</span></button>)}</div><label className="watermark-pattern-label">{t.watermarkPattern}</label><div className={`watermark-patterns watermark-patterns--${watermarkColor}`}>{(["diagonal","tiled","stamp","footer"] as const).map(value=><button className={watermarkPattern===value?"active":""} onClick={()=>chooseWatermarkOption({kind:"pattern",value},value!=="diagonal")} key={value} aria-pressed={watermarkPattern===value}><span className={`pattern-preview pattern-preview--${value}`} aria-hidden="true"><i/><i/><i/><i/></span><b>{value==="diagonal"?t.patternDiagonal:value==="tiled"?t.patternTiled:value==="stamp"?t.patternStamp:t.patternFooter}{value!=="diagonal"&&(watermarkUnlocked?" ✓":" · AD")}</b></button>)}</div></div>}
    {(tool.kind==="pdf-image"||tool.kind==="compress"||tool.kind==="watermark")&&rewardPrompt&&typeof document!=="undefined"&&createPortal(<div className="reward-backdrop" lang={localeMeta[locale].htmlLang} dir={localeDirection(locale)} role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget&&rewardState!=="loading")closeRewardPrompt()}}><section className="reward-dialog" role="dialog" aria-modal="true" aria-labelledby="reward-title"><span className="reward-badge">{t.rewardBadge}</span><h2 id="reward-title">{tool.kind==="watermark"?t.rewardWatermarkTitle:tool.kind==="compress"?t.rewardCompressTitle:t.rewardImageTitle}</h2><p>{tool.kind==="watermark"?t.rewardWatermarkText:tool.kind==="compress"?t.rewardCompressText:t.rewardImageText}</p>{!rewardedConfigured&&<p className="reward-note">{t.rewardSetup}</p>}{rewardState==="unavailable"&&<p className="reward-error" role="alert">{t.rewardUnavailable}</p>}<div className="reward-actions"><button className="reward-primary" disabled={rewardState==="loading"} onClick={watchRewardedAd}>{rewardState==="loading"?t.rewardPreparing:rewardedConfigured?t.rewardWatch:t.rewardUse}</button><button className="reward-secondary" disabled={rewardState==="loading"} onClick={()=>{if(tool.kind!=="watermark")setQuality(tool.kind==="compress"?"maximum":"standard");closeRewardPrompt()}}>{tool.kind==="watermark"?t.rewardContinueWatermark:tool.kind==="compress"?t.rewardContinueDefault:t.rewardContinueStandard}</button></div><small>{t.rewardFootnote}</small></section></div>,document.body)}
    <button className="run-button" disabled={busy||files.some(file=>checkingFiles.has(file)||fileIssues.has(file))} onClick={run}>{busy?<span className="spinner"/>:"→"} {busy?t.working:t.run}</button>{status&&<p className={`status${status===t.ready?" status--success":""}`} aria-live="polite">{status}</p>}
  </div>;
}

async function processFiles(tool:ToolInfo,files:File[],quality:string,options:{password:string;watermarkText:string;watermarkPattern:"diagonal"|"tiled"|"stamp"|"footer";watermarkColor:"red"|"gray"|"blue"|"green"|"black";locale:Locale;splitMode:"each"|"ranges"|"every";splitRanges:string;splitEvery:number}){
  const { PDFDocument }=await import("pdf-lib");
  if(tool.kind==="protect"||tool.kind==="unlock"){
    const runner=await createLocalQpdfRunner();
    try{
      const input=new Uint8Array(await files[0].arrayBuffer());
      const outputName=tool.kind==="protect"?"protected.pdf":"unlocked.pdf";
      const ownerPassword=crypto.randomUUID()+crypto.randomUUID();
      const args=tool.kind==="protect"?["--encrypt",options.password,ownerPassword,"256","--","input.pdf",outputName]:[`--password=${options.password}`,"--decrypt","--","input.pdf",outputName];
      const output=await runner.runOne({input,inputName:"input.pdf",outputName,args});
      save(output,"application/pdf",outputName);
    }catch(error){
      console.error(error);
      throw new Error(`USER:${options.locale==="zh"?(isMemoryError(error)?"這份 PDF 超過瀏覽器加解密的可用記憶體，請關閉其他分頁或改用記憶體較大的裝置。":tool.kind==="unlock"?"無法解鎖 PDF，請確認密碼是否正確。":"無法保護這份 PDF，請確認原檔未加密且格式有效。"):(isMemoryError(error)?"This PDF exceeds the browser's available memory for encryption. Close other tabs or use a device with more memory.":tool.kind==="unlock"?"Could not unlock the PDF. Check that the password is correct.":"Could not protect this PDF. Make sure the source file is valid and unencrypted.")}`);
    }finally{try{await runner.destroy()}catch(error){console.warn("qpdf cleanup failed",error)}}
    return;
  }
  if(tool.kind==="watermark"){
    const {degrees,rgb}=await import("pdf-lib");
    const out=await loadPdfFile(PDFDocument,files[0],options.locale);
    const palette={red:[.71,.14,.19],gray:[.32,.34,.38],blue:[.12,.35,.72],green:[.08,.48,.3],black:[.08,.08,.1]} as const,color=palette[options.watermarkColor];
    const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d")!,baseFontSize=96;ctx.font=`800 ${baseFontSize}px Arial, sans-serif`;const measured=Math.ceil(ctx.measureText(options.watermarkText).width),maxTextWidth=1600,renderFontSize=measured>maxTextWidth?baseFontSize*maxTextWidth/measured:baseFontSize,textAlpha=options.watermarkPattern==="tiled"?.14:options.watermarkPattern==="diagonal"?.2:.22;canvas.width=Math.min(1740,Math.max(480,measured+100));canvas.height=180;const draw=canvas.getContext("2d")!;draw.clearRect(0,0,canvas.width,canvas.height);draw.font=`800 ${renderFontSize}px Arial, sans-serif`;draw.textAlign="center";draw.textBaseline="middle";draw.fillStyle=`rgba(${Math.round(color[0]*255)},${Math.round(color[1]*255)},${Math.round(color[2]*255)},${textAlpha})`;draw.fillText(options.watermarkText,canvas.width/2,canvas.height/2);const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error("watermark")),"image/png"));const mark=await out.embedPng(await blob.arrayBuffer());releaseCanvas(canvas);
    for(const page of out.getPages()){
      const {width,height}=page.getSize(),ratio=mark.height/mark.width;
      if(options.watermarkPattern==="diagonal"){
        const drawWidth=width*.72,drawHeight=drawWidth*ratio,angle=28*Math.PI/180;
        const x=width/2-(drawWidth*Math.cos(angle)-drawHeight*Math.sin(angle))/2;
        const y=height/2-(drawWidth*Math.sin(angle)+drawHeight*Math.cos(angle))/2;
        page.drawImage(mark,{x,y,width:drawWidth,height:drawHeight,rotate:degrees(28)});
      }else if(options.watermarkPattern==="tiled"){
        const drawWidth=width*.36,drawHeight=drawWidth*ratio;
        for(let row=0;row<3;row++)for(let column=0;column<2;column++)page.drawImage(mark,{x:width*(.05+column*.48),y:height*(.12+row*.3),width:drawWidth,height:drawHeight,rotate:degrees(24)});
      }else if(options.watermarkPattern==="stamp"){
        const drawWidth=width*.27,drawHeight=drawWidth*ratio,x=width-drawWidth-width*.055,y=height-drawHeight-height*.055;
        page.drawRectangle({x:x-8,y:y-6,width:drawWidth+16,height:drawHeight+12,borderColor:rgb(color[0],color[1],color[2]),borderWidth:1.5,opacity:.42});
        page.drawImage(mark,{x,y,width:drawWidth,height:drawHeight});
      }else{
        const bandHeight=Math.max(40,height*.065),drawWidth=Math.min(width*.48,300),drawHeight=drawWidth*ratio;
        page.drawRectangle({x:0,y:0,width,height:bandHeight,color:rgb(color[0],color[1],color[2]),opacity:.1});
        page.drawImage(mark,{x:(width-drawWidth)/2,y:(bandHeight-drawHeight)/2,width:drawWidth,height:drawHeight});
      }
    }
    save(await out.save(),"application/pdf","watermarked.pdf");return;
  }
  if(tool.kind==="merge"){
    save(await mergePdfFiles(PDFDocument,files,options.locale,yieldToBrowser),"application/pdf","merged.pdf");return;
  }
  if(tool.kind==="split"){
    const JSZip=(await import("jszip")).default,src=await loadPdfFile(PDFDocument,files[0],options.locale),pageCount=src.getPageCount(),groups:number[][]=parseSplitGroups(options.splitMode,options.splitRanges,options.splitEvery,pageCount,options.locale);
    const makeOutput=async(indices:number[])=>{const out=await PDFDocument.create(),pages=await out.copyPages(src,indices);pages.forEach(page=>out.addPage(page));const first=indices[0]+1,last=indices[indices.length-1]+1;return{name:first===last?`page-${String(first).padStart(3,"0")}.pdf`:`pages-${String(first).padStart(3,"0")}-${String(last).padStart(3,"0")}.pdf`,data:await out.save()}};
    if(groups.length===1){const output=await makeOutput(groups[0]);save(output.data,"application/pdf",output.name);return}
    let zip=new JSZip(),zipBytes=0,part=1,hasParts=false;const zipLimit=memoryProfile().zipBatchBytes;
    for(let index=0;index<groups.length;index++){const output=await makeOutput(groups[index]);zip.file(output.name,output.data);zipBytes+=output.data.byteLength;if(zipBytes>=zipLimit&&index<groups.length-1){hasParts=true;save(await zip.generateAsync({type:"blob",streamFiles:true}),"application/zip",`split-pages-part-${String(part).padStart(3,"0")}.zip`);part++;zip=new JSZip();zipBytes=0;await yieldToBrowser()}}
    save(await zip.generateAsync({type:"blob",streamFiles:true}),"application/zip",hasParts?`split-pages-part-${String(part).padStart(3,"0")}.zip`:"split-pages.zip");return;
  }
  if(tool.kind==="image-pdf"){
    const out=await PDFDocument.create();
    for(const f of files){
      try{
        let data:ArrayBuffer;const isWebp=tool.slug.startsWith("webp"),isPng=tool.slug.startsWith("png");
        if(isWebp||isPng){
          const bitmap=await createImageBitmap(f);
          try{
            const scale=safeRenderScale(bitmap.width,bitmap.height,1);
            if(isWebp||scale<1){
              const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));const ctx=canvas.getContext("2d");
              if(!ctx)throw new Error("Canvas is unavailable");
              if(isWebp){ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height)}
              ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
              const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error("Image encoding failed")),isWebp?"image/jpeg":"image/png",isWebp?.92:undefined));data=await blob.arrayBuffer();releaseCanvas(canvas);
            }else data=await f.arrayBuffer();
          }finally{bitmap.close()}
        }else data=await f.arrayBuffer();
        const img=isPng?await out.embedPng(data):await out.embedJpg(data),size=imagePageSize(img.width,img.height),page=out.addPage([size.width,size.height]);page.drawImage(img,{x:0,y:0,width:size.width,height:size.height});await yieldToBrowser();
      }catch(error){
        if(error instanceof Error&&error.message.startsWith("USER:"))throw error;
        throw new FileProcessingError(f,imageLoadMessage(f.name,options.locale));
      }
    }
    save(await out.save(),"application/pdf",`${tool.slug}.pdf`);return;
  }
  if(tool.kind==="compress"&&(quality==="maximum"||quality==="clear")){
    const runner=await createLocalQpdfRunner(120000);
    try{
      const modeArgs=quality==="clear"?["--flatten-annotations=all","--coalesce-contents"]:[];
      const args=["--object-streams=generate","--compress-streams=y",...modeArgs,"--","input.pdf","compressed.pdf"];
      const output=await runner.runOne({input:new Uint8Array(await files[0].arrayBuffer()),inputName:"input.pdf",outputName:"compressed.pdf",args});
      save(output,"application/pdf","compressed.pdf");
    }catch(error){console.error(error);const outOfMemory=isMemoryError(error),encrypted=isEncryptedPdfError(error);throw new Error(`USER:${options.locale==="zh"?(outOfMemory?"這份 PDF 展開後超過瀏覽器可用記憶體。請先關閉其他分頁後重試，或改用高畫質平面化／高壓縮模式。":encrypted?`「${files[0].name}」是加密的 PDF。請先使用「PDF 解鎖」移除密碼，再進行壓縮。`:`「${files[0].name}」無法整理，可能已損毀或使用不相容的 PDF 效果；請重新取得檔案，或嘗試高壓縮模式。`):(outOfMemory?"This PDF expands beyond the browser's available memory. Close other tabs and retry, or use High-quality flatten or High compression.":encrypted?`“${files[0].name}” is encrypted. Use PDF Unlock before compressing it.`:`“${files[0].name}” could not be optimized. It may be damaged or use incompatible PDF effects; obtain a new copy or try High compression.`)}`)}finally{try{await runner.destroy()}catch(error){console.warn("qpdf cleanup failed",error)}}
    return;
  }
  const pdfjs=await import("pdfjs-dist");pdfjs.GlobalWorkerOptions.workerSrc=new URL("pdfjs-dist/build/pdf.worker.min.mjs",import.meta.url).toString();let source;
  try{source=await pdfjs.getDocument({data:new Uint8Array(await files[0].arrayBuffer())}).promise}catch(error){throw new FileProcessingError(files[0],pdfLoadMessage(files[0].name,options.locale,error))}
  try{
    if(tool.kind==="pdf-image"){
      const JSZip=(await import("jszip")).default,mime=tool.output==="png"?"image/png":tool.output==="webp"?"image/webp":"image/jpeg",zipLimit=memoryProfile().zipBatchBytes;let zip=new JSZip(),zipBytes=0,part=1,hasParts=false,only:Blob|null=null;
      for(let n=1;n<=source.numPages;n++){
        const page=await source.getPage(n),canvas=document.createElement("canvas");let blob:Blob|null=null;
        try{
          const base=page.getViewport({scale:1}),scale=safeRenderScale(base.width,base.height,quality==="high"?2.4:1.6),viewport=page.getViewport({scale});canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);const ctx=canvas.getContext("2d");
          if(!ctx)throw new Error("Canvas is unavailable");
          ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);await page.render({canvas,canvasContext:ctx,viewport}).promise;blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error("Image encoding failed")),mime,tool.output==="webp"?.86:.9));
          if(tool.output==="webp"&&blob.type!=="image/webp")throw new Error(`USER:${options.locale==="zh"?"此瀏覽器不支援輸出 WebP，請改用最新版瀏覽器或選擇 JPG／PNG。":"This browser cannot export WebP. Use an up-to-date browser or choose JPG/PNG."}`);
        }finally{releaseCanvas(canvas);page.cleanup()}
        if(!blob)throw new Error("Image encoding failed");only=blob;if(source.numPages>1){zip.file(`page-${String(n).padStart(3,"0")}.${tool.output}`,blob);zipBytes+=blob.size;if(zipBytes>=zipLimit&&n<source.numPages){hasParts=true;save(await zip.generateAsync({type:"blob",streamFiles:true}),"application/zip",`${tool.slug}-part-${String(part).padStart(3,"0")}.zip`);part++;zip=new JSZip();zipBytes=0;await yieldToBrowser()}}
      }
      if(source.numPages===1&&only)save(only,mime,`page-001.${tool.output}`);else save(await zip.generateAsync({type:"blob",streamFiles:true}),"application/zip",hasParts?`${tool.slug}-part-${String(part).padStart(3,"0")}.zip`:`${tool.slug}.zip`);return;
    }
    const config=quality==="balanced"?{scale:2.75,q:.9}:quality==="smallest"?{scale:.72,q:.42}:{scale:1.05,q:.64},out=await PDFDocument.create();
    for(let n=1;n<=source.numPages;n++){
      const pageSource=await source.getPage(n),canvas=document.createElement("canvas");
      try{
        const original=pageSource.getViewport({scale:1}),scale=safeRenderScale(original.width,original.height,config.scale),view=pageSource.getViewport({scale});canvas.width=Math.ceil(view.width);canvas.height=Math.ceil(view.height);const ctx=canvas.getContext("2d");
        if(!ctx)throw new Error("Canvas is unavailable");
        ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);await pageSource.render({canvas,canvasContext:ctx,viewport:view}).promise;const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error("Image encoding failed")),"image/jpeg",config.q)),img=await out.embedJpg(await blob.arrayBuffer()),page=out.addPage([original.width,original.height]);page.drawImage(img,{x:0,y:0,width:original.width,height:original.height});
      }finally{releaseCanvas(canvas);pageSource.cleanup()}
      await yieldToBrowser();
    }
    save(await out.save(),"application/pdf","compressed.pdf");
  }finally{await source.destroy()}
}
