import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  pdfMessage,
  specializedPdfLocales,
  specializedPdfMessageKeys,
  specializedPdfMessages,
} from "../app/pdf-specialized-locales.mjs";

const expectedLocales = [
  "zh", "en", "zh-CN", "ja", "ko", "es", "fr", "de", "pt", "id", "it", "nl",
  "pl", "ru", "tr", "vi", "th", "hi", "ne", "si", "am", "ur", "bn", "sw",
];

const workbenches = [
  "pdf-organizer-workbench.tsx",
  "pdf-compare-workbench.tsx",
  "pdf-form-workbench.tsx",
  "pdf-signature-workbench.tsx",
  "pdf-code-workbench.tsx",
  "pdf-ocr-workbench.tsx",
  "pdf-merge-workbench.tsx",
  "pdf-extra-workbench.tsx",
  "pdf-merge-helpers.mjs",
  "pdf-resource-helpers.mjs",
];

test("specialized PDF copy covers every supported locale and key", () => {
  assert.deepEqual([...specializedPdfLocales], expectedLocales);
  assert.equal(new Set(specializedPdfMessageKeys).size, specializedPdfMessageKeys.length);
  assert.ok(specializedPdfMessageKeys.length >= 140);

  for (const locale of expectedLocales) {
    const messages = specializedPdfMessages[locale];
    assert.ok(messages, `missing locale ${locale}`);
    assert.deepEqual(Object.keys(messages).sort(), [...specializedPdfMessageKeys].sort(), `incomplete locale ${locale}`);
    for (const key of specializedPdfMessageKeys) {
      assert.equal(typeof messages[key], "string", `${locale}.${key} must be a string`);
      assert.ok(messages[key].trim(), `${locale}.${key} must not be empty`);
      assert.notEqual(messages[key], key, `${locale}.${key} fell back to its key`);
      assert.doesNotMatch(messages[key], /\b(?:undefined|null)\b/i, `${locale}.${key} contains a missing value`);
    }
    if (locale !== "en") {
      const translated = specializedPdfMessageKeys.filter(key => messages[key] !== specializedPdfMessages.en[key]);
      assert.ok(translated.length / specializedPdfMessageKeys.length > 0.82, `${locale} contains too much English fallback copy`);
    }
  }
});

test("message interpolation is strict and locale-specific", () => {
  assert.equal(pdfMessage("zh", "orgSelectPage", { page: 7 }), "選取第 7 頁");
  assert.match(pdfMessage("ja", "compareChanged", { changed: 2, total: 9 }), /2/);
  assert.doesNotMatch(pdfMessage("ja", "compareChanged", { changed: 2, total: 9 }), /\{(?:changed|total)\}/);
  assert.throws(() => pdfMessage("en", "not-a-real-key"), /Missing specialized PDF message/);
});

test("dedicated workbenches use defined locale keys without zh-English branches", async () => {
  const known = new Set(specializedPdfMessageKeys);
  for (const file of workbenches) {
    const source = await readFile(new URL(`../app/${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /locale\s*===\s*["']zh["']|const\s+zh\b/, `${file} still has a zh/English branch`);
    for (const match of source.matchAll(/(?:m|pdfMessage)\(\s*(?:locale\s*,\s*)?["']([^"']+)["']/g)) {
      assert.ok(known.has(match[1]), `${file} uses undefined locale key ${match[1]}`);
    }
  }
});
