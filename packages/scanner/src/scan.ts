import { resolve } from "node:path";
import { BRAND } from "./brand.ts";
import { sortFindings } from "./catalog.ts";
import { type ScanContext, scanTextCore } from "./scan-core.ts";
import { helmContext } from "./detectors/helm.ts";
import { hooks } from "./detectors/hooks.ts";
import { k8sCertFromBase64, scanKeysAndCerts } from "./detectors/x509.ts";
import { parseDependencyFile } from "./deps/parse.ts";
import { redactKeepLines } from "./redact.ts";
import type { Dependency } from "./deps/parse.ts";
import type { Finding, ScanResult } from "./types.ts";
import { walk } from "./walk.ts";
import { looksLikeImage, scanImage } from "./image/index.ts";

hooks.k8sCert ??= k8sCertFromBase64;

export interface ScanOptions { includeVendor?: boolean; now?: Date }

/** Scan one file's contents. Exposed for tests and for the web demo, which has no filesystem. */
export function scanText(file: string, bytes: Buffer, text: string | null, ctx: ScanContext = {}): Finding[] {
  const redacted = text === null ? null : redactKeepLines(text);
  return scanTextCore(file, text, scanKeysAndCerts(file, bytes, text, redacted), redacted, ctx);
}

export { sortFindings };

export function scan(root: string, opts: ScanOptions = {}): ScanResult {
  const abs = resolve(root);
  if (looksLikeImage(abs)) return scanImage(abs, { scanText }, opts);
  let scanned = 0, skipped = 0;
  const findings: Finding[] = [];
  const dependencies: Dependency[] = [];
  const files = [...walk(abs, opts)];
  const ctx: ScanContext = { helmValues: helmContext(files.flatMap((f) => ("skipped" in f || f.text === null ? [] : [{ path: f.rel, text: f.text }]))) };
  for (const f of files) {
    if ("skipped" in f) { skipped++; continue; }
    scanned++;
    findings.push(...scanText(f.rel, f.bytes, f.text, ctx));
    dependencies.push(...parseDependencyFile(f.rel, f.text));
  }
  return {
    tool: { name: BRAND.name, version: BRAND.version }, root: abs.split(/[\\/]/).pop() ?? abs,
    startedAt: (opts.now ?? new Date()).toISOString(), filesScanned: scanned, filesSkipped: skipped, findings: sortFindings(findings), dependencies,
  };
}

export function summarize(r: ScanResult) {
  const by = (k: keyof Finding) => r.findings.reduce<Record<string, number>>((m, f) => ((m[String(f[k])] = (m[String(f[k])] ?? 0) + 1), m), {});
  return { total: r.findings.length, byRisk: by("risk"), byDetector: by("detector"), quantumVulnerable: r.findings.filter((f) => f.quantumVulnerable).length, classicallyWeak: r.findings.filter((f) => f.classicallyWeak).length };
}
