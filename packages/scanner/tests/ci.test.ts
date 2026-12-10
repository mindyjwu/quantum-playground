import Ajv from "ajv-draft-04";
import addFormats from "ajv-formats";
import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { BaselineError, compareToBaseline, fingerprints, matchFindings, readBaseline, toBaseline } from "../src/baseline.js";
import { main } from "../src/cli.js";
import { ciSummaryMarkdown, mdCell, toSarif } from "../src/output/sarif.js";
import { buildPlan } from "../src/plan.js";
import { scan } from "../src/scan.js";
import { sectorProfile } from "../src/sectors.js";
import type { Finding } from "../src/types.js";

const FX = new URL("../fixtures/acme-bank", import.meta.url).pathname;
const CONTRACTS = new URL("../fixtures/contracts", import.meta.url).pathname;
const ROOT = new URL("../../../", import.meta.url).pathname;
const EXPECTED = JSON.parse(readFileSync(new URL("../fixtures/acme-bank.expected.json", import.meta.url), "utf8"));
const PLANTED: string[] = EXPECTED.plantedSecrets;
const PEOPLE: string[] = JSON.parse(readFileSync(new URL("../fixtures/acme-bank.history.json", import.meta.url), "utf8")).commits.flatMap((c: any) => [c.author, c.email]);
const NOW = new Date("2026-12-10T00:00:00Z");
const quiet = () => { vi.spyOn(console, "log").mockImplementation(() => {}); return vi.spyOn(console, "error").mockImplementation(() => {}); };
const tmp = () => mkdtempSync(join(tmpdir(), "qsafe-ci-"));
const copyFixture = () => { const d = join(tmp(), "repo"); cpSync(FX, d, { recursive: true }); rmSync(join(d, ".git"), { recursive: true, force: true }); return d; };
const sarifSchema = JSON.parse(readFileSync(new URL("../schema/sarif-schema-2.1.0.json", import.meta.url), "utf8"));

async function run(args: string[]) {
  const out = tmp();
  const code = await main(["scan", ...args, "--out", out, "--no-git"], { now: NOW });
  const read = (f: string) => readFileSync(join(out, f), "utf8");
  return { code, out, read, json: (f: string) => JSON.parse(read(f)) };
}

