// Certificate lifetime planner: a "reissue by" date for every certificate QSafe found, in files or on live servers.
// Rule-based. The date is the earliest of: today (expired, or weak today), the renewal date before expiry, and the
// planning deadline for quantum-vulnerable signatures when the certificate outlives it. Publicly trusted TLS
// certificates also get the maximum lifetime their next renewal is allowed (CA/Browser Forum Baseline Requirements).
import type { RegRef } from "./sectors.ts";
import type { CertInfo, Finding } from "./types.ts";

/** CA/Browser Forum TLS Baseline Requirements §6.3.2, read in the Forum's own source repository. */
export const CABF_BR_REF: RegRef = {
  id: "cabf-br-6.3.2",
  title: "CA/Browser Forum TLS Baseline Requirements 2.3.2: maximum validity of publicly trusted TLS certificates",
  citation: "CA/B Forum TLS BR 2.3.2, §6.3.2",
  url: "https://github.com/cabforum/servercert/blob/main/docs/BR.md#632-certificate-operational-periods-and-key-pair-usage-periods",
  status: "verified",
  checked: "2026-12-14",
  topics: ["signatures"],
  quote: "Subscriber Certificates issued on or after 2027-03-15 and before 2029-03-15 SHOULD NOT have a Validity Period greater than 99 days and MUST NOT have a Validity Period greater than 100 days.",
  note: "Adopted by Ballot SC-081v3 (11 April 2025). Applies only to publicly trusted TLS server certificates; private CAs set their own rules.",
};

/** Maximum validity of a publicly trusted TLS certificate issued on or after each date (BR §6.3.2 table). */
export const PUBLIC_TLS_MAX_DAYS: { from: string; days: number }[] = [
  { from: "0000-01-01", days: 398 },
  { from: "2026-03-15", days: 200 },
  { from: "2027-03-15", days: 100 },
  { from: "2029-03-15", days: 47 },
];

export const publicMaxDays = (issued: Date) => {
  const d = issued.toISOString().slice(0, 10);
  return [...PUBLIC_TLS_MAX_DAYS].reverse().find((s) => d >= s.from)!.days;
};

const DAY = 86_400_000;
/** BR "Validity Period": notBefore through notAfter inclusive, in days of 86,400 seconds; any part of a day counts. */
export const validityDays = (c: Pick<CertInfo, "notBefore" | "notAfter">) => Math.ceil((Date.parse(c.notAfter) - Date.parse(c.notBefore) + 1000) / DAY);
const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);

export type CertTrust = "public" | "private" | "unknown";
export type CertDue = "now" | "90-days" | "later";

export interface CertPlan {
  /** C-001, C-002, …: ordered by reissue date. */
  id: string;
  subject: string; issuer: string; serial: string; commonName: string;
  key: string; signature: string; notBefore: string; notAfter: string;
  /** Validity period in days, counted as the Baseline Requirements count it. */
  lifetimeDays: number;
  /** Days from the scan to expiry; negative once expired. */
  daysLeft: number;
  trust: CertTrust; trustBasis: string;
  quantumVulnerable: boolean; classicallyWeak: boolean;
  reissueBy: string; due: CertDue;
  /** Why that date: each rule that set a candidate date, earliest first. */
  reasons: { date: string; why: string; refId?: string }[];
  /** For publicly trusted (or possibly public) certificates: the longest the next one may last, and renewals a year. */
  nextPublic?: { maxDays: number; renewalsPerYear: number; from: string };
  /** Every place the certificate was found, with the plan item for each. */
  locations: { file: string; line: number; itemId?: string; owner?: string | null }[];
  replacement: string;
}

export interface CertSummary { total: number; now: number; within90: number; pastDeadline: number; deadline?: string }

/** How sure we are that a certificate is publicly trusted. */
function trustOf(c: CertInfo): [CertTrust, string] {
  if (c.trusted === true) return ["public", "verified against the default trust store when probed"];
  if (c.trusted === false) return ["private", "did not verify against the default trust store when probed"];
  if (c.selfSigned) return ["private", "self-signed"];
  return ["unknown", "found in a file; trust can't be told from the certificate alone"];
}

/**
 * One entry per distinct certificate (issuer and serial number), from every finding that carries one.
 * `deadline` is the sector's planning date for quantum-vulnerable signatures; `itemOf` maps a finding to its plan item.
 */
