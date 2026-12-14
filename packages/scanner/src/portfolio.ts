// Portfolio: many repositories' migration plans rolled up into one view for a CISO or a platform team.
// Which repositories need work first, per team totals, certificates that appear in more than one repository (one
// reissue, several places to change), and crypto libraries that block several repositories at once (one upgrade
// helps all of them).
//
// Browser-safe: no Node built-ins. Each input is a plan.json from `qsafe scan`; the CLI scans repositories or reads
// earlier reports and hands the plans here.
import { BRAND } from "./brand.ts";
import { certSummary, type CertDue, type CertPlan, type CertSummary, type CertTrust } from "./certs.ts";
import { STATE_ORDER, type LibraryState } from "./deps/assess.ts";
import { compareVersions } from "./deps/parse.ts";
import type { Plan, PlanItem } from "./plan.ts";
import type { Priority } from "./risk.ts";

const PRIORITIES: Priority[] = ["P1", "P2", "P3", "P4"];
const DAY = 86_400_000;
export const NO_TEAM = "No team given";
/** Library states that stop a repository from moving to post-quantum cryptography with the version it has. */
export const BLOCKING: LibraryState[] = ["no-pqc", "upgrade", "prototype"];

export interface PortfolioInput {
  /** Short name for the repository; made unique by the caller. */
  name: string;
  team?: string;
  plan: Plan;
  /** Where its full reports are, relative to the portfolio folder, if known. */
  reportDir?: string;
  /** "scanned" by this run, or read from an earlier "report". */
  source: "scanned" | "report";
}

export interface PortfolioRepo {
  name: string; team: string; source: PortfolioInput["source"]; reportDir?: string;
  sector: string; scannedAt: string;
  /** Findings that need work (the plan's actionable items, hybrid included as in the plan summary). */
  open: number;
  /** Exposed secrets plus weak-today findings: work for this week, not this decade. */
  fixNow: number; secrets: number; weakToday: number; quantumVulnerable: number;
  byPriority: Record<Priority, number>;
  effortDays: [number, number];
  unowned: number;
  certificates?: CertSummary;
  /** Crypto libraries and runtimes, and how many block post-quantum cryptography at the version found. */
  libraries: number; blockingLibraries: number;
  readiness?: string;
  live?: { probed: number; reachable: number };
  /** 1 = needs attention first. */
  rank: number;
}

export interface TeamRollup {
  team: string; repos: number; open: number; fixNow: number; byPriority: Record<Priority, number>;
  effortDays: [number, number]; unowned: number; certificatesNow: number;
}

/** A certificate with every repository that holds it. */
export interface PortfolioCert extends CertPlan { repos: string[] }

/** A library or runtime, across repositories. */
export interface LibraryHotspot {
  ecosystem: string; display: string; kind: "library" | "runtime";
  /** Worst state across repositories. */
  state: LibraryState;
  upgradeTo?: string; alternative?: string;
  repos: { repo: string; version?: string; state: LibraryState }[];
  /** Repositories where this library blocks post-quantum cryptography. */
  blocking: number;
}

export interface Portfolio {
  tool: { name: string; version: string }; generatedAt: string;
  /** The sector when every plan used the same one; "mixed" otherwise. */
  sector: { id: string; name: string };
  repos: PortfolioRepo[];
  teams: TeamRollup[];
  certificates: PortfolioCert[];
  libraries: LibraryHotspot[];
  /** Repositories that could not be scanned or read, with the reason. */
  failed: { name: string; reason: string }[];
  warnings: string[];
  totals: {
    repos: number; open: number; fixNow: number; secrets: number; weakToday: number; quantumVulnerable: number;
    byPriority: Record<Priority, number>; effortDays: [number, number]; unowned: number;
    reposNeedingActionNow: number;
    certificates: CertSummary & { shared: number };
    blockingLibraries: number;
  };
}

const zero = (): Record<Priority, number> => ({ P1: 0, P2: 0, P3: 0, P4: 0 });
const round = (n: number) => Math.round(n * 2) / 2;
const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);
const actionable = (i: PlanItem) => i.risk !== "quantum-safe" && i.risk !== "info";
const TRUST_RANK: Record<CertTrust, number> = { public: 2, unknown: 1, private: 0 };

/** Most urgent first: fix-now work, then P1, then P2, then open findings, then name. */
const byUrgency = (a: PortfolioRepo, b: PortfolioRepo) =>
  b.fixNow - a.fixNow || b.byPriority.P1 - a.byPriority.P1 || b.byPriority.P2 - a.byPriority.P2 || b.open - a.open || a.name.localeCompare(b.name);
export const RANK_BASIS = "Ranked by findings to fix now (exposed secrets and cryptography that is weak today), then P1, then P2, then all open findings.";

