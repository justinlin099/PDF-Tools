const MB = 1048576;

export function formatBytes(value) {
  return value < MB ? `${(value / 1024).toFixed(1)} KB` : `${(value / MB).toFixed(1)} MB`;
}

export function getMemoryProfile(deviceMemory = 4) {
  const memory = Number.isFinite(Number(deviceMemory)) && Number(deviceMemory) > 0 ? Number(deviceMemory) : 4;
  return {
    maxCanvasPixels: memory <= 2 ? 5_000_000 : memory <= 4 ? 10_000_000 : 18_000_000,
    maxInputBytes: memory <= 2 ? 180 * MB : memory <= 4 ? 400 * MB : 800 * MB,
    zipBatchBytes: memory <= 2 ? 40 * MB : memory <= 4 ? 80 * MB : 140 * MB,
  };
}

export function safeScale(width, height, requested, maxCanvasPixels) {
  if (![width, height, requested, maxCanvasPixels].every(Number.isFinite) || width <= 0 || height <= 0 || requested <= 0 || maxCanvasPixels <= 0) {
    throw new Error("Invalid render dimensions");
  }
  const pixelScale = Math.sqrt(maxCanvasPixels / (width * height));
  const dimensionScale = 8192 / Math.max(width, height);
  return Math.min(requested, pixelScale, dimensionScale);
}

export function imagePageSize(width, height, maximumDimension = 14400) {
  if (![width, height, maximumDimension].every(Number.isFinite) || width <= 0 || height <= 0 || maximumDimension <= 0) {
    throw new Error("Invalid image dimensions");
  }
  const scale = Math.min(1, maximumDimension / width, maximumDimension / height);
  return { width: width * scale, height: height * scale };
}

export function shouldUseCompressedOutput(outputSize, inputSize) {
  if (![outputSize, inputSize].every(Number.isFinite) || outputSize < 0 || inputSize <= 0) {
    throw new Error("Invalid compression sizes");
  }
  return outputSize < inputSize;
}

export function qpdfCompressionArgs() {
  return ["--object-streams=generate", "--compress-streams=y", "--", "input.pdf", "compressed.pdf"];
}

export function isMemoryError(error) {
  const detail = error instanceof Error ? error.message : String(error);
  return /\bOOM\b|out of memory|Aborted\(OOM\)|allocation failed|Array buffer allocation|Invalid typed array length/i.test(detail);
}

export function assertInputBudget(files, locale, deviceMemory = 4) {
  const total = files.reduce((sum, file) => sum + Math.max(0, Number(file.size) || 0), 0);
  const limit = getMemoryProfile(deviceMemory).maxInputBytes;
  if (total <= limit) return;
  throw new Error(`USER:${locale === "zh" ? `檔案總計 ${formatBytes(total)}，超過此裝置建議的 ${formatBytes(limit)} 瀏覽器處理上限。請分批處理或改用記憶體較大的裝置。` : `The files total ${formatBytes(total)}, above this device's recommended browser-processing limit of ${formatBytes(limit)}. Process them in batches or use a device with more memory.`}`);
}

export function isEncryptedPdfError(error) {
  const detail = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  return /encrypted|encryption|password|PasswordException/i.test(detail);
}

export function pdfLoadMessage(fileName, locale, error) {
  const encrypted = isEncryptedPdfError(error);
  if (locale === "zh") {
    return encrypted
      ? `「${fileName}」是加密的 PDF，無法直接處理。請先使用「PDF 解鎖」工具移除密碼，再重新加入檔案。`
      : `「${fileName}」可能已損毀、內容不完整或不是有效的 PDF。請移除此檔案，或重新取得一份可正常開啟的版本。`;
  }
  return encrypted
    ? `“${fileName}” is encrypted and cannot be processed directly. Use PDF Unlock first, then add the unlocked file again.`
    : `“${fileName}” may be damaged, incomplete, or not a valid PDF. Remove it or obtain a copy that opens normally.`;
}

export function imageLoadMessage(fileName, locale) {
  return locale === "zh"
    ? `「${fileName}」無法讀取，可能已損毀、格式與副檔名不符，或瀏覽器不支援此圖片。請移除此檔案後再試一次。`
    : `“${fileName}” could not be read. It may be damaged, mislabeled, or unsupported by this browser. Remove it and try again.`;
}

export class FileProcessingError extends Error {
  constructor(file, reason) {
    super(`USER:${reason}`);
    this.name = "FileProcessingError";
    this.file = file;
    this.reason = reason;
  }
}

export async function loadPdfFile(PDFDocument, file, locale) {
  try {
    const document = await PDFDocument.load(await file.arrayBuffer());
    if (document.getPageCount() < 1) throw new Error("PDF contains no pages");
    return document;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("USER:")) throw error;
    throw new FileProcessingError(file, pdfLoadMessage(file.name, locale, error));
  }
}

export async function mergePdfFiles(PDFDocument, files, locale, yieldControl = async () => {}) {
  const output = await PDFDocument.create();
  for (const file of files) {
    const source = await loadPdfFile(PDFDocument, file, locale);
    const pages = await output.copyPages(source, source.getPageIndices());
    pages.forEach(page => output.addPage(page));
    await yieldControl();
  }
  return output.save();
}

export function parseSplitGroups(mode, ranges, every, pageCount, locale) {
  const rangeError = () => new Error(`USER:${locale === "zh" ? `頁碼範圍必須介於 1 到 ${pageCount}。` : `Page ranges must be between 1 and ${pageCount}.`}`);
  if (!Number.isInteger(pageCount) || pageCount < 1) throw rangeError();
  if (mode === "each") return Array.from({ length: pageCount }, (_, index) => [index]);
  if (mode === "every") {
    if (!Number.isInteger(every) || every < 1) throw rangeError();
    const groups = [];
    for (let start = 0; start < pageCount; start += every) groups.push(Array.from({ length: Math.min(every, pageCount - start) }, (_, offset) => start + offset));
    return groups;
  }
  if ((mode !== "ranges" && mode !== "extract") || typeof ranges !== "string" || !ranges.trim()) throw rangeError();
  const groups = [];
  for (const token of ranges.split(",").map(value => value.trim())) {
    if (!/^\d+(?:\s*-\s*\d+)?$/.test(token)) throw rangeError();
    const [startText, endText] = token.split("-").map(value => value.trim());
    const start = Number(startText), end = endText ? Number(endText) : start;
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start || end > pageCount) throw rangeError();
    groups.push(Array.from({ length: end - start + 1 }, (_, offset) => start - 1 + offset));
  }
  if (mode === "extract") return [[...new Set(groups.flat())]];
  return groups;
}
