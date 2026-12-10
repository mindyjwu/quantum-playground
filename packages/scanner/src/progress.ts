// Progress tracking: compare migration plans from scans taken over time and report what was fixed, what is new and
// what is still open, overall and per wave and owner. Findings are matched by the same line-independent fingerprint
// as the CI baseline (baseline.ts), so moving code does not count as fixing it.
//
// Browser-safe: no Node built-ins, so the website can compare plans in the page.
import { BRAND } from "./brand.ts";
import { fingerprints, matchFindings } from "./baseline.ts";
import { WAVES, type Plan, type PlanItem } from "./plan.ts";
import type { Priority } from "./risk.ts";
import type { Finding } from "./types.ts";

const PRIORITIES: Priority[] = ["P1", "P2", "P3", "P4"];
export const UNOWNED = "Unowned";
/** Findings that need work. Hybrid, quantum-safe and info are already fine. */
export const needsAction = (i: PlanItem) => i.risk !== "quantum-safe" && i.risk !== "info" && i.risk !== "hybrid";

export interface ProgressItem {
  fingerprint: string; id: string; ruleId: string; file: string; line: number; what: string;
  risk: PlanItem["risk"]; priority: Priority; wave: number; owner: string; effortDays: [number, number];
}
export interface SnapshotSummary {
  label: string; date: string; sector: string;
  open: number; byPriority: Record<Priority, number>; byWave: number[]; effortDays: [number, number];
}
export interface Breakdown { key: string; baseline: number; fixed: number; added: number; open: number; percentFixed: number }
export interface Progress {
  tool: { name: string; version: string };
  snapshots: SnapshotSummary[];
  from: string; to: string;
  /** Baseline findings that are gone in the latest scan. */
  fixed: ProgressItem[];
  /** Findings in the latest scan that were not in the baseline. */
  added: ProgressItem[];
  /** Baseline findings still present in the latest scan. */
  carried: ProgressItem[];
  /** Fixed in the last period only (previous scan → latest). */
  lastPeriod: { from: string; fixed: number; added: number };
  percentFixed: number;
  effortDone: [number, number];
  effortLeft: [number, number];
  byWave: Breakdown[];
  byOwner: Breakdown[];
  warnings: string[];
}

export interface PlanSnapshot { plan: Plan; label?: string }

const asFinding = (i: PlanItem) => ({ id: i.findingId, ruleId: i.ruleId, file: i.file, line: i.line, snippet: i.snippet } as Finding);
const sum = (xs: ProgressItem[]): [number, number] => {
  const r = xs.reduce<[number, number]>((a, x) => [a[0] + x.effortDays[0], a[1] + x.effortDays[1]], [0, 0]);
  return [Math.round(r[0] * 10) / 10, Math.round(r[1] * 10) / 10];
};
const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 1000) / 10 : 0);

function items(plan: Plan): ProgressItem[] {
  const act = plan.items.filter(needsAction);
  const fp = fingerprints(act.map(asFinding));
  return act.map((i) => ({
    fingerprint: fp.get(i.findingId)!, id: i.id, ruleId: i.ruleId, file: i.file, line: i.line, what: i.what, risk: i.risk,
    priority: i.priority, wave: i.wave, owner: i.owner.owner ?? UNOWNED, effortDays: i.effort.days,
  }));
}

function summary(s: PlanSnapshot, xs: ProgressItem[]): SnapshotSummary {
  const date = s.plan.generatedAt.slice(0, 10);
  return {
    label: s.label ?? date, date, sector: s.plan.sector.id, open: xs.length,
    byPriority: Object.fromEntries(PRIORITIES.map((p) => [p, xs.filter((x) => x.priority === p).length])) as Record<Priority, number>,
    byWave: WAVES.map((_, w) => xs.filter((x) => x.wave === w).length), effortDays: sum(xs),
  };
}

function diff(before: ProgressItem[], after: ProgressItem[]) {
  const m = matchFindings(before, after);
  return { fixed: m.fixed, added: m.added, carried: m.pairs.map(([, a]) => a), edited: m.edited };
}

function breakdown(keys: string[], key: (x: ProgressItem) => string, base: ProgressItem[], fixed: ProgressItem[], added: ProgressItem[], now: ProgressItem[]): Breakdown[] {
  return keys.map((k) => {
    const n = (xs: ProgressItem[]) => xs.filter((x) => key(x) === k).length;
    return { key: k, baseline: n(base), fixed: n(fixed), added: n(added), open: n(now), percentFixed: pct(n(fixed), n(base)) };
  });
}

/** Compare two or more plans. They are put in date order; the oldest is the baseline. */
export function compareSnapshots(input: PlanSnapshot[]): Progress {
  if (input.length < 2) throw new Error("Progress needs at least two scans to compare.");
  const snaps = [...input].sort((a, b) => a.plan.generatedAt.localeCompare(b.plan.generatedAt));
  const lists = snaps.map((s) => items(s.plan));
  const sums = snaps.map((s, n) => summary(s, lists[n]));
  const first = lists[0], last = lists[lists.length - 1], prev = lists[lists.length - 2];
  const { fixed, added, carried } = diff(first, last);
  const period = diff(prev, last);
  const warnings: string[] = [];
  const sectors = new Set(sums.map((s) => s.sector));
  if (sectors.size > 1) warnings.push(`The scans use different sector profiles (${[...sectors].join(", ")}), so priorities are not directly comparable. Counts of fixed and new findings are still right.`);
  const dates = sums.map((s) => s.date);
  if (new Set(dates).size < dates.length) warnings.push("Two scans have the same date; their order may not be the order they were taken in.");
  // Contracts are only in a plan if --contracts was passed: a contract wave that drops to zero may just mean it was left out.
  if (first.some((x) => x.wave === 4) && !last.some((x) => x.wave === 4)) warnings.push("The latest scan has no contract findings. If contracts were not scanned this time (--contracts), they are counted as fixed here.");
  const owners = [...new Set([...first, ...last].map((x) => x.owner))].sort((a, b) => (a === UNOWNED ? 1 : b === UNOWNED ? -1 : a.localeCompare(b)));
  // Fixed items keep the owner they had; open and new items use today's owner.
  return {
    tool: { name: BRAND.name, version: BRAND.version },
    snapshots: sums, from: sums[0].label, to: sums[sums.length - 1].label,
    fixed, added, carried,
    lastPeriod: { from: sums[sums.length - 2].label, fixed: period.fixed.length, added: period.added.length },
    percentFixed: pct(fixed.length, first.length),
    effortDone: sum(fixed), effortLeft: sum(last),
    byWave: breakdown(WAVES.map((_, w) => String(w)), (x) => String(x.wave), first, fixed, added, last).map((b, w) => ({ ...b, key: WAVES[w] })),
    byOwner: breakdown(owners, (x) => x.owner, first, fixed, added, last).filter((b) => b.baseline || b.open),
    warnings,
  };
}
