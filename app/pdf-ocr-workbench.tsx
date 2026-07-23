"use client";

import { useEffect, useRef, useState } from "react";
import type { Locale } from "./i18n";
import { ui } from "./i18n";
import { localeMeta } from "./locale-config";
import type { Worker as TesseractWorker } from "tesseract.js";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { outputName, parsePageSelection } from "./pdf-extra-helpers.mjs";
import { PDF_RESOURCE_FAILURES, PDF_TASKS, PdfResourceError, assertPdfDocumentPageBudget, assertPdfOutputBudget, assertPdfSelectionBudget, boundedRenderScale, classifyPdfRuntimeError, getPdfTaskLimits, validatePdfTaskFile } from "./pdf-resource-helpers.mjs";
import { pdfMessage } from "./pdf-specialized-locales.mjs";
import { formatBytes } from "./processing-helpers.mjs";

type OcrLanguage = "eng" | "chi_tra" | "chi_sim" | "jpn" | "kor";

function download(data: Uint8Array | string, type: string, name: string) {
  const part: BlobPart = typeof data === "string" ? data : data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
  const url = URL.createObjectURL(new Blob([part], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

const deviceMemory = () => typeof navigator !== "undefined" && "deviceMemory" in navigator ? Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory) || 4 : 4;
const releaseCanvas = (canvas: HTMLCanvasElement) => { canvas.width = 1; canvas.height = 1; };

export default function PdfOcrWorkbench({ locale }: { locale: Locale }) {
  const t = ui[locale];
  const m = (key: string, values?: Record<string, string | number>) => pdfMessage(locale, key, values);
  const inputRef = useRef<HTMLInputElement>(null);
  const sourceBytes = useRef<ArrayBuffer | null>(null);
  const workerRef = useRef<TesseractWorker | null>(null);
  const cancelled = useRef(false);
  const [file, setFile] = useState<File | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [pageRange, setPageRange] = useState("all");
  const [language, setLanguage] = useState<OcrLanguage>("eng");
  const [dpi, setDpi] = useState(150);
  const [alsoText, setAlsoText] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  useEffect(() => () => {
    cancelled.current = true;
    sourceBytes.current = null;
    const worker = workerRef.current;
    workerRef.current = null;
    if (worker) void worker.terminate().catch(() => undefined);
  }, []);

  const inspect = async (next: File | null) => {
    if (busy) return;
    setFile(null);
    setPageCount(0);
    setPageRange("all");
    setProgress(0);
    setStatus("");
    setError("");
    sourceBytes.current = null;
    if (!next) return;
    let limits: ReturnType<typeof getPdfTaskLimits>;
    try {
      limits = validatePdfTaskFile(next, PDF_TASKS.ocr, deviceMemory());
    } catch (reason) {
      setError(reason instanceof PdfResourceError && reason.code === PDF_RESOURCE_FAILURES.fileTooLarge ? m("fileTooLarge", { size: formatBytes(reason.limit ?? 0) }) : m("openPdfError"));
      return;
    }
    setBusy(true);
    let source: PDFDocumentProxy | null = null;
    try {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
      const bytes = await next.arrayBuffer();
      source = await pdfjs.getDocument({ data: new Uint8Array(bytes.slice(0)), disableAutoFetch: true, disableStream: true, stopAtErrors: true }).promise;
      const pages = source.numPages;
      assertPdfDocumentPageBudget(pages, PDF_TASKS.ocr, deviceMemory());
      sourceBytes.current = bytes;
      setFile(next);
      setPageCount(pages);
    } catch (reason) {
      console.error(reason);
      setError(reason instanceof PdfResourceError && reason.code === PDF_RESOURCE_FAILURES.pageLimit ? m("pageLimit", { count: reason.limit ?? limits.maxDocumentPages }) : m("openPdfError"));
    } finally {
      await source?.destroy().catch(() => undefined);
      setBusy(false);
    }
  };

  const cancel = async () => {
    cancelled.current = true;
    setStage(m("ocrCancelling"));
    try { await workerRef.current?.terminate(); } catch { /* Worker may already have stopped. */ }
    workerRef.current = null;
  };

  const run = async () => {
    const bytes = sourceBytes.current;
    if (!file || !bytes) return;
    let selected: number[];
    const limits = getPdfTaskLimits(PDF_TASKS.ocr, deviceMemory());
    try {
      selected = parsePageSelection(pageRange, pageCount) as number[];
      assertPdfSelectionBudget(selected.length, PDF_TASKS.ocr, deviceMemory());
    } catch (reason) {
      setError(reason instanceof PdfResourceError && reason.code === PDF_RESOURCE_FAILURES.pageLimit
        ? m("pageLimit", { count: reason.limit ?? limits.maxPages })
        : m("invalidRange", { count: pageCount }));
      return;
    }
    setBusy(true);
    setProgress(0);
    setError("");
    setStatus("");
    setStage(m("ocrLoading"));
    cancelled.current = false;
    let source: PDFDocumentProxy | null = null;
    try {
      const [{ createWorker }, pdfjs, { PDFDocument }] = await Promise.all([import("tesseract.js"), importPdfJs(), import("pdf-lib")]);
      const total = selected.length;
      const worker = await createWorker(language, 1, {
        logger: message => {
          const current = Math.min(1, Math.max(0, Number(message.progress) || 0));
          const processed = Number(workerProgressPage.current);
          setProgress(Math.min(99, Math.round((processed + current) / total * 100)));
        },
      });
      workerRef.current = worker;
      await worker.setParameters({ user_defined_dpi: String(dpi), preserve_interword_spaces: "1" });
      source = await pdfjs.getDocument({ data: new Uint8Array(bytes.slice(0)), disableAutoFetch: true, disableStream: true, stopAtErrors: true }).promise;
      const output = await PDFDocument.create();
      const textPages: string[] = [];
      let estimatedOutputBytes = 0;
      for (let order = 0; order < selected.length; order++) {
        if (cancelled.current) throw new Error("cancelled");
        const index = selected[order];
        workerProgressPage.current = order;
        setStage(m("ocrRecognizing", { page: index + 1 }));
        const page = await source.getPage(index + 1);
        const canvas = document.createElement("canvas");
        try {
          const base = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: boundedRenderScale(base.width, base.height, dpi / 72, limits.maxCanvasPixels) });
          canvas.width = Math.max(1, Math.ceil(viewport.width));
          canvas.height = Math.max(1, Math.ceil(viewport.height));
          const context = canvas.getContext("2d", { alpha: false });
          if (!context) throw new Error("Canvas is unavailable");
          context.fillStyle = "#fff";
          context.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvas, canvasContext: context, viewport }).promise;
          const result = await worker.recognize(canvas, { pdfTitle: file.name, pdfTextOnly: false }, { pdf: true, text: true });
          if (!result.data.pdf) throw new Error("missing-pdf-output");
          const recognizedBytes = new Uint8Array(result.data.pdf);
          estimatedOutputBytes += recognizedBytes.byteLength;
          assertPdfOutputBudget(estimatedOutputBytes, limits);
          textPages.push(result.data.text ?? "");
          const recognized = await PDFDocument.load(recognizedBytes, { updateMetadata: false });
          const embedded = await output.embedPage(recognized.getPage(0));
          const target = output.addPage([base.width, base.height]);
          target.drawPage(embedded, { x: 0, y: 0, width: base.width, height: base.height });
        } finally {
          releaseCanvas(canvas);
          page.cleanup();
        }
        setProgress(Math.round((order + 1) / total * 100));
        await new Promise(resolve => window.setTimeout(resolve, 0));
      }
      output.setTitle(file.name.replace(/\.pdf$/i, ""));
      output.setProducer("Just PDF Tools browser OCR");
      const outputBytes = await output.save({ useObjectStreams: true, objectsPerTick: 24 });
      assertPdfOutputBudget(outputBytes.byteLength, limits);
      download(outputBytes, "application/pdf", outputName(file.name, "searchable"));
      if (alsoText) download(textPages.map((text, index) => `--- ${m("extraPageHeading", { page: selected[index] + 1 })} ---\n${text}`).join("\n\n"), "text/plain;charset=utf-8", outputName(file.name, "ocr", "txt"));
      setStatus(m("ocrDone"));
    } catch (reason) {
      console.error(reason);
      setStatus("");
      const failure = classifyPdfRuntimeError(reason);
      if (cancelled.current || failure === PDF_RESOURCE_FAILURES.cancelled) setError(m("ocrCancelled"));
      else setError(m("ocrFailed"));
    } finally {
      try { await workerRef.current?.terminate(); } catch { /* Best-effort worker cleanup. */ }
      workerRef.current = null;
      try { await source?.destroy(); } catch { /* Best-effort PDF.js cleanup. */ }
      setBusy(false);
    }
  };

  const workerProgressPage = useRef(0);
  const languageNames = new Intl.DisplayNames([localeMeta[locale].htmlLang], { type: "language" });
  const languages: { value: OcrLanguage; tag: string }[] = [
    { value: "eng", tag: "en" }, { value: "chi_tra", tag: "zh-Hant" },
    { value: "chi_sim", tag: "zh-Hans" }, { value: "jpn", tag: "ja" }, { value: "kor", tag: "ko" },
  ];

  return <div className="workbench ocr-workbench">
    <div className="dropzone" role="button" tabIndex={busy ? -1 : 0} aria-disabled={busy} onClick={() => !busy && inputRef.current?.click()} onKeyDown={event => { if (!busy && (event.key === "Enter" || event.key === " ")) inputRef.current?.click(); }}>
      <input ref={inputRef} type="file" accept=".pdf,application/pdf" disabled={busy} onChange={event => { void inspect(event.target.files?.[0] ?? null); event.currentTarget.value = ""; }}/>
      <span className="pdf-extra-icon" aria-hidden="true">OCR</span>
      <strong>{file ? file.name : m("ocrChoose")}</strong>
      <small>{file ? `${pageCount} ${t.pagesUnit}` : t.privateNote}</small>
    </div>
    {file && <>
      <label className="pdf-extra-field"><span>{m("pageRange")}</span><input value={pageRange} disabled={busy} onChange={event => setPageRange(event.target.value)} placeholder="all / 1-3,5"/><small>{m("ocrBatch")}</small></label>
      <div className="settings"><label>{m("ocrLanguage")}</label><select className="ocr-select" disabled={busy} value={language} onChange={event => setLanguage(event.target.value as OcrLanguage)}>{languages.map(item => <option value={item.value} key={item.value}>{languageNames.of(item.tag) ?? item.tag}</option>)}</select></div>
      <div className="settings"><label>DPI</label><div className="segmented">{[120, 150, 200].map(value => <button type="button" disabled={busy} className={dpi === value ? "active" : ""} onClick={() => setDpi(value)} key={value}>{value}</button>)}</div></div>
      <label className="pdf-extra-check"><input type="checkbox" disabled={busy} checked={alsoText} onChange={event => setAlsoText(event.target.checked)}/><span>{m("ocrDownloadText")}</span></label>
      <p className="ocr-note">{m("ocrModelNote")}</p>
      {busy ? <div className="ocr-running"><div className="organizer-progress" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${progress}%` }}/><small>{progress}%</small></div><p>{stage}</p><button type="button" className="secondary-action" onClick={() => void cancel()}>{m("ocrCancel")}</button></div>
        : <button className="run-button" type="button" onClick={() => void run()}>{m("ocrCreate")}</button>}
    </>}
    {error && <p className="status status--error" role="alert">{error}</p>}
    {status && <p className="status status--success" aria-live="polite">{status}</p>}
  </div>;
}

async function importPdfJs() {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  return pdfjs;
}
