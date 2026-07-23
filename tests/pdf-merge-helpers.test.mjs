import test from "node:test";
import assert from "node:assert/strict";
import {
  MERGE_ISSUE_KINDS,
  assessMergeCandidate,
  classifyMergePdfError,
  combineMergeRotation,
  exceedsMergePageBudget,
  getMergeLimits,
  mergeIssueMessage,
  mergeThumbnailScale,
  moveMergePage,
  normalizeMergeRotation,
  removeMergePage,
  setMergePageRotation,
} from "../app/pdf-merge-helpers.mjs";

test("page ordering moves an item without mutating the original array", () => {
  const pages = [{ id: "a" }, { id: "b" }, { id: "c" }];
  assert.deepEqual(moveMergePage(pages, 2, 0).map(page => page.id), ["c", "a", "b"]);
  assert.deepEqual(pages.map(page => page.id), ["a", "b", "c"]);
  assert.deepEqual(moveMergePage(pages, -1, 2), pages);
});

test("rotation helpers normalize all supported visual rotations", () => {
  assert.equal(normalizeMergeRotation(-90), 270);
  assert.equal(normalizeMergeRotation(450), 90);
  assert.equal(combineMergeRotation(270, 180), 90);
  const pages = [{ id: "a", rotation: 0 }, { id: "b", rotation: 90 }];
  assert.equal(setMergePageRotation(pages, "a", 270)[0].rotation, 270);
  assert.equal(removeMergePage(pages, "a")[0].id, "b");
});

test("PDF failures distinguish encryption, corruption, and memory exhaustion", () => {
  assert.equal(classifyMergePdfError(new Error("PasswordException: No password given")), MERGE_ISSUE_KINDS.encrypted);
  assert.equal(classifyMergePdfError(new Error("Aborted(OOM)")), MERGE_ISSUE_KINDS.memory);
  assert.equal(classifyMergePdfError(new Error("Invalid PDF structure")), MERGE_ISSUE_KINDS.corrupt);
  assert.match(mergeIssueMessage(MERGE_ISSUE_KINDS.encrypted, "secret.pdf", "en"), /PDF Unlock/);
  assert.match(mergeIssueMessage(MERGE_ISSUE_KINDS.encrypted, "secret.pdf", "zh"), /PDF 解鎖/);
});

test("candidate and page guards adapt to device memory", () => {
  const low = getMergeLimits(2);
  const normal = getMergeLimits(4);
  assert.ok(low.maxInputBytes < normal.maxInputBytes);
  assert.equal(assessMergeCandidate({ name: "photo.jpg", type: "image/jpeg", size: 10 }, { fileCount: 0, inputBytes: 0 }, low), MERGE_ISSUE_KINDS.unsupported);
  assert.equal(assessMergeCandidate({ name: "huge.pdf", type: "application/pdf", size: low.maxFileBytes + 1 }, { fileCount: 0, inputBytes: 0 }, low), MERGE_ISSUE_KINDS.fileTooLarge);
  assert.equal(assessMergeCandidate({ name: "next.pdf", type: "application/pdf", size: 10 }, { fileCount: low.maxFiles, inputBytes: 0 }, low), MERGE_ISSUE_KINDS.fileLimit);
  assert.equal(exceedsMergePageBudget(low.maxPages - 1, 2, low), true);
  assert.equal(exceedsMergePageBudget(low.maxPages - 1, 1, low), false);
});

test("thumbnail scaling stays within both pixel and edge budgets", () => {
  const limits = getMergeLimits(2);
  const scale = mergeThumbnailScale(4000, 3000, limits);
  assert.ok(4000 * scale <= limits.thumbnailEdge + 0.001);
  assert.ok(4000 * 3000 * scale * scale <= limits.thumbnailPixels + 0.001);
  assert.throws(() => mergeThumbnailScale(0, 20, limits), /Invalid thumbnail dimensions/);
});
