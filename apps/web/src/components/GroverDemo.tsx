"use client";
import { useMemo, useState } from "react";
import { groverStep, keySearchCost, optimalIterations, parallelGroverLog2, successProbability, uniform } from "@/lib/grover";
import { pct } from "@/lib/format";

const SIZES = [2, 3, 4, 5, 6] as const;

/** Grover's search on 4–64 items, then what the same square-root speed-up means for AES keys. */
export default function GroverDemo() {
  const [n, setN] = useState<(typeof SIZES)[number]>(4);
  const [target, setTarget] = useState(11);
  const [k, setK] = useState(0);
  const items = 2 ** n, marked = useMemo(() => new Set([target % items]), [target, items]);
  const amps = useMemo(() => { let s = uniform(n); for (let i = 0; i < k; i++) s = groverStep(s, marked); return s; }, [n, k, marked]);
  const p = successProbability(amps, marked), best = optimalIterations(items);

  const pick = (m: (typeof SIZES)[number]) => { setN(m); setK(0); };
  return (
    <div className="space-y-6" data-testid="grover-demo">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-soft">Items to search:</span>
          {SIZES.map((m) => <button key={m} className="btn !min-h-8 !px-2.5 !py-1 text-sm" aria-pressed={n === m} onClick={() => pick(m)}>{2 ** m}</button>)}
          <button className="btn !min-h-8 !py-1 text-sm" onClick={() => { setTarget(Math.floor(Math.random() * items)); setK(0); }}>Hide the answer somewhere else</button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn btn-primary" onClick={() => setK((x) => x + 1)}>Apply one Grover step</button>
          <button className="btn" onClick={() => setK(best)}>Jump to the best number ({best})</button>
          <button className="btn" onClick={() => setK(0)}>Reset</button>
          <span className="mono ml-auto text-sm" role="status" data-testid="grover-status">steps {k} · chance of the right answer {pct(p)}</span>
        </div>
        <svg viewBox={`0 0 ${items} 100`} preserveAspectRatio="none" className="h-32 w-full rounded-lg border border-line bg-card2" role="img"
          aria-label={`Probability of each item after ${k} steps. The marked item has ${pct(p)}.`}>
          {amps.map((a, i) => <rect key={i} x={i + 0.1} width={0.8} y={100 - a * a * 96} height={a * a * 96} fill={marked.has(i) ? "var(--amber)" : "var(--accent)"} />)}
        </svg>
        <p className="text-sm text-soft">
          Each step flips the sign of the right answer, then reflects every amplitude about the average, so the right answer grows a little each time.
          About {best} steps (≈ π/4 × √{items}) are best; {k > best ? <span className="text-amber">you've gone past it, and the chance is falling again.</span> : "go past that and the chance falls again."} A classical search needs about {items / 2} looks on average.
        </p>
      </div>
      <KeyStrength />
    </div>
  );
}

function KeyStrength() {
  const [bits, setBits] = useState(128);
  const [machines, setMachines] = useState(0); // log₂ of machines
  const c = keySearchCost(bits);
  const par = parallelGroverLog2(bits, machines);
  const fmt = (log2: number) => <span className="mono">2<sup>{log2.toFixed(1)}</sup></span>;
  return (
    <div className="card p-4" data-testid="key-strength">
      <p className="text-sm font-semibold">What Grover does to a symmetric key</p>
      <div className="mt-2 flex flex-wrap gap-2">{[128, 192, 256].map((b) => <button key={b} className="btn !min-h-8 !py-1 text-sm" aria-pressed={bits === b} onClick={() => setBits(b)}>AES-{b}</button>)}</div>
      <table className="mt-3 w-full text-left text-sm">
        <tbody>
          <tr className="border-t border-line"><th scope="row" className="py-1.5 pr-3 font-normal text-soft">Classical brute force (average)</th><td>{fmt(c.classicalAverageLog2)} guesses</td></tr>
          <tr className="border-t border-line"><th scope="row" className="py-1.5 pr-3 font-normal text-soft">Grover, one machine</th><td>{fmt(c.groverLog2)} steps, one after another</td></tr>
          <tr className="border-t border-line"><th scope="row" className="py-1.5 pr-3 font-normal text-soft">Effective strength against Grover</th><td className="mono">~{c.effectiveBits} bits</td></tr>
        </tbody>
      </table>
      <label className="mt-3 block text-sm">
        <span className="flex justify-between text-soft"><span>Split the search across 2<sup>{machines}</sup> quantum computers</span><span className="mono">{fmt(par)} steps each</span></span>
        <input type="range" min={0} max={40} value={machines} onChange={(e) => setMachines(Number(e.target.value))} className="w-full accent-[var(--accent)]" aria-label="Number of machines, as a power of two" />
      </label>
      <p className="mt-2 text-sm text-soft">
        Grover turns a k-bit key into roughly a k/2-bit problem, so AES-256 still needs about 2<sup>128</sup> sequential quantum steps. And the speed-up parallelizes badly: 2<sup>{machines}</sup> machines cut each one's work only by 2<sup>{(machines / 2).toFixed(1)}</sup>.
        Compare Shor, which breaks RSA and elliptic-curve keys outright instead of halving them.
      </p>
    </div>
  );
}