describe("SARIF output", () => {
  it("validates against the official OASIS SARIF 2.1.0 schema, with and without a baseline", async () => {
    quiet();
    const ajv = new Ajv.default({ strict: false, allErrors: true });
    addFormats.default(ajv);
    const validate = ajv.compile(sarifSchema);
    const a = await run([FX, "--contracts", CONTRACTS, "--quiet"]);
    const b = await run([FX, "--quiet", "--baseline", join(a.out, "qsafe-baseline.json")]);
    vi.restoreAllMocks();
    for (const s of [a.json("qsafe.sarif"), b.json("qsafe.sarif")]) {
      const ok = validate(s);
      expect(ok, JSON.stringify(validate.errors?.slice(0, 3))).toBe(true);
    }
    expect(b.json("qsafe.sarif").runs[0].results.every((r: any) => r.baselineState === "unchanged")).toBe(true);
    expect(a.json("qsafe.sarif").runs[0].results.some((r: any) => "baselineState" in r)).toBe(false);
  });

  it("holds only actionable code findings, with GitHub severities, fingerprints and repo-relative paths, and leaks nothing", async () => {
    quiet();
    const a = await run([FX, "--contracts", CONTRACTS, "--quiet"]);
    vi.restoreAllMocks();
    const sarif = a.json("qsafe.sarif"), body = a.read("qsafe.sarif");
    const run0 = sarif.runs[0], plan = a.json("plan.json");
    const expected = plan.items.filter((i: any) => i.detector !== "contract" && ["secret-exposed", "classically-weak", "quantum-vulnerable", "quantum-weakened"].includes(i.risk));
    expect(run0.results).toHaveLength(expected.length);
    expect(run0.properties.contractFindingsExcluded).toBeGreaterThan(10);
    for (const r of run0.results) {
      expect(r.locations[0].physicalLocation.artifactLocation.uri).toMatch(/^fixtures\/acme-bank\//); // relative to the working directory (the repo root in CI)
      expect(r.locations[0].physicalLocation.region.startLine).toBeGreaterThanOrEqual(1);
      expect(r.partialFingerprints["qsafe/v1"]).toMatch(/^[0-9a-f]{24}:\d+$/);
      expect(run0.tool.driver.rules[r.ruleIndex].id).toBe(r.ruleId);
    }
    expect(new Set(run0.results.map((r: any) => r.partialFingerprints["qsafe/v1"])).size).toBe(run0.results.length);
    for (const rule of run0.tool.driver.rules) expect(Number(rule.properties["security-severity"])).toBeGreaterThan(0);
    const level = (risk: string) => run0.results.find((r: any) => r.properties.risk === risk)?.level;
    expect([level("secret-exposed"), level("classically-weak"), level("quantum-vulnerable")]).toEqual(["error", "error", "warning"]);
    // No snippets, secrets, people or contract text.
    for (const s of PLANTED) expect(body).not.toContain(s);
    for (const p of PEOPLE) expect(body).not.toContain(p);
    for (const i of plan.items.filter((x: any) => x.detector === "contract")) expect(body).not.toContain(i.snippet.slice(0, 50));
    expect(body).not.toMatch(/contracts\//);
    expect(body).not.toContain("BEGIN");
  });
});

describe("baseline", () => {
  it("fingerprints survive code moving, and identical lines in one file stay distinct", () => {
    const f = (line: number, id: string): Finding => ({ id, ruleId: "py.hashlib", detector: "code/python", file: "a.py", line, snippet: "h = hashlib.md5(x)", asset: "algorithm", quantumVulnerable: false, classicallyWeak: true, risk: "classically-weak", confidence: "high", message: "m" } as Finding);
    const before = fingerprints([f(3, "a"), f(9, "b")]), after = fingerprints([f(13, "c"), f(19, "d")]);
    expect([...before.values()]).toEqual([...after.values()]);
    expect(new Set(before.values()).size).toBe(2);
    expect(fingerprints([{ ...f(3, "a"), snippet: "h  =  hashlib.md5(x) " }]).get("a")).toBe(before.get("a"));
  });

  it("an edited line pairs with its old finding if its risk did not get worse; more findings of a rule in a file are new", () => {
    const e = (fingerprint: string, risk: string, ruleId = "ssh.HostKeyAlgorithms", file = "sshd_config") => ({ fingerprint, ruleId, file, risk });
    // Same risk, text edited.
    expect(matchFindings([e("a", "classically-weak")], [e("b", "classically-weak")])).toMatchObject({ fixed: [], added: [], edited: 1 });
    // Improved part of the way (ssh-rsa dropped, still quantum-vulnerable).
    expect(matchFindings([e("a", "classically-weak")], [e("b", "quantum-vulnerable")])).toMatchObject({ fixed: [], added: [], edited: 1 });
    // Made worse: new, and the old one counts as fixed.
    const worse = matchFindings([e("a", "quantum-vulnerable")], [e("b", "classically-weak")]);
    expect([worse.fixed.length, worse.added.length, worse.edited]).toEqual([1, 1, 0]);
    // One more finding of the same rule in the same file is new.
    expect(matchFindings([e("a", "classically-weak")], [e("a", "classically-weak"), e("c", "classically-weak")]).added).toHaveLength(1);
    // Another file or rule never pairs.
    expect(matchFindings([e("a", "classically-weak")], [e("b", "classically-weak", "ssh.Ciphers")]).added).toHaveLength(1);
    expect(matchFindings([e("a", "classically-weak")], [e("b", "classically-weak", undefined, "other")]).added).toHaveLength(1);
    // An untouched finding keeps its exact partner even when an edited one could also pair with it.
    const m = matchFindings([e("a", "classically-weak"), e("x", "quantum-vulnerable")], [e("x", "quantum-vulnerable"), e("b", "quantum-vulnerable")]);
    expect([m.fixed.map((f) => f.fingerprint), m.added.length, m.edited]).toEqual([[], 0, 1]);
  });

  it("CI fails only on new findings: moved code passes, an added weak hash fails, a removed one counts as fixed", async () => {
    const err = quiet();
    const repo = copyFixture();
    const first = await run([repo, "--quiet"]);
    const baseline = join(first.out, "qsafe-baseline.json");
    expect(first.json("ci-result.json")).toMatchObject({ gate: "off", newFindings: first.json("ci-result.json").findings });

    // Without a baseline the legacy findings fail the gate.
    expect((await run([repo, "--quiet", "--fail-on", "classically-weak"])).code).toBe(1);

    // Code moves down the file: line numbers change, nothing is new.
    const settings = join(repo, "services/payments/settings.py");
    writeFileSync(settings, "\n\n\n# moved\n" + readFileSync(settings, "utf8"));
    const moved = await run([repo, "--quiet", "--fail-on", "classically-weak", "--baseline", baseline]);
    expect(moved.code).toBe(0);
    expect(moved.json("ci-result.json")).toMatchObject({ newFindings: 0, failing: 0, gate: "passed", fixedSinceBaseline: 0 });

    // A new MD5 is added and one existing finding is removed.
    appendFileSync(join(repo, "services/payments/app.py"), "\ndigest = hashlib.md5(payload).hexdigest()\n");
    rmSync(join(repo, "deploy/keys/deploy_ed25519"));
    err.mockClear();
    const changed = await run([repo, "--quiet", "--fail-on", "classically-weak", "--baseline", baseline]);
    vi.restoreAllMocks();
    expect(changed.code).toBe(1);
    expect(changed.json("ci-result.json")).toMatchObject({ newFindings: 1, failing: 1, gate: "failed", fixedSinceBaseline: 1 });
    expect(err.mock.calls.flat().join("\n")).toMatch(/gate failed: 1 new finding at classically-weak or worse[\s\S]*services\/payments\/app\.py:\d+\s+classically-weak\s+py\.hashlib/);
    const fresh = changed.json("qsafe.sarif").runs[0].results.filter((r: any) => r.baselineState === "new");
    expect(fresh.map((r: any) => r.ruleId)).toEqual(["py.hashlib"]);
    const md = changed.read("ci-summary.md");
    expect(md).toMatch(/\*\*1 new\*\*/);
    expect(md).toMatch(/❌ \*\*Gate failed:\*\* 1 new finding at `classically-weak` or worse/);
    expect(md).toMatch(/services\/payments\/app\.py/);
    expect(md).not.toMatch(/settings\.py/); // known findings are not listed again
  });

  it("accepts a baseline file, a findings.json or a SARIF file, and rejects anything else", async () => {
    quiet();
    const a = await run([FX, "--quiet"]);
    vi.restoreAllMocks();
    const fromBaseline = readBaseline(a.read("qsafe-baseline.json"));
    expect(readBaseline(a.read("findings.json"))).toEqual(fromBaseline);
    const fromSarif = readBaseline(a.read("qsafe.sarif"));
    const known = new Set(fromBaseline.map((e) => e.fingerprint));
    expect(fromSarif.length).toBeGreaterThan(30);
    expect(fromSarif.every((x) => known.has(x.fingerprint))).toBe(true);
    expect(() => readBaseline("nope")).toThrow(BaselineError);
    expect(() => readBaseline('{"hello":1}')).toThrow(/Not a QSafe baseline/);
    expect(() => readBaseline('{"qsafeBaseline":99,"entries":[]}')).toThrow(/newer QSafe/);
  });

  it("the baseline file stores fingerprints, not code, secrets or contract text", async () => {
    quiet();
    const a = await run([FX, "--contracts", CONTRACTS, "--quiet"]);
    vi.restoreAllMocks();
    const b = a.read("qsafe-baseline.json");
    expect(Object.keys(JSON.parse(b).entries[0]).sort()).toEqual(["file", "fingerprint", "risk", "ruleId"]);
    for (const s of PLANTED) expect(b).not.toContain(s);
    for (const i of a.json("plan.json").items) if (i.snippet.length > 20) expect(b).not.toContain(i.snippet);
  });

  it("bad baseline paths and files stop the scan with exit code 2", async () => {
    const err = quiet();
    expect((await run([FX, "--baseline", "/no/such/file.json"])).code).toBe(2);
    const bad = join(tmp(), "b.json");
    writeFileSync(bad, "{}");
    expect((await run([FX, "--baseline", bad])).code).toBe(2);
    expect(err.mock.calls.flat().join("\n")).toMatch(/baseline not found[\s\S]*Not a QSafe baseline/);
    vi.restoreAllMocks();
  });
});

describe("CI summary", () => {
  it("escapes table cells so file names and messages cannot inject Markdown, HTML or @mentions", () => {
    expect(mdCell("a|b <script>@alice `x` [l](u)\nnext")).toBe("a\\|b \\<script\\>@​alice \\`x\\` \\[l\\](u) next");
    const r = scan(FX, { now: NOW });
    const plan = buildPlan({ result: r, sector: sectorProfile("bank"), owners: () => ({ owner: undefined, source: "none", confidence: "low", evidence: [] }) as any, now: NOW });
    const base = compareToBaseline(r.findings, toBaseline(r.findings).entries);
    const md = ciSummaryMarkdown(plan, { baseline: base, failOn: "classically-weak", failing: 0 });
    expect(md).toMatch(/✅ \*\*Gate passed:\*\* no new findings/);
    expect(md).toMatch(/No new findings since the baseline/);
    const sarif = toSarif(plan, { fingerprints: fingerprints(r.findings), uriPrefix: "./services/api/" });
    expect(sarif.runs[0].results[0].locations[0].physicalLocation.artifactLocation.uri).toMatch(/^services\/api\/[^/]/);
    expect(toSarif(plan, { fingerprints: fingerprints(r.findings), uriPrefix: "." }).runs[0].results[0].locations[0].physicalLocation.artifactLocation.uri).not.toMatch(/^\.?\//);
  });
});

describe("GitHub Action", () => {
  it("its default sector is accepted by the CLI", async () => {
    quiet();
    const g = await run([FX, "--quiet", "--sector", "general", "--format", "json"]);
    vi.restoreAllMocks();
    expect(g.code).toBe(0);
    expect(g.json("plan.json").sector.id).toBe("generic");
  });

  const action = readFileSync(join(ROOT, "action.yml"), "utf8");

  it("never pastes inputs into shell scripts (only env, with and if lines)", () => {
    const runBlocks = action.split(/\n\s+run: \|\n/).slice(1).map((b) => b.split(/\n\s{4}- /)[0]);
    expect(runBlocks.length).toBeGreaterThanOrEqual(3);
    for (const b of runBlocks) expect(b).not.toMatch(/\$\{\{/);
  });

  it("pins its third-party actions to a major version and declares every documented input", () => {
    for (const u of action.match(/uses: [^\s]+/g)!) expect(u).toMatch(/@v\d+$/);
    for (const i of ["path", "sector", "fail-on", "baseline", "contracts", "upload-sarif", "category", "upload-report", "report-name"]) expect(action).toMatch(new RegExp(`\\n  ${i}:\\n`));
    expect(action).toMatch(/fail-on:[\s\S]*?default: secret-exposed/);
  });
});
