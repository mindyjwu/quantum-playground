// Certificate lifetime planner: "reissue by" dates, public TLS lifetime limits (CA/B Forum BR §6.3.2), and the
// reports and calendar file built from them.
import { describe, expect, it } from "vitest";
import { A } from "../src/catalog.js";
import { CABF_BR_REF, PUBLIC_TLS_MAX_DAYS, certSummary, planCertificates, publicMaxDays, validityDays } from "../src/certs.js";
import { certificatesCsv, certificatesHtml, certificatesIcs, certificatesMarkdown } from "../src/output/certs-formats.js";
import { cisoMarkdown } from "../src/output/ciso.js";
import { buildPlan } from "../src/plan.js";
import { scan } from "../src/scan.js";
import { sectorProfile } from "../src/sectors.js";
import type { CertInfo, Finding } from "../src/types.js";
import { join } from "node:path";

const FX = join(import.meta.dirname, "..", "fixtures", "acme-bank");
const NOW = new Date("2026-12-10T12:00:00Z");
const DEADLINE = { date: "2030-12-31", label: "NIST deprecates quantum-vulnerable signatures", refId: "nist-ir-8547-sig" };
const NO_OWNER = () => ({ owner: null, source: "none" as const, confidence: "low" as const, evidence: [] });

let serial = 0;
/** A certificate finding: RSA-2048 by default, issued by a public-looking CA (not self-signed). */
function cert(over: Partial<CertInfo> & { file?: string; weak?: boolean; qv?: boolean } = {}): Finding {
  const { file = "certs/x.pem", weak = false, qv = true, ...c } = over;
  const info: CertInfo = {
    subject: "CN=www.example.com", issuer: "C=US, O=Example CA, CN=Example TLS CA", serial: String(++serial).padStart(4, "0"),
    notBefore: "2026-06-01T00:00:00.000Z", notAfter: "2026-12-17T23:59:59.000Z",
    signatureAlgorithm: A.rsa(undefined, "signature"), publicKey: A.rsa(2048), selfSigned: false, ...c,
  };
  return {
    id: `f${serial}`, ruleId: "x509.certificate", detector: "x509", file, line: 1, snippet: "", asset: "certificate", cert: info,
    quantumVulnerable: qv, classicallyWeak: weak, risk: weak ? "classically-weak" : qv ? "quantum-vulnerable" : "quantum-safe", confidence: "high", message: "",
  } as Finding;
}

