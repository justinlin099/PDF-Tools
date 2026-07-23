"use client";

import { useEffect, useRef, useState } from "react";
import type { Locale } from "./i18n";
import { ui } from "./i18n";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { classifyPageDifference, pixelDifferenceRatio, textSimilarity } from "./pdf-compare-helpers.mjs";
import { textItemsToString } from "./pdf-extra-helpers.mjs";
import { PDF_RESOURCE_FAILURES, PDF_TASKS, PdfResourceError, assertPdfPageBudget, assertPdfTotalBudget, boundedRenderScale, classifyPdfRuntimeError, getPdfTaskLimits, validatePdfTaskFile } from "./pdf-resource-helpers.mjs";
import { pdfMessage } from "./pdf-specialized-locales.mjs";
import { formatBytes } from "./processing-helpers.mjs";

type CompareFile = { file: File; pages: number };
type PageResult = {
  page: number;
  kind: "same" | "text" | "visual" | "both" | "missing";
  textSimilarity: number;
  visualDifference: number;
  preview: string;
};

async function importPdfJs() {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  return pdfjs;
}

const deviceMemory = () => typeof navigator !== "undefined" && "deviceMemory" in navigator ? Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory) || 4 : 4;
const nextFrame = () => new Promise<void>(resolve => window.setTimeout(resolve, 0));
const releaseCanvas = (canvas: HTMLCanvasElement) => { canvas.width = 1; canvas.height = 1; };
const releaseResults = (results: PageResult[]) => results.forEach(result => { if (result.preview) URL.revokeObjectURL(result.preview); });

async function renderPage(page: PDFPageProxy, maxCanvasPixels: number, width = 620) {
  const base = page.getViewport({ scale: 1 });
  const scale = boundedRenderScale(base.width, base.height, Math.min(1.15, width / Math.max(1, base.width)), maxCanvasPixels);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  try {
    canvas.width = Math.max(1, Math.ceil(viewport.width));
    canvas.height = Math.max(1, Math.ceil(viewport.height));
    const context = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
    if (!context) throw new Error("Canvas is unavailable");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: context, viewport }).promise;
    return context.getImageData(0, 0, canvas.width, canvas.height);
  } finally {
    releaseCanvas(canvas);
  }
}

async function makeDiffPreview(left: ImageData, right: ImageData, width: number, height: number) {
  const canvas = document.createElement("canvas");
  try {
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable");
    const output = context.createImageData(width, height);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 4;
      const leftOffset = (y * left.width + x) * 4;
      const rightOffset = (y * right.width + x) * 4;
      const delta = Math.abs(left.data[leftOffset] - right.data[rightOffset]) + Math.abs(left.data[leftOffset + 1] - right.data[rightOffset + 1]) + Math.abs(left.data[leftOffset + 2] - right.data[rightOffset + 2]);
      if (delta > 54) {
        output.data[offset] = 211;
        output.data[offset + 1] = 35;
        output.data[offset + 2] = 53;
        output.data[offset + 3] = 235;
      } else {
        const gray = Math.round((right.data[rightOffset] + right.data[rightOffset + 1] + right.data[rightOffset + 2]) / 3);
        output.data[offset] = 235 + Math.round(gray * .08);
        output.data[offset + 1] = 235 + Math.round(gray * .08);
        output.data[offset + 2] = 235 + Math.round(gray * .08);
        output.data[offset + 3] = 255;
      }
    }
    context.putImageData(output, 0, 0);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("Diff encoding failed")), "image/jpeg", .74));
    return URL.createObjectURL(blob);
  } finally {
    releaseCanvas(canvas);
  }
}

