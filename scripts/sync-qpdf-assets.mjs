import { copyFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const targetDirectory = path.resolve("public", "qpdf");
const assets = [
  ["qpdf-run/worker", "worker.js"],
  ["qpdf-run/qpdf.js", "qpdf.js"],
  ["qpdf-run/qpdf.wasm", "qpdf.wasm"],
];

await mkdir(targetDirectory, { recursive: true });

for (const [specifier, fileName] of assets) {
  const source = fileURLToPath(import.meta.resolve(specifier));
  await copyFile(source, path.join(targetDirectory, fileName));
}
