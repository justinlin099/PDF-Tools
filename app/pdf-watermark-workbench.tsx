"use client";

import Link from "next/link";
import { createPortal } from "react-dom";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, DragEvent } from "react";
import type { PDFFont, PDFImage } from "pdf-lib";
import type { Locale } from "./i18n";
import { hrefFor, ui } from "./i18n";
import { localeDirection, localeMeta } from "./locale-config";
import { requestRewardedAd } from "./rewarded-ad";
import { PDF_TASKS, PdfResourceError, assertPdfOutputBudget, assertPdfPageBudget, getPdfTaskLimits, parseRasterDimensions, validatePdfTaskFile } from "./pdf-resource-helpers.mjs";
import {
  DEFAULT_WATERMARK_OPTIONS,
  WatermarkValidationError,
  classifyWatermarkFailure,
  placementsForPattern,
  validateLogoFileMeta,
  validatePdfFileMeta,
  validateWatermarkOptions,
} from "./pdf-watermark-geometry.mjs";

type WatermarkSource = "text" | "logo";
type WatermarkPreset = "confidential" | "draft" | "sample" | "custom";
type WatermarkPattern = "diagonal" | "tiled" | "stamp" | "footer";
type WatermarkColor = "red" | "gray" | "blue" | "green" | "black";
type WatermarkPosition = "center" | "top-left" | "top-right" | "bottom-left" | "bottom-right";
type WatermarkOptions = {
  source: WatermarkSource;
  preset: WatermarkPreset;
  text: string;
  pattern: WatermarkPattern;
  color: WatermarkColor;
  position: WatermarkPosition;
  opacity: number;
  rotation: number;
  fontSize: number;
  logoSize: number;
};
type PendingChange =
  | { kind: "source"; value: WatermarkSource }
  | { kind: "preset"; value: WatermarkPreset }
  | { kind: "pattern"; value: WatermarkPattern }
  | { kind: "color"; value: WatermarkColor }
  | { kind: "position"; value: WatermarkPosition }
  | { kind: "unlock" };
type ResultFile = { url: string; name: string; size: number };
type MarkPlacement = { x: number; y: number; width: number; height: number; rotation: number; bandHeight?: number; bounds: { minX: number; minY: number; maxX: number; maxY: number; width: number; height: number } };

const MB = 1048576;
const palette: Record<WatermarkColor, { css: string; rgb: readonly [number, number, number] }> = {
  red: { css: "#b42331", rgb: [.706, .137, .192] },
  gray: { css: "#51565f", rgb: [.318, .337, .373] },
  blue: { css: "#1f59b8", rgb: [.122, .349, .722] },
  green: { css: "#147a4d", rgb: [.078, .478, .302] },
  black: { css: "#141419", rgb: [.078, .078, .098] },
};

const nextFrame = () => new Promise<void>(resolve => window.setTimeout(resolve, 0));
const deviceMemory = () => typeof navigator !== "undefined" && "deviceMemory" in navigator
  ? Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory) || 4
  : 4;
const formatBytes = (bytes: number) => bytes < MB ? `${Math.max(0, bytes / 1024).toFixed(1)} KB` : `${(bytes / MB).toFixed(1)} MB`;

function downloadResult(result: ResultFile) {
  const anchor = document.createElement("a");
  anchor.href = result.url;
  anchor.download = result.name;
  anchor.click();
}

function releaseCanvas(canvas: HTMLCanvasElement) {
  canvas.width = 1;
  canvas.height = 1;
}

