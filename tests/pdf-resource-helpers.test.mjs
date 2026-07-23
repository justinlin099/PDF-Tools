import test from "node:test";
import assert from "node:assert/strict";
import {
  PDF_RESOURCE_FAILURES,
  PDF_TASKS,
  PdfResourceError,
  assertPdfDocumentPageBudget,
  assertPdfOutputBudget,
  assertPdfPageBudget,
  assertPdfSelectionBudget,
  assertPdfTotalBudget,
  boundedRenderScale,
  classifyPdfRuntimeError,
  getPdfTaskLimits,
  memoryTier,
  parseJpegDimensions,
  parseRasterDimensions,
  pdfResourceErrorMessage,
  shouldDecodeJpeg,
  validatePdfTaskFile,
} from "../app/pdf-resource-helpers.mjs";

const MB = 1048576;

test("task limits become more conservative on low-memory devices", () => {
  assert.equal(memoryTier(2), 0);
  assert.equal(memoryTier(4), 1);
  assert.equal(memoryTier(8), 2);
  assert.equal(memoryTier(undefined), 1);
  const low = getPdfTaskLimits(PDF_TASKS.ocr, 2);
  const normal = getPdfTaskLimits(PDF_TASKS.ocr, 4);
  const high = getPdfTaskLimits(PDF_TASKS.ocr, 8);
  assert.ok(low.maxFileBytes < normal.maxFileBytes && normal.maxFileBytes < high.maxFileBytes);
  assert.deepEqual([low.maxPages, normal.maxPages, high.maxPages], [10, 24, 40]);
  assert.deepEqual([low.maxDocumentPages, normal.maxDocumentPages, high.maxDocumentPages], [300, 700, 1200]);
  assert.deepEqual([low.maxCanvasPixels, normal.maxCanvasPixels, high.maxCanvasPixels], [5_000_000, 8_000_000, 12_000_000]);
  assert.throws(() => getPdfTaskLimits("unknown", 4), /Unknown PDF task/);
});

test("file, total, page, and output guards report structured failures", () => {
  const normal = getPdfTaskLimits(PDF_TASKS.compare, 4);
  assert.deepEqual(validatePdfTaskFile({ name: "valid.pdf", type: "application/pdf", size: normal.maxFileBytes }, PDF_TASKS.compare, 4), normal);
  assert.throws(
    () => validatePdfTaskFile({ name: "huge.pdf", type: "application/pdf", size: normal.maxFileBytes + 1 }, PDF_TASKS.compare, 4),
    error => error instanceof PdfResourceError && error.code === PDF_RESOURCE_FAILURES.fileTooLarge && error.limit === normal.maxFileBytes,
  );
  assert.throws(
    () => validatePdfTaskFile({ name: "photo.jpg", type: "image/jpeg", size: 20 }, PDF_TASKS.compare, 4),
    error => error instanceof PdfResourceError && error.code === PDF_RESOURCE_FAILURES.unsupported,
  );
  assert.throws(() => assertPdfTotalBudget(normal.maxTotalBytes + 1, PDF_TASKS.compare, 4), error => error.code === PDF_RESOURCE_FAILURES.totalTooLarge);
  assert.throws(() => assertPdfPageBudget(normal.maxPages + 1, PDF_TASKS.compare, 4), error => error.code === PDF_RESOURCE_FAILURES.pageLimit);
  assert.throws(() => assertPdfDocumentPageBudget(701, PDF_TASKS.ocr, 4), error => error.code === PDF_RESOURCE_FAILURES.pageLimit && error.limit === 700);
  assert.throws(() => assertPdfSelectionBudget(0, PDF_TASKS.ocr, 4), error => error.code === PDF_RESOURCE_FAILURES.corrupt);
  assert.throws(() => assertPdfOutputBudget(normal.maxOutputBytes + 1, normal), error => error.code === PDF_RESOURCE_FAILURES.outputTooLarge);
  assert.doesNotThrow(() => assertPdfOutputBudget(normal.maxOutputBytes, normal));
});

