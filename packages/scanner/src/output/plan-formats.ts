// Migration plan writers: CSV (for spreadsheets and ticket imports), Markdown (for PRs and wikis) and a
// self-contained HTML page (no scripts from the internet, no external fonts: safe to open offline or attach to a ticket).
import { BRAND } from "../brand.ts";
import type { Plan, PlanItem } from "../plan.ts";
import { WAVES } from "../plan.ts";
import type { RegRef } from "../sectors.ts";
import type { FixSuggestion } from "../fix/fixes.ts";
import { missingText, STATE_TEXT, type LibraryStatus } from "../deps/assess.ts";
import { certificatesHtml, certificatesMarkdown } from "./certs-formats.ts";

// ---------- shared ----------
export const RISK_TEXT: Record<PlanItem["risk"], string> = {
  "secret-exposed": "Exposed secret", "classically-weak": "Weak today", "quantum-vulnerable": "Quantum-vulnerable",
  "contract-gap": "Contract gap", "quantum-weakened": "Quantum-weakened", hybrid: "Hybrid (OK)", "quantum-safe": "Quantum-safe", info: "Info",
};
const days = (d: [number, number]) => (d[0] === d[1] ? `${d[0]}` : `${d[0]}–${d[1]}`);
export const actionable = (p: Plan) => p.items.filter((i) => i.risk !== "quantum-safe" && i.risk !== "info");
const refLabel = (r: RegRef) => `${r.citation}${r.status === "verified" ? "" : " (unverified)"}`;
const refsOf = (p: Plan, i: PlanItem) => i.refIds.map((id) => p.refs.find((r) => r.id === id)!).filter(Boolean);
const aiTag = (p: Plan) => (p.summary.ai.used ? `AI notes by ${p.summary.ai.provider} (${p.summary.ai.model}); scores and priorities are rule-based.` : "No AI used: every field is rule-based.");

