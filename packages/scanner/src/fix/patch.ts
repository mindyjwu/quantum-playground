// Unified diff for fix suggestions, applicable with `git apply` or `patch -p1`.
// Fixes only ever change text inside a line, so line numbers never shift and each hunk is simple to build.
import { applyFixesToText, editsByFile, type FixSuggestion } from "./fixes.ts";

const NO_EOL = "\\ No newline at end of file";

/** One file's diff. `oldText` is the file as scanned; `prefix` is prepended to the path (e.g. "services/api/"). */
export function fileDiff(path: string, oldText: string, newText: string, context = 3): string {
  const split = (t: string) => { const ls = t.split("\n"); const eol = ls[ls.length - 1] === ""; if (eol) ls.pop(); return { ls, eol }; };
  const a = split(oldText), b = split(newText);
  if (a.ls.length !== b.ls.length) throw new Error("fix changed the number of lines");
  const changed = a.ls.flatMap((l, i) => (l !== b.ls[i] ? [i] : []));
  if (!changed.length) return "";
  const hunks: [number, number][] = [];
  for (const i of changed) {
    const s = Math.max(0, i - context), e = Math.min(a.ls.length - 1, i + context);
    const last = hunks[hunks.length - 1];
    if (last && s <= last[1] + 1) last[1] = e; else hunks.push([s, e]);
  }
  const out = [`diff --git a/${path} b/${path}`, `--- a/${path}`, `+++ b/${path}`];
  const lastIdx = a.ls.length - 1;
  for (const [s, e] of hunks) {
    const n = e - s + 1;
    out.push(`@@ -${s + 1},${n} +${s + 1},${n} @@`);
    for (let i = s; i <= e; i++) {
      if (a.ls[i] === b.ls[i]) {
        out.push(` ${a.ls[i]}`);
        if (i === lastIdx && !a.eol) out.push(NO_EOL);
      } else {
        out.push(`-${a.ls[i]}`);
        if (i === lastIdx && !a.eol) out.push(NO_EOL);
        out.push(`+${b.ls[i]}`);
        if (i === lastIdx && !b.eol) out.push(NO_EOL);
      }
    }
  }
  return out.join("\n") + "\n";
}

/**
 * The whole patch. `readFile` returns a file's text as scanned (relative path); files that can't be read, or whose
 * line no longer matches what the fix expects, are left out rather than guessed.
 */
export function fixesPatch(fixes: FixSuggestion[], readFile: (file: string) => string | undefined, o: { prefix?: string; stripPrefix?: string } = {}): { patch: string; files: number; skipped: string[] } {
  const prefix = o.prefix ? `${o.prefix.replace(/\/+$/, "")}/` : "";
  const strip = o.stripPrefix ? `${o.stripPrefix.replace(/\/+$/, "")}/` : "";
  const pathOf = (f: string) => `${prefix}${strip && f.startsWith(strip) ? f.slice(strip.length) : f}`;
  const parts: string[] = [];
  const skipped: string[] = [];
  for (const [file, edits] of [...editsByFile(fixes)].sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0))) {
    const text = readFile(file);
    if (text === undefined) { skipped.push(file); continue; }
    const lines = text.split("\n");
    const stale = fixes.some((f) => f.file === file && (lines[f.line - 1] ?? "").replace(/\r$/, "") !== f.before);
    if (stale) { skipped.push(file); continue; }
    const d = fileDiff(pathOf(file), text, applyFixesToText(text, edits));
    if (d) parts.push(d);
  }
  return { patch: parts.join(""), files: parts.length, skipped };
}