test("render scale stays below both canvas pixel and dimension budgets", () => {
  assert.equal(boundedRenderScale(1000, 1000, 2, 5_000_000), 2);
  const scale = boundedRenderScale(20_000, 10_000, 3, 5_000_000);
  assert.ok(20_000 * 10_000 * scale * scale <= 5_000_000 + 1);
  assert.ok(20_000 * scale <= 8192 + 1);
  assert.throws(() => boundedRenderScale(0, 100, 1, 10), error => error.code === PDF_RESOURCE_FAILURES.processing);
});

test("runtime failures distinguish memory, encryption, corruption, and cancellation", () => {
  assert.equal(classifyPdfRuntimeError(new Error("Aborted(OOM)")), PDF_RESOURCE_FAILURES.memory);
  assert.equal(classifyPdfRuntimeError(new Error("PasswordException: No password given")), PDF_RESOURCE_FAILURES.encrypted);
  assert.equal(classifyPdfRuntimeError(new Error("Invalid PDF xref")), PDF_RESOURCE_FAILURES.corrupt);
  assert.equal(classifyPdfRuntimeError(new DOMException("cancelled", "AbortError")), PDF_RESOURCE_FAILURES.cancelled);
  assert.equal(classifyPdfRuntimeError(new Error("something else")), PDF_RESOURCE_FAILURES.processing);
  assert.equal(classifyPdfRuntimeError(new PdfResourceError(PDF_RESOURCE_FAILURES.outputTooLarge)), PDF_RESOURCE_FAILURES.outputTooLarge);
  assert.match(pdfResourceErrorMessage(new PdfResourceError(PDF_RESOURCE_FAILURES.pageLimit, { actual: 50, limit: 24 }), "zh", "scan.pdf"), /24 頁.*50 頁/);
  assert.match(pdfResourceErrorMessage(new PdfResourceError(PDF_RESOURCE_FAILURES.fileTooLarge, { limit: 90 * MB }), "en", "scan.pdf"), /scan\.pdf.*90 MB/);
  assert.match(pdfResourceErrorMessage(PDF_RESOURCE_FAILURES.encrypted, "en", "secret.pdf"), /PDF Unlock/);
});

test("JPEG headers are inspected before allocating a decoded bitmap", () => {
  const jpeg = new Uint8Array([
    0xff, 0xd8,
    0xff, 0xe0, 0x00, 0x04, 0x00, 0x00,
    0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x20, 0x00, 0x40,
    0x03, 0x01, 0x11, 0x00, 0x02, 0x11, 0x00, 0x03, 0x11, 0x00,
    0xff, 0xd9,
  ]);
  assert.deepEqual(parseJpegDimensions(jpeg), { width: 64, height: 32, pixels: 2048 });
  assert.equal(shouldDecodeJpeg(jpeg, 2048), true);
  assert.equal(shouldDecodeJpeg(jpeg, 2047), false);
  assert.equal(parseJpegDimensions(new Uint8Array([1, 2, 3, 4])), null);
  assert.equal(shouldDecodeJpeg(new Uint8Array([0xff, 0xd8]), 10 * MB), false);
});

test("PNG and WebP dimensions can be rejected before bitmap decoding", () => {
  const png = new Uint8Array(24);
  png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  png.set([0x00, 0x00, 0x10, 0x00], 16);
  png.set([0x00, 0x00, 0x08, 0x00], 20);
  assert.deepEqual(parseRasterDimensions(png, "image/png"), { width: 4096, height: 2048, pixels: 8_388_608 });

  const webp = new Uint8Array(30);
  webp.set(new TextEncoder().encode("RIFF"), 0);
  webp.set(new TextEncoder().encode("WEBP"), 8);
  webp.set(new TextEncoder().encode("VP8X"), 12);
  webp.set([0xff, 0x03, 0x00], 24); // 1024 pixels after +1
  webp.set([0xff, 0x01, 0x00], 27); // 512 pixels after +1
  assert.deepEqual(parseRasterDimensions(webp, "image/webp"), { width: 1024, height: 512, pixels: 524_288 });
  assert.equal(parseRasterDimensions(new Uint8Array([1, 2, 3]), "image/png"), null);
});
