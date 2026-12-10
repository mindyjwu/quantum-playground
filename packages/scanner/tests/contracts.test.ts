import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateRawSync } from "node:zlib";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { buildRequest, eligibleForAi, groupForAi } from "../src/ai/analyze.js";
import { main } from "../src/cli.js";
import { contractOwner, scanContracts, type ContractScan } from "../src/contracts/index.js";
import { extractContract, readZip, type ContractDoc } from "../src/contracts/extract.js";
import { contractContext, mentions, scanContract } from "../src/contracts/rules.js";
import { evaluate, type Expected } from "../src/eval.js";
import { toCbom } from "../src/output/cbom.js";
import type { Plan } from "../src/plan.js";

const FX = join(import.meta.dirname, "..", "fixtures");
const CDIR = join(FX, "contracts");
const tmp = () => mkdtempSync(join(tmpdir(), "qsafe-contracts-"));
const doc = (...paragraphs: string[]): ContractDoc => ({ file: "t.txt", format: "text", pages: [{ page: 1, paragraphs }], meta: {}, warnings: [] });
const rules = (...ps: string[]) => scanContract(doc(...ps)).map((f) => `${f.ruleId}${f.algorithm ? `:${f.algorithm.name}` : ""}`);

let cs: ContractScan;
beforeAll(async () => { cs = await scanContracts(CDIR, { prefix: "" }); });

describe("contract text extraction", () => {
  it("reads DOCX paragraphs and document properties", async () => {
    const d = await extractContract("b.docx", join(CDIR, "bluefin-payments-msa.docx"));
    expect(d.warnings).toEqual([]);
    expect(d.meta.author).toBe("Acme Bank Legal (demo)");
    const ps = d.pages[0].paragraphs;
    expect(ps).toContain("5.3 Cardholder data at rest shall be encrypted with AES-256.");
    expect(ps.filter((p) => /^5\.\d/.test(p))).toHaveLength(6);
  });

  it("reads text PDFs from two different producers into numbered paragraphs", async () => {
    for (const f of ["cirrus-hosting-dpa.pdf", "harbor-file-exchange-2018.pdf"]) {
      const d = await extractContract(f, join(CDIR, f));
      expect(d.warnings).toEqual([]);
      const clauses = d.pages[0].paragraphs.filter((p) => /^\d+\.\d+ /.test(p));
      expect(clauses.length).toBeGreaterThanOrEqual(4);
      for (const c of clauses) expect(c).toMatch(/\.$/); // whole sentences, not lines cut mid-way
    }
  });

  it("says a scanned PDF was not analysed instead of guessing", async () => {
    const d = await extractContract("s.pdf", join(CDIR, "scanned-addendum.pdf"));
    expect(d.warnings.join()).toMatch(/No text layer.*OCR is not supported/);
    expect(cs.warnings.map((w) => w.file)).toEqual(["scanned-addendum.pdf"]);
    expect(cs.findings.some((f) => f.file === "scanned-addendum.pdf")).toBe(false);
  });

  it("turns unreadable or hostile files into warnings, not crashes", async () => {
    const dir = tmp();
    writeFileSync(join(dir, "fake.docx"), "this is not a zip");
    writeFileSync(join(dir, "fake.pdf"), "%PDF-1.7 garbage");
    for (const f of ["fake.docx", "fake.pdf"]) {
      const d = await extractContract(f, join(dir, f));
      expect(d.pages).toEqual([]);
      expect(d.warnings[0]).toMatch(/^Could not read/);
    }
  });

  it("refuses a ZIP entry that inflates far beyond its compressed size (zip bomb)", () => {
    const data = deflateRawSync(Buffer.alloc(5 * 1024 * 1024)); // 5 MB of zeros, ~5 KB compressed
    const name = Buffer.from("word/document.xml");
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(data.length, 18); local.writeUInt32LE(5 * 1024 * 1024, 22); local.writeUInt16LE(name.length, 26);
    const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(8, 10);
    cd.writeUInt32LE(data.length, 20); cd.writeUInt32LE(5 * 1024 * 1024, 24); cd.writeUInt16LE(name.length, 28); cd.writeUInt32LE(0, 42);
    const cdOff = 30 + name.length + data.length;
    const eocd = Buffer.alloc(22); eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(1, 8); eocd.writeUInt16LE(1, 10);
    eocd.writeUInt32LE(46 + name.length, 12); eocd.writeUInt32LE(cdOff, 16);
    const zip = Buffer.concat([local, name, data, cd, name, eocd]);
    expect(() => readZip(zip, () => true)).toThrow(/suspiciously large/);
  });
});

