import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

export const SKIP_DIRS = new Set([".git", "node_modules", ".next", "dist", "build", "out", "target", "__pycache__", ".venv", "venv", ".tox", ".gradle", ".idea", ".vscode", "coverage", ".terraform"]);
const VENDOR_DIRS = new Set(["vendor", "third_party", "third-party", "bower_components"]);
export const MAX_BYTES = 2 * 1024 * 1024;
/** Binary formats we can still read: certificates and keystores. */
export const BINARY_OK = /\.(der|cer|crt|jks|jceks|keystore|truststore|p12|pfx|bks)$/i;

export interface SourceFile { abs: string; rel: string; bytes: Buffer; text: string | null }

export function* walk(root: string, opts: { includeVendor?: boolean } = {}): Generator<SourceFile | { skipped: string; reason: string }> {
  const st = statSync(root);
  if (st.isFile()) { yield* one(root, root.split(sep).pop()!); return; }
  const stack = [root];
  while (stack.length) {
    const dir = stack.pop()!;
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entries) {
      const abs = join(dir, e.name);
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) {
        if (SKIP_DIRS.has(e.name) || (!opts.includeVendor && VENDOR_DIRS.has(e.name))) continue;
        stack.push(abs);
      } else if (e.isFile()) {
        yield* one(abs, relative(root, abs).split(sep).join("/"));
      }
    }
  }
}

function* one(abs: string, rel: string): Generator<SourceFile | { skipped: string; reason: string }> {
  const size = statSync(abs).size;
  if (size > MAX_BYTES) { yield { skipped: rel, reason: "larger than 2 MB" }; return; }
  const bytes = readFileSync(abs);
  const binary = bytes.subarray(0, 8192).includes(0);
  if (binary && !BINARY_OK.test(rel)) { yield { skipped: rel, reason: "binary" }; return; }
  yield { abs, rel, bytes, text: binary ? null : bytes.toString("utf8") };
}
