export function normalizePdfText(value) {
  return String(value ?? "").normalize("NFKC").replace(/\s+/g, " ").trim();
}

export function textSimilarity(left, right) {
  const a = normalizePdfText(left);
  const b = normalizePdfText(right);
  if (a === b) return 1;
  if (!a || !b) return 0;
  const aTokens = new Set(a.toLocaleLowerCase().split(" ").filter(Boolean));
  const bTokens = new Set(b.toLocaleLowerCase().split(" ").filter(Boolean));
  const union = new Set([...aTokens, ...bTokens]);
  let overlap = 0;
  for (const token of aTokens) if (bTokens.has(token)) overlap++;
  return union.size ? overlap / union.size : 0;
}

export function classifyPageDifference(textScore, visualRatio, missing = false) {
  if (missing) return "missing";
  if (textScore >= 0.999 && visualRatio < 0.002) return "same";
  if (textScore < 0.999 && visualRatio < 0.01) return "text";
  if (textScore >= 0.999) return "visual";
  return "both";
}

export function pixelDifferenceRatio(left, right, threshold = 54) {
  const width = Math.min(Number(left?.width) || 0, Number(right?.width) || 0);
  const height = Math.min(Number(left?.height) || 0, Number(right?.height) || 0);
  const leftData = left?.data;
  const rightData = right?.data;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1
    || !leftData || !rightData || leftData.length < Number(left.width) * Number(left.height) * 4 || rightData.length < Number(right.width) * Number(right.height) * 4) {
    throw new Error("Invalid pixel buffers");
  }
  const safeThreshold = Number.isFinite(Number(threshold)) ? Math.max(0, Number(threshold)) : 54;
  let changed = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const leftOffset = (y * left.width + x) * 4;
    const rightOffset = (y * right.width + x) * 4;
    const delta = Math.abs(leftData[leftOffset] - rightData[rightOffset])
      + Math.abs(leftData[leftOffset + 1] - rightData[rightOffset + 1])
      + Math.abs(leftData[leftOffset + 2] - rightData[rightOffset + 2]);
    if (delta > safeThreshold) changed += 1;
  }
  const pixels = width * height;
  return { ratio: changed / pixels, changed, pixels, width, height };
}
