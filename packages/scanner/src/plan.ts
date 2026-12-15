// Migration plan: one item per finding, with score, wave, effort, owner and the references that apply.
// Deterministic by default. If an AI provider ran (see ai/analyze.ts), its explanation, effort and verdict are added
// next to the rule-based ones and marked as AI output; the risk score and priority never come from the AI.
import type { ImageInfo } from "./image/types.ts";
import { CABF_BR_REF, certSummary, planCertificates, type CertPlan, type CertSummary } from "./certs.ts";
import type { FixSuggestion } from "./fix/fixes.ts";
import { BRAND } from "./brand.ts";
import { assessDependencies, readinessSummary, type LibraryStatus, type ReadinessSummary } from "./deps/assess.ts";
import { RISK_ORDER } from "./catalog.ts";
import type { OwnerAssignment } from "./owners.ts";
import { scoreFinding, type Factor, type Priority } from "./risk.ts";
import type { RegRef, SectorProfile } from "./sectors.ts";
import type { Finding, ScanResult } from "./types.ts";

export type Size = "S" | "M" | "L" | "XL";
export interface Effort { size: Size; days: [number, number]; basis: string }
export interface AiNote {
  provider: string; model: string;
  verdict: "confirmed" | "likely-false-positive" | "needs-review";
  explanation: string; effort?: Effort; steps: string[];
}

export interface PlanItem {
  id: string; findingId: string; priority: Priority; score: number; factors: Factor[];
  wave: 0 | 1 | 2 | 3 | 4; waveName: string;
  file: string; line: number; detector: string; ruleId: string;
  what: string; risk: Finding["risk"]; confidence: Finding["confidence"];
  snippet: string; message: string; replacement?: string;
  effort: Effort; owner: OwnerAssignment; refIds: string[]; deadline?: { date: string; label: string; refId: string };
  ai?: AiNote;
  /** Ids of suggested fixes (Plan.fixes) that address this finding. */
  fixIds?: string[];
}

export interface Plan {
  tool: { name: string; version: string }; generatedAt: string; root: string;
  /** Set when the scan was of a saved container image. */
  image?: ImageInfo;
  sector: { id: string; name: string; shelfLifeYears: number; shelfLifeBasis: string };
  refs: RegRef[]; deadlines: SectorProfile["deadlines"];
  items: PlanItem[];
  /** Exact, reviewable edits for findings whose fix is mechanical. Nothing is applied. */
  fixes?: FixSuggestion[];
  /** Crypto libraries and runtimes from manifests and lockfiles, and what post-quantum cryptography each version can do. */
  libraries?: LibraryStatus[];
  warnings: { file: string; message: string }[];
  contracts: { scanned: number; withFindings: number };
  /** Every distinct certificate found, with a "reissue by" date (see certs.ts). */
  certificates?: CertPlan[];
  /** Live servers probed, if any; codeScanned is false for a probe-only run. */
  live?: { probed: number; reachable: number; codeScanned: boolean };
  summary: { total: number; byPriority: Record<Priority, number>; byWave: Record<string, number>; effortDays: [number, number]; unowned: number; readiness?: ReadinessSummary; certificates?: CertSummary; ai: { used: boolean; provider?: string; model?: string; sent?: number; flaggedFalsePositive?: number; error?: string } };
}

export const WAVES = [
  "Wave 0: fix now (exposed secrets, broken crypto)",
  "Wave 1: key exchange and encryption (harvest-now-decrypt-later)",
  "Wave 2: signatures and certificates",
  "Wave 3: monitor and verify",
  "Wave 4: contracts (amend, or renegotiate at renewal)",
] as const;

export function waveOf(f: Finding, topics: string[]): PlanItem["wave"] {
  // Contract clauses are fixed by Legal and Vendor Management, on their own timeline; priority still reflects severity.
  if (f.detector === "contract") return f.risk === "quantum-safe" || f.risk === "hybrid" ? 3 : 4;
  if (f.risk === "secret-exposed" || f.risk === "classically-weak") return 0;
  if (f.risk === "quantum-vulnerable") return topics.includes("key-establishment") ? 1 : 2;
  return 3;
}

const CONTRACT_WHAT: Record<string, string> = {
  "contract.no-crypto-agility": "No crypto-agility clause", "contract.fips-140-2": "FIPS 140-2 requirement", "contract.fips-186-4": "Withdrawn FIPS 186-4 cited",
  "contract.change-lock": "Algorithm change needs consent", "contract.long-key-lifetime": "Long key lifetime", "contract.term-past-2030": "Term runs past 2030",
};

