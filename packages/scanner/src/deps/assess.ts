// "Can we migrate yet?": for each crypto library and runtime the project uses, what post-quantum cryptography the
// version in use can already do, and what an upgrade would add. Dependencies are not findings: they don't change
// risk scores, they tell you whether the fixes in the plan are possible with what you have.
import { type Capability, type LibraryEntry, libraryEntry } from "./catalog.ts";
import { compareVersions, type Dependency, type Ecosystem } from "./parse.ts";

export type LibraryState = "ready" | "partial" | "upgrade" | "no-pqc" | "prototype" | "system" | "unknown-version";

export interface LibraryStatus {
  ecosystem: Ecosystem;
  name: string;
  display: string;
  kind: "library" | "runtime";
  /** Version assessed: the oldest one found. */
  version?: string;
  /** False when the version is the lowest a constraint allows, or a build target, not a locked version. */
  exact: boolean;
  /** Every distinct version found, oldest first. */
  versions: string[];
  locations: { file: string; line: number; version?: string; basis?: string }[];
  /** Package URL of the oldest version found, when the ecosystem needs one spelled out (OS packages). */
  purl?: string;
  state: LibraryState;
  /** What this version can do. */
  available: { cap: Capability; note?: string }[];
  /** What a newer version adds. */
  missing: { cap: Capability; since: string }[];
  /** Smallest version with everything the library offers. */
  upgradeTo?: string;
  /** Conditions and cautions, in plain words. */
  notes: string[];
  alternative?: string;
  latestChecked: string;
  source: string;
  checked: string;
}

export const STATE_TEXT: Record<LibraryState, string> = {
  ready: "Ready", partial: "Partly ready", upgrade: "Upgrade needed", "no-pqc": "No post-quantum support",
  prototype: "Prototype only", system: "Depends on system OpenSSL", "unknown-version": "Version unknown",
};
/** Most urgent first. */
export const STATE_ORDER: LibraryState[] = ["no-pqc", "upgrade", "prototype", "partial", "unknown-version", "system", "ready"];

/** Assess every dependency that is a catalogued crypto library or runtime. Others are ignored. */
export function assessDependencies(deps: Dependency[]): LibraryStatus[] {
  const groups = new Map<string, { entry: LibraryEntry; deps: Dependency[] }>();
  for (const d of deps) {
    const entry = libraryEntry(d.ecosystem, d.name);
    if (!entry) continue;
    const k = `${entry.ecosystem}:${entry.display}`;
    groups.set(k, { entry, deps: [...(groups.get(k)?.deps ?? []), d] });
  }
  const versionOf = (name: string, eco: Ecosystem) => {
    const vs = deps.filter((d) => d.ecosystem === eco && d.name.toLowerCase() === name && d.version).map((d) => d.version!).sort(compareVersions);
    return vs[0];
  };
  const out: LibraryStatus[] = [];
  for (const { entry, deps: ds } of groups.values()) {
    // Within one folder a lockfile beats its manifest; across folders, the oldest version counts.
    const byDir = new Map<string, Dependency[]>();
    for (const d of ds) { const dir = d.file.includes("/") ? d.file.slice(0, d.file.lastIndexOf("/")) : ""; byDir.set(dir, [...(byDir.get(dir) ?? []), d]); }
    const used = [...byDir.values()].flatMap((g) => (g.some((d) => d.exact && d.version) ? g.filter((d) => d.exact && d.version) : g));
    const known = used.filter((d) => d.version).sort((a, b) => compareVersions(a.version!, b.version!));
    const oldest = known[0];
    const version = oldest?.version;
    const exact = !!oldest?.exact;
    const notes: string[] = [];
    const available = version ? entry.caps.filter((c) => compareVersions(version, c.since) >= 0) : [];
    const missing = entry.caps.filter((c) => !available.includes(c));
    let state: LibraryState;
    if (entry.prototype) { state = "prototype"; notes.push(entry.prototype); }
    else if (entry.system) { state = "system"; notes.push(entry.system); }
    else if (!entry.caps.length) state = "no-pqc";
    else if (!version) state = "unknown-version";
    else state = !available.length ? "upgrade" : missing.length ? "partial" : "ready";

    if (!entry.caps.length && !entry.prototype && !entry.system) notes.push(`No ML-KEM or ML-DSA in any release up to ${entry.latestChecked} (the latest we checked).`);
    if (state === "unknown-version") notes.push(`No version could be read (${used.map((d) => d.constraint ?? "unpinned").join(", ")}). Lock it to know where you stand.`);
    for (const c of available) if (c.note) notes.push(`${c.cap}: ${c.note}.`);
    if (entry.needs && (available.length || state === "unknown-version")) notes.push(`Needs ${entry.needs}.`);
    if (entry.requiresPackage && available.length) {
      const v = versionOf(entry.requiresPackage.name, entry.ecosystem);
      if (v && compareVersions(v, entry.requiresPackage.since) < 0) {
        notes.push(`This project has ${entry.requiresPackage.name} ${v}; ${entry.display}'s post-quantum support needs ${entry.requiresPackage.since} or later.`);
        if (state === "ready") state = "partial";
      }
    }
    if (entry.caution) notes.push(entry.caution);
    if (!exact && version) {
      const basis = oldest?.basis;
      notes.push(basis ? `Version from ${basis}; the one you run may be newer.` : `Lowest version allowed by "${oldest?.constraint}"; a lockfile would show the exact one.`);
    }
    const upgradeTo = missing.length ? missing.map((m) => m.since).sort(compareVersions).pop() : undefined;
    out.push({
      ecosystem: entry.ecosystem, name: ds[0].name, display: entry.display, kind: entry.ecosystem === "runtime" ? "runtime" : "library",
      ...(version ? { version } : {}), exact, versions: [...new Set(known.map((d) => d.version!))],
      locations: used.map((d) => ({ file: d.file, line: d.line, ...(d.version ? { version: d.version } : {}), ...(d.basis ? { basis: d.basis } : {}) })),
      ...(oldest?.purl ? { purl: oldest.purl } : {}),
      state, available: available.map((c) => ({ cap: c.cap, ...(c.note ? { note: c.note } : {}) })), missing: missing.map((c) => ({ cap: c.cap, since: c.since })),
      ...(upgradeTo && !["no-pqc", "prototype", "system"].includes(state) ? { upgradeTo } : {}), notes,
      ...(entry.alternative && (state === "no-pqc" || state === "prototype") ? { alternative: entry.alternative } : {}),
      latestChecked: entry.latestChecked, source: entry.source, checked: entry.checked,
    });
  }
  return out.sort((a, b) => STATE_ORDER.indexOf(a.state) - STATE_ORDER.indexOf(b.state) || a.kind.localeCompare(b.kind) || a.display.localeCompare(b.display));
}

