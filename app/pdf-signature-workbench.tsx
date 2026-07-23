"use client";

import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import type { Locale } from "./i18n";
import { ui } from "./i18n";
import { outputName } from "./pdf-extra-helpers.mjs";
import { PDF_RESOURCE_FAILURES, PDF_TASKS, PdfResourceError, assertPdfOutputBudget, assertPdfPageBudget, getPdfTaskLimits, parseRasterDimensions, validatePdfTaskFile } from "./pdf-resource-helpers.mjs";
import { pdfMessage } from "./pdf-specialized-locales.mjs";
import { formatBytes } from "./processing-helpers.mjs";

type Position = "bottom-left" | "bottom-center" | "bottom-right" | "top-right";

function download(data: Uint8Array, name: string) {
  const bytes = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

const canvasBlob = (canvas: HTMLCanvasElement) => new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Image encoding failed")), "image/png"));
const deviceMemory = () => typeof navigator !== "undefined" && "deviceMemory" in navigator ? Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory) || 4 : 4;
const releaseCanvas = (canvas: HTMLCanvasElement) => { canvas.width = 1; canvas.height = 1; };

export default function PdfSignatureWorkbench({ locale }: { locale: Locale }) {
  const t = ui[locale];
  const m = (key: string, values?: Record<string, string | number>) => pdfMessage(locale, key, values);
  const pdfInput = useRef<HTMLInputElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const pad = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const sourceBytes = useRef<ArrayBuffer | null>(null);
  const uploadedSignature = useRef<ArrayBuffer | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [pageNumber, setPageNumber] = useState(1);
  const [mode, setMode] = useState<"draw" | "upload">("draw");
  const [uploadName, setUploadName] = useState("");
  const [position, setPosition] = useState<Position>("bottom-right");
  const [widthPercent, setWidthPercent] = useState(24);
  const [ink, setInk] = useState<"black" | "blue">("black");
  const [hasDrawing, setHasDrawing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  useEffect(() => () => {
    sourceBytes.current = null;
    uploadedSignature.current = null;
    drawing.current = false;
  }, []);

  const inspectPdf = async (next: File | null) => {
    if (busy) return;
    setFile(null);
    setPageCount(0);
    setPageNumber(1);
    setStatus("");
    setError("");
    sourceBytes.current = null;
    if (!next) return;
    let limits: ReturnType<typeof getPdfTaskLimits>;
    try {
      limits = validatePdfTaskFile(next, PDF_TASKS.signature, deviceMemory());
    } catch (reason) {
      setError(reason instanceof PdfResourceError && reason.code === PDF_RESOURCE_FAILURES.fileTooLarge ? m("fileTooLarge", { size: formatBytes(reason.limit ?? 0) }) : m("openPdfError"));
      return;
    }
    setBusy(true);
    try {
      const { PDFDocument } = await import("pdf-lib");
      const bytes = await next.arrayBuffer();
      const document = await PDFDocument.load(bytes.slice(0), { updateMetadata: false });
      assertPdfPageBudget(document.getPageCount(), PDF_TASKS.signature, deviceMemory());
      sourceBytes.current = bytes;
      setFile(next);
      setPageCount(document.getPageCount());
    } catch (reason) {
      console.error(reason);
      setError(reason instanceof PdfResourceError && reason.code === PDF_RESOURCE_FAILURES.pageLimit ? m("pageLimit", { count: reason.limit ?? limits.maxPages }) : m("openPdfError"));
    } finally {
      setBusy(false);
    }
  };

  const point = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = event.currentTarget;
    const bounds = canvas.getBoundingClientRect();
    return { x: (event.clientX - bounds.left) * canvas.width / bounds.width, y: (event.clientY - bounds.top) * canvas.height / bounds.height };
  };

  const startDrawing = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    drawing.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    const context = event.currentTarget.getContext("2d");
    if (!context) return;
    const at = point(event);
    context.beginPath();
    context.moveTo(at.x, at.y);
  };

  const draw = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const context = event.currentTarget.getContext("2d");
    if (!context) return;
    const at = point(event);
    context.lineWidth = 4;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.strokeStyle = ink === "blue" ? "#16498b" : "#17191d";
    context.lineTo(at.x, at.y);
    context.stroke();
    setHasDrawing(true);
  };

  const stopDrawing = () => { drawing.current = false; };
  const clearPad = () => {
    const canvas = pad.current;
    canvas?.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawing(false);
  };

  const loadSignature = async (next: File | null) => {
    if (busy) return;
    uploadedSignature.current = null;
    setUploadName("");
    setError("");
    if (!next) return;
    if (next.size > 12 * 1024 * 1024) {
      setError(m("fileTooLarge", { size: "12 MB" }));
      return;
    }
    let bitmap: ImageBitmap | null = null;
    let canvas: HTMLCanvasElement | null = null;
    setBusy(true);
    try {
      const limits = getPdfTaskLimits(PDF_TASKS.signature, deviceMemory());
      const maxPixels = Math.min(6_000_000, limits.maxCanvasPixels);
      const prefix = new Uint8Array(await next.slice(0, Math.min(next.size, 1048576)).arrayBuffer());
      const hinted = parseRasterDimensions(prefix, next.type);
      if (hinted && hinted.pixels > maxPixels) throw new Error("image-pixel-limit");
      bitmap = await createImageBitmap(next);
      if (!bitmap.width || !bitmap.height || bitmap.width * bitmap.height > maxPixels) throw new Error("image-pixel-limit");
      const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height), Math.sqrt(maxPixels / (bitmap.width * bitmap.height)));
      canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Canvas is unavailable");
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      uploadedSignature.current = await (await canvasBlob(canvas)).arrayBuffer();
      setUploadName(next.name);
    } catch (reason) {
      console.error(reason);
      setError(m("sigImageError"));
    } finally {
      bitmap?.close();
      if (canvas) releaseCanvas(canvas);
      setBusy(false);
    }
  };

  const save = async () => {
    const bytes = sourceBytes.current;
    if (!file || !bytes) return;
    if (mode === "draw" && !hasDrawing) {
      setError(m("sigDrawFirst"));
      return;
    }
    if (mode === "upload" && !uploadedSignature.current) {
      setError(m("sigChooseImageFirst"));
      return;
    }
    setBusy(true);
    setError("");
    setStatus(t.working);
    try {
      const limits = validatePdfTaskFile(file, PDF_TASKS.signature, deviceMemory());
      const signatureBytes = mode === "draw" ? await (await canvasBlob(pad.current!)).arrayBuffer() : uploadedSignature.current!;
      const { PDFDocument } = await import("pdf-lib");
      const document = await PDFDocument.load(bytes.slice(0), { updateMetadata: false });
      assertPdfPageBudget(document.getPageCount(), PDF_TASKS.signature, deviceMemory());
      const signature = await document.embedPng(signatureBytes);
      const page = document.getPage(Math.max(0, Math.min(document.getPageCount() - 1, pageNumber - 1)));
      const { width, height } = page.getSize();
      const drawWidth = width * widthPercent / 100;
      const drawHeight = Math.min(height * .24, drawWidth * signature.height / signature.width);
      const margin = Math.min(width, height) * .055;
      const x = position === "bottom-left" ? margin : position === "bottom-center" ? (width - drawWidth) / 2 : width - drawWidth - margin;
      const y = position === "top-right" ? height - drawHeight - margin : margin;
      page.drawImage(signature, { x, y, width: drawWidth, height: drawHeight });
      const output = await document.save({ useObjectStreams: true, objectsPerTick: 32 });
      assertPdfOutputBudget(output.byteLength, limits);
      download(output, outputName(file.name, "signed"));
      setStatus(t.ready);
    } catch (reason) {
      console.error(reason);
      setStatus("");
      setError(m("processFailed"));
    } finally {
      setBusy(false);
    }
  };

  const positions: { value: Position; key: string }[] = [
    { value: "bottom-left", key: "bottomLeft" },
    { value: "bottom-center", key: "bottomCenter" },
    { value: "bottom-right", key: "bottomRight" },
    { value: "top-right", key: "topRight" },
  ];

  return <div className="workbench signature-workbench">
    <div className="dropzone" role="button" tabIndex={busy ? -1 : 0} aria-disabled={busy} onClick={() => { if (!busy) pdfInput.current?.click(); }} onKeyDown={event => { if (!busy && (event.key === "Enter" || event.key === " ")) pdfInput.current?.click(); }}>
      <input ref={pdfInput} type="file" accept=".pdf,application/pdf" disabled={busy} onChange={event => { void inspectPdf(event.target.files?.[0] ?? null); event.currentTarget.value = ""; }}/>
      <span className="pdf-extra-icon" aria-hidden="true">SIGN</span>
      <strong>{file ? file.name : m("sigChoosePdf")}</strong>
      <small>{file ? `${pageCount} ${t.pagesUnit}` : t.privateNote}</small>
    </div>
    {file && <>
      <div className="segmented signature-mode"><button type="button" className={mode === "draw" ? "active" : ""} onClick={() => setMode("draw")}>{m("sigDraw")}</button><button type="button" className={mode === "upload" ? "active" : ""} onClick={() => setMode("upload")}>{m("sigUpload")}</button></div>
      {mode === "draw" ? <div className="signature-pad-wrap"><canvas ref={pad} width={720} height={230} onPointerDown={startDrawing} onPointerMove={draw} onPointerUp={stopDrawing} onPointerCancel={stopDrawing} aria-label={m("sigPad")}/><div><span>{m("sigHint")}</span><div><button type="button" className={ink === "black" ? "active" : ""} onClick={() => setInk("black")}>{m("black")}</button><button type="button" className={ink === "blue" ? "active" : ""} onClick={() => setInk("blue")}>{m("blue")}</button><button type="button" onClick={clearPad}>{m("clear")}</button></div></div></div>
        : <div className="signature-upload"><input ref={imageInput} type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={event => { void loadSignature(event.target.files?.[0] ?? null); event.currentTarget.value = ""; }}/><button type="button" disabled={busy} onClick={() => imageInput.current?.click()}>{m("sigChooseImage")}</button><span>{uploadName || m("sigNoImage")}</span></div>}
      <div className="signature-settings"><label><span>{m("sigPage")}</span><input type="number" min={1} max={pageCount} value={pageNumber} onChange={event => setPageNumber(Math.max(1, Math.min(pageCount, Number(event.target.value) || 1)))}/></label><label><span>{m("sigWidth")}</span><input type="range" min={12} max={45} value={widthPercent} onChange={event => setWidthPercent(Number(event.target.value))}/><b>{widthPercent}%</b></label></div>
      <div className="settings"><label>{m("position")}</label><div className="segmented segmented--wrap">{positions.map(item => <button type="button" className={position === item.value ? "active" : ""} onClick={() => setPosition(item.value)} key={item.value}>{m(item.key)}</button>)}</div></div>
      <p className="signature-note">{m("sigNote")}</p>
      <button className="run-button" type="button" disabled={busy} onClick={() => void save()}>{busy ? t.working : m("sigSave")}</button>
    </>}
    {error && <p className="status status--error" role="alert">{error}</p>}
    {status && <p className="status status--success" aria-live="polite">{status}</p>}
  </div>;
}
