"use client";
import { useEffect, useState } from "react";
import { compareSnapshots, progressHeadline, progressHtml, progressMarkdown, RISK_TEXT, type Plan, type Progress, type ProgressItem } from "@qsafe/browser";

const DEMO = "/qsafe-demo";
const PRI = ["P1", "P2", "P3", "P4"] as const;
const PRI_BG: Record<string, string> = { P1: "bg-rose", P2: "bg-amber", P3: "bg-violet", P4: "bg-muted" };
const days = (d: [number, number]) => (d[0] === d[1] ? `${d[0]}` : `${d[0]}–${d[1]}`);

type Story = { label: string; story: string }[];
type DemoProgress = Progress & { story?: Story };

/** Read plan.json files chosen by the visitor. Nothing is uploaded: the files are read and compared in this page. */
export async function readPlans(files: { name: string; text: () => Promise<string> }[]): Promise<{ plans: Plan[]; errors: string[] }> {
  const plans: Plan[] = [], errors: string[] = [];
  for (const f of files) {
    try {
      const p = JSON.parse(await f.text());
      if (!p || !Array.isArray(p.items) || typeof p.generatedAt !== "string" || !p.sector) errors.push(`${f.name} is not a QSafe plan.json.`);
      else plans.push(p as Plan);
    } catch { errors.push(`${f.name} is not valid JSON.`); }
  }
  return { plans, errors };
}

function save(name: string, body: string, type: string) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Stacked bars of open findings by priority, one per scan. Plain HTML, so labels stay readable on a phone. */
function Burndown({ p }: { p: Progress }) {
  const max = Math.max(1, ...p.snapshots.map((s) => s.open));
  return (
    <div className="mt-3 flex h-56 items-end gap-3 border-b border-line sm:gap-8" role="img" aria-label={`Open findings by priority at each scan: ${p.snapshots.map((s) => `${s.label} ${s.open}`).join(", ")}`}>
      {p.snapshots.map((s) => (
        <div key={s.label} className="flex h-full flex-1 flex-col items-center justify-end">
          <span className="text-sm font-semibold text-ink">{s.open}</span>
          <div className="flex w-full max-w-20 flex-col-reverse overflow-hidden rounded-t" style={{ height: `${(s.open / max) * 85}%` }}>
            {PRI.map((pr) => s.byPriority[pr] ? <div key={pr} className={PRI_BG[pr]} style={{ height: `${(s.byPriority[pr] / s.open) * 100}%` }} title={`${s.label}: ${s.byPriority[pr]} ${pr}`} /> : null)}
          </div>
        </div>
      ))}
    </div>
  );
}

