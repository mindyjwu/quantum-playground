import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { assertNoSecrets, type JsonRequest, type LlmProvider } from "../src/ai/provider.js";
import { buildEvalItems, caseFinding, eligibleForAi, evaluateProvider, loadVerdictSet, rulesOnly, scoreVerdicts, VERDICTS, verdictReportMarkdown, type CaseResult, type Verdict, type VerdictSet } from "../src/ai/verdict-eval.js";
import { main } from "../src/cli.js";
import { startSimulatedOllama, SIM_MODEL, type SimServer } from "../scripts/ollama-sim.js";

const CASES = new URL("../fixtures/ai-verdicts.json", import.meta.url).pathname;
const SET = loadVerdictSet(CASES);
const tmp = () => mkdtempSync(join(tmpdir(), "qsafe-ai-eval-"));

/** A provider that answers each ref with whatever `pick` returns for its case. */
function answering(pick: (gold: Verdict, ref: string) => Verdict | undefined, set: VerdictSet = SET): LlmProvider & { calls: JsonRequest[] } {
  const { caseOf } = buildEvalItems(set.cases);
  const calls: JsonRequest[] = [];
  return {
    id: "fake", model: "fake-1", local: true, calls,
    async generateJson(req) {
      calls.push(req);
      const items = JSON.parse(req.user.slice(req.user.indexOf("["))) as { ref: string }[];
      return {
        items: items.flatMap((i) => {
          const v = pick(caseOf.get(i.ref)!.gold, i.ref);
          return v ? [{ ref: i.ref, verdict: v, explanation: "x", steps: ["a"], effort_size: "S", effort_days_low: 1, effort_days_high: 1 }] : [];
        }),
      };
    },
  };
}

describe("the labelled set", () => {
  it("has unique ids, valid labels, a reason for each, and a policy for each verdict", () => {
    expect(new Set(SET.cases.map((c) => c.id)).size).toBe(SET.cases.length);
    for (const c of SET.cases) {
      expect(VERDICTS).toContain(c.gold);
      expect(c.why.trim().length, c.id).toBeGreaterThan(5);
    }
    for (const v of VERDICTS) expect(SET.policy[v]).toBeTruthy();
    const count = (v: Verdict) => SET.cases.filter((c) => c.gold === v).length;
    expect([count("confirmed"), count("likely-false-positive"), count("needs-review")]).toEqual([31, 19, 8]);
  });

  it("every case is found by the stated rule and is a finding the AI is allowed to see", () => {
    for (const c of SET.cases) {
      const f = caseFinding(c);
      expect(f.ruleId, c.id).toBe(c.rule);
      expect(eligibleForAi(f), c.id).toBe(true);
    }
  });

  it("contains nothing secret-shaped", () => {
    expect(() => assertNoSecrets(JSON.stringify(SET))).not.toThrow();
  });

  it("hides the labels from the model: neutral refs, shuffled, no case ids or reasons", () => {
    const { items } = buildEvalItems(SET.cases);
    expect(items.map((i) => i.ref)).toEqual(items.map((_, n) => `R${n + 1}`));
    const text = JSON.stringify(items);
    for (const c of SET.cases) expect(text).not.toContain(c.why);
    expect(text).not.toMatch(/"(c|f|n)\d\d"/);
    expect(text).not.toMatch(/false.positive|needs.review/i);
    // Shuffled: labels don't come in blocks, and the same seed gives the same order.
    const golds = buildEvalItems(SET.cases).items.map((i) => i.ref);
    expect(golds).toEqual(items.map((i) => i.ref));
    const { caseOf } = buildEvalItems(SET.cases);
    const firstTen = items.slice(0, 10).map((i) => caseOf.get(i.ref)!.gold);
    expect(new Set(firstTen).size).toBeGreaterThan(1);
  });
});

describe("scoring", () => {
  const r = (gold: Verdict, predicted: Verdict | "no-answer", category = "x"): CaseResult => ({ id: `${gold}-${predicted}`, category, gold, predicted });

  it("counts real issues dismissed, false positives caught and dismissal precision", () => {
    const s = scoreVerdicts([
      r("confirmed", "confirmed"), r("confirmed", "likely-false-positive"), r("confirmed", "needs-review"), r("confirmed", "no-answer"),
      r("likely-false-positive", "likely-false-positive"), r("likely-false-positive", "confirmed"),
      r("needs-review", "likely-false-positive"), r("needs-review", "needs-review"),
    ]);
    expect(s.total).toBe(8);
    expect(s.answered).toBe(7);
    expect(s.accuracy).toBeCloseTo(3 / 8);
    expect(s.realDismissed).toEqual({ count: 1, of: 4, rate: 0.25 });
    expect(s.falsePositivesCaught).toEqual({ count: 1, of: 2, rate: 0.5 });
    expect(s.dismissPrecision).toBeCloseTo(1 / 3);
    expect(s.confusion.confirmed["no-answer"]).toBe(1);
  });

  it("the rules-only baseline dismisses nothing and catches nothing", () => {
    const s = scoreVerdicts(rulesOnly(SET.cases));
    expect(s.realDismissed.count).toBe(0);
    expect(s.falsePositivesCaught.count).toBe(0);
    expect(s.accuracy).toBeCloseTo(31 / 58);
  });
});

