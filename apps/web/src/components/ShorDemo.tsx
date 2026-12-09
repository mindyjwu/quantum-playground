"use client";
import { useMemo, useState } from "react";
import {
  convergents, coprimeBases, countingQubits, factorsFromPeriod, modPow, periodFindingDistribution, periodFromMeasurement,
  sampleIndex, successRate,
} from "@/lib/shor";
import { pct } from "@/lib/format";

const NUMBERS = [15, 21] as const;
const PALETTE = ["var(--accent)", "var(--teal)", "var(--amber)", "var(--violet)", "var(--rose)", "#7dd3fc", "#fde68a", "#a7f3d0"];

/** Shor's algorithm on 15 or 21: the pattern, the quantum measurement, the classical clean-up, the factors. */
export default function ShorDemo() {
  const [n, setN] = useState<(typeof NUMBERS)[number]>(15);
  const bases = useMemo(() => coprimeBases(n), [n]);
  const [a, setA] = useState(7);
  const [y, setY] = useState<number | null>(null);
  const [runs, setRuns] = useState({ tries: 0, wins: 0 });

  const t = countingQubits(n), q = 2 ** t;
  const probs = useMemo(() => periodFindingDistribution(a, n, t), [a, n, t]);
  const rate = useMemo(() => successRate(n), [n]);
  const seq = useMemo(() => Array.from({ length: 24 }, (_, x) => modPow(a, x, n)), [a, n]);
  const colorOf = useMemo(() => { const m = new Map<number, string>(); for (const v of seq) if (!m.has(v)) m.set(v, PALETTE[m.size % PALETTE.length]); return m; }, [seq]);
  const peak = Math.max(...probs);

  const r = y === null ? null : periodFromMeasurement(y, t, a, n);
  const result = r === null ? null : factorsFromPeriod(a, n, r);
  const won = !!result && result.ok;
  const conv = y === null || y === 0 ? [] : convergents(y, q).filter((c) => c.q < n);

  const pickN = (m: (typeof NUMBERS)[number]) => { setN(m); setA(m === 15 ? 7 : 2); setY(null); setRuns({ tries: 0, wins: 0 }); };
  const pickA = (b: number) => { setA(b); setY(null); };
  const measure = () => {
    const out = sampleIndex(probs, Math.random);
    setY(out);
    const rr = periodFromMeasurement(out, t, a, n), f = rr === null ? null : factorsFromPeriod(a, n, rr);
    setRuns((s) => ({ tries: s.tries + 1, wins: s.wins + (f && f.ok ? 1 : 0) }));
  };
  const randomBase = () => pickA(bases[Math.floor(Math.random() * bases.length)]);

  return (
    <div className="space-y-5" data-testid="shor-demo">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-soft">Number to factor:</span>
        {NUMBERS.map((m) => <button key={m} className="btn" aria-pressed={n === m} onClick={() => pickN(m)}>N = {m}</button>)}
      </div>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Pick a base a">
        <span className="text-sm text-soft">Random base a:</span>
        {bases.map((b) => <button key={b} className="btn !min-h-8 !px-2.5 !py-1 text-sm" aria-pressed={a === b} onClick={() => pickA(b)}>{b}</button>)}
        <button className="btn !min-h-8 !py-1 text-sm" onClick={randomBase}>Pick at random</button>
      </div>

      <div className="card p-4">
        <p className="text-sm font-semibold">1 · The hidden pattern: a<sup>x</sup> mod {n}</p>
        <p className="mt-1 text-sm text-soft">Raise {a} to the powers 0, 1, 2, … and keep the remainder after dividing by {n}. The remainders repeat. Shor's algorithm exists to find how often (the period r) when the number is far too big to list like this.</p>
        <ol className="mono mt-3 flex flex-wrap gap-1.5" aria-label={`Powers of ${a} mod ${n}`}>
          {seq.map((v, x) => (
            <li key={x} className="flex w-10 flex-col items-center rounded-lg border border-line py-1 text-sm" style={{ borderColor: colorOf.get(v), background: `color-mix(in srgb, ${colorOf.get(v)} 14%, transparent)` }}>
              <span className="text-[10px] text-muted">x={x}</span>{v}
            </li>
          ))}
        </ol>
      </div>

      <div className="card p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm font-semibold">2 · The quantum step: measure the counting register</p>
          <button className="btn btn-primary" onClick={measure}>{y === null ? "Run the quantum part" : "Run again"}</button>
        </div>
        <p className="mt-1 text-sm text-soft">
          A {t}-qubit register holds all {q} values of x at once. After computing a<sup>x</sup> mod {n} and a quantum Fourier transform, measuring gives one number y between 0 and {q - 1}. These are its exact odds: peaks sit near multiples of {q}/r.
        </p>
        <svg viewBox={`0 0 ${q} 100`} preserveAspectRatio="none" className="mt-3 h-32 w-full rounded-lg border border-line bg-card2" role="img"
          aria-label={`Probability of each outcome y; ${probs.filter((p) => p > peak / 4).length} peaks${y !== null ? `; measured y = ${y}` : ""}`}>
          {probs.map((p, i) => p > 1e-6 && <rect key={i} x={i} y={100 - (p / peak) * 92} width={Math.max(1, q / 256)} height={(p / peak) * 92} fill={i === y ? "var(--amber)" : "var(--accent)"} />)}
          {y !== null && <line x1={y + 0.5} x2={y + 0.5} y1={0} y2={100} stroke="var(--amber)" strokeWidth={q / 200} strokeDasharray="3 2" />}
        </svg>
        <div className="mono mt-1 flex justify-between text-[11px] text-muted"><span>y = 0</span><span>{q - 1}</span></div>
        {y !== null && <p className="mt-2 text-sm" role="status">Measured <span className="mono text-amber">y = {y}</span> (chance {pct(probs[y])}).</p>}
      </div>

      {y !== null && (
        <div className="card fade-in p-4">
          <p className="text-sm font-semibold">3 · Classical clean-up: turn y into the period, then into factors</p>
          {y === 0 ? (
            <p className="mt-1 text-sm text-soft">y = 0 carries no information about r. This run is wasted; run again.</p>
          ) : (
            <>
              <p className="mt-1 text-sm text-soft">
                y/{q} = {(y / q).toFixed(4)} should be close to a fraction s/r. Continued fractions find the candidates:
                <span className="mono ml-1 text-ink">{conv.map((c) => `${c.p}/${c.q}`).join(", ") || "none below N"}</span>.
              </p>
              <p className="mt-1 text-sm text-soft">
                {r === null ? <>No candidate r with {a}<sup>r</sup> mod {n} = 1. Run again.</> : <>Period found: <span className="mono text-ink">r = {r}</span> (check: {a}<sup>{r}</sup> mod {n} = {modPow(a, r, n)}).</>}
              </p>
              {result && (result.ok ? (
                <p className="mt-2 rounded-lg border border-teal/50 bg-teal/10 p-2 text-sm" data-testid="shor-factors">
                  gcd({a}<sup>{r! / 2}</sup> − 1, {n}) and gcd({a}<sup>{r! / 2}</sup> + 1, {n}) give <span className="mono font-semibold text-teal">{n} = {result.factors[0]} × {result.factors[1]}</span>
                </p>
              ) : (
                <p className="mt-2 rounded-lg border border-amber/50 bg-amber/10 p-2 text-sm">
                  {result.reason === "odd-period" ? `r = ${r} is odd, so the trick needs r/2 and fails. Pick another base and try again.` : `${a}^${r! / 2} ≡ −1 (mod ${n}), which only gives the trivial factors 1 and ${n}. Pick another base.`}
                </p>
              ))}
            </>
          )}
        </div>
      )}

      <p className="text-xs text-muted">
        Runs this session: {runs.tries} · factored: {runs.wins}. One run (random base, one measurement) succeeds about {pct(rate)} of the time for N = {n}; the real algorithm just repeats.
        This simulates the circuit's exact maths, not each gate. Hardware demonstrations on 15 and 21 have used simplified circuits that build in knowledge of the answer; breaking a key like RSA-2048 needs a far larger, error-corrected machine.
      </p>
    </div>
  );
}
