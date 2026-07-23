const PDF_MIME = "application/pdf";
const LOGO_MIMES = new Set(["image/png", "image/jpeg", "image/webp"]);

export const WATERMARK_PATTERNS = Object.freeze(["diagonal", "tiled", "stamp", "footer"]);
export const WATERMARK_POSITIONS = Object.freeze(["center", "top-left", "top-right", "bottom-left", "bottom-right"]);
export const WATERMARK_COLORS = Object.freeze(["red", "gray", "blue", "green", "black"]);
export const WATERMARK_PRESETS = Object.freeze(["confidential", "draft", "sample", "custom"]);
export const WATERMARK_SOURCES = Object.freeze(["text", "logo"]);

export const DEFAULT_WATERMARK_OPTIONS = Object.freeze({
  source: "text",
  preset: "confidential",
  text: "CONFIDENTIAL",
  pattern: "diagonal",
  color: "red",
  position: "center",
  opacity: 0.2,
  rotation: 28,
  fontSize: 54,
  logoSize: 30,
});

export class WatermarkValidationError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "WatermarkValidationError";
    this.code = code;
  }
}

function finiteNumber(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

export function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, finiteNumber(value, minimum)));
}

function enumValue(value, values, fallback) {
  return values.includes(value) ? value : fallback;
}

export function validateWatermarkOptions(input = {}) {
  const source = enumValue(input.source, WATERMARK_SOURCES, DEFAULT_WATERMARK_OPTIONS.source);
  const preset = enumValue(input.preset, WATERMARK_PRESETS, DEFAULT_WATERMARK_OPTIONS.preset);
  const text = String(input.text ?? DEFAULT_WATERMARK_OPTIONS.text).trim().slice(0, 80);
  if (source === "text" && !text) throw new WatermarkValidationError("empty-text", "Watermark text is required");
  return {
    source,
    preset,
    text,
    pattern: enumValue(input.pattern, WATERMARK_PATTERNS, DEFAULT_WATERMARK_OPTIONS.pattern),
    color: enumValue(input.color, WATERMARK_COLORS, DEFAULT_WATERMARK_OPTIONS.color),
    position: enumValue(input.position, WATERMARK_POSITIONS, DEFAULT_WATERMARK_OPTIONS.position),
    opacity: clamp(input.opacity, 0.05, 0.7),
    rotation: clamp(input.rotation, -180, 180),
    fontSize: clamp(input.fontSize, 16, 120),
    logoSize: clamp(input.logoSize, 10, 70),
  };
}

export function isAdvancedWatermarkOptions(input = {}) {
  const options = validateWatermarkOptions(input);
  return options.source !== DEFAULT_WATERMARK_OPTIONS.source
    || options.preset !== DEFAULT_WATERMARK_OPTIONS.preset
    || options.pattern !== DEFAULT_WATERMARK_OPTIONS.pattern
    || options.color !== DEFAULT_WATERMARK_OPTIONS.color
    || options.position !== DEFAULT_WATERMARK_OPTIONS.position
    || Math.abs(options.opacity - DEFAULT_WATERMARK_OPTIONS.opacity) > 1e-9
    || Math.abs(options.rotation - DEFAULT_WATERMARK_OPTIONS.rotation) > 1e-9
    || Math.abs(options.fontSize - DEFAULT_WATERMARK_OPTIONS.fontSize) > 1e-9;
}

