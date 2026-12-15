import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { CertPlan } from "../src/certs.js";
import { main, parseReposFile } from "../src/cli.js";
import type { LibraryStatus } from "../src/deps/assess.js";
import { portfolioActions, portfolioCsv, portfolioHeadline, portfolioHtml, portfolioMarkdown } from "../src/output/portfolio-formats.js";
import type { Plan, PlanItem } from "../src/plan.js";
import { buildPortfolio, checkPlan, libraryHotspots, mergeCertificates, NO_TEAM, type PortfolioInput } from "../src/portfolio.js";

const FX = join(import.meta.dirname, "..", "fixtures");
const NOW = new Date("2026-12-10T12:00:00Z");

// ---------- small synthetic plans ----------
const item = (risk: PlanItem["risk"], priority: PlanItem["priority"] = "P2"): PlanItem => ({ risk, priority } as PlanItem);
const cert = (o: Partial<CertPlan> = {}): CertPlan => ({
  id: "C-001", subject: "CN=shared.example", issuer: "CN=Example CA", serial: "01", commonName: "shared.example", key: "RSA-2048", signature: "RSA signature (SHA-256)",
  notBefore: "2026-01-01T00:00:00Z", notAfter: "2027-06-01T00:00:00Z", lifetimeDays: 517, daysLeft: 100, trust: "private", trustBasis: "self-signed",
  quantumVulnerable: true, classicallyWeak: false, reissueBy: "2027-05-02", due: "later", reasons: [{ date: "2027-05-02", why: "Renew 30 days before it expires on 2027-06-01." }],
  locations: [{ file: "certs/shared.pem", line: 1, itemId: "Q-001", owner: null }], replacement: "Reissue with an ML-DSA key", ...o,
});
const lib = (display: string, state: LibraryStatus["state"], version: string, o: Partial<LibraryStatus> = {}): LibraryStatus => ({
  ecosystem: "npm", name: display, display, kind: "library", version, exact: true, versions: [version], locations: [], state, available: [], missing: [], notes: [],
  latestChecked: "", source: "", checked: "", ...o,
});
function plan(o: { items?: PlanItem[]; sector?: string; at?: string; certificates?: CertPlan[]; libraries?: LibraryStatus[]; root?: string; version?: string } = {}): Plan {
  const items = o.items ?? [];
  const byPriority = { P1: 0, P2: 0, P3: 0, P4: 0 };
  for (const i of items) if (i.risk !== "quantum-safe" && i.risk !== "info") byPriority[i.priority]++;
  return {
    tool: { name: "QSafe", version: o.version ?? "0.1.0" }, generatedAt: o.at ?? NOW.toISOString(), root: o.root ?? "repo",
    sector: { id: o.sector ?? "bank", name: o.sector === "general" ? "General" : "Bank / financial services", shelfLifeYears: 10, shelfLifeBasis: "" },
    refs: [], deadlines: [], items, warnings: [], contracts: { scanned: 0, withFindings: 0 },
    ...(o.certificates ? { certificates: o.certificates } : {}), ...(o.libraries ? { libraries: o.libraries } : {}),
    summary: {
      total: items.filter((i) => i.risk !== "quantum-safe" && i.risk !== "info").length, byPriority, byWave: {}, effortDays: [1, 2], unowned: 1,
      ...(o.certificates ? { certificates: { total: o.certificates.length, now: o.certificates.filter((c) => c.due === "now").length, within90: 0, pastDeadline: 0, deadline: "2030-12-31" } } : {}),
      ai: { used: false },
    },
  } as Plan;
}
const input = (name: string, p: Plan, team?: string): PortfolioInput => ({ name, plan: p, source: "scanned", team, reportDir: `repos/${name}` });

