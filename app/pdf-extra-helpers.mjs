export function parsePageSelection(value, pageCount) {
  if (!Number.isInteger(pageCount) || pageCount < 1) throw new Error("Page count must be positive");
  const input = String(value ?? "").trim();
  if (!input || input.toLowerCase() === "all") return Array.from({ length: pageCount }, (_, index) => index);

  const pages = [];
  const seen = new Set();
  for (const token of input.split(",").map(part => part.trim())) {
    const match = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(token);
    if (!match) throw new Error("Invalid page range");
    const start = Number(match[1]);
    const end = Number(match[2] ?? match[1]);
    if (start < 1 || end < start || end > pageCount) throw new Error("Page range is outside the document");
    for (let page = start; page <= end; page += 1) {
      const index = page - 1;
      if (!seen.has(index)) {
        pages.push(index);
        seen.add(index);
      }
    }
  }
  if (!pages.length) throw new Error("Select at least one page");
  return pages;
}

export function normalizeRotation(current, delta) {
  const normalized = ((Number(current) + Number(delta)) % 360 + 360) % 360;
  return [0, 90, 180, 270].includes(normalized) ? normalized : Math.round(normalized / 90) * 90 % 360;
}

export function outputName(inputName, suffix, extension = "pdf") {
  const base = String(inputName || "document").replace(/\.[^.]+$/, "").replace(/[^\p{L}\p{N}._-]+/gu, "-").replace(/^-+|-+$/g, "") || "document";
  return `${base}-${suffix}.${extension}`;
}

export function textItemsToString(items) {
  let output = "";
  for (const item of items ?? []) {
    if (!item || typeof item.str !== "string") continue;
    output += item.str;
    output += item.hasEOL ? "\n" : " ";
  }
  return output.replace(/[ \t]+\n/g, "\n").replace(/[ \t]{2,}/g, " ").trim();
}
