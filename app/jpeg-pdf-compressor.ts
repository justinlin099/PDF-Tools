import { JpegEmbedder, PDFName, PDFRawStream, type PDFRef } from "pdf-lib";
import { PDFDocument } from "pdf-lib";
import { PDF_RESOURCE_FAILURES, classifyPdfRuntimeError, shouldDecodeJpeg } from "./pdf-resource-helpers.mjs";

type BitmapSource = ImageBitmap | HTMLImageElement;

const releaseCanvas = (canvas: HTMLCanvasElement) => {
  canvas.width = 1;
  canvas.height = 1;
};

async function loadJpeg(bytes: Uint8Array): Promise<{ source: BitmapSource; width: number; height: number; release: () => void }> {
  const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], { type: "image/jpeg" });
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(blob);
    return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
  }

  const url = URL.createObjectURL(blob);
  const image = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("JPEG decode failed"));
      image.src = url;
    });
    return { source: image, width: image.naturalWidth, height: image.naturalHeight, release: () => URL.revokeObjectURL(url) };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

function isPlainJpegImage(stream: PDFRawStream) {
  const subtype = stream.dict.get(PDFName.of("Subtype"));
  const filter = stream.dict.get(PDFName.of("Filter"));
  const colorSpace = stream.dict.get(PDFName.of("ColorSpace"));
  return subtype instanceof PDFName
    && subtype.decodeText() === "Image"
    && filter instanceof PDFName
    && filter.decodeText() === "DCTDecode"
    && !(colorSpace instanceof PDFName && colorSpace.decodeText() === "DeviceCMYK")
    && !stream.dict.has(PDFName.of("SMask"))
    && !stream.dict.has(PDFName.of("Mask"))
    && !stream.dict.has(PDFName.of("Decode"));
}

async function encodeJpeg(source: BitmapSource, width: number, height: number, quality: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  try {
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Canvas is unavailable");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, width, height);
    context.drawImage(source, 0, 0, width, height);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("JPEG encode failed")), "image/jpeg", quality));
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    releaseCanvas(canvas);
  }
}

export async function recompressEmbeddedJpegs(input: Uint8Array, options: { quality?: number; maxDimension?: number; minBytes?: number; maxDecodePixels?: number; maxImageBytes?: number } = {}) {
  const quality = options.quality ?? .68;
  const maxDimension = options.maxDimension ?? 3200;
  const minBytes = options.minBytes ?? 64 * 1024;
  const maxDecodePixels = options.maxDecodePixels ?? 28_000_000;
  const maxImageBytes = options.maxImageBytes ?? 48 * 1048576;
  const document = await PDFDocument.load(input);
  let changed = 0;

  for (const [ref, object] of document.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream) || !isPlainJpegImage(object)) continue;
    const original = object.getContents();
    if (original.byteLength < minBytes || original.byteLength > maxImageBytes || !shouldDecodeJpeg(original, maxDecodePixels)) continue;

    let decoded: Awaited<ReturnType<typeof loadJpeg>> | undefined;
    try {
      decoded = await loadJpeg(original);
      const scale = Math.min(1, maxDimension / decoded.width, maxDimension / decoded.height, Math.sqrt(maxDecodePixels / (decoded.width * decoded.height)));
      const width = Math.max(1, Math.round(decoded.width * scale));
      const height = Math.max(1, Math.round(decoded.height * scale));
      const compressed = await encodeJpeg(decoded.source, width, height, quality);
      if (compressed.byteLength >= original.byteLength * .97) continue;
      const embedder = await JpegEmbedder.for(compressed);
      await embedder.embedIntoContext(document.context, ref as PDFRef);
      changed++;
    } catch (error) {
      if (classifyPdfRuntimeError(error) === PDF_RESOURCE_FAILURES.memory) throw error;
      console.warn("Skipped an unsupported embedded JPEG", error);
    } finally {
      decoded?.release();
    }
    await new Promise<void>(resolve => setTimeout(resolve, 0));
  }

  if (!changed) return { bytes: input, changed };
  return { bytes: await document.save({ useObjectStreams: true }), changed };
}
