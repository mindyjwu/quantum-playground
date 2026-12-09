/**
 * Grover's search, simulated exactly on a small state vector, plus the arithmetic for what it means for keys.
 * Amplitudes stay real throughout (the oracle only flips signs), so plain numbers are enough here.
 */

/** Even superposition over 2ⁿ items. */
export const uniform = (n: number): number[] => new Array<number>(2 ** n).fill(1 / Math.sqrt(2 ** n));

/** One Grover iteration: flip the sign of the marked items (oracle), then reflect every amplitude about the mean (diffusion). */
export function groverStep(amps: number[], marked: Set<number>): number[] {
  const flipped = amps.map((a, i) => (marked.has(i) ? -a : a));
  const mean = flipped.reduce((s, a) => s + a, 0) / flipped.length;
  return flipped.map((a) => 2 * mean - a);
}

export function runGrover(n: number, marked: Set<number>, iterations: number): number[] {
  let a = uniform(n);
  for (let k = 0; k < iterations; k++) a = groverStep(a, marked);
  return a;
}

/** Probability of measuring one of the marked items. */
export const successProbability = (amps: number[], marked: Set<number>): number =>
  [...marked].reduce((s, i) => s + amps[i] * amps[i], 0);

/** The textbook formula: with sin θ = √(M/N), after k iterations P = sin²((2k+1)θ). */
export function successFormula(items: number, markedCount: number, k: number): number {
  const th = Math.asin(Math.sqrt(markedCount / items));
  return Math.sin((2 * k + 1) * th) ** 2;
}

/** Best number of iterations: the integer nearest (π/(4θ) − ½), about (π/4)·√(N/M). */
export function optimalIterations(items: number, markedCount = 1): number {
  const th = Math.asin(Math.sqrt(markedCount / items));
  return Math.max(0, Math.round(Math.PI / (4 * th) - 0.5));
}

/**
 * Brute-forcing a k-bit key: a classical search tries about 2^(k−1) keys on average (2^k at worst);
 * Grover needs about (π/4)·2^(k/2) sequential iterations. Returned as log₂ values, since the numbers are astronomical.
 */
export function keySearchCost(keyBits: number) {
  return {
    classicalWorstLog2: keyBits,
    classicalAverageLog2: keyBits - 1,
    groverLog2: keyBits / 2 + Math.log2(Math.PI / 4),
    effectiveBits: keyBits / 2,
  };
}

/**
 * Splitting a Grover search across P machines only cuts each machine's iterations by √P, not P
 * (each runs Grover on 1/P of the key space). Returns log₂ of per-machine iterations.
 */
export const parallelGroverLog2 = (keyBits: number, machinesLog2: number): number =>
  (keyBits - machinesLog2) / 2 + Math.log2(Math.PI / 4);
