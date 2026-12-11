import Ajv from "ajv-draft-04";
import addFormats from "ajv-formats";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { main } from "../src/cli.js";
import { applyFixesToText, applyReplacements, editsByFile, FIXERS, suggestFixes, type FixSuggestion } from "../src/fix/fixes.js";
import { fileDiff, fixesPatch } from "../src/fix/patch.js";
import { planHtml, planMarkdown } from "../src/output/plan-formats.js";
import { toSarif } from "../src/output/sarif.js";
import { fingerprints } from "../src/baseline.js";
import { buildPlan } from "../src/plan.js";
import { scan, scanText } from "../src/scan.js";
import { sectorProfile } from "../src/sectors.js";
import type { Finding } from "../src/types.js";

const FIXTURES = new URL("../fixtures", import.meta.url).pathname;
const NOW = new Date("2026-12-10T00:00:00Z");
const tmp = () => mkdtempSync(join(tmpdir(), "qsafe-fix-"));
const has = (cmd: string, arg = "--version") => { try { execFileSync(cmd, [arg], { stdio: "ignore" }); return true; } catch { return false; } };
const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

/** Scan one file's text and suggest fixes for it. */
function fixText(file: string, text: string): FixSuggestion[] {
  const findings = scanText(file, Buffer.from(text), text);
  const lines = text.split("\n");
  return suggestFixes(findings, (f, n) => (f === file ? lines[n - 1] : undefined));
}
const after = (file: string, text: string) => fixText(file, text).map((f) => f.after.trim());

/** Everything a fix may insert. Inserted text must come from the catalogue, never from the scanned file. */
const CATALOGUE_TEXT = /^(TLSv1\.2 TLSv1\.3|-all \+TLSv1\.2 \+TLSv1\.3|TLSv1\.[23]|TLSv1_[23]|1\.2|tls\.VersionTLS1[23]|OpenSSL::SSL::TLS1_[23]_VERSION|TLS1_[23]|TLS1_[23]_VERSION|STREAM_CRYPTO_METHOD_TLSv1_2_(CLIENT|SERVER) \| STREAM_CRYPTO_METHOD_TLSv1_3_\2|CURL_SSLVERSION_TLSv1_2|(SslProtocols|SecurityProtocolType)\.Tls12 \| \3\.Tls13|mlkem768x25519-sha256,sntrup761x25519-sha512@openssh\.com,|X25519MLKEM768:|tls\.X25519MLKEM768, |sha256|3072|AES-256-GCM)$/;