describe("evaluating a provider", () => {
  it("a perfect reviewer scores 100% and dismisses nothing real", async () => {
    const res = await evaluateProvider(SET, answering((g) => g));
    expect(res.score.accuracy).toBe(1);
    expect(res.score.realDismissed.count).toBe(0);
    expect(res.score.falsePositivesCaught.rate).toBe(1);
    expect(res.requests).toHaveLength(3);
  });

  it("an always-dismiss reviewer is caught by the key metric", async () => {
    const res = await evaluateProvider(SET, answering(() => "likely-false-positive"));
    expect(res.score.realDismissed).toEqual({ count: 31, of: 31, rate: 1 });
    expect(res.score.dismissPrecision).toBeCloseTo(19 / 58);
  });

  it("an always-confirm reviewer matches the rules-only baseline", async () => {
    const res = await evaluateProvider(SET, answering(() => "confirmed"));
    expect(res.score.accuracy).toBeCloseTo(res.baseline.accuracy);
  });

  it("cases the model skips count as unanswered, not as right", async () => {
    let n = 0;
    const res = await evaluateProvider(SET, answering((g) => (n++ % 2 ? g : undefined)));
    expect(res.score.answered).toBe(29);
    expect(res.score.accuracy).toBeCloseTo(29 / 58);
  });

  it("a provider error stops the run and keeps what it has", async () => {
    const good = answering((g) => g);
    let calls = 0;
    const p: LlmProvider = { ...good, async generateJson(req) { if (++calls > 1) throw new Error("rate limited"); return good.generateJson(req); } };
    const res = await evaluateProvider(SET, p);
    expect(res.error).toBe("rate limited");
    expect(res.score.answered).toBe(20);
  });

  it("a dry run builds the requests and sends nothing", async () => {
    const p = answering((g) => g);
    const spy = vi.spyOn(p, "generateJson");
    const res = await evaluateProvider(SET, p, { dryRun: true });
    expect(spy).not.toHaveBeenCalled();
    expect(res.requests).toHaveLength(3);
    expect(res.score.answered).toBe(0);
  });

  it("a credential in a custom case is masked before anything is sent", async () => {
    const leaky: VerdictSet = { ...SET, cases: [{ ...SET.cases[0], code: `${SET.cases[0].code} // AKIAIOSFODNN7EXAMPLE` }] };
    const p = answering((g) => g, leaky);
    await evaluateProvider(leaky, p);
    const sent = JSON.stringify(p.calls);
    expect(sent).not.toContain("AKIAIOSFODNN7EXAMPLE");
    expect(sent).toContain("redacted");
  });

  it("the report shows the comparison, the confusion matrix and each mistake with its reason", async () => {
    const res = await evaluateProvider(SET, answering((g) => (g === "needs-review" ? "confirmed" : g)));
    const md = verdictReportMarkdown(res, SET);
    expect(md).toContain("Real issues dismissed as false positives");
    expect(md).toContain("Confusion matrix");
    const n01 = SET.cases.find((c) => c.id === "n01")!;
    expect(md).toContain(n01.why);
  });
});

describe("against the simulated local model", () => {
  let sim: SimServer;
  beforeAll(async () => { sim = await startSimulatedOllama(); });
  afterAll(async () => { await sim.close(); });

  it("qsafe eval-ai writes both reports and passes a zero-dismissal gate", async () => {
    const out = tmp();
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await main(["eval-ai", "--provider", "ollama", "--model", SIM_MODEL, "--ollama-host", sim.url, "--out", out, "--max-dismissed", "0"])).toBe(0);
    } finally { log.mockRestore(); err.mockRestore(); }
    const json = JSON.parse(readFileSync(join(out, "ai-eval.json"), "utf8"));
    expect(json).toMatchObject({ provider: "ollama", model: SIM_MODEL, local: true });
    expect(json.score.answered).toBe(58);
    expect(json.score.realDismissed.count).toBe(0);
    expect(json.requests).toBeUndefined();
    expect(readFileSync(join(out, "ai-eval.md"), "utf8")).toContain("ollama (qsafe-simulated)");
  });
});

describe("qsafe eval-ai command", () => {
  const quiet = async (args: string[], provider?: () => Promise<LlmProvider>) => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    try { return await main(args, provider ? { provider } : {}); } finally { log.mockRestore(); err.mockRestore(); }
  };

  it("fails the gate when too many real issues are dismissed", async () => {
    expect(await quiet(["eval-ai", "--out", tmp(), "--max-dismissed", "0.05"], async () => answering(() => "likely-false-positive"))).toBe(1);
    expect(await quiet(["eval-ai", "--out", tmp(), "--max-dismissed", "0.05"], async () => answering((g) => g))).toBe(0);
  });

  it("fails the gate when cases go unanswered", async () => {
    expect(await quiet(["eval-ai", "--out", tmp(), "--max-dismissed", "1"], async () => answering(() => undefined))).toBe(1);
  });

  it("--dry-run writes the exact requests and never creates a provider", async () => {
    const out = tmp();
    const provider = vi.fn();
    expect(await quiet(["eval-ai", "--dry-run", "--out", out], provider)).toBe(0);
    expect(provider).not.toHaveBeenCalled();
    const dry = JSON.parse(readFileSync(join(out, "ai-eval-requests.json"), "utf8"));
    expect(dry.requests).toHaveLength(3);
  });

  it("reads a custom labelled set and rejects bad options", async () => {
    const out = tmp();
    const file = join(out, "mine.json");
    writeFileSync(file, JSON.stringify({ policy: SET.policy, cases: SET.cases.slice(0, 4) }));
    expect(await quiet(["eval-ai", "--cases", file, "--out", out], async () => answering((g) => g))).toBe(0);
    expect(JSON.parse(readFileSync(join(out, "ai-eval.json"), "utf8")).score.total).toBe(4);
    expect(await quiet(["eval-ai", "--max-dismissed", "5"])).toBe(2);
    expect(await quiet(["eval-ai", "--cases", join(out, "missing.json")])).toBe(2);
  });
});
