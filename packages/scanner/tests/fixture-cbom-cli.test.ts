import Ajv from "ajv";
import addFormats from "ajv-formats";
import { mkdtempSync, readFileSync, readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { main, parseArgs } from "../src/cli.js";
import { evaluate, type Expected } from "../src/eval.js";
import { toCbom } from "../src/output/cbom.js";
import { scan } from "../src/scan.js";
import type { ScanResult } from "../src/types.js";

const FX = join(import.meta.dirname, "..", "fixtures", "acme-bank");
const SCHEMA = join(import.meta.dirname, "..", "schema");
const exp = JSON.parse(readFileSync(join(FX, "..", "acme-bank.expected.json"), "utf8")) as { plantedSecrets: string[]; expected: Expected[] };
let r: ScanResult;
beforeAll(() => { r = scan(FX, { now: new Date("2026-12-09T00:00:00Z") }); });

/** Every secret planted in the fixture: listed strings plus the body of every private key file. */
function plantedSecrets(): string[] {
  const out = [...exp.plantedSecrets];
  const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
  for (const f of walk(FX)) {
    const t = readFileSync(f, "latin1");
    for (const m of t.matchAll(/-----BEGIN [A-Z ]*PRIVATE KEY-----([\s\S]*?)-----END/g)) out.push(...m[1].split(/\s+/).filter((l) => l.length >= 40));
    for (const m of t.matchAll(/(?:PrivateKey\s*=\s*|tls\.key:\s*)(\S{40,})/g)) out.push(m[1].slice(0, 60));
  }
  return out;
}

describe("acme-bank fixture", () => {
  it("matches the hand-labelled expected findings exactly (precision and recall 100%)", () => {
    const e = evaluate(r.findings, exp.expected);
    expect(e.falsePositives.map((f) => `${f.file}:${f.line} ${f.ruleId}`)).toEqual([]);
    expect(e.misses.map((m) => `${m.file}:${m.line} ${m.ruleId}`)).toEqual([]);
    expect(e.riskMismatches).toEqual([]);
  });

  it("covers every detector family the MVP promises", () => {
    const d = new Set(r.findings.map((f) => f.detector));
    for (const want of ["code/python", "code/java", "code/js", "code/go", "code/csharp", "config/nginx", "config/apache", "config/openssl", "config/ssh",
      "config/ipsec", "config/openvpn", "config/wireguard", "config/terraform", "config/cloudformation", "config/kubernetes", "x509", "secrets"]) expect(d, want).toContain(want);
  });

  it("never lets a planted secret into any output (findings JSON or CBOM)", () => {
    const secrets = plantedSecrets();
    expect(secrets.length).toBeGreaterThan(20);
    const outputs = JSON.stringify(r) + JSON.stringify(toCbom(r));
    for (const s of secrets) expect(outputs.includes(s), `leaked: ${s.slice(0, 12)}…`).toBe(false);
  });

  it("gives stable ids across runs", () => {
    expect(scan(FX).findings.map((f) => f.id).sort()).toEqual(r.findings.map((f) => f.id).sort());
    expect(new Set(r.findings.map((f) => f.id)).size).toBe(r.findings.length);
  });

  it("does not report anything from comments, docstrings or docs", () => {
    expect(r.findings.filter((f) => f.file.endsWith(".md"))).toEqual([]);
    const app = r.findings.filter((f) => f.file === "services/payments/app.py").map((f) => f.line);
    expect(app).not.toContain(3); // docstring
    expect(app).not.toContain(12); // comment
    expect(app).not.toContain(33); // usedforsecurity=False
  });
});

describe("CycloneDX CBOM", () => {
  it("validates against the official CycloneDX 1.7 schema", () => {
    const ajv = new Ajv.default({ strict: false, allErrors: true });
    addFormats.default(ajv);
    for (const f of ["spdx.schema.json", "jsf-0.82.schema.json", "cryptography-defs.schema.json"]) ajv.addSchema(JSON.parse(readFileSync(join(SCHEMA, f), "utf8")), f);
    const validate = ajv.compile(JSON.parse(readFileSync(join(SCHEMA, "bom-1.7.schema.json"), "utf8")));
    const ok = validate(toCbom(r));
    expect(validate.errors?.slice(0, 5) ?? []).toEqual([]);
    expect(ok).toBe(true);
  });

  it("links certificates to their key and signature algorithms, and records where each asset was found", () => {
    const bom = toCbom(r);
    const refs = new Set(bom.components.map((c: any) => c["bom-ref"]));
    const certs = bom.components.filter((c: any) => c.cryptoProperties?.assetType === "certificate");
    // 6 places hold certificates, but only 3 distinct ones: the DER, PEM and keystore copies of the mobile cert, and the
    // k8s copy of the API cert, merge into one component each with several occurrences.
    expect(certs.length).toBe(3);
    expect(certs.find((c: any) => c.name === "mobile.acme-bank.example")!.evidence.occurrences.length).toBe(3);
    for (const c of certs) for (const rel of c.cryptoProperties.certificateProperties.relatedCryptographicAssets) expect(refs).toContain(rel.ref);
    for (const c of bom.components) expect(c.evidence?.occurrences?.length ?? 0, c.name).toBeGreaterThan(0);
  });

  it("marks quantum-vulnerable algorithms with NIST quantum security level 0 and ML-KEM-768 with 3", () => {
    const algo = (n: string) => toCbom(r).components.find((c: any) => c.name === n) as any;
    expect(algo("RSA-2048").cryptoProperties.algorithmProperties.nistQuantumSecurityLevel).toBe(0);
    expect(algo("RSA-2048").cryptoProperties.algorithmProperties.classicalSecurityLevel).toBe(112);
    expect(algo("ML-KEM-768").cryptoProperties.algorithmProperties.nistQuantumSecurityLevel).toBe(3);
  });
});

describe("CLI", () => {
  const quiet = () => { vi.spyOn(console, "log").mockImplementation(() => {}); vi.spyOn(console, "error").mockImplementation(() => {}); };
  it("parses arguments and rejects bad values with a clear message", () => {
    expect(parseArgs(["scan", "./repo", "--format", "cbom"])).toMatchObject({ cmd: "scan", path: "./repo", formats: ["cbom"] });
    expect(parseArgs(["scan", ".", "--sector", "bank"])).toMatchObject({ sector: "bank", error: "" });
    expect(parseArgs(["scan", ".", "--sector", "casino"]).error).toMatch(/bank, healthcare, federal/);
    expect(parseArgs(["scan", ".", "--provider", "ollama"])).toMatchObject({ provider: "ollama", error: "" });
    expect(parseArgs(["scan", ".", "--provider", "gpt"]).error).toMatch(/--provider must be one of claude, ollama/);
    expect(parseArgs(["scan", ".", "--ai-dry-run"])).toMatchObject({ ai: true, aiDryRun: true });
    expect(parseArgs(["scan", ".", "--shelf-life", "-3"]).error).toMatch(/shelf-life/);
    expect(parseArgs(["scan", ".", "--out"]).error).toMatch(/needs a value/);
    expect(parseArgs(["scan", ".", "--contracts", "./c"])).toMatchObject({ contracts: "./c", error: "" });
    expect(parseArgs(["scan", ".", "--contracts"]).error).toMatch(/needs a value/);
    expect(parseArgs(["scan", ".", "--fail-on", "nope"]).error).toMatch(/fail-on/);
  });

  it("writes every report, and --fail-on sets the exit code for CI", async () => {
    quiet();
    const out = mkdtempSync(join(tmpdir(), "qsafe-cli-"));
    expect(await main(["scan", FX, "--out", out, "--quiet", "--no-git"])).toBe(0);
    expect(readdirSync(out).sort()).toEqual(["cbom.cdx.json", "certificates.csv", "certificates.ics", "ci-result.json", "ci-summary.md", "ciso-summary.html", "ciso-summary.md", "findings.json", "fixes.patch", "migration-plan.csv", "migration-plan.html", "migration-plan.md", "plan.json", "qsafe-baseline.json", "qsafe.sarif"]);
    const out2 = mkdtempSync(join(tmpdir(), "qsafe-cli-"));
    expect(await main(["scan", FX, "--out", out2, "--quiet", "--format", "json,cbom", "--no-git"])).toBe(0);
    expect(readdirSync(out2).sort()).toEqual(["cbom.cdx.json", "findings.json", "plan.json"]);
    expect(await main(["scan", FX, "--out", out, "--quiet", "--no-git", "--fail-on", "secret-exposed"])).toBe(1);
    expect(await main(["scan", join(FX, "docs"), "--out", out, "--quiet", "--no-git", "--fail-on", "quantum-vulnerable"])).toBe(0);
    expect(await main(["scan", "/does/not/exist"])).toBe(2);
    vi.restoreAllMocks();
  });
});
