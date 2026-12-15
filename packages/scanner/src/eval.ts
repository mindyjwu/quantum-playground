import { readFileSync } from "node:fs";
import { join } from "node:path";
import { scanContracts } from "./contracts/index.ts";
import { scan } from "./scan.ts";
import type { Finding } from "./types.ts";

export interface Expected { file: string; line: number; ruleId: string; risk?: string; algorithm?: string }
export interface Score { tp: number; fp: number; fn: number; precision: number; recall: number }

// Contract clauses can name several algorithms in one paragraph, so their key includes the algorithm.
const key = (f: { file: string; line: number; ruleId: string; algorithm?: string | { name: string } }) => {
  const a = typeof f.algorithm === "string" ? f.algorithm : f.ruleId.startsWith("contract.") ? f.algorithm?.name : undefined;
  return `${f.file}:${f.line}:${f.ruleId}${a ? `:${a}` : ""}`;
};
const score = (tp: number, fp: number, fn: number): Score => ({ tp, fp, fn, precision: tp + fp ? tp / (tp + fp) : 1, recall: tp + fn ? tp / (tp + fn) : 1 });

/** Compare findings with a hand-labelled list. Detector = the part of the rule id before the first dot. */
export function evaluate(found: Finding[], expected: Expected[], opts: { groupBy?: (ruleId: string) => string } = {}) {
  const want = new Map(expected.map((e) => [key(e), e]));
  const got = new Map(found.map((f) => [key(f), f]));
  const group = opts.groupBy ?? ((id: string) => id.split(".")[0]);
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

function print(title: string, r: ReturnType<typeof evaluate>) {
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  console.log(`\n### ${title}\n\n| Detector | TP | FP | FN | Precision | Recall |\n|---|---|---|---|---|---|`);
  for (const [g, s] of Object.entries(r.byDetector)) console.log(`| ${g} | ${s.tp} | ${s.fp} | ${s.fn} | ${pct(s.precision)} | ${pct(s.recall)} |`);
  console.log(`| **all** | ${r.overall.tp} | ${r.overall.fp} | ${r.overall.fn} | ${pct(r.overall.precision)} | ${pct(r.overall.recall)} |`);
  for (const f of r.falsePositives) console.log(`FP ${f.file}:${f.line} ${f.ruleId}${f.algorithm ? ` ${f.algorithm.name}` : ""}`);
  for (const e of r.misses) console.log(`FN ${e.file}:${e.line} ${e.ruleId}${e.algorithm ? ` ${e.algorithm}` : ""}`);
  for (const m of r.riskMismatches) console.log(`RISK ${m.got.file}:${m.got.line} ${m.got.ruleId}: expected ${m.expected.risk}, got ${m.got.risk}`);
}

/** `npm run eval`: score the scanner against the acme-bank, polyglot, mobile and container image fixtures and the synthetic contracts. */
if (process.argv[1] && /eval\.(js|ts)$/.test(process.argv[1])) {
  const fixtures = join(new URL(".", import.meta.url).pathname, "..", "fixtures");
  const dir = process.argv[2] ?? join(fixtures, "acme-bank");
  const exp = JSON.parse(readFileSync(`${dir.replace(/\/$/, "")}.expected.json`, "utf8")) as { expected: Expected[] };
  print("Code and configuration (fixtures/acme-bank)", evaluate(scan(dir).findings, exp.expected));
  if (!process.argv[2]) {
    const pexp = JSON.parse(readFileSync(join(fixtures, "polyglot.expected.json"), "utf8")) as { expected: Expected[] };
    print("Rust, C/C++, PHP, Ruby and Helm (fixtures/polyglot)", evaluate(scan(join(fixtures, "polyglot")).findings, pexp.expected));
    const mexp = JSON.parse(readFileSync(join(fixtures, "mobile.expected.json"), "utf8")) as { expected: Expected[] };
    print("Swift, Objective-C, Dart and Android (fixtures/mobile)", evaluate(scan(join(fixtures, "mobile")).findings, mexp.expected));
    const iexp = JSON.parse(readFileSync(join(fixtures, "images.expected.json"), "utf8")) as { expected: Expected[] };
    for (const t of ["shop-api.tar", "shop-api-legacy.tar", "shop-api-oci.tar"]) print(`Container image (fixtures/images/${t})`, evaluate(scan(join(fixtures, "images", t)).findings, iexp.expected));
    const cexp = JSON.parse(readFileSync(join(fixtures, "contracts.expected.json"), "utf8")) as { expected: Expected[] };
    const c = await scanContracts(join(fixtures, "contracts"), { prefix: "" });
    print("Contracts (fixtures/contracts)", evaluate(c.findings, cexp.expected, { groupBy: (id) => id }));
    for (const w of c.warnings) console.log(`NOT ANALYSED ${w.file}: ${w.message}`);
  }
}
