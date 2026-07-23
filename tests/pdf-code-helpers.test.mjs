import test from "node:test";
import assert from "node:assert/strict";
import { calculateEanCheckDigit, encodeBarcode } from "../app/pdf-code-helpers.mjs";

test("calculates and validates retail barcode check digits", () => {
  assert.equal(calculateEanCheckDigit("400638133393"), "1");
  assert.equal(encodeBarcode("EAN13", "400638133393").displayValue, "4006381333931");
  assert.throws(() => encodeBarcode("EAN13", "4006381333932"), /invalid-check-digit/);
});

test("encodes UPC-A and printable Code 128 values", () => {
  assert.equal(encodeBarcode("UPCA", "03600029145").displayValue, "036000291452");
  assert.ok(encodeBarcode("CODE128", "ORDER-42").modules.length > 50);
  assert.throws(() => encodeBarcode("CODE128", "中文字"), /invalid-code128/);
});
