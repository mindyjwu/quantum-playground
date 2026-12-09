import { describe, expect, it } from "vitest";
import {
  convergents, coprimeBases, countingQubits, factorsFromPeriod, gcd, modPow, order, periodFindingDistribution,
  periodFromMeasurement, qft, sampleIndex, successRate,
} from "@/lib/shor";
import { keySearchCost, optimalIterations, parallelGroverLog2, runGrover, successFormula, successProbability, uniform } from "@/lib/grover";
import { mosca } from "@/lib/mosca";
import { applySingle, GATES, zeroState } from "@/lib/quantum";
import { mulberry32 } from "@/lib/stars";

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe("Shor: number theory", () => {
  it("modPow, gcd and order", () => {
    expect(modPow(7, 4, 15)).toBe(1);
    expect(modPow(2, 10, 1000)).toBe(24);
    expect(gcd(48, 18)).toBe(6);
    expect(order(7, 15)).toBe(4);
    expect(order(2, 15)).toBe(4);
    expect(order(2, 21)).toBe(6);
    expect(order(4, 15)).toBe(2);
    expect(() => order(3, 15)).toThrow();
  });
  it("counting register: N² ≤ 2ᵗ < 2N²", () => {
    for (const n of [15, 21, 35]) {
      const t = countingQubits(n);
      expect(2 ** t).toBeGreaterThanOrEqual(n * n);
      expect(2 ** t).toBeLessThan(2 * n * n);
    }
    expect(countingQubits(15)).toBe(8);
    expect(countingQubits(21)).toBe(9);
  });
  it("continued fractions of 192/256 = 3/4", () => {
    expect(convergents(192, 256).at(-1)).toEqual({ p: 3, q: 4 });
    expect(convergents(43, 30).map((c) => `${c.p}/${c.q}`)).toEqual(["1/1", "3/2", "10/7", "43/30"]);
  });
  it("factors from the period, including the two ways it can fail", () => {
    expect(factorsFromPeriod(7, 15, 4)).toEqual({ ok: true, r: 4, half: 4, factors: [3, 5] });
    expect(factorsFromPeriod(2, 21, 6)).toMatchObject({ ok: true, factors: [3, 7] });
    expect(factorsFromPeriod(2, 15, 3)).toMatchObject({ ok: false, reason: "odd-period" });
    expect(factorsFromPeriod(14, 15, 2)).toMatchObject({ ok: false, reason: "trivial-root" }); // 14 ≡ −1 mod 15
  });
});

