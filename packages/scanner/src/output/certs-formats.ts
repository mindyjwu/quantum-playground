// Certificate lifetime plan writers: a section for the Markdown and HTML migration plans, a CSV, and an iCalendar file
// with one all-day event per "reissue by" date, so the dates can go straight into a team calendar.
import { BRAND } from "../brand.ts";
import { CABF_BR_REF, PUBLIC_TLS_MAX_DAYS, type CertDue, type CertPlan } from "../certs.ts";
import type { Plan } from "../plan.ts";
import { csvCell, esc } from "./plan-formats.ts";

/** What the CSV and calendar writers need: a plan, or a portfolio's merged certificate list. */
export type CertsView = Pick<Plan, "generatedAt" | "tool" | "root" | "certificates">;

const DUE_TEXT: Record<CertDue, string> = { now: "Now", "90-days": "Within 90 days", later: "Later" };
const TRUST_TEXT: Record<CertPlan["trust"], string> = { public: "Public", private: "Private", unknown: "Unknown" };
const mdCell = (s: unknown) => String(s ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
const where = (c: CertPlan) => c.locations.map((l) => `${l.file}:${l.line}`).join(", ");
const owners = (c: CertPlan) => [...new Set(c.locations.map((l) => l.owner).filter(Boolean))].join(", ") || "unassigned";
const lifetime = (c: CertPlan) => `${c.lifetimeDays} days`;
const nextText = (c: CertPlan) => c.nextPublic
  ? `${c.trust === "unknown" ? "If publicly trusted: " : ""}next one at most ${c.nextPublic.maxDays} days, so at least ${c.nextPublic.renewalsPerYear} renewal${c.nextPublic.renewalsPerYear > 1 ? "s" : ""} a year. Automate renewal (ACME).`
  : "";
const steps = PUBLIC_TLS_MAX_DAYS.slice(1).map((s) => `${s.days} days from ${s.from}`).join(", ");

export const CERTS_NOTE = `“Reissue by” is the earliest of: now (expired or weak today), the renewal date (a third of the lifetime before expiry, at most 30 days), and the planning date for quantum-vulnerable signatures when a certificate outlives it. Publicly trusted TLS certificates may last at most ${steps} (${CABF_BR_REF.citation}); private CAs set their own limits. Dates are also in certificates.ics.`;

export function certificatesHeadline(p: Plan): string {
  const s = p.summary.certificates!;
  return [
    `${s.total} certificate${s.total === 1 ? "" : "s"}`,
    s.now ? `${s.now} to reissue now` : "",
    s.within90 ? `${s.within90} within 90 days` : "",
    s.pastDeadline ? `${s.pastDeadline} valid past ${s.deadline} with a quantum-vulnerable key or signature` : "",
  ].filter(Boolean).join(" · ");
}

export function certificatesMarkdown(p: Plan): string[] {
  const cs = p.certificates ?? [];
  if (!cs.length) return [];
  const L = [`## Certificates: reissue by (${cs.length})`, "", `**${certificatesHeadline(p)}**`, "", `> ${CERTS_NOTE}`, ""];
  L.push("| ID | Reissue by | When | Certificate | Key / signature | Expires | Lifetime | Trust | Why | Found in | Owner |", "|---|---|---|---|---|---|---|---|---|---|---|");
  for (const c of cs) {
    L.push(`| ${c.id} | **${c.reissueBy}** | ${DUE_TEXT[c.due]} | ${mdCell(c.commonName)} | ${mdCell(`${c.key} / ${c.signature}`)} | ${c.notAfter.slice(0, 10)} | ${lifetime(c)} | ${TRUST_TEXT[c.trust]} (${mdCell(c.trustBasis)}) | ${mdCell([c.reasons[0]?.why, nextText(c)].filter(Boolean).join(" "))} | ${mdCell(where(c))} | ${mdCell(owners(c))} |`);
  }
  L.push("");
  return L;
}

export function certificatesHtml(p: Plan): string {
  const cs = p.certificates ?? [];
  if (!cs.length) return "";
  const cls: Record<CertDue, string> = { now: "P1", "90-days": "P2", later: "P4" };
  const row = (c: CertPlan) => `<tr><td>${esc(c.id)}</td><td><b>${esc(c.reissueBy)}</b><br><span class="pill ${cls[c.due]}">${esc(DUE_TEXT[c.due])}</span></td><td>${esc(c.commonName)}</td><td>${esc(c.key)}<br><span class="muted">${esc(c.signature)}</span></td><td>${esc(c.notAfter.slice(0, 10))}<br><span class="muted">${esc(lifetime(c))}</span></td><td>${esc(TRUST_TEXT[c.trust])}<br><span class="muted">${esc(c.trustBasis)}</span></td><td>${c.reasons.map((r) => `${esc(r.date)}: ${esc(r.why)}`).join("<br>")}${c.nextPublic ? `<br><b>${esc(nextText(c))}</b>` : ""}</td><td>${c.locations.map((l) => `<code>${esc(l.file)}:${l.line}</code>${l.itemId ? ` <a href="#${esc(l.itemId)}">${esc(l.itemId)}</a>` : ""}`).join("<br>")}</td><td>${esc(owners(c))}</td></tr>`;
  return `<h2>Certificates: reissue by <span class="muted">(${cs.length})</span></h2><p><b>${esc(certificatesHeadline(p))}</b></p><p class="note small">${esc(CERTS_NOTE)}</p><div class="wrap"><table><thead><tr><th>ID</th><th>Reissue by</th><th>Certificate</th><th>Key / signature</th><th>Expires</th><th>Trust</th><th>Why</th><th>Found in</th><th>Owner</th></tr></thead><tbody>${cs.map(row).join("")}</tbody></table></div>`;
}

export function certificatesCsv(p: CertsView): string {
  const head = ["id", "reissue_by", "when", "common_name", "subject", "issuer", "serial", "key", "signature", "not_before", "not_after", "lifetime_days", "days_left", "trust", "trust_basis",
    "quantum_vulnerable", "weak_today", "reasons", "next_public_max_days", "renewals_per_year", "replacement", "found_in", "plan_items", "owners"];
  const rows = (p.certificates ?? []).map((c) => [
    c.id, c.reissueBy, DUE_TEXT[c.due], c.commonName, c.subject, c.issuer, c.serial, c.key, c.signature, c.notBefore, c.notAfter, c.lifetimeDays, c.daysLeft, c.trust, c.trustBasis,
    c.quantumVulnerable, c.classicallyWeak, c.reasons.map((r) => `${r.date}: ${r.why}`).join(" | "), c.nextPublic?.maxDays ?? "", c.nextPublic?.renewalsPerYear ?? "", c.replacement,
    where(c), c.locations.map((l) => l.itemId).filter(Boolean).join(" "), owners(c),
  ]);
  return [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

// ---------- iCalendar (RFC 5545) ----------
/** TEXT value: escape backslash, semicolon, comma and newlines; drop other control characters. */
const icsText = (s: string) => s.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
/** Fold content lines at 75 octets (§3.1), without splitting a UTF-8 character. */
function fold(line: string): string {
  const out: string[] = [];
  let cur = "", bytes = 0;
  for (const ch of line) {
    const n = byteLength(ch);
    if (bytes + n > (out.length ? 74 : 75)) { out.push(cur); cur = ""; bytes = 0; }
    cur += ch; bytes += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}
/** Stable short id for calendar UIDs (FNV-1a, 64-bit). Not for security; keeps this file free of Node built-ins for the browser build. */
function fnv1a(s: string): string {
  let h = 0xcbf29ce484222325n;
  for (const b of new TextEncoder().encode(s)) h = BigInt.asUintN(64, (h ^ BigInt(b)) * 0x100000001b3n);
  return h.toString(16).padStart(16, "0");
}
const byteLength = (s: string) => new TextEncoder().encode(s).length;
const day = (d: string) => d.replace(/-/g, "");
const nextDay = (d: string) => new Date(Date.parse(d) + 86_400_000).toISOString().slice(0, 10).replace(/-/g, "");

export function certificatesIcs(p: CertsView): string {
  const stamp = p.generatedAt.replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const ev = (uid: string, date: string, summary: string, description: string) => [
    "BEGIN:VEVENT", `UID:${uid}`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${day(date)}`, `DTEND;VALUE=DATE:${nextDay(date)}`,
    `SUMMARY:${icsText(summary)}`, `DESCRIPTION:${icsText(description)}`, "TRANSP:TRANSPARENT", "END:VEVENT",
  ];
  const cs = p.certificates ?? [];
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", `PRODID:-//${BRAND.name}//${BRAND.name} ${p.tool.version}//EN`, "CALSCALE:GREGORIAN", "METHOD:PUBLISH", `X-WR-CALNAME:${icsText(`${BRAND.name} certificate plan: ${p.root}`)}`];
  for (const c of cs) {
    const key = fnv1a(`${c.issuer}\u0000${c.serial}`);
    lines.push(...ev(`${key}-${c.reissueBy}@${BRAND.cli}`, c.reissueBy, `Reissue certificate ${c.commonName} (${c.id})`, [
      `${c.commonName}: ${c.key}, ${c.signature}, expires ${c.notAfter.slice(0, 10)}.`,
      ...c.reasons.map((r) => `${r.date}: ${r.why}`),
      nextText(c), `Fix: ${c.replacement}.`, `Found in: ${where(c)}.`, `Owner: ${owners(c)}.`, `From the ${BRAND.name} plan for ${p.root}, generated ${p.generatedAt.slice(0, 10)}.`,
    ].filter(Boolean).join("\n")));
  }
  // The dates public certificate lifetimes shrink, when any certificate might be publicly trusted.
  if (cs.some((c) => c.trust !== "private")) {
    const today = p.generatedAt.slice(0, 10);
    for (const s of PUBLIC_TLS_MAX_DAYS.slice(1)) if (s.from > today) {
      lines.push(...ev(`cabf-max-${s.days}-days-${s.from}@${BRAND.cli}`, s.from, `Public TLS certificates: at most ${s.days} days from today`,
        `Publicly trusted TLS certificates issued from ${s.from} may last at most ${s.days} days (${CABF_BR_REF.citation}). Check renewal is automated.`));
    }
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