export function rotatedBounds(width, height, rotation = 0) {
  if (![width, height, rotation].every(Number.isFinite) || width <= 0 || height <= 0) {
    throw new WatermarkValidationError("invalid-geometry", "Watermark dimensions must be positive finite numbers");
  }
  const radians = rotation * Math.PI / 180;
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);
  const corners = [
    [0, 0],
    [width * cosine, width * sine],
    [-height * sine, height * cosine],
    [width * cosine - height * sine, width * sine + height * cosine],
  ];
  const xs = corners.map(point => point[0]);
  const ys = corners.map(point => point[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
}

export function placementAtCenter(centerX, centerY, width, height, rotation = 0) {
  if (![centerX, centerY].every(Number.isFinite)) throw new WatermarkValidationError("invalid-geometry", "Placement center must be finite");
  const bounds = rotatedBounds(width, height, rotation);
  return {
    x: centerX - (bounds.minX + bounds.maxX) / 2,
    y: centerY - (bounds.minY + bounds.maxY) / 2,
    width,
    height,
    rotation,
    bounds,
  };
}

export function centeredPlacement(pageWidth, pageHeight, width, height, rotation = 0) {
  assertPageSize(pageWidth, pageHeight);
  return placementAtCenter(pageWidth / 2, pageHeight / 2, width, height, rotation);
}

export function anchoredPlacement(pageWidth, pageHeight, width, height, rotation = 0, position = "center", margin = 28) {
  assertPageSize(pageWidth, pageHeight);
  const anchor = enumValue(position, WATERMARK_POSITIONS, "center");
  const bounds = rotatedBounds(width, height, rotation);
  const safeMargin = clamp(margin, 0, Math.min(pageWidth, pageHeight) / 3);
  let centerX = pageWidth / 2, centerY = pageHeight / 2;
  if (anchor.endsWith("left")) centerX = safeMargin + bounds.width / 2;
  if (anchor.endsWith("right")) centerX = pageWidth - safeMargin - bounds.width / 2;
  if (anchor.startsWith("top")) centerY = pageHeight - safeMargin - bounds.height / 2;
  if (anchor.startsWith("bottom")) centerY = safeMargin + bounds.height / 2;
  return placementAtCenter(centerX, centerY, width, height, rotation);
}

export function topRightPlacement(pageWidth, pageHeight, width, height, rotation = 0, margin = 28) {
  return anchoredPlacement(pageWidth, pageHeight, width, height, rotation, "top-right", margin);
}

export function footerBandPlacement(pageWidth, pageHeight, width, height, margin = 12) {
  assertPageSize(pageWidth, pageHeight);
  const bandHeight = Math.max(height + margin * 2, Math.min(72, pageHeight * 0.09));
  return { ...placementAtCenter(pageWidth / 2, bandHeight / 2, width, height, 0), bandHeight };
}

export function repeatedGridPlacements(pageWidth, pageHeight, width, height, rotation = 24, maximum = 48) {
  assertPageSize(pageWidth, pageHeight);
  const limit = Math.max(1, Math.min(80, Math.floor(finiteNumber(maximum, 48))));
  const bounds = rotatedBounds(width, height, rotation);
  const stepX = Math.max(bounds.width * 1.34, pageWidth / 3.1);
  const stepY = Math.max(bounds.height * 1.9, pageHeight / 4.1);
  const columns = Math.max(1, Math.min(8, Math.floor((pageWidth - 20) / stepX) + 1));
  const rows = Math.max(1, Math.min(10, Math.floor((pageHeight - 20) / stepY) + 1));
  const usedWidth = (columns - 1) * stepX;
  const usedHeight = (rows - 1) * stepY;
  const placements = [];
  for (let row = 0; row < rows && placements.length < limit; row++) {
    for (let column = 0; column < columns && placements.length < limit; column++) {
      const stagger = row % 2 && columns > 1 ? Math.min(stepX * 0.22, (pageWidth - usedWidth) * 0.18) : 0;
      const centerX = (pageWidth - usedWidth) / 2 + column * stepX + stagger;
      const centerY = (pageHeight - usedHeight) / 2 + row * stepY;
      placements.push(placementAtCenter(centerX, centerY, width, height, rotation));
    }
  }
  return placements;
}

export function placementsForPattern(pageWidth, pageHeight, width, height, options) {
  const safe = validateWatermarkOptions(options);
  if (safe.pattern === "tiled") return repeatedGridPlacements(pageWidth, pageHeight, width, height, safe.rotation);
  if (safe.pattern === "stamp") return [topRightPlacement(pageWidth, pageHeight, width, height, safe.rotation)];
  if (safe.pattern === "footer") return [footerBandPlacement(pageWidth, pageHeight, width, height)];
  return [anchoredPlacement(pageWidth, pageHeight, width, height, safe.rotation, safe.position)];
}

function assertPageSize(width, height) {
  if (![width, height].every(Number.isFinite) || width <= 0 || height <= 0) {
    throw new WatermarkValidationError("invalid-page", "PDF page dimensions must be positive finite numbers");
  }
}

export function watermarkPdfByteLimit(deviceMemory = 4) {
  const memory = finiteNumber(deviceMemory, 4);
  return memory <= 2 ? 70 * 1048576 : memory <= 4 ? 140 * 1048576 : 240 * 1048576;
}

export function watermarkLogoByteLimit(deviceMemory = 4) {
  const memory = finiteNumber(deviceMemory, 4);
  return memory <= 2 ? 8 * 1048576 : memory <= 4 ? 14 * 1048576 : 24 * 1048576;
}

export function validatePdfFileMeta(file, deviceMemory = 4) {
  const name = String(file?.name ?? "");
  const type = String(file?.type ?? "").toLowerCase();
  const size = Number(file?.size ?? 0);
  if (!name || !Number.isFinite(size) || size <= 0) throw new WatermarkValidationError("empty-pdf", "The PDF is empty");
  if (type && type !== PDF_MIME && !name.toLowerCase().endsWith(".pdf")) throw new WatermarkValidationError("unsupported-pdf", "The selected file is not a PDF");
  if (!type && !name.toLowerCase().endsWith(".pdf")) throw new WatermarkValidationError("unsupported-pdf", "The selected file is not a PDF");
  const limit = watermarkPdfByteLimit(deviceMemory);
  if (size > limit) throw new WatermarkValidationError("pdf-too-large", `PDF exceeds the ${limit}-byte browser limit`);
  return { name, type: type || PDF_MIME, size, limit };
}

export function validateLogoFileMeta(file, deviceMemory = 4) {
  const name = String(file?.name ?? "");
  const type = String(file?.type ?? "").toLowerCase();
  const size = Number(file?.size ?? 0);
  const extension = name.toLowerCase().match(/\.(png|jpe?g|webp)$/)?.[1] ?? "";
  const inferredType = extension === "png" ? "image/png" : /^jpe?g$/.test(extension) ? "image/jpeg" : extension === "webp" ? "image/webp" : "";
  const resolvedType = LOGO_MIMES.has(type) ? type : inferredType;
  if (!name || !Number.isFinite(size) || size <= 0) throw new WatermarkValidationError("empty-logo", "The logo image is empty");
  if (!resolvedType) throw new WatermarkValidationError("unsupported-logo", "Logo must be PNG, JPEG, or WebP");
  const limit = watermarkLogoByteLimit(deviceMemory);
  if (size > limit) throw new WatermarkValidationError("logo-too-large", `Logo exceeds the ${limit}-byte browser limit`);
  return { name, type: resolvedType, size, limit };
}

export function classifyWatermarkFailure(error) {
  if (error instanceof WatermarkValidationError) return error.code;
  if (error?.name === "PdfResourceError") {
    if (error.code === "file-too-large") return "pdf-too-large";
    if (error.code === "page-limit") return "page-limit";
    if (error.code === "output-too-large") return "output-too-large";
    if (error.code === "encrypted") return "encrypted-pdf";
    if (error.code === "corrupt") return "corrupt-pdf";
    if (error.code === "memory") return "out-of-memory";
    if (error.code === "unsupported") return "unsupported-pdf";
  }
  const detail = error instanceof Error ? `${error.name} ${error.message}` : String(error ?? "");
  if (/\bOOM\b|out of memory|Aborted\(OOM\)|allocation failed|Array buffer allocation|Invalid typed array length/i.test(detail)) return "out-of-memory";
  if (/encrypted|encryption|password|PasswordException/i.test(detail)) return "encrypted-pdf";
  if (/invalid pdf|no pdf header|missing pdf header|unexpected object|parse|xref|endobj|corrupt|formaterror/i.test(detail)) return "corrupt-pdf";
  if (/image|bitmap|decode|unsupported.*(?:png|jpeg|webp)/i.test(detail)) return "invalid-logo";
  return "processing-failed";
}
