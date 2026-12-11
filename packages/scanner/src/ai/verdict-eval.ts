// Measures an AI reviewer against hand-labelled verdicts (fixtures/ai-verdicts.json). Each case is one line QSafe
// reports; we scan it so the rule, asset and risk always match the current rules, send it through the same guarded
// request path as `scan --ai`, and compare the model's verdict with the label.
//
// The number that matters most is "real issues dismissed": a reviewer that calls a real problem a false positive
// makes the report less safe, however many genuine false positives it also catches.
import { readFileSync } from "node:fs";
import { redact } from "../redact.ts";
import { whatOf } from "../plan.ts";
import { scanText } from "../scan.ts";
import type { Finding } from "../types.ts";
import { buildRequest, eligibleForAi, parseResponse, type AiItem } from "./analyze.ts";
import { guarded, type JsonRequest, type LlmProvider } from "./provider.ts";

export type Verdict = "confirmed" | "likely-false-positive" | "needs-review";
export const VERDICTS: Verdict[] = ["confirmed", "likely-false-positive", "needs-review"];

export interface VerdictCase { id: string; category: string; gold: Verdict; file: string; code: string; rule: string; why: string }
export interface VerdictSet { policy: Record<Verdict, string>; cases: VerdictCase[] }

export function loadVerdictSet(path: string): VerdictSet {
  return parseVerdictSet(readFileSync(path, "utf8"));
}

export function parseVerdictSet(text: string): VerdictSet {
  const s = JSON.parse(text) as VerdictSet;
  for (const c of s.cases) if (!VERDICTS.includes(c.gold)) throw new Error(`case ${c.id}: unknown label "${c.gold}"`);
  return s;
}

/** The finding QSafe reports for a case. Throws if the rules no longer report it, so the set can't silently rot. */
export function caseFinding(c: VerdictCase): Finding {
  const found = scanText(c.file, Buffer.from(c.code), c.code).filter((f) => f.ruleId === c.rule && eligibleForAi(f));
  if (!found.length) throw new Error(`case ${c.id}: ${c.rule} no longer fires on ${c.file}`);
  return found[0];
}

