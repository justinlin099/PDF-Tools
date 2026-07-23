import test from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import {
  assertInputBudget,
  FileProcessingError,
  getMemoryProfile,
  imageLoadMessage,
  imagePageSize,
  isEncryptedPdfError,
  isMemoryError,
  loadPdfFile,
  mergePdfFiles,
  parseSplitGroups,
  pdfLoadMessage,
  qpdfCompressionArgs,
  safeScale,
  shouldUseCompressedOutput,
} from "../app/processing-helpers.mjs";

const asFile = (name, bytes) => ({
  name,
  size: bytes.byteLength,
  async arrayBuffer() { return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength); },
});

async function makePdf(pageSizes) {
  const pdf = await PDFDocument.create();
  pageSizes.forEach(size => pdf.addPage(size));
  return pdf.save();
}

test("memory profiles scale limits for low, normal, and high-memory devices", () => {
  assert.deepEqual(getMemoryProfile(2), { maxCanvasPixels: 5_000_000, maxInputBytes: 180 * 1048576, zipBatchBytes: 40 * 1048576 });
  assert.equal(getMemoryProfile(4).maxCanvasPixels, 10_000_000);
  assert.equal(getMemoryProfile(8).maxCanvasPixels, 18_000_000);
  assert.equal(getMemoryProfile(undefined).maxInputBytes, 400 * 1048576);
});

test("input budget accepts the limit and rejects larger batches with a user-facing message", () => {
  assert.doesNotThrow(() => assertInputBudget([{ size: 180 * 1048576 }], "zh", 2));
  assert.throws(() => assertInputBudget([{ size: 181 * 1048576 }], "zh", 2), /USER:.*181\.0 MB.*180\.0 MB/);
  assert.throws(() => assertInputBudget([{ size: 401 * 1048576 }], "en", 4), /Process them in batches/);
});

test("safe render scaling respects pixel and browser dimension limits", () => {
  assert.equal(safeScale(1000, 1000, 1.6, 10_000_000), 1.6);
  assert.ok(safeScale(10000, 10000, 2.4, 10_000_000) <= Math.sqrt(0.1));
  assert.ok(safeScale(20000, 100, 2, 18_000_000) <= 8192 / 20000);
  assert.ok(safeScale(100000, 100000, 2, 5_000_000) <= Math.sqrt(0.0005));
  assert.throws(() => safeScale(0, 100, 1, 10_000_000), /Invalid render dimensions/);
  assert.throws(() => safeScale(Infinity, 100, 1, 10_000_000), /Invalid render dimensions/);
});

test("image PDF page sizing preserves aspect ratio and caps extreme dimensions", () => {
  assert.deepEqual(imagePageSize(1200, 800), { width: 1200, height: 800 });
  const tall = imagePageSize(1000, 30000);
  assert.equal(tall.height, 14400);
  assert.equal(tall.width / tall.height, 1 / 30);
  assert.throws(() => imagePageSize(-1, 500), /Invalid image dimensions/);
});

test("compression never replaces a smaller source with a larger result", () => {
  assert.equal(shouldUseCompressedOutput(999, 1000), true);
  assert.equal(shouldUseCompressedOutput(1000, 1000), false);
  assert.equal(shouldUseCompressedOutput(1200, 1000), false);
  assert.throws(() => shouldUseCompressedOutput(-1, 1000), /Invalid compression sizes/);
  assert.throws(() => shouldUseCompressedOutput(100, 0), /Invalid compression sizes/);
});

test("lossless qpdf cleanup never flattens annotations or page contents", () => {
  const args = qpdfCompressionArgs();
  assert.equal(args.includes("--flatten-annotations=all"), false);
  assert.equal(args.includes("--coalesce-contents"), false);
  assert.deepEqual(args.slice(-3), ["--", "input.pdf", "compressed.pdf"]);
});

test("memory and encrypted PDF errors are classified without leaking technical details", () => {
  assert.equal(isMemoryError(new Error("Aborted(OOM)")), true);
  assert.equal(isMemoryError(new RangeError("Invalid typed array length")), true);
  assert.equal(isMemoryError(new Error("bad password")), false);
  assert.equal(isEncryptedPdfError(new Error("Input document to PDFDocument.load is encrypted")), true);
  assert.equal(isEncryptedPdfError(Object.assign(new Error("No password given"), { name: "PasswordException" })), true);
  assert.equal(isEncryptedPdfError(new Error("Invalid PDF header")), false);
});

