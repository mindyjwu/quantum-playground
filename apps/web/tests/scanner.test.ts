import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { assessDependencies, compareSnapshots, scanFiles } from "@qsafe/browser";
import { readPlans } from "@/components/scanner/ProgressView";
import { SAMPLES } from "@/components/scanner/ScannerApp";

const DEMO = path.resolve(__dirname, "../public/qsafe-demo");

describe("Scanner page", () => {
  it("every sample snippet produces findings, or library readiness for a lockfile", () => {
    for (const s of SAMPLES) {
      const r = scanFiles([{ path: s.path, text: s.text }]);
      expect(r.findings.length + assessDependencies(r.dependencies ?? []).length, s.label).toBeGreaterThan(0);
    }
    const req = SAMPLES.find((s) => s.path.endsWith("requirements.txt"))!;
    const libs = assessDependencies(scanFiles([{ path: req.path, text: req.text }]).dependencies ?? []);
    expect(libs.map((l) => `${l.display}:${l.state}`).sort()).toEqual(["Paramiko:partial", "PyJWT:no-pqc", "cryptography (pyca):upgrade"]);
  });

  it("the demo plan answers 'can we migrate yet?' from the demo's lockfiles", () => {
    const plan = JSON.parse(readFileSync(path.join(DEMO, "plan.json"), "utf8"));
    expect(plan.summary.readiness.answer).toMatch(/^Not yet everywhere/);
    expect(plan.libraries.find((l: { name: string }) => l.name === "cryptography").state).toBe("upgrade");
  });

  it("ships every demo report the page links to", () => {
    for (const f of ["plan.json", "migration-plan.html", "ciso-summary.html", "migration-plan.csv", "migration-plan.md", "cbom.cdx.json"]) expect(existsSync(path.join(DEMO, f)), f).toBe(true);
    const plan = JSON.parse(readFileSync(path.join(DEMO, "plan.json"), "utf8"));
    expect(plan.sector.id).toBe("bank");
    expect(plan.contracts.scanned).toBe(5);
  });

  it("ships a progress demo with three quarters, its story, and no contradictions", () => {
    const p = JSON.parse(readFileSync(path.join(DEMO, "progress.json"), "utf8"));
    expect(p.snapshots.map((s: { label: string }) => s.label)).toEqual(["Dec 2026", "Mar 2027", "Jun 2027"]);
    expect(p.story).toHaveLength(3);
    expect(p.fixed.length + p.carried.length).toBe(p.snapshots[0].open);
    expect(p.carried.length + p.added.length).toBe(p.snapshots[2].open);
    expect(p.snapshots[2].byPriority.P1).toBeLessThan(p.snapshots[0].byPriority.P1);
    for (const f of ["progress.html", "progress.md"]) expect(existsSync(path.join(DEMO, f)), f).toBe(true);
  });

  it("compares plan.json files chosen in the page, and rejects files that are not plans", async () => {
    const file = (name: string, text: string) => ({ name, text: async () => text });
    const demo = JSON.parse(readFileSync(path.join(DEMO, "plan.json"), "utf8"));
    const { plans, errors } = await readPlans([file("a.json", "{}"), file("b.json", "not json"), file("plan.json", JSON.stringify(demo))]);
    expect(errors).toEqual(["a.json is not a QSafe plan.json.", "b.json is not valid JSON."]);
    expect(plans).toHaveLength(1);
    const later = { ...demo, generatedAt: "2027-01-01T00:00:00Z", items: demo.items.filter((i: { risk: string }) => i.risk !== "secret-exposed") };
    const p = compareSnapshots([{ plan: later }, { plan: demo }]);
    expect(p.from).toBe("2026-12-10");
    expect(p.fixed.every((x) => x.risk === "secret-exposed")).toBe(true);
    expect(p.fixed.length).toBe(demo.items.filter((i: { risk: string }) => i.risk === "secret-exposed").length);
    expect(p.added).toHaveLength(0);
  });
});