describe("contract rules on the synthetic contracts", () => {
  it("matches the hand-labelled list exactly (precision and recall 100% on the fixture)", () => {
    const exp = JSON.parse(readFileSync(join(FX, "contracts.expected.json"), "utf8")) as { expected: Expected[] };
    const r = evaluate(cs.findings, exp.expected, { groupBy: (id) => id });
    expect(r.falsePositives.map((f) => `${f.file}:${f.line} ${f.ruleId}`)).toEqual([]);
    expect(r.misses).toEqual([]);
    expect(r.riskMismatches).toEqual([]);
  });

  it("reads parties, dates and contacts", () => {
    const b = cs.docs.get("bluefin-payments-msa.docx")!.context;
    expect(b).toMatchObject({ counterparty: "Bluefin Payments Ltd. (fictional)", effective: "2025-01-15", end: "2032-01-15", autoRenews: true });
    expect(b.ourContact).toMatchObject({ name: "Jordan Blake", clause: "14.1" });
    expect(cs.docs.get("keystone-hsm-support.docx")!.context.end).toBe("2034-12-31");
    expect(cs.docs.get("cirrus-hosting-dpa.pdf")!.context.end).toBe("2029-03-01");
  });

  it("names our own contact as owner, with evidence, and never the other party", () => {
    const o = contractOwner(cs, "keystone-hsm-support.docx");
    expect(o).toMatchObject({ owner: "Riley Chen", source: "metadata", confidence: "medium" });
    expect(o.evidence[0].detail).toMatch(/clause 11\.1.*Attention: Riley Chen/);
    const c = contractOwner(cs, "cirrus-hosting-dpa.pdf"); // only the provider's DPO and the provider's own metadata
    expect(c.owner).toBeNull();
    expect(c.evidence.map((e) => e.detail).join()).toMatch(/not an owner/);
  });

  it("quotes the clause, page and counterparty on every finding", () => {
    for (const f of cs.findings) {
      expect(f.detector).toBe("contract");
      expect(f.contract?.page).toBe(1);
      expect(f.contract?.clause).toMatch(/^\d+\.\d+$/);
      expect(f.snippet.length).toBeLessThanOrEqual(300);
    }
  });
});

// Held-out sentences: written separately from the fixtures to probe the rules, not tuned on the fixture text.
describe("contract rules on held-out sentences", () => {
  it("does not treat prohibitions as requirements", () => {
    expect(rules("7.1 Neither party shall use RC4 or MD5.")).toEqual([]);
    expect(rules("7.2 The Supplier must not use SHA-1 for signatures.")).toEqual([]);
    expect(rules("7.3 Use of TLS 1.0 and TLS 1.1 is prohibited.")).toEqual([]);
    expect(rules("7.4 The Vendor will no longer accept 3DES after the Effective Date.")).toEqual([]);
  });

  it("finds requirements in different wordings", () => {
    expect(rules("2.1 The Supplier must use 1024-bit RSA keys for file encryption.")).toContain("contract.algorithm-mandate:RSA-1024");
    expect(rules("2.2 Both endpoints shall support TLS 1.0 for legacy clients.")).toContain("contract.algorithm-mandate:TLS 1.0");
    expect(rules("2.3 Tokens shall be signed with ECDSA using P-256.")).toContain("contract.algorithm-mandate:ECDSA");
    expect(rules("2.4 The Processor agrees to encrypt backups using Triple-DES.")).toContain("contract.algorithm-mandate:3DES");
  });

  it("handles a requirement and a prohibition in the same clause", () => {
    expect(rules("3.1 Files shall be signed with RSA-3072. MD5 shall not be used.")).toEqual(["contract.algorithm-mandate:RSA-3072 signature", "contract.no-crypto-agility"]);
  });

  it("does not flag strong or symmetric-only clauses", () => {
    expect(rules("4.1 Data shall be encrypted with AES-256-GCM and hashed with SHA-384.")).toEqual([]);
    expect(rules("4.2 Master keys shall be rotated every ten (10) years.", "4.3 Payloads shall be signed with RSA-2048.")).not.toContain("contract.long-key-lifetime");
    expect(rules("4.4 TLS 1.2 or higher shall be used.")).toEqual([]);
  });

  it("counts a short key lifetime as fine and a long one as a gap", () => {
    expect(rules("5.1 Payloads shall be signed with RSA-2048.", "5.2 Signing certificates shall have a validity period of one (1) year.")).not.toContain("contract.long-key-lifetime");
    expect(rules("5.1 Payloads shall be signed with RSA-2048.", "5.2 Signing certificates are valid for three (3) years.")).toContain("contract.long-key-lifetime");
  });

  it("treats any post-quantum or agility language as an agility clause", () => {
    expect(rules("6.1 Payloads shall be signed with RSA-2048.", "6.2 The parties shall transition to post-quantum algorithms when NIST standards allow.")).not.toContain("contract.no-crypto-agility");
  });

  it("does not double count names inside longer names", () => {
    expect(mentions("diffie-hellman-group1-sha1").map((m) => m.algo.name)).toEqual(["DH-1024"]);
    expect(mentions("X25519MLKEM768").map((m) => m.algo.name)).toEqual(["X25519MLKEM768"]);
  });

  it("works out end dates from a term in years and from 'through'", () => {
    expect(contractContext(doc("1.1 This Agreement is effective from May 2, 2026 and continues for a term of 2 years.")).end).toBe("2028-05-02");
    expect(contractContext(doc("1.1 This Agreement commences on March 3, 2027 and remains in force through June 30, 2033.")).end).toBe("2033-06-30");
  });
});