function downloadReport(left: string, right: string, results: PageResult[]) {
  const body = JSON.stringify({ left, right, comparedAt: new Date().toISOString(), summary: { pages: results.length, changed: results.filter(item => item.kind !== "same").length }, pages: results.map(item => ({ page: item.page, kind: item.kind, textSimilarity: item.textSimilarity, visualDifference: item.visualDifference })) }, null, 2);
  const url = URL.createObjectURL(new Blob([body], { type: "application/json;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "pdf-comparison-report.json";
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export default function PdfCompareWorkbench({ locale }: { locale: Locale }) {
  const t = ui[locale];
  const m = (key: string, values?: Record<string, string | number>) => pdfMessage(locale, key, values);
  const inputs = [useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null)];
  const resultsRef = useRef<PageResult[]>([]);
  const compareRequest = useRef(0);
  const [files, setFiles] = useState<[CompareFile | null, CompareFile | null]>([null, null]);
  const [results, setResults] = useState<PageResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");

  const commitResults = (next: PageResult[]) => { resultsRef.current = next; setResults(next); };
  const clearResults = () => { releaseResults(resultsRef.current); commitResults([]); };

  useEffect(() => () => {
    compareRequest.current += 1;
    releaseResults(resultsRef.current);
    resultsRef.current = [];
  }, []);

  const inspect = async (index: 0 | 1, file: File | null) => {
    if (busy) return;
    setError("");
    clearResults();
    if (!file) {
      setFiles(current => { const next = [...current] as [CompareFile | null, CompareFile | null]; next[index] = null; return next; });
      return;
    }
    let limits: ReturnType<typeof getPdfTaskLimits>;
    try {
      limits = validatePdfTaskFile(file, PDF_TASKS.compare, deviceMemory());
      const other = files[index === 0 ? 1 : 0];
      assertPdfTotalBudget(file.size + (other?.file.size ?? 0), PDF_TASKS.compare, deviceMemory());
    } catch (reason) {
      setError(reason instanceof PdfResourceError && (reason.code === PDF_RESOURCE_FAILURES.fileTooLarge || reason.code === PDF_RESOURCE_FAILURES.totalTooLarge) ? m("fileTooLarge", { size: formatBytes(reason.limit ?? 0) }) : m("openPdfError"));
      return;
    }
    setBusy(true);
    let source: PDFDocumentProxy | null = null;
    try {
      const pdfjs = await importPdfJs();
      source = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), disableAutoFetch: true, disableStream: true, stopAtErrors: true }).promise;
      const pages = source.numPages;
      assertPdfPageBudget(pages, PDF_TASKS.compare, deviceMemory());
      setFiles(current => { const next = [...current] as [CompareFile | null, CompareFile | null]; next[index] = { file, pages }; return next; });
    } catch (reason) {
      console.error(reason);
      setError(reason instanceof PdfResourceError && reason.code === PDF_RESOURCE_FAILURES.pageLimit ? m("pageLimit", { count: reason.limit ?? limits.maxPages }) : m("openPdfError"));
    } finally {
      await source?.destroy().catch(() => undefined);
      setBusy(false);
    }
  };

  const compare = async () => {
    const [left, right] = files;
    if (!left || !right) return;
    setBusy(true);
    setError("");
    clearResults();
    setProgress(0);
    const request = ++compareRequest.current;
    let leftSource: PDFDocumentProxy | null = null;
    let rightSource: PDFDocumentProxy | null = null;
    const pendingResults: PageResult[] = [];
    let committed = false;
    try {
      const pdfjs = await importPdfJs();
      assertPdfTotalBudget(left.file.size + right.file.size, PDF_TASKS.compare, deviceMemory());
      const limits = getPdfTaskLimits(PDF_TASKS.compare, deviceMemory());
      leftSource = await pdfjs.getDocument({ data: new Uint8Array(await left.file.arrayBuffer()), disableAutoFetch: true, disableStream: true, stopAtErrors: true }).promise;
      await nextFrame();
      rightSource = await pdfjs.getDocument({ data: new Uint8Array(await right.file.arrayBuffer()), disableAutoFetch: true, disableStream: true, stopAtErrors: true }).promise;
      const count = Math.max(leftSource.numPages, rightSource.numPages);
      assertPdfPageBudget(count, PDF_TASKS.compare, deviceMemory());
      const next = pendingResults;
      let previewCount = 0;
      for (let number = 1; number <= count; number++) {
        if (request !== compareRequest.current) throw new Error("cancelled");
        if (number > leftSource.numPages || number > rightSource.numPages) {
          next.push({ page: number, kind: "missing", textSimilarity: 0, visualDifference: 1, preview: "" });
        } else {
          let leftPage: PDFPageProxy | null = null;
          let rightPage: PDFPageProxy | null = null;
          try {
            leftPage = await leftSource.getPage(number);
            rightPage = await rightSource.getPage(number);
            const leftText = await leftPage.getTextContent();
            const rightText = await rightPage.getTextContent();
            const score = textSimilarity(textItemsToString(leftText.items), textItemsToString(rightText.items));
            const leftBase = leftPage.getViewport({ scale: 1 });
            const rightBase = rightPage.getViewport({ scale: 1 });
            let ratio = 1;
            let preview = "";
            if (Math.abs(leftBase.width - rightBase.width) < 1 && Math.abs(leftBase.height - rightBase.height) < 1) {
              const leftRender = await renderPage(leftPage, limits.maxCanvasPixels);
              const rightRender = await renderPage(rightPage, limits.maxCanvasPixels);
              const difference = pixelDifferenceRatio(leftRender, rightRender);
              ratio = difference.ratio;
              const kind = classifyPageDifference(score, ratio);
              if (kind !== "same" && previewCount < limits.maxPreviewPages) {
                preview = await makeDiffPreview(leftRender, rightRender, difference.width, difference.height);
                previewCount += 1;
              }
              next.push({ page: number, kind, textSimilarity: score, visualDifference: ratio, preview });
            } else {
              next.push({ page: number, kind: classifyPageDifference(score, ratio), textSimilarity: score, visualDifference: ratio, preview });
            }
          } finally {
            leftPage?.cleanup();
            rightPage?.cleanup();
          }
        }
        setProgress(Math.round(number / count * 100));
        if (number % 2 === 0) await new Promise(resolve => window.setTimeout(resolve, 0));
      }
      if (request !== compareRequest.current) throw new Error("cancelled");
      commitResults(next);
      committed = true;
    } catch (reason) {
      console.error(reason);
      if (!committed) releaseResults(pendingResults);
      const failure = classifyPdfRuntimeError(reason);
      if (request === compareRequest.current) setError(failure === PDF_RESOURCE_FAILURES.cancelled ? "" : reason instanceof PdfResourceError && reason.code === PDF_RESOURCE_FAILURES.pageLimit ? m("pageLimit", { count: reason.limit ?? 0 }) : m("processFailed"));
    } finally {
      const cleanup: Promise<void>[] = [];
      if (leftSource) cleanup.push(leftSource.destroy());
      if (rightSource) cleanup.push(rightSource.destroy());
      await Promise.allSettled(cleanup);
      if (request === compareRequest.current) setBusy(false);
    }
  };

  const labels = { same: m("compareSame"), text: m("compareText"), visual: m("compareVisual"), both: m("compareBoth"), missing: m("compareMissing") };
  const changed = results.filter(item => item.kind !== "same");

  return <div className="workbench compare-workbench">
    <div className="compare-inputs">
      {([0, 1] as const).map(index => <div className="compare-file" key={index} role="button" tabIndex={busy ? -1 : 0} aria-disabled={busy} onClick={() => { if (!busy) inputs[index].current?.click(); }} onKeyDown={event => { if (!busy && (event.key === "Enter" || event.key === " ")) inputs[index].current?.click(); }}>
        <input ref={inputs[index]} type="file" accept=".pdf,application/pdf" disabled={busy} onChange={event => { void inspect(index, event.target.files?.[0] ?? null); event.currentTarget.value = ""; }}/>
        <span>{index === 0 ? "A" : "B"}</span>
        <b>{files[index]?.file.name ?? m("compareChooseNamed", { name: index === 0 ? "A" : "B" })}</b>
        <small>{files[index] ? `${files[index]?.pages} ${t.pagesUnit}` : m("compareChooseFile")}</small>
      </div>)}
    </div>
    {busy && <div className="organizer-progress" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${progress}%` }}/><small>{progress}%</small></div>}
    <button type="button" className="run-button" disabled={!files[0] || !files[1] || busy} onClick={() => void compare()}>{busy ? m("compareRunning") : m("compareRun")}</button>
    {error && <p className="status status--error" role="alert">{error}</p>}
    {results.length > 0 && <section className="compare-results" aria-live="polite">
      <header><div><b>{changed.length}</b><span>{m("compareChanged", { changed: changed.length, total: results.length })}</span></div><button type="button" onClick={() => downloadReport(files[0]!.file.name, files[1]!.file.name, results)}>{m("compareReport")}</button></header>
      {changed.length === 0 ? <p className="compare-identical">✓ {m("compareIdentical")}</p> : <div className="compare-result-grid">{changed.map(result => <article key={result.page}>
        {/* Generated local blob URLs cannot use Next/Image optimization. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {result.preview ? <img src={result.preview} alt={m("compareDiffAlt", { page: result.page })}/> : <div className="compare-missing">{result.kind === "missing" ? "?" : "≠"}</div>}
        <div><b>{m("extraPageHeading", { page: result.page })}</b><span className={`compare-kind compare-kind--${result.kind}`}>{labels[result.kind]}</span></div>
        <small>{m("compareTextSimilarity")} {Math.round(result.textSimilarity * 100)}% · {m("comparePixelDifference")} {(result.visualDifference * 100).toFixed(1)}%</small>
      </article>)}</div>}
    </section>}
  </div>;
}
