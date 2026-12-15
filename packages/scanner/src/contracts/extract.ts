// Text extraction for contracts: DOCX (built-in ZIP + XML reader, no dependencies), PDF (Mozilla pdf.js, loaded
// only when a PDF is scanned) and plain text. Everything happens in memory: nothing is written to disk and nothing
// is sent anywhere. Contracts are untrusted input, so the readers are defensive:
//   - ZIP: entry count, sizes and compression ratio are capped (zip bombs); entries are never written to disk.
//   - XML: read with regular expressions; DTDs and entities are never expanded (no XXE).
//   - PDF: pdf.js runs without font loading or XFA forms, and only text is read (pdf.js 6 no longer uses eval).
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";

export interface ContractPage { page: number; paragraphs: string[] }
export interface ContractDoc {
  file: string;
  format: "docx" | "pdf" | "text";
  pages: ContractPage[];
  meta: { title?: string; author?: string; lastModifiedBy?: string };
  warnings: string[];
}

export const CONTRACT_EXT = /\.(docx|pdf|txt|md)$/i;
const MAX_FILE = 50 * 1024 * 1024, MAX_ENTRY = 64 * 1024 * 1024, MAX_ENTRIES = 5000, MAX_RATIO = 200;

// ---------- ZIP (just enough for DOCX) ----------
export function readZip(buf: Buffer, want: (name: string) => boolean, limits: { maxEntries?: number } = {}): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("not a ZIP file");
  const count = buf.readUInt16LE(eocd + 10), cdOffset = buf.readUInt32LE(eocd + 16);
  if (count > (limits.maxEntries ?? MAX_ENTRIES)) throw new Error("too many ZIP entries");
  if (count === 0xffff) throw new Error("ZIP64 archives are not supported");
  let p = cdOffset;
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("corrupt ZIP central directory");
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), usize = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32), local = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nlen);
    p += 46 + nlen + xlen + clen;
    if (!want(name)) continue;
    if (usize > MAX_ENTRY || (csize > 0 && usize / csize > MAX_RATIO)) throw new Error(`ZIP entry ${name} is suspiciously large`);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + csize);
    if (method === 0) out.set(name, Buffer.from(data));
    else if (method === 8) out.set(name, inflateRawSync(data, { maxOutputLength: MAX_ENTRY }));
    else throw new Error(`unsupported ZIP compression method ${method}`);
  }
  return out;
}

const xmlText = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&amp;/g, "&");
const tag = (xml: string, name: string) => { const m = xml.match(new RegExp(`<${name}[^>]*>([^<]*)</${name}>`)); return m ? xmlText(m[1]).trim() || undefined : undefined; };

export function extractDocx(file: string, buf: Buffer): ContractDoc {
  const parts = readZip(buf, (n) => n === "word/document.xml" || n === "docProps/core.xml");
  const xml = parts.get("word/document.xml")?.toString("utf8");
  if (!xml) throw new Error("no word/document.xml: not a Word document");
  const paragraphs: string[] = [];
  for (const p of xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) ?? []) {
    const text = p
      .replace(/<w:tab\/>/g, "\t").replace(/<w:br[^>]*\/>/g, "\n")
      .replace(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g, (_, t) => `\u0000${t}\u0000`)
      .split("\u0000").filter((_, i) => i % 2 === 1).join("");
    const t = xmlText(text).replace(/[ \t]+/g, " ").trim();
    if (t) paragraphs.push(t);
  }
  const core = parts.get("docProps/core.xml")?.toString("utf8") ?? "";
  return {
    file, format: "docx", pages: [{ page: 1, paragraphs }],
    meta: { title: tag(core, "dc:title"), author: tag(core, "dc:creator"), lastModifiedBy: tag(core, "cp:lastModifiedBy") },
    warnings: paragraphs.length ? [] : ["No text found in the document."],
  };
}

// ---------- PDF ----------
/**
 * pdf.js looks for an optional canvas package when it loads, to render pages, and prints warnings when it's absent.
 * We only read text, so those exact warnings are noise; everything else pdf.js prints still gets through.
 */
async function quietCanvasWarnings<T>(load: () => Promise<T>): Promise<T> {
  const warn = console.warn;
  console.warn = (...a: unknown[]) => { if (!/^Warning: Cannot (load "@napi-rs\/canvas"|polyfill `(DOMMatrix|ImageData|Path2D)`)/.test(String(a[0]))) warn(...a); };
  try { return await load(); } finally { console.warn = warn; }
}

