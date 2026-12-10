import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { scanFiles } from "@qsafe/browser";
import { SAMPLES } from "@/components/scanner/ScannerApp";

const DEMO = path.resolve(__dirname, "../public/qsafe-demo");

describe("Scanner page", () => {
  it("every sample snippet produces findings", () => {
    for (const s of SAMPLES) expect(scanFiles([{ path: s.path, text: s.text }]).findings.length, s.label).toBeGreaterThan(0);
  });

  it("ships every demo report the page links to", () => {
    for (const f of ["plan.json", "migration-plan.html", "ciso-summary.html", "migration-plan.csv", "migration-plan.md", "cbom.cdx.json"]) expect(existsSync(path.join(DEMO, f)), f).toBe(true);
    const plan = JSON.parse(readFileSync(path.join(DEMO, "plan.json"), "utf8"));
    expect(plan.sector.id).toBe("bank");
    expect(plan.contracts.scanned).toBe(5);
  });
});
