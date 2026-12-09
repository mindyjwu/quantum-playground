import { describe, expect, it } from "vitest";
import { ALL_FACTS, DEADLINES, MIGRATIONS, MYTHS, STANDARDS, fact } from "@/data/pqc";
import { FACTS } from "@/data/pqc-facts";
import { MODULES } from "@/data/modules";

const referenced = [
  ...STANDARDS.flatMap((s) => [s.statusFact, ...s.params.map((p) => p.fact), ...(s.baseline ? [s.baseline.fact] : [])]),
  ...MIGRATIONS.flatMap((m) => m.facts),
  ...DEADLINES.map((d) => d.fact),
];

describe("PQC facts registry", () => {
  it("every referenced fact exists", () => {
    for (const id of referenced) expect(FACTS[id], id).toBeDefined();
    expect(() => fact("nope")).toThrow();
  });
  it("every fact has an https source and a check date", () => {
    for (const f of ALL_FACTS) {
      expect(f.url, f.id).toMatch(/^https:\/\//);
      expect(f.checked, f.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
  it("verified facts quote their source", () => {
    for (const f of ALL_FACTS.filter((x) => x.status === "verified")) expect(f.quote.length, f.id).toBeGreaterThan(10);
  });
  it("contradicted claims are never used as facts, only as myths", () => {
    for (const id of referenced) expect(fact(id).status, id).not.toBe("contradicted");
    for (const m of MYTHS) expect(fact(m.fact).status).toBe("contradicted");
  });
  it("final standards and every size come from verified sources", () => {
    for (const s of STANDARDS) {
      if (s.final) expect(fact(s.statusFact).status, s.id).toBe("verified");
      for (const p of s.params) expect(fact(p.fact).status, p.name).toBe("verified");
    }
  });
  it("sizes in the table match the numbers in the quoted source", () => {
    for (const s of STANDARDS) for (const p of s.params) {
      const f = fact(p.fact);
      for (const z of p.sizes) expect(f.value.replace(/(\d) (\d{3})/g, "$1$2"), `${p.name} ${z.label}`).toContain(String(z.bytes));
    }
  });
  it("standards without a published document show no sizes", () => {
    for (const s of STANDARDS.filter((x) => !x.final)) expect(s.params, s.id).toHaveLength(0);
  });
  it("mandate deadlines say who they apply to", () => {
    for (const d of DEADLINES.filter((x) => x.kind === "mandate")) expect(d.applies, d.what).toBeTruthy();
  });
  it("deadline text admits it when the fact is unverified", () => {
    for (const d of DEADLINES.filter((x) => fact(x.fact).status !== "verified"))
      expect(d.what, d.what).toMatch(/not checked|could not confirm|couldn't confirm|reported/i);
  });
  it("the PQC module wires one demo per lesson", () => {
    const pqc = MODULES.find((m) => m.slug === "pqc")!;
    expect(pqc.lessons.map((l) => l.demo)).toEqual(["standards", "migration", "deadlines"]);
  });
});

describe("docs/sources.md", () => {
  it("lists every fact (regenerate with node scripts/gen-sources.mjs)", async () => {
    const { readFileSync } = await import("node:fs");
    const md = readFileSync(new URL("../../../docs/sources.md", import.meta.url), "utf8");
    for (const id of Object.keys(FACTS)) expect(md, id).toContain(`\`${id}\``);
  });
});
