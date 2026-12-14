// One-page summary for a CISO or board: where we stand, what to do in the next 90 days, what it costs, what
// the deadlines are and how sure we are of each citation. Markdown and print-ready HTML.
import { BRAND } from "../brand.ts";
import type { Plan } from "../plan.ts";
import { missingText } from "../deps/assess.ts";
import { actionable, BASE_CSS, esc, RISK_TEXT } from "./plan-formats.ts";

const days = (d: [number, number]) => (d[0] === d[1] ? `${d[0]}` : `${d[0]}–${d[1]}`);

export interface CisoFacts {
  headline: string;
  counts: { label: string; value: number }[];
  top: { id: string; priority: string; what: string; where: string; why: string }[];
  next90: string[];
  /** "Can we migrate yet?": the answer, and the libraries that hold the migration back. */
  readiness?: { answer: string; blockers: string[] };
  deadlines: { date: string; label: string; citation: string; status: string }[];
  caveats: string[];
}

export function cisoFacts(p: Plan): CisoFacts {
  const all = actionable(p);
  // Code and config findings drive the headline; contract clauses get their own line.
  const a = all.filter((i) => i.detector !== "contract");
  const k = all.filter((i) => i.detector === "contract" && i.risk !== "hybrid"); // a hybrid commitment is good news, not work
  const n = (r: string) => a.filter((i) => i.risk === r).length;
  const secrets = n("secret-exposed"), weak = n("classically-weak"), qv = n("quantum-vulnerable");
  const owners = new Set(a.map((i) => i.owner.owner).filter(Boolean)).size;
  const w0 = a.filter((i) => i.wave === 0), w1 = a.filter((i) => i.wave === 1);
  const headline = secrets || weak
    ? `${secrets + weak} issues are a risk today (exposed secrets or broken or weak cryptography) and should be fixed first; ${qv} more need a post-quantum migration.`
    : `No exposed secrets or weak cryptography were found; ${qv} uses of quantum-vulnerable cryptography need a planned migration.`;
  const next90: string[] = [];
  if (secrets) next90.push(`Rotate and remove ${secrets} exposed secret${secrets > 1 ? "s" : ""} from the repository and its history (days, not weeks).`);
  if (weak) {
    const w = w0.filter((i) => i.risk === "classically-weak");
    const names = [...new Set(w.flatMap((i) => i.what.replace(/^Certificate .*$/, "weak certificates").split(" (")[0].split(", ")))]
      .filter((x) => !/^(TLS 1\.[23]|TLS|SSH)$/.test(x)); // bare protocol names, or the good versions listed next to a weak one
    const examples = names.slice(0, 4).join(", ");
    next90.push(`Retire ${weak} broken or weak uses (${examples}${names.length > 4 ? ", …" : ""}): ${days(w.reduce<[number, number]>((s, i) => [s[0] + i.effort.days[0], s[1] + i.effort.days[1]], [0, 0]))} engineer-days.`);
  }
  const nets = w1.filter((i) => i.detector.startsWith("config/")).length;
  if (w1.length) next90.push(`Start Wave 1: turn on hybrid post-quantum key exchange ${nets ? `for ${nets} network configuration${nets > 1 ? "s" : ""}` : "in the affected code"}, where the server, library and clients support it, to stop harvest-now-decrypt-later exposure.`);
  if (k.length) {
    const docs = [...new Set(k.map((i) => i.file))];
    const owners = [...new Set(k.map((i) => i.owner.owner).filter(Boolean))];
    next90.push(`Send ${k.length} contract clause${k.length > 1 ? "s" : ""} in ${docs.length} agreement${docs.length > 1 ? "s" : ""} to Legal and Vendor Management${owners.length ? ` (contacts named in the contracts: ${owners.join(", ")})` : ""}: add crypto-agility and post-quantum terms by amendment or at renewal.`);
  }
  const cs = p.summary.certificates;
  if (cs && (cs.now || cs.within90 || cs.pastDeadline)) next90.push(`Schedule certificate work (dates in certificates.ics): ${[
    cs.now ? `reissue ${cs.now} now` : "",
    cs.within90 ? `renew ${cs.within90} within 90 days` : "",
    cs.pastDeadline ? `replace ${cs.pastDeadline} that stay${cs.pastDeadline === 1 ? "s" : ""} valid past ${cs.deadline} with post-quantum certificates before then` : "",
  ].filter(Boolean).join("; ")}.`);
  const libs = p.libraries ?? [];
  const toUpgrade = libs.filter((l) => l.state === "upgrade" || l.state === "partial");
  const noPq = libs.filter((l) => l.state === "no-pqc" || l.state === "prototype");
  const short = (ls: typeof libs) => `${ls.slice(0, 4).map((l) => l.display).join(", ")}${ls.length > 4 ? ", …" : ""}`;
  if (toUpgrade.length || noPq.length) next90.push([
    toUpgrade.length ? `Upgrade ${toUpgrade.length} crypto librar${toUpgrade.length > 1 ? "ies and runtimes" : "y or runtime"} to versions with post-quantum support (${short(toUpgrade)})` : "",
    noPq.length ? `${toUpgrade.length ? "c" : "C"}hoose replacements for ${noPq.length} with none (${short(noPq)})` : "",
  ].filter(Boolean).join(", and ") + ": the migration depends on it.");
  const readiness = p.summary.readiness && libs.length
    ? { answer: p.summary.readiness.answer, blockers: [...noPq, ...toUpgrade].map((l) => `${l.display} ${l.version ?? ""}`.trim() + `: ${l.alternative ? `no post-quantum support; ${l.alternative}` : l.missing.length ? missingText(l) : l.notes[0] ?? ""}`) }
    : undefined;
  const u = p.summary.unowned;
  next90.push(owners
    ? `Confirm owners: ${u ? `${u} item${u > 1 ? "s have" : " has"} no owner yet; ` : ""}${owners} owner${owners > 1 ? "s" : ""} named, each with evidence to check.`
    : `Assign owners: no owner could be found for ${u} item${u === 1 ? "" : "s"} (add a CODEOWNERS file, or run with git history).`);
  next90.push(`Keep this inventory current: run ${BRAND.name} in CI so new quantum-vulnerable code is caught at review time.`);
  const deadlines = p.deadlines.map((d) => {
    const r = p.refs.find((x) => x.id === d.refId);
    return { date: d.date, label: d.label, citation: r?.citation ?? d.refId, status: r?.status ?? "unverified" };
  });
  const unverified = p.refs.filter((r) => r.status !== "verified");
  const liveNote = p.live
    ? `${p.live.reachable} of ${p.live.probed} listed live server${p.live.probed === 1 ? "" : "s"} answered the probe; other running systems and vendors are not covered.`
    : "Running systems and vendors are not covered (see qsafe probe).";
  const caveats = [
    p.contracts.scanned
      ? `Automated scan of code, configuration and ${p.contracts.scanned} contract document${p.contracts.scanned > 1 ? "s" : ""} (English text only${p.warnings.length ? `; ${p.warnings.length} could not be read, e.g. scanned images without OCR` : ""}). Contract findings are a triage aid for Legal, not legal advice. ${liveNote}`
      : p.live && !p.live.codeScanned
        ? `Live check of the servers you listed only: no code, configuration or contracts were scanned. ${liveNote}`
        : `Automated scan of code and configuration; no contracts were reviewed (use --contracts). ${liveNote}`,
    `Effort is a rough rule-based range (${days(p.summary.effortDays)} engineer-days in total), not a quote.`,
    p.sector.shelfLifeBasis,
    unverified.length ? `${unverified.length} sector reference${unverified.length > 1 ? "s" : ""} could not be verified at the source and ${unverified.length > 1 ? "are" : "is"} marked unverified; none of them raises a score.` : "All references used were verified at the source.",
    p.summary.ai.used ? `AI (${p.summary.ai.provider}, ${p.summary.ai.model}) reviewed ${p.summary.ai.sent ?? 0} finding patterns and flagged ${p.summary.ai.flaggedFalsePositive ?? 0} as likely false positives; priorities are not changed by AI.` : "No AI was used for this report.",
  ];
  return {
    headline,
    counts: [{ label: "Exposed secrets", value: secrets }, { label: "Weak today", value: weak }, { label: "Quantum-vulnerable", value: qv }, { label: "P1 items", value: p.summary.byPriority.P1 }, ...(p.contracts.scanned ? [{ label: "Contract clauses", value: k.length }] : [])],
    top: all.slice(0, 5).map((i) => ({ id: i.id, priority: i.priority, what: i.what, where: `${i.file}:${i.line}`, why: RISK_TEXT[i.risk] })),
    next90, ...(readiness ? { readiness } : {}), deadlines, caveats,
  };
}