describe("portfolio roll-up", () => {
  it("ranks repositories by fix-now work, then P1, then P2, and totals them", () => {
    const p = buildPortfolio([
      input("quiet", plan({ items: [item("quantum-vulnerable", "P1"), item("quantum-vulnerable", "P1")] }), "Platform"),
      input("leaky", plan({ items: [item("secret-exposed", "P1"), item("quantum-vulnerable", "P3")] }), "Payments"),
      input("weak", plan({ items: [item("classically-weak", "P2"), item("quantum-safe", "P4")] }), "Payments"),
    ], { now: NOW });
    expect(p.repos.map((r) => [r.rank, r.name, r.fixNow])).toEqual([[1, "leaky", 1], [2, "weak", 1], [3, "quiet", 0]]);
    expect(p.totals).toMatchObject({ repos: 3, open: 5, fixNow: 2, secrets: 1, weakToday: 1, quantumVulnerable: 3, reposNeedingActionNow: 2, effortDays: [3, 6] });
    expect(p.totals.byPriority).toEqual({ P1: 3, P2: 1, P3: 1, P4: 0 });
    expect(p.teams.map((t) => [t.team, t.repos, t.fixNow, t.open])).toEqual([["Payments", 2, 2, 3], ["Platform", 1, 0, 2]]);
    expect(p.sector.id).toBe("bank");
    expect(p.warnings).toEqual([]);
  });

  it("puts repositories without a team last in the team table", () => {
    const p = buildPortfolio([input("a", plan({ items: [item("secret-exposed")] })), input("b", plan(), "Zeta")], { now: NOW });
    expect(p.teams.map((t) => t.team)).toEqual([NO_TEAM, "Zeta"]);
    const q = buildPortfolio([input("a", plan()), input("b", plan(), "Zeta")], { now: NOW });
    expect(q.teams.map((t) => t.team)).toEqual(["Zeta", NO_TEAM]);
  });

  it("warns when sectors, tool versions differ or a report is stale", () => {
    const p = buildPortfolio([
      input("a", plan({ sector: "general", version: "0.0.9", at: "2026-08-01T00:00:00Z" })), input("b", plan()),
    ], { now: NOW });
    expect(p.sector).toEqual({ id: "mixed", name: "Mixed sectors" });
    expect(p.warnings.join("\n")).toMatch(/different sectors \(general, bank\)/);
    expect(p.warnings.join("\n")).toMatch(/One report is more than 90 days old \(a, 2026-08-01\)/);
    expect(p.warnings.join("\n")).toMatch(/different QSafe versions \(0\.0\.9, 0\.1\.0\)/);
  });
});

describe("certificates across repositories", () => {
  it("merges a certificate found in several repositories into one entry", () => {
    const cs = mergeCertificates([
      input("payments", plan({ certificates: [cert()] })),
      input("mobile", plan({ certificates: [cert({ trust: "unknown", trustBasis: "found in a file", locations: [{ file: "tls/gw.pem", line: 3, itemId: "Q-007", owner: "@mobile" }] }), cert({ serial: "02", commonName: "other.example", reissueBy: "2027-01-05", reasons: [{ date: "2027-01-05", why: "Renew." }] })] })),
    ], NOW);
    expect(cs.map((c) => [c.id, c.commonName, c.repos])).toEqual([["C-001", "other.example", ["mobile"]], ["C-002", "shared.example", ["payments", "mobile"]]]);
    const shared = cs[1];
    expect(shared.locations.map((l) => `${l.file}:${l.line} ${l.itemId}`)).toEqual(["mobile/tls/gw.pem:3 mobile:Q-007", "payments/certs/shared.pem:1 payments:Q-001"]);
    expect(shared.trust).toBe("unknown"); // the less certain answer wins over "private"
    expect(shared.reasons).toHaveLength(1); // the same reason from two plans is listed once
  });

  it("re-bases reissue dates on today, so an old report doesn't show a date in the past", () => {
    const [c] = mergeCertificates([input("old", plan({ at: "2026-01-01T00:00:00Z", certificates: [cert({ reissueBy: "2026-11-01", due: "later", reasons: [{ date: "2026-11-01", why: "Renew." }] })] }))], NOW);
    expect(c.reissueBy).toBe("2026-12-10");
    expect(c.due).toBe("now");
    expect(c.daysLeft).toBe(172);
  });

  it("a weak copy anywhere makes the certificate weak, with the weak-today fix", () => {
    const [c] = mergeCertificates([input("a", plan({ certificates: [cert()] })), input("b", plan({ certificates: [cert({ classicallyWeak: true, replacement: "Reissue now with at least RSA-2048" })] }))], NOW);
    expect(c.classicallyWeak).toBe(true);
    expect(c.replacement).toMatch(/^Reissue now/);
  });
});

