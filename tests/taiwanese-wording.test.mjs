import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const mainlandTerms = [
  "在線", "本地", "保存", "添加", "點擊", "生成", "質量", "視頻", "內存", "分辨率", "壓縮包",
  "用戶", "程序", "軟件", "信息", "默認", "高級", "登錄", "帳戶", "像素", "損壞", "渲染",
  "去重", "查看", "追加", "抽出", "抽取",
];
const simplifiedMarkers = [..."这个们为与发后仅从还对过会无页开关现经间导压损内网载处输选删图设质视频语码请该应将线东样实体门项标签题数据户认录术动务备产业广"];

function sliceBetween(source, startToken, endToken) {
  const start = source.indexOf(startToken);
  const end = source.indexOf(endToken, start + startToken.length);
  assert.notEqual(start, -1, `missing start token: ${startToken}`);
  assert.notEqual(end, -1, `missing end token: ${endToken}`);
  return source.slice(start, end);
}

test("Traditional Chinese PDF copy uses Taiwan wording without changing zh-CN", async () => {
  const names = [
    "i18n.ts", "tools-data.ts", "pdf-specialized-locales.mjs", "watermark-workbench-locales.mjs",
    "legal-page.tsx", "tool-workbench.tsx", "pdf-watermark-workbench.tsx", "compression-helpers.mjs",
    "pdf-security-helpers.mjs", "processing-helpers.mjs", "site-components.tsx", "adblock-notice.tsx",
  ];
  const entries = await Promise.all(names.map(async name => [name, await readFile(new URL(`../app/${name}`, import.meta.url), "utf8")]));
  const sources = Object.fromEntries(entries);
  const traditionalCopy = [
    sliceBetween(sources["i18n.ts"], "  zh: {", "\n  en: {"),
    sources["tools-data.ts"].slice(0, sources["tools-data.ts"].indexOf("const localizedNames")),
    sources["pdf-specialized-locales.mjs"].split(/\r?\n/).filter(line => /^\s*zh:/.test(line)).join("\n"),
    sliceBetween(sources["watermark-workbench-locales.mjs"], "  zh: {", "\n  en: {"),
    ...names.slice(4).map(name => sources[name]),
  ].join("\n");

  for (const term of mainlandTerms) assert.equal(traditionalCopy.includes(term), false, `zh-TW copy contains mainland wording: ${term}`);
  for (const marker of simplifiedMarkers) assert.equal(traditionalCopy.includes(marker), false, `zh-TW copy contains simplified marker: ${marker}`);

  assert.match(sources["i18n.ts"], /"zh-CN"[\s\S]*或点击选择文件/);
  assert.match(sources["pdf-specialized-locales.mjs"], /"zh-CN"[\s\S]*点击选择文件/);
  assert.match(sources["watermark-workbench-locales.mjs"], /"zh-CN"[\s\S]*高级设置/);
});
