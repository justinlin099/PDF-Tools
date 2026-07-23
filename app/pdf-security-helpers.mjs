export const PDF_SECURITY_ISSUES = Object.freeze({
  passwordRequired: "password-required",
  passwordMismatch: "password-mismatch",
});

export const PDF_SECURITY_FAILURES = Object.freeze({
  memory: "memory",
  wrongPassword: "wrong-password",
  encryptedInput: "encrypted-input",
  invalidPdf: "invalid-pdf",
  workerLoad: "worker-load",
  processing: "processing",
});

export function securityPasswordIssue(mode, password, confirmPassword = "") {
  if (mode !== "protect" && mode !== "unlock") throw new Error("Invalid PDF security mode");
  if (typeof password !== "string" || password.length === 0) return PDF_SECURITY_ISSUES.passwordRequired;
  if (mode === "protect" && password !== confirmPassword) return PDF_SECURITY_ISSUES.passwordMismatch;
  return null;
}

export function buildProtectQpdfArgs({
  openPassword,
  ownerPassword = "",
  fallbackOwnerPassword = "",
  allowPrint = true,
  allowCopy = true,
  allowModify = true,
  inputName = "input.pdf",
  outputName = "protected.pdf",
}) {
  if (typeof openPassword !== "string" || openPassword.length === 0) throw new Error("Open password is required");
  const owner = ownerPassword || fallbackOwnerPassword;
  if (typeof owner !== "string" || owner.length === 0) throw new Error("Owner password is required");
  return [
    "--encrypt",
    openPassword,
    owner,
    "256",
    `--print=${allowPrint ? "full" : "none"}`,
    `--modify=${allowModify ? "all" : "none"}`,
    `--extract=${allowCopy ? "y" : "n"}`,
    "--",
    inputName,
    outputName,
  ];
}

export function buildUnlockQpdfArgs({ password, inputName = "input.pdf", outputName = "unlocked.pdf" }) {
  if (typeof password !== "string" || password.length === 0) throw new Error("Current password is required");
  return [`--password=${password}`, "--decrypt", "--", inputName, outputName];
}

export function normalizeQpdfBasePath(basePath = "") {
  const text = String(basePath).trim();
  if (!text || text === "/") return "";
  if (/[?#]/.test(text)) throw new Error("Invalid qpdf base path");
  return `/${text.replace(/^\/+|\/+$/g, "")}`;
}

export function getQpdfAssetUrls(origin, basePath = "") {
  const base = new URL(String(origin));
  if (base.protocol !== "http:" && base.protocol !== "https:") throw new Error("qpdf assets require an HTTP origin");
  const prefix = normalizeQpdfBasePath(basePath);
  const asset = fileName => new URL(`${prefix}/qpdf/${fileName}`, base.origin).href;
  return Object.freeze({
    workerUrl: asset("worker.js"),
    qpdfJsUrl: asset("qpdf.js"),
    wasmUrl: asset("qpdf.wasm"),
  });
}

export function classifyPdfSecurityError(error, mode) {
  const detail = error instanceof Error ? `${error.name} ${error.message}` : String(error ?? "");
  if (/\bOOM\b|out of memory|aborted\(oom\)|allocation failed|array buffer allocation|invalid typed array length/i.test(detail)) return PDF_SECURITY_FAILURES.memory;
  if (/importScripts|worker.*(?:load|failed)|failed to fetch|qpdf\.wasm|qpdf\.js|networkerror/i.test(detail)) return PDF_SECURITY_FAILURES.workerLoad;
  if (mode === "unlock" && /invalid password|incorrect password|bad password|password.*(?:wrong|incorrect)|password required/i.test(detail)) return PDF_SECURITY_FAILURES.wrongPassword;
  if (mode === "protect" && /encrypted|encryption|passwordexception/i.test(detail)) return PDF_SECURITY_FAILURES.encryptedInput;
  if (/invalid pdf|pdf header|xref|damaged|corrupt|unexpected eof|not a pdf/i.test(detail)) return PDF_SECURITY_FAILURES.invalidPdf;
  return PDF_SECURITY_FAILURES.processing;
}

export function pdfSecurityErrorMessage(failure, mode, locale) {
  const zh = locale === "zh";
  if (failure === PDF_SECURITY_FAILURES.memory) return zh ? "這份 PDF 超過瀏覽器加解密的可用記憶體，請關閉其他分頁或改用記憶體較大的裝置。" : "This PDF exceeds the browser's available memory for encryption. Close other tabs or use a device with more memory.";
  if (failure === PDF_SECURITY_FAILURES.workerLoad) return zh ? "無法載入本機 PDF 安全處理元件。請重新整理頁面後再試一次。" : "The local PDF security engine could not load. Refresh the page and try again.";
  if (failure === PDF_SECURITY_FAILURES.wrongPassword) return zh ? "無法解鎖 PDF，請確認目前密碼是否正確。" : "Could not unlock the PDF. Check that the current password is correct.";
  if (failure === PDF_SECURITY_FAILURES.encryptedInput) return zh ? "原始 PDF 已加密。請先使用 PDF 解鎖，再替解鎖後的檔案設定新密碼。" : "The source PDF is already encrypted. Unlock it first, then protect the unlocked copy.";
  if (failure === PDF_SECURITY_FAILURES.invalidPdf) return zh ? "這份 PDF 已損毀、內容不完整或格式無效。" : "This PDF is damaged, incomplete, or invalid.";
  return zh
    ? mode === "unlock" ? "無法解鎖 PDF，請確認密碼與檔案格式。" : "無法保護這份 PDF，請確認原檔未加密且格式有效。"
    : mode === "unlock" ? "Could not unlock the PDF. Check the password and file format." : "Could not protect this PDF. Make sure the source file is valid and unencrypted.";
}
