import type { Fact } from "@/data/pqc";

const LOOK = {
  verified: { label: "✓ source", cls: "border-teal/50 text-teal", say: (f: Fact) => `Checked against this source on ${f.checked}.` },
  derived: { label: "≈ derived", cls: "border-line text-muted", say: () => "Arithmetic from the key length, not a quoted source." },
  unverified: { label: "unverified", cls: "border-amber/60 text-amber", say: () => "Not confirmed in an official source." },
  contradicted: { label: "✗ not supported", cls: "border-rose/60 text-rose", say: () => "The official source does not support this claim." },
} as const;

/** A small badge linking a claim to its source, and saying whether we verified it against that source. */
export function Cite({ fact }: { fact: Fact }) {
  const l = LOOK[fact.status];
  return (
    <a href={fact.url} target="_blank" rel="noopener noreferrer" data-status={fact.status}
      title={`${fact.source}${fact.docDate ? ` (${fact.docDate})` : ""}. ${l.say(fact)}${fact.quote ? ` “${fact.quote.slice(0, 240)}”` : ""}${fact.note ? ` ${fact.note.slice(0, 300)}` : ""}`}
      className={`ml-1 inline-flex items-center gap-1 rounded-full border px-1.5 py-px align-middle text-[10px] font-medium whitespace-nowrap no-underline ${l.cls}`}>
      {l.label}
    </a>
  );
}