// Written separately from the fixtures, in formats the fixtures don't use.
const HELD_OUT: [string, string, string[]][] = [
  ["etc/nginx/site.conf", "server {\n    ssl_protocols SSLv3 TLSv1.2;\n}\n", ["ssl_protocols TLSv1.2 TLSv1.3;"]],
  ["etc/nginx/site.conf", "ssl_protocols TLSv1.2 TLSv1.3;\n# ssl_protocols TLSv1;\n", []],
  ["etc/nginx/site.conf", 'ssl_ciphers "RC4-SHA:ECDHE-ECDSA-AES128-GCM-SHA256:3DES";\n', ['ssl_ciphers "ECDHE-ECDSA-AES128-GCM-SHA256";']],
  ["etc/nginx/site.conf", "ssl_ciphers RC4-SHA:DES-CBC3-SHA;\n", []],
  ["etc/nginx/site.conf", "ssl_ecdh_curve secp384r1;\n", ["ssl_ecdh_curve X25519MLKEM768:secp384r1;"]],
  ["etc/nginx/site.conf", "ssl_ecdh_curve X25519MLKEM768:X25519;\n", []],
  ["etc/apache2/ssl.conf", "SSLProtocol +TLSv1 +TLSv1.2\n", ["SSLProtocol -all +TLSv1.2 +TLSv1.3"]],
  ["etc/ssl/openssl.cnf", "[system_default_sect]\nMinProtocol = TLSv1\nCipherString = DEFAULT:RC4-SHA\n", ["MinProtocol = TLSv1.2", "CipherString = DEFAULT"]],
  ["etc/ssh/sshd_config", "KexAlgorithms diffie-hellman-group1-sha1,ecdh-sha2-nistp256\n", ["KexAlgorithms ecdh-sha2-nistp256", "KexAlgorithms mlkem768x25519-sha256,sntrup761x25519-sha512@openssh.com,diffie-hellman-group1-sha1,ecdh-sha2-nistp256"]],
  ["etc/ssh/sshd_config", "KexAlgorithms +diffie-hellman-group1-sha1\n", []],
  ["etc/ssh/sshd_config", "Ciphers 3des-cbc,aes128-cbc\nMACs hmac-md5,hmac-sha2-256\n", ["MACs hmac-sha2-256"]],
  ["etc/ssh/ssh_config", "PubkeyAcceptedAlgorithms ssh-dss,ssh-rsa,rsa-sha2-512\n", ["PubkeyAcceptedAlgorithms rsa-sha2-512"]],
  ["svc/tls.go", "package svc\n\nfunc f(cfg *tls.Config) {\n\tcfg.MinVersion = tls.VersionTLS11\n\tcfg.MaxVersion = tls.VersionTLS10\n}\n", ["cfg.MinVersion = tls.VersionTLS12", "cfg.MaxVersion = tls.VersionTLS13"]],
  ["svc/check.go", "package svc\n\nfunc old(v uint16) bool { return v < tls.VersionTLS11 }\n", []],
  ["svc/curves.go", "package svc\n\nvar c = &tls.Config{\n\tCurvePreferences: []tls.CurveID{tls.CurveP256, tls.X25519},\n}\n", ["CurvePreferences: []tls.CurveID{tls.X25519MLKEM768, tls.CurveP256, tls.X25519},"]],
  ["svc/agent.js", "const a = new https.Agent({ maxVersion: 'TLSv1.1', ecdhCurve: \"P-384\" });\n", ["const a = new https.Agent({ maxVersion: 'TLSv1.3', ecdhCurve: \"P-384\" });", "const a = new https.Agent({ maxVersion: 'TLSv1.1', ecdhCurve: \"X25519MLKEM768:P-384\" });"]],
  ["svc/client.py", "import ssl\nctx = ssl.create_default_context()\nctx.minimum_version = ssl.TLSVersion.TLSv1_1\n", ["ctx.minimum_version = ssl.TLSVersion.TLSv1_2"]],
  ["svc/client.rb", "ctx = OpenSSL::SSL::SSLContext.new\nctx.min_version = :TLSv1_1\n", ["ctx.min_version = OpenSSL::SSL::TLS1_2_VERSION"]],
  ["svc/src/tls.rs", "fn f(b: &mut SslContextBuilder) {\n    b.set_max_proto_version(Some(SslVersion::TLS1)).unwrap();\n}\n", ["b.set_max_proto_version(Some(SslVersion::TLS1_3)).unwrap();"]],
  ["svc/tls.c", "void f(SSL_CTX *ctx) {\n  SSL_CTX_set_min_proto_version(ctx, TLS1_VERSION);\n  SSL_CTX_set1_groups_list(ctx, \"P-256:X25519\");\n}\n", ["SSL_CTX_set_min_proto_version(ctx, TLS1_2_VERSION);", 'SSL_CTX_set1_groups_list(ctx, "X25519MLKEM768:P-256:X25519");']],
  ["svc/http.php", "<?php\ncurl_setopt($ch, CURLOPT_SSLVERSION, CURL_SSLVERSION_TLSv1_1);\n$o = ['crypto_method' => STREAM_CRYPTO_METHOD_TLSv1_0_SERVER | STREAM_CRYPTO_METHOD_TLSv1_1_SERVER];\n", ["curl_setopt($ch, CURLOPT_SSLVERSION, CURL_SSLVERSION_TLSv1_2);", "$o = ['crypto_method' => STREAM_CRYPTO_METHOD_TLSv1_2_SERVER | STREAM_CRYPTO_METHOD_TLSv1_3_SERVER];"]],
  ["svc/Net.cs", "class N { void F() { ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls | SecurityProtocolType.Tls11 | SecurityProtocolType.Tls12; } }\n", ["class N { void F() { ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12 | SecurityProtocolType.Tls13; } }"]],
  ["vpn/site.ovpn", "client\ncipher DES-EDE3-CBC\ntls-version-min 1.1 or-highest\n", ["cipher AES-256-GCM", "tls-version-min 1.2 or-highest"]],
  ["k8s/ingress.yaml", "apiVersion: networking.k8s.io/v1\nkind: Ingress\nmetadata:\n  annotations:\n    nginx.ingress.kubernetes.io/ssl-protocols: 'TLSv1.1 TLSv1.2'\n", ["nginx.ingress.kubernetes.io/ssl-protocols: 'TLSv1.2 TLSv1.3'"]],
];

