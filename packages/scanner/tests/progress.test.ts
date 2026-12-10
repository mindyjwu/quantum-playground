import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { DEMO_QUARTERS, demoRepoAt } from "../scripts/demo-progress.js";
import { main } from "../src/cli.js";
import { burndownSvg, progressHtml, progressMarkdown } from "../src/output/progress-formats.js";
import type { Plan } from "../src/plan.js";
import { compareSnapshots } from "../src/progress.js";

const FX = new URL("../fixtures/acme-bank", import.meta.url).pathname;
const CONTRACTS = new URL("../fixtures/contracts", import.meta.url).pathname;
const PLANTED: string[] = JSON.parse(readFileSync(new URL("../fixtures/acme-bank.expected.json", import.meta.url), "utf8")).plantedSecrets;
const tmp = () => mkdtempSync(join(tmpdir(), "qsafe-progress-"));
const quiet = () => { vi.spyOn(console, "log").mockImplementation(() => {}); return vi.spyOn(console, "error").mockImplementation(() => {}); };

/** Scan a folder and return its report folder. */
async function scanTo(repo: string, when: Date, extra: string[] = []) {
  const out = tmp();
  const code = await main(["scan", repo, "--no-git", "--quiet", "--out", out, "--format", "json", "--sector", "bank", ...extra], { now: when });
  expect(code).toBe(0);
  return out;
}
const planOf = (dir: string): Plan => JSON.parse(readFileSync(join(dir, "plan.json"), "utf8"));

