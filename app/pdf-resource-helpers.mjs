import { pdfMessage } from "./pdf-specialized-locales.mjs";

const MB = 1048576;

export const PDF_TASKS = Object.freeze({
  organizer: "organizer",
  compare: "compare",
  form: "form",
  signature: "signature",
  code: "code",
  ocr: "ocr",
  rotate: "rotate",
  metadata: "metadata",
  text: "text",
  screenshot: "screenshot",
  watermark: "watermark",
  qpdf: "qpdf",
  imageCompression: "image-compression",
  flatten: "flatten",
});

export const PDF_RESOURCE_FAILURES = Object.freeze({
  fileTooLarge: "file-too-large",
  totalTooLarge: "total-too-large",
  pageLimit: "page-limit",
  outputTooLarge: "output-too-large",
  encrypted: "encrypted",
  corrupt: "corrupt",
  memory: "memory",
  cancelled: "cancelled",
  unsupported: "unsupported",
  processing: "processing",
});

const TASK_CONFIG = Object.freeze({
  [PDF_TASKS.organizer]: Object.freeze({ fileMB: [70, 140, 240], pages: [120, 260, 450], pixels: [90_000, 130_000, 180_000], outputMB: [70, 140, 240] }),
  [PDF_TASKS.compare]: Object.freeze({ fileMB: [60, 120, 200], totalMB: [100, 200, 340], pages: [70, 160, 300], previewPages: [24, 60, 100], pixels: [300_000, 480_000, 680_000], outputMB: [50, 100, 180] }),
  [PDF_TASKS.form]: Object.freeze({ fileMB: [70, 140, 240], pages: [180, 400, 700], outputMB: [70, 140, 240] }),
  [PDF_TASKS.signature]: Object.freeze({ fileMB: [70, 140, 240], pages: [180, 400, 700], pixels: [4_000_000, 8_000_000, 12_000_000], outputMB: [70, 140, 240] }),
  [PDF_TASKS.code]: Object.freeze({ fileMB: [70, 140, 240], pages: [180, 400, 700], outputMB: [70, 140, 240] }),
  [PDF_TASKS.ocr]: Object.freeze({ fileMB: [45, 90, 140], pages: [10, 24, 40], documentPages: [300, 700, 1_200], pixels: [5_000_000, 8_000_000, 12_000_000], outputMB: [60, 120, 200] }),
  [PDF_TASKS.rotate]: Object.freeze({ fileMB: [70, 140, 240], pages: [250, 600, 1_000], outputMB: [70, 140, 240] }),
  [PDF_TASKS.metadata]: Object.freeze({ fileMB: [70, 140, 240], pages: [250, 600, 1_000], outputMB: [70, 140, 240] }),
  [PDF_TASKS.text]: Object.freeze({ fileMB: [70, 140, 240], pages: [300, 700, 1_200], documentPages: [400, 900, 1_500], outputMB: [40, 80, 140] }),
  [PDF_TASKS.screenshot]: Object.freeze({ fileMB: [70, 140, 240], pages: [30, 80, 160], documentPages: [400, 900, 1_500], pixels: [5_000_000, 10_000_000, 18_000_000], outputMB: [40, 80, 140] }),
  [PDF_TASKS.watermark]: Object.freeze({ fileMB: [70, 140, 240], pages: [180, 420, 750], pixels: [5_000_000, 10_000_000, 18_000_000], outputMB: [70, 140, 240] }),
  [PDF_TASKS.qpdf]: Object.freeze({ fileMB: [55, 110, 200], pages: [250, 600, 1_000], outputMB: [70, 140, 240] }),
  [PDF_TASKS.imageCompression]: Object.freeze({ fileMB: [55, 110, 200], pages: [180, 420, 750], pixels: [8_000_000, 16_000_000, 28_000_000], outputMB: [70, 140, 240] }),
  [PDF_TASKS.flatten]: Object.freeze({ fileMB: [60, 120, 200], pages: [80, 200, 400], pixels: [5_000_000, 10_000_000, 18_000_000], outputMB: [60, 120, 200] }),
});

export class PdfResourceError extends Error {
  constructor(code, details = {}) {
    super(code);
    this.name = "PdfResourceError";
    this.code = code;
    this.actual = details.actual;
    this.limit = details.limit;
    this.fileName = details.fileName;
    Object.assign(this, details);
  }
}

export function memoryTier(deviceMemory = 4) {
  const memory = Number(deviceMemory);
  if (!Number.isFinite(memory) || memory <= 0) return 1;
  return memory <= 2 ? 0 : memory <= 4 ? 1 : 2;
}

export function getPdfTaskLimits(task, deviceMemory = 4) {
  const config = TASK_CONFIG[task];
  if (!config) throw new Error(`Unknown PDF task: ${task}`);
  const tier = memoryTier(deviceMemory);
  const value = (key, fallback) => {
    const entries = config[key];
    return Array.isArray(entries) ? entries[tier] : fallback;
  };
  const fileMB = value("fileMB", 120);
  return Object.freeze({
    task,
    maxFileBytes: fileMB * MB,
    maxTotalBytes: value("totalMB", fileMB) * MB,
    maxPages: value("pages", 300),
    maxDocumentPages: value("documentPages", value("pages", 300)),
    maxPreviewPages: value("previewPages", value("pages", 300)),
    maxCanvasPixels: value("pixels", tier === 0 ? 5_000_000 : tier === 1 ? 10_000_000 : 18_000_000),
    maxOutputBytes: value("outputMB", fileMB) * MB,
  });
}