describe("libraries across repositories", () => {
  it("counts the repositories each library blocks, most first, and keeps the highest upgrade target", () => {
    const hs = libraryHotspots([
      input("a", plan({ libraries: [lib("jsonwebtoken", "no-pqc", "9.0.2", { alternative: "jose 6.1.0 or later" }), lib("jose", "upgrade", "5.9.6", { upgradeTo: "6.1.0" }), lib("circl", "ready", "1.6.1")] })),
      input("b", plan({ libraries: [lib("jsonwebtoken", "no-pqc", "8.5.1", { alternative: "jose 6.1.0 or later" }), lib("jose", "ready", "6.1.0", { upgradeTo: "6.10.0" })] })),
    ]);
    expect(hs.map((h) => [h.display, h.state, h.blocking, h.repos.length])).toEqual([["jsonwebtoken", "no-pqc", 2, 2], ["jose", "upgrade", 1, 2], ["circl", "ready", 0, 1]]);
    expect(hs[1].upgradeTo).toBe("6.10.0"); // compared as versions, not as text
  });

  it("suggests one replacement for a library blocking several repositories", () => {
    const p = buildPortfolio([
      input("a", plan({ libraries: [lib("jsonwebtoken", "no-pqc", "9.0.2", { alternative: "jose 6.1.0 or later" }), lib("Node.js", "upgrade", "20", { kind: "runtime", upgradeTo: "24.7.0" })] })),
      input("b", plan({ libraries: [lib("jsonwebtoken", "no-pqc", "9.0.2", { alternative: "jose 6.1.0 or later" }), lib("Node.js", "upgrade", "22", { kind: "runtime", upgradeTo: "24.7.0" })] })),
    ], { now: NOW });
    const acts = portfolioActions(p).join("\n");
    expect(acts).toContain("Replace jsonwebtoken in 2 repositories (a, b), as one piece of work: jose 6.1.0 or later.");
    expect(acts).toContain("Upgrade Node.js once for 2 repositories (a, b) to 24.7.0 or later.");
    expect(p.totals.blockingLibraries).toBe(2);
  });
});