function repoRow(r: PortfolioInput): Omit<PortfolioRepo, "rank"> {
  const p = r.plan, items = p.items.filter(actionable);
  const count = (risk: PlanItem["risk"]) => items.filter((i) => i.risk === risk).length;
  const secrets = count("secret-exposed"), weakToday = count("classically-weak");
  const libs = p.libraries ?? [];
  return {
    name: r.name, team: r.team?.trim() || NO_TEAM, source: r.source, ...(r.reportDir ? { reportDir: r.reportDir } : {}),
    sector: p.sector.id, scannedAt: p.generatedAt,
    open: p.summary.total, fixNow: secrets + weakToday, secrets, weakToday, quantumVulnerable: count("quantum-vulnerable"),
    byPriority: { ...zero(), ...p.summary.byPriority }, effortDays: p.summary.effortDays, unowned: p.summary.unowned,
    ...(p.summary.certificates ? { certificates: p.summary.certificates } : {}),
    libraries: libs.length, blockingLibraries: libs.filter((l) => BLOCKING.includes(l.state)).length,
    ...(p.summary.readiness ? { readiness: p.summary.readiness.answer } : {}),
    ...(p.live ? { live: { probed: p.live.probed, reachable: p.live.reachable } } : {}),
  };
}

/** One entry per certificate (issuer and serial) across all repositories; dates are re-based on `now`. */
export function mergeCertificates(inputs: PortfolioInput[], now: Date): PortfolioCert[] {
  const today = isoDay(now.getTime()), todayMs = Date.parse(today);
  const byKey = new Map<string, PortfolioCert>();
  for (const r of inputs) for (const c of r.plan.certificates ?? []) {
    const key = `${c.issuer}\u0000${c.serial}`;
    const locations = c.locations.map((l) => ({ ...l, file: `${r.name}/${l.file}`, ...(l.itemId ? { itemId: `${r.name}:${l.itemId}` } : {}) }));
    const prev = byKey.get(key);
    if (!prev) { byKey.set(key, { ...c, reasons: [...c.reasons], locations, repos: [r.name] }); continue; }
    prev.locations.push(...locations);
    if (!prev.repos.includes(r.name)) prev.repos.push(r.name);
    for (const why of c.reasons) if (!prev.reasons.some((x) => x.date === why.date && x.why === why.why)) prev.reasons.push(why);
    prev.quantumVulnerable ||= c.quantumVulnerable;
    if (c.classicallyWeak && !prev.classicallyWeak) { prev.classicallyWeak = true; prev.replacement = c.replacement; }
    if (TRUST_RANK[c.trust] > TRUST_RANK[prev.trust]) { prev.trust = c.trust; prev.trustBasis = c.trustBasis; }
    if (!prev.nextPublic && c.nextPublic) prev.nextPublic = c.nextPublic;
  }
  const out = [...byKey.values()].map((c) => {
    c.reasons.sort((a, b) => a.date.localeCompare(b.date));
    c.locations.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
    const first = c.reasons[0]?.date ?? c.notAfter.slice(0, 10);
    // Each plan clamped its dates to its own scan day; re-base on today so an older report doesn't show a past date.
    c.reissueBy = first < today ? today : first;
    const left = (Date.parse(c.reissueBy) - todayMs) / DAY;
    c.due = (left <= 0 ? "now" : left <= 90 ? "90-days" : "later") as CertDue;
    c.daysLeft = Math.floor((Date.parse(c.notAfter) - now.getTime()) / DAY);
    return c;
  });
  out.sort((a, b) => a.reissueBy.localeCompare(b.reissueBy) || b.repos.length - a.repos.length || a.commonName.localeCompare(b.commonName) || a.serial.localeCompare(b.serial));
  return out.map((c, n) => ({ ...c, id: `C-${String(n + 1).padStart(3, "0")}` }));
}

/** Crypto libraries and runtimes across repositories, those blocking the most repositories first. */
export function libraryHotspots(inputs: PortfolioInput[]): LibraryHotspot[] {
  const byKey = new Map<string, LibraryHotspot>();
  for (const r of inputs) for (const l of r.plan.libraries ?? []) {
    const key = `${l.ecosystem}\u0000${l.display}`;
    const h = byKey.get(key) ?? { ecosystem: l.ecosystem, display: l.display, kind: l.kind, state: l.state, repos: [], blocking: 0 };
    h.repos.push({ repo: r.name, ...(l.version ? { version: l.version } : {}), state: l.state });
    if (STATE_ORDER.indexOf(l.state) < STATE_ORDER.indexOf(h.state)) h.state = l.state;
    if (l.upgradeTo && (!h.upgradeTo || compareVersions(h.upgradeTo, l.upgradeTo) < 0)) h.upgradeTo = l.upgradeTo;
    if (l.alternative) h.alternative = l.alternative;
    if (BLOCKING.includes(l.state)) h.blocking++;
    byKey.set(key, h);
  }
  return [...byKey.values()]
    .map((h) => ({ ...h, repos: h.repos.sort((a, b) => a.repo.localeCompare(b.repo)) }))
    .sort((a, b) => b.blocking - a.blocking || STATE_ORDER.indexOf(a.state) - STATE_ORDER.indexOf(b.state) || b.repos.length - a.repos.length || a.display.localeCompare(b.display));
}

