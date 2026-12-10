import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildWebDemo, WEB_DEMO_DIR } from "../scripts/web-demo.js";
import { buildPlan, planHtml, scanFiles, sectorProfile, toCbom } from "../src/browser.js";
import { privateKeyAlgo, publicKeyAlgo, scanKeyText } from "../src/detectors/keys.js";
import { sha256Hex } from "../src/hash.js";
import { scan } from "../src/scan.js";

const SRC = join(import.meta.dirname, "..", "src");
const FX = join(import.meta.dirname, "..", "fixtures", "acme-bank");
const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));

describe("browser build", () => {
  it("SHA-256 matches node:crypto, so finding ids are the same everywhere", () => {
    for (const s of ["", "abc", "a".repeat(55), "a".repeat(56), "a".repeat(64), "a".repeat(1000), "rule|file.py|12|snippet «redacted:aws-key» ünïcödé ✓"])
      expect(sha256Hex(s)).toBe(createHash("sha256").update(s).digest("hex"));
  });

  it("imports no Node.js built-ins anywhere in its module graph", () => {
    const seen = new Set<string>();
    const visit = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      const src = readFileSync(file, "utf8");
      for (const m of src.matchAll(/(?:^|\n)\s*(?:import|export)[^"']*?from\s+["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g)) {
        if (/\b(?:import|export)\s+type\b/.test(m[0])) continue; // type-only: erased at compile time
        const spec = m[1] ?? m[2];
        expect(spec, `${file} imports ${spec}`).not.toMatch(/^node:|^(fs|path|os|crypto|child_process|zlib)$/);
        if (spec.startsWith(".")) visit(resolve(dirname(file), spec));
        else throw new Error(`${file} imports package ${spec}; the browser build must stay dependency-free`);
      }
    };
    visit(join(SRC, "browser.ts"));
    const names = [...seen].map((f) => f.slice(SRC.length + 1));
    expect(names).toContain("detectors/keys.ts");
    for (const nodeOnly of ["scan.ts", "walk.ts", "detectors/x509.ts", "owners.ts", "cli.ts", "contracts/extract.ts"]) expect(names).not.toContain(nodeOnly);
  });

  it("finds the same as the command line on the demo repo, except certificates and keystores", () => {
    const node = scan(FX).findings;
    const files = walk(FX).map((abs) => ({ path: abs.slice(FX.length + 1), text: readFileSync(abs, "latin1") }));
    const br = scanFiles(files).findings;
    const brIds = new Set(br.map((f) => f.id));
    const missing = node.filter((f) => !brIds.has(f.id));
    expect(missing.every((f) => f.detector === "x509")).toBe(true);
    expect(missing.length).toBe(5);
    expect(br.every((f) => node.some((n) => n.id === f.id))).toBe(true); // nothing extra either
    // Exposed private keys are caught in the browser too, with the algorithm named.
    expect(br.filter((f) => f.ruleId === "secrets.private-key").map((f) => f.algorithm?.name).sort()).toEqual(["Ed25519", "RSA-2048"]);
  });

  it("skips dependency folders, binary files and oversized files", () => {
    const r = scanFiles([
      { path: "node_modules/lib/x.js", text: "crypto.createHash('md5')" },
      { path: "bin/blob.dat", text: "\0\0\0 RSA" },
      { path: "big.py", text: "x", size: 3 * 1024 * 1024 },
      { path: "app.py", text: "import hashlib\nhashlib.md5(b'x')\n" },
    ]);
    expect(r).toMatchObject({ filesScanned: 1, filesSkipped: 3 });
    expect(r.findings.map((f) => f.file)).toEqual(["app.py"]);
  });

  it("produces every report format without Node", () => {
    const r = scanFiles([{ path: "s.py", text: "from cryptography.hazmat.primitives.asymmetric import rsa\nrsa.generate_private_key(public_exponent=65537, key_size=2048)\n" }]);
    const plan = buildPlan({ result: r, sector: sectorProfile("bank"), owners: () => ({ owner: null, source: "none", confidence: "low", evidence: [] }) });
    expect(plan.items[0].risk).toBe("quantum-vulnerable");
    expect(planHtml(plan)).toMatch(/<!doctype html>/);
    expect(toCbom(r).components.length).toBeGreaterThan(0);
  });
});

