import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fact } from "@/data/pqc";
import { DEMO_DIR, FAQ, PILOT_TEMPLATE, PILOT_URL, PROMISES, REPO_URL, STEPS, demoStats } from "@/data/qsafe-landing";

const web = join(__dirname, "..");
const root = join(web, "..", "..");
const page = readFileSync(join(web, "src/app/qsafe/page.tsx"), "utf8");
const plan = JSON.parse(readFileSync(join(web, "public/qsafe-demo/plan.json"), "utf8"));
const progress = JSON.parse(readFileSync(join(web, "public/qsafe-demo/progress.json"), "utf8"));

describe("QSafe landing page", () => {
  it("takes its numbers from the published demo report", () => {
    const d = demoStats();
    expect(d.findings).toBe(plan.summary.total);
    expect(d.p1).toBe(plan.summary.byPriority.P1);
    expect(d.unowned).toBe(plan.summary.unowned);
    expect(d.progress.fixed).toBe(progress.fixed.length);
    expect(d.progress.percent).toBe(progress.percentFixed);
    expect(d.progress.of).toBe(progress.snapshots[0].open);
    expect(d.progress.p1To).toBeLessThan(d.progress.p1From);
  });

  it("cites only facts that were verified against their source", () => {
    const ids = [...page.matchAll(/fact\("([^"]+)"\)/g)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThanOrEqual(4);
    for (const id of ids) expect(fact(id).status, id).toBe("verified");
  });

  it("links every sample output to a file that exists", () => {
    const hrefs = [...STEPS.map((s) => s.output.href), ...FAQ.flatMap((f) => (f.link ? [f.link.href] : [])), `${DEMO_DIR}/ciso-summary.html`, `${DEMO_DIR}/progress.html`];
    expect(hrefs).toContain(`${DEMO_DIR}/portfolio.html`);
    for (const h of hrefs) expect(existsSync(join(web, "public", h)), h).toBe(true);
  });

  it("sends pilot requests to an issue form that warns it is public and asks for no contact details", () => {
    expect(PILOT_URL).toBe(`${REPO_URL}/issues/new?template=${PILOT_TEMPLATE}`);
    const form = readFileSync(join(root, ".github/ISSUE_TEMPLATE", PILOT_TEMPLATE), "utf8");
    expect(form).toMatch(/public/i);
    expect(form).toMatch(/required: true/);
    expect(form).not.toMatch(/e-?mail|phone/i);
  });

  it("keeps the honest caveats on the page", () => {
    expect(page).toMatch(/fictional/);
    expect(FAQ.map((f) => f.q)).toContain("What doesn't it cover yet?");
    expect(FAQ.find((f) => f.q === "How accurate is it?")!.a).toMatch(/not proof/);
    expect(PROMISES.some((p) => /Ollama/.test(p.text))).toBe(true);
    expect(PROMISES.some((p) => /redacted|masked/i.test(p.title + p.text))).toBe(true);
  });
});
