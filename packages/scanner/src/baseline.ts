// Baselines: record today's findings so CI fails only on NEW ones. Adopting a scanner on a large codebase is
// otherwise all-or-nothing: hundreds of legacy findings either block every merge or get the gate switched off.
//
// A finding's fingerprint ignores its line number, so it survives code moving up or down the file:
// sha256(rule | file | whitespace-normalised snippet), plus an occurrence counter for identical lines in one file.
// The baseline file holds fingerprints, rule ids, paths and risk labels only: no snippets, so no code, clause text or
// (masked) secret context is copied into it.
import { BRAND } from "./brand.ts";
import { sha256Hex } from "./hash.ts";
import type { Finding, Risk } from "./types.ts";

export const BASELINE_VERSION = 1;
export const FINGERPRINT_KEY = "qsafe/v1";

export interface BaselineEntry { fingerprint: string; ruleId: string; file: string; risk: Risk }
export interface BaselineFile { qsafeBaseline: number; tool: string; createdAt: string; note: string; entries: BaselineEntry[] }

const norm = (s: string) => s.replace(/\s+/g, " ").trim();

/** Line-independent fingerprint per finding id. Stable across runs for unchanged code. */
export function fingerprints(findings: Finding[]): Map<string, string> {
  const ordered = [...findings].sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.ruleId.localeCompare(b.ruleId) || a.id.localeCompare(b.id));
  const seen = new Map<string, number>();
  const out = new Map<string, string>();
  for (const f of ordered) {
    const base = sha256Hex(`${f.ruleId}|${f.file}|${norm(f.snippet)}`).slice(0, 24);
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    out.set(f.id, `${base}:${n}`);
  }
  return out;
}

export function toBaseline(findings: Finding[], now = new Date()): BaselineFile {
  const fp = fingerprints(findings);
  return {
    qsafeBaseline: BASELINE_VERSION,
    tool: `${BRAND.name} ${BRAND.version}`,
    createdAt: now.toISOString(),
    note: `Known findings. With --baseline, ${BRAND.cli} --fail-on only fails on findings not listed here. Holds fingerprints, not code.`,
    entries: findings.map((f) => ({ fingerprint: fp.get(f.id)!, ruleId: f.ruleId, file: f.file, risk: f.risk }))
      .sort((a, b) => a.file.localeCompare(b.file) || a.fingerprint.localeCompare(b.fingerprint)),
  };
}

export class BaselineError extends Error {
  constructor(message: string) { super(message); this.name = "BaselineError"; }
}

/**
 * Read a baseline. Accepts a qsafe-baseline.json, a previous findings.json, or a previous qsafe.sarif,
 * so any earlier report can serve as the baseline.
 */
export function readBaseline(text: string): Set<string> {
  let d: any;
  try { d = JSON.parse(text); } catch { throw new BaselineError("The baseline is not valid JSON."); }
  if (d && typeof d.qsafeBaseline === "number") {
    if (d.qsafeBaseline > BASELINE_VERSION) throw new BaselineError(`The baseline was written by a newer ${BRAND.name} (format ${d.qsafeBaseline}). Upgrade, or regenerate it.`);
    if (!Array.isArray(d.entries)) throw new BaselineError("The baseline has no entries list.");
    return new Set(d.entries.map((e: any) => String(e?.fingerprint ?? "")).filter(Boolean));
  }
  if (d && Array.isArray(d.findings)) return new Set(fingerprints(d.findings as Finding[]).values());
  if (d && d.version === "2.1.0" && Array.isArray(d.runs)) {
    const out = new Set<string>();
    for (const run of d.runs) for (const r of run?.results ?? []) { const fp = r?.partialFingerprints?.[FINGERPRINT_KEY]; if (typeof fp === "string") out.add(fp); }
    return out;
  }
  throw new BaselineError(`Not a ${BRAND.name} baseline: expected qsafe-baseline.json, findings.json or qsafe.sarif from an earlier scan.`);
}

export interface BaselineComparison {
  /** Finding id → "new" or "unchanged". */
  state: Map<string, "new" | "unchanged">;
  newCount: number;
  unchangedCount: number;
  /** Baseline entries with no matching finding now: fixed, or the code moved to another file. */
  fixedCount: number;
}

export function compareToBaseline(findings: Finding[], known: Set<string>): BaselineComparison {
  const fp = fingerprints(findings);
  const state = new Map<string, "new" | "unchanged">();
  const matched = new Set<string>();
  for (const f of findings) {
    const p = fp.get(f.id)!;
    if (known.has(p)) { state.set(f.id, "unchanged"); matched.add(p); } else state.set(f.id, "new");
  }
  const newCount = [...state.values()].filter((s) => s === "new").length;
  return { state, newCount, unchangedCount: findings.length - newCount, fixedCount: [...known].filter((k) => !matched.has(k)).length };
}
