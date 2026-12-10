import { rmSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { codeownersPattern, matchCodeowners, OwnerResolver, parseCodeowners } from "../src/owners.js";
import { replayHistory } from "./helpers/history.js";

const FX = new URL("../fixtures/acme-bank", import.meta.url).pathname;

describe("CODEOWNERS patterns (GitHub semantics)", () => {
  const cases: [string, string, boolean][] = [
    ["*", "a/b/c.py", true],
    ["*.tf", "infra/terraform/kms.tf", true],
    ["*.tf", "infra/terraform/kms.tfvars", false],
    ["/infra/", "infra/nginx/nginx.conf", true],
    ["/infra/", "other/infra/x", false],
    // GitHub: "apps/" matches an apps directory anywhere in the repository (a trailing slash does not anchor).
    ["infra/", "other/infra/x", true],
    ["apps/", "apps/web/x.ts", true],
    ["docs/*", "docs/a.md", true],
    ["docs/*", "docs/sub/a.md", false],
    ["**/logs", "deep/down/logs/x.log", true],
    ["/build/logs/", "build/logs/a/b.log", true],
    ["k8s", "deploy/k8s/x.yaml", true],
    ["README.md", "sub/README.md", true],
    ["/README.md", "sub/README.md", false],
  ];
  it.each(cases)("%s matches %s → %s", (pattern, path, want) => {
    expect(codeownersPattern(pattern).test(path)).toBe(want);
  });

  it("ignores comments and lets the last matching rule win", () => {
    const rules = parseCodeowners("# owners\n/infra/ @sre  # inline comment\n/infra/vpn/ @network\n/infra/vpn/legacy.conf\n");
    expect(matchCodeowners(rules, "infra/nginx/nginx.conf")?.owners).toEqual(["@sre"]);
    expect(matchCodeowners(rules, "infra/vpn/wg0.conf")?.owners).toEqual(["@network"]);
    // A rule with no owners makes the path explicitly unowned.
    expect(matchCodeowners(rules, "infra/vpn/legacy.conf")?.owners).toEqual([]);
  });
});

describe("owner assignment on the replayed demo history", () => {
  let repo = "";
  beforeAll(() => { repo = replayHistory(); });
  afterAll(() => { if (repo) rmSync(repo, { recursive: true, force: true }); });

  it("prefers CODEOWNERS and still shows who last touched the line", () => {
    const r = new OwnerResolver(repo);
    expect(r.hasGit).toBe(true);
    const a = r.resolve("services/payments/app.py", 3);
    expect(a).toMatchObject({ owner: "@acme-bank-demo/payments", source: "codeowners", confidence: "high" });
    expect(a.evidence.map((e) => e.source)).toEqual(["codeowners", "git-blame", "git-log"]);
    expect(a.evidence[0].detail).toMatch(/\.github\/CODEOWNERS line \d+: "\/services\/payments\/"/);
    expect(a.evidence[1].owner).toBe("Sam Rivera <sam.rivera@acme-bank.example>");
  });

  it("uses git blame at line level: the TLS 1.0 line was added later by someone else", () => {
    const r = new OwnerResolver(repo);
    const tls = r.resolve("infra/nginx/nginx.conf", 6).evidence.find((e) => e.source === "git-blame")!;
    const other = r.resolve("infra/nginx/nginx.conf", 5).evidence.find((e) => e.source === "git-blame")!;
    expect(tls.owner).toMatch(/^Lee Park/);
    expect(tls.detail).toMatch(/2022-08-21 \("Re-enable TLS 1\.0\/1\.1 for the legacy batch partner"\)/);
    expect(other.owner).toMatch(/^Dana Okafor/);
  });

  it("falls back to git when no CODEOWNERS rule covers the path", () => {
    const r = new OwnerResolver(repo);
    const a = r.resolve("reporting/Crypto.cs", 5);
    expect(a).toMatchObject({ owner: "Priya Nair <priya.nair@acme-bank.example>", source: "git-blame", confidence: "medium" });
  });

  it("with git disabled, only CODEOWNERS is used and uncovered paths have no owner", () => {
    const r = new OwnerResolver(join(FX), { git: false });
    expect(r.resolve("infra/vpn/wg0.conf", 1)).toMatchObject({ owner: "@acme-bank-demo/network", source: "codeowners" });
    expect(r.resolve("infra/terraform/kms.tf", 1).owner).toBe("@acme-bank-demo/cloud");
    expect(r.resolve("reporting/Crypto.cs", 1)).toEqual({ owner: null, source: "none", confidence: "low", evidence: [] });
  });
});
