"use client";

import { useEffect, useRef, useState } from "react";
import type { DragEvent } from "react";
import type { Locale } from "./i18n";
import { ui } from "./i18n";
import { normalizeRotation, outputName } from "./pdf-extra-helpers.mjs";
import { PDF_RESOURCE_FAILURES, PDF_TASKS, PdfResourceError, assertPdfOutputBudget, assertPdfPageBudget, boundedRenderScale, classifyPdfRuntimeError, getPdfTaskLimits, validatePdfTaskFile } from "./pdf-resource-helpers.mjs";
import { pdfMessage } from "./pdf-specialized-locales.mjs";
import { formatBytes } from "./processing-helpers.mjs";

type PageItem = {
  id: string;
  sourceIndex: number;
  pageNumber: number;
  rotation: number;
  selected: boolean;
  thumbnail: string;
};

function download(data: Uint8Array, name: string) {
  const bytes = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

const nextFrame = () => new Promise<void>(resolve => window.setTimeout(resolve, 0));
const deviceMemory = () => typeof navigator !== "undefined" && "deviceMemory" in navigator ? Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory) || 4 : 4;
const releasePreviews = (items: PageItem[]) => [...new Set(items.map(item => item.thumbnail))].forEach(url => URL.revokeObjectURL(url));
const validateOrganizerSaveBudget = (pageCount: number, file: File) => {
  const limits = validatePdfTaskFile(file, PDF_TASKS.organizer, deviceMemory());
  assertPdfPageBudget(pageCount, PDF_TASKS.organizer, deviceMemory());
  return limits;
};

