import test from "node:test";
import assert from "node:assert/strict";
import { normalizeRotation, outputName, parsePageSelection, textItemsToString } from "../app/pdf-extra-helpers.mjs";

test("parsePageSelection supports all, ranges, deduplication, and input order", () => {
  assert.deepEqual(parsePageSelection("all", 3), [0, 1, 2]);
  assert.deepEqual(parsePageSelection("3, 1-2, 2", 4), [2, 0, 1]);
});

test("parsePageSelection rejects malformed and out-of-range values", () => {
  assert.throws(() => parsePageSelection("0", 2));
  assert.throws(() => parsePageSelection("3", 2));
  assert.throws(() => parsePageSelection("2-1", 2));
  assert.throws(() => parsePageSelection("1;2", 2));
});

test("normalizeRotation keeps page rotations on quarter turns", () => {
  assert.equal(normalizeRotation(270, 90), 0);
  assert.equal(normalizeRotation(0, -90), 270);
});

test("outputName sanitizes names and textItemsToString respects line endings", () => {
  assert.equal(outputName("my report.pdf", "rotated"), "my-report-rotated.pdf");
  assert.equal(textItemsToString([{ str: "Hello", hasEOL: false }, { str: "world", hasEOL: true }, { str: "Next", hasEOL: false }]), "Hello world\nNext");
});