describe("portfolio reports", () => {
  const hostile = "evil|name <img src=x onerror=alert(1)> @everyone [x](https://evil.example)";
  const p = buildPortfolio([input(hostile, plan({ items: [item("secret-exposed", "P1")], certificates: [cert()] }), "=HYPERLINK(\"https://evil.example\")")], { now: NOW });

  it("escapes repository and team names in Markdown, HTML and CSV", () => {
    const md = portfolioMarkdown(p), html = portfolioHtml(p), csv = portfolioCsv(p);
    expect(md).not.toMatch(/evil\|name/);
    expect(md).not.toMatch(/@everyone/);
    expect(md).not.toMatch(/\[x\]\(https/);
    expect(html).not.toMatch(/<img/);
    expect(html).toContain("&lt;img src=x");
    expect(csv).toContain(`"'=HYPERLINK(""https://evil.example"")"`);
  });

  it("states the headline in one sentence", () => {
    expect(portfolioHeadline(p)).toBe("1 repository: 1 needs action now (1 exposed secret, 0 weak today); 1 P1 and 0 P2 findings; 1 certificate (0 to reissue now, 0 within 90 days); rough effort 1–2 engineer-days.");
  });

  it("links each repository to its own report", () => {
    const q = buildPortfolio([input("payments api", plan())], { now: NOW });
    expect(portfolioMarkdown(q)).toContain("[payments api](repos/payments%20api/migration-plan.md)");
    expect(portfolioHtml(q)).toContain(`<a href="repos/payments api/migration-plan.html">payments api</a>`);
  });
});

describe("reading inputs", () => {
  it("parses a repos file: comments, teams, quoted paths, relative to the file", () => {
    const r = parseReposFile(["# comment", "", "../a   Core Banking", "\"../my repo\" Mobile  # trailing comment", "/abs/b", "c@d"].join("\n"), "/base/dir");
    expect(r.errors).toEqual([]);
    expect(r.entries).toEqual([
      { path: "/base/a", team: "Core Banking" }, { path: "/base/my repo", team: "Mobile" }, { path: "/abs/b" }, { path: "/base/dir/c@d" },
    ]);
  });

  it("recognises a plan.json and rejects other JSON", () => {
    expect(checkPlan(plan())).toBeUndefined();
    expect(checkPlan({ findings: [] })).toMatch(/not a QSafe plan\.json/);
    expect(checkPlan(null)).toBe("not a JSON object");
  });
});

describe("qsafe portfolio", () => {
  let dir: string, code: number;
  const logs: string[] = [], errs: string[] = [];
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "qsafe-portfolio-"));
    writeFileSync(join(dir, "repos.txt"), [`${join(FX, "acme-bank")} Core Banking`, `${join(FX, "mobile-gateway")} Mobile`, `${join(FX, "polyglot")} Platform`].join("\n"));
    const log = vi.spyOn(console, "log").mockImplementation((s) => { logs.push(String(s)); });
    const err = vi.spyOn(console, "error").mockImplementation((s) => { errs.push(String(s)); });
    try { code = await main(["portfolio", "--repos", join(dir, "repos.txt"), "--sector", "bank", "--no-git", "--out", join(dir, "out")], { now: NOW }); }
    finally { log.mockRestore(); err.mockRestore(); }
  }, 60_000);

  it("scans every repository, writes their full reports and the roll-up", () => {
    expect(code).toBe(0);
    expect(readdirSync(join(dir, "out")).sort()).toEqual(["certificates.csv", "certificates.ics", "portfolio.csv", "portfolio.html", "portfolio.json", "portfolio.md", "repos"]);
    expect(readdirSync(join(dir, "out", "repos")).sort()).toEqual(["acme-bank", "mobile-gateway", "polyglot"]);
    expect(existsSync(join(dir, "out", "repos", "acme-bank", "migration-plan.html"))).toBe(true);
    expect(logs.some((l) => l.startsWith("Portfolio: 3 repositories:"))).toBe(true);
  });

  it("finds the shared mobile certificate and the libraries both repositories need to change", () => {
    const p = JSON.parse(readFileSync(join(dir, "out", "portfolio.json"), "utf8"));
    expect(p.repos.map((r: { name: string; team: string }) => `${r.name} (${r.team})`)).toEqual(["acme-bank (Core Banking)", "polyglot (Platform)", "mobile-gateway (Mobile)"]);
    const shared = p.certificates.filter((c: { repos: string[] }) => c.repos.length > 1);
    expect(shared.map((c: { commonName: string; repos: string[] }) => [c.commonName, c.repos])).toEqual([["mobile.acme-bank.example", ["acme-bank", "mobile-gateway"]]]);
    const blocking = p.libraries.filter((l: { blocking: number }) => l.blocking > 1).map((l: { display: string }) => l.display);
    expect(blocking).toEqual(["jsonwebtoken", "Node.js"]);
  });

  it("writes one calendar event per certificate, not one per repository", () => {
    const ics = readFileSync(join(dir, "out", "certificates.ics"), "utf8");
    const p = JSON.parse(readFileSync(join(dir, "out", "portfolio.json"), "utf8"));
    expect((ics.match(/BEGIN:VEVENT/g) ?? []).length).toBe(p.certificates.length);
    // Same UID as the repository's own calendar, so subscribing to both doesn't duplicate the event.
    const own = readFileSync(join(dir, "out", "repos", "mobile-gateway", "certificates.ics"), "utf8");
    const uid = own.match(/^UID:(.+)$/m)![1].trim();
    expect(ics).toContain(`UID:${uid}`);
  });

  it("never writes a planted secret into the roll-up", () => {
    const exp = JSON.parse(readFileSync(join(FX, "acme-bank.expected.json"), "utf8")) as { plantedSecrets: string[] };
    const all = ["portfolio.json", "portfolio.md", "portfolio.html", "portfolio.csv", "certificates.csv", "certificates.ics"].map((f) => readFileSync(join(dir, "out", f), "utf8")).join("\n");
    for (const s of exp.plantedSecrets) expect(all).not.toContain(s);
  });
});

