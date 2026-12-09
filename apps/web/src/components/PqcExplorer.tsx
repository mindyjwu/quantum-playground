"use client";
import { useState } from "react";
import { DEADLINES, MIGRATIONS, MYTHS, STANDARDS, fact, type Deadline } from "@/data/pqc";
import { Cite } from "./Cited";

const kb = (b: number) => (b >= 1000 ? `${(b / 1000).toFixed(b >= 10000 ? 0 : 1)} kB` : `${b} B`);

/** The NIST post-quantum standards as cards, with key/signature sizes drawn to scale against today's algorithms. */
export function StandardsExplorer() {
  const [open, setOpen] = useState(STANDARDS[0].id);
  const s = STANDARDS.find((x) => x.id === open)!;
  const [pi, setPi] = useState(0);
  const param = s.params[Math.min(pi, s.params.length - 1)];
  const max = Math.max(...s.params.flatMap((p) => p.sizes.map((z) => z.bytes)), ...(s.baseline?.sizes.map((z) => z.bytes) ?? []));
  return (
    <div data-testid="standards">
      <div role="tablist" aria-label="Standards" className="flex flex-wrap gap-2">
        {STANDARDS.map((x) => (
          <button key={x.id} role="tab" aria-selected={x.id === open} className="btn !min-h-9 text-sm" aria-pressed={x.id === open} onClick={() => { setOpen(x.id); setPi(0); }}>
            {x.name}
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-label={s.name} className="card mt-3 p-4">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h3 className="text-lg font-semibold">{s.name}</h3>
          <span className="text-sm text-soft">{s.doc}</span>
          <span className={`rounded-full border px-2 py-0.5 text-xs ${s.final ? "border-teal/50 text-teal" : "border-amber/60 text-amber"}`}>{s.statusText}</span>
          <Cite fact={fact(s.statusFact)} />
        </div>
        <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
          <div><dt className="text-xs text-muted">What it does</dt><dd className="text-soft">{s.role}</dd></div>
          <div><dt className="text-xs text-muted">What it replaces</dt><dd className="text-soft">{s.replaces}</dd></div>
          <div><dt className="text-xs text-muted">Built on</dt><dd className="text-soft">{s.family}</dd></div>
        </dl>
        <p className="mt-3 text-sm text-soft">{s.where}</p>

        {s.params.length > 0 && (
          <>
            <div className="mt-4 flex flex-wrap items-center gap-2" role="group" aria-label="Parameter set">
              <span className="text-xs text-muted">Parameter set:</span>
              {s.params.map((p, i) => <button key={p.name} className="btn !min-h-8 !px-2.5 !py-1 text-xs" aria-pressed={i === pi} onClick={() => setPi(i)}>{p.name}</button>)}
              <Cite fact={fact(param.fact)} />
            </div>
            <p className="mt-2 text-xs text-muted">NIST security category {param.category}{param.note ? ` · ${param.note}` : ""}</p>
            <div className="mt-2 space-y-1.5" aria-label="Sizes in bytes, drawn to scale">
              {[...param.sizes.map((z) => ({ ...z, base: false })), ...(s.baseline?.sizes.map((z) => ({ ...z, label: `${s.baseline!.name} ${z.label}`, base: true })) ?? [])].map((z) => (
                <div key={z.label} className="grid grid-cols-[minmax(7rem,12rem)_1fr_4.5rem] items-center gap-2 text-sm">
                  <span className={z.base ? "text-muted" : "text-soft"}>{z.label}</span>
                  <span className="h-2.5 overflow-hidden rounded-full bg-card2"><span className={`block h-full rounded-full ${z.base ? "bg-muted/60" : "bg-accent"}`} style={{ width: `${Math.max(0.8, (z.bytes / max) * 100)}%` }} /></span>
                  <span className="mono text-right text-xs">{kb(z.bytes)}</span>
                </div>
              ))}
            </div>
            {s.baseline && <p className="mt-2 text-xs text-muted">Grey bars: {s.baseline.name} for comparison ({s.baseline.basis}).<Cite fact={fact(s.baseline.fact)} /></p>}
          </>
        )}
      </div>
    </div>
  );
}

/** "Before → after": what to move each classical algorithm to. */
export function MigrationTable() {
  const uses = ["All", ...Array.from(new Set(MIGRATIONS.map((m) => m.use)))];
  const [use, setUse] = useState("All");
  const rows = MIGRATIONS.filter((m) => use === "All" || m.use === use);
  return (
    <div data-testid="migration-table">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by use">
        {uses.map((u) => <button key={u} className="btn !min-h-8 !py-1 text-xs" aria-pressed={u === use} onClick={() => setUse(u)}>{u}</button>)}
      </div>
      <div className="mt-3 overflow-x-auto" tabIndex={0} role="region" aria-label="Before and after table">
        <table className="w-full min-w-[40rem] text-left text-sm">
          <thead className="text-xs text-muted"><tr><th className="py-2 pr-3 font-medium">Today</th><th className="py-2 pr-3 font-medium">Used for</th><th className="py-2 pr-3 font-medium">Quantum impact</th><th className="py-2 pr-3 font-medium">Move to</th><th className="py-2 font-medium">During the transition</th></tr></thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.from} className="border-t border-line align-top">
                <th scope="row" className="py-2.5 pr-3 font-semibold whitespace-nowrap">{m.from}</th>
                <td className="py-2.5 pr-3 text-soft">{m.use}</td>
                <td className={`py-2.5 pr-3 ${m.impact === "Broken by Shor" ? "text-rose" : m.impact.startsWith("Weakened") ? "text-amber" : "text-soft"}`}>{m.impact}</td>
                <td className="py-2.5 pr-3 text-ink">{m.to}{m.facts.map((f) => <Cite key={f} fact={fact(f)} />)}</td>
                <td className="py-2.5 text-soft">{m.transition}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const KIND_STYLE: Record<Deadline["kind"], string> = {
  mandate: "border-rose/60 text-rose",
  guidance: "border-accent/60 text-accent",
  standard: "border-teal/60 text-teal",
  industry: "border-violet/60 text-violet",
};

/** Deadlines in date order, each labelled by what kind of obligation it is and whether we could verify it. */
export function DeadlineTimeline() {
  const kinds = Array.from(new Set(DEADLINES.map((d) => d.kind)));
  const [on, setOn] = useState<Set<string>>(new Set(kinds));
  const rows = DEADLINES.filter((d) => on.has(d.kind)).sort((a, b) => a.sort.localeCompare(b.sort));
  const toggle = (k: string) => setOn((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  return (
    <div data-testid="deadlines">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Show kinds">
        {kinds.map((k) => <button key={k} className={`btn !min-h-8 !py-1 text-xs capitalize`} aria-pressed={on.has(k)} onClick={() => toggle(k)}>{k}</button>)}
      </div>
      <ol className="mt-4 space-y-0 border-l border-line pl-5">
        {rows.map((d) => {
          const f = fact(d.fact);
          return (
            <li key={d.fact + d.when} className="relative pb-5">
              <span className={`absolute top-1.5 -left-[26px] h-2.5 w-2.5 rounded-full border-2 bg-bg ${f.status === "verified" ? "border-teal" : "border-amber"}`} aria-hidden="true" />
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className="mono text-sm font-semibold">{d.when}</span>
                <span className={`rounded-full border px-2 py-px text-[11px] capitalize ${KIND_STYLE[d.kind]}`}>{d.kind}</span>
                <span className="text-xs text-muted">{d.who}</span>
              </p>
              <p className="mt-1 text-sm text-soft">{d.what}<Cite fact={f} /></p>
              {d.applies && <p className="mt-0.5 text-xs text-muted">Applies to: {d.applies}</p>}
            </li>
          );
        })}
      </ol>
      {MYTHS.map((m) => (
        <p key={m.fact} className="mt-2 rounded-lg border border-line p-3 text-sm text-soft">
          <span className="font-semibold text-ink">Heard this? </span>“{m.claim}”<Cite fact={fact(m.fact)} />
          <span className="mt-1 block text-xs text-muted">{fact(m.fact).value}</span>
        </p>
      ))}
      <p className="mt-3 text-xs text-muted">Teal dot: checked against the official source on {fact("eo-kem-2030").checked}. Amber dot: we could not confirm it. Deadlines labelled “mandate” bind only the organisations under “Applies to”.</p>
    </div>
  );
}
