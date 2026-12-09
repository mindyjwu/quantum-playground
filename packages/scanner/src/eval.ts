import { readFileSync } from "node:fs";
import { join } from "node:path";
import { scan } from "./scan.js";
import type { Finding } from "./types.js";

export interface Expected { file: string; line: number; ruleId: string; risk?: string }
export interface Score { tp: number; fp: number; fn: number; precision: number; recall: number }

const key = (f: { file: string; line: number; ruleId: string }) => `${f.file}:${f.line}:${f.ruleId}`;
const score = (tp: number, fp: number, fn: number): Score => ({ tp, fp, fn, precision: tp + fp ? tp / (tp + fp) : 1, recall: tp + fn ? tp / (tp + fn) : 1 });

/** Compare findings with a hand-labelled list. Detector = the part of the rule id before the first dot. */
export function evaluate(found: Finding[], expected: Expected[]) {
  const want = new Map(expected.map((e) => [key(e), e]));
  const got = new Map(found.map((f) => [key(f), f]));
  const group = (id: string) => id.split(".")[0];
  const per = new Map<string, { tp: number; fp: number; fn: number }>();
  const bump = (g: string, k: "tp" | "fp" | "fn") => { const s = per.get(g) ?? { tp: 0, fp: 0, fn: 0 }; s[k]++; per.set(g, s); };
  const falsePositives: Finding[] = [], misses: Expected[] = [], riskMismatches: { expected: Expected; got: Finding }[] = [];
  for (const [k, f] of got) {
    const e = want.get(k);
    if (e) { bump(group(f.ruleId), "tp"); if (e.risk && e.risk !== f.risk) riskMismatches.push({ expected: e, got: f }); }
    else { bump(group(f.ruleId), "fp"); falsePositives.push(f); }
  }
  for (const [k, e] of want) if (!got.has(k)) { bump(group(e.ruleId), "fn"); misses.push(e); }
  const all = [...per.values()].reduce((a, s) => ({ tp: a.tp + s.tp, fp: a.fp + s.fp, fn: a.fn + s.fn }), { tp: 0, fp: 0, fn: 0 });
  return {
    overall: score(all.tp, all.fp, all.fn),
    byDetector: Object.fromEntries([...per.entries()].sort().map(([g, s]) => [g, score(s.tp, s.fp, s.fn)])),
    falsePositives, misses, riskMismatches,
  };
}

/** `npm run eval`: score the scanner against the acme-bank fixture. */
if (process.argv[1] && /eval\.(js|ts)$/.test(process.argv[1])) {
  const dir = process.argv[2] ?? join(new URL(".", import.meta.url).pathname, "..", "fixtures", "acme-bank");
  const exp = JSON.parse(readFileSync(`${dir.replace(/\/$/, "")}.expected.json`, "utf8")) as { expected: Expected[] };
  const r = evaluate(scan(dir).findings, exp.expected);
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  console.log(`| Detector | TP | FP | FN | Precision | Recall |\n|---|---|---|---|---|---|`);
  for (const [g, s] of Object.entries(r.byDetector)) console.log(`| ${g} | ${s.tp} | ${s.fp} | ${s.fn} | ${pct(s.precision)} | ${pct(s.recall)} |`);
  console.log(`| **all** | ${r.overall.tp} | ${r.overall.fp} | ${r.overall.fn} | ${pct(r.overall.precision)} | ${pct(r.overall.recall)} |`);
  for (const f of r.falsePositives) console.log(`FP ${f.file}:${f.line} ${f.ruleId}`);
  for (const e of r.misses) console.log(`FN ${e.file}:${e.line} ${e.ruleId}`);
}