describe("qsafe portfolio inputs and exit codes", () => {
  const quiet = async (args: string[]) => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {}), errs: string[] = [];
    const err = vi.spyOn(console, "error").mockImplementation((s) => { errs.push(String(s)); });
    try { return { code: await main(args, { now: NOW }), errs }; } finally { log.mockRestore(); err.mockRestore(); }
  };

  it("reads earlier report folders, keeps going past a missing path, and exits 2", async () => {
    const dir = mkdtempSync(join(tmpdir(), "qsafe-portfolio-r-"));
    mkdirSync(join(dir, "old"));
    writeFileSync(join(dir, "old", "plan.json"), JSON.stringify(plan({ root: "ledger", items: [item("quantum-vulnerable", "P1")] })));
    const r = await quiet(["portfolio", join(dir, "old"), join(dir, "nope"), "--out", join(dir, "out")]);
    expect(r.code).toBe(2);
    expect(r.errs.join("\n")).toMatch(/not included: .*nope: path not found/);
    const p = JSON.parse(readFileSync(join(dir, "out", "portfolio.json"), "utf8"));
    expect(p.repos.map((x: { name: string; source: string; reportDir: string }) => [x.name, x.source, x.reportDir])).toEqual([["ledger", "report", "../old"]]);
    expect(p.failed[0].reason).toBe("path not found");
  });

  it("gives two repositories with the same folder name different names", async () => {
    const dir = mkdtempSync(join(tmpdir(), "qsafe-portfolio-d-"));
    for (const t of ["one", "two"]) cpSync(join(FX, "mobile-gateway"), join(dir, t, "gateway"), { recursive: true });
    const r = await quiet(["portfolio", join(dir, "one", "gateway"), join(dir, "two", "gateway"), "--no-git", "--out", join(dir, "out")]);
    expect(r.code).toBe(0);
    expect(readdirSync(join(dir, "out", "repos")).sort()).toEqual(["gateway", "gateway-2"]);
  });

  it("exits 1 when --fail-on fails in any repository, and 2 with nothing to roll up", async () => {
    const dir = mkdtempSync(join(tmpdir(), "qsafe-portfolio-g-"));
    const g = await quiet(["portfolio", join(FX, "mobile-gateway"), "--no-git", "--fail-on", "classically-weak", "--out", join(dir, "out")]);
    expect(g.code).toBe(1);
    expect(g.errs.join("\n")).toMatch(/gate failed in 1 repository: mobile-gateway/);
    expect((await quiet(["portfolio", "--out", join(dir, "o2")])).code).toBe(2);
    expect((await quiet(["portfolio", join(dir, "missing"), "--out", join(dir, "o3")])).code).toBe(2);
  });
});