describe("Shor: the quantum step, simulated", () => {
  it("our QFT matches the gate-level simulator on 1 qubit (where QFT = H)", () => {
    const v = qft(zeroState(1));
    const h = applySingle(zeroState(1), 1, 0, GATES.H);
    v.forEach((c, i) => { expect(c.re).toBeCloseTo(h[i].re, 12); expect(c.im).toBeCloseTo(h[i].im, 12); });
  });
  it("QFT preserves normalization", () => {
    const rnd = mulberry32(5);
    const raw = Array.from({ length: 16 }, () => ({ re: rnd() - 0.5, im: rnd() - 0.5 }));
    const norm = Math.sqrt(sum(raw.map((c) => c.re ** 2 + c.im ** 2)));
    const v = raw.map((c) => ({ re: c.re / norm, im: c.im / norm }));
    expect(sum(qft(v).map((c) => c.re ** 2 + c.im ** 2))).toBeCloseTo(1, 12);
  });
  it("N = 15, a = 7: four sharp peaks at multiples of 2ᵗ/r = 64", () => {
    const p = periodFindingDistribution(7, 15, 8);
    expect(sum(p)).toBeCloseTo(1, 10);
    for (const y of [0, 64, 128, 192]) expect(p[y]).toBeCloseTo(0.25, 10);
    expect(p.filter((x) => x > 1e-9)).toHaveLength(4);
  });
  it("N = 21, a = 2 (period 6, which does not divide 2ᵗ): peaks near multiples of 2ᵗ/6, and they recover r", () => {
    const t = countingQubits(21), p = periodFindingDistribution(2, 21, t);
    expect(sum(p)).toBeCloseTo(1, 10);
    const top = p.map((v, y) => ({ v, y })).sort((a, b) => b.v - a.v).slice(0, 6).map((o) => o.y).sort((a, b) => a - b);
    top.forEach((y, s) => expect(Math.abs(y - (s * 2 ** t) / 6)).toBeLessThanOrEqual(1));
    // Shor's guarantee: most measurements are within ½ of some s·2ᵗ/r; the coprime-s ones give r directly
    const hits = p.reduce((acc, v, y) => acc + (periodFromMeasurement(y, t, 2, 21) === 6 ? v : 0), 0);
    expect(hits).toBeGreaterThan(0.25);
  });
  it("one run succeeds only part of the time (exact rates); failures are y = 0, odd periods, or a^{r/2} ≡ −1", () => {
    // 15: bases with r = 4 succeed on y = 64, 128 or 192 (3/4); r = 2 bases on y = 128 (1/2); a = 14 never: (4·¾ + 2·½)/7
    expect(successRate(15)).toBeCloseTo(4 / 7, 10);
    expect(successRate(21)).toBeGreaterThan(0.3);
    expect(successRate(21)).toBeLessThan(0.5);
  });
  it("simulated runs agree with the exact rate, and a handful of retries always factor", () => {
    for (const n of [15, 21]) {
      const t = countingQubits(n), bases = coprimeBases(n);
      const dist = new Map(bases.map((a) => [a, periodFindingDistribution(a, n, t)]));
      const attempt = (rnd: () => number) => {
        const a = bases[Math.floor(rnd() * bases.length)];
        const r = periodFromMeasurement(sampleIndex(dist.get(a)!, rnd), t, a, n);
        const f = r ? factorsFromPeriod(a, n, r) : null;
        return !!f && f.ok && f.factors[0] > 1 && f.factors[0] * f.factors[1] === n;
      };
      let ok = 0, worstTries = 0;
      for (let s = 1; s <= 400; s++) {
        const rnd = mulberry32(s);
        if (attempt(rnd)) ok++;
        let tries = 1; while (!attempt(rnd)) tries++;
        worstTries = Math.max(worstTries, tries);
      }
      expect(Math.abs(ok / 400 - successRate(n))).toBeLessThan(0.08);
      expect(worstTries).toBeLessThan(20);
    }
  });
});

describe("Grover", () => {
  it("one iteration finds the marked item among 4 with certainty", () => {
    expect(successProbability(runGrover(2, new Set([3]), 1), new Set([3]))).toBeCloseTo(1, 12);
  });
  it("simulation matches sin²((2k+1)θ) for every k", () => {
    for (const n of [3, 5, 6]) for (let k = 0; k <= 8; k++) {
      expect(successProbability(runGrover(n, new Set([1]), k), new Set([1]))).toBeCloseTo(successFormula(2 ** n, 1, k), 10);
    }
  });
  it("overshooting makes it worse: past the optimum, probability falls", () => {
    const n = 6, best = optimalIterations(64);
    expect(best).toBe(6);
    const pBest = successProbability(runGrover(n, new Set([9]), best), new Set([9]));
    expect(pBest).toBeGreaterThan(0.99);
    expect(successProbability(runGrover(n, new Set([9]), 2 * best), new Set([9]))).toBeLessThan(0.2);
  });
  it("starting state is even and normalized", () => {
    expect(sum(uniform(4).map((a) => a * a))).toBeCloseTo(1, 12);
  });
  it("key arithmetic: AES-128 → ~2^63.7 Grover iterations, AES-256 → ~2^127.7; parallelism helps only by √P", () => {
    expect(keySearchCost(128).effectiveBits).toBe(64);
    expect(keySearchCost(128).groverLog2).toBeCloseTo(63.65, 2);
    expect(keySearchCost(256).groverLog2).toBeCloseTo(127.65, 2);
    expect(parallelGroverLog2(128, 20)).toBeCloseTo(53.65, 2); // a million machines save only 2^10 each
  });
});

describe("Mosca's inequality", () => {
  it("x + y > z means exposure", () => {
    expect(mosca({ shelfLife: 10, migration: 5, yearsToCrqc: 12 }, 2026)).toEqual({ atRisk: true, exposureYears: 3, slackYears: 0, finishMigrationBy: 2028, startBy: 2023 });
    expect(mosca({ shelfLife: 2, migration: 3, yearsToCrqc: 15 }, 2026)).toMatchObject({ atRisk: false, exposureYears: 0, slackYears: 10, startBy: 2036 });
    expect(mosca({ shelfLife: 5, migration: 5, yearsToCrqc: 10 }, 2026).atRisk).toBe(false); // equality is the edge, not a breach
  });
});