function Bars({ title, rows }: { title: string; rows: Progress["byWave"] }) {
  return (
    <div className="card mt-4 p-4">
      <h3 className="font-semibold">{title}</h3>
      <ul className="mt-2 text-sm">
        {rows.filter((b) => b.baseline || b.open).map((b) => (
          <li key={b.key} className="grid grid-cols-1 gap-1 border-t border-line py-2 sm:grid-cols-[1fr_15rem_9rem] sm:items-center sm:gap-4">
            <span className="text-soft">{b.key}</span>
            <span className="text-xs text-muted"><span className="text-teal">{b.fixed}</span> of {b.baseline} fixed · <span className={b.added ? "text-rose" : ""}>{b.added} new</span> · {b.open} open</span>
            <span className="flex items-center gap-2">
              <span className="h-2 flex-1 rounded bg-line" role="img" aria-label={`${b.percentFixed}% fixed`}><span className="block h-2 rounded bg-teal" style={{ width: `${Math.min(100, b.percentFixed)}%` }} /></span>
              <span className="w-12 text-right text-xs text-muted">{b.percentFixed}%</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function List({ title, items }: { title: string; items: ProgressItem[] }) {
  if (!items.length) return null;
  return (
    <details className="card mt-4 p-4 text-sm">
      <summary className="cursor-pointer font-semibold">{title} ({items.length})</summary>
      <ul className="mt-2 space-y-1">
        {items.map((x) => (
          <li key={x.fingerprint + x.id} className="flex flex-wrap items-baseline gap-x-2 border-t border-line pt-1">
            <span className="text-xs font-semibold">{x.priority}</span><span className="text-ink">{x.what}</span><span className="text-xs text-muted">{RISK_TEXT[x.risk]}</span>
            <span className="mono text-xs text-muted sm:ml-auto">{x.file}:{x.line}</span><span className="w-full text-xs text-muted sm:w-auto">{x.owner}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function ProgressReport({ p, story }: { p: Progress; story?: Story }) {
  const now = p.snapshots[p.snapshots.length - 1], base = p.snapshots[0];
  const tiles = [
    { label: "of the baseline fixed", value: `${p.percentFixed}%` },
    { label: `P1 open (was ${base.byPriority.P1})`, value: now.byPriority.P1 },
    { label: `open now (was ${base.open})`, value: now.open },
    { label: "engineer-days left", value: days(p.effortLeft) },
  ];
  return (
    <div className="mt-4">
      <p className="max-w-3xl font-medium text-ink">{progressHeadline(p)}</p>
      {p.warnings.map((w) => <p key={w} className="mt-2 max-w-3xl border-l-2 border-amber pl-3 text-sm text-soft">{w}</p>)}
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {tiles.map((t) => <div key={t.label} className="card px-3 py-2"><div className="text-2xl font-semibold text-ink">{t.value}</div><div className="text-xs text-muted">{t.label}</div></div>)}
      </div>
      <div className="card mt-4 p-4">
        <h3 className="font-semibold">Open findings at each scan</h3>
        <p className="mt-1 flex flex-wrap gap-3 text-xs text-muted">{PRI.map((k) => <span key={k} className="flex items-center gap-1"><i className={`inline-block h-2.5 w-2.5 rounded-sm ${PRI_BG[k]}`} />{k}</span>)}</p>
        <Burndown p={p} />
        <div className="flex gap-3 sm:gap-8">{p.snapshots.map((x) => <span key={x.label} className="flex-1 pt-1 text-center text-xs text-muted">{x.label}</span>)}</div>
        <p className="mt-2 text-xs text-muted">Last period ({p.lastPeriod.from} → {p.to}): {p.lastPeriod.fixed} fixed, {p.lastPeriod.added} new.</p>
        {story && (
          <ol className="mt-3 space-y-1 text-sm text-soft">
            {story.map((s) => <li key={s.label}><span className="font-semibold text-ink">{s.label}:</span> {s.story}</li>)}
          </ol>
        )}
      </div>
      <Bars title="By wave" rows={p.byWave} />
      <Bars title="By owner" rows={p.byOwner} />
      <List title={`New since ${p.from}`} items={p.added} />
      <List title={`Fixed since ${p.from}`} items={p.fixed} />
      <div className="mt-4 flex flex-wrap gap-2">
        <button className="btn" onClick={() => save("progress.html", progressHtml(p), "text/html")}>Download progress (HTML)</button>
        <button className="btn" onClick={() => save("progress.md", progressMarkdown(p), "text/markdown")}>Markdown</button>
        <button className="btn" onClick={() => save("progress.json", JSON.stringify(p, null, 2), "application/json")}>JSON</button>
      </div>
    </div>
  );
}

export default function ProgressView() {
  const [demo, setDemo] = useState<DemoProgress | null>(null);
  const [error, setError] = useState("");
  const [own, setOwn] = useState<Progress | null>(null);
  const [ownErrors, setOwnErrors] = useState<string[]>([]);

  useEffect(() => {
    fetch(`${DEMO}/progress.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then(setDemo).catch((e) => setError(String(e.message ?? e)));
  }, []);

  async function compareOwn(list: FileList | null) {
    if (!list) return;
    const { plans, errors } = await readPlans([...list].map((f) => ({ name: f.name, text: () => f.text() })));
    if (!errors.length && plans.length < 2) errors.push("Choose at least two plan.json files from different scans.");
    setOwnErrors(errors);
    setOwn(errors.length ? null : compareSnapshots(plans.map((plan) => ({ plan }))));
  }

  return (
    <div>
      <p className="mt-4 max-w-3xl text-sm text-soft">
        The same fictional bank, scanned once a quarter while its (made-up) team works through the plan. Findings are matched by rule, file and line text, so moving code
        is not counted as fixing it. A line that is edited but still has the problem stays open. Produced with <code className="mono">qsafe compare</code>.
      </p>
      {error && <p className="mt-4 text-rose">Could not load the demo progress report ({error}).</p>}
      {!demo && !error && <p className="mt-4 text-muted">Loading…</p>}
      {demo && <ProgressReport p={demo} story={demo.story} />}

      <div className="card mt-8 p-4">
        <h2 className="font-semibold">Compare your own scans</h2>
        <p className="mt-1 text-sm text-soft">
          Choose two or more <code className="mono">plan.json</code> files from earlier scans (the command-line report, or &ldquo;plan.json&rdquo; from the &ldquo;Scan your own code&rdquo; tab).
          They are compared in this page; nothing is uploaded.
        </p>
        <label className="btn mt-3 inline-block cursor-pointer">
          Choose plan.json files
          <input type="file" accept=".json,application/json" multiple className="sr-only" onChange={(e) => compareOwn(e.target.files)} />
        </label>
        {ownErrors.map((e) => <p key={e} className="mt-2 text-sm text-rose">{e}</p>)}
      </div>
      {own && <ProgressReport p={own} />}
    </div>
  );
}