describe("progress across the demo quarters", () => {
  const reports: string[] = [];
  const repos: string[] = [];
  beforeAll(async () => {
    quiet();
    for (let n = 0; n < DEMO_QUARTERS.length; n++) {
      const repo = demoRepoAt(FX, n);
      repos.push(repo);
      reports.push(await scanTo(repo, DEMO_QUARTERS[n].date, ["--contracts", CONTRACTS]));
    }
    vi.restoreAllMocks();
  });
  afterAll(() => { for (const r of repos) rmSync(join(r, ".."), { recursive: true, force: true }); });

  it("adds up: every baseline finding is fixed or still open, every open finding is carried or new", () => {
    const p = compareSnapshots(reports.map((r) => ({ plan: planOf(r) })));
    expect(p.snapshots.map((s) => s.date)).toEqual(["2026-12-10", "2027-03-15", "2027-06-15"]);
    expect(p.fixed.length + p.carried.length).toBe(p.snapshots[0].open);
    expect(p.carried.length + p.added.length).toBe(p.snapshots[2].open);
    expect(p.snapshots[2].byPriority.P1).toBeLessThan(p.snapshots[0].byPriority.P1);
    for (const b of p.byWave) expect(b.baseline - b.fixed + b.added).toBeGreaterThanOrEqual(0);
    expect(p.byWave.reduce((a, b) => a + b.fixed, 0)).toBe(p.fixed.length);
    expect(p.byOwner.reduce((a, b) => a + b.open, 0)).toBe(p.snapshots[2].open);
    // Every committed secret in the demo was removed in Mar 2027.
    expect(p.fixed.filter((x) => x.risk === "secret-exposed").length).toBe(planOf(reports[0]).items.filter((i) => i.risk === "secret-exposed").length);
    expect(p.warnings).toEqual([]);
  });

  it("sees the SHA-1 that the Mar 2027 export job added, and its fix in Jun 2027", () => {
    const q1 = compareSnapshots([{ plan: planOf(reports[0]) }, { plan: planOf(reports[1]) }]);
    expect(q1.added.map((x) => [x.file, x.ruleId, x.risk])).toEqual([["services/payments/export.py", "py.hashlib", "classically-weak"]]);
    const all = compareSnapshots(reports.map((r) => ({ plan: planOf(r) })));
    expect(all.added).toEqual([]);
    expect(all.lastPeriod.fixed).toBeGreaterThan(0);
  });

  it("an edited line that is better but not fixed stays open instead of counting as fixed plus new", () => {
    const p = compareSnapshots([{ plan: planOf(reports[0]) }, { plan: planOf(reports[1]) }]);
    // HostKeyAlgorithms lost ssh-rsa: weak today -> quantum-vulnerable, still open.
    const host = p.carried.find((x) => x.ruleId === "ssh.HostKeyAlgorithms");
    expect(host?.risk).toBe("quantum-vulnerable");
    expect(p.fixed.some((x) => x.ruleId === "ssh.HostKeyAlgorithms")).toBe(false);
  });

  it("puts scans in date order whatever order they are given in, and the CLI writes all three reports", async () => {
    const forward = compareSnapshots(reports.map((r) => ({ plan: planOf(r) })));
    const shuffled = compareSnapshots([reports[2], reports[0], reports[1]].map((r) => ({ plan: planOf(r) })));
    expect(shuffled).toEqual(forward);
    quiet();
    const out = tmp();
    expect(await main(["compare", reports[2], join(reports[0], "plan.json"), reports[1], "--out", out])).toBe(0);
    vi.restoreAllMocks();
    expect(JSON.parse(readFileSync(join(out, "progress.json"), "utf8"))).toEqual(JSON.parse(JSON.stringify(forward)));
    expect(readFileSync(join(out, "progress.md"), "utf8")).toMatch(/^# QSafe migration progress: 2026-12-10 → 2027-06-15/);
    expect(readFileSync(join(out, "progress.html"), "utf8")).toMatch(/<svg viewBox/);
  });

  it("progress reports carry no snippets or secrets", () => {
    const p = compareSnapshots(reports.map((r) => ({ plan: planOf(r) })));
    const all = JSON.stringify(p) + progressMarkdown(p) + progressHtml(p);
    for (const s of PLANTED) expect(all).not.toContain(s);
    for (const i of planOf(reports[0]).items) if (i.snippet.length > 25) expect(all).not.toContain(i.snippet);
    expect(all).not.toMatch(/\/tmp\/|\/home\//);
  });
});

describe("progress edge cases", () => {
  it("moving code is not progress: blank lines added above every finding change nothing", async () => {
    quiet();
    const repo = demoRepoAt(FX, 0);
    const before = await scanTo(repo, new Date("2027-01-01T00:00:00Z"));
    for (const f of ["services/payments/app.py", "infra/nginx/nginx.conf", "web/src/auth.ts"]) writeFileSync(join(repo, f), "\n\n\n" + readFileSync(join(repo, f), "utf8"));
    const after = await scanTo(repo, new Date("2027-02-01T00:00:00Z"));
    vi.restoreAllMocks();
    const p = compareSnapshots([{ plan: planOf(before) }, { plan: planOf(after) }]);
    expect([p.fixed.length, p.added.length, p.percentFixed]).toEqual([0, 0, 0]);
    rmSync(join(repo, ".."), { recursive: true, force: true });
  });

  it("warns when sectors differ, when dates repeat, and when contracts were left out of the latest scan", async () => {
    quiet();
    const a = await scanTo(FX, new Date("2027-01-01T00:00:00Z"), ["--contracts", CONTRACTS]);
    const b = await scanTo(FX, new Date("2027-01-01T00:00:00Z"));
    const c = await main(["scan", FX, "--no-git", "--quiet", "--out", tmp(), "--format", "json"], { now: new Date("2027-02-01T00:00:00Z") });
    vi.restoreAllMocks();
    expect(c).toBe(0);
    const generic = { ...planOf(b), sector: { ...planOf(b).sector, id: "generic" }, generatedAt: "2027-02-01T00:00:00.000Z" };
    const p = compareSnapshots([{ plan: planOf(a) }, { plan: planOf(b) }, { plan: generic }]);
    expect(p.warnings.join("\n")).toMatch(/different sector profiles[\s\S]*same date[\s\S]*no contract findings/);
  });

  it("the CLI explains bad input with exit code 2", async () => {
    const err = quiet();
    const notPlan = join(tmp(), "plan.json");
    writeFileSync(notPlan, '{"hello":1}');
    expect(await main(["compare", FX])).toBe(2);
    expect(await main(["compare", FX, tmp()])).toBe(2);
    expect(await main(["compare", notPlan, notPlan])).toBe(2);
    vi.restoreAllMocks();
    expect(err.mock.calls.flat().join("\n")).toMatch(/at least two reports[\s\S]*no plan\.json at[\s\S]*is not a QSafe plan\.json/);
    expect(() => compareSnapshots([])).toThrow(/at least two/);
  });

  it("escapes names in HTML and Markdown, and labels the chart for screen readers", () => {
    const item = { id: "Q-1", findingId: "f1", ruleId: "r", file: "<img src=x onerror=alert(1)>.py", line: 1, snippet: "x", what: "RSA | <b>", risk: "quantum-vulnerable", priority: "P2", wave: 1, owner: { owner: "@evil <script>" }, effort: { days: [1, 2] } };
    const plan = (when: string, items: unknown[]) => ({ generatedAt: when, sector: { id: "bank" }, items } as unknown as Plan);
    const p = compareSnapshots([{ plan: plan("2027-01-01T00:00:00Z", []), label: "Q1 <x>" }, { plan: plan("2027-04-01T00:00:00Z", [item]) }]);
    const html = progressHtml(p), md = progressMarkdown(p);
    expect(html).not.toMatch(/<img src=x|<script|RSA \| <b>/);
    expect(html).toContain("&lt;img src=x");
    expect(md).toContain("RSA \\| \\<b\\>");
    expect(md).toContain("@​evil");
    expect(burndownSvg(p)).toMatch(/aria-label="Open findings by priority at each scan: Q1 &lt;x&gt; 0, 2027-04-01 1"/);
  });
});
