import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_WATERMARK_OPTIONS,
  WatermarkValidationError,
  anchoredPlacement,
  centeredPlacement,
  classifyWatermarkFailure,
  isAdvancedWatermarkOptions,
  repeatedGridPlacements,
  rotatedBounds,
  validateLogoFileMeta,
  validatePdfFileMeta,
  validateWatermarkOptions,
  watermarkLogoByteLimit,
  watermarkPdfByteLimit,
} from "../app/pdf-watermark-geometry.mjs";

const epsilon = 1e-8;

test("centered placement uses the rotated visual bounds, not the unrotated box", () => {
  const pageWidth = 612, pageHeight = 792, width = 330, height = 62, rotation = 28;
  const placement = centeredPlacement(pageWidth, pageHeight, width, height, rotation);
  const bounds = rotatedBounds(width, height, rotation);
  const centerX = placement.x + (bounds.minX + bounds.maxX) / 2;
  const centerY = placement.y + (bounds.minY + bounds.maxY) / 2;
  assert.ok(Math.abs(centerX - pageWidth / 2) < epsilon);
  assert.ok(Math.abs(centerY - pageHeight / 2) < epsilon);
});

test("corner anchors keep the complete rotated watermark inside the requested margins", () => {
  const placement = anchoredPlacement(600, 800, 180, 44, -31, "top-right", 30);
  const right = placement.x + placement.bounds.maxX;
  const top = placement.y + placement.bounds.maxY;
  assert.ok(Math.abs(right - 570) < epsilon);
  assert.ok(Math.abs(top - 770) < epsilon);
});

test("repeated grid is centered, finite, and capped to avoid pathological PDFs", () => {
  const placements = repeatedGridPlacements(2000, 3000, 36, 14, 24, 12);
  assert.equal(placements.length, 12);
  for (const placement of placements) {
    assert.ok([placement.x, placement.y, placement.width, placement.height].every(Number.isFinite));
  }
  const uncapped = repeatedGridPlacements(2000, 3000, 2, 2, 24, 500);
  assert.ok(uncapped.length <= 80);
});

test("only confidential red centered defaults are free", () => {
  assert.equal(isAdvancedWatermarkOptions(DEFAULT_WATERMARK_OPTIONS), false);
  for (const change of [
    { source: "logo" },
    { preset: "custom", text: "Private" },
    { pattern: "tiled" },
    { color: "blue" },
    { position: "top-right" },
    { opacity: .21 },
    { rotation: 29 },
    { fontSize: 55 },
  ]) assert.equal(isAdvancedWatermarkOptions({ ...DEFAULT_WATERMARK_OPTIONS, ...change }), true);
});

test("option validation applies safe bounds and rejects empty text", () => {
  const options = validateWatermarkOptions({ ...DEFAULT_WATERMARK_OPTIONS, opacity: 9, rotation: -999, fontSize: 2, logoSize: 500 });
  assert.deepEqual({ opacity: options.opacity, rotation: options.rotation, fontSize: options.fontSize, logoSize: options.logoSize }, { opacity: .7, rotation: -180, fontSize: 16, logoSize: 70 });
  assert.throws(() => validateWatermarkOptions({ ...DEFAULT_WATERMARK_OPTIONS, text: "   " }), error => error instanceof WatermarkValidationError && error.code === "empty-text");
});

test("file metadata validation allows expected formats and scales limits by device memory", () => {
  assert.equal(watermarkPdfByteLimit(2) < watermarkPdfByteLimit(8), true);
  assert.equal(watermarkLogoByteLimit(2) < watermarkLogoByteLimit(8), true);
  assert.equal(validatePdfFileMeta({ name: "sample.pdf", type: "", size: 1024 }, 4).type, "application/pdf");
  assert.equal(validateLogoFileMeta({ name: "mark.webp", type: "", size: 1024 }, 4).type, "image/webp");
  assert.throws(() => validatePdfFileMeta({ name: "sample.txt", type: "text/plain", size: 10 }, 4), error => error.code === "unsupported-pdf");
  assert.throws(() => validateLogoFileMeta({ name: "mark.svg", type: "image/svg+xml", size: 10 }, 4), error => error.code === "unsupported-logo");
  assert.throws(() => validatePdfFileMeta({ name: "huge.pdf", type: "application/pdf", size: watermarkPdfByteLimit(2) + 1 }, 2), error => error.code === "pdf-too-large");
});

test("runtime failures are classified into safe user-facing categories", () => {
  assert.equal(classifyWatermarkFailure(new Error("Input document is encrypted")), "encrypted-pdf");
  assert.equal(classifyWatermarkFailure(new Error("Aborted(OOM)")), "out-of-memory");
  assert.equal(classifyWatermarkFailure(new Error("FormatError: invalid PDF structure")), "corrupt-pdf");
  assert.equal(classifyWatermarkFailure(new Error("unknown failure")), "processing-failed");
});