describe("fix suggestions on held-out examples", () => {
  for (const [file, text, want] of HELD_OUT) {
    it(`${file}: ${want.length ? want[0].slice(0, 60) : "no fix"}`, () => {
      expect(after(file, text)).toEqual(want);
    });
  }

  it("never inserts text from the scanned file, only from the fix catalogue", () => {
    const all = [...HELD_OUT.flatMap(([f, t]) => fixText(f, t)), ...fixtureFixes("acme-bank"), ...fixtureFixes("polyglot")];
    expect(all.length).toBeGreaterThan(30);
    for (const fx of all) for (const r of fx.replacements) if (r.text) expect(r.text, fx.fixer).toMatch(CATALOGUE_TEXT);
  });

  it("leaves lines with anything secret-shaped alone", () => {
    const text = "package g\n\nvar c = tls.Config{MinVersion: tls.VersionTLS10} // AKIAIOSFODNN7EXAMPLE\n";
    expect(scanText("g.go", Buffer.from(text), text).some((f) => f.ruleId === "go.tls.version")).toBe(true);
    expect(fixText("g.go", text)).toEqual([]);
  });

  it("leaves templated values alone", () => {
    expect(after("k8s/ingress.yaml", "kind: Ingress\nmetadata:\n  annotations:\n    nginx.ingress.kubernetes.io/ssl-protocols: \"{{ .Values.protocols }} TLSv1\"\n")).toEqual([]);
  });

  it("combines two fixes on one line and labels each one", () => {
    const fx = fixText("sshd_config", "KexAlgorithms diffie-hellman-group14-sha1,curve25519-sha256\n");
    expect(fx.map((f) => [f.fixer, f.safety])).toEqual([["ssh.drop-weak-kex", "tighten"], ["ssh.add-pq-kex", "check-versions"]]);
    expect(fx.map((f) => f.after)).toEqual(["KexAlgorithms curve25519-sha256", "KexAlgorithms mlkem768x25519-sha256,sntrup761x25519-sha512@openssh.com,diffie-hellman-group14-sha1,curve25519-sha256"]);
    const edits = editsByFile(fx).get("sshd_config")!;
    expect(applyFixesToText("KexAlgorithms diffie-hellman-group14-sha1,curve25519-sha256\n", edits)).toBe("KexAlgorithms mlkem768x25519-sha256,sntrup761x25519-sha512@openssh.com,curve25519-sha256\n");
    expect(fx.every((f) => f.requires || f.safety === "tighten")).toBe(true);
  });

  it("every fixer names its rules, and every check-versions fix says what it needs", () => {
    for (const f of FIXERS) {
      expect(f.rules.length).toBeGreaterThan(0);
      if (f.safety === "check-versions") expect(f.requires, f.id).toBeTruthy();
    }
  });

  it("applies replacements right to left and keeps the rest of the line", () => {
    expect(applyReplacements("a:b:c", [{ start: 0, end: 0, text: "X:" }, { start: 1, end: 3, text: "" }])).toBe("X:a:c");
  });
});

