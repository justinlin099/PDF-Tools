import { pdfMessage } from "./pdf-specialized-locales.mjs";

const MB = 1048576;

export const MERGE_ISSUE_KINDS = Object.freeze({
  encrypted: "encrypted",
  corrupt: "corrupt",
  memory: "memory",
  unsupported: "unsupported",
  fileTooLarge: "file-too-large",
  totalTooLarge: "total-too-large",
  fileLimit: "file-limit",
  pageLimit: "page-limit",
});

export function getMergeLimits(deviceMemory = 4) {
  const memory = Number.isFinite(Number(deviceMemory)) && Number(deviceMemory) > 0 ? Number(deviceMemory) : 4;
  if (memory <= 2) return { maxFiles: 20, maxFileBytes: 70 * MB, maxInputBytes: 90 * MB, maxOutputBytes: 120 * MB, maxPages: 120, thumbnailPixels: 90_000, thumbnailEdge: 180 };
  if (memory <= 4) return { maxFiles: 36, maxFileBytes: 140 * MB, maxInputBytes: 180 * MB, maxOutputBytes: 240 * MB, maxPages: 260, thumbnailPixels: 130_000, thumbnailEdge: 210 };
  return { maxFiles: 60, maxFileBytes: 240 * MB, maxInputBytes: 320 * MB, maxOutputBytes: 400 * MB, maxPages: 450, thumbnailPixels: 180_000, thumbnailEdge: 240 };
}

export function normalizeMergeRotation(value) {
  const normalized = ((Number(value) % 360) + 360) % 360;
  return [0, 90, 180, 270].includes(normalized) ? normalized : Math.round(normalized / 90) * 90 % 360;
}

export function combineMergeRotation(base, adjustment) {
  return normalizeMergeRotation(Number(base) + normalizeMergeRotation(adjustment));
}

export function moveMergePage(items, from, to) {
  if (!Array.isArray(items)) return [];
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= items.length || to >= items.length || from === to) return [...items];
  const result = [...items];
  const [moved] = result.splice(from, 1);
  result.splice(to, 0, moved);
  return result;
}

export function setMergePageRotation(items, id, rotation) {
  const nextRotation = normalizeMergeRotation(rotation);
  return (Array.isArray(items) ? items : []).map(item => item?.id === id ? { ...item, rotation: nextRotation } : item);
}

export function removeMergePage(items, id) {
  return (Array.isArray(items) ? items : []).filter(item => item?.id !== id);
}

export function classifyMergePdfError(error) {
  const detail = error instanceof Error ? `${error.name} ${error.message}` : String(error ?? "");
  if (/passwordexception|password|encrypted|encryption/i.test(detail)) return MERGE_ISSUE_KINDS.encrypted;
  if (/\bOOM\b|out of memory|aborted\(oom\)|allocation failed|array buffer allocation|invalid typed array length/i.test(detail)) return MERGE_ISSUE_KINDS.memory;
  return MERGE_ISSUE_KINDS.corrupt;
}

export function assessMergeCandidate(file, current, limits) {
  const name = String(file?.name ?? "");
  const type = String(file?.type ?? "").toLowerCase();
  const size = Math.max(0, Number(file?.size) || 0);
  if (!/\.pdf$/i.test(name) && type !== "application/pdf") return MERGE_ISSUE_KINDS.unsupported;
  if (Number(current?.fileCount) >= Number(limits?.maxFiles)) return MERGE_ISSUE_KINDS.fileLimit;
  if (size > Number(limits?.maxFileBytes)) return MERGE_ISSUE_KINDS.fileTooLarge;
  if (Number(current?.inputBytes || 0) + size > Number(limits?.maxInputBytes)) return MERGE_ISSUE_KINDS.totalTooLarge;
  return null;
}

export function exceedsMergePageBudget(currentPages, addedPages, limits) {
  return !Number.isInteger(addedPages) || addedPages < 1 || Number(currentPages || 0) + addedPages > Number(limits?.maxPages);
}

export function mergeThumbnailScale(width, height, limits) {
  if (![width, height].every(Number.isFinite) || width <= 0 || height <= 0) throw new Error("Invalid thumbnail dimensions");
  const maxPixels = Math.max(1, Number(limits?.thumbnailPixels) || 130_000);
  const maxEdge = Math.max(1, Number(limits?.thumbnailEdge) || 210);
  return Math.min(1, Math.sqrt(maxPixels / (width * height)), maxEdge / Math.max(width, height));
}

export function mergeIssueMessage(kind, fileName, locale, limits = getMergeLimits()) {
  const mb = value => `${Math.round(Number(value) / MB)} MB`;
  const values = { name: fileName, limit: "" };
  if (kind === MERGE_ISSUE_KINDS.encrypted) return pdfMessage(locale, "issueEncrypted", values);
  if (kind === MERGE_ISSUE_KINDS.memory) return pdfMessage(locale, "issueMemory", values);
  if (kind === MERGE_ISSUE_KINDS.unsupported) return pdfMessage(locale, "issueUnsupported", values);
  if (kind === MERGE_ISSUE_KINDS.fileTooLarge) return pdfMessage(locale, "issueFileTooLarge", { ...values, limit: mb(limits.maxFileBytes) });
  if (kind === MERGE_ISSUE_KINDS.totalTooLarge) return pdfMessage(locale, "issueTotalTooLarge", { ...values, limit: mb(limits.maxInputBytes) });
  if (kind === MERGE_ISSUE_KINDS.fileLimit) return pdfMessage(locale, "issueFileLimit", { ...values, limit: limits.maxFiles });
  if (kind === MERGE_ISSUE_KINDS.pageLimit) return pdfMessage(locale, "issuePageLimit", { ...values, limit: limits.maxPages });
  return pdfMessage(locale, "issueCorrupt", values);
}