async function normalizedLogoBytes(file: File, maxSourcePixels: number) {
  let bitmap: ImageBitmap | null = null;
  let image: HTMLImageElement | null = null;
  let temporaryUrl = "";
  let canvas: HTMLCanvasElement | null = null;
  try {
    const prefix = new Uint8Array(await file.slice(0, Math.min(file.size, 1048576)).arrayBuffer());
    const hinted = parseRasterDimensions(prefix, file.type);
    if (hinted && hinted.pixels > maxSourcePixels) throw new WatermarkValidationError("invalid-logo", "Logo pixel dimensions exceed this device's safe limit");
    if (typeof createImageBitmap === "function") bitmap = await createImageBitmap(file);
    else {
      temporaryUrl = URL.createObjectURL(file);
      image = new Image();
      image.decoding = "async";
      image.src = temporaryUrl;
      await image.decode();
    }
    const source = bitmap ?? image;
    const width = bitmap?.width ?? image?.naturalWidth ?? 0;
    const height = bitmap?.height ?? image?.naturalHeight ?? 0;
    if (!source || !width || !height || width * height > maxSourcePixels) throw new WatermarkValidationError("invalid-logo", "Logo pixel dimensions exceed this device's safe limit");
    const targetPixels = Math.min(8_000_000, maxSourcePixels);
    const scale = Math.min(1, 2400 / Math.max(width, height), Math.sqrt(targetPixels / (width * height)));
    canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable");
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) => canvas!.toBlob(value => value ? resolve(value) : reject(new Error("Logo encoding failed")), "image/png"));
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    if (canvas) releaseCanvas(canvas);
    bitmap?.close();
    if (temporaryUrl) URL.revokeObjectURL(temporaryUrl);
  }
}

