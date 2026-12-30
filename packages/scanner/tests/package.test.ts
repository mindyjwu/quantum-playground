// Packaging for pilots: the `qsafe` launcher, the single-file build (scripts/bundle.mjs) and the container image.
// The image itself is built and run in CI (the "package" job); here we check the Dockerfile's promises.
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { BRAND } from "../src/brand.js";
import { main } from "../src/cli.js";
import { parseTargetsFile } from "../src/live/probe.js";
import { scan } from "../src/scan.js";

const ROOT = join(import.meta.dirname, "..");
const FX = join(ROOT, "fixtures", "acme-bank");
const REPO = join(ROOT, "..", "..");
const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
const RELEASE_FILES = ["qsafe.mjs", "LICENSE", "NOTICE", "THIRD_PARTY_NOTICES.txt"];

describe("version and launcher", () => {
  it("has one version everywhere", () => {
    expect(BRAND.version).toBe(pkg.version);
  });

  it("is Apache-2.0 everywhere, and the changelog has this version's release notes", () => {
    expect(readFileSync(join(REPO, "LICENSE"), "utf8")).toMatch(/^\s+Apache License\n\s+Version 2\.0, January 2004\n/);
    for (const p of [join(REPO, "package.json"), join(ROOT, "package.json"), join(REPO, "apps", "web", "package.json")])
      expect(JSON.parse(readFileSync(p, "utf8")).license, p).toBe("Apache-2.0");
    const notes = spawnSync(process.execPath, [join(ROOT, "scripts", "release-notes.mjs"), pkg.version], { encoding: "utf8" });
    expect(notes.status, notes.stderr).toBe(0);
    expect(notes.stdout).toContain("SHA256SUMS");
    expect(spawnSync(process.execPath, [join(ROOT, "scripts", "release-notes.mjs"), "0.0.0-none"]).status).toBe(1);
  });

  it("prints the version", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try { expect(await main(["--version"])).toBe(0); expect(log).toHaveBeenCalledWith(`QSafe ${pkg.version}`); }
    finally { log.mockRestore(); }
  });

  it("runs through a symlinked launcher, as npm installs it", () => {
    expect(pkg.bin.qsafe).toBe("dist/bin.js");
    const link = join(mkdtempSync(join(tmpdir(), "qsafe-bin-")), "qsafe");
    symlinkSync(join(ROOT, "src", "bin.ts"), link);
    const r = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", link, "--version"], { encoding: "utf8" });
    expect(r.stdout.trim()).toBe(`QSafe ${pkg.version}`);
  });

  it("checks the report folder before doing any work", async () => {
    const dir = mkdtempSync(join(tmpdir(), "qsafe-out-"));
    writeFileSync(join(dir, "taken"), "a file, not a folder");
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await main(["scan", FX, "--no-git", "--out", join(dir, "taken")])).toBe(2);
      expect(err.mock.calls.flat().join("\n")).toMatch(/can't write reports to .*taken: a file is in the way\. Choose a writable folder with --out/);
    } finally { err.mockRestore(); }
  });
});

