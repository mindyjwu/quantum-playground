// Baselines: record today's findings so CI fails only on NEW ones. Adopting a scanner on a large codebase is
// otherwise all-or-nothing: hundreds of legacy findings either block every merge or get the gate switched off.
//
// A finding's fingerprint ignores its line number, so it survives code moving up or down the file:
// sha256(rule | file | whitespace-normalised snippet), plus an occurrence counter for identical lines in one file.
// Matching is two passes (matchFindings): exact fingerprints first, then leftovers with the same rule and file are
// paired one to one, but only if the risk is the same or lower than before. So editing a flagged line without fixing
// it, or improving it part of the way, is not "new"; a line made worse is; and the number of findings of a rule in a
// file can never grow unnoticed.
// The baseline file holds fingerprints, rule ids, paths and risk labels only: no snippets, so no code, clause text or
// (masked) secret context is copied into it.
import { BRAND } from "./brand.ts";
import { RISK_ORDER } from "./catalog.ts";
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
export function readBaseline(text: string): BaselineEntry[] {
  let d: any;
  try { d = JSON.parse(text); } catch { throw new BaselineError("The baseline is not valid JSON."); }
  if (d && typeof d.qsafeBaseline === "number") {
    if (d.qsafeBaseline > BASELINE_VERSION) throw new BaselineError(`The baseline was written by a newer ${BRAND.name} (format ${d.qsafeBaseline}). Upgrade, or regenerate it.`);
    if (!Array.isArray(d.entries)) throw new BaselineError("The baseline has no entries list.");
    return d.entries.filter((e: any) => typeof e?.fingerprint === "string")
      .map((e: any) => ({ fingerprint: e.fingerprint, ruleId: String(e.ruleId ?? ""), file: String(e.file ?? ""), risk: e.risk }));
  }
  if (d && Array.isArray(d.findings)) return toBaseline(d.findings as Finding[]).entries;
  if (d && d.version === "2.1.0" && Array.isArray(d.runs)) {
    // SARIF paths may carry a repository prefix, so the second matching pass rarely applies to a SARIF baseline.
    const out: BaselineEntry[] = [];
    for (const run of d.runs) for (const r of run?.results ?? []) {
      const fp = r?.partialFingerprints?.[FINGERPRINT_KEY];
      if (typeof fp === "string") out.push({ fingerprint: fp, ruleId: String(r.ruleId ?? ""), file: decodeURI(String(r.locations?.[0]?.physicalLocation?.artifactLocation?.uri ?? "")), risk: r.properties?.risk });
    }
    return out;
  }
  throw new BaselineError(`Not a ${BRAND.name} baseline: expected qsafe-baseline.json, findings.json or qsafe.sarif from an earlier scan.`);
}

export interface Matchable { fingerprint: string; ruleId: string; file: string; risk: string }
export interface MatchResult<B, A> { pairs: [B, A][]; fixed: B[]; added: A[]; /** Pairs found only by rule and file (an edited line, same or lower risk). */ edited: number }

const severity = (r: string) => { const i = RISK_ORDER.indexOf(r as Risk); return i < 0 ? RISK_ORDER.length : i; };

/** Two-pass matching: exact fingerprint; then same rule and file with the same or a lower risk, one to one, in order. */
export function matchFindings<B extends Matchable, A extends Matchable>(before: B[], after: A[]): MatchResult<B, A> {
  const pairs: [B, A][] = [];
  const pool = new Map<string, B[]>();
  for (const b of before) (pool.get(b.fingerprint) ?? pool.set(b.fingerprint, []).get(b.fingerprint)!).push(b);
  const rest: A[] = [];
  for (const a of after) { const b = pool.get(a.fingerprint)?.shift(); if (b) pairs.push([b, a]); else rest.push(a); }
  const loose = new Map<string, B[]>();
  const key = (x: Matchable) => `${x.ruleId}|${x.file}`;
  for (const list of pool.values()) for (const b of list) (loose.get(key(b)) ?? loose.set(key(b), []).get(key(b))!).push(b);
  const added: A[] = [];
  let edited = 0;
  // Same risk first, so a partly improved line does not take the partner of an untouched one.
  for (const sameRisk of [true, false]) {
    const next: A[] = [];
    for (const a of sameRisk ? rest : added.splice(0)) {
      const list = loose.get(key(a)) ?? [];
      const i = list.findIndex((b) => (sameRisk ? b.risk === a.risk : severity(a.risk) > severity(b.risk)));
      if (i >= 0) { pairs.push([list.splice(i, 1)[0], a]); edited++; } else next.push(a);
    }
    added.push(...next);
  }
  const fixed = [...loose.values()].flat();
  const order = new Map(before.map((b, n) => [b, n]));
  fixed.sort((x, y) => order.get(x)! - order.get(y)!);
  return { pairs, fixed, added, edited };
}

export interface BaselineComparison {
  /** Finding id → "new" or "unchanged". */
  state: Map<string, "new" | "unchanged">;
  newCount: number;
  unchangedCount: number;
  /** Of the unchanged, how many were matched by rule, file and risk only because their line was edited. */
  editedCount: number;
  /** Baseline entries with no matching finding now: fixed, or the code moved to another file. */
  fixedCount: number;
}

export function compareToBaseline(findings: Finding[], known: BaselineEntry[]): BaselineComparison {
  const fp = fingerprints(findings);
  const now = findings.map((f) => ({ fingerprint: fp.get(f.id)!, ruleId: f.ruleId, file: f.file, risk: f.risk, id: f.id }));
  const m = matchFindings(known, now);
  const state = new Map<string, "new" | "unchanged">(findings.map((f) => [f.id, "new"]));
  for (const [, a] of m.pairs) state.set(a.id, "unchanged");
  return { state, newCount: m.added.length, unchangedCount: m.pairs.length, editedCount: m.edited, fixedCount: m.fixed.length };
}
