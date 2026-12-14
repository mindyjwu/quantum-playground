// Generates the demo report shown on the website's Scanner page (apps/web/public/qsafe-demo/).
// Fixed date, --no-git (no commit authors in public files) and a fixed CBOM serial, so the output is reproducible and
// a test can check the committed copy is current. Run: npm run web-demo -w packages/scanner
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main } from "../src/cli.ts";
import { progressHtml, progressMarkdown } from "../src/output/progress-formats.ts";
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

if (process.argv[1] && /web-demo\.ts$/.test(process.argv[1])) {
  const files = await buildWebDemo();
  rmSync(WEB_DEMO_DIR, { recursive: true, force: true });
  mkdirSync(WEB_DEMO_DIR, { recursive: true });
  for (const [name, body] of files) writeFileSync(join(WEB_DEMO_DIR, name), body);
  console.log(`Wrote ${files.size} files to ${WEB_DEMO_DIR}`);
}
