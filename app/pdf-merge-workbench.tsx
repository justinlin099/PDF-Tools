"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { DragEvent } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { Locale } from "./i18n";
import { hrefFor, ui } from "./i18n";
import { getToolCopy, tools } from "./tools-data";
import {
  MERGE_ISSUE_KINDS,
  assessMergeCandidate,
  classifyMergePdfError,
  combineMergeRotation,
  exceedsMergePageBudget,
  getMergeLimits,
  mergeIssueMessage,
  mergeThumbnailScale,
  moveMergePage,
  removeMergePage,
  setMergePageRotation,
} from "./pdf-merge-helpers.mjs";
import { formatBytes } from "./processing-helpers.mjs";
import { pdfMessage } from "./pdf-specialized-locales.mjs";

type IssueKind = "encrypted" | "corrupt" | "memory" | "unsupported" | "file-too-large" | "total-too-large" | "file-limit" | "page-limit";
type MergeSource = {
  id: string;
  file: File;
  status: "loading" | "ready" | "error";
  pageCount: number;
  progress: number;
  issueKind?: IssueKind;
  issue?: string;
};
type MergePage = {
  id: string;
  sourceId: string;
  sourceIndex: number;
  sourcePageNumber: number;
  sourceName: string;
  rotation: number;
  thumbnailUrl: string;
  thumbnailWidth: number;
  thumbnailHeight: number;
};

const nextFrame = () => new Promise<void>(resolve => window.setTimeout(resolve, 0));
const deviceMemory = () => typeof navigator !== "undefined" && "deviceMemory" in navigator ? Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory) || 4 : 4;

function downloadPdf(data: Uint8Array) {
  const bytes = data.byteOffset === 0 && data.byteLength === data.buffer.byteLength ? data.buffer as ArrayBuffer : data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "merged.pdf";
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function releaseThumbnail(page: MergePage) {
  URL.revokeObjectURL(page.thumbnailUrl);
}

async function renderSourcePages(
  file: File,
  sourceId: string,
  currentPageCount: number,
  limits: ReturnType<typeof getMergeLimits>,
  cancelled: () => boolean,
  onProgress: (completed: number, total: number) => void,
) {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), disableAutoFetch: true, disableStream: true, stopAtErrors: true });
  let source: PDFDocumentProxy | null = null;
  const previews: MergePage[] = [];
  try {
    source = await loadingTask.promise;
    if (exceedsMergePageBudget(currentPageCount, source.numPages, limits)) throw new Error("merge-page-limit");
    for (let pageNumber = 1; pageNumber <= source.numPages; pageNumber += 1) {
      if (cancelled()) throw new Error("merge-source-cancelled");
      const page = await source.getPage(pageNumber);
      const canvas = document.createElement("canvas");
      try {
        const base = page.getViewport({ scale: 1 });
        const scale = mergeThumbnailScale(base.width, base.height, limits);
        const viewport = page.getViewport({ scale });
        canvas.width = Math.max(1, Math.ceil(viewport.width));
        canvas.height = Math.max(1, Math.ceil(viewport.height));
        const context = canvas.getContext("2d", { alpha: false });
        if (!context) throw new Error("Canvas is unavailable");
        context.fillStyle = "#fff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas, canvasContext: context, viewport }).promise;
        const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("Thumbnail encoding failed")), "image/jpeg", .66));
        previews.push({
          id: `${sourceId}-${pageNumber}-${crypto.randomUUID()}`,
          sourceId,
          sourceIndex: pageNumber - 1,
          sourcePageNumber: pageNumber,
          sourceName: file.name,
          rotation: 0,
          thumbnailUrl: URL.createObjectURL(blob),
          thumbnailWidth: canvas.width,
          thumbnailHeight: canvas.height,
        });
      } finally {
        canvas.width = 1;
        canvas.height = 1;
        page.cleanup();
      }
      if (pageNumber === source.numPages || pageNumber % 4 === 0) onProgress(pageNumber, source.numPages);
      if (pageNumber % 3 === 0) await nextFrame();
    }
    return { pages: previews, pageCount: source.numPages };
  } catch (error) {
    previews.forEach(releaseThumbnail);
    throw error;
  } finally {
    if (source) await source.destroy();
    else await loadingTask.destroy().catch(() => undefined);
  }
}

