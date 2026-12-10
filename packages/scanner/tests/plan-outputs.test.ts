import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cisoFacts, cisoHtml, cisoMarkdown } from "../src/output/ciso.js";
import { csvCell, planCsv, planHtml, planMarkdown } from "../src/output/plan-formats.js";
import { OwnerResolver } from "../src/owners.js";
import { buildPlan } from "../src/plan.js";
import { scan, scanText } from "../src/scan.js";
import { SECTORS } from "../src/sectors.js";
import type { ScanResult } from "../src/types.js";

const FX = new URL("../fixtures/acme-bank", import.meta.url).pathname;
const PLANTED: string[] = JSON.parse(readFileSync(new URL("../fixtures/acme-bank.expected.json", import.meta.url), "utf8")).plantedSecrets;
const NOW = new Date("2026-12-10T00:00:00Z");
const result = scan(FX, { now: NOW });
const owners = new OwnerResolver(FX, { git: false });
const plan = (sector = SECTORS.bank, r: ScanResult = result) => buildPlan({ result: r, sector, owners: (f) => owners.resolve(f.file, f.line), now: NOW });

describe("migration plan", () => {
  const p = plan();

  it("puts exposed secrets and broken crypto first, in Wave 0, and numbers items in order", () => {
    expect(p.items[0].risk).toBe("secret-exposed");
    expect(p.items.map((i) => i.id)).toEqual(p.items.map((_, n) => `Q-${String(n + 1).padStart(3, "0")}`));
    for (let n = 1; n < p.items.length; n++) expect(p.items[n - 1].score).toBeGreaterThanOrEqual(p.items[n].score);
    for (const i of p.items.filter((x) => x.risk === "secret-exposed" || x.risk === "classically-weak")) expect(i.wave).toBe(0);
    for (const i of p.items.filter((x) => x.wave === 1)) expect(i.risk).toBe("quantum-vulnerable");
  });

  it("assigns owners from the fixture's CODEOWNERS with evidence, and counts the unowned", () => {
    const vpn = p.items.find((i) => i.file === "infra/vpn/ipsec.conf")!;
    expect(vpn.owner).toMatchObject({ owner: "@acme-bank-demo/network", source: "codeowners" });
    expect(p.summary.unowned).toBe(p.items.filter((i) => i.risk !== "quantum-safe" && i.risk !== "info" && !i.owner.owner).length);
    expect(p.summary.unowned).toBeGreaterThan(0); // reporting/, certs/ and deploy/ are deliberately uncovered
  });

  it("links each item to the sector references that apply", () => {
    const fed = plan(SECTORS.federal);
    const kex = fed.items.find((i) => i.wave === 1)!;
    expect(kex.refIds).toContain("eo-14412-kem");
    expect(kex.deadline).toMatchObject({ date: "2030-12-31", refId: "eo-14412-kem" });
  });
});

describe("report files", () => {
  const p = plan();
  const all = { csv: planCsv(p), md: planMarkdown(p), html: planHtml(p), cisoMd: cisoMarkdown(p), cisoHtml: cisoHtml(p), json: JSON.stringify(p) };

  it("contain no planted secret anywhere", () => {
    for (const [name, body] of Object.entries(all)) for (const s of PLANTED) expect(body, `${name} leaks ${s}`).not.toContain(s);
  });

  it("CSV: one row per item, RFC 4180 quoting, and formula injection neutralised", () => {
    expect(all.csv.trimEnd().split("\r\n")[0]).toMatch(/^id,priority,score,wave,risk,/);
    expect(csvCell('a,"b"')).toBe('"a,""b"""');
    expect(csvCell("=HYPERLINK(\"http://evil\")")).toBe('"\'=HYPERLINK(""http://evil"")"');
    expect(csvCell("+1")).toBe("'+1");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    const rows = all.csv.match(/^Q-\d{3},/gm)!;
    expect(rows.length).toBe(p.items.length);
  });

  it("HTML: self-contained, nothing loaded from the network, and file content is escaped", () => {
    for (const h of [all.html, all.cisoHtml]) {
      expect(h).not.toMatch(/<script|<link |src="http|@import|url\(/i);
      expect(h).toMatch(/prefers-color-scheme:dark/);
    }
    const evil = "app/x.py";
    const text = 'from Crypto.Cipher import DES\nk = DES.new(key, DES.MODE_ECB)  # <script>alert(1)</script>\n';
    const r: ScanResult = { ...result, findings: scanText(evil, Buffer.from(text), text) };
    const html = planHtml(plan(SECTORS.generic, r));
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });

  it("Markdown and HTML label unverified references", () => {
    expect(all.md).toMatch(/\*\*UNVERIFIED\*\* · \[PCI DSS v4\.0\.1, Req\. 12\.3\.3\]/);
    expect(all.html).toMatch(/class="unverified">UNVERIFIED/);
  });

  it("CISO summary: headline, top 5, next 90 days, deadlines and honest caveats", () => {
    const f = cisoFacts(p);
    expect(f.headline).toMatch(/^\d+ issues are a risk today/);
    expect(f.next90[1]).toMatch(/^Retire \d+ broken or weak uses \((TLS 1\.0|SHA-1|RSA-1024|MD5|TLS|SSH|IKE|AES-ECB)/);
    expect(f.top).toHaveLength(5);
    expect(f.next90[0]).toMatch(/Rotate and remove \d+ exposed secrets/);
    expect(f.caveats.join(" ")).toMatch(/could not be verified at the source and are marked unverified; none of them raises a score/);
    expect(f.caveats.join(" ")).toMatch(/No AI was used/);
    expect(all.cisoMd.split("\n").length).toBeLessThan(45); // one page
  });
});
