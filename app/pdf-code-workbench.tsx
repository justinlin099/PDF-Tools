"use client";

import { useEffect, useRef, useState } from "react";
import type { Locale } from "./i18n";
import { ui } from "./i18n";
import { encodeBarcode } from "./pdf-code-helpers.mjs";
import { outputName } from "./pdf-extra-helpers.mjs";
import { PDF_RESOURCE_FAILURES, PDF_TASKS, PdfResourceError, assertPdfOutputBudget, assertPdfPageBudget, getPdfTaskLimits, validatePdfTaskFile } from "./pdf-resource-helpers.mjs";
import { pdfMessage } from "./pdf-specialized-locales.mjs";
import { formatBytes } from "./processing-helpers.mjs";

type CodeMode = "qr" | "barcode";
type BarcodeFormat = "CODE128" | "EAN13" | "UPCA";
type Position = "top-left" | "top-right" | "bottom-left" | "bottom-right" | "center";

function download(data: Uint8Array, name: string) {
  const bytes = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function barcodeDataUrl(format: BarcodeFormat, value: string) {
  const result = encodeBarcode(format, value);
  const moduleWidth = 3;
  const quiet = 36;
  const width = result.modules.length * moduleWidth + quiet * 2;
  const height = 310;
  const canvas = document.createElement("canvas");
  try {
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, width, height);
    context.fillStyle = "#111";
    for (let index = 0; index < result.modules.length; index++) if (result.modules[index] === "1") context.fillRect(quiet + index * moduleWidth, 20, moduleWidth, 225);
    context.font = "600 30px ui-monospace, monospace";
    context.textAlign = "center";
    context.fillText(result.displayValue, width / 2, 286, width - 30);
    return canvas.toDataURL("image/png");
  } finally {
    canvas.width = 1;
    canvas.height = 1;
  }
}

const deviceMemory = () => typeof navigator !== "undefined" && "deviceMemory" in navigator ? Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory) || 4 : 4;
const nextFrame = () => new Promise<void>(resolve => window.setTimeout(resolve, 0));

