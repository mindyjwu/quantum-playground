// Portfolio reports: Markdown (for a status update or wiki), one self-contained HTML page (no scripts, no external
// fonts or images) and a CSV with one row per repository.
import { BRAND } from "../brand.ts";
import { STATE_TEXT } from "../deps/assess.ts";
import { BLOCKING, NO_TEAM, RANK_BASIS, type Portfolio, type PortfolioCert, type PortfolioRepo } from "../portfolio.ts";
import { CERTS_NOTE } from "./certs-formats.ts";
import { BASE_CSS, csvCell, esc } from "./plan-formats.ts";

const PRI = ["P1", "P2", "P3", "P4"] as const;
const days = (d: [number, number]) => (d[0] === d[1] ? `${d[0]}` : `${d[0]}–${d[1]}`);
const plural = (n: number, w: string, ws = `${w}s`) => `${n} ${n === 1 ? w : ws}`;
/** Markdown table cell: escape markup and neutralise @-mentions, since repository and team names come from users. */
const md = (s: unknown) => String(s ?? "").replace(/[\r\n]+/g, " ").replace(/[\\|`*_<>[\]]/g, (c) => `\\${c}`).replace(/@/g, "@​");
const table = (head: string[], rows: (string | number)[][]) =>
  [`| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${r.join(" | ")} |`)].join("\n");
const DUE_TEXT = { now: "Now", "90-days": "Within 90 days", later: "Later" } as const;
const libVersions = (h: Portfolio["libraries"][number]) => h.repos.map((r) => `${r.repo} ${r.version ?? "?"}`).join(", ");
const nowText = (r: PortfolioRepo) => [r.secrets ? plural(r.secrets, "exposed secret") : "", r.weakToday ? `${r.weakToday} weak today` : ""].filter(Boolean).join(", ") || "—";

/** One sentence for a CISO or a board update. */
export function portfolioHeadline(p: Portfolio): string {
  const t = p.totals, c = t.certificates;
  return [
    `${plural(t.repos, "repository", "repositories")}: ${t.reposNeedingActionNow} need${t.reposNeedingActionNow === 1 ? "s" : ""} action now (${plural(t.secrets, "exposed secret")}, ${t.weakToday} weak today)`,
    `${t.byPriority.P1} P1 and ${t.byPriority.P2} P2 findings`,
    c.total ? `${plural(c.total, "certificate")} (${c.now} to reissue now, ${c.within90} within 90 days${c.shared ? `, ${c.shared} in more than one repository` : ""})` : "",
    `rough effort ${days(t.effortDays)} engineer-days`,
  ].filter(Boolean).join("; ") + ".";
}

/** The next steps that cut across repositories. */
export function portfolioActions(p: Portfolio): string[] {
  const t = p.totals, out: string[] = [];
  const nowRepos = p.repos.filter((r) => r.fixNow > 0);
  if (nowRepos.length) out.push(`Fix today's problems first in ${nowRepos.slice(0, 5).map((r) => r.name).join(", ")}${nowRepos.length > 5 ? ` and ${nowRepos.length - 5} more` : ""}: rotate exposed secrets and remove weak cryptography (Wave 0 in each plan).`);
  const lib = p.libraries.filter((l) => l.blocking > 1);
  for (const l of lib.slice(0, 3)) {
    const where = `${l.blocking} repositories (${l.repos.filter((r) => BLOCKING.includes(r.state)).map((r) => r.repo).join(", ")})`;
    out.push(l.alternative && !l.upgradeTo
      ? `Replace ${l.display} in ${where}, as one piece of work: ${l.alternative}.`
      : `Upgrade ${l.display} once for ${where}${l.upgradeTo ? ` to ${l.upgradeTo} or later` : ""}${l.alternative ? `; or instead: ${l.alternative}` : ""}.`);
  }
  const shared = p.certificates.filter((c) => c.repos.length > 1);
  if (shared.length) out.push(`Coordinate ${plural(shared.length, "shared certificate")}: ${shared.length === 1 ? "it is" : "each is"} one reissue, rolled out to every repository that holds it (${shared.slice(0, 3).map((c) => `${c.commonName} in ${c.repos.join(", ")}`).join("; ")}).`);
  if (t.certificates.now || t.certificates.within90) out.push(`Put the reissue dates in the team calendar: certificates.ics has ${plural(t.certificates.total, "date")} across all repositories.`);
  const noTeam = p.repos.filter((r) => r.team === NO_TEAM).length;
  if (noTeam) out.push(`Give ${plural(noTeam, "repository", "repositories")} a team in the repos file, so the work has an owner.`);
  if (t.unowned) out.push(`${plural(t.unowned, "finding")} ${t.unowned === 1 ? "has" : "have"} no owner; add CODEOWNERS or run without --no-git so git history can suggest one.`);
  return out;
}

const repoLink = (r: PortfolioRepo, html: boolean) => r.reportDir
  ? html ? `<a href="${esc(`${r.reportDir}/migration-plan.html`)}">${esc(r.name)}</a>` : `[${md(r.name)}](${`${r.reportDir}/migration-plan.md`.split("/").map((x) => encodeURIComponent(x).replace(/[()!*']/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)).join("/")})`
  : html ? esc(r.name) : md(r.name);
const certWhere = (c: PortfolioCert) => c.locations.map((l) => `${l.file}:${l.line}`).join(", ");

export function portfolioMarkdown(p: Portfolio): string {
  const t = p.totals;
  const L = [`# ${BRAND.name} portfolio: ${plural(t.repos, "repository", "repositories")}`, "", `${p.sector.name} · ${p.generatedAt.slice(0, 10)}`, "", `**${portfolioHeadline(p)}**`, ""];
  for (const w of p.warnings) L.push(`> ⚠️ ${md(w)}`, "");
  for (const f of p.failed) L.push(`> ⚠️ Not included: ${md(f.name)}: ${md(f.reason)}`, "");
  const acts = portfolioActions(p);
  if (acts.length) L.push("## What to do next", "", ...acts.map((a, i) => `${i + 1}. ${md(a)}`), "");
  L.push("## Repositories, most urgent first", "", RANK_BASIS, "",
    table(["#", "Repository", "Team", "Fix now", ...PRI, "Open", "Effort (days)", "Certificates now / 90 days", "Blocking libraries", "Unowned"],
      p.repos.map((r) => [r.rank, repoLink(r, false), md(r.team), md(nowText(r)), ...PRI.map((k) => r.byPriority[k]), r.open, days(r.effortDays),
        r.certificates ? `${r.certificates.now} / ${r.certificates.within90}` : "—", `${r.blockingLibraries} of ${r.libraries}`, r.unowned])), "");
  L.push("## Teams", "", table(["Team", "Repositories", "Fix now", ...PRI, "Open", "Effort (days)", "Certificates now", "Unowned"],
    p.teams.map((x) => [md(x.team), x.repos, x.fixNow, ...PRI.map((k) => x.byPriority[k]), x.open, days(x.effortDays), x.certificatesNow, x.unowned])), "");
  if (p.libraries.length) {
    L.push("## Libraries across repositories", "", "Upgrade a library once and every repository that uses it can move. Blocking means the version found can't do post-quantum cryptography (or needs an upgrade first).", "",
      table(["Library or runtime", "Worst status", "Blocking in", "Versions", "Next"], p.libraries.map((l) => [md(`${l.display} (${l.ecosystem})`), STATE_TEXT[l.state], `${l.blocking} of ${l.repos.length}`, md(libVersions(l)), md(l.alternative ? `Instead: ${l.alternative}` : l.upgradeTo ? `Upgrade to ${l.upgradeTo}+` : "")])), "");
  }
  if (p.certificates.length) {
    L.push(`## Certificates across repositories (${p.certificates.length})`, "", `> ${md(CERTS_NOTE)}`, "",
      table(["ID", "Reissue by", "When", "Certificate", "Key / signature", "Expires", "Repositories", "Found in"], p.certificates.map((c) => [c.id, `**${c.reissueBy}**`, DUE_TEXT[c.due], md(c.commonName), md(`${c.key} / ${c.signature}`), c.notAfter.slice(0, 10), md(c.repos.join(", ")), md(certWhere(c))])), "");
  }
  L.push("---", `Generated by ${BRAND.name} ${BRAND.version}. Each repository's full plan, fixes and evidence are in its own report folder. Effort is the plans' rule-based estimate, not a quote.`);
  return L.join("\n") + "\n";
}

export function portfolioHtml(p: Portfolio): string {
  const t = p.totals;
  const pri = (r: { byPriority: Record<string, number> }) => PRI.map((k) => `<td>${r.byPriority[k] ? `<span class="${k}"><b>${r.byPriority[k]}</b></span>` : 0}</td>`).join("");
  const rows = p.repos.map((r) => `<tr><td>${r.rank}</td><td>${repoLink(r, true)}${r.source === "report" ? `<br><span class="muted small">report from ${esc(r.scannedAt.slice(0, 10))}</span>` : ""}</td><td>${esc(r.team)}</td><td>${r.fixNow ? `<span class="pill P1">${esc(nowText(r))}</span>` : "—"}</td>${pri(r)}<td>${r.open}</td><td class="nw">${esc(days(r.effortDays))}</td><td>${r.certificates ? `${r.certificates.now} / ${r.certificates.within90}` : "—"}</td><td>${r.blockingLibraries} of ${r.libraries}</td><td>${r.unowned}</td></tr>`).join("");
  const teams = p.teams.map((x) => `<tr><td>${esc(x.team)}</td><td>${x.repos}</td><td>${x.fixNow}</td>${pri(x)}<td>${x.open}</td><td>${esc(days(x.effortDays))}</td><td>${x.certificatesNow}</td><td>${x.unowned}</td></tr>`).join("");
  const STATE_CLASS: Record<string, string> = { ready: "verified", partial: "P3", upgrade: "P2", "no-pqc": "P1", prototype: "P2", system: "P4", "unknown-version": "P4" };
  const libs = p.libraries.map((l) => `<tr><td>${esc(l.display)} <span class="muted small">${esc(l.ecosystem)}</span></td><td><span class="pill ${STATE_CLASS[l.state]}">${esc(STATE_TEXT[l.state])}</span></td><td>${l.blocking} of ${l.repos.length}</td><td class="small">${esc(libVersions(l))}</td><td class="small">${esc(l.alternative ? `Instead: ${l.alternative}` : l.upgradeTo ? `Upgrade to ${l.upgradeTo}+` : "")}</td></tr>`).join("");
  const cls = { now: "P1", "90-days": "P2", later: "P4" } as const;
  const certs = p.certificates.map((c) => `<tr><td class="nw">${esc(c.id)}</td><td class="nw"><b>${esc(c.reissueBy)}</b><br><span class="pill ${cls[c.due]}">${esc(DUE_TEXT[c.due])}</span></td><td>${esc(c.commonName)}</td><td>${esc(c.key)}<br><span class="muted">${esc(c.signature)}</span></td><td class="nw">${esc(c.notAfter.slice(0, 10))}</td><td>${c.repos.length > 1 ? `<b>${esc(c.repos.join(", "))}</b>` : esc(c.repos[0])}</td><td class="small">${c.locations.map((l) => `<code>${esc(l.file)}:${l.line}</code>`).join("<br>")}</td></tr>`).join("");
  const acts = portfolioActions(p);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(BRAND.name)} portfolio</title><style>${BASE_CSS}
.warn{border-left:3px solid var(--p2);padding:4px 10px;margin:8px 0}.nw{white-space:nowrap}</style></head>
<body><main><h1>Post-quantum migration portfolio</h1><p class="muted">${esc(BRAND.name)} · ${esc(p.sector.name)} · ${esc(p.generatedAt.slice(0, 10))}</p>
<p><strong>${esc(portfolioHeadline(p))}</strong></p>${p.warnings.map((w) => `<p class="warn small">${esc(w)}</p>`).join("")}${p.failed.map((f) => `<p class="warn small">Not included: ${esc(f.name)}: ${esc(f.reason)}</p>`).join("")}
<div class="tiles"><div class="tile"><b>${t.repos}</b>repositories</div><div class="tile"><b class="P1">${t.reposNeedingActionNow}</b>need action now</div><div class="tile"><b>${t.byPriority.P1}</b>P1 findings</div><div class="tile"><b>${t.certificates.now + t.certificates.within90}</b>certificates due in 90 days</div><div class="tile"><b>${t.blockingLibraries}</b>libraries blocking</div><div class="tile"><b>${esc(days(t.effortDays))}</b>engineer-days</div></div>
${acts.length ? `<h2>What to do next</h2><ol>${acts.map((a) => `<li>${esc(a)}</li>`).join("")}</ol>` : ""}
<h2>Repositories, most urgent first</h2><p class="small muted">${esc(RANK_BASIS)}</p><div class="wrap"><table><thead><tr><th>#</th><th>Repository</th><th>Team</th><th>Fix now</th>${PRI.map((k) => `<th>${k}</th>`).join("")}<th>Open</th><th>Effort (days)</th><th>Certificates now / 90 days</th><th>Blocking libraries</th><th>Unowned</th></tr></thead><tbody>${rows}</tbody></table></div>
<h2>Teams</h2><div class="wrap"><table><thead><tr><th>Team</th><th>Repositories</th><th>Fix now</th>${PRI.map((k) => `<th>${k}</th>`).join("")}<th>Open</th><th>Effort (days)</th><th>Certificates now</th><th>Unowned</th></tr></thead><tbody>${teams}</tbody></table></div>
${p.libraries.length ? `<h2>Libraries across repositories</h2><p class="small muted">Upgrade a library once and every repository that uses it can move.</p><div class="wrap"><table><thead><tr><th>Library or runtime</th><th>Worst status</th><th>Blocking in</th><th>Versions</th><th>Next</th></tr></thead><tbody>${libs}</tbody></table></div>` : ""}
${p.certificates.length ? `<h2>Certificates across repositories <span class="muted">(${p.certificates.length})</span></h2><p class="note small">${esc(CERTS_NOTE)}</p><div class="wrap"><table><thead><tr><th>ID</th><th>Reissue by</th><th>Certificate</th><th>Key / signature</th><th>Expires</th><th>Repositories</th><th>Found in</th></tr></thead><tbody>${certs}</tbody></table></div>` : ""}
<p class="small muted">Generated by ${esc(BRAND.name)} ${esc(BRAND.version)}. Each repository's full plan, fixes and evidence are in its own report folder. Effort is the plans' rule-based estimate, not a quote.</p></main></body></html>
`;
}

export function portfolioCsv(p: Portfolio): string {
  const head = ["rank", "repository", "team", "source", "scanned_at", "sector", "fix_now", "exposed_secrets", "weak_today", "quantum_vulnerable", "p1", "p2", "p3", "p4", "open",
    "effort_days_low", "effort_days_high", "unowned", "certificates", "certificates_now", "certificates_90_days", "libraries", "blocking_libraries", "readiness", "report"];
  const rows = p.repos.map((r) => [r.rank, r.name, r.team, r.source, r.scannedAt, r.sector, r.fixNow, r.secrets, r.weakToday, r.quantumVulnerable, ...PRI.map((k) => r.byPriority[k]), r.open,
    r.effortDays[0], r.effortDays[1], r.unowned, r.certificates?.total ?? 0, r.certificates?.now ?? 0, r.certificates?.within90 ?? 0, r.libraries, r.blockingLibraries, r.readiness ?? "", r.reportDir ?? ""]);
  return [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