export function validatePdfTaskFile(file, task, deviceMemory = 4) {
  const limits = getPdfTaskLimits(task, deviceMemory);
  const name = String(file?.name ?? "");
  const type = String(file?.type ?? "").toLowerCase();
  const size = Number(file?.size ?? 0);
  if (!name || !Number.isFinite(size) || size <= 0) throw new PdfResourceError(PDF_RESOURCE_FAILURES.corrupt, { fileName: name });
  if (!name.toLowerCase().endsWith(".pdf") && type !== "application/pdf") throw new PdfResourceError(PDF_RESOURCE_FAILURES.unsupported, { fileName: name });
  if (size > limits.maxFileBytes) throw new PdfResourceError(PDF_RESOURCE_FAILURES.fileTooLarge, { fileName: name, actual: size, limit: limits.maxFileBytes });
  return limits;
}

export function assertPdfPageBudget(pageCount, task, deviceMemory = 4) {
  const limits = getPdfTaskLimits(task, deviceMemory);
  const pages = Number(pageCount);
  if (!Number.isInteger(pages) || pages < 1) throw new PdfResourceError(PDF_RESOURCE_FAILURES.corrupt, { actual: pages });
  if (pages > limits.maxPages) throw new PdfResourceError(PDF_RESOURCE_FAILURES.pageLimit, { actual: pages, limit: limits.maxPages });
  return limits;
}

export function assertPdfSelectionBudget(selectedCount, task, deviceMemory = 4) {
  return assertPdfPageBudget(selectedCount, task, deviceMemory);
}

export function assertPdfDocumentPageBudget(pageCount, task, deviceMemory = 4) {
  const limits = getPdfTaskLimits(task, deviceMemory);
  const pages = Number(pageCount);
  if (!Number.isInteger(pages) || pages < 1) throw new PdfResourceError(PDF_RESOURCE_FAILURES.corrupt, { actual: pages });
  if (pages > limits.maxDocumentPages) throw new PdfResourceError(PDF_RESOURCE_FAILURES.pageLimit, { actual: pages, limit: limits.maxDocumentPages });
  return limits;
}

export function assertPdfTotalBudget(totalBytes, task, deviceMemory = 4) {
  const limits = getPdfTaskLimits(task, deviceMemory);
  const bytes = Number(totalBytes);
  if (!Number.isFinite(bytes) || bytes < 0) throw new PdfResourceError(PDF_RESOURCE_FAILURES.processing);
  if (bytes > limits.maxTotalBytes) throw new PdfResourceError(PDF_RESOURCE_FAILURES.totalTooLarge, { actual: bytes, limit: limits.maxTotalBytes });
  return limits;
}

export function assertPdfOutputBudget(outputBytes, limitsOrTask, deviceMemory = 4) {
  const limits = typeof limitsOrTask === "string" ? getPdfTaskLimits(limitsOrTask, deviceMemory) : limitsOrTask;
  const bytes = Number(outputBytes);
  if (!limits || !Number.isFinite(bytes) || bytes < 0) throw new PdfResourceError(PDF_RESOURCE_FAILURES.processing);
  if (bytes > limits.maxOutputBytes) throw new PdfResourceError(PDF_RESOURCE_FAILURES.outputTooLarge, { actual: bytes, limit: limits.maxOutputBytes });
  return limits;
}

export function boundedRenderScale(width, height, requestedScale, maxCanvasPixels, maxEdge = 8192) {
  if (![width, height, requestedScale, maxCanvasPixels, maxEdge].every(Number.isFinite)
    || width <= 0 || height <= 0 || requestedScale <= 0 || maxCanvasPixels <= 0 || maxEdge <= 0) {
    throw new PdfResourceError(PDF_RESOURCE_FAILURES.processing);
  }
  return Math.min(requestedScale, Math.sqrt(maxCanvasPixels / (width * height)), maxEdge / Math.max(width, height));
}

export function classifyPdfRuntimeError(error) {
  if (error instanceof PdfResourceError) return error.code;
  const detail = error instanceof Error ? `${error.name} ${error.message}` : String(error ?? "");
  if (/cancel(?:led|ed)|aborterror/i.test(detail)) return PDF_RESOURCE_FAILURES.cancelled;
  if (/\bOOM\b|out of memory|aborted\(oom\)|allocation failed|array buffer allocation|invalid typed array length|memory access out of bounds/i.test(detail)) return PDF_RESOURCE_FAILURES.memory;
  if (/passwordexception|password required|encrypted|encryption|no password given/i.test(detail)) return PDF_RESOURCE_FAILURES.encrypted;
  if (/invalid pdf|pdf header|xref|damaged|corrupt|unexpected eof|formaterror|missing pdf header|not a pdf|parse error/i.test(detail)) return PDF_RESOURCE_FAILURES.corrupt;
  if (/unsupported|not implemented/i.test(detail)) return PDF_RESOURCE_FAILURES.unsupported;
  return PDF_RESOURCE_FAILURES.processing;
}