export function cisoMarkdown(p: Plan): string {
  const f = cisoFacts(p);
  return [
    `# Post-quantum readiness: ${p.root}`, "",
    `${p.sector.name} · ${p.generatedAt.slice(0, 10)} · ${BRAND.name} ${p.tool.version}`, "",
    `**${f.headline}**`, "",
    f.counts.map((c) => `**${c.value}** ${c.label}`).join(" · "), "",
    "## Top 5", "", ...f.top.map((t) => `- ${t.priority} ${t.id}: ${t.what} (${t.why}), \`${t.where}\``), "",
    "## Next 90 days", "", ...f.next90.map((x, i) => `${i + 1}. ${x}`), "",
    ...(f.readiness ? ["## Can we migrate yet?", "", `${f.readiness.answer} Details: migration-plan.md.`, ""] : []),
    "## Deadlines", "", ...f.deadlines.map((d) => `- **${d.date}**: ${d.label} (${d.citation}, ${d.status})`), "",
    "## How sure we are", "", ...f.caveats.map((c) => `- ${c}`), "",
  ].join("\n");
}

export function cisoHtml(p: Plan): string {
  const f = cisoFacts(p);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Post-quantum readiness</title><style>${BASE_CSS}
main{max-width:820px}h2{font-size:16px;margin:18px 0 6px}ol,ul{margin:4px 0}@page{size:A4;margin:14mm}@media print{main{padding:0}body{font-size:12px}}</style></head><body><main>
<h1>Post-quantum readiness: ${esc(p.root)}</h1>
<p class="muted small">${esc(p.sector.name)} · ${esc(p.generatedAt.slice(0, 10))} · ${esc(BRAND.name)} ${esc(p.tool.version)}</p>
<p><b>${esc(f.headline)}</b></p>
<div class="tiles">${f.counts.map((c) => `<div class="tile"><b>${c.value}</b>${esc(c.label)}</div>`).join("")}</div>
<h2>Top 5</h2><ul class="small">${f.top.map((t) => `<li><span class="pill ${t.priority}">${t.priority}</span> ${esc(t.id)}: ${esc(t.what)} (${esc(t.why)}) <code>${esc(t.where)}</code></li>`).join("")}</ul>
<h2>Next 90 days</h2><ol class="small">${f.next90.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>
${f.readiness ? `<h2>Can we migrate yet?</h2><p class="small">${esc(f.readiness.answer)} Details: migration plan.</p>` : ""}
<h2>Deadlines</h2><ul class="small">${f.deadlines.map((d) => `<li><b>${esc(d.date)}</b>: ${esc(d.label)} <span class="${d.status}">(${esc(d.citation)}, ${esc(d.status)})</span></li>`).join("")}</ul>
<h2>How sure we are</h2><ul class="small muted">${f.caveats.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>
</main></body></html>`;
}