interface TextItem { str: string; hasEOL?: boolean; transform?: number[] }

export async function extractPdf(file: string, buf: Buffer): Promise<ContractDoc> {
  let pdfjs: typeof import("pdfjs-dist/legacy/build/pdf.mjs");
  try {
    // Run pdf.js's worker in this thread. Loading it here (not by file path at run time) also lets the single-file
    // build carry it.
    const g = globalThis as { pdfjsWorker?: unknown };
    g.pdfjsWorker ??= await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
    pdfjs = await quietCanvasWarnings(() => import("pdfjs-dist/legacy/build/pdf.mjs"));
  }
  catch { throw new Error("PDF support needs the pdfjs-dist package (npm install pdfjs-dist) and Node.js 22.13+"); }
  const task = pdfjs.getDocument({ data: new Uint8Array(buf), disableFontFace: true, enableXfa: false, useSystemFonts: false, stopAtErrors: false, verbosity: 0 });
  const doc = await task.promise;
  const pages: ContractPage[] = [];
  let chars = 0;
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      // Rebuild lines from text items, then paragraphs from lines: a blank line, a large vertical gap or a numbered
      // clause start ("3.1 ...") begins a new paragraph.
      const lines: { text: string; y: number }[] = [];
      let cur = "", y = NaN;
      for (const it of content.items as TextItem[]) {
        if (typeof it.str !== "string") continue;
        const iy = it.transform?.[5] ?? y;
        if (cur && !Number.isNaN(y) && Math.abs(iy - y) > 2) { lines.push({ text: cur, y }); cur = ""; }
        cur += it.str; y = iy;
        if (it.hasEOL) { lines.push({ text: cur, y }); cur = ""; y = NaN; }
      }
      if (cur) lines.push({ text: cur, y });
      // Paragraph breaks: a vertical gap clearly larger than this page's usual line spacing, or a numbered clause start.
      const real = lines.filter((l) => l.text.trim());
      const gaps = real.slice(1).map((l, i) => real[i].y - l.y).filter((g) => g > 0).sort((a, b) => a - b);
      const lineGap = gaps.length ? gaps[Math.floor(gaps.length / 4)] : 14;
      const paragraphs: string[] = [];
      let para = "", lastY = NaN;
      for (const l of real) {
        const t = l.text.replace(/\s+/g, " ").trim();
        const gap = Number.isNaN(lastY) ? 0 : lastY - l.y;
        if (gap > lineGap * 1.4 || gap < 0 || /^\d+(\.\d+)+\s/.test(t) || /^\d+\.\s+[A-Z]/.test(t)) { if (para) paragraphs.push(para); para = ""; }
        para = para ? (para.endsWith("-") ? para + t : `${para} ${t}`) : t;
        chars += t.length;
        lastY = l.y;
      }
      if (para) paragraphs.push(para);
      pages.push({ page: n, paragraphs });
      page.cleanup();
    }
    const info = ((await doc.getMetadata()).info ?? {}) as { Title?: string; Author?: string };
    const warnings = chars < 20 && doc.numPages > 0 ? [`No text layer on ${doc.numPages} page(s): this looks like a scanned image. OCR is not supported, so this document was not analysed.`] : [];
    return { file, format: "pdf", pages, meta: { title: info.Title || undefined, author: info.Author || undefined }, warnings };
  } finally {
    await task.destroy();
  }
}

// ---------- dispatcher ----------
export async function extractContract(file: string, absPath: string): Promise<ContractDoc> {
  const buf = readFileSync(absPath);
  if (buf.length > MAX_FILE) return { file, format: "text", pages: [], meta: {}, warnings: [`File is larger than ${MAX_FILE / 1048576} MB; skipped.`] };
  try {
    if (/\.docx$/i.test(file)) return extractDocx(file, buf);
    if (/\.pdf$/i.test(file)) return await extractPdf(file, buf);
    const paragraphs = buf.toString("utf8").split(/\r?\n\s*\r?\n/).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean);
    return { file, format: "text", pages: [{ page: 1, paragraphs }], meta: {}, warnings: [] };
  } catch (e) {
    return { file, format: /\.pdf$/i.test(file) ? "pdf" : /\.docx$/i.test(file) ? "docx" : "text", pages: [], meta: {}, warnings: [`Could not read: ${(e as Error).message}`] };
  }
}
