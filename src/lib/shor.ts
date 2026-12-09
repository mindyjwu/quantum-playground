/**
 * Shor's algorithm for small numbers, simulated exactly.
 *
 * The quantum part of Shor is period finding: put a t-qubit counting register in an even superposition of x,
 * compute f(x) = aˣ mod N into a second register, apply the quantum Fourier transform (QFT) to the counting
 * register, and measure it. We simulate that state exactly: for each value f of the work register, the counting
 * register holds an even superposition of the x with aˣ mod N = f, and the QFT is a discrete Fourier transform
 * of those amplitudes. This is the circuit's math, not a gate-by-gate simulation (the modular-exponentiation
 * circuit alone would need thousands of gates).
 */
import type { StateVector } from "./quantum";

export function gcd(a: number, b: number): number {
  a = Math.abs(a); b = Math.abs(b);
  while (b) [a, b] = [b, a % b];
  return a;
}

/** aᵉ mod n, exact for the small numbers used here. */
export function modPow(a: number, e: number, n: number): number {
  let r = 1 % n, b = a % n;
  while (e > 0) {
    if (e & 1) r = (r * b) % n;
    b = (b * b) % n;
    e = Math.floor(e / 2);
  }
  return r;
}

/** The order r of a mod n: the smallest r ≥ 1 with aʳ ≡ 1 (mod n). Requires gcd(a, n) = 1. */
export function order(a: number, n: number): number {
  if (gcd(a, n) !== 1) throw new Error(`${a} and ${n} share a factor, so there is no period to find`);
  let x = a % n, r = 1;
  while (x !== 1) { x = (x * a) % n; r++; }
  return r;
}

/** Counting-register size Shor recommends: the t with N² ≤ 2ᵗ < 2N². */
export function countingQubits(n: number): number {
  return Math.ceil(Math.log2(n * n));
}

/** Discrete Fourier transform of amplitudes, the QFT's action: |x⟩ → (1/√Q) Σ_y e^{2πi·xy/Q} |y⟩. */
export function qft(v: StateVector): StateVector {
  const q = v.length, s = 1 / Math.sqrt(q);
  const out: StateVector = [];
  for (let y = 0; y < q; y++) {
    let re = 0, im = 0;
    for (let x = 0; x < q; x++) {
      const a = v[x];
      if (a.re === 0 && a.im === 0) continue;
      const th = (2 * Math.PI * ((x * y) % q)) / q, c = Math.cos(th), sn = Math.sin(th);
      re += a.re * c - a.im * sn;
      im += a.re * sn + a.im * c;
    }
    out.push({ re: re * s, im: im * s });
  }
  return out;
}

/** Probability of each counting-register outcome y ∈ [0, 2ᵗ) after the QFT, summed over the work register. */
export function periodFindingDistribution(a: number, n: number, t: number): number[] {
  const q = 2 ** t;
  const branches = new Map<number, number[]>(); // f(x) → the x values that give it
  for (let x = 0; x < q; x++) {
    const f = modPow(a, x, n);
    const list = branches.get(f);
    if (list) list.push(x); else branches.set(f, [x]);
  }
  const probs = new Array<number>(q).fill(0);
  const amp = 1 / Math.sqrt(q);
  for (const xs of branches.values()) {
    const v: StateVector = Array.from({ length: q }, () => ({ re: 0, im: 0 }));
    for (const x of xs) v[x] = { re: amp, im: 0 }; // the counting register, given this work-register value
    qft(v).forEach((c, y) => { probs[y] += c.re * c.re + c.im * c.im; });
  }
  return probs;
}

/** Continued-fraction convergents p/q of num/den, in order. */
export function convergents(num: number, den: number): { p: number; q: number }[] {
  const out: { p: number; q: number }[] = [];
  let [h0, h1, k0, k1] = [0, 1, 1, 0];
  let x = num, y = den;
  while (y !== 0) {
    const a = Math.floor(x / y);
    [h0, h1] = [h1, a * h1 + h0];
    [k0, k1] = [k1, a * k1 + k0];
    out.push({ p: h1, q: k1 });
    [x, y] = [y, x - a * y];
  }
  return out;
}

/**
 * The classical step after measuring y: y/2ᵗ ≈ s/r, so the continued-fraction denominators of y/2ᵗ are candidates
 * for the period r. When y/2ᵗ ≈ s/r with s sharing a factor with r, the fraction reduces and gives a divisor of r,
 * so (a standard trick) we also try small multiples of each candidate. Returns the smallest q < N with aᑫ ≡ 1, or null.
 */
export function periodFromMeasurement(y: number, t: number, a: number, n: number): number | null {
  if (y === 0) return null;
  for (const { q } of convergents(y, 2 ** t)) {
    if (q >= n) break;
    for (let m = q; m > 0 && m < n; m += q) if (modPow(a, m, n) === 1) return m;
  }
  return null;
}

/** Exact chance that one run (random base a, one measurement) ends with the factors of N. */
export function successRate(n: number): number {
  const t = countingQubits(n), bases = coprimeBases(n);
  let total = 0;
  for (const a of bases) {
    const r = order(a, n);
    if (!factorsFromPeriod(a, n, r).ok) continue;
    total += periodFindingDistribution(a, n, t).reduce((s, v, y) => s + (periodFromMeasurement(y, t, a, n) === r ? v : 0), 0);
  }
  return total / bases.length;
}

export type FactorResult =
  | { ok: true; r: number; half: number; factors: [number, number] }
  | { ok: false; r: number; reason: "odd-period" | "trivial-root" };

/** With the period r in hand: if r is even and a^{r/2} ≢ −1 (mod N), gcd(a^{r/2} ± 1, N) are factors. */
export function factorsFromPeriod(a: number, n: number, r: number): FactorResult {
  if (r % 2 !== 0) return { ok: false, r, reason: "odd-period" };
  const half = modPow(a, r / 2, n);
  if (half === n - 1) return { ok: false, r, reason: "trivial-root" };
  const f1 = gcd(half - 1, n), f2 = gcd(half + 1, n);
  return { ok: true, r, half, factors: [Math.min(f1, f2), Math.max(f1, f2)] };
}

/** Draw one outcome from a probability list. */
export function sampleIndex(probs: number[], rng: () => number): number {
  let u = rng(), acc = 0;
  for (let i = 0; i < probs.length; i++) { acc += probs[i]; if (u < acc) return i; }
  return probs.length - 1;
}

/** Bases a in [2, N) with gcd(a, N) = 1 (the ones that need the quantum step). */
export function coprimeBases(n: number): number[] {
  return Array.from({ length: n - 2 }, (_, i) => i + 2).filter((a) => gcd(a, n) === 1);
}