export default function PdfOrganizerWorkbench({ locale }: { locale: Locale }) {
  const t = ui[locale];
  const m = (key: string, values?: Record<string, string | number>) => pdfMessage(locale, key, values);
  const inputRef = useRef<HTMLInputElement>(null);
  const sourceBytes = useRef<ArrayBuffer | null>(null);
  const pagesRef = useRef<PageItem[]>([]);
  const loadRequest = useRef(0);
  const [file, setFile] = useState<File | null>(null);
  const [pages, setPages] = useState<PageItem[]>([]);
  const [dragged, setDragged] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  const commitPages = (update: PageItem[] | ((current: PageItem[]) => PageItem[])) => setPages(current => {
    const next = typeof update === "function" ? update(current) : update;
    pagesRef.current = next;
    return next;
  });

  useEffect(() => () => {
    loadRequest.current += 1;
    releasePreviews(pagesRef.current);
    pagesRef.current = [];
    sourceBytes.current = null;
  }, []);

  const choose = async (next: File | null) => {
    if (busy) return;
    const request = ++loadRequest.current;
    setError("");
    setStatus("");
    releasePreviews(pagesRef.current);
    commitPages([]);
    setProgress(0);
    sourceBytes.current = null;
    setFile(null);
    if (!next) return;
    let limits: ReturnType<typeof getPdfTaskLimits>;
    try {
      limits = validatePdfTaskFile(next, PDF_TASKS.organizer, deviceMemory());
    } catch (reason) {
      setError(reason instanceof PdfResourceError && reason.code === PDF_RESOURCE_FAILURES.fileTooLarge ? m("fileTooLarge", { size: formatBytes(reason.limit ?? 0) }) : m("openPdfError"));
      return;
    }
    setBusy(true);
    setStatus(m("orgBuilding"));
    const results: PageItem[] = [];
    let committed = false;
    let source: import("pdfjs-dist").PDFDocumentProxy | null = null;
    try {
      const bytes = await next.arrayBuffer();
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
      source = await pdfjs.getDocument({ data: new Uint8Array(bytes.slice(0)), disableAutoFetch: true, disableStream: true, stopAtErrors: true }).promise;
      assertPdfPageBudget(source.numPages, PDF_TASKS.organizer, deviceMemory());
      for (let pageNumber = 1; pageNumber <= source.numPages; pageNumber++) {
          if (request !== loadRequest.current) throw new Error("cancelled");
          const page = await source.getPage(pageNumber);
          const canvas = document.createElement("canvas");
          try {
            const base = page.getViewport({ scale: 1 });
            const requestedScale = Math.min(0.32, 220 / Math.max(base.width, base.height));
            const viewport = page.getViewport({ scale: boundedRenderScale(base.width, base.height, requestedScale, limits.maxCanvasPixels) });
            canvas.width = Math.max(1, Math.ceil(viewport.width));
            canvas.height = Math.max(1, Math.ceil(viewport.height));
            const context = canvas.getContext("2d", { alpha: false });
            if (!context) throw new Error("Canvas is unavailable");
            context.fillStyle = "#fff";
            context.fillRect(0, 0, canvas.width, canvas.height);
            await page.render({ canvas, canvasContext: context, viewport }).promise;
            const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("Thumbnail encoding failed")), "image/jpeg", .68));
            results.push({ id: `${pageNumber}-${crypto.randomUUID()}`, sourceIndex: pageNumber - 1, pageNumber, rotation: 0, selected: false, thumbnail: URL.createObjectURL(blob) });
          } finally {
            canvas.width = 1;
            canvas.height = 1;
            page.cleanup();
          }
          setProgress(Math.round(pageNumber / source.numPages * 100));
          if (pageNumber % 4 === 0) await nextFrame();
      }
      if (request !== loadRequest.current) throw new Error("cancelled");
      sourceBytes.current = bytes;
      setFile(next);
      commitPages(results);
      committed = true;
      setStatus("");
    } catch (reason) {
      console.error(reason);
      if (request === loadRequest.current) {
        const failure = classifyPdfRuntimeError(reason);
        setError(reason instanceof PdfResourceError && reason.code === PDF_RESOURCE_FAILURES.pageLimit ? m("pageLimit", { count: reason.limit ?? limits.maxPages }) : failure === PDF_RESOURCE_FAILURES.cancelled ? "" : failure === PDF_RESOURCE_FAILURES.memory ? m("processFailed") : m("openPdfError"));
      }
    } finally {
      if (!committed) releasePreviews(results);
      await source?.destroy().catch(() => undefined);
      if (request === loadRequest.current) setBusy(false);
    }
  };

  const move = (from: number, to: number) => {
    if (from === to || from < 0 || to < 0 || from >= pages.length || to >= pages.length) return;
    commitPages(current => {
      const result = [...current];
      const [item] = result.splice(from, 1);
      result.splice(to, 0, item);
      return result;
    });
    setDragged(null);
  };

  const rotate = (id: string) => commitPages(current => current.map(page => page.id === id ? { ...page, rotation: normalizeRotation(page.rotation, 90) } : page));
  const remove = (id: string) => commitPages(current => {
    const target = current.find(page => page.id === id);
    const next = current.filter(page => page.id !== id);
    if (target && !next.some(page => page.thumbnail === target.thumbnail)) URL.revokeObjectURL(target.thumbnail);
    return next;
  });
  const duplicate = (id: string) => commitPages(current => {
    const limit = getPdfTaskLimits(PDF_TASKS.organizer, deviceMemory()).maxPages;
    if (current.length >= limit) {
      setError(m("pageLimit", { count: limit }));
      return current;
    }
    const index = current.findIndex(page => page.id === id);
    if (index < 0) return current;
    const result = [...current];
    result.splice(index + 1, 0, { ...current[index], id: `${current[index].pageNumber}-${crypto.randomUUID()}` });
    return result;
  });
  const toggle = (id: string) => commitPages(current => current.map(page => page.id === id ? { ...page, selected: !page.selected } : page));

  const save = async (selectedOnly: boolean) => {
    const bytes = sourceBytes.current;
    const outputPages = selectedOnly ? pages.filter(page => page.selected) : pages;
    if (!file || !bytes || outputPages.length === 0) {
      setError(selectedOnly ? m("orgSelectExtract") : m("orgKeepOne"));
      return;
    }
    setBusy(true);
    setError("");
    setStatus(t.working);
    try {
      const limits = validateOrganizerSaveBudget(outputPages.length, file);
      const { PDFDocument, degrees } = await import("pdf-lib");
      const source = await PDFDocument.load(bytes.slice(0));
      const output = await PDFDocument.create();
      for (let index = 0; index < outputPages.length; index++) {
        const item = outputPages[index];
        const [page] = await output.copyPages(source, [item.sourceIndex]);
        if (item.rotation) page.setRotation(degrees(normalizeRotation(page.getRotation().angle, item.rotation)));
        output.addPage(page);
        setProgress(Math.round((index + 1) / outputPages.length * 100));
        if (index % 10 === 0) await nextFrame();
      }
      const outputBytes = await output.save({ useObjectStreams: true, objectsPerTick: 32 });
      assertPdfOutputBudget(outputBytes.byteLength, limits);
      download(outputBytes, outputName(file.name, selectedOnly ? "extracted" : "organized"));
      setStatus(t.ready);
    } catch (reason) {
      console.error(reason);
      setStatus("");
      setError(reason instanceof PdfResourceError && reason.code === PDF_RESOURCE_FAILURES.pageLimit ? m("pageLimit", { count: reason.limit ?? 0 }) : m("processFailed"));
    } finally {
      setBusy(false);
    }
  };

  const drop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!busy) void choose(event.dataTransfer.files?.[0] ?? null);
  };

  const selectedCount = pages.filter(page => page.selected).length;
  return <div className="workbench organizer-workbench">
    <div className="dropzone" role="button" tabIndex={busy ? -1 : 0} aria-disabled={busy} onDragOver={event => event.preventDefault()} onDrop={drop} onClick={() => { if (!busy) inputRef.current?.click(); }} onKeyDown={event => { if (!busy && (event.key === "Enter" || event.key === " ")) inputRef.current?.click(); }}>
      <input ref={inputRef} type="file" accept=".pdf,application/pdf" disabled={busy} onChange={event => { void choose(event.target.files?.[0] ?? null); event.currentTarget.value = ""; }}/>
      <span className="pdf-extra-icon" aria-hidden="true">PDF</span>
      <strong>{file ? file.name : m("choosePdf")}</strong>
      <small>{file ? m("orgItems", { count: pages.length }) : t.privateNote}</small>
    </div>

    {busy && <div className="organizer-progress" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${progress}%` }}/><small>{progress}%</small></div>}

    {pages.length > 0 && <>
      <div className="organizer-toolbar">
        <p>{m("orgHint")}</p>
        <span>{m("selectedCount", { count: selectedCount })}</span>
      </div>
      <div className="organizer-grid">
        {pages.map((page, index) => <article className={`organizer-card${dragged === index ? " is-dragging" : ""}${page.selected ? " is-selected" : ""}`} key={page.id} draggable={!busy} onDragStart={() => setDragged(index)} onDragEnd={() => setDragged(null)} onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); if (dragged !== null) move(dragged, index); }}>
          <button type="button" className="organizer-select" aria-pressed={page.selected} onClick={() => toggle(page.id)}>{page.selected ? "✓" : ""}<span className="sr-only">{m("orgSelectPage", { page: page.pageNumber })}</span></button>
          <div className="organizer-thumb">{/* Generated data URLs cannot use Next/Image optimization. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={page.thumbnail} alt={m("orgPreview", { page: page.pageNumber })} style={{ transform: `rotate(${page.rotation}deg)` }}/></div>
          <div className="organizer-card-meta"><b>{index + 1}</b><small>{m("orgSource", { page: page.pageNumber })}{page.rotation ? ` · ${page.rotation}°` : ""}</small></div>
          <div className="organizer-actions">
            <button type="button" onClick={() => move(index, index - 1)} disabled={index === 0 || busy} aria-label={m("moveEarlier")}>←</button>
            <button type="button" onClick={() => move(index, index + 1)} disabled={index === pages.length - 1 || busy} aria-label={m("moveLater")}>→</button>
            <button type="button" onClick={() => rotate(page.id)} disabled={busy} aria-label={m("rotatePage")}>↻</button>
            <button type="button" onClick={() => duplicate(page.id)} disabled={busy} aria-label={m("orgDuplicate")}>＋</button>
            <button type="button" onClick={() => remove(page.id)} disabled={busy} aria-label={m("deletePage")}>×</button>
          </div>
        </article>)}
      </div>
      <div className="organizer-output-actions">
        <button className="run-button" type="button" disabled={busy || pages.length === 0} onClick={() => void save(false)}>{m("orgSave")}</button>
        <button className="secondary-action" type="button" disabled={busy || selectedCount === 0} onClick={() => void save(true)}>{m("orgExtract", { count: selectedCount })}</button>
      </div>
    </>}
    {error && <p className="status status--error" role="alert">{error}</p>}
    {status && <p className="status status--success" aria-live="polite">{status}</p>}
  </div>;
}
