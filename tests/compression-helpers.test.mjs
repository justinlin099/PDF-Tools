import test from "node:test";
import assert from "node:assert/strict";
import {
  getCompressionCopy,
  getImageCompressionPreset,
  selectCompressionResult,
} from "../app/compression-helpers.mjs";

test("image-only strengths map to progressively smaller JPEG settings", () => {
  const high = getImageCompressionPreset("high");
  const balanced = getImageCompressionPreset("balanced");
  const smaller = getImageCompressionPreset("smaller");
  assert.ok(high.quality > balanced.quality && balanced.quality > smaller.quality);
  assert.ok(high.maxDimension > balanced.maxDimension && balanced.maxDimension > smaller.maxDimension);
  assert.equal(getImageCompressionPreset("unknown").strength, "balanced");
});

test("compression result selects only a strictly smaller candidate", () => {
  assert.deepEqual(selectCompressionResult(1000, 600), {
    inputSize: 1000,
    candidateSize: 600,
    outputSize: 600,
    savedBytes: 400,
    savedPercent: 40,
    useCandidate: true,
    keptOriginal: false,
  });
  for (const candidateSize of [1000, 1200]) {
    const result = selectCompressionResult(1000, candidateSize);
    assert.equal(result.outputSize, 1000);
    assert.equal(result.savedBytes, 0);
    assert.equal(result.savedPercent, 0);
    assert.equal(result.useCandidate, false);
    assert.equal(result.keptOriginal, true);
  }
  assert.throws(() => selectCompressionResult(0, 10), /Invalid compression sizes/);
  assert.throws(() => selectCompressionResult(10, 0), /Invalid compression sizes/);
});

test("compression UI supports Traditional Chinese with an English fallback", () => {
  assert.equal(getCompressionCopy("zh").before, "壓縮前");
  assert.equal(getCompressionCopy("en").before, "Before");
  assert.deepEqual(getCompressionCopy("fr"), getCompressionCopy("en"));
});
