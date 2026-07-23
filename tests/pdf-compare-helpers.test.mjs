import test from "node:test";
import assert from "node:assert/strict";
import { classifyPageDifference, normalizePdfText, pixelDifferenceRatio, textSimilarity } from "../app/pdf-compare-helpers.mjs";

test("normalizes PDF whitespace and compatibility characters", () => {
  assert.equal(normalizePdfText("Ａ  B\n C"), "A B C");
});

test("reports exact and partial text similarity", () => {
  assert.equal(textSimilarity("Hello world", "Hello  world"), 1);
  assert.equal(textSimilarity("alpha beta", "alpha gamma"), 1 / 3);
  assert.equal(textSimilarity("", "content"), 0);
});

test("classifies combined text and visual differences", () => {
  assert.equal(classifyPageDifference(1, 0.001), "same");
  assert.equal(classifyPageDifference(0.5, 0.005), "text");
  assert.equal(classifyPageDifference(1, 0.02), "visual");
  assert.equal(classifyPageDifference(0.5, 0.02), "both");
  assert.equal(classifyPageDifference(1, 0, true), "missing");
});

test("pixel comparison uses each image stride and safely crops unequal dimensions", () => {
  const left = { width: 3, height: 1, data: new Uint8ClampedArray([
    255, 255, 255, 255, 10, 10, 10, 255, 255, 255, 255, 255,
  ]) };
  const right = { width: 2, height: 1, data: new Uint8ClampedArray([
    255, 255, 255, 255, 250, 250, 250, 255,
  ]) };
  assert.deepEqual(pixelDifferenceRatio(left, right), { ratio: .5, changed: 1, pixels: 2, width: 2, height: 1 });
  assert.throws(() => pixelDifferenceRatio({ width: 2, height: 2, data: new Uint8Array(4) }, right), /Invalid pixel buffers/);
});
