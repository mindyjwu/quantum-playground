import { resolve } from "node:path";
import { BRAND } from "./brand.js";
import { RISK_ORDER, findingId } from "./catalog.js";
import { langOf, scanCode } from "./detectors/code.js";
import { scanConfig } from "./detectors/config.js";
import { scanSecrets } from "./detectors/secrets.js";
import { scanKeysAndCerts } from "./detectors/x509.js";
import { redactKeepLines } from "./redact.js";
import type { Finding, ScanResult } from "./types.js";
import { walk } from "./walk.js";

export interface ScanOptions { includeVendor?: boolean; now?: Date }

/** Scan one file's contents. Exposed for tests and for the web demo, which has no filesystem. */
export function scanText(file: string, bytes: Buffer, text: string | null): Finding[] {
  const redacted = text === null ? null : redactKeepLines(text);
  const raw: Omit<Finding, "id">[] = [];
  raw.push(...scanKeysAndCerts(file, bytes, text, redacted));
  if (text !== null && redacted !== null) {
    if (langOf(file)) raw.push(...scanCode(file, text, redacted));
    else raw.push(...scanConfig(file, text, redacted));
    raw.push(...scanSecrets(file, text, redacted));
  }
  // A secret already reported by a more specific detector (k8s Secret, keystore) on the same line is not repeated.
  const specific = new Set(raw.filter((f) => f.risk === "secret-exposed" && f.detector !== "secrets").map((f) => f.line));
  const kept = raw.filter((f) => !(f.detector === "secrets" && f.ruleId === "secrets.k8s-secret-value" && specific.has(f.line)));
  return kept.map((f) => ({ id: findingId(f), ...f }));
}

export function sortFindings(fs: Finding[]): Finding[] {
  return [...fs].sort((a, b) => RISK_ORDER.indexOf(a.risk) - RISK_ORDER.indexOf(b.risk) || a.file.localeCompare(b.file) || a.line - b.line || a.ruleId.localeCompare(b.ruleId));
}

export function scan(root: string, opts: ScanOptions = {}): ScanResult {
  const abs = resolve(root);
  let scanned = 0, skipped = 0;
  const findings: Finding[] = [];
  for (const f of walk(abs, opts)) {
    if ("skipped" in f) { skipped++; continue; }
    scanned++;
    findings.push(...scanText(f.rel, f.bytes, f.text));
  }
  return {
    tool: { name: BRAND.name, version: BRAND.version }, root: abs.split(/[\\/]/).pop() ?? abs,
    startedAt: (opts.now ?? new Date()).toISOString(), filesScanned: scanned, filesSkipped: skipped, findings: sortFindings(findings),
  };
}

export function summarize(r: ScanResult) {
  const by = (k: keyof Finding) => r.findings.reduce<Record<string, number>>((m, f) => ((m[String(f[k])] = (m[String(f[k])] ?? 0) + 1), m), {});
  return { total: r.findings.length, byRisk: by("risk"), byDetector: by("detector"), quantumVulnerable: r.findings.filter((f) => f.quantumVulnerable).length, classicallyWeak: r.findings.filter((f) => f.classicallyWeak).length };
}