function fixtureFixes(name: string): FixSuggestion[] {
  const root = join(FIXTURES, name);
  const r = scan(root, { now: NOW });
  return suggestFixes(r.findings, (f, n) => readFileSync(join(root, f), "utf8").split("\n")[n - 1]);
}

describe("the patch", () => {
  it("handles CRLF files and files without a final newline, and git applies it", () => {
    const dir = tmp();
    git(dir, "init", "-q");
    writeFileSync(join(dir, "nginx.conf"), "server {\r\n  ssl_protocols TLSv1 TLSv1.2;\r\n}\r\n");
    writeFileSync(join(dir, "sshd_config"), "Port 22\nCiphers aes256-gcm@openssh.com,3des-cbc");
    const r = scan(dir, { now: NOW });
    const read = (f: string) => readFileSync(join(dir, f), "utf8");
    const fixes = suggestFixes(r.findings, (f, n) => read(f).split("\n")[n - 1]);
    const { patch } = fixesPatch(fixes, read);
    expect(patch).toContain("\\ No newline at end of file");
    writeFileSync(join(dir, "fixes.patch"), patch);
    git(dir, "apply", "--check", "fixes.patch");
    git(dir, "apply", "fixes.patch");
    expect(read("nginx.conf")).toBe("server {\r\n  ssl_protocols TLSv1.2 TLSv1.3;\r\n}\r\n");
    expect(read("sshd_config")).toBe("Port 22\nCiphers aes256-gcm@openssh.com");
  });

  it("merges nearby edits into one hunk", () => {
    const d = fileDiff("f", "a\nb\nc\nd\ne\n", "A\nb\nc\nD\ne\n");
    expect(d.match(/^@@/gm)).toHaveLength(1);
    expect(d).toContain("@@ -1,5 +1,5 @@");
  });

  it("leaves out a file that changed since the scan instead of guessing", () => {
    const fx = fixText("nginx.conf", "ssl_protocols TLSv1;\n");
    expect(fx).toHaveLength(1);
    const { patch, skipped } = fixesPatch(fx, () => "ssl_protocols TLSv1.1;\n");
    expect(patch).toBe("");
    expect(skipped).toEqual(["nginx.conf"]);
  });

  for (const name of ["acme-bank", "polyglot"]) {
    it(`${name}: applying the patch fixes every targeted finding and makes nothing worse`, () => {
      const dir = join(tmp(), name);
      cpSync(join(FIXTURES, name), dir, { recursive: true });
      rmSync(join(dir, ".git"), { recursive: true, force: true });
      git(dir, "init", "-q");
      const before = scan(dir, { now: NOW }).findings;
      const read = (f: string) => readFileSync(join(dir, f), "utf8");
      const fixes = suggestFixes(before, (f, n) => read(f).split("\n")[n - 1]);
      const { patch, skipped } = fixesPatch(fixes, read);
      expect(skipped).toEqual([]);
      writeFileSync(join(dir, "fixes.patch"), patch);
      git(dir, "apply", "--check", "fixes.patch");
      git(dir, "apply", "fixes.patch");
      rmSync(join(dir, "fixes.patch"));
      const afterScan = scan(dir, { now: NOW }).findings.filter((f) => !f.file.startsWith(".git/"));

      const RANK = ["secret-exposed", "classically-weak", "quantum-vulnerable", "contract-gap", "quantum-weakened", "hybrid", "quantum-safe", "info"];
      const at = (fs: Finding[], f: Finding) => fs.filter((x) => x.ruleId === f.ruleId && x.file === f.file && x.line === f.line);
      const targeted = before.filter((f) => fixes.some((x) => x.findingIds.includes(f.id)));
      for (const f of targeted) {
        const now = at(afterScan, f);
        // Each targeted line is now better: either it's no longer reported, or every finding on it ranks better.
        for (const n of now) expect(RANK.indexOf(n.risk), `${f.ruleId} ${f.file}:${f.line}`).toBeGreaterThan(RANK.indexOf(f.risk));
        if (f.risk === "classically-weak") expect(now.some((n) => n.risk === "classically-weak")).toBe(false);
      }
      const count = (fs: Finding[], risk: string) => fs.filter((f) => f.risk === risk).length;
      expect(count(afterScan, "secret-exposed")).toBe(count(before, "secret-exposed"));
      expect(count(afterScan, "classically-weak")).toBe(count(before, "classically-weak") - targeted.filter((f) => f.risk === "classically-weak").length);
      // Nothing untouched changed.
      const untouched = (fs: Finding[]) => fs.filter((f) => !fixes.some((x) => x.file === f.file && x.line === f.line)).map((f) => `${f.ruleId}|${f.file}:${f.line}|${f.risk}`).sort();
      expect(untouched(afterScan)).toEqual(untouched(before));

      // Patched code still parses, where the tool is installed.
      if (name === "acme-bank" && has("gofmt", "-h") ) execFileSync("gofmt", ["-e", "-l", join(dir, "gateway/main.go")]);
      if (name === "polyglot" && has("ruby")) execFileSync("ruby", ["-c", join(dir, "notifier/config/tls.rb")], { stdio: "ignore" });
      if (name === "polyglot" && has("php")) execFileSync("php", ["-l", join(dir, "portal/crypto.php")], { stdio: "ignore" });
    });
  }
});