export function planCertificates(
  findings: Finding[], now: Date,
  deadline?: { date: string; label: string; refId: string },
  itemOf: (f: Finding) => { id: string; owner: string | null } | undefined = () => undefined,
): CertPlan[] {
  const groups = new Map<string, Finding[]>();
  for (const f of findings) {
    if (!f.cert) continue;
    const k = `${f.cert.issuer}\u0000${f.cert.serial}`;
    groups.set(k, [...(groups.get(k) ?? []), f]);
  }
  const today = Date.parse(now.toISOString().slice(0, 10));
  const out: Omit<CertPlan, "id">[] = [];
  for (const fs of groups.values()) {
    const f = fs.find((x) => x.cert!.trusted !== undefined) ?? fs[0];
    const c = f.cert!;
    const [trust, trustBasis] = trustOf(c);
    const end = Date.parse(c.notAfter), lifetime = validityDays(c);
    const daysLeft = Math.floor((end - now.getTime()) / DAY);
    const qv = fs.some((x) => x.quantumVulnerable), weak = fs.some((x) => x.classicallyWeak);
    const reasons: CertPlan["reasons"] = [];
    if (end < now.getTime()) reasons.push({ date: isoDay(today), why: `Expired on ${isoDay(end)}.` });
    if (weak) reasons.push({ date: isoDay(today), why: `Weak today (${c.publicKey.name}, ${c.signatureAlgorithm.name}), whatever its expiry.` });
    // Renew a third of the way before expiry, at most 30 days early: the usual margin for automated renewal.
    const margin = Math.min(30, Math.ceil(lifetime / 3));
    if (end >= now.getTime()) reasons.push({ date: isoDay(end - margin * DAY), why: `Renew ${margin} days before it expires on ${isoDay(end)}.` });
    if (qv && deadline && isoDay(end) > deadline.date) {
      reasons.push({ date: deadline.date, why: `Valid until ${isoDay(end)}, past ${deadline.date} (${deadline.label}): replace it with a post-quantum (ML-DSA) certificate before then, or shorten its life now.`, refId: deadline.refId });
    }
    reasons.sort((a, b) => a.date.localeCompare(b.date));
    const first = reasons[0]?.date ?? isoDay(end);
    const reissueBy = first < isoDay(today) ? isoDay(today) : first;
    const left = (Date.parse(reissueBy) - today) / DAY;
    const due: CertDue = left <= 0 ? "now" : left <= 90 ? "90-days" : "later";
    let nextPublic: CertPlan["nextPublic"];
    if (trust !== "private") {
      const issue = new Date(Math.max(Date.parse(reissueBy), today));
      const maxDays = publicMaxDays(issue);
      nextPublic = { maxDays, renewalsPerYear: Math.ceil(365 / maxDays), from: isoDay(issue.getTime()) };
    }
    const cn = c.subject.match(/CN=([^,]+)/)?.[1]?.trim() ?? c.subject;
    out.push({
      subject: c.subject, issuer: c.issuer, serial: c.serial, commonName: cn,
      key: c.publicKey.name, signature: c.signatureAlgorithm.name, notBefore: c.notBefore, notAfter: c.notAfter,
      lifetimeDays: lifetime, daysLeft, trust, trustBasis, quantumVulnerable: qv, classicallyWeak: weak,
      reissueBy, due, reasons, ...(nextPublic ? { nextPublic } : {}),
      locations: fs.map((x) => { const i = itemOf(x); return { file: x.file, line: x.line, ...(i ? { itemId: i.id, owner: i.owner } : {}) }; })
        .sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line),
      replacement: weak
        ? "Reissue now with at least RSA-2048 or P-256 and SHA-256, then plan ML-DSA"
        : qv ? "Reissue with an ML-DSA key when your CA supports it; until then, keep lifetimes short so the switch is a routine renewal" : "Renew as usual",
    });
  }
  out.sort((a, b) => a.reissueBy.localeCompare(b.reissueBy) || a.commonName.localeCompare(b.commonName) || a.serial.localeCompare(b.serial));
  return out.map((c, n) => ({ id: `C-${String(n + 1).padStart(3, "0")}`, ...c }));
}

export function certSummary(certs: CertPlan[], deadline?: string): CertSummary {
  return {
    total: certs.length,
    now: certs.filter((c) => c.due === "now").length,
    within90: certs.filter((c) => c.due === "90-days").length,
    pastDeadline: deadline ? certs.filter((c) => c.quantumVulnerable && c.notAfter.slice(0, 10) > deadline).length : 0,
    ...(deadline ? { deadline } : {}),
  };
}
