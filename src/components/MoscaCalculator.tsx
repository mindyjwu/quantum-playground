"use client";
import { useState } from "react";
import { mosca } from "@/lib/mosca";

export type CrqcPreset = { label: string; years: number; note: string };

const SHELF_EXAMPLES = [
  { label: "Session cookie", years: 0 },
  { label: "Card payment logs", years: 2 },
  { label: "Trade secrets", years: 10 },
  { label: "Medical records", years: 25 },
];

/** Mosca's inequality as a timeline: shelf life (x) + migration time (y) versus years until a CRQC (z). */
export default function MoscaCalculator({ crqcPresets = [], thisYear = new Date().getFullYear() }: { crqcPresets?: CrqcPreset[]; thisYear?: number }) {
  const [x, setX] = useState(10);
  const [y, setY] = useState(5);
  const [z, setZ] = useState(12);
  const r = mosca({ shelfLife: x, migration: y, yearsToCrqc: z }, thisYear);
  const span = Math.max(x + y, z) + 3;
  const pos = (v: number) => `${(v / span) * 100}%`;

  const slider = (label: string, help: string, v: number, set: (n: number) => void, max: number, id: string) => (
    <label className="block text-sm">
      <span className="flex justify-between"><span className="text-soft">{label}</span><span className="mono">{v} years</span></span>
      <input id={id} type="range" min={0} max={max} value={v} onChange={(e) => set(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
      <span className="text-xs text-muted">{help}</span>
    </label>
  );

  return (
    <div className="space-y-4" data-testid="mosca">
      <div className="grid gap-4 md:grid-cols-3">
        <div>
          {slider("x · How long must the data stay secret?", "Its shelf life.", x, setX, 50, "mosca-x")}
          <div className="mt-1 flex flex-wrap gap-1">{SHELF_EXAMPLES.map((e) => <button key={e.label} className="btn !min-h-7 !px-2 !py-0.5 text-xs" onClick={() => setX(e.years)}>{e.label}</button>)}</div>
        </div>
        {slider("y · How long will migration take?", "Inventory, testing, vendors, rollout.", y, setY, 20, "mosca-y")}
        <div>
          {slider("z · Years until a quantum computer can break it", "Nobody knows; try several values.", z, setZ, 40, "mosca-z")}
          {crqcPresets.length > 0 && <div className="mt-1 flex flex-wrap gap-1">{crqcPresets.map((p) => <button key={p.label} title={p.note} className="btn !min-h-7 !px-2 !py-0.5 text-xs" onClick={() => setZ(p.years)}>{p.label}</button>)}</div>}
        </div>
      </div>

      <div className="card p-4">
        <div className="relative h-24" role="img" aria-label={`Timeline: migration ends in ${y} years, data must stay secret until year ${x + y}, quantum computer at year ${z}.`}>
          <div className="absolute top-2 h-6 rounded bg-violet/60" style={{ left: 0, width: pos(y) }} />
          <span className="absolute top-2 ml-1 text-xs text-ink" style={{ left: 0 }}>migrating</span>
          <div className="absolute top-10 h-6 rounded bg-accent/60" style={{ left: pos(y), width: pos(x) }} />
          <span className="absolute top-10 ml-1 text-xs text-ink" style={{ left: pos(y) }}>{x > 0 ? "last data on old crypto must stay secret" : ""}</span>
          {r.atRisk && <div className="absolute top-10 h-6 rounded-r bg-rose/70" style={{ left: pos(z), width: pos(r.exposureYears) }} title="Exposed: readable by a quantum attacker who recorded it" />}
          <div className="absolute top-0 bottom-4 border-l-2 border-dashed border-amber" style={{ left: pos(z) }} />
          <span className="absolute bottom-0 -translate-x-1/2 text-xs text-amber" style={{ left: pos(z) }}>quantum computer</span>
          <span className="mono absolute bottom-0 left-0 text-[11px] text-muted">{thisYear}</span>
          <span className="mono absolute right-0 bottom-0 text-[11px] text-muted">{thisYear + span}</span>
        </div>
        <p className={`mt-3 rounded-lg border p-3 text-sm ${r.atRisk ? "border-rose/50 bg-rose/10" : "border-teal/50 bg-teal/10"}`} role="status" data-testid="mosca-verdict">
          {r.atRisk
            ? <>x + y = {x + y} &gt; z = {z}: <span className="font-semibold">at risk.</span> Data recorded today could be read for about {r.exposureYears} year{r.exposureYears === 1 ? "" : "s"} of its shelf life. To be safe you needed to start by {r.startBy}.</>
            : <>x + y = {x + y} ≤ z = {z}: <span className="font-semibold">safe on these numbers</span>, with {r.slackYears} year{r.slackYears === 1 ? "" : "s"} of slack. Start migrating by {r.startBy} at the latest.</>}
        </p>
        <p className="mt-2 text-xs text-muted">"Harvest now, decrypt later": anyone who records encrypted traffic today can store it until they can break it. The shelf-life examples are illustrations, not regulatory retention periods.</p>
      </div>
    </div>
  );
}
