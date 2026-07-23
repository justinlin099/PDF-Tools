export const IMAGE_COMPRESSION_STRENGTHS = Object.freeze(["high", "balanced", "smaller"]);

const IMAGE_COMPRESSION_PRESETS = Object.freeze({
  high: Object.freeze({ quality: 0.82, maxDimension: 4096, minBytes: 64 * 1024 }),
  balanced: Object.freeze({ quality: 0.68, maxDimension: 3000, minBytes: 48 * 1024 }),
  smaller: Object.freeze({ quality: 0.5, maxDimension: 2048, minBytes: 32 * 1024 }),
});

const COMPRESSION_COPY = Object.freeze({
  zh: Object.freeze({
    imageStrength: "圖片壓縮強度",
    imageHigh: "高畫質",
    imageHighHint: "保留較多圖片細節，適合簡報與含有大量照片的 PDF。",
    imageBalanced: "平衡",
    imageBalancedHint: "兼顧清晰度與檔案大小，建議優先使用。",
    imageSmaller: "較小檔案",
    imageSmallerHint: "降低大型圖片尺寸與品質，文字與向量仍維持原樣。",
    resultTitle: "壓縮結果",
    before: "壓縮前",
    after: "壓縮後",
    saved: "節省空間",
    keptOriginal: "候選檔與原檔相同或更大，因此已保留並下載原始 PDF。",
    usedCandidate: "已下載較小的壓縮版本。",
  }),
  en: Object.freeze({
    imageStrength: "Image compression strength",
    imageHigh: "High quality",
    imageHighHint: "Keeps more image detail for presentations and photo-heavy documents.",
    imageBalanced: "Balanced",
    imageBalancedHint: "Balances clarity and file size; recommended for most PDFs.",
    imageSmaller: "Smaller file",
    imageSmallerHint: "Reduces large image dimensions and quality while leaving text and vectors intact.",
    resultTitle: "Compression result",
    before: "Before",
    after: "After",
    saved: "Space saved",
    keptOriginal: "The candidate was the same size or larger, so the original PDF was kept and downloaded.",
    usedCandidate: "The smaller compressed version was downloaded.",
  }),
});

export function getCompressionCopy(locale) {
  return locale === "zh" ? COMPRESSION_COPY.zh : COMPRESSION_COPY.en;
}

export function getImageCompressionPreset(strength) {
  const normalized = IMAGE_COMPRESSION_STRENGTHS.includes(strength) ? strength : "balanced";
  return { strength: normalized, ...IMAGE_COMPRESSION_PRESETS[normalized] };
}

export function selectCompressionResult(inputSize, candidateSize) {
  if (![inputSize, candidateSize].every(Number.isFinite) || inputSize <= 0 || candidateSize <= 0) {
    throw new Error("Invalid compression sizes");
  }
  const useCandidate = candidateSize < inputSize;
  const outputSize = useCandidate ? candidateSize : inputSize;
  const savedBytes = inputSize - outputSize;
  const savedPercent = savedBytes / inputSize * 100;
  return {
    inputSize,
    candidateSize,
    outputSize,
    savedBytes,
    savedPercent,
    useCandidate,
    keptOriginal: !useCandidate,
  };
}