export default function PdfMergeWorkbench({ locale }: { locale: Locale }) {
  const t = ui[locale];
  const m = (key: string, values?: Record<string, string | number>) => pdfMessage(locale, key, values);
  const inputRef = useRef<HTMLInputElement>(null);
  const sourcesRef = useRef<MergeSource[]>([]);
  const pagesRef = useRef<MergePage[]>([]);
  const cancelledSources = useRef(new Set<string>());
  const [sources, setSources] = useState<MergeSource[]>([]);
  const [pages, setPages] = useState<MergePage[]>([]);
  const [busy, setBusy] = useState(false);
  const [dragged, setDragged] = useState<number | null>(null);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const limits = getMergeLimits(deviceMemory());

  const unlockTool = tools.find(tool => tool.slug === "unlock-pdf");
  const copy = {
    addTitle: m("mergeAdd"), addHint: m("mergeAddHint"), files: m("mergeFiles"), pages: m("mergePages"),
    loading: m("mergeLoading"), kept: m("mergeKept"), excluded: m("mergeExcluded"), pageHint: m("mergeHint"),
    rotate: m("rotatePage"), earlier: m("moveEarlier"), later: m("moveLater"), deletePage: m("deletePage"),
    removeFile: t.remove, unlock: getToolCopy(unlockTool!, locale).name, export: m("mergeExport"),
    empty: m("mergeEmpty"), order: m("mergeOrder"),
  };

  const commitSources = (next: MergeSource[]) => { sourcesRef.current = next; setSources(next); };
  const commitPages = (next: MergePage[]) => { pagesRef.current = next; setPages(next); };
  const updateSource = (id: string, patch: Partial<MergeSource>) => commitSources(sourcesRef.current.map(source => source.id === id ? { ...source, ...patch } : source));

  useEffect(() => () => {
    pagesRef.current.forEach(releaseThumbnail);
    sourcesRef.current.forEach(source => cancelledSources.current.add(source.id));
  }, []);

  const addFiles = async (list: FileList | File[]) => {
    if (busy) return;
    const candidates = Array.from(list);
    if (!candidates.length) return;
    setBusy(true);
    setError("");
    setStatus("");
    setProgress(0);
    let readyBytes = sourcesRef.current.filter(source => source.status === "ready").reduce((sum, source) => sum + source.file.size, 0);
    let pageCount = pagesRef.current.length;
    let fileCount = sourcesRef.current.length;
    try {
      for (const file of candidates) {
        const sourceId = crypto.randomUUID();
        const immediateIssue = assessMergeCandidate(file, { fileCount, inputBytes: readyBytes }, limits) as IssueKind | null;
        const base: MergeSource = { id: sourceId, file, status: immediateIssue ? "error" : "loading", pageCount: 0, progress: 0 };
        fileCount += 1;
        if (immediateIssue) {
          base.issueKind = immediateIssue;
          base.issue = mergeIssueMessage(immediateIssue, file.name, locale, limits);
          commitSources([...sourcesRef.current, base]);
          continue;
        }
        commitSources([...sourcesRef.current, base]);
        try {
          const result = await renderSourcePages(file, sourceId, pageCount, limits, () => cancelledSources.current.has(sourceId), (completed, total) => {
            const percentage = Math.round(completed / total * 100);
            updateSource(sourceId, { progress: percentage });
            setProgress(percentage);
          });
          if (cancelledSources.current.has(sourceId)) {
            result.pages.forEach(releaseThumbnail);
            continue;
          }
          commitPages([...pagesRef.current, ...result.pages]);
          updateSource(sourceId, { status: "ready", pageCount: result.pageCount, progress: 100, issue: undefined, issueKind: undefined });
          pageCount += result.pageCount;
          readyBytes += file.size;
        } catch (reason) {
          if (reason instanceof Error && reason.message === "merge-source-cancelled") continue;
          const issueKind = (reason instanceof Error && reason.message === "merge-page-limit" ? MERGE_ISSUE_KINDS.pageLimit : classifyMergePdfError(reason)) as IssueKind;
          updateSource(sourceId, { status: "error", issueKind, issue: mergeIssueMessage(issueKind, file.name, locale, limits), progress: 0 });
        }
        await nextFrame();
      }
    } finally {
      setBusy(false);
      setProgress(0);
    }
  };

  const removeSource = (id: string) => {
    cancelledSources.current.add(id);
    const removed = pagesRef.current.filter(page => page.sourceId === id);
    removed.forEach(releaseThumbnail);
    commitPages(pagesRef.current.filter(page => page.sourceId !== id));
    commitSources(sourcesRef.current.filter(source => source.id !== id));
    setError("");
    setStatus("");
  };

  const movePage = (from: number, to: number) => {
    commitPages(moveMergePage(pagesRef.current, from, to) as MergePage[]);
    setDragged(null);
  };

  const rotatePage = (id: string, rotation: number) => commitPages(setMergePageRotation(pagesRef.current, id, rotation) as MergePage[]);
  const deletePage = (id: string) => {
    const target = pagesRef.current.find(page => page.id === id);
    if (target) releaseThumbnail(target);
    commitPages(removeMergePage(pagesRef.current, id) as MergePage[]);
  };

  const exportMerged = async () => {
    if (!pagesRef.current.length) { setError(copy.empty); return; }
    if (pagesRef.current.length > limits.maxPages) { setError(mergeIssueMessage(MERGE_ISSUE_KINDS.pageLimit, "merged.pdf", locale, limits)); return; }
    setBusy(true);
    setError("");
    setStatus(t.working);
    setProgress(0);
    let activeSourceId = "";
    try {
      const { PDFDocument, degrees } = await import("pdf-lib");
      const output = await PDFDocument.create();
      const copiedByPageId = new Map<string, ReturnType<typeof output.getPages>[number]>();
      const groups = new Map<string, MergePage[]>();
      for (const page of pagesRef.current) groups.set(page.sourceId, [...(groups.get(page.sourceId) ?? []), page]);
      let completedSources = 0;
      for (const [sourceId, requestedPages] of groups) {
        activeSourceId = sourceId;
        const sourceItem = sourcesRef.current.find(source => source.id === sourceId);
        if (!sourceItem) throw new Error("Missing source file");
        const source = await PDFDocument.load(await sourceItem.file.arrayBuffer());
        const copied = await output.copyPages(source, requestedPages.map(page => page.sourceIndex));
        copied.forEach((page, index) => copiedByPageId.set(requestedPages[index].id, page));
        completedSources += 1;
        setProgress(Math.round(completedSources / Math.max(1, groups.size) * 60));
        await nextFrame();
      }
      activeSourceId = "";
      for (let index = 0; index < pagesRef.current.length; index += 1) {
        const item = pagesRef.current[index];
        const page = copiedByPageId.get(item.id);
        if (!page) throw new Error("Missing copied page");
        page.setRotation(degrees(combineMergeRotation(page.getRotation().angle, item.rotation)));
        output.addPage(page);
        if (index % 12 === 0) {
          setProgress(60 + Math.round((index + 1) / pagesRef.current.length * 28));
          await nextFrame();
        }
      }
      setProgress(92);
      const outputBytes = await output.save({ useObjectStreams: true, addDefaultPage: false, objectsPerTick: 32 });
      if (outputBytes.byteLength > limits.maxOutputBytes) throw new Error("merge-output-limit");
      downloadPdf(outputBytes);
      setProgress(100);
      setStatus(t.ready);
    } catch (reason) {
      console.error(reason);
      if (activeSourceId) {
        const source = sourcesRef.current.find(item => item.id === activeSourceId);
        if (source) {
          const issueKind = classifyMergePdfError(reason) as IssueKind;
          updateSource(activeSourceId, { status: "error", issueKind, issue: mergeIssueMessage(issueKind, source.file.name, locale, limits) });
        }
      }
      setStatus("");
      setError(m("processFailed"));
    } finally {
      setBusy(false);
      setProgress(0);
    }
  };

  const drop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!busy) void addFiles(event.dataTransfer.files);
  };

  return <div className="workbench organizer-workbench merge-workbench">
    <div className="dropzone merge-dropzone" role="button" tabIndex={busy ? -1 : 0} aria-disabled={busy} onDragOver={event => event.preventDefault()} onDrop={drop} onClick={() => { if (!busy) inputRef.current?.click(); }} onKeyDown={event => { if (!busy && (event.key === "Enter" || event.key === " ")) inputRef.current?.click(); }}>
      <input ref={inputRef} type="file" accept=".pdf,application/pdf" multiple disabled={busy} onChange={event => { void addFiles(event.target.files ?? []); event.currentTarget.value = ""; }}/>
      <span className="pdf-extra-icon merge-add-icon" aria-hidden="true">PDF+</span>
      <strong>{sources.length ? t.addMore : copy.addTitle}</strong>
      <small>{copy.addHint}</small>
    </div>

    {busy && <div className="organizer-progress" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${Math.max(2, progress)}%` }}/><small>{progress}%</small></div>}

    {sources.length > 0 && <section className="merge-sources" aria-labelledby="merge-source-heading">
      <header><div><span className="kicker">PDF</span><h3 id="merge-source-heading">{copy.files}</h3></div><small>{sources.filter(source => source.status === "ready").length} / {sources.length} PDF</small></header>
      <div className="merge-source-list">{sources.map(source => {
        const kept = pages.filter(page => page.sourceId === source.id).length;
        const encrypted = source.issueKind === MERGE_ISSUE_KINDS.encrypted;
        return <article className={`merge-source merge-source--${source.status}`} key={source.id}>
          <span className="file-badge">{source.status === "error" ? "!" : "PDF"}</span>
          <div><b>{source.file.name}</b><small>{formatBytes(source.file.size)}{source.status === "ready" ? ` · ${kept}/${source.pageCount} ${copy.kept}` : source.status === "loading" ? ` · ${copy.loading} ${source.progress}%` : ""}</small>{source.issue && <p className="merge-source-error" role="alert">{source.issue}{encrypted && <Link className="file-error-link" href={hrefFor(locale, "unlock-pdf")}>{copy.unlock}<span aria-hidden="true">→</span></Link>}</p>}</div>
          <button type="button" onClick={() => removeSource(source.id)} aria-label={`${copy.removeFile}: ${source.file.name}`}>×</button>
        </article>;
      })}</div>
      {sources.some(source => source.status === "error") && <p className="merge-excluded-note">{copy.excluded}</p>}
    </section>}

    {pages.length > 0 && <>
      <div className="organizer-toolbar merge-toolbar"><p>{copy.pageHint}</p><span>{pages.length} {t.pagesUnit}</span></div>
      <div className="organizer-grid merge-page-grid" aria-label={copy.pages}>
        {pages.map((page, index) => {
          const sideways = page.rotation === 90 || page.rotation === 270;
          return <article className={`organizer-card merge-page-card${dragged === index ? " is-dragging" : ""}`} draggable={!busy} onDragStart={event => { setDragged(index); event.dataTransfer.effectAllowed = "move"; }} onDragEnd={() => setDragged(null)} onDragOver={event => { event.preventDefault(); event.dataTransfer.dropEffect = "move"; }} onDrop={event => { event.preventDefault(); if (dragged !== null) movePage(dragged, index); }} key={page.id}>
            <div className={`organizer-thumb merge-page-thumb${sideways ? " is-sideways" : ""}`}>{/* Blob URLs are generated locally and cannot use Next image optimization. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={page.thumbnailUrl} alt={m("mergePreview", { name: page.sourceName, page: page.sourcePageNumber })} style={{ transform: `rotate(${page.rotation}deg)` }}/>
              <span className="merge-drag-handle" aria-hidden="true">⠿</span>
            </div>
            <div className="organizer-card-meta"><b>{index + 1}</b><small>{page.sourceName} · {page.sourcePageNumber}</small></div>
            <div className="merge-page-actions">
              <button type="button" onClick={() => movePage(index, index - 1)} disabled={busy || index === 0} aria-label={copy.earlier}>←</button>
              <label><span className="sr-only">{copy.rotate}</span><select value={page.rotation} disabled={busy} onChange={event => rotatePage(page.id, Number(event.target.value))} aria-label={copy.rotate}><option value={0}>0°</option><option value={90}>90°</option><option value={180}>180°</option><option value={270}>270°</option></select></label>
              <button type="button" onClick={() => movePage(index, index + 1)} disabled={busy || index === pages.length - 1} aria-label={copy.later}>→</button>
              <button type="button" className="merge-delete-page" onClick={() => deletePage(page.id)} disabled={busy} aria-label={copy.deletePage}>×</button>
            </div>
          </article>;
        })}
      </div>
      <div className="merge-summary"><div><span>{copy.order}</span><strong>{pages.length} {t.pagesUnit}</strong><small>{sources.filter(source => source.status === "ready").length} PDF</small></div><button className="run-button" type="button" disabled={busy || !pages.length} onClick={() => void exportMerged()}>{busy ? <span className="spinner"/> : <span aria-hidden="true">→</span>} {busy ? t.working : copy.export}</button></div>
    </>}

    {!pages.length && sources.length > 0 && !busy && <p className="merge-empty-note">{copy.empty}</p>}
    {error && <p className="status status--error" role="alert">{error}</p>}
    {status && <p className="status status--success" aria-live="polite">{status}</p>}
    <p className="local-status merge-local-status"><span aria-hidden="true">✓</span>{t.privateNote}</p>
  </div>;
}