describe("contracts in reports", () => {
  it("never sends contract text to an AI provider", () => {
    expect(cs.findings.length).toBeGreaterThan(0);
    expect(cs.findings.filter(eligibleForAi)).toEqual([]);
    const { items } = groupForAi(cs.findings, 500);
    expect(items).toEqual([]);
    expect(JSON.stringify(buildRequest(items))).not.toMatch(/Bluefin|Keystone|Harbor|Cirrus|Jordan Blake/);
  });

  it("keeps contract clauses out of the CBOM", () => {
    const cbom = toCbom({ tool: { name: "t", version: "0" }, root: "r", startedAt: new Date(0).toISOString(), filesScanned: 0, filesSkipped: 0, findings: cs.findings });
    expect(JSON.stringify(cbom)).not.toMatch(/contract\./);
  });

  it("CLI --contracts adds a contracts wave, named owners and a not-analysed note", async () => {
    const out = tmp();
    const spy = [vi.spyOn(console, "log").mockImplementation(() => {}), vi.spyOn(console, "error").mockImplementation(() => {})];
    try {
      expect(await main(["scan", join(FX, "acme-bank"), "--contracts", CDIR, "--out", out, "--quiet", "--no-git", "--sector", "bank"])).toBe(0);
      expect(await main(["scan", join(FX, "acme-bank"), "--contracts", "/does/not/exist", "--out", out])).toBe(2);
    } finally { spy.forEach((s) => s.mockRestore()); }
    const plan = JSON.parse(readFileSync(join(out, "plan.json"), "utf8")) as Plan;
    const items = plan.items.filter((i) => i.detector === "contract");
    expect(items.length).toBe(19);
    expect(items.filter((i) => i.risk !== "quantum-safe" && i.risk !== "hybrid").every((i) => i.wave === 4)).toBe(true);
    expect(items.find((i) => i.file === "contracts/bluefin-payments-msa.docx")?.owner.owner).toBe("Jordan Blake");
    expect(plan.contracts).toEqual({ scanned: 5, withFindings: 3 }); // Cirrus only has a hybrid PQC commitment: good news, not work
    expect(plan.warnings[0].file).toBe("contracts/scanned-addendum.pdf");
    expect(items.find((i) => i.ruleId === "contract.fips-186-4")?.refIds).toContain("nist-fips-186-4");
    const md = readFileSync(join(out, "migration-plan.md"), "utf8");
    expect(md).toMatch(/## Wave 4: contracts/);
    expect(md).toMatch(/Not analysed/);
    const ciso = readFileSync(join(out, "ciso-summary.md"), "utf8");
    expect(ciso).toMatch(/17 contract clauses in 3 agreements to Legal/);
    expect(ciso).toMatch(/not legal advice/);
    const cbom = readFileSync(join(out, "cbom.cdx.json"), "utf8");
    expect(cbom).not.toMatch(/contract\./);
  });
});