describe("single-file build", () => {
  let dir: string, file: string;
  beforeAll(() => {
    execFileSync(process.execPath, [join(ROOT, "scripts", "bundle.mjs")], { cwd: ROOT, stdio: "pipe" });
    // Run it from a folder with no node_modules anywhere above it, as a pilot would.
    dir = mkdtempSync(join(tmpdir(), "qsafe-single-"));
    file = join(dir, "qsafe.mjs");
    copyFileSync(join(ROOT, "release", "qsafe.mjs"), file);
  }, 120_000);
  const run = (...args: string[]) => spawnSync(process.execPath, [file, ...args], { cwd: dir, encoding: "utf8" });

  it("starts with one shebang line and the version, and its checksum file matches", () => {
    const text = readFileSync(file, "utf8");
    expect(text.match(/^#!.*$/gm)).toEqual(["#!/usr/bin/env node"]);
    expect(text.split("\n")[1]).toContain(`QSafe ${pkg.version}`);
    const sums = readFileSync(join(ROOT, "release", "SHA256SUMS"), "utf8");
    const sha = (f: string) => execFileSync("sha256sum", [f], { encoding: "utf8" }).split(" ")[0];
    expect(sums).toBe(RELEASE_FILES.map((f) => `${sha(f === "qsafe.mjs" ? file : join(ROOT, "release", f))}  ${f}\n`).join(""));
    expect(run("--version").stdout.trim()).toBe(`QSafe ${pkg.version}`);
  });

  it("ships the license, and the license of every package bundled into it", () => {
    expect(readFileSync(join(ROOT, "release", "LICENSE"), "utf8")).toBe(readFileSync(join(REPO, "LICENSE"), "utf8"));
    expect(readFileSync(join(ROOT, "release", "NOTICE"), "utf8")).toBe(readFileSync(join(REPO, "NOTICE"), "utf8"));
    expect(readFileSync(file, "utf8").split("\n")[2]).toMatch(/Apache License 2\.0.*THIRD_PARTY_NOTICES\.txt/);
    const notices = readFileSync(join(ROOT, "release", "THIRD_PARTY_NOTICES.txt"), "utf8");
    const listed = [...notices.matchAll(/^(\S+) \d\S* \(([^)]+)\)$/gm)].map((m) => [m[1], m[2]]);
    // Every bundled package is named in the bundle's own module comments; each one must be listed with its license.
    const bundled = new Set([...readFileSync(file, "utf8").matchAll(/^\/\/ (?:\.\.\/)*node_modules\/((?:@[^/]+\/)?[^/]+)\//gm)].map((m) => m[1]));
    expect(bundled.size).toBeGreaterThan(0);
    expect(listed.map(([n]) => n).sort()).toEqual([...bundled].sort());
    for (const [, license] of listed) expect(["Apache-2.0", "MIT", "BSD-2-Clause", "BSD-3-Clause", "ISC", "Unlicense", "0BSD"]).toContain(license);
  });

  it("finds exactly what the source finds", () => {
    const out = join(dir, "report");
    const r = run("scan", FX, "--no-git", "--quiet", "--format", "json", "--out", out);
    expect(r.status, r.stderr).toBe(0);
    const bundled = JSON.parse(readFileSync(join(out, "findings.json"), "utf8")).findings;
    expect(bundled).toEqual(scan(FX).findings);
  }, 60_000);

  it("reads PDF contracts without printing pdf.js rendering warnings", () => {
    const r = run("scan", join(ROOT, "fixtures", "contracts"), "--no-git", "--quiet", "--format", "json", "--contracts", join(ROOT, "fixtures", "contracts"), "--out", join(dir, "contracts"));
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout + r.stderr).not.toMatch(/napi-rs|polyfill/);
    const files = new Set(JSON.parse(readFileSync(join(dir, "contracts", "findings.json"), "utf8")).findings.map((f: { file: string }) => f.file));
    expect([...files].some((f) => String(f).endsWith(".pdf"))).toBe(true);
  }, 60_000);

  it("carries the labelled AI-evaluation set", () => {
    const r = run("eval-ai", "--dry-run", "--out", join(dir, "ev"));
    expect(r.status, r.stderr).toBe(0);
    expect(JSON.parse(readFileSync(join(dir, "ev", "ai-eval-requests.json"), "utf8")).requests.length).toBeGreaterThan(0);
  });
});

describe("pilot examples", () => {
  it("the sample targets file parses, with owners", () => {
    const f = parseTargetsFile(readFileSync(join(ROOT, "examples", "servers.txt"), "utf8"));
    expect(f.errors).toEqual([]);
    expect(f.targets.map((t) => `${t.kind}:${t.port}:${t.owner ?? ""}`)).toEqual(["tls:443:@platform-team", "tls:8443:Web Team", "tls:636:Identity Team", "tls:993:", "ssh:22:@infra", "tls:443:@payments"]);
  });
});

describe("container image", () => {
  const dockerfile = readFileSync(join(ROOT, "Dockerfile"), "utf8");
  it("pins its base image, adds only the release files, and doesn't run as root", () => {
    expect(dockerfile).toMatch(/^FROM node:22-slim@sha256:[0-9a-f]{64}$/m);
    expect(dockerfile.match(/^(COPY|ADD) .*/gm)).toEqual([`COPY ${RELEASE_FILES.map((f) => `release/${f}`).join(" ")} /opt/qsafe/`]);
    expect(dockerfile).toMatch(/org\.opencontainers\.image\.licenses="Apache-2\.0"/);
    expect(dockerfile).toMatch(/^USER node$/m);
    expect(dockerfile).toMatch(/^ENTRYPOINT \["node", "\/opt\/qsafe\/qsafe\.mjs"\]$/m);
    expect(readFileSync(join(ROOT, ".dockerignore"), "utf8")).toBe(`*\n${RELEASE_FILES.map((f) => `!release/${f}\n`).join("")}`);
  });
});
