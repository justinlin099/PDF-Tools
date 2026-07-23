import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("PWA registration is production-only and clears stale development workers", async () => {
  const source = await read("../app/service-worker-registration.tsx");
  assert.match(source, /process\.env\.NODE_ENV !== "production"/);
  assert.match(source, /getRegistrations\(\)/);
  assert.match(source, /registration\.unregister\(\)/);
  assert.match(source, /key\.startsWith\("just-pdf-shell-"\)/);
  assert.match(source, /register\(`\$\{basePath\}\/sw\.js`/);
});

test("service worker caches only the app shell and excludes PDF processing assets", async () => {
  const source = await read("../public/sw.js");
  assert.match(source, /IS_LOCAL_DEVELOPMENT/);
  assert.match(source, /self\.registration\.unregister\(\)/);
  assert.match(source, /key\.startsWith\("just-pdf-shell-"\)/);
  assert.match(source, /request\.method !== "GET"/);
  assert.match(source, /url\.origin !== self\.location\.origin/);
  assert.match(source, /url\.pathname\.includes\("\/qpdf\/"\)/);
  assert.doesNotMatch(source, /\.pdf["']/i);
  assert.doesNotMatch(source, /arrayBuffer\(|formData\(|request\.body/);
});

test("manifest advertises the Just PDF standalone app", async () => {
  const source = await read("../app/manifest.ts");
  assert.match(source, /export const dynamic = "force-static"/);
  assert.match(source, /name: "Just PDF 小工具"/);
  assert.match(source, /display: "standalone"/);
  assert.match(source, /theme_color: "#b4232e"/);
});

test("local development uses the dedicated loopback port", async () => {
  const packageJson = JSON.parse(await read("../package.json"));
  assert.equal(packageJson.scripts.dev, "next dev --hostname 127.0.0.1 --port 3001");
});
