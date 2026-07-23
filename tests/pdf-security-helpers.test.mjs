import test from "node:test";
import assert from "node:assert/strict";
import {
  PDF_SECURITY_FAILURES,
  PDF_SECURITY_ISSUES,
  buildProtectQpdfArgs,
  buildUnlockQpdfArgs,
  classifyPdfSecurityError,
  getQpdfAssetUrls,
  pdfSecurityErrorMessage,
  securityPasswordIssue,
} from "../app/pdf-security-helpers.mjs";

test("protect args use AES-256 with distinct open and owner passwords", () => {
  const args = buildProtectQpdfArgs({ openPassword: "open-secret", ownerPassword: "owner-secret" });
  assert.deepEqual(args.slice(0, 4), ["--encrypt", "open-secret", "owner-secret", "256"]);
  assert.deepEqual(args.slice(-3), ["--", "input.pdf", "protected.pdf"]);
  assert.equal(args.includes("--print=full"), true);
  assert.equal(args.includes("--modify=all"), true);
  assert.equal(args.includes("--extract=y"), true);
});

test("protect permissions and generated owner fallback map to qpdf flags", () => {
  const args = buildProtectQpdfArgs({
    openPassword: "open",
    fallbackOwnerPassword: "generated-owner",
    allowPrint: false,
    allowCopy: false,
    allowModify: false,
  });
  assert.deepEqual(args.slice(0, 4), ["--encrypt", "open", "generated-owner", "256"]);
  assert.equal(args.includes("--print=none"), true);
  assert.equal(args.includes("--modify=none"), true);
  assert.equal(args.includes("--extract=n"), true);
  assert.throws(() => buildProtectQpdfArgs({ openPassword: "open" }), /Owner password is required/);
});

test("unlock args pass the current password before decrypt", () => {
  assert.deepEqual(buildUnlockQpdfArgs({ password: "current" }), ["--password=current", "--decrypt", "--", "input.pdf", "unlocked.pdf"]);
});

test("security password validation rejects empty and mismatched values", () => {
  assert.equal(securityPasswordIssue("protect", "", ""), PDF_SECURITY_ISSUES.passwordRequired);
  assert.equal(securityPasswordIssue("unlock", "", ""), PDF_SECURITY_ISSUES.passwordRequired);
  assert.equal(securityPasswordIssue("protect", "one", "two"), PDF_SECURITY_ISSUES.passwordMismatch);
  assert.equal(securityPasswordIssue("protect", "same", "same"), null);
  assert.equal(securityPasswordIssue("unlock", "current"), null);
});

test("qpdf worker assets stay on the page origin and respect a static base path", () => {
  assert.deepEqual(getQpdfAssetUrls("https://pdf.justinl.in/tools/page", "/repo/"), {
    workerUrl: "https://pdf.justinl.in/repo/qpdf/worker.js",
    qpdfJsUrl: "https://pdf.justinl.in/repo/qpdf/qpdf.js",
    wasmUrl: "https://pdf.justinl.in/repo/qpdf/qpdf.wasm",
  });
  assert.equal(getQpdfAssetUrls("http://localhost:3001", "").workerUrl, "http://localhost:3001/qpdf/worker.js");
  assert.throws(() => getQpdfAssetUrls("file:///site/index.html"), /HTTP origin/);
});

test("security runtime failures are classified without exposing qpdf internals", () => {
  assert.equal(classifyPdfSecurityError(new Error("Aborted(OOM)"), "protect"), PDF_SECURITY_FAILURES.memory);
  assert.equal(classifyPdfSecurityError(new Error("Failed to execute importScripts for qpdf.js"), "protect"), PDF_SECURITY_FAILURES.workerLoad);
  assert.equal(classifyPdfSecurityError(new Error("invalid password"), "unlock"), PDF_SECURITY_FAILURES.wrongPassword);
  assert.equal(classifyPdfSecurityError(new Error("Input document is encrypted"), "protect"), PDF_SECURITY_FAILURES.encryptedInput);
  assert.equal(classifyPdfSecurityError(new Error("invalid PDF header"), "protect"), PDF_SECURITY_FAILURES.invalidPdf);
  assert.match(pdfSecurityErrorMessage(PDF_SECURITY_FAILURES.wrongPassword, "unlock", "zh"), /密碼/);
  assert.match(pdfSecurityErrorMessage(PDF_SECURITY_FAILURES.workerLoad, "protect", "fr"), /engine could not load/);
});