export function whatOf(f: Finding): string {
  if (f.contract) return `${f.algorithm ? f.algorithm.name : CONTRACT_WHAT[f.ruleId] ?? f.ruleId} in ${f.file.split("/").pop()}${f.contract.clause ? ` §${f.contract.clause}` : ""}`;
  if (f.cert) return `Certificate ${f.cert.subject} (${f.cert.publicKey.name}, ${f.cert.signatureAlgorithm.name})`;
  if (f.algorithm) return f.algorithm.name;
  if (f.protocol) {
    const t = f.protocol.type.toUpperCase(), v = f.protocol.versions ?? [];
    return v.length ? (v.every((x) => x.toUpperCase().startsWith(t)) ? v.join(", ") : `${t} ${v.join(", ")}`) : t;
  }
  if (f.material) return f.material.type.replace("-", " ");
  return f.ruleId;
}

/** Fallback fix text when a detector gave none. */
export function defaultReplacement(f: Finding): string | undefined {
  if (f.replacement) return f.replacement;
  if (f.protocol?.type === "tls" || /tls/i.test(f.ruleId)) return f.classicallyWeak ? "TLS 1.2 minimum, prefer TLS 1.3 (with a hybrid ML-KEM group where supported)" : "TLS 1.3 with a hybrid ML-KEM group where supported";
  return undefined;
}

/** Rule-based effort estimate. Rough planning ranges in engineer-days, labelled as such in every report. */
export function estimateEffort(f: Finding): Effort {
  const e = (size: Size, lo: number, hi: number, basis: string): Effort => ({ size, days: [lo, hi], basis });
  if (f.risk === "secret-exposed")
    return f.material?.type === "private-key"
      ? e("M", 1, 3, "Rotate the key pair, reissue anything it signed or protects, remove it from the repository and its history")
      : e("S", 0.5, 1, "Rotate the credential, move it to a secrets manager, remove it from the repository and its history");
  if (f.detector !== "contract" && (f.risk === "hybrid" || f.risk === "quantum-safe" || f.risk === "info")) return e("S", 0, 0.5, "Confirm the configuration and keep it");
  if (f.risk === "quantum-weakened") return e("S", 0.5, 1, "Move to 256-bit keys where data must stay confidential for decades");
  if (f.detector === "contract") return f.risk === "contract-gap" || f.classicallyWeak || f.quantumVulnerable
    ? e("S", 0.5, 2, "Legal and vendor management, per clause: amend it, or renegotiate at renewal (several clauses usually go in one amendment); the engineering change follows")
    : e("S", 0, 0.5, "Confirm the commitment is being delivered");
  if (f.cert) return f.classicallyWeak
    ? e("S", 0.5, 2, "Reissue the certificate with a current key size and SHA-256 signature, then roll it out")
    : e("L", 5, 15, "Plan the move to post-quantum or hybrid certificates; depends on CA, client and HSM support");
  if (f.detector === "x509" || f.asset === "related-crypto-material") return e("M", 1, 3, "Generate new keys, update keystores and every consumer");
  if (f.detector === "live/tls") return f.classicallyWeak
    ? e("S", 0.5, 1, "Change the server or load balancer TLS settings and check which clients still connect")
    : e("S", 1, 3, "Enable X25519MLKEM768 on the server, load balancer or CDN (may need a software upgrade); check clients");
  if (f.detector === "live/ssh") return e("S", 0.5, 2, "Upgrade OpenSSH or change sshd_config on the host, then test logins and automation");
  if (/^config\/(terraform|cloudformation)/.test(f.detector)) return e("S", 1, 3, "Change the key spec or policy, plan key rotation and data re-encryption");
  if (/^config\/kubernetes/.test(f.detector)) return e("S", 0.5, 2, "Update the manifest or cert-manager issuer and redeploy");
  if (f.detector.startsWith("config/")) return f.classicallyWeak
    ? e("S", 0.5, 1, "Remove the weak protocol or cipher from the configuration and test clients")
    : e("S", 1, 3, "Enable hybrid post-quantum key exchange where server, library and clients support it; test compatibility");
  if (f.detector.startsWith("code/")) return f.classicallyWeak
    ? e("M", 1, 3, "Replace the weak primitive in code; migrate stored data or hashes if any")
    : e("M", 3, 8, "Change the algorithm in code and tests, keep interoperability, migrate stored keys or signatures");
  return e("M", 2, 5, "Investigate and replace");
}

export interface PlanInput {
  result: ScanResult; sector: SectorProfile; owners: (f: Finding) => OwnerAssignment;
  ai?: Map<string, AiNote>; aiMeta?: Plan["summary"]["ai"]; now?: Date;
  fixes?: FixSuggestion[];
}