describe("key parsing without node:crypto", () => {
  // DER helpers to build test keys for post-quantum OIDs, which Node 22 can't generate.
  const len = (n: number) => (n < 128 ? [n] : n < 256 ? [0x81, n] : [0x82, n >> 8, n & 255]);
  const el = (tag: number, body: number[]) => [tag, ...len(body.length), ...body];
  const oidBytes = (o: string) => {
    const p = o.split(".").map(Number);
    const out = [p[0] * 40 + p[1]];
    for (const v of p.slice(2)) { const b = [v & 0x7f]; let x = v >> 7; while (x) { b.unshift((x & 0x7f) | 0x80); x >>= 7; } out.push(...b); }
    return el(0x06, out);
  };
  const spki = (o: string) => new Uint8Array(el(0x30, [...el(0x30, oidBytes(o)), ...el(0x03, [0, 1, 2, 3])]));

  it("names post-quantum public keys from their NIST OIDs", () => {
    expect(publicKeyAlgo("PUBLIC KEY", spki("2.16.840.1.101.3.4.4.2"))?.name).toBe("ML-KEM-768");
    expect(publicKeyAlgo("PUBLIC KEY", spki("2.16.840.1.101.3.4.3.18"))?.name).toBe("ML-DSA-65");
    expect(publicKeyAlgo("PUBLIC KEY", spki("2.16.840.1.101.3.4.3.20"))?.name).toBe("SLH-DSA-sha2-128s");
  });

  it("never throws on malformed or truncated keys, and still reports a private key", () => {
    expect(privateKeyAlgo("PRIVATE KEY", new Uint8Array([0x30, 0x82, 0xff, 0xff, 1, 2]))).toBeUndefined();
    expect(privateKeyAlgo("RSA PRIVATE KEY", new Uint8Array([]))).toBeUndefined();
    const f = scanKeyText("k.pem", "-----BEGIN PRIVATE KEY-----\nnot base64 at all!!\n-----END PRIVATE KEY-----\n", "x");
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ ruleId: "secrets.private-key", risk: "secret-exposed" });
  });
});

describe("website demo report", () => {
  it("is up to date with the scanner (regenerate with: npm run web-demo -w packages/scanner)", async () => {
    const fresh = await buildWebDemo();
    expect(readdirSync(WEB_DEMO_DIR).sort()).toEqual([...fresh.keys()].sort());
    for (const [name, body] of fresh) expect(readFileSync(join(WEB_DEMO_DIR, name), "utf8"), name).toBe(body);
  });

  it("contains no planted secret, email address or local path", () => {
    const exp = JSON.parse(readFileSync(join(FX, "..", "acme-bank.expected.json"), "utf8")) as { plantedSecrets: string[] };
    const keyLines = walk(FX).flatMap((f) => [...readFileSync(f, "latin1").matchAll(/-----BEGIN [A-Z ]*PRIVATE KEY-----([\s\S]*?)-----END/g)].flatMap((m) => m[1].split(/\s+/).filter((l) => l.length >= 40)));
    for (const name of readdirSync(WEB_DEMO_DIR)) {
      const body = readFileSync(join(WEB_DEMO_DIR, name), "utf8");
      for (const s of [...exp.plantedSecrets, ...keyLines]) expect(body.includes(s), `${name} leaks ${s.slice(0, 12)}…`).toBe(false);
      expect(body).not.toMatch(/\/home\/|\/tmp\/|\/Users\/|[A-Za-z0-9._%+-]+@(?!acme-bank\.example|openssh\.com)[A-Za-z0-9.-]+\.[a-z]{2,}\b(?!\.)/);
    }
  });
});
