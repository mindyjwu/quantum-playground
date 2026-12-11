"use client";
import { useMemo, useState } from "react";
import { actionable, cisoFacts, missingText, RISK_TEXT, STATE_TEXT, WAVES, type LibraryStatus, type Plan, type PlanItem } from "@qsafe/browser";

export type Download = { label: string; name: string; href?: string; make?: () => { body: string; type: string } };

const PRI_STYLE: Record<string, string> = {
  P1: "border-rose/60 text-rose", P2: "border-amber/60 text-amber", P3: "border-violet/60 text-violet", P4: "border-line text-muted",
};
const RISK_STYLE: Record<string, string> = {
  "secret-exposed": "text-rose", "classically-weak": "text-rose", "quantum-vulnerable": "text-amber", "contract-gap": "text-violet",
  "quantum-weakened": "text-soft", hybrid: "text-teal", "quantum-safe": "text-teal", info: "text-muted",
};
const PAGE = 60;
const STATE_STYLE: Record<LibraryStatus["state"], string> = {
  "no-pqc": "border-rose/60 text-rose", upgrade: "border-amber/60 text-amber", prototype: "border-amber/60 text-amber", partial: "border-violet/60 text-violet",
  "unknown-version": "border-line text-muted", system: "border-line text-muted", ready: "border-teal/60 text-teal",
};

/** "Can we migrate yet?": crypto libraries and runtimes from manifests and lockfiles. */
function Libraries({ plan }: { plan: Plan }) {
  const libs = plan.libraries ?? [];
  if (!libs.length) return null;
  return (
    <details className="card mt-4 p-4">
      <summary className="cursor-pointer">
        <span className="font-semibold">Can we migrate yet?</span>{" "}
        <span className="text-sm text-soft">{plan.summary.readiness?.answer}</span>
      </summary>
      <p className="mt-2 text-xs text-muted">Read from manifests and lockfiles. Each status comes from a catalogue checked by hand against each project&apos;s release notes or source. These are not findings and don&apos;t change scores: they say whether the changes are possible with the versions you have.</p>
      <ul className="mt-3 space-y-2 text-sm">
        {libs.map((l) => (
          <li key={`${l.ecosystem}:${l.name}`} className="rounded-xl border border-line bg-card2/60 px-3 py-2">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className={`rounded-full border px-2 text-xs font-semibold ${STATE_STYLE[l.state]}`}>{STATE_TEXT[l.state]}</span>
              <span className="font-medium text-ink">{l.display}</span>
              <span className="mono text-xs text-soft">{l.version ? `${l.exact ? "" : "≥ "}${l.version}` : "version unknown"}</span>
              {l.kind === "runtime" && <span className="text-xs text-muted">runtime</span>}
              <span className="mono w-full truncate text-xs text-muted sm:ml-auto sm:w-auto sm:max-w-[45%]">{l.locations[0]?.file}:{l.locations[0]?.line}</span>
            </div>
            <p className="mt-1 text-xs text-soft">
              {l.available.length > 0 && <><span className="font-semibold text-teal">Has: </span>{l.available.map((a) => a.cap).join(", ")}. </>}
              {l.missing.length > 0 && l.state !== "no-pqc" && <><span className="font-semibold text-amber">Upgrade for: </span>{missingText(l)}. </>}
              {l.alternative && <><span className="font-semibold text-ink">Instead: </span>{l.alternative}. </>}
              {l.notes.join(" ")}{" "}
              <a className="text-accent underline underline-offset-2" href={l.source} target="_blank" rel="noopener noreferrer">Source</a> <span className="text-muted">(checked {l.checked})</span>
            </p>
          </li>
        ))}
      </ul>
    </details>
  );
}