test("PDF and image errors identify the exact file in both locales", () => {
  assert.match(pdfLoadMessage("secret.pdf", "zh", new Error("encrypted")), /secret\.pdf.*PDF 解鎖/);
  assert.match(pdfLoadMessage("broken.pdf", "zh", new Error("Invalid PDF")), /broken\.pdf.*損毀/);
  assert.match(pdfLoadMessage("secret.pdf", "en", new Error("password required")), /secret\.pdf.*PDF Unlock/);
  assert.match(imageLoadMessage("wrong.png", "zh"), /wrong\.png.*無法讀取/);
});

test("valid PDFs load while zero-page and corrupt PDFs fail safely with the filename", async () => {
  const valid = asFile("valid.pdf", await makePdf([[300, 500], [600, 800]]));
  assert.equal((await loadPdfFile(PDFDocument, valid, "zh")).getPageCount(), 2);

  const empty = asFile("empty.pdf", new Uint8Array());
  const zeroPageLoader = { async load() { return { getPageCount() { return 0; } }; } };
  await assert.rejects(loadPdfFile(zeroPageLoader, empty, "en"), /USER:.*empty\.pdf.*damaged/);

  const corrupt = asFile("corrupt.pdf", new TextEncoder().encode("not a pdf"));
  await assert.rejects(loadPdfFile(PDFDocument, corrupt, "zh"), error => error instanceof FileProcessingError && error.file === corrupt && /corrupt\.pdf.*損毀/.test(error.reason));
});

test("merge preserves file order and page dimensions", async () => {
  const first = asFile("first.pdf", await makePdf([[100, 200], [300, 400]]));
  const second = asFile("second.pdf", await makePdf([[500, 600]]));
  let yields = 0;
  const merged = await mergePdfFiles(PDFDocument, [first, second], "en", async () => { yields += 1; });
  const output = await PDFDocument.load(merged);
  assert.equal(output.getPageCount(), 3);
  assert.deepEqual(output.getPages().map(page => page.getSize()), [{ width: 100, height: 200 }, { width: 300, height: 400 }, { width: 500, height: 600 }]);
  assert.equal(yields, 2);
});

test("merge stops on a corrupt member and reports that member instead of crashing", async () => {
  const good = asFile("good.pdf", await makePdf([[100, 100]]));
  const bad = asFile("invoice-broken.pdf", new Uint8Array([1, 2, 3, 4]));
  await assert.rejects(mergePdfFiles(PDFDocument, [good, bad], "en"), /USER:.*invoice-broken\.pdf.*damaged/);
});

test("split grouping covers every page, fixed batches, and explicit ranges", () => {
  assert.deepEqual(parseSplitGroups("each", "", 2, 3, "zh"), [[0], [1], [2]]);
  assert.deepEqual(parseSplitGroups("every", "", 2, 5, "zh"), [[0, 1], [2, 3], [4]]);
  assert.deepEqual(parseSplitGroups("ranges", "1-3, 5, 8-10", 2, 10, "en"), [[0, 1, 2], [4], [7, 8, 9]]);
  assert.deepEqual(parseSplitGroups("extract", "1-3, 5, 2", 2, 10, "en"), [[0, 1, 2, 4]]);
});

test("split grouping rejects empty, reversed, decimal, out-of-range, and zero-size inputs", () => {
  for (const ranges of ["", "3-1", "1.5", "0", "1-6", "1,,2", "x"]) {
    assert.throws(() => parseSplitGroups("ranges", ranges, 2, 5, "zh"), /USER:/, ranges);
  }
  assert.throws(() => parseSplitGroups("every", "", 0, 5, "en"), /USER:/);
  assert.throws(() => parseSplitGroups("every", "", Number.NaN, 5, "en"), /USER:/);
  assert.throws(() => parseSplitGroups("each", "", 2, 0, "en"), /USER:/);
});
