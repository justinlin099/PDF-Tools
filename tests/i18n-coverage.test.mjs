import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { NEWER_TOOL_SLUGS, newerToolNames } from "../app/expanded-tool-locales.mjs";
import { WATERMARK_WORKBENCH_KEYS, watermarkWorkbenchTranslations } from "../app/watermark-workbench-locales.mjs";

const nonBaseLocales = ["zh-CN", "ja", "ko", "es", "fr", "de", "pt", "id", "it", "nl", "pl", "ru", "tr", "vi", "th", "hi", "ne", "si", "am", "ur", "bn", "sw"];
const allLocales = ["zh", "en", ...nonBaseLocales];

test("all 22 non-base locales name every newer PDF tool", () => {
  assert.deepEqual(Object.keys(newerToolNames).sort(), [...nonBaseLocales].sort());
  for (const locale of nonBaseLocales) {
    const names = newerToolNames[locale];
    assert.ok(names, `missing newer tool map for ${locale}`);
    for (const slug of NEWER_TOOL_SLUGS) {
      assert.equal(Object.hasOwn(names, slug), true, `${locale} is missing ${slug}`);
      assert.equal(typeof names[slug], "string");
      assert.ok(names[slug].trim().length > 1, `${locale}/${slug} is empty`);
    }
  }
});

test("every supported locale defines every watermark workbench key", () => {
  assert.deepEqual(Object.keys(watermarkWorkbenchTranslations).sort(), [...allLocales].sort());
  for (const locale of allLocales) {
    const messages = watermarkWorkbenchTranslations[locale];
    assert.ok(messages, `missing watermark messages for ${locale}`);
    for (const key of WATERMARK_WORKBENCH_KEYS) {
      assert.equal(Object.hasOwn(messages, key), true, `${locale} is missing ${key}`);
      assert.equal(typeof messages[key], "string");
      assert.ok(messages[key].trim().length > 1, `${locale}/${key} is empty`);
    }
    assert.match(messages.watermarkTooLarge, /\{size\}/, `${locale} PDF size template lost its placeholder`);
    assert.match(messages.watermarkLogoTooLarge, /\{size\}/, `${locale} logo size template lost its placeholder`);
  }
});

test("tool names and watermark workbench messages are merged into runtime i18n", async () => {
  const [toolsSource, i18nSource, workbenchSource] = await Promise.all([
    readFile(new URL("../app/tools-data.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/i18n.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/pdf-watermark-workbench.tsx", import.meta.url), "utf8"),
  ]);
  assert.match(toolsSource, /newerToolNames\[locale\]/);
  assert.match(i18nSource, /watermarkWorkbenchTranslations\[locale/);
  assert.doesNotMatch(workbenchSource, /function copyFor\(/);
  for (const key of ["watermarkTemplate", "watermarkColor", "watermarkPattern", "rewardWatermarkTitle", "watermarkLogo", "watermarkOpacity", "watermarkPreview", "watermarkInvalidLogo"]) {
    assert.match(workbenchSource, new RegExp(`t\\.${key}\\b`), `workbench does not read ui[locale].${key}`);
  }
});
