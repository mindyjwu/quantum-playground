// Generates the demo report shown on the website's Scanner page (apps/web/public/qsafe-demo/).
// Fixed date, --no-git (no commit authors in public files) and a fixed CBOM serial, so the output is reproducible and
// a test can check the committed copy is current. Run: npm run web-demo -w packages/scanner
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main } from "../src/cli.ts";
import { portfolioCsv, portfolioHtml, portfolioMarkdown } from "../src/output/portfolio-formats.ts";
import { progressHtml, progressMarkdown } from "../src/output/progress-formats.ts";
import { buildPortfolio } from "../src/portfolio.ts";
import type { Plan } from "../src/plan.ts";
import { compareSnapshots } from "../src/progress.ts";
import { DEMO_QUARTERS, demoRepoAt } from "./demo-progress.ts";

export const DEMO_DATE = new Date("2026-12-10T12:00:00Z");
export const DEMO_SERIAL = "00000000-0000-4000-8000-00000000d3e0";
const HERE = new URL(".", import.meta.url).pathname;
export const FIXTURES = join(HERE, "..", "fixtures");
export const WEB_DEMO_DIR = join(HERE, "..", "..", "..", "apps", "web", "public", "qsafe-demo");

/** Build the demo report files in memory: name -> contents. */
export async function buildWebDemo(): Promise<Map<string, string>> {
  const out = mkdtempSync(join(tmpdir(), "qsafe-web-demo-"));
  const log = console.log, err = console.error;
  console.log = () => {}; console.error = () => {};
  try {
    const code = await main(["scan", join(FIXTURES, "acme-bank"), "--sector", "bank", "--no-git", "--contracts", join(FIXTURES, "contracts"), "--out", out, "--quiet", "--format", "json,cbom,csv,md,html,ciso,patch,ics"], { now: DEMO_DATE });
    if (code !== 0) throw new Error(`scan exited with ${code}`);
  } finally { console.log = log; console.error = err; }
  const files = new Map<string, string>();
  for (const name of readdirSync(out).sort()) {
    let body = readFileSync(join(out, name), "utf8");
    if (name === "cbom.cdx.json") { const j = JSON.parse(body); j.serialNumber = `urn:uuid:${DEMO_SERIAL}`; j.metadata.timestamp = DEMO_DATE.toISOString(); body = JSON.stringify(j, null, 2); }
    files.set(name, body);
  }
  rmSync(out, { recursive: true, force: true });
  for (const [name, body] of await buildProgressDemo()) files.set(name, body);
  for (const [name, body] of await buildPortfolioDemo()) files.set(name, body);
  return files;
}

/** Three quarterly scans of the demo bank (see demo-progress.ts), compared. */
export async function buildProgressDemo(): Promise<Map<string, string>> {
  const plans: Plan[] = [];
  const log = console.log, err = console.error;
  console.log = () => {}; console.error = () => {};
  try {
    for (let n = 0; n < DEMO_QUARTERS.length; n++) {
      const repo = demoRepoAt(join(FIXTURES, "acme-bank"), n), out = mkdtempSync(join(tmpdir(), "qsafe-web-demo-q"));
      const code = await main(["scan", repo, "--sector", "bank", "--no-git", "--contracts", join(FIXTURES, "contracts"), "--out", out, "--quiet", "--format", "json"], { now: DEMO_QUARTERS[n].date });
      if (code !== 0) throw new Error(`scan of quarter ${n} exited with ${code}`);
      plans.push(JSON.parse(readFileSync(join(out, "plan.json"), "utf8")));
      rmSync(out, { recursive: true, force: true });
      rmSync(join(repo, ".."), { recursive: true, force: true });
    }
  } finally { console.log = log; console.error = err; }
  const progress = compareSnapshots(plans.map((plan, n) => ({ plan, label: DEMO_QUARTERS[n].label })));
  return new Map([
    ["progress.json", JSON.stringify({ ...progress, story: DEMO_QUARTERS.map((q) => ({ label: q.label, story: q.story })) }, null, 2)],
    ["progress.md", progressMarkdown(progress)],
    ["progress.html", progressHtml(progress)],
  ]);
}

/** The demo bank, the polyglot fixture and a small mobile gateway that shares a certificate with the bank, rolled up. */
export const DEMO_PORTFOLIO = [
  { name: "acme-bank", team: "Core Banking" }, { name: "polyglot", team: "Platform" }, { name: "mobile-gateway", team: "Mobile" },
] as const;
export async function buildPortfolioDemo(): Promise<Map<string, string>> {
  const inputs = [];
  const log = console.log, err = console.error;
  console.log = () => {}; console.error = () => {};
  try {
    for (const r of DEMO_PORTFOLIO) {
      const out = mkdtempSync(join(tmpdir(), "qsafe-web-demo-p"));
      const code = await main(["scan", join(FIXTURES, r.name), "--sector", "bank", "--no-git", "--out", out, "--quiet", "--format", "json"], { now: DEMO_DATE });
      if (code !== 0) throw new Error(`scan of ${r.name} exited with ${code}`);
      // No reportDir: the website publishes the roll-up only, not every repository's full report.
      inputs.push({ name: r.name, team: r.team, plan: JSON.parse(readFileSync(join(out, "plan.json"), "utf8")) as Plan, source: "scanned" as const });
      rmSync(out, { recursive: true, force: true });
    }
  } finally { console.log = log; console.error = err; }
  const p = buildPortfolio(inputs, { now: DEMO_DATE });
  return new Map([
    ["portfolio.json", JSON.stringify(p, null, 2)], ["portfolio.md", portfolioMarkdown(p)], ["portfolio.html", portfolioHtml(p)], ["portfolio.csv", portfolioCsv(p)],
  ]);
}

if (process.argv[1] && /web-demo\.ts$/.test(process.argv[1])) {
  const files = await buildWebDemo();
  rmSync(WEB_DEMO_DIR, { recursive: true, force: true });
  mkdirSync(WEB_DEMO_DIR, { recursive: true });
  for (const [name, body] of files) writeFileSync(join(WEB_DEMO_DIR, name), body);
  console.log(`Wrote ${files.size} files to ${WEB_DEMO_DIR}`);
}