export default function PdfCodeWorkbench({ locale }: { locale: Locale }) {
  const t = ui[locale];
  const m = (key: string, values?: Record<string, string | number>) => pdfMessage(locale, key, values);
  const inputRef = useRef<HTMLInputElement>(null);
  const sourceBytes = useRef<ArrayBuffer | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [mode, setMode] = useState<CodeMode>("qr");
  const [content, setContent] = useState("https://pdf.justinl.in/");
  const [format, setFormat] = useState<BarcodeFormat>("CODE128");
  const [pageNumber, setPageNumber] = useState(1);
  const [allPages, setAllPages] = useState(false);
  const [position, setPosition] = useState<Position>("bottom-right");
  const [widthPercent, setWidthPercent] = useState(20);
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  useEffect(() => () => { sourceBytes.current = null; }, []);

  const inspect = async (next: File | null) => {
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
      limits = validatePdfTaskFile(next, PDF_TASKS.code, deviceMemory());
    } catch (reason) {
      setError(reason instanceof PdfResourceError && reason.code === PDF_RESOURCE_FAILURES.fileTooLarge ? m("fileTooLarge", { size: formatBytes(reason.limit ?? 0) }) : m("openPdfError"));
      return;
    }
    setBusy(true);
    try {
      const { PDFDocument } = await import("pdf-lib");
      const bytes = await next.arrayBuffer();
      const document = await PDFDocument.load(bytes.slice(0), { updateMetadata: false });
      assertPdfPageBudget(document.getPageCount(), PDF_TASKS.code, deviceMemory());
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

  const generate = async () => {
    setError("");
    const value = content.trim();
    if (!value) throw new Error(m("codeEnter"));
    try {
      const dataUrl = mode === "qr"
        ? await (await import("qrcode")).default.toDataURL(value, { errorCorrectionLevel: "M", width: 900, margin: 3, color: { dark: "#111111", light: "#ffffff" } })
        : barcodeDataUrl(format, value);
      setPreview(dataUrl);
      return dataUrl;
    } catch (reason) {
      console.error(reason);
      const message = mode === "qr"
        ? m("codeQrTooLong")
        : format === "CODE128"
          ? m("code128Rule")
          : m("codeBarcodeInvalid", { format });
      setError(message);
      throw new Error(message);
    }
  };

  const save = async () => {
    const bytes = sourceBytes.current;
    if (!file || !bytes) return;
    setBusy(true);
    setStatus(t.working);
    setError("");
    try {
      const limits = validatePdfTaskFile(file, PDF_TASKS.code, deviceMemory());
      const dataUrl = await generate();
      const imageBytes = await (await fetch(dataUrl)).arrayBuffer();
      const { PDFDocument } = await import("pdf-lib");
      const document = await PDFDocument.load(bytes.slice(0), { updateMetadata: false });
      assertPdfPageBudget(document.getPageCount(), PDF_TASKS.code, deviceMemory());
      const image = await document.embedPng(imageBytes);
      const targets = allPages ? document.getPages() : [document.getPage(Math.max(0, Math.min(document.getPageCount() - 1, pageNumber - 1)))];
      for (let index = 0; index < targets.length; index += 1) {
        const page = targets[index];
        const { width, height } = page.getSize();
        const drawWidth = width * widthPercent / 100;
        const drawHeight = Math.min(height * .3, drawWidth * image.height / image.width);
        const margin = Math.min(width, height) * .05;
        const x = position.endsWith("left") ? margin : position.endsWith("right") ? width - drawWidth - margin : (width - drawWidth) / 2;
        const y = position.startsWith("top") ? height - drawHeight - margin : position.startsWith("bottom") ? margin : (height - drawHeight) / 2;
        page.drawImage(image, { x, y, width: drawWidth, height: drawHeight });
        if (index % 24 === 23) await nextFrame();
      }
      const output = await document.save({ useObjectStreams: true, objectsPerTick: 32 });
      assertPdfOutputBudget(output.byteLength, limits);
      download(output, outputName(file.name, mode === "qr" ? "qr" : "barcode"));
      setStatus(t.ready);
    } catch (reason) {
      console.error(reason);
      setStatus("");
      const message = reason instanceof Error ? reason.message : "";
      const known = new Set([m("codeEnter"), m("codeQrTooLong"), m("code128Rule"), m("codeBarcodeInvalid", { format })]);
      if (!known.has(message)) setError(m("processFailed"));
    } finally {
      setBusy(false);
    }
  };

  const positions: { value: Position; key: string }[] = [
    { value: "top-left", key: "topLeft" }, { value: "top-right", key: "topRight" },
    { value: "center", key: "center" }, { value: "bottom-left", key: "bottomLeft" }, { value: "bottom-right", key: "bottomRight" },
  ];

  return <div className="workbench code-workbench">
    <div className="dropzone" role="button" tabIndex={busy ? -1 : 0} aria-disabled={busy} onClick={() => { if (!busy) inputRef.current?.click(); }} onKeyDown={event => { if (!busy && (event.key === "Enter" || event.key === " ")) inputRef.current?.click(); }}>
      <input ref={inputRef} type="file" accept=".pdf,application/pdf" disabled={busy} onChange={event => { void inspect(event.target.files?.[0] ?? null); event.currentTarget.value = ""; }}/>
      <span className="pdf-extra-icon" aria-hidden="true">CODE</span>
      <strong>{file ? file.name : m("codeChoosePdf")}</strong>
      <small>{file ? `${pageCount} ${t.pagesUnit}` : t.privateNote}</small>
    </div>
    {file && <>
      <div className="segmented code-mode"><button type="button" className={mode === "qr" ? "active" : ""} onClick={() => { setMode("qr"); setPreview(""); }}>QR Code</button><button type="button" className={mode === "barcode" ? "active" : ""} onClick={() => { setMode("barcode"); setPreview(""); }}>{m("codeBarcode")}</button></div>
      {mode === "barcode" && <div className="settings"><label>{m("codeBarcodeFormat")}</label><div className="segmented">{(["CODE128", "EAN13", "UPCA"] as const).map(value => <button type="button" key={value} className={format === value ? "active" : ""} onClick={() => { setFormat(value); setPreview(""); }}>{value}</button>)}</div></div>}
      <label className="code-content"><span>{mode === "qr" ? m("codeQrContent") : m("codeBarcodeContent")}</span><textarea maxLength={mode === "qr" ? 2400 : 80} rows={mode === "qr" ? 3 : 1} value={content} onChange={event => { setContent(event.target.value); setPreview(""); }}/><small>{mode === "qr" ? m("codeQrHint") : format === "CODE128" ? m("code128Rule") : format === "EAN13" ? m("codeEanRule") : m("codeUpcaRule")}</small></label>
      <div className="code-preview-row"><button type="button" className="secondary-action" onClick={() => void generate().catch(() => undefined)}>{m("codePreviewButton")}</button>{preview ? <>{/* Generated data URL cannot use Next/Image. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={preview} alt={m("codePreviewAlt")}/></> : <span>{m("codeNoPreview")}</span>}</div>
      <div className="signature-settings"><label><span>{m("page")}</span><input type="number" min={1} max={pageCount} disabled={allPages} value={pageNumber} onChange={event => setPageNumber(Math.max(1, Math.min(pageCount, Number(event.target.value) || 1)))}/></label><label><span>{m("codeWidth")}</span><input type="range" min={10} max={45} value={widthPercent} onChange={event => setWidthPercent(Number(event.target.value))}/><b>{widthPercent}%</b></label></div>
      <label className="pdf-extra-check"><input type="checkbox" checked={allPages} onChange={event => setAllPages(event.target.checked)}/><span>{m("codeAllPages")}</span></label>
      <div className="settings"><label>{m("position")}</label><div className="segmented segmented--wrap">{positions.map(item => <button type="button" key={item.value} className={position === item.value ? "active" : ""} onClick={() => setPosition(item.value)}>{m(item.key)}</button>)}</div></div>
      <button className="run-button" type="button" disabled={busy} onClick={() => void save()}>{busy ? t.working : m("codeSave")}</button>
    </>}
    {error && <p className="status status--error" role="alert">{error}</p>}
    {status && <p className="status status--success" aria-live="polite">{status}</p>}
  </div>;
}