// ---------- CSV ----------
/** RFC 4180 quoting, plus a leading apostrophe on cells a spreadsheet would run as a formula (CSV injection). */
export function csvCell(v: unknown): string {
  let s = v === undefined || v === null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function planCsv(p: Plan): string {
  const head = ["id", "priority", "score", "wave", "risk", "confidence", "file", "line", "what", "replacement", "effort_size", "effort_days_low", "effort_days_high", "effort_basis",
    "owner", "owner_source", "owner_confidence", "owner_evidence", "deadline", "references", "ai_verdict", "ai_explanation", "ai_effort_days", "message", "snippet", "finding_id", "suggested_fix"];
  const rows = p.items.map((i) => [
    i.id, i.priority, i.score, i.wave, RISK_TEXT[i.risk], i.confidence, i.file, i.line, i.what, i.replacement, i.effort.size, i.effort.days[0], i.effort.days[1], i.effort.basis,
    i.owner.owner ?? "", i.owner.source, i.owner.confidence, i.owner.evidence.map((e) => `${e.source}: ${e.detail}`).join(" | "),
    i.deadline?.date ?? "", refsOf(p, i).map(refLabel).join("; "), i.ai?.verdict ?? "", i.ai?.explanation ?? "", i.ai?.effort ? days(i.ai.effort.days) : "", i.message, i.snippet, i.findingId, (i.fixIds ?? []).join(" "),
  ]);
  return [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

// ---------- Markdown ----------
const mdCell = (s: unknown) => String(s ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");

const CONTRACT_NOTE = (p: Plan) => (p.contracts.scanned
  ? ` ${p.contracts.scanned} contract documents were reviewed with English-language rules; contract items are a triage aid for Legal and Vendor Management, not legal advice, and their effort is legal and vendor time.`
  : "");

/** What was read from a container image. Tags, distro names and build steps come from the image: treat as untrusted text. */
export function imageFacts(im: NonNullable<Plan["image"]>) {
  const name = im.tags[0] ?? im.file;
  const about = [im.distro?.pretty ?? im.distro?.id, im.os && im.architecture ? `${im.os}/${im.architecture}` : undefined, `${im.layers.length} layer${im.layers.length === 1 ? "" : "s"}`].filter(Boolean).join(" · ");
  const other = im.files - im.scanned - im.packageFiles - im.libraryFiles;
  const rest = [`${im.packageFiles} installed unchanged by OS packages`, `${im.libraryFiles} in runtime and library trees`, ...(other ? [`${other} binaries, archives or large files`] : [])];
  const scope = `Of ${im.files} files, the ${im.scanned} the image adds as text, certificates or keys were scanned for findings. The other ${im.files - im.scanned} were read for versions only: ${rest.join(", ")}. Findings come from inside the image: fix them in the source it is built from, then rebuild.`;
  const steps = im.layers.map((l) => (l.createdBy ?? "(no build step recorded)").replace(/^\/bin\/sh -c (#\(nop\) )?/, "").replace(/\s+/g, " ").replace(/ # buildkit$/, "").trim());
  return { name, about, scope, steps };
}
const code = (s: string) => `\`${s.replace(/`/g, "'").replace(/\n/g, " ")}\``;
function imageMarkdown(im: NonNullable<Plan["image"]>): string[] {
  const f = imageFacts(im);
  return ["## Container image", "", `${code(f.name)} (${code(im.file)}) · ${code(f.about)}`, "", f.scope, "", "Layers:", "", ...f.steps.map((st, i) => `${i + 1}. ${code(st)}`), ""];
}
function imageHtml(im: NonNullable<Plan["image"]>): string {
  const f = imageFacts(im);
  return `<h2>Container image</h2><p class="small"><code>${esc(f.name)}</code> (<code>${esc(im.file)}</code>) · ${esc(f.about)}</p><p class="small">${esc(f.scope)}</p><ol class="small">${f.steps.map((st) => `<li><code>${esc(st)}</code></li>`).join("")}</ol>`;
}

export function planMarkdown(p: Plan): string {
  const a = actionable(p);
  const L: string[] = [];
  L.push(`# ${BRAND.name} migration plan: ${p.root}`, "");
  L.push(`Generated ${p.generatedAt.slice(0, 10)} by ${BRAND.name} ${p.tool.version} · Sector: **${p.sector.name}** · ${aiTag(p)}`, "");
  L.push(`**${a.length} items** · P1 ${p.summary.byPriority.P1} · P2 ${p.summary.byPriority.P2} · P3 ${p.summary.byPriority.P3} · P4 ${p.summary.byPriority.P4} · rough effort ${days(p.summary.effortDays)} engineer-days · ${p.summary.unowned} without an owner`, "");
  L.push(`> Effort figures are rough planning ranges, not quotes. Scores order the work; they are not probabilities. ${p.sector.shelfLifeBasis}${CONTRACT_NOTE(p)}`, "");
  if (p.image) L.push(...imageMarkdown(p.image));
  if (p.warnings.length) L.push("**Not analysed:**", "", ...p.warnings.map((w) => `- \`${w.file}\`: ${w.message}`), "");
  for (let w = 0; w < WAVES.length; w++) {
    const items = a.filter((i) => i.wave === w);
    if (!items.length) continue;
    L.push(`## ${WAVES[w]} (${items.length})`, "");
    L.push("| ID | Pri | Score | Where | What | Risk | Fix | Effort (days) | Owner |", "|---|---|---|---|---|---|---|---|---|");
    for (const i of items) L.push(`| ${i.id} | ${i.priority} | ${i.score} | \`${mdCell(i.file)}:${i.line}\` | ${mdCell(i.what)} | ${RISK_TEXT[i.risk]} | ${mdCell(i.replacement ?? "")} | ${days(i.effort.days)} | ${mdCell(i.owner.owner ?? "unassigned")} |`);
    L.push("");
  }
  L.push(...certificatesMarkdown(p));
  L.push(...librariesMarkdown(p));
  L.push(...fixesMarkdown(p));
  L.push("## Details", "");
  for (const i of a) {
    L.push(`### ${i.id} · ${i.priority} · ${mdCell(i.what)}`, "");
    L.push(`- **Where:** \`${i.file}:${i.line}\` · rule \`${i.ruleId}\` · confidence ${i.confidence}`);
    L.push(`- **Line:** \`${i.snippet.replace(/`/g, "'")}\``);
    L.push(`- **Why:** ${i.message}`);
    if (i.replacement) L.push(`- **Fix:** ${i.replacement}`);
    if (i.fixIds?.length) L.push(`- **Suggested edit:** ${i.fixIds.join(", ")} (under Suggested fixes, and in fixes.patch)`);
    L.push(`- **Score ${i.score}:** ${i.factors.map((f) => `${f.label} (${f.points > 0 ? "+" : ""}${f.points})`).join("; ")}`);
    L.push(`- **Effort:** ${i.effort.size}, ${days(i.effort.days)} days (rule-based: ${i.effort.basis})`);
    L.push(`- **Owner:** ${i.owner.owner ?? "unassigned"}${i.owner.owner ? ` (${i.owner.source}, ${i.owner.confidence} confidence)` : ""}`);
    for (const e of i.owner.evidence) L.push(`  - ${e.source}: ${e.detail}`);
    if (i.deadline) L.push(`- **Deadline:** ${i.deadline.date}, ${i.deadline.label}`);
    const rs = refsOf(p, i);
    if (rs.length) L.push(`- **References:** ${rs.map((r) => `[${refLabel(r)}](${r.url})`).join(", ")}`);
    if (i.ai) {
      L.push(`- **AI review (${i.ai.provider}, ${i.ai.verdict}):** ${i.ai.explanation}`);
      for (const s of i.ai.steps) L.push(`  - ${s}`);
      if (i.ai.effort) L.push(`  - AI effort estimate: ${i.ai.effort.size}, ${days(i.ai.effort.days)} days`);
    }
    L.push("");
  }
  L.push("## References", "");
  for (const r of p.refs) L.push(`- **${r.status.toUpperCase()}** · [${r.citation}](${r.url}): ${r.title}. Checked ${r.checked}.${r.quote ? ` Quote: “${r.quote}”` : ""}${r.note ? ` Note: ${r.note}` : ""}`);
  L.push("");
  return L.join("\n");
}

// ---------- Can we migrate yet? ----------
const libVersion = (l: LibraryStatus) => (l.version ? `${l.exact ? "" : "≥ "}${l.version}${l.versions.length > 1 ? ` (also ${l.versions.slice(1).join(", ")})` : ""}` : "unknown");
const libHas = (l: LibraryStatus) => l.available.map((a) => a.cap).join(", ") || "—";
const libNext = (l: LibraryStatus) => l.alternative ? `Instead: ${l.alternative}` : l.missing.length ? missingText(l) : "";
const libWhere = (l: LibraryStatus) => l.locations.slice(0, 3).map((x) => `${x.file}:${x.line}`).join(", ") + (l.locations.length > 3 ? ` (+${l.locations.length - 3})` : "");
export const LIBRARIES_NOTE = `Read from manifests and lockfiles. Each status comes from ${BRAND.name}'s catalogue, checked by hand against each project's release notes or source; libraries not in the catalogue are not listed. These are not findings and do not change scores: they say whether the changes above are possible with the versions you have.`;

export function librariesMarkdown(p: Plan): string[] {
  const libs = p.libraries ?? [];
  if (!libs.length) return [];
  const L = [`## Can we migrate yet? Crypto libraries and runtimes (${libs.length})`, ""];
  if (p.summary.readiness) L.push(`**${p.summary.readiness.answer}**`, "");
  L.push(`> ${LIBRARIES_NOTE}`, "");
  L.push("| Library | Version | Status | Has now | Next step | Where |", "|---|---|---|---|---|---|");
  for (const l of libs) L.push(`| ${mdCell(l.display)} | ${mdCell(libVersion(l))} | ${STATE_TEXT[l.state]} | ${mdCell(libHas(l))} | ${mdCell(libNext(l))} | ${mdCell(libWhere(l))} |`);
  L.push("");
  for (const l of libs.filter((x) => x.notes.length)) L.push(`- **${mdCell(l.display)}:** ${l.notes.join(" ")} [Source](${l.source}), checked ${l.checked}.`);
  L.push("");
  return L;
}

// ---------- Suggested fixes ----------
const SAFETY_TEXT: Record<FixSuggestion["safety"], string> = {
  tighten: "Tightens: removes weak options. Very old peers that only use them can no longer connect.",
  "check-versions": "Check versions first: adds a post-quantum option that older software may not recognise.",
};
const itemIdsOf = (p: Plan, f: FixSuggestion) => p.items.filter((i) => f.findingIds.includes(i.findingId)).map((i) => i.id);
const fence = (lines: string[]) => { const f = lines.some((l) => l.includes("```")) ? "````" : "```"; return [`${f}diff`, ...lines, f]; };

export function fixesMarkdown(p: Plan): string[] {
  const fx = p.fixes ?? [];
  if (!fx.length) return [];
  const L = [`## Suggested fixes (${fx.length})`, ""];
  L.push(`Exact edits for findings whose fix is mechanical, also written to \`fixes.patch\`. **Nothing has been applied.** Review each one, check the versions where it says so, and test before deploying. Inserted text comes from ${BRAND.name}'s fix catalogue, never from your files.`, "");
  for (const f of fx) {
    L.push(`### ${f.id} · ${mdCell(f.title)}`, "");
    L.push(`- **Where:** \`${f.file}:${f.line}\` · fixes ${itemIdsOf(p, f).join(", ") || "—"}`);
    L.push(`- **Why:** ${f.why}`);
    L.push(`- **Safety:** ${SAFETY_TEXT[f.safety]}`);
    if (f.requires) L.push(`- **Requires:** ${f.requires}`);
    if (f.verify) L.push(`- **Check with:** \`${f.verify}\``);
    L.push("", ...fence([`-${f.before}`, `+${f.after}`]), "");
  }
  return L;
}

// ---------- HTML ----------
export const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const safeUrl = (u: string) => (/^https:\/\//.test(u) ? esc(u) : "#");

export const BASE_CSS = `
:root{--bg:#fbfaf7;--fg:#1d1c1a;--muted:#6b675f;--line:#e4e0d8;--card:#fff;--p1:#b42318;--p2:#b54708;--p3:#6941c6;--p4:#475467;--ok:#067647;--code:#f3f1ec}
@media (prefers-color-scheme:dark){:root{--bg:#141413;--fg:#ecebe8;--muted:#a3a09a;--line:#2e2d2a;--card:#1c1c1a;--p1:#f97066;--p2:#fdb022;--p3:#bdb4fe;--p4:#98a2b3;--ok:#47cd89;--code:#262523}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
main{max-width:1100px;margin:0 auto;padding:24px 16px 64px}h1{font-size:26px;margin:0 0 4px}h2{font-size:19px;margin:32px 0 8px}h3{font-size:15px;margin:0}
.muted{color:var(--muted)}.small{font-size:13px}code{background:var(--code);padding:1px 4px;border-radius:4px;font-size:13px;word-break:break-all}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;margin:16px 0}.tile{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:10px 12px}
.tile b{display:block;font-size:22px}.pill{display:inline-block;border-radius:999px;padding:0 8px;font-size:12px;font-weight:600;border:1px solid currentColor}
.P1{color:var(--p1)}.P2{color:var(--p2)}.P3{color:var(--p3)}.P4{color:var(--p4)}.verified{color:var(--ok)}.unverified{color:var(--p2)}
table{width:100%;border-collapse:collapse;font-size:13px}th,td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--line);vertical-align:top}
.wrap{overflow-x:auto}details{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:8px 12px;margin:6px 0}summary{cursor:pointer}
ul{padding-left:20px;margin:6px 0}.note{border-left:3px solid var(--line);padding:4px 10px;margin:12px 0}
pre.diff{background:var(--code);padding:8px 10px;border-radius:6px;overflow-x:auto;font-size:13px;white-space:pre}.del{color:var(--p1)}.add{color:var(--ok)}
@media print{details{break-inside:avoid}details:not([open]) > *:not(summary){display:none}}`;

const STATE_CLASS: Record<LibraryStatus["state"], string> = { ready: "verified", partial: "P3", upgrade: "P2", "no-pqc": "P1", prototype: "P2", system: "P4", "unknown-version": "P4" };
function librariesHtml(p: Plan): string {
  const libs = p.libraries ?? [];
  if (!libs.length) return "";
  const row = (l: LibraryStatus) => `<tr><td><b>${esc(l.display)}</b>${l.kind === "runtime" ? ' <span class="muted">runtime</span>' : ""}</td><td>${esc(libVersion(l))}</td><td><span class="pill ${STATE_CLASS[l.state]}">${esc(STATE_TEXT[l.state])}</span></td><td>${esc(libHas(l))}</td><td>${esc(libNext(l))}</td><td><code>${esc(libWhere(l))}</code></td></tr>
${l.notes.length ? `<tr><td></td><td colspan="5" class="small muted">${esc(l.notes.join(" "))} <a href="${safeUrl(l.source)}">Source</a>, checked ${esc(l.checked)}.</td></tr>` : ""}`;
  return `<h2>Can we migrate yet? <span class="muted">(${libs.length} crypto libraries and runtimes)</span></h2>${p.summary.readiness ? `<p><b>${esc(p.summary.readiness.answer)}</b></p>` : ""}<p class="note small">${esc(LIBRARIES_NOTE)}</p>
<div class="wrap"><table><thead><tr><th>Library</th><th>Version</th><th>Status</th><th>Has now</th><th>Next step</th><th>Where</th></tr></thead><tbody>${libs.map(row).join("")}</tbody></table></div>`;
}

function fixesHtml(p: Plan): string {
  const fx = p.fixes ?? [];
  if (!fx.length) return "";
  const one = (f: FixSuggestion) => `<details id="${esc(f.id)}"><summary><b>${esc(f.id)}</b> ${esc(f.title)} <span class="muted">· ${esc(f.file)}:${f.line} · ${f.safety === "tighten" ? "tightens" : "check versions"}</span></summary>
<pre class="diff"><span class="del">-${esc(f.before)}</span>
<span class="add">+${esc(f.after)}</span></pre>
<p class="small">${esc(f.why)}</p><p class="small"><b>Safety</b> ${esc(SAFETY_TEXT[f.safety])}</p>${f.requires ? `<p class="small"><b>Requires</b> ${esc(f.requires)}</p>` : ""}${f.verify ? `<p class="small"><b>Check with</b> <code>${esc(f.verify)}</code></p>` : ""}
<p class="small muted">Fixes ${itemIdsOf(p, f).map((id) => `<a href="#${esc(id)}">${esc(id)}</a>`).join(", ")}</p></details>`;
  return `<h2>Suggested fixes <span class="muted">(${fx.length})</span></h2><p class="note small">Exact edits, also in <code>fixes.patch</code>. Nothing has been applied: review, check versions where noted, and test before deploying. Inserted text comes from ${esc(BRAND.name)}'s fix catalogue, never from your files.</p>${fx.map(one).join("\n")}`;
}

export function planHtml(p: Plan): string {
  const a = actionable(p);
  const s = p.summary;
  const row = (i: PlanItem) => `<tr><td>${esc(i.id)}</td><td><span class="pill ${i.priority}">${i.priority}</span> ${i.score}</td><td><code>${esc(i.file)}:${i.line}</code></td><td>${esc(i.what)}</td><td>${esc(RISK_TEXT[i.risk])}</td><td>${esc(i.replacement ?? "")}</td><td>${days(i.effort.days)}</td><td>${esc(i.owner.owner ?? "unassigned")}</td></tr>`;
  const detail = (i: PlanItem) => `<details id="${esc(i.id)}"><summary><span class="pill ${i.priority}">${i.priority}</span> <b>${esc(i.id)}</b> ${esc(i.what)} <span class="muted">· ${esc(i.file)}:${i.line}</span></summary>
<p><code>${esc(i.snippet)}</code></p><p>${esc(i.message)}</p>${i.replacement ? `<p><b>Fix:</b> ${esc(i.replacement)}</p>` : ""}${i.fixIds?.length ? `<p class="small"><b>Suggested edit:</b> ${i.fixIds.map((id) => `<a href="#${esc(id)}">${esc(id)}</a>`).join(", ")}</p>` : ""}
<p class="small"><b>Score ${i.score}</b>: ${i.factors.map((f) => `${esc(f.label)} (${f.points > 0 ? "+" : ""}${f.points})`).join("; ")}</p>
<p class="small"><b>Effort</b> ${i.effort.size}, ${days(i.effort.days)} days (rule-based: ${esc(i.effort.basis)})</p>
<p class="small"><b>Owner</b> ${esc(i.owner.owner ?? "unassigned")}${i.owner.owner ? ` (${i.owner.source}, ${i.owner.confidence} confidence)` : ""}</p>${i.owner.evidence.length ? `<ul class="small">${i.owner.evidence.map((e) => `<li>${esc(e.source)}: ${esc(e.detail)}</li>`).join("")}</ul>` : ""}
${i.deadline ? `<p class="small"><b>Deadline</b> ${esc(i.deadline.date)}: ${esc(i.deadline.label)}</p>` : ""}
${refsOf(p, i).length ? `<p class="small"><b>References</b> ${refsOf(p, i).map((r) => `<a href="${safeUrl(r.url)}" class="${r.status}">${esc(refLabel(r))}</a>`).join(", ")}</p>` : ""}
${i.ai ? `<div class="note small"><b>AI review</b> (${esc(i.ai.provider)} ${esc(i.ai.model)}, verdict: ${esc(i.ai.verdict)}): ${esc(i.ai.explanation)}${i.ai.steps.length ? `<ul>${i.ai.steps.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}${i.ai.effort ? `AI effort estimate: ${i.ai.effort.size}, ${days(i.ai.effort.days)} days` : ""}</div>` : ""}
</details>`;
  const waves = WAVES.map((w, n) => {
    const items = a.filter((i) => i.wave === n);
    return items.length ? `<h2>${esc(w)} <span class="muted">(${items.length})</span></h2><div class="wrap"><table><thead><tr><th>ID</th><th>Priority</th><th>Where</th><th>What</th><th>Risk</th><th>Fix</th><th>Days</th><th>Owner</th></tr></thead><tbody>${items.map(row).join("")}</tbody></table></div>` : "";
  }).join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(BRAND.name)} migration plan</title><style>${BASE_CSS}</style></head><body><main>
<h1>${esc(BRAND.name)} migration plan: ${esc(p.root)}</h1>
<p class="muted small">Generated ${esc(p.generatedAt.slice(0, 10))} · ${esc(BRAND.name)} ${esc(p.tool.version)} · Sector: ${esc(p.sector.name)} · ${esc(aiTag(p))}</p>
<div class="tiles"><div class="tile"><b>${a.length}</b>items</div><div class="tile"><b class="P1">${s.byPriority.P1}</b>P1</div><div class="tile"><b class="P2">${s.byPriority.P2}</b>P2</div><div class="tile"><b>${s.byPriority.P3 + s.byPriority.P4}</b>P3–P4</div><div class="tile"><b>${days(s.effortDays)}</b>engineer-days (rough)</div><div class="tile"><b>${s.unowned}</b>without owner</div></div>
<p class="note small">Effort figures are rough planning ranges, not quotes. Scores order the work; they are not probabilities. ${esc(p.sector.shelfLifeBasis)}${esc(CONTRACT_NOTE(p))}</p>
${p.image ? imageHtml(p.image) : ""}${p.warnings.length ? `<p class="small"><b>Not analysed:</b></p><ul class="small">${p.warnings.map((w) => `<li><code>${esc(w.file)}</code>: ${esc(w.message)}</li>`).join("")}</ul>` : ""}
${waves}${certificatesHtml(p)}${librariesHtml(p)}${fixesHtml(p)}<h2>Details</h2>${a.map(detail).join("\n")}
<h2>References</h2><ul class="small">${p.refs.map((r) => `<li><b class="${r.status}">${r.status.toUpperCase()}</b> · <a href="${safeUrl(r.url)}">${esc(r.citation)}</a>: ${esc(r.title)}. Checked ${esc(r.checked)}.${r.quote ? ` “${esc(r.quote)}”` : ""}${r.note ? ` <span class="muted">${esc(r.note)}</span>` : ""}</li>`).join("")}</ul>
</main></body></html>`;
}