describe("fixes in the reports", () => {
  const root = join(FIXTURES, "acme-bank");
  const r = scan(root, { now: NOW });
  const fixes = suggestFixes(r.findings, (f, n) => readFileSync(join(root, f), "utf8").split("\n")[n - 1]);
  const plan = buildPlan({ result: r, sector: sectorProfile("bank"), owners: () => ({ owner: undefined, source: "none", confidence: "low", evidence: [] }) as any, now: NOW, fixes });

  it("links plan items to their fixes", () => {
    for (const fx of fixes) for (const id of fx.findingIds) expect(plan.items.find((i) => i.findingId === id)!.fixIds).toContain(fx.id);
    expect(plan.fixes).toHaveLength(14);
  });

  it("Markdown and HTML show each fix as a diff with its safety notes", () => {
    const md = planMarkdown(plan);
    expect(md).toContain("## Suggested fixes (14)");
    expect(md).toMatch(/^\+\s*ssl_protocols TLSv1\.2 TLSv1\.3;$/m);
    expect(md).toContain("**Nothing has been applied.**");
    expect(md).toMatch(/Requires:\*\* mlkem768x25519-sha256 needs OpenSSH 9\.9\+/);
    const html = planHtml(plan);
    expect(html).toContain('id="FIX-1"');
    expect(html).not.toMatch(/<span class="add">\+[^<]*<script/);
  });

  it("SARIF fixes validate, carry only catalogue text, and reproduce the fixed line", () => {
    const s = toSarif(plan, { fingerprints: fingerprints(r.findings) }) as any;
    const ajv = new Ajv.default({ strict: false, allErrors: true });
    addFormats.default(ajv);
    expect(ajv.compile(JSON.parse(readFileSync(new URL("../schema/sarif-schema-2.1.0.json", import.meta.url), "utf8")))(s)).toBe(true);
    const withFixes = s.runs[0].results.filter((x: any) => x.fixes);
    expect(withFixes.length).toBeGreaterThan(10);
    for (const res of withFixes) for (const fx of res.fixes) {
      const ch = fx.artifactChanges[0];
      const file = decodeURI(ch.artifactLocation.uri);
      const line = readFileSync(join(root, file), "utf8").split("\n")[ch.replacements[0].deletedRegion.startLine - 1];
      const cps = [...line];
      let out = cps;
      for (const rep of [...ch.replacements].reverse()) {
        const { startColumn: s0, endColumn: e0 } = rep.deletedRegion;
        out = [...out.slice(0, s0 - 1), ...[...(rep.insertedContent?.text ?? "")], ...out.slice(e0 - 1)];
        if (rep.insertedContent) expect(rep.insertedContent.text).toMatch(CATALOGUE_TEXT);
      }
      const id = fx.description.text.split(":")[0];
      expect(out.join(""), id).toBe(fixes.find((f) => f.id === id)!.after);
    }
  });

  it("combined edits for a file give the same text as the patch", () => {
    const edits = editsByFile(fixes).get("infra/nginx/nginx.conf")!;
    const text = readFileSync(join(root, "infra/nginx/nginx.conf"), "utf8");
    const fixed = applyFixesToText(text, edits);
    expect(fixed).toContain("ssl_protocols TLSv1.2 TLSv1.3;");
    expect(fixed).toContain("ssl_ecdh_curve X25519MLKEM768:X25519:prime256v1;");
  });
});