function save(d: Download) {
  if (d.href) return;
  const { body, type } = d.make!();
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = d.name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const days = (d: [number, number]) => (d[0] === d[1] ? `${d[0]}` : `${d[0]}–${d[1]}`);

function Item({ i, plan }: { i: PlanItem; plan: Plan }) {
  const refs = plan.refs.filter((r) => i.refIds.includes(r.id));
  return (
    <details className="group rounded-xl border border-line bg-card2/60 px-3 py-2 open:bg-card2">
      <summary className="flex cursor-pointer list-none flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className={`rounded-full border px-2 text-xs font-semibold ${PRI_STYLE[i.priority]}`}>{i.priority} · {i.score}</span>
        <span className="font-medium text-ink">{i.what}</span>
        <span className={`text-xs ${RISK_STYLE[i.risk]}`}>{RISK_TEXT[i.risk]}</span>
        <span className="mono w-full truncate text-xs text-muted sm:ml-auto sm:w-auto sm:max-w-[45%]">{i.file}:{i.line}</span>
      </summary>
      <div className="mt-2 space-y-2 text-sm text-soft">
        <p className="mono overflow-x-auto rounded-lg border border-line bg-bg/60 p-2 text-xs whitespace-pre-wrap break-all text-ink">{i.snippet}</p>
        <p>{i.message}</p>
        {i.replacement && <p><span className="font-semibold text-teal">Fix: </span>{i.replacement}</p>}
        {(plan.fixes ?? []).filter((f) => i.fixIds?.includes(f.id)).map((f) => (
          <div key={f.id} className="rounded-lg border border-teal/40 bg-bg/60 p-2 text-xs">
            <p><span className="font-semibold text-teal">Suggested edit {f.id}: </span>{f.title}
              <span className={f.safety === "tighten" ? "text-muted" : "text-amber"}> · {f.safety === "tighten" ? "tightens (very old peers may stop connecting)" : "check versions first"}</span></p>
            <pre className="mono mt-1 overflow-x-auto whitespace-pre text-xs" aria-label={`Diff for ${f.id}`}><span className="text-rose">-{f.before}</span>{"\n"}<span className="text-teal">+{f.after}</span></pre>
            {f.requires && <p className="mt-1"><span className="font-semibold text-ink">Requires: </span>{f.requires}</p>}
            {f.verify && <p><span className="font-semibold text-ink">Check with: </span><code className="mono">{f.verify}</code></p>}
          </div>
        ))}
        <p className="text-xs"><span className="font-semibold text-ink">Score {i.score}: </span>{i.factors.map((f) => `${f.label} (${f.points > 0 ? "+" : ""}${f.points})`).join("; ")}</p>
        <p className="text-xs"><span className="font-semibold text-ink">Effort: </span>{i.effort.size}, {days(i.effort.days)} days (rule-based: {i.effort.basis})</p>
        <div className="text-xs">
          <span className="font-semibold text-ink">Owner: </span>{i.owner.owner ?? "unassigned"}{i.owner.owner && ` (${i.owner.source}, ${i.owner.confidence} confidence)`}
          {i.owner.evidence.length > 0 && <ul className="mt-1 list-disc pl-5">{i.owner.evidence.map((e, n) => <li key={n}>{e.source}: {e.detail}</li>)}</ul>}
        </div>
        {i.deadline && <p className="text-xs"><span className="font-semibold text-ink">Deadline: </span>{i.deadline.date}, {i.deadline.label}</p>}
        {refs.length > 0 && (
          <p className="text-xs"><span className="font-semibold text-ink">References: </span>
            {refs.map((r, n) => (
              <span key={r.id}>{n > 0 && ", "}<a className="text-accent underline underline-offset-2" href={r.url} target="_blank" rel="noopener noreferrer">{r.citation}</a> <span className={r.status === "verified" ? "text-teal" : "text-amber"}>({r.status})</span></span>
            ))}
          </p>
        )}
      </div>
    </details>
  );
}

export default function PlanView({ plan, downloads, title }: { plan: Plan; downloads: Download[]; title: string }) {
  const [pri, setPri] = useState<string>("all");
  const [q, setQ] = useState("");
  const [shown, setShown] = useState<Record<number, number>>({});
  const facts = useMemo(() => cisoFacts(plan), [plan]);
  const all = useMemo(() => actionable(plan), [plan]);
  const needle = q.trim().toLowerCase();
  const items = all.filter((i) => (pri === "all" || i.priority === pri) && (!needle || `${i.what} ${i.file} ${i.ruleId} ${i.owner.owner ?? ""}`.toLowerCase().includes(needle)));
  const s = plan.summary;

  return (
    <section aria-label={title} className="mt-6">
      <p className="text-lg font-semibold text-ink">{facts.headline}</p>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[...facts.counts, { label: "Rough engineer-days", value: days(s.effortDays) }, { label: "Without owner", value: s.unowned }].map((c) => (
          <div key={c.label} className="card px-3 py-2"><div className="text-2xl font-semibold text-ink">{c.value}</div><div className="text-xs text-muted">{c.label}</div></div>
        ))}
      </div>

      <div className="card mt-4 p-4">
        <h3 className="font-semibold">Next 90 days</h3>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-soft">{facts.next90.map((x) => <li key={x}>{x}</li>)}</ol>
        {plan.warnings.length > 0 && (
          <p className="mt-3 text-sm text-amber">Not analysed: {plan.warnings.map((w) => `${w.file} (${w.message})`).join("; ")}</p>
        )}
      </div>

      <Libraries plan={plan} />

      {(plan.fixes?.length ?? 0) > 0 && (
        <p className="mt-4 text-sm text-soft">
          <span className="font-semibold text-teal">{plan.fixes!.length} suggested edits</span> for mechanical fixes (TLS versions, weak ciphers, post-quantum hybrid key exchange), shown under each finding and in <code className="mono">fixes.patch</code>. Nothing is applied: you review them and run <code className="mono">git apply</code> yourself.
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Download reports">
        {downloads.map((d) => d.href
          ? <a key={d.name} className="btn" href={d.href} download={d.name}>{d.label}</a>
          : <button key={d.name} className="btn" onClick={() => save(d)}>{d.label}</button>)}
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Filter by priority" className="flex flex-wrap gap-2">
          {["all", "P1", "P2", "P3", "P4"].map((p) => (
            <button key={p} className="btn !min-h-9" aria-pressed={pri === p} onClick={() => setPri(p)}>
              {p === "all" ? `All (${all.length})` : `${p} (${s.byPriority[p as "P1"]})`}
            </button>
          ))}
        </div>
        <label className="ml-auto w-full sm:w-64">
          <span className="sr-only">Search findings</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search: file, algorithm, owner…"
            className="w-full rounded-lg border border-line bg-card2 px-3 py-2 text-sm text-ink placeholder:text-muted" />
        </label>
      </div>

      {WAVES.map((w, n) => {
        const list = items.filter((i) => i.wave === n);
        if (!list.length) return null;
        const limit = shown[n] ?? PAGE;
        return (
          <div key={w} className="mt-6">
            <h3 className="font-semibold text-ink">{w} <span className="font-normal text-muted">({list.length})</span></h3>
            <div className="mt-2 space-y-2">{list.slice(0, limit).map((i) => <Item key={i.id} i={i} plan={plan} />)}</div>
            {list.length > limit && <button className="btn mt-2" onClick={() => setShown({ ...shown, [n]: limit + PAGE })}>Show {Math.min(PAGE, list.length - limit)} more</button>}
          </div>
        );
      })}
      {!items.length && <p className="mt-6 text-soft">{all.length ? "Nothing matches this filter." : "No quantum-vulnerable cryptography, weak cryptography or exposed secrets were found."}</p>}

      <details className="card mt-8 p-4 text-sm">
        <summary className="cursor-pointer font-semibold">How sure we are, and the references ({plan.refs.length})</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-soft">{facts.caveats.map((c) => <li key={c}>{c}</li>)}</ul>
        <ul className="mt-3 space-y-1 text-soft">
          {plan.refs.map((r) => (
            <li key={r.id}>
              <span className={`font-semibold ${r.status === "verified" ? "text-teal" : "text-amber"}`}>{r.status.toUpperCase()}</span>{" · "}
              <a className="text-accent underline underline-offset-2" href={r.url} target="_blank" rel="noopener noreferrer">{r.citation}</a>: {r.title}. Checked {r.checked}.
              {r.note && <span className="text-muted"> {r.note}</span>}
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