/** "ML-KEM, hybrid TLS from 1.24; ML-DSA from 1.27" */
export function missingText(l: Pick<LibraryStatus, "missing">): string {
  const by = new Map<string, string[]>();
  for (const m of l.missing) by.set(m.since, [...(by.get(m.since) ?? []), m.cap]);
  return [...by.entries()].sort((a, b) => compareVersions(a[0], b[0])).map(([v, caps]) => `${caps.join(", ")} from ${v}`).join("; ");
}

export interface ReadinessSummary {
  libraries: number;
  byState: Record<LibraryState, number>;
  /** One sentence answer to "can we migrate yet?". */
  answer: string;
}

export function readinessSummary(libs: LibraryStatus[]): ReadinessSummary {
  const byState = Object.fromEntries(STATE_ORDER.map((s) => [s, 0])) as Record<LibraryState, number>;
  for (const l of libs) byState[l.state]++;
  const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;
  let answer: string;
  const ready = byState.ready + byState.partial;
  const others = byState["unknown-version"] + byState.system;
  if (!libs.length) answer = "No known crypto libraries or runtime versions were found in manifests or lockfiles.";
  else {
    const blockers = [
      byState.upgrade ? `${byState.upgrade} need${byState.upgrade === 1 ? "s" : ""} an upgrade` : "",
      byState["no-pqc"] ? `${byState["no-pqc"]} ${byState["no-pqc"] === 1 ? "has" : "have"} no post-quantum support yet` : "",
      byState.prototype ? `${byState.prototype} ${byState.prototype === 1 ? "is" : "are"} for prototypes only` : "",
    ].filter(Boolean);
    const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : xs[0]);
    const found = n(libs.length, "crypto library or runtime", "crypto libraries and runtimes");
    answer = blockers.length
      ? `Not yet everywhere. Of ${found} found, ${list(blockers)}. ${ready ? `${ready} can already do post-quantum cryptography${byState.partial ? ` (${byState.partial} only partly)` : ""}.` : "None can do post-quantum cryptography at the versions in use."}`
      : ready
        ? `Yes, as far as the versions show: ${ready} of ${found} can already do post-quantum cryptography${byState.partial ? ` (${byState.partial} only partly)` : ""}${others ? `; check the other ${others}` : ""}.`
        : `Unclear: none of the ${found} found has a version we can assess${byState.system ? ", or it depends on the system OpenSSL" : ""}.`;
  }
  return { libraries: libs.length, byState, answer };
}

/** Package URL (purl) for a library, for the CBOM. Runtimes have none. */
export function purlOf(l: Pick<LibraryStatus, "ecosystem" | "name" | "version" | "exact" | "purl">): string | undefined {
  if (l.purl) return l.purl;
  const v = l.exact && l.version ? `@${encodeURIComponent(l.version)}` : "";
  const enc = (s: string) => s.split("/").map(encodeURIComponent).join("/");
  switch (l.ecosystem) {
    case "npm": return `pkg:npm/${enc(l.name)}${v}`;
    case "pypi": return `pkg:pypi/${encodeURIComponent(l.name.toLowerCase().replace(/[_.]+/g, "-"))}${v}`;
    case "cargo": return `pkg:cargo/${encodeURIComponent(l.name)}${v}`;
    case "go": return `pkg:golang/${enc(l.name)}${v}`;
    case "maven": { const [g, a] = l.name.split(":"); return `pkg:maven/${encodeURIComponent(g)}/${encodeURIComponent(a)}${v}`; }
    case "gem": return `pkg:gem/${encodeURIComponent(l.name)}${v}`;
    case "composer": return `pkg:composer/${enc(l.name)}${v}`;
    case "nuget": return `pkg:nuget/${encodeURIComponent(l.name)}${v}`;
    case "pub": return `pkg:pub/${encodeURIComponent(l.name)}${v}`;
    case "swiftpm": return `pkg:swift/${enc(l.name)}${v}`;
    default: return undefined;
  }
}