async function rasterTextBytes(text: string, color: string) {
  const canvas = document.createElement("canvas");
  try {
    const measure = canvas.getContext("2d");
    if (!measure) throw new Error("Canvas is unavailable");
    const baseSize = 152;
    measure.font = `900 ${baseSize}px "Noto Sans TC", "Noto Sans SC", "Noto Sans", Arial, sans-serif`;
    const measured = Math.max(1, Math.ceil(measure.measureText(text).width));
    const scale = Math.min(1, 1900 / measured);
    const fontSize = Math.max(48, Math.round(baseSize * scale));
    measure.font = `900 ${fontSize}px "Noto Sans TC", "Noto Sans SC", "Noto Sans", Arial, sans-serif`;
    const width = Math.max(240, Math.min(2048, Math.ceil(measure.measureText(text).width + 56)));
    const height = Math.max(100, Math.ceil(fontSize * 1.35));
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable");
    context.clearRect(0, 0, width, height);
    context.fillStyle = color;
    context.font = `900 ${fontSize}px "Noto Sans TC", "Noto Sans SC", "Noto Sans", Arial, sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(text, width / 2, height / 2);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("Watermark encoding failed")), "image/png"));
    return { bytes: new Uint8Array(await blob.arrayBuffer()), ratio: width / height };
  } finally {
    releaseCanvas(canvas);
  }
}

function failureMessage(code: string, locale: Locale, limit?: number, actual?: number) {
  const t = ui[locale];
  const size = formatBytes(limit ?? 0);
  if (code === "encrypted-pdf") return t.watermarkEncryptedError;
  if (code === "corrupt-pdf") return t.watermarkCorruptError;
  if (code === "out-of-memory") return t.memoryError;
  if (code === "pdf-too-large") return t.watermarkTooLarge.replace("{size}", size);
  if (code === "page-limit") return locale === "zh"
    ? `這次最多處理 ${limit ?? 0} 頁；目前 PDF 有 ${actual ?? 0} 頁，請先分割 PDF。`
    : `Process up to ${limit ?? 0} pages at once. This document has ${actual ?? 0} pages; split it first.`;
  if (code === "output-too-large") return locale === "zh"
    ? `輸出超過此裝置 ${size} 的安全上限；為避免瀏覽器當機，請先分割 PDF 後分批加入浮水印。`
    : `The output exceeds this device's ${size} safety limit. Split the PDF and watermark it in smaller batches to prevent a browser crash.`;
  if (code === "logo-too-large") return t.watermarkLogoTooLarge.replace("{size}", size);
  if (code === "unsupported-logo" || code === "empty-logo" || code === "invalid-logo") return t.watermarkInvalidLogo;
  if (code === "empty-text") return t.watermarkPlaceholder;
  return t.error;
}

export default function PdfWatermarkWorkbench({ locale }: { locale: Locale }) {
  const t = ui[locale];
  const pdfInput = useRef<HTMLInputElement>(null);
  const logoInput = useRef<HTMLInputElement>(null);
  const previewRequest = useRef(0);
  const resultUrl = useRef("");
  const logoUrl = useRef("");
  const [file, setFile] = useState<File | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [preview, setPreview] = useState("");
  const [previewRatio, setPreviewRatio] = useState(0.72);
  const [previewVisible, setPreviewVisible] = useState(true);
  const [logo, setLogo] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState("");
  const [source, setSource] = useState<WatermarkSource>("text");
  const [preset, setPreset] = useState<WatermarkPreset>("confidential");
  const [customText, setCustomText] = useState("");
  const [pattern, setPattern] = useState<WatermarkPattern>("diagonal");
  const [color, setColor] = useState<WatermarkColor>("red");
  const [position, setPosition] = useState<WatermarkPosition>("center");
  const [opacity, setOpacity] = useState<number>(DEFAULT_WATERMARK_OPTIONS.opacity);
  const [rotation, setRotation] = useState<number>(DEFAULT_WATERMARK_OPTIONS.rotation);
  const [fontSize, setFontSize] = useState<number>(DEFAULT_WATERMARK_OPTIONS.fontSize);
  const [logoSize, setLogoSize] = useState<number>(DEFAULT_WATERMARK_OPTIONS.logoSize);
  const [advancedUnlocked, setAdvancedUnlocked] = useState(false);
  const [pending, setPending] = useState<PendingChange | null>(null);
  const [rewardState, setRewardState] = useState<"idle" | "loading" | "unavailable">("idle");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [errorCode, setErrorCode] = useState("");
  const [result, setResult] = useState<ResultFile | null>(null);

  const rewardedAdUnit = process.env.NEXT_PUBLIC_GAM_REWARDED_AD_UNIT?.trim() || "";
  const rewardedConfigured = /^\/\d+\/.+/.test(rewardedAdUnit) && process.env.NEXT_PUBLIC_ADSENSE_CONSENT_READY === "true";
  const presetText = preset === "custom" ? customText.trim() : t[preset];
  const currentOptions: WatermarkOptions = { source, preset, text: presetText, pattern, color, position, opacity, rotation, fontSize, logoSize };

  const clearResult = () => {
    if (resultUrl.current) URL.revokeObjectURL(resultUrl.current);
    resultUrl.current = "";
    setResult(null);
  };

  const clearAll = () => {
    previewRequest.current++;
    clearResult();
    if (logoUrl.current) URL.revokeObjectURL(logoUrl.current);
    logoUrl.current = "";
    setFile(null);
    setPageCount(0);
    setPreview("");
    setLogo(null);
    setLogoPreview("");
    setError("");
    setErrorCode("");
    setStatus("");
    setProgress(0);
  };

  useEffect(() => () => {
    if (resultUrl.current) URL.revokeObjectURL(resultUrl.current);
    if (logoUrl.current) URL.revokeObjectURL(logoUrl.current);
  }, []);

  const applyChange = (change: PendingChange) => {
    if (change.kind === "source") setSource(change.value);
    else if (change.kind === "preset") setPreset(change.value);
    else if (change.kind === "pattern") setPattern(change.value);
    else if (change.kind === "color") setColor(change.value);
    else if (change.kind === "position") setPosition(change.value);
  };

  const requestChange = (change: PendingChange, advanced: boolean) => {
    if (!advanced || advancedUnlocked) {
      applyChange(change);
      return;
    }
    setPending(change);
    setRewardState("idle");
  };

  const closeReward = () => {
    if (rewardState === "loading") return;
    setPending(null);
    setRewardState("idle");
  };

  const grantReward = () => {
    setAdvancedUnlocked(true);
    if (pending) applyChange(pending);
    setPending(null);
    setRewardState("idle");
  };

  const watchReward = async () => {
    if (!rewardedConfigured) {
      grantReward();
      setStatus(t.rewardSetupReady);
      return;
    }
    setRewardState("loading");
    const response = await requestRewardedAd(rewardedAdUnit);
    if (response === "granted") {
      grantReward();
      setStatus(t.rewardWatermarkReady);
    } else setRewardState("unavailable");
  };

  useEffect(() => {
    if (!pending) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const close = (event: KeyboardEvent) => { if (event.key === "Escape" && rewardState !== "loading") closeReward(); };
    window.addEventListener("keydown", close);
    return () => { document.body.style.overflow = previous; window.removeEventListener("keydown", close); };
    // closeReward intentionally uses the current dialog state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, rewardState]);

  const choosePdf = async (next: File | null) => {
    const request = ++previewRequest.current;
    setError("");
    setErrorCode("");
    setStatus("");
    clearResult();
    setFile(null);
    setPreview("");
    setPageCount(0);
    if (!next) return;
    let sourcePdf: import("pdfjs-dist").PDFDocumentProxy | null = null;
    try {
      validatePdfFileMeta(next, deviceMemory());
      validatePdfTaskFile(next, PDF_TASKS.watermark, deviceMemory());
      setBusy(true);
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
      sourcePdf = await pdfjs.getDocument({ data: new Uint8Array(await next.arrayBuffer()), disableAutoFetch: true, disableStream: true, stopAtErrors: true }).promise;
      if (!sourcePdf.numPages) throw new Error("PDF contains no pages");
      assertPdfPageBudget(sourcePdf.numPages, PDF_TASKS.watermark, deviceMemory());
      const page = await sourcePdf.getPage(1);
      const canvas = document.createElement("canvas");
      const base = page.getViewport({ scale: 1 });
      let dataUrl = "";
      try {
        const scale = Math.min(1.15, 720 / Math.max(base.width, base.height));
        const viewport = page.getViewport({ scale });
        canvas.width = Math.max(1, Math.ceil(viewport.width));
        canvas.height = Math.max(1, Math.ceil(viewport.height));
        const context = canvas.getContext("2d", { alpha: false });
        if (!context) throw new Error("Canvas is unavailable");
        context.fillStyle = "#fff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas, canvasContext: context, viewport }).promise;
        dataUrl = canvas.toDataURL("image/jpeg", .82);
      } finally {
        releaseCanvas(canvas);
        page.cleanup();
      }
      if (request !== previewRequest.current) return;
      setPreviewRatio(Math.max(.35, Math.min(1.8, base.width / base.height)));
      setPreview(dataUrl);
      setPageCount(sourcePdf.numPages);
      setFile(next);
      setPreviewVisible(true);
    } catch (reason) {
      console.error(reason);
      const code = classifyWatermarkFailure(reason);
      const limit = reason instanceof PdfResourceError ? reason.limit : reason instanceof WatermarkValidationError && typeof reason.message === "string" ? validateLimit(reason.message) : undefined;
      const actual = reason instanceof PdfResourceError ? reason.actual : undefined;
      setErrorCode(code);
      setError(failureMessage(code, locale, limit, actual));
    } finally {
      await sourcePdf?.destroy().catch(() => undefined);
      if (request === previewRequest.current) setBusy(false);
    }
  };

  const chooseLogo = async (next: File | null) => {
    setError("");
    setErrorCode("");
    if (!next) return;
    try {
      validateLogoFileMeta(next, deviceMemory());
      const limits = getPdfTaskLimits(PDF_TASKS.watermark, deviceMemory());
      const prefix = new Uint8Array(await next.slice(0, Math.min(next.size, 1048576)).arrayBuffer());
      const hinted = parseRasterDimensions(prefix, next.type);
      if (hinted && hinted.pixels > limits.maxCanvasPixels) throw new WatermarkValidationError("invalid-logo", "Logo pixel dimensions exceed this device's safe limit");
      if (logoUrl.current) URL.revokeObjectURL(logoUrl.current);
      logoUrl.current = URL.createObjectURL(next);
      setLogo(next);
      setLogoPreview(logoUrl.current);
      setSource("logo");
    } catch (reason) {
      const code = classifyWatermarkFailure(reason);
      const limit = reason instanceof WatermarkValidationError ? validateLimit(reason.message) : undefined;
      setErrorCode(code);
      setError(failureMessage(code, locale, limit));
    }
  };

  const run = async () => {
    if (!file) { setError(t.selectFirst); setErrorCode(""); return; }
    if (source === "logo" && !logo) { setError(t.watermarkLogoRequired); setErrorCode("invalid-logo"); return; }
    setBusy(true);
    setProgress(0);
    setError("");
    setErrorCode("");
    setStatus(t.working);
    clearResult();
    try {
      const options = validateWatermarkOptions(currentOptions) as WatermarkOptions;
      const [{ PDFDocument, StandardFonts, degrees, rgb }] = await Promise.all([import("pdf-lib")]);
      const resourceLimits = validatePdfTaskFile(file, PDF_TASKS.watermark, deviceMemory());
      const document = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
      const pages = document.getPages();
      if (!pages.length) throw new Error("PDF contains no pages");
      assertPdfPageBudget(pages.length, PDF_TASKS.watermark, deviceMemory());

      let markImage: PDFImage | null = null;
      let markRatio = 1;
      let font: PDFFont | null = null;
      let vectorText = false;
      if (options.source === "logo") {
        const logoBytes = await normalizedLogoBytes(logo!, resourceLimits.maxCanvasPixels);
        markImage = await document.embedPng(logoBytes);
        markRatio = markImage.width / Math.max(1, markImage.height);
      } else {
        font = await document.embedFont(StandardFonts.HelveticaBold);
        try {
          font.widthOfTextAtSize(options.text, options.fontSize);
          vectorText = true;
        } catch {
          const raster = await rasterTextBytes(options.text, palette[options.color].css);
          markImage = await document.embedPng(raster.bytes);
          markRatio = raster.ratio;
        }
      }

      const colorValue = palette[options.color].rgb;
      for (let index = 0; index < pages.length; index++) {
        const page = pages[index];
        const { width: pageWidth, height: pageHeight } = page.getSize();
        let markWidth: number;
        let markHeight: number;
        let actualFontSize = options.fontSize;
        if (vectorText && font) {
          const naturalWidth = font.widthOfTextAtSize(options.text, options.fontSize);
          const naturalHeight = font.heightAtSize(options.fontSize, { descender: false });
          const cap = pageWidth * (options.pattern === "stamp" ? .31 : options.pattern === "tiled" ? .34 : options.pattern === "footer" ? .5 : .74);
          const scale = Math.min(1, cap / Math.max(1, naturalWidth));
          actualFontSize = options.fontSize * scale;
          markWidth = naturalWidth * scale;
          markHeight = naturalHeight * scale;
        } else {
          markHeight = options.source === "logo" ? pageWidth * options.logoSize / 100 / Math.max(.2, markRatio) : options.fontSize;
          markWidth = options.source === "logo" ? pageWidth * options.logoSize / 100 : markHeight * markRatio;
          const cap = pageWidth * (options.pattern === "stamp" ? .31 : options.pattern === "tiled" ? .34 : options.pattern === "footer" ? .5 : .74);
          const scale = Math.min(1, cap / Math.max(1, markWidth), pageHeight * .28 / Math.max(1, markHeight));
          markWidth *= scale;
          markHeight *= scale;
        }

        const placements = placementsForPattern(pageWidth, pageHeight, markWidth, markHeight, options) as MarkPlacement[];
        if (options.pattern === "footer") {
          const bandHeight = placements[0]?.bandHeight ?? Math.max(42, pageHeight * .08);
          page.drawRectangle({ x: 0, y: 0, width: pageWidth, height: bandHeight, color: rgb(...colorValue), opacity: Math.min(.15, options.opacity * .62) });
        }
        for (const placement of placements) {
          if (options.pattern === "stamp") {
            page.drawRectangle({
              x: placement.x + placement.bounds.minX - 7,
              y: placement.y + placement.bounds.minY - 6,
              width: placement.bounds.width + 14,
              height: placement.bounds.height + 12,
              borderColor: rgb(...colorValue),
              borderWidth: 1.4,
              opacity: Math.min(.58, options.opacity * 1.7),
            });
          }
          if (vectorText && font) {
            page.drawText(options.text, {
              x: placement.x,
              y: placement.y + actualFontSize * .04,
              size: actualFontSize,
              font,
              color: rgb(...colorValue),
              opacity: options.opacity,
              rotate: degrees(placement.rotation),
            });
          } else if (markImage) {
            page.drawImage(markImage, {
              x: placement.x,
              y: placement.y,
              width: placement.width,
              height: placement.height,
              opacity: options.opacity,
              rotate: degrees(placement.rotation),
            });
          }
        }
        setProgress(Math.round((index + 1) / pages.length * 86));
        if (index % 8 === 0) await nextFrame();
      }
      setProgress(90);
      const output = await document.save({ useObjectStreams: true, objectsPerTick: 32 });
      assertPdfOutputBudget(output.byteLength, resourceLimits);
      const bytes = output.buffer.slice(output.byteOffset, output.byteOffset + output.byteLength) as ArrayBuffer;
      const blob = new Blob([bytes], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const base = file.name.replace(/\.pdf$/i, "") || "document";
      const nextResult = { url, name: `${base}-watermarked.pdf`, size: blob.size };
      resultUrl.current = url;
      setResult(nextResult);
      setProgress(100);
      setStatus(t.ready);
      downloadResult(nextResult);
    } catch (reason) {
      console.error(reason);
      const code = classifyWatermarkFailure(reason);
      const limit = reason instanceof PdfResourceError ? reason.limit : undefined;
      const actual = reason instanceof PdfResourceError ? reason.actual : undefined;
      setErrorCode(code);
      setError(failureMessage(code, locale, limit, actual));
      setStatus("");
    } finally {
      setBusy(false);
    }
  };

  const drop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    void choosePdf(event.dataTransfer.files?.[0] ?? null);
  };

  const previewStyle = { "--watermark-preview-color": palette[color].css, "--watermark-preview-opacity": opacity } as CSSProperties;
  const previewClass = `watermark-live-mark watermark-live-mark--${pattern} watermark-live-mark--${position}`;
  const advancedLabel = advancedUnlocked ? " ✓" : " · AD";
  const colorLabels: Record<WatermarkColor, string> = { red: t.colorRed, gray: t.colorGray, blue: t.colorBlue, green: t.colorGreen, black: t.colorBlack };
  const patternLabels: Record<WatermarkPattern, string> = { diagonal: t.patternDiagonal, tiled: t.patternTiled, stamp: t.patternStamp, footer: t.patternFooter };
  const positionLabels: Record<WatermarkPosition, string> = { center: t.watermarkPositionCenter, "top-left": t.watermarkPositionTopLeft, "top-right": t.watermarkPositionTopRight, "bottom-left": t.watermarkPositionBottomLeft, "bottom-right": t.watermarkPositionBottomRight };

  return <div className="workbench pdf-watermark-workbench">
    <div className="dropzone watermark-dropzone" role="button" tabIndex={0} onDragOver={event => event.preventDefault()} onDrop={drop} onClick={() => pdfInput.current?.click()} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") pdfInput.current?.click(); }}>
      <input ref={pdfInput} type="file" accept=".pdf,application/pdf" onChange={event => { void choosePdf(event.target.files?.[0] ?? null); event.currentTarget.value = ""; }}/>
      <span className="pdf-extra-icon" aria-hidden="true">PDF</span>
      <strong>{file?.name ?? t.drop}</strong>
      <small>{file ? `${formatBytes(file.size)} · ${pageCount} ${t.pagesUnit} · ${t.local}` : t.privateNote}</small>
    </div>

    <p className="watermark-privacy-note"><span aria-hidden="true">✓</span>{t.watermarkVectorNote}</p>

    <section className="watermark-control-card" aria-labelledby="watermark-source-title">
      <header><div><small>01</small><h3 id="watermark-source-title">{t.watermarkSourceType}</h3></div>{advancedUnlocked && <span className="watermark-unlocked">✓ {t.rewardWatermarkReady}</span>}</header>
      <div className="segmented watermark-source-switch">
        <button type="button" className={source === "text" ? "active" : ""} onClick={() => requestChange({ kind: "source", value: "text" }, false)}>{t.watermarkText}</button>
        <button type="button" className={source === "logo" ? "active" : ""} onClick={() => requestChange({ kind: "source", value: "logo" }, true)}>{t.watermarkLogo}{advancedLabel}</button>
      </div>

      {source === "text" ? <>
        <label className="watermark-section-label">{t.watermarkTemplate}</label>
        <div className="segmented segmented--wrap watermark-presets">{(["confidential", "draft", "sample", "custom"] as const).map(value => <button type="button" className={preset === value ? "active" : ""} onClick={() => requestChange({ kind: "preset", value }, value !== "confidential")} key={value}>{t[value]}{value === "confidential" ? "" : advancedLabel}</button>)}</div>
        {preset === "custom" && <label className="watermark-text-field"><span>{t.watermarkText}</span><input value={customText} maxLength={80} onChange={event => setCustomText(event.target.value)} placeholder={t.watermarkPlaceholder}/><small>{customText.length}/80</small></label>}
      </> : <div className="watermark-logo-picker" role="button" tabIndex={0} onClick={() => logoInput.current?.click()} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") logoInput.current?.click(); }}>
        <input ref={logoInput} type="file" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" onChange={event => { void chooseLogo(event.target.files?.[0] ?? null); event.currentTarget.value = ""; }}/>
        {logoPreview ? <>{/* User-selected object URLs cannot use Next/Image optimization. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logoPreview} alt=""/><span><b>{logo?.name}</b><small>{t.watermarkReplaceLogo}</small></span></> : <><span className="watermark-logo-placeholder" aria-hidden="true">＋</span><b>{t.watermarkUploadLogo}</b></>}
      </div>}
    </section>

    <section className="watermark-control-card" aria-labelledby="watermark-style-title">
      <header><div><small>02</small><h3 id="watermark-style-title">{t.watermarkPattern}</h3></div></header>
      <div className={`watermark-patterns watermark-patterns--${color}`}>{(["diagonal", "tiled", "stamp", "footer"] as const).map(value => <button type="button" className={pattern === value ? "active" : ""} onClick={() => requestChange({ kind: "pattern", value }, value !== "diagonal")} aria-pressed={pattern === value} key={value}><span className={`pattern-preview pattern-preview--${value}`} aria-hidden="true"><i/><i/><i/><i/></span><b>{patternLabels[value]}{value === "diagonal" ? "" : advancedLabel}</b></button>)}</div>
      <label className="watermark-section-label">{t.watermarkColor}</label>
      <div className="watermark-colors">{(["red", "gray", "blue", "green", "black"] as const).map(value => <button type="button" className={color === value ? "active" : ""} onClick={() => requestChange({ kind: "color", value }, value !== "red")} aria-pressed={color === value} key={value}><span className={`watermark-swatch watermark-swatch--${value}`} aria-hidden="true"/><span>{colorLabels[value]}{value === "red" ? "" : advancedLabel}</span></button>)}</div>
    </section>

    <section className={`watermark-control-card watermark-advanced-card${advancedUnlocked ? " is-unlocked" : " is-locked"}`} aria-labelledby="watermark-advanced-title">
      <header><div><small>03</small><h3 id="watermark-advanced-title">{t.watermarkAdvanced}</h3></div></header>
      <fieldset disabled={!advancedUnlocked}>
        <legend className="watermark-section-label">{t.watermarkPosition}</legend>
        <div className="segmented segmented--wrap watermark-positions">{(["center", "top-left", "top-right", "bottom-left", "bottom-right"] as const).map(value => <button type="button" className={position === value ? "active" : ""} onClick={() => requestChange({ kind: "position", value }, value !== "center")} key={value}>{positionLabels[value]}</button>)}</div>
        <div className="watermark-range-grid">
          <label><span>{t.watermarkOpacity}</span><input type="range" min={5} max={70} value={Math.round(opacity * 100)} onChange={event => setOpacity(Number(event.target.value) / 100)}/><b>{Math.round(opacity * 100)}%</b></label>
          <label><span>{t.watermarkRotation}</span><input type="range" min={-90} max={90} value={rotation} onChange={event => setRotation(Number(event.target.value))}/><b>{rotation}°</b></label>
          <label><span>{source === "logo" ? t.watermarkLogoSize : t.watermarkFontSize}</span><input type="range" min={source === "logo" ? 10 : 16} max={source === "logo" ? 70 : 120} value={source === "logo" ? logoSize : fontSize} onChange={event => source === "logo" ? setLogoSize(Number(event.target.value)) : setFontSize(Number(event.target.value))}/><b>{source === "logo" ? `${logoSize}%` : `${fontSize} pt`}</b></label>
        </div>
      </fieldset>
      {!advancedUnlocked && <button type="button" className="watermark-lock-cover" onClick={() => requestChange({ kind: "unlock" }, true)}><span aria-hidden="true">▶</span>{t.watermarkUnlockAdvanced}</button>}
    </section>

    {preview && <section className="watermark-preview-card" style={previewStyle} aria-labelledby="watermark-preview-title">
      <header><h3 id="watermark-preview-title">{t.watermarkPreview}</h3><div><button type="button" onClick={() => setPreviewVisible(value => !value)}>{previewVisible ? t.watermarkHidePreview : t.watermarkShowPreview}</button><button type="button" onClick={clearAll}>{t.watermarkClear}</button></div></header>
      {previewVisible && <div className="watermark-paper" style={{ aspectRatio: previewRatio }}>
        {/* Generated page previews cannot use Next/Image optimization. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="watermark-page-image" src={preview} alt={t.watermarkPreview}/>
        <div className={previewClass} style={{ transform: pattern === "diagonal" ? `translate(-50%,-50%) rotate(${-rotation}deg)` : undefined }} aria-hidden="true">
          {pattern === "tiled" ? Array.from({ length: 6 }, (_, index) => <PreviewMark key={index} source={source} logo={logoPreview} text={presetText || t.confidential} rotation={rotation} fontSize={fontSize} logoSize={logoSize}/>) : <PreviewMark source={source} logo={logoPreview} text={presetText || t.confidential} rotation={pattern === "footer" || pattern === "diagonal" ? 0 : rotation} fontSize={fontSize} logoSize={logoSize}/>}
        </div>
      </div>}
    </section>}

    {busy && <div className="organizer-progress watermark-progress" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${progress}%` }}/><small>{progress}%</small></div>}
    <button type="button" className="run-button" disabled={busy || !file} onClick={() => void run()}>{busy ? <span className="spinner"/> : "→"} {busy ? t.working : t.run}</button>
    {error && <p className="status status--error watermark-error" role="alert"><span>{error}</span>{errorCode === "encrypted-pdf" && <Link href={hrefFor(locale, "unlock-pdf")}>{t.watermarkUnlockLink}<span aria-hidden="true">→</span></Link>}</p>}
    {status && <p className="status status--success" aria-live="polite">{status}</p>}
    {result && <section className="watermark-result" aria-label={t.ready}><div><span aria-hidden="true">✓</span><p><b>{result.name}</b><small>{formatBytes(result.size)}</small></p></div><div><a href={result.url} target="_blank" rel="noreferrer">{t.watermarkPreviewPdf}</a><button type="button" onClick={() => downloadResult(result)}>{t.watermarkDownloadAgain}</button><button type="button" onClick={clearResult}>{t.watermarkClearResult}</button></div></section>}

    {pending && typeof document !== "undefined" && createPortal(<div className="reward-backdrop" lang={localeMeta[locale].htmlLang} dir={localeDirection(locale)} role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) closeReward(); }}><section className="reward-dialog" role="dialog" aria-modal="true" aria-labelledby="watermark-reward-title"><span className="reward-badge">{t.rewardBadge}</span><h2 id="watermark-reward-title">{t.rewardWatermarkTitle}</h2><p>{t.rewardWatermarkText}</p>{!rewardedConfigured && <p className="reward-note">{t.rewardSetup}</p>}{rewardState === "unavailable" && <p className="reward-error" role="alert">{t.rewardUnavailable}</p>}<div className="reward-actions"><button type="button" className="reward-primary" disabled={rewardState === "loading"} onClick={() => void watchReward()}>{rewardState === "loading" ? t.rewardPreparing : rewardedConfigured ? t.rewardWatch : t.rewardUse}</button><button type="button" className="reward-secondary" disabled={rewardState === "loading"} onClick={closeReward}>{t.rewardContinueWatermark}</button></div><small>{t.rewardFootnote}</small></section></div>, document.body)}
  </div>;
}

function validateLimit(message: string) {
  const match = message.match(/(\d+)-byte/);
  return match ? Number(match[1]) : undefined;
}

function PreviewMark({ source, logo, text, rotation, fontSize, logoSize }: { source: WatermarkSource; logo: string; text: string; rotation: number; fontSize: number; logoSize: number }) {
  const style = { "--watermark-mark-rotation": `${-rotation}deg`, "--watermark-mark-scale": source === "logo" ? logoSize / 30 : fontSize / 54 } as CSSProperties;
  if (source === "logo") return logo
    // User-selected object URLs cannot use Next/Image optimization.
    // eslint-disable-next-line @next/next/no-img-element
    ? <img className="watermark-preview-logo" src={logo} alt="" style={style}/>
    : <span className="watermark-preview-placeholder" style={style}>LOGO</span>;
  return <span className="watermark-preview-text" style={style}>{text}</span>;
}