export function buildPlan(p: PlanInput): Plan {
  const now = p.now ?? new Date();
  const fixIdsOf = new Map<string, string[]>();
  for (const fx of p.fixes ?? []) for (const id of fx.findingIds) fixIdsOf.set(id, [...(fixIdsOf.get(id) ?? []), fx.id]);
  const items: PlanItem[] = p.result.findings.map((f) => {
    const s = scoreFinding(f, p.sector, now);
    const wave = waveOf(f, s.topics);
    const refIds = p.sector.refs.filter((r) => r.topics.some((t) => s.topics.includes(t))).map((r) => r.id);
    const dl = p.sector.deadlines.filter((d) => s.topics.includes(d.topic) && f.quantumVulnerable).sort((a, b) => a.date.localeCompare(b.date))[0];
    return {
      id: "", findingId: f.id, priority: s.priority, score: s.score, factors: s.factors, wave, waveName: WAVES[wave],
      file: f.file, line: f.line, detector: f.detector, ruleId: f.ruleId, what: whatOf(f), risk: f.risk, confidence: f.confidence,
      snippet: f.snippet, message: f.message, replacement: defaultReplacement(f), effort: estimateEffort(f), owner: p.owners(f), refIds,
      deadline: dl ? { date: dl.date, label: dl.label, refId: dl.refId } : undefined, ai: p.ai?.get(f.id),
      ...(fixIdsOf.has(f.id) ? { fixIds: fixIdsOf.get(f.id) } : {}),
    };
  });
  items.sort((a, b) => b.score - a.score || a.wave - b.wave || RISK_ORDER.indexOf(a.risk) - RISK_ORDER.indexOf(b.risk) || a.file.localeCompare(b.file) || a.line - b.line);
  items.forEach((it, i) => (it.id = `Q-${String(i + 1).padStart(3, "0")}`));

  const actionable = items.filter((i) => i.risk !== "quantum-safe" && i.risk !== "info");
  const byPriority = { P1: 0, P2: 0, P3: 0, P4: 0 } as Record<Priority, number>;
  const byWave: Record<string, number> = {};
  for (const i of actionable) { byPriority[i.priority]++; byWave[i.waveName] = (byWave[i.waveName] ?? 0) + 1; }
  const libraries = p.result.dependencies ? assessDependencies(p.result.dependencies) : undefined;
  const sigDeadline = p.sector.deadlines.filter((d) => d.topic === "signatures").sort((a, b) => a.date.localeCompare(b.date))[0];
  const itemByFinding = new Map(items.map((i) => [i.findingId, i]));
  const certificates = planCertificates(p.result.findings, now, sigDeadline, (f) => { const i = itemByFinding.get(f.id); return i && { id: i.id, owner: i.owner.owner }; });
  const effortDays = actionable.reduce<[number, number]>((s, i) => [s[0] + i.effort.days[0], s[1] + i.effort.days[1]], [0, 0]);
  return {
    tool: { name: BRAND.name, version: BRAND.version }, generatedAt: now.toISOString(), root: p.result.root,
    ...(p.result.image ? { image: p.result.image } : {}),
    sector: { id: p.sector.id, name: p.sector.name, shelfLifeYears: p.sector.shelfLifeYears, shelfLifeBasis: p.sector.shelfLifeBasis },
    refs: certificates.length ? [...p.sector.refs, CABF_BR_REF] : p.sector.refs, deadlines: p.sector.deadlines, items, ...(p.fixes ? { fixes: p.fixes } : {}),
    ...(libraries ? { libraries } : {}),
    ...(certificates.length ? { certificates } : {}),
    warnings: p.result.warnings ?? [],
    ...(p.result.live ? { live: { ...p.result.live, codeScanned: p.result.filesScanned > 0 } } : {}),
    contracts: { scanned: p.result.contractsScanned ?? 0, withFindings: new Set(actionable.filter((i) => i.detector === "contract" && i.risk !== "hybrid").map((i) => i.file)).size },
    summary: {
      total: actionable.length, byPriority, byWave, effortDays: [round(effortDays[0]), round(effortDays[1])],
      unowned: actionable.filter((i) => !i.owner.owner).length, ...(libraries ? { readiness: readinessSummary(libraries) } : {}),
      ...(certificates.length ? { certificates: certSummary(certificates, sigDeadline?.date) } : {}), ai: p.aiMeta ?? { used: false },
    },
  };
}

const round = (n: number) => Math.round(n * 2) / 2;