describe("public TLS certificate lifetimes (BR §6.3.2)", () => {
  it("steps down on the dates in the Baseline Requirements", () => {
    expect([["2026-03-14", 398], ["2026-03-15", 200], ["2027-03-14", 200], ["2027-03-15", 100], ["2029-03-14", 100], ["2029-03-15", 47], ["2035-01-01", 47]]
      .map(([d]) => [d, publicMaxDays(new Date(`${d}T12:00:00Z`))])).toEqual([["2026-03-14", 398], ["2026-03-15", 200], ["2027-03-14", 200], ["2027-03-15", 100], ["2029-03-14", 100], ["2029-03-15", 47], ["2035-01-01", 47]]);
    expect(PUBLIC_TLS_MAX_DAYS.map((s) => s.days)).toEqual([398, 200, 100, 47]);
  });

  it("counts a validity period as the BR does: inclusive, any part of a day is a day", () => {
    expect(validityDays({ notBefore: "2027-04-01T00:00:00Z", notAfter: "2027-07-09T23:59:59Z" })).toBe(100);
    expect(validityDays({ notBefore: "2027-04-01T00:00:00Z", notAfter: "2027-07-10T00:00:00Z" })).toBe(101);
  });

  it("cites a verified source with its own words", () => {
    expect(CABF_BR_REF).toMatchObject({ status: "verified", url: expect.stringMatching(/^https:\/\/github\.com\/cabforum\/servercert\//) });
    expect(CABF_BR_REF.quote).toMatch(/on or after 2027-03-15 and before 2029-03-15 .* MUST NOT have a Validity Period greater than 100 days/);
  });
});

describe("reissue-by dates", () => {
  it("plans the demo bank's certificates, one row per certificate wherever it was found", () => {
    const r = scan(FX);
    const plan = buildPlan({ result: r, sector: sectorProfile("bank"), owners: NO_OWNER, now: NOW });
    const cs = plan.certificates!;
    expect(cs.map((c) => [c.id, c.commonName, c.reissueBy, c.due, c.trust, c.locations.length])).toEqual([
      ["C-001", "legacy-batch.acme-bank.example", "2026-12-10", "now", "private", 1],
      ["C-002", "mobile.acme-bank.example", "2027-12-11", "later", "private", 3],
      ["C-003", "api.acme-bank.example", "2030-12-31", "later", "private", 2],
    ]);
    expect(cs[0].reasons[0].why).toMatch(/^Weak today \(RSA-1024/);
    expect(cs[0].replacement).toMatch(/^Reissue now/);
    expect(cs[2].reasons[0]).toMatchObject({ date: "2030-12-31", refId: "nist-ir-8547-sig", why: expect.stringMatching(/Valid until 2037-11-21.*ML-DSA/) });
    expect(cs.every((c) => c.locations.every((l) => /^Q-\d{3}$/.test(l.itemId!)))).toBe(true);
    expect(cs.every((c) => !c.nextPublic)).toBe(true); // all self-signed: private CAs set their own limits
    expect(plan.summary.certificates).toEqual({ total: 3, now: 1, within90: 0, pastDeadline: 1, deadline: "2030-12-31" });
    expect(plan.refs.at(-1)).toBe(CABF_BR_REF);
  });

  it("puts expired certificates at today, and buckets the next 90 days", () => {
    const [expired, soon, later] = planCertificates([
      cert({ notAfter: "2026-11-30T00:00:00.000Z" }),
      cert({ notAfter: "2027-03-01T00:00:00.000Z" }),
      cert({ notAfter: "2027-06-01T00:00:00.000Z", qv: false }),
    ], NOW, DEADLINE);
    expect(expired).toMatchObject({ reissueBy: "2026-12-10", due: "now", daysLeft: -11, reasons: [{ why: "Expired on 2026-11-30." }] });
    expect(soon).toMatchObject({ reissueBy: "2027-01-30", due: "90-days" });
    expect(later).toMatchObject({ reissueBy: "2027-05-02", due: "later", replacement: "Renew as usual" });
  });

  it("renews short-lived certificates a third of their life early, at most 30 days", () => {
    const [c] = planCertificates([cert({ notBefore: "2026-12-01T00:00:00Z", notAfter: "2027-01-16T23:59:59Z" })], NOW, DEADLINE);
    expect(c.lifetimeDays).toBe(47);
    expect(c.reasons[0].why).toBe("Renew 16 days before it expires on 2027-01-16.");
    expect(c.reissueBy).toBe("2026-12-31");
  });

  it("tells publicly trusted certificates how short the next one must be", () => {
    const [now, in2027, in2029] = planCertificates([
      cert({ trusted: true, notAfter: "2026-12-30T00:00:00Z" }),
      cert({ trusted: true, notBefore: "2026-10-01T00:00:00Z", notAfter: "2027-04-19T00:00:00Z" }),
      cert({ trusted: true, notBefore: "2029-01-01T00:00:00Z", notAfter: "2029-04-30T00:00:00Z" }),
    ], NOW, DEADLINE);
    expect(now).toMatchObject({ trust: "public", nextPublic: { maxDays: 200, renewalsPerYear: 2, from: "2026-12-10" } });
    expect(in2027).toMatchObject({ reissueBy: "2027-03-20", nextPublic: { maxDays: 100, renewalsPerYear: 4, from: "2027-03-20" } });
    expect(in2029).toMatchObject({ nextPublic: { maxDays: 47, renewalsPerYear: 8 } });
  });

  it("knows what it can't know about trust", () => {
    const [unknown, untrusted] = planCertificates([cert({ notAfter: "2027-02-01T00:00:00Z" }), cert({ trusted: false, notAfter: "2027-06-01T00:00:00Z" })], NOW, DEADLINE);
    expect(unknown).toMatchObject({ trust: "unknown", trustBasis: expect.stringMatching(/can't be told/), nextPublic: { maxDays: 200 } });
    expect(untrusted).toMatchObject({ trust: "private", trustBasis: expect.stringMatching(/did not verify/) });
    expect(untrusted.nextPublic).toBeUndefined();
    const md = certificatesMarkdown(fakePlan([unknown])).join("\n");
    expect(md).toMatch(/If publicly trusted: next one at most 200 days, so at least 2 renewals a year/);
  });

  it("counts certificates that outlive the post-quantum deadline", () => {
    const cs = planCertificates([cert({ notAfter: "2032-01-01T00:00:00Z" }), cert({ notAfter: "2032-01-01T00:00:00Z", qv: false }), cert({ notAfter: "2030-06-01T00:00:00Z" })], NOW, DEADLINE);
    expect(certSummary(cs, DEADLINE.date)).toMatchObject({ total: 3, pastDeadline: 1 });
    expect(cs.find((c) => c.quantumVulnerable && c.notAfter.startsWith("2032"))!.reissueBy).toBe("2030-12-31");
  });
});

/** A plan holding just these certificates, for the writers. */
function fakePlan(certificates: ReturnType<typeof planCertificates>) {
  const plan = buildPlan({ result: { tool: { name: "QSafe", version: "0" }, root: "demo", startedAt: NOW.toISOString(), filesScanned: 0, filesSkipped: 0, findings: [] }, sector: sectorProfile(), owners: NO_OWNER, now: NOW });
  return { ...plan, certificates, summary: { ...plan.summary, certificates: certSummary(certificates, "2030-12-31") } };
}

describe("certificate reports", () => {
  const nasty = planCertificates([cert({ subject: "O=Evil\r\nATTENDEE:mailto:x@example.com, CN==HYPERLINK(\"http://x\");<script>alert(1)</script>\\é😀", trusted: true, notAfter: "2027-01-05T00:00:00Z" })], NOW, DEADLINE);

  it("writes a calendar that a strict reader accepts, and that text from a certificate can't break", () => {
    const ics = certificatesIcs(fakePlan(nasty));
    expect(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
    for (const line of ics.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    const unfolded = ics.replace(/\r\n /g, "").split("\r\n");
    expect(unfolded.filter((l) => /^ATTENDEE/.test(l))).toEqual([]);
    expect(unfolded.find((l) => l.startsWith("SUMMARY:Reissue"))).toBe("SUMMARY:Reissue certificate =HYPERLINK(\"http://x\")\\;<script>alert(1)</script>\\\\é😀 (C-001)");
    expect(unfolded.filter((l) => l === "BEGIN:VEVENT").length).toBe(1 + 2); // the certificate, and the 2027 and 2029 limit changes
    expect(unfolded).toContain("DTSTART;VALUE=DATE:20270315");
    // Folding never splits a character.
    expect(new TextDecoder("utf-8", { fatal: true }).decode(new TextEncoder().encode(ics.replace(/\r\n /g, "")))).toContain("😀");
  });

  it("leaves out the lifetime-change events when every certificate is private", () => {
    const ics = certificatesIcs(fakePlan(planCertificates([cert({ selfSigned: true })], NOW, DEADLINE)));
    expect(ics).not.toMatch(/at most 100 days/);
  });

  it("keeps certificate text inert in CSV and HTML", () => {
    const csv = certificatesCsv(fakePlan(nasty));
    expect(csv).toContain(`"'=HYPERLINK(""http://x"");<script>alert(1)</script>\\é😀"`);
    const html = certificatesHtml(fakePlan(nasty));
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("adds one line to the CISO summary", () => {
    const r = scan(FX);
    const plan = buildPlan({ result: r, sector: sectorProfile("bank"), owners: NO_OWNER, now: NOW });
    expect(cisoMarkdown(plan)).toMatch(/Schedule certificate work \(dates in certificates\.ics\): reissue 1 now; replace 1 that stays valid past 2030-12-31 with post-quantum certificates before then\./);
  });
});
