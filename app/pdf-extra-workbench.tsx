"use client";

import { useRef, useState } from "react";
import type { Locale } from "./i18n";
import { ui } from "./i18n";
import type { ToolKind } from "./tools-data";
import { normalizeRotation, outputName, parsePageSelection, textItemsToString } from "./pdf-extra-helpers.mjs";
import { PDF_RESOURCE_FAILURES, PDF_TASKS, PdfResourceError, assertPdfDocumentPageBudget, assertPdfOutputBudget, assertPdfPageBudget, boundedRenderScale, getPdfTaskLimits, validatePdfTaskFile } from "./pdf-resource-helpers.mjs";
import { pdfMessage } from "./pdf-specialized-locales.mjs";
import { formatBytes, getMemoryProfile } from "./processing-helpers.mjs";

type ExtraKind = Extract<ToolKind, "rotate" | "metadata" | "extract-text" | "screenshot">;
type MetadataFields = { title: string; author: string; subject: string; keywords: string; creator: string };

const emptyMetadata: MetadataFields = { title: "", author: "", subject: "", keywords: "", creator: "" };

function download(data: BlobPart | Uint8Array, type: string, name: string) {
  const part: BlobPart = data instanceof Uint8Array
    ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer
    : data;
  const url = URL.createObjectURL(new Blob([part], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number) {
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Image encoding failed")), type, quality));
}

const deviceMemory = () => typeof navigator !== "undefined" && "deviceMemory" in navigator ? Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory) || 4 : 4;
const taskForKind = (kind: ExtraKind) => kind === "rotate" ? PDF_TASKS.rotate : kind === "metadata" ? PDF_TASKS.metadata : kind === "extract-text" ? PDF_TASKS.text : PDF_TASKS.screenshot;
const nextFrame = () => new Promise<void>(resolve => window.setTimeout(resolve, 0));

export default function PdfExtraWorkbench({ kind, locale }: { kind: ExtraKind; locale: Locale }) {
  const t = ui[locale];
  const m = (key: string, values?: Record<string, string | number>) => pdfMessage(locale, key, values);
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [pageRange, setPageRange] = useState("all");
  const [rotation, setRotation] = useState(90);
  const [metadata, setMetadata] = useState<MetadataFields>(emptyMetadata);
  const [clearMetadata, setClearMetadata] = useState(false);
  const [imageFormat, setImageFormat] = useState<"png" | "jpg" | "webp">("png");
  const [dpi, setDpi] = useState(150);
  const [textFormat, setTextFormat] = useState<"txt" | "md" | "json">("txt");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  const inspectFile = async (next: File | null) => {
    if (busy) return;
    setFile(null);
    setPageCount(0);
    setPageRange("all");
    setStatus("");
    setError("");
    setMetadata(emptyMetadata);
    if (!next) return;
    const task = taskForKind(kind);
    let limits: ReturnType<typeof getPdfTaskLimits>;
    try {
      limits = validatePdfTaskFile(next, task, deviceMemory());
    } catch (reason) {
      setError(reason instanceof PdfResourceError && reason.code === PDF_RESOURCE_FAILURES.fileTooLarge ? m("fileTooLarge", { size: formatBytes(reason.limit ?? 0) }) : m("openPdfError"));
      return;
    }
    setBusy(true);
    try {
      const { PDFDocument } = await import("pdf-lib");
      const document = await PDFDocument.load(await next.arrayBuffer(), { updateMetadata: false });
      const pages = document.getPageCount();
      if (kind === "extract-text" || kind === "screenshot") assertPdfDocumentPageBudget(pages, task, deviceMemory());
      else assertPdfPageBudget(pages, task, deviceMemory());
      setPageCount(pages);
      setFile(next);
      setMetadata({
        title: document.getTitle() ?? "",
        author: document.getAuthor() ?? "",
        subject: document.getSubject() ?? "",
        keywords: document.getKeywords() ?? "",
        creator: document.getCreator() ?? "",
      });
    } catch (reason) {
      console.error(reason);
      setFile(null);
      setError(reason instanceof PdfResourceError && reason.code === PDF_RESOURCE_FAILURES.pageLimit ? m("pageLimit", { count: reason.limit ?? limits.maxDocumentPages }) : m("openPdfError"));
    } finally {
      setBusy(false);
    }
  };

  const run = async () => {
    if (!file || !pageCount) return;
    setBusy(true);
    setError("");
    setStatus(t.working);
    try {
      const task = taskForKind(kind);
      const limits = validatePdfTaskFile(file, task, deviceMemory());
      const selected = kind === "metadata" ? [] : parsePageSelection(pageRange, pageCount) as number[];
      if (kind !== "metadata") assertPdfPageBudget(selected.length, task, deviceMemory());
      if (kind === "rotate" || kind === "metadata") {
        const { PDFDocument, degrees } = await import("pdf-lib");
        const document = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
        assertPdfPageBudget(document.getPageCount(), task, deviceMemory());
        if (kind === "rotate") {
          const pages = document.getPages();
          for (let order = 0; order < selected.length; order += 1) {
            const index = selected[order];
            const page = pages[index];
            page.setRotation(degrees(normalizeRotation(page.getRotation().angle, rotation)));
            if (order % 80 === 79) await nextFrame();
          }
        } else {
          const value = clearMetadata ? emptyMetadata : metadata;
          document.setTitle(value.title);
          document.setAuthor(value.author);
          document.setSubject(value.subject);
          document.setKeywords(value.keywords.split(",").map(item => item.trim()).filter(Boolean));
          document.setCreator(value.creator);
          document.setProducer("Just PDF Tools - browser processing");
          document.setModificationDate(new Date());
        }
        const output = await document.save({ useObjectStreams: true, objectsPerTick: 32 });
        assertPdfOutputBudget(output.byteLength, limits);
        download(output, "application/pdf", outputName(file.name, kind === "rotate" ? "rotated" : "metadata"));
      } else {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
        const source = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), disableAutoFetch: true, disableStream: true, stopAtErrors: true }).promise;
        try {
          if (kind === "extract-text") {
            const pages: { page: number; text: string }[] = [];
            let estimatedBytes = 0;
            for (let order = 0; order < selected.length; order += 1) {
              const index = selected[order];
              const page = await source.getPage(index + 1);
              try {
                const content = await page.getTextContent();
                const text = textItemsToString(content.items);
                estimatedBytes += text.length * 2;
                assertPdfOutputBudget(estimatedBytes, limits);
                pages.push({ page: index + 1, text });
              } finally {
                page.cleanup();
              }
              if (order % 4 === 3) await nextFrame();
            }
            const body = textFormat === "json"
              ? JSON.stringify({ source: file.name, pages }, null, 2)
              : pages.map(item => textFormat === "md" ? `## ${m("extraPageHeading", { page: item.page })}\n\n${item.text}` : `--- ${m("extraPageHeading", { page: item.page })} ---\n${item.text}`).join("\n\n");
            assertPdfOutputBudget(new Blob([body]).size, limits);
            const mime = textFormat === "json" ? "application/json" : textFormat === "md" ? "text/markdown" : "text/plain";
            download(body, `${mime};charset=utf-8`, outputName(file.name, "text", textFormat));
          } else {
            const JSZip = (await import("jszip")).default;
            let zip = new JSZip();
            let zipBytes = 0;
            let part = 1;
            let hasParts = false;
            let only: Blob | null = null;
            const batchLimit = Math.min(limits.maxOutputBytes, getMemoryProfile(deviceMemory()).zipBatchBytes);
            const mime = imageFormat === "jpg" ? "image/jpeg" : imageFormat === "webp" ? "image/webp" : "image/png";
            for (let order = 0; order < selected.length; order += 1) {
              const index = selected[order];
              const page = await source.getPage(index + 1);
              const canvas = document.createElement("canvas");
              let blob: Blob;
              try {
                const base = page.getViewport({ scale: 1 });
                const viewport = page.getViewport({ scale: boundedRenderScale(base.width, base.height, dpi / 72, limits.maxCanvasPixels) });
                canvas.width = Math.max(1, Math.ceil(viewport.width));
                canvas.height = Math.max(1, Math.ceil(viewport.height));
                const context = canvas.getContext("2d");
                if (!context) throw new Error("Canvas is unavailable");
                context.fillStyle = "#fff";
                context.fillRect(0, 0, canvas.width, canvas.height);
                await page.render({ canvas, canvasContext: context, viewport }).promise;
                blob = await toBlob(canvas, mime, imageFormat === "png" ? undefined : 0.9);
                if (blob.type !== mime) throw new Error("unsupported-format");
              } finally {
                canvas.width = 1;
                canvas.height = 1;
                page.cleanup();
              }
              only = blob!;
              if (selected.length > 1) {
                if (blob!.size > batchLimit) throw new PdfResourceError(PDF_RESOURCE_FAILURES.outputTooLarge, { actual: blob!.size, limit: batchLimit });
                zip.file(`page-${String(index + 1).padStart(3, "0")}.${imageFormat}`, blob!);
                zipBytes += blob!.size;
                if (zipBytes >= batchLimit && order < selected.length - 1) {
                  hasParts = true;
                  download(await zip.generateAsync({ type: "blob", streamFiles: true }), "application/zip", outputName(file.name, `screenshots-part-${String(part).padStart(3, "0")}`, "zip"));
                  part += 1;
                  zip = new JSZip();
                  zipBytes = 0;
                }
              }
              await nextFrame();
            }
            if (selected.length === 1 && only) download(only, mime, outputName(file.name, `page-${selected[0] + 1}`, imageFormat));
            else download(await zip.generateAsync({ type: "blob", streamFiles: true }), "application/zip", outputName(file.name, hasParts ? `screenshots-part-${String(part).padStart(3, "0")}` : "screenshots", "zip"));
          }
        } finally {
          await source.destroy();
        }
      }
      setStatus(t.ready);
    } catch (reason) {
      console.error(reason);
      setStatus("");
      setError(reason instanceof PdfResourceError && reason.code === PDF_RESOURCE_FAILURES.pageLimit
        ? m("pageLimit", { count: reason.limit ?? 0 })
        : reason instanceof Error && /page|range/i.test(reason.message)
        ? m("invalidRange", { count: pageCount })
        : reason instanceof Error && reason.message === "unsupported-format"
          ? m("formatUnsupported", { format: imageFormat.toUpperCase() })
          : m("processFailed"));
    } finally {
      setBusy(false);
    }
  };

  const action = kind === "rotate" ? m("extraRotate")
    : kind === "metadata" ? m("extraMetadata")
      : kind === "extract-text" ? m("extraText")
        : m("extraImages");
  const metadataLabels: Record<keyof MetadataFields, string> = {
    title: m("metaTitle"), author: m("metaAuthor"), subject: m("metaSubject"), keywords: m("metaKeywords"), creator: m("metaCreator"),
  };

  return <div className="workbench pdf-extra-workbench">
    <div className="dropzone" role="button" tabIndex={busy ? -1 : 0} aria-disabled={busy} onClick={() => { if (!busy) inputRef.current?.click(); }} onKeyDown={event => { if (!busy && (event.key === "Enter" || event.key === " ")) inputRef.current?.click(); }}>
      <input ref={inputRef} type="file" accept=".pdf,application/pdf" disabled={busy} onChange={event => { void inspectFile(event.target.files?.[0] ?? null); event.currentTarget.value = ""; }} />
      <span className="pdf-extra-icon" aria-hidden="true">PDF</span>
      <strong>{file ? file.name : m("choosePdf")}</strong>
      <small>{file ? `${pageCount || "-"} ${t.pagesUnit}` : t.privateNote}</small>
    </div>

    {file && kind !== "metadata" && <label className="pdf-extra-field"><span>{m("pageRange")}</span><input value={pageRange} disabled={busy} onChange={event => setPageRange(event.target.value)} placeholder="all / 1-3, 5"/><small>{m("rangeHint", { count: pageCount })}</small></label>}

    {file && kind === "rotate" && <div className="settings"><label>{m("extraRotation")}</label><div className="segmented">{[90, 180, 270].map(value => <button className={rotation === value ? "active" : ""} type="button" onClick={() => setRotation(value)} key={value}>{value}°</button>)}</div></div>}

    {file && kind === "metadata" && <div className="pdf-extra-fields">
      <label className="pdf-extra-check"><input type="checkbox" checked={clearMetadata} onChange={event => setClearMetadata(event.target.checked)}/><span>{m("extraClearMetadata")}</span></label>
      {!clearMetadata && (Object.keys(metadata) as (keyof MetadataFields)[]).map(key => <label className="pdf-extra-field" key={key}><span>{metadataLabels[key]}</span><input value={metadata[key]} maxLength={key === "keywords" ? 20000 : 10000} disabled={busy} onChange={event => setMetadata(current => ({ ...current, [key]: event.target.value }))}/></label>)}
    </div>}

    {file && kind === "extract-text" && <div className="settings"><label>{m("outputFormat")}</label><div className="segmented">{(["txt", "md", "json"] as const).map(value => <button className={textFormat === value ? "active" : ""} type="button" onClick={() => setTextFormat(value)} key={value}>{value.toUpperCase()}</button>)}</div></div>}

    {file && kind === "screenshot" && <div className="pdf-extra-fields"><div className="settings"><label>DPI</label><div className="segmented">{[72, 150, 300].map(value => <button className={dpi === value ? "active" : ""} type="button" onClick={() => setDpi(value)} key={value}>{value}</button>)}</div></div><div className="settings"><label>{m("imageFormat")}</label><div className="segmented">{(["png", "jpg", "webp"] as const).map(value => <button className={imageFormat === value ? "active" : ""} type="button" onClick={() => setImageFormat(value)} key={value}>{value.toUpperCase()}</button>)}</div></div></div>}

    {error && <p className="status status--error" role="alert">{error}</p>}
    <button className="run-button" type="button" disabled={!file || !pageCount || busy} onClick={() => void run()}>{busy ? <span className="spinner"/> : "✓"} {busy ? t.working : action}</button>
    {status && <p className="status status--success" aria-live="polite">{status}</p>}
  </div>;
}