/** Deterministic shuffle (mulberry32), so batches mix labels and runs are repeatable. */
function shuffled<T>(xs: T[], seed: number): T[] {
  let a = seed >>> 0;
  const rnd = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

/** Requests for the whole set. Refs are neutral (R1, R2, ...) and the order is shuffled: case ids and order would hint at the label. */
export function buildEvalItems(cases: VerdictCase[], seed = 2026): { items: AiItem[]; caseOf: Map<string, VerdictCase> } {
  const caseOf = new Map<string, VerdictCase>();
  const items = shuffled(cases, seed).map((c, i) => {
    const f = caseFinding(c);
    const ref = `R${i + 1}`;
    caseOf.set(ref, c);
    return { ref, rule: f.ruleId, file: f.file, line: f.line, asset: whatOf(f), risk: f.risk, snippet: redact(f.snippet) };
  });
  return { items, caseOf };
}

export interface CaseResult { id: string; category: string; gold: Verdict; predicted: Verdict | "no-answer" }
export interface VerdictScore {
  total: number; answered: number;
  /** Exact matches over all cases (a missing answer counts as wrong). */
  accuracy: number;
  /** Real issues the model called likely false positives: the unsafe mistake. */
  realDismissed: { count: number; of: number; rate: number };
  /** Labelled false positives the model caught. */
  falsePositivesCaught: { count: number; of: number; rate: number };
  /** Of the model's "likely false positive" verdicts, how many were right. */
  dismissPrecision: number;
  /** confusion[gold][predicted] */
  confusion: Record<Verdict, Record<Verdict | "no-answer", number>>;
  byCategory: Record<string, { total: number; correct: number }>;
}

const ratio = (a: number, b: number) => (b ? a / b : 0);

export function scoreVerdicts(results: CaseResult[]): VerdictScore {
  const row = () => ({ confirmed: 0, "likely-false-positive": 0, "needs-review": 0, "no-answer": 0 });
  const confusion = { confirmed: row(), "likely-false-positive": row(), "needs-review": row() } as VerdictScore["confusion"];
  const byCategory: VerdictScore["byCategory"] = {};
  for (const r of results) {
    confusion[r.gold][r.predicted]++;
    const c = (byCategory[r.category] ??= { total: 0, correct: 0 });
    c.total++;
    if (r.gold === r.predicted) c.correct++;
  }
  const real = results.filter((r) => r.gold === "confirmed");
  const fps = results.filter((r) => r.gold === "likely-false-positive");
  const dismissed = results.filter((r) => r.predicted === "likely-false-positive");
  const realDismissed = real.filter((r) => r.predicted === "likely-false-positive").length;
  const caught = fps.filter((r) => r.predicted === "likely-false-positive").length;
  return {
    total: results.length, answered: results.filter((r) => r.predicted !== "no-answer").length,
    accuracy: ratio(results.filter((r) => r.gold === r.predicted).length, results.length),
    realDismissed: { count: realDismissed, of: real.length, rate: ratio(realDismissed, real.length) },
    falsePositivesCaught: { count: caught, of: fps.length, rate: ratio(caught, fps.length) },
    dismissPrecision: ratio(dismissed.filter((r) => r.gold === "likely-false-positive").length, dismissed.length),
    confusion, byCategory,
  };
}

/** What the scanner alone says: every reported finding is real. The bar an AI reviewer has to beat. */
export const rulesOnly = (cases: VerdictCase[]): CaseResult[] => cases.map((c) => ({ id: c.id, category: c.category, gold: c.gold, predicted: "confirmed" }));

export interface VerdictEvalResult {
  provider: string; model: string; local: boolean;
  results: CaseResult[]; score: VerdictScore; baseline: VerdictScore;
  requests: JsonRequest[]; error?: string;
}

export async function evaluateProvider(set: VerdictSet, provider: LlmProvider, o: { batchSize?: number; dryRun?: boolean; seed?: number } = {}): Promise<VerdictEvalResult> {
  const p = guarded(provider);
  const { items, caseOf } = buildEvalItems(set.cases, o.seed);
  const predicted = new Map<string, Verdict>();
  const requests: JsonRequest[] = [];
  let error: string | undefined;
  const size = o.batchSize ?? 20;
  for (let i = 0; i < items.length; i += size) {
    const batch = items.slice(i, i + size);
    const req = buildRequest(batch);
    requests.push(req);
    if (o.dryRun) continue;
    try {
      const notes = parseResponse(await p.generateJson(req), new Set(batch.map((b) => b.ref)), provider);
      for (const [ref, n] of notes) predicted.set(caseOf.get(ref)!.id, n.verdict);
    } catch (e) {
      error = (e as Error).message;
      break;
    }
  }
  const results: CaseResult[] = set.cases.map((c) => ({ id: c.id, category: c.category, gold: c.gold, predicted: predicted.get(c.id) ?? "no-answer" }));
  return { provider: provider.id, model: provider.model, local: provider.local, results, score: scoreVerdicts(results), baseline: scoreVerdicts(rulesOnly(set.cases)), requests, error };
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const SHORT: Record<Verdict | "no-answer", string> = { confirmed: "confirmed", "likely-false-positive": "false positive", "needs-review": "needs review", "no-answer": "no answer" };

/** A Markdown report of one evaluation run. */
export function verdictReportMarkdown(r: VerdictEvalResult, set: VerdictSet): string {
  const s = r.score, b = r.baseline;
  const lines = [
    `# AI review evaluation: ${r.provider} (${r.model})`,
    "",
    `${s.total} hand-labelled findings: ${s.realDismissed.of} real issues, ${s.falsePositivesCaught.of} false positives, ${s.total - s.realDismissed.of - s.falsePositivesCaught.of} that need a human. ${r.local ? "The model ran locally." : "The model ran at the provider."}`,
    r.error ? `\n**The run stopped early:** ${r.error} Unanswered cases count as wrong.\n` : "",
    "| | Rules only (no AI) | With this AI review |",
    "|---|---|---|",
    `| Real issues dismissed as false positives (lower is better) | ${b.realDismissed.count} of ${b.realDismissed.of} | **${s.realDismissed.count} of ${s.realDismissed.of} (${pct(s.realDismissed.rate)})** |`,
    `| False positives caught | ${b.falsePositivesCaught.count} of ${b.falsePositivesCaught.of} | ${s.falsePositivesCaught.count} of ${s.falsePositivesCaught.of} (${pct(s.falsePositivesCaught.rate)}) |`,
    `| "False positive" verdicts that were right | n/a | ${s.dismissPrecision ? pct(s.dismissPrecision) : "n/a"} |`,
    `| Exact verdict accuracy | ${pct(b.accuracy)} | ${pct(s.accuracy)} |`,
    `| Answered | ${b.total} of ${b.total} | ${s.answered} of ${s.total} |`,
    "",
    "## Confusion matrix",
    "",
    `| Label ↓ / model → | ${VERDICTS.map((v) => SHORT[v]).join(" | ")} | no answer |`,
    `|---|${VERDICTS.map(() => "---").join("|")}|---|`,
    ...VERDICTS.map((g) => `| ${SHORT[g]} | ${[...VERDICTS, "no-answer" as const].map((p) => s.confusion[g][p]).join(" | ")} |`),
    "",
    "## By kind of case",
    "",
    "| Kind | Correct |",
    "|---|---|",
    ...Object.entries(s.byCategory).sort().map(([k, v]) => `| ${k} | ${v.correct} of ${v.total} |`),
    "",
    "## Mistakes",
    "",
    ...(() => {
      const wrong = r.results.filter((x) => x.gold !== x.predicted);
      if (!wrong.length) return ["None."];
      const byId = new Map(set.cases.map((c) => [c.id, c]));
      return ["| Case | Label | Model | Why it's labelled that way |", "|---|---|---|---|",
        ...wrong.map((x) => `| ${x.id} (${x.category}) | ${SHORT[x.gold]} | ${SHORT[x.predicted]} | ${byId.get(x.id)!.why.replace(/\|/g, "\\|")} |`)];
    })(),
    "",
    "## How the labels were set",
    "",
    ...VERDICTS.map((v) => `- **${SHORT[v]}:** ${set.policy[v]}`),
    "",
  ];
  return lines.filter((l, i) => l !== "" || lines[i - 1] !== "").join("\n");
}

export { eligibleForAi };
