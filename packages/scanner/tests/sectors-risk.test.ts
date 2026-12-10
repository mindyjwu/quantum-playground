import { describe, expect, it } from "vitest";
import { estimateEffort } from "../src/plan.js";
import { priorityOf, scoreFinding, topicsOf } from "../src/risk.js";
import { SECTORS, sectorProfile } from "../src/sectors.js";
import { scanText } from "../src/scan.js";
import type { Finding } from "../src/types.js";

const NOW = new Date("2026-12-10T00:00:00Z");
const one = (file: string, text: string, pick: (f: Finding) => boolean = () => true) => {
  const f = scanText(file, Buffer.from(text), text).find(pick);
  if (!f) throw new Error(`no finding in ${file}`);
  return f;
};
const OFFICIAL = /^https:\/\/(nvlpubs\.nist\.gov|csrc\.nist\.gov|www\.whitehouse\.gov|www\.ecfr\.gov|www\.federalregister\.gov|www\.pcisecuritystandards\.org|eur-lex\.europa\.eu|home\.treasury\.gov|media\.defense\.gov)\//;

describe("sector references", () => {
  const all = Object.values(SECTORS).flatMap((s) => s.refs);

  it("every reference is verified with a quote, or labelled unverified with the reason", () => {
    for (const r of all) {
      expect(r.url, r.id).toMatch(OFFICIAL);
      expect(r.checked, r.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      if (r.status === "verified") expect(r.quote?.length, r.id).toBeGreaterThan(20);
      else expect(r.note?.length, r.id).toBeGreaterThan(20);
    }
  });

  it("only verified references can raise a score or set a deadline", () => {
    for (const s of Object.values(SECTORS)) {
      for (const b of s.boosts) expect(s.refs.find((r) => r.id === b.refId)?.status, `${s.id} boost ${b.refId}`).toBe("verified");
      for (const d of s.deadlines) expect(s.refs.find((r) => r.id === d.refId)?.status, `${s.id} deadline ${d.refId}`).toBe("verified");
    }
  });

  it("labels data shelf life as an assumption, and lets the user override it", () => {
    for (const s of Object.values(SECTORS)) expect(s.shelfLifeBasis).toMatch(/Assumption/);
    expect(sectorProfile("bank", 3)).toMatchObject({ shelfLifeYears: 3, shelfLifeBasis: "Set by you: data stays sensitive for 3 years." });
    expect(sectorProfile("nope").id).toBe("generic");
  });

  it("the federal deadlines are the EO 14412 dates", () => {
    expect(SECTORS.federal.deadlines.map((d) => d.date)).toEqual(["2030-12-31", "2031-12-31"]);
  });
});

describe("risk score", () => {
  const secret = one("app/config.py", 'AWS_KEY = "AKIAIOSFODNN7EXAMPLE"\n', (f) => f.risk === "secret-exposed");
  const weak = one("infra/nginx.conf", "ssl_protocols TLSv1 TLSv1.2;\n", (f) => f.classicallyWeak);
  const kex = one("app/kx.py", "from cryptography.hazmat.primitives.asymmetric import x25519\nk = x25519.X25519PrivateKey.generate()\n", (f) => f.quantumVulnerable);
  const sig = one("app/sig.py", "from cryptography.hazmat.primitives.asymmetric import ed25519\nk = ed25519.Ed25519PrivateKey.generate()\n", (f) => f.quantumVulnerable);

  it("orders exposed secrets above broken crypto above quantum-vulnerable", () => {
    const g = SECTORS.generic;
    const [s, w, q] = [secret, weak, kex].map((f) => scoreFinding(f, g, NOW).score);
    expect(s).toBeGreaterThan(w);
    expect(w).toBeGreaterThan(q);
  });

  it("explains every point: factors add up to the score", () => {
    for (const f of [secret, weak, kex, sig]) for (const s of Object.values(SECTORS)) {
      const r = scoreFinding(f, s, NOW);
      const sum = r.factors.reduce((a, x) => a + x.points, 0);
      expect(r.score).toBe(Math.max(0, Math.min(100, sum)));
      expect(r.priority).toBe(priorityOf(r.score));
    }
  });

  it("separates key exchange (harvest-now-decrypt-later) from signatures", () => {
    expect(topicsOf(kex)).toContain("key-establishment");
    expect(topicsOf(sig)).toContain("signatures");
    expect(topicsOf(sig)).not.toContain("key-establishment");
  });

  it("longer data shelf life and federal deadlines raise key-exchange findings", () => {
    const g = scoreFinding(kex, SECTORS.generic, NOW).score;
    const h = scoreFinding(kex, SECTORS.healthcare, NOW).score;
    const f = scoreFinding(kex, SECTORS.federal, NOW).score;
    expect(h).toBeGreaterThan(g);
    expect(f).toBeGreaterThan(h);
    expect(scoreFinding(kex, SECTORS.bank, NOW).score).toBe(scoreFinding(kex, sectorProfile("generic", 10), NOW).score);
  });

  it("halves the score for low-confidence (test path) findings and says why", () => {
    const t = one("tests/test_keys.py", 'AWS_KEY = "AKIAIOSFODNN7EXAMPLE"\n', (f) => f.risk === "secret-exposed");
    const r = scoreFinding(t, SECTORS.generic, NOW);
    expect(r.factors.at(-1)!.label).toMatch(/Low detection confidence \(test or example path\)/);
    expect(r.score).toBe(45);
  });

  it("puts priority thresholds at 75 / 55 / 30", () => {
    expect([100, 75, 74, 55, 54, 30, 29, 0].map(priorityOf)).toEqual(["P1", "P1", "P2", "P2", "P3", "P3", "P4", "P4"]);
  });
});

describe("rule-based effort", () => {
  it("gives small ranges for config changes and secrets, larger for code and certificates", () => {
    expect(estimateEffort(one("app/config.py", 'AWS_KEY = "AKIAIOSFODNN7EXAMPLE"\n', (f) => f.risk === "secret-exposed")).size).toBe("S");
    const cfg = estimateEffort(one("infra/nginx.conf", "ssl_protocols TLSv1 TLSv1.2;\n", (f) => f.classicallyWeak));
    expect(cfg).toMatchObject({ size: "S" });
    const code = estimateEffort(one("app/kx.py", "from cryptography.hazmat.primitives.asymmetric import x25519\nk = x25519.X25519PrivateKey.generate()\n", (f) => f.quantumVulnerable));
    expect(code.size).toBe("M");
    expect(code.days[1]).toBeGreaterThan(cfg.days[1]);
  });
});