export function buildPortfolio(inputs: PortfolioInput[], opts: { now?: Date; failed?: Portfolio["failed"] } = {}): Portfolio {
  const now = opts.now ?? new Date();
  const warnings: string[] = [];
  const sectors = [...new Set(inputs.map((r) => r.plan.sector.id))];
  if (sectors.length > 1) warnings.push(`The repositories were scanned with different sectors (${sectors.join(", ")}), so their scores and deadlines aren't directly comparable. Rescan them with the same --sector.`);
  const stale = inputs.filter((r) => now.getTime() - Date.parse(r.plan.generatedAt) > 90 * DAY);
  if (stale.length) warnings.push(`${stale.length === 1 ? "One report is" : `${stale.length} reports are`} more than 90 days old (${stale.map((r) => `${r.name}, ${r.plan.generatedAt.slice(0, 10)}`).join("; ")}): rescan for current numbers.`);
  const versions = [...new Set(inputs.map((r) => r.plan.tool.version))];
  if (versions.length > 1) warnings.push(`The reports come from different ${BRAND.name} versions (${versions.join(", ")}); newer versions find more, so compare counts with care.`);

  const repos: PortfolioRepo[] = inputs.map(repoRow).map((r) => ({ ...r, rank: 0 })).sort(byUrgency);
  repos.forEach((r, i) => (r.rank = i + 1));

  const teams = new Map<string, TeamRollup>();
  for (const r of repos) {
    const t = teams.get(r.team) ?? { team: r.team, repos: 0, open: 0, fixNow: 0, byPriority: zero(), effortDays: [0, 0] as [number, number], unowned: 0, certificatesNow: 0 };
    t.repos++; t.open += r.open; t.fixNow += r.fixNow; t.unowned += r.unowned; t.certificatesNow += r.certificates?.now ?? 0;
    for (const k of PRIORITIES) t.byPriority[k] += r.byPriority[k];
    t.effortDays = [round(t.effortDays[0] + r.effortDays[0]), round(t.effortDays[1] + r.effortDays[1])];
    teams.set(r.team, t);
  }
  const teamList = [...teams.values()].sort((a, b) => b.fixNow - a.fixNow || b.byPriority.P1 - a.byPriority.P1 || b.open - a.open || (a.team === NO_TEAM ? 1 : b.team === NO_TEAM ? -1 : a.team.localeCompare(b.team)));

  const certificates = mergeCertificates(inputs, now);
  // Signature planning date: the earliest one any plan used (they are equal when the sector is the same).
  const deadline = inputs.map((r) => r.plan.summary.certificates?.deadline).filter((d): d is string => !!d).sort()[0];
  const libraries = libraryHotspots(inputs);
  const sum = (f: (r: PortfolioRepo) => number) => repos.reduce((s, r) => s + f(r), 0);
  const byPriority = zero();
  for (const r of repos) for (const k of PRIORITIES) byPriority[k] += r.byPriority[k];
  const first = inputs[0]?.plan.sector;
  return {
    tool: { name: BRAND.name, version: BRAND.version }, generatedAt: now.toISOString(),
    sector: sectors.length === 1 && first ? { id: first.id, name: first.name } : { id: "mixed", name: "Mixed sectors" },
    repos, teams: teamList, certificates, libraries, failed: opts.failed ?? [], warnings,
    totals: {
      repos: repos.length, open: sum((r) => r.open), fixNow: sum((r) => r.fixNow), secrets: sum((r) => r.secrets), weakToday: sum((r) => r.weakToday),
      quantumVulnerable: sum((r) => r.quantumVulnerable), byPriority,
      effortDays: [round(sum((r) => r.effortDays[0])), round(sum((r) => r.effortDays[1]))], unowned: sum((r) => r.unowned),
      reposNeedingActionNow: repos.filter((r) => r.fixNow > 0).length,
      certificates: { ...certSummary(certificates, deadline), shared: certificates.filter((c) => c.repos.length > 1).length },
      blockingLibraries: libraries.filter((l) => l.blocking > 0).length,
    },
  };
}

/** Is this a plan.json written by `qsafe scan`? Returns a reason when it is not. */
export function checkPlan(x: unknown): string | undefined {
  const p = x as Partial<Plan> | null;
  if (!p || typeof p !== "object") return "not a JSON object";
  if (!Array.isArray(p.items) || typeof p.generatedAt !== "string" || !p.sector || !p.summary || !p.tool) return `not a ${BRAND.name} plan.json`;
  return undefined;
}