describe("qsafe scan and fixes.patch", () => {
  const quiet = () => { vi.spyOn(console, "log").mockImplementation(() => {}); vi.spyOn(console, "error").mockImplementation(() => {}); };

  it("writes a patch with repository-root paths that git applies from the root, and --no-fixes turns it off", async () => {
    quiet();
    const repo = tmp();
    git(repo, "init", "-q");
    cpSync(join(FIXTURES, "polyglot"), join(repo, "services", "poly"), { recursive: true });
    const out = tmp();
    expect(await main(["scan", join(repo, "services", "poly"), "--out", out, "--quiet", "--no-git"], { now: NOW })).toBe(0);
    const patch = readFileSync(join(out, "fixes.patch"), "utf8");
    expect(patch).toContain("diff --git a/services/poly/charts/payments/values.yaml");
    expect(patch).toContain("Nothing has been applied.");
    writeFileSync(join(repo, "fixes.patch"), patch);
    git(repo, "apply", "--check", "fixes.patch");
    const plan = JSON.parse(readFileSync(join(out, "plan.json"), "utf8"));
    expect(plan.fixes).toHaveLength(5);

    const out2 = tmp();
    expect(await main(["scan", join(repo, "services", "poly"), "--out", out2, "--quiet", "--no-git", "--no-fixes"], { now: NOW })).toBe(0);
    expect(existsSync(join(out2, "fixes.patch"))).toBe(false);
    expect(JSON.parse(readFileSync(join(out2, "plan.json"), "utf8")).fixes).toBeUndefined();
    vi.restoreAllMocks();
  });
});

describe("fixes in the browser", () => {
  it("match the CLI, and patch paths are relative to the picked folder", async () => {
    const { browserFixes, scanFiles } = await import("../src/browser.js");
    const { readdirSync, statSync } = await import("node:fs");
    const root = join(FIXTURES, "polyglot");
    const files: { path: string; text: string }[] = [];
    const walk = (d: string, rel: string) => { for (const e of readdirSync(d)) { const p = join(d, e), r = `${rel}/${e}`; if (statSync(p).isDirectory()) walk(p, r); else files.push({ path: r, text: readFileSync(p, "utf8") }); } };
    walk(root, "polyglot");
    const result = scanFiles(files, { now: NOW });
    const { fixes, patch } = browserFixes(result, files);
    expect(fixes.map((f) => [f.fixer, f.file.replace(/^polyglot\//, ""), f.line, f.after])).toEqual(fixtureFixes("polyglot").map((f) => [f.fixer, f.file, f.line, f.after]));
    expect(patch).toContain("diff --git a/charts/payments/values.yaml b/charts/payments/values.yaml");
    expect(patch).toContain("from inside the folder you picked");
  });
});