export function pdfResourceErrorMessage(errorOrCode, locale, fileName = "PDF") {
  const code = errorOrCode instanceof PdfResourceError ? errorOrCode.code : String(errorOrCode ?? "");
  const details = errorOrCode instanceof PdfResourceError ? errorOrCode : {};
  const format = value => `${Math.max(1, Math.round(Number(value) / MB))} MB`;
  const values = { name: fileName, limit: format(details.limit), actual: details.actual ?? 0 };
  if (code === PDF_RESOURCE_FAILURES.fileTooLarge) return pdfMessage(locale, "resourceFileTooLarge", values);
  if (code === PDF_RESOURCE_FAILURES.totalTooLarge) return pdfMessage(locale, "resourceTotalTooLarge", values);
  if (code === PDF_RESOURCE_FAILURES.pageLimit) return pdfMessage(locale, "resourcePageLimit", { ...values, limit: details.limit ?? 0 });
  if (code === PDF_RESOURCE_FAILURES.outputTooLarge) return pdfMessage(locale, "resourceOutputTooLarge", values);
  if (code === PDF_RESOURCE_FAILURES.encrypted) return pdfMessage(locale, "resourceEncrypted", values);
  if (code === PDF_RESOURCE_FAILURES.corrupt) return pdfMessage(locale, "resourceCorrupt", values);
  if (code === PDF_RESOURCE_FAILURES.memory) return pdfMessage(locale, "resourceMemory", values);
  if (code === PDF_RESOURCE_FAILURES.cancelled) return pdfMessage(locale, "resourceCancelled", values);
  if (code === PDF_RESOURCE_FAILURES.unsupported) return pdfMessage(locale, "resourceUnsupported", values);
  return pdfMessage(locale, "resourceFailed", values);
}

export function parseJpegDimensions(bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes ?? 0);
  if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 3 < data.length) {
    while (offset < data.length && data[offset] === 0xff) offset += 1;
    if (offset >= data.length) return null;
    const marker = data[offset++];
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 1 >= data.length) return null;
    const length = data[offset] * 256 + data[offset + 1];
    if (length < 2 || offset + length > data.length) return null;
    const isStartOfFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isStartOfFrame) {
      if (length < 7) return null;
      const height = data[offset + 3] * 256 + data[offset + 4];
      const width = data[offset + 5] * 256 + data[offset + 6];
      return width > 0 && height > 0 ? { width, height, pixels: width * height } : null;
    }
    offset += length;
  }
  return null;
}

export function shouldDecodeJpeg(bytes, maxPixels) {
  const dimensions = parseJpegDimensions(bytes);
  return Boolean(dimensions && Number.isFinite(maxPixels) && maxPixels > 0 && dimensions.pixels <= maxPixels);
}

export function parseRasterDimensions(bytes, mimeType = "") {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes ?? 0);
  const type = String(mimeType).toLowerCase();
  const jpeg = type.includes("jpeg") || type.includes("jpg") || (data[0] === 0xff && data[1] === 0xd8);
  if (jpeg) return parseJpegDimensions(data);
  const pngSignature = data.length >= 24 && data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47
    && data[4] === 0x0d && data[5] === 0x0a && data[6] === 0x1a && data[7] === 0x0a;
  if (type.includes("png") || pngSignature) {
    if (!pngSignature) return null;
    const width = data[16] * 0x1000000 + data[17] * 0x10000 + data[18] * 0x100 + data[19];
    const height = data[20] * 0x1000000 + data[21] * 0x10000 + data[22] * 0x100 + data[23];
    return width > 0 && height > 0 ? { width, height, pixels: width * height } : null;
  }
  const fourCC = offset => String.fromCharCode(...data.subarray(offset, offset + 4));
  const webp = data.length >= 30 && fourCC(0) === "RIFF" && fourCC(8) === "WEBP";
  if (!type.includes("webp") && !webp) return null;
  if (!webp) return null;
  const chunk = fourCC(12);
  let width = 0, height = 0;
  if (chunk === "VP8X" && data.length >= 30) {
    width = 1 + data[24] + data[25] * 0x100 + data[26] * 0x10000;
    height = 1 + data[27] + data[28] * 0x100 + data[29] * 0x10000;
  } else if (chunk === "VP8L" && data.length >= 25 && data[20] === 0x2f) {
    width = 1 + data[21] + ((data[22] & 0x3f) << 8);
    height = 1 + (data[22] >> 6) + (data[23] << 2) + ((data[24] & 0x0f) << 10);
  } else if (chunk === "VP8 " && data.length >= 30 && data[23] === 0x9d && data[24] === 0x01 && data[25] === 0x2a) {
    width = (data[26] + data[27] * 0x100) & 0x3fff;
    height = (data[28] + data[29] * 0x100) & 0x3fff;
  }
  return width > 0 && height > 0 ? { width, height, pixels: width * height } : null;
}
