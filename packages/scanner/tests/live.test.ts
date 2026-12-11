// Live probes (qsafe probe): target parsing, the TLS and SSH wire formats, real local servers, findings and the CLI.
// Every server here is local: Node TLS servers with the fictional Acme Bank (demo) certificate, and a TCP server that
// replays bytes recorded from a real OpenSSH 9.6p1. Nothing on the internet is contacted.
import Ajv from "ajv";
import addFormats from "ajv-formats";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer as netServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSecureContext, createServer as tlsServer, type TlsOptions } from "node:tls";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { main } from "../src/cli.js";
import { liveFindings } from "../src/live/findings.js";
import { MAX_TARGETS, parseTarget, parseTargetsFile, probeAll, probeSsh, probeTls, targetUri, type Target, type TlsProbe } from "../src/live/probe.js";
import { clientHello, parseServerReply, parseSshReply } from "../src/live/wire.js";
import { buildPlan } from "../src/plan.js";
import { sectorProfile } from "../src/sectors.js";

const FX = join(import.meta.dirname, "..", "fixtures");
const SCHEMA = join(import.meta.dirname, "..", "schema");
const KEY = readFileSync(join(FX, "acme-bank", "certs", "api.acme-bank.example.key"));
const CERT = readFileSync(join(FX, "acme-bank", "certs", "api.acme-bank.example.pem"));
/** Recorded from a real OpenSSH_9.6p1 (Ubuntu) server: its version line and KEXINIT packet. */
const OPENSSH = readFileSync(join(FX, "live", "openssh-9.6p1.kexinit.bin"));
/** Recorded from a real OpenSSL 3.5 server configured with X25519MLKEM768: the ServerHello record. */
const HYBRID_HELLO = readFileSync(join(FX, "live", "openssl-3.5-x25519mlkem768.serverhello.bin"));

const HYBRID_OK = (() => { try { createSecureContext({ ecdhCurve: "X25519MLKEM768" }); return true; } catch { return false; } })();

const servers: Server[] = [];
afterAll(() => { for (const s of servers) s.close(); });
const listen = (s: Server) => new Promise<number>((res) => { servers.push(s); s.listen(0, "127.0.0.1", () => res((s.address() as { port: number }).port)); });
const tlsAt = (opts: TlsOptions) => listen(tlsServer({ key: KEY, cert: CERT, ...opts }, (c) => c.end()));
const t = (s: string, owner?: string) => { const r = parseTarget(s, owner); if ("error" in r) throw new Error(r.error); return r; };

describe("targets", () => {
  it("parses hosts, ports, schemes and IPv6", () => {
    expect(t("api.example.com")).toMatchObject({ kind: "tls", host: "api.example.com", port: 443 });
    expect(t("API.Example.com.:8443")).toMatchObject({ kind: "tls", host: "api.example.com", port: 8443 });
    expect(t("bastion.example.com:22")).toMatchObject({ kind: "ssh", port: 22 });
    expect(t("ssh://bastion.example.com")).toMatchObject({ kind: "ssh", port: 22 });
    expect(t("ssh://bastion.example.com:2222")).toMatchObject({ kind: "ssh", port: 2222 });
    expect(t("https://www.example.com/login?x=1")).toMatchObject({ kind: "tls", host: "www.example.com", port: 443 });
    expect(t("ldaps://dir.example.com")).toMatchObject({ port: 636 });
    expect(t("imaps://mail.example.com").port).toBe(993);
    expect(t("smtps://mail.example.com").port).toBe(465);
    expect(t("10.0.0.5:636")).toMatchObject({ kind: "tls", host: "10.0.0.5", port: 636 });
    expect(t("[2001:db8::1]:443")).toMatchObject({ host: "2001:db8::1", port: 443 });
    expect(t("db1-2.internal")).toMatchObject({ host: "db1-2.internal" });
    expect(targetUri(t("[2001:db8::1]"))).toBe("tls://[2001:db8::1]:443");
    expect(t("vpn.example.com", "@netops")).toMatchObject({ owner: "@netops" });
  });

  it("refuses ranges, wildcards, lists, CIDR blocks, bad ports and other schemes", () => {
    for (const bad of ["10.0.0.0/24", "*.example.com", "a.example.com,b.example.com", "10.0.0.1-20", "10.0.0.1-10.0.0.9", "host name", "example.com:0", "example.com:70000", "ftp://example.com", "-bad.example.com", "http://example.com"]) {
      expect(parseTarget(bad), bad).toHaveProperty("error");
    }
  });

  it("reads a targets file with owners and comments, and reports bad lines by number", () => {
    const f = parseTargetsFile("# edge\napi.example.com  @edge-team\n\nssh://bastion.example.com Platform Team # infra\n10.0.0.0/8\n");
    expect(f.targets.map((x) => [targetUri(x), x.owner])).toEqual([["tls://api.example.com:443", "@edge-team"], ["ssh://bastion.example.com:22", "Platform Team"]]);
    expect(f.errors).toEqual([expect.stringMatching(/^line 5: 10\.0\.0\.0\/8: ranges/)]);
  });
});

describe("TLS wire format", () => {
  it("builds a TLS 1.3 ClientHello that offers X25519MLKEM768 first, with SNI only for names", () => {
    const h = clientHello({ host: "api.example.com", mode: "tls13" });
    expect([...h.subarray(0, 3)]).toEqual([0x16, 0x03, 0x01]);
    expect(h.readUInt16BE(3)).toBe(h.length - 5);
    expect(h[5]).toBe(1); // ClientHello
    expect(h.includes(Buffer.from("api.example.com"))).toBe(true);
    // key_share: X25519MLKEM768 (0x11ec) with 1184 + 32 bytes, then x25519 (0x001d) with 32.
    const ks = h.indexOf(Buffer.from([0x11, 0xec, 0x04, 0xc0]));
    expect(ks).toBeGreaterThan(0);
    expect(h.indexOf(Buffer.from([0x00, 0x1d, 0x00, 0x20]), ks + 4 + 1216)).toBe(ks + 4 + 1216);
    // supported_versions lists 1.3 and 1.2.
    expect(h.includes(Buffer.from([0x00, 0x2b, 0x00, 0x05, 0x04, 0x03, 0x04, 0x03, 0x03]))).toBe(true);
    const ip = clientHello({ host: "10.0.0.5", mode: "tls13" });
    expect(ip.includes(Buffer.from("10.0.0.5"))).toBe(false);
  });

  it("builds legacy hellos at the requested version, without TLS 1.3 extensions", () => {
    for (const [mode, v] of [["TLSv1.2", 0x0303], ["TLSv1.1", 0x0302], ["TLSv1.0", 0x0301]] as const) {
      const h = clientHello({ host: "api.example.com", mode });
      expect(h.readUInt16BE(9)).toBe(v);
      expect(h.indexOf(Buffer.from([0x11, 0xec, 0x04, 0xc0]))).toBe(-1);
    }
  });

  it("parses a real hybrid ServerHello, also when it arrives in pieces", () => {
    expect(parseServerReply(HYBRID_HELLO)).toEqual({ kind: "hello", version: "TLSv1.3", cipher: "TLS_AES_256_GCM_SHA384", group: "X25519MLKEM768", helloRetry: false });
    expect(parseServerReply(HYBRID_HELLO.subarray(0, 3))).toEqual({ kind: "incomplete" });
    expect(parseServerReply(HYBRID_HELLO.subarray(0, 600))).toEqual({ kind: "incomplete" });
    // The same handshake message split across two records.
    const msg = HYBRID_HELLO.subarray(5);
    const rec = (b: Buffer) => Buffer.concat([Buffer.from([0x16, 0x03, 0x03, b.length >> 8, b.length & 0xff]), b]);
    expect(parseServerReply(Buffer.concat([rec(msg.subarray(0, 100)), rec(msg.subarray(100))]))).toMatchObject({ kind: "hello", group: "X25519MLKEM768" });
  });

  it("recognises HelloRetryRequest, alerts and non-TLS replies", () => {
    const hrr = Buffer.from(HYBRID_HELLO);
    Buffer.from("cf21ad74e59a6111be1d8c021e65b891c2a211167abb8c5e079e09e2c8a8339c", "hex").copy(hrr, 11);
    expect(parseServerReply(hrr)).toMatchObject({ kind: "hello", helloRetry: true });
    expect(parseServerReply(Buffer.from([0x15, 0x03, 0x03, 0x00, 0x02, 0x02, 0x46]))).toEqual({ kind: "alert", alert: "protocol_version" });
    expect(parseServerReply(Buffer.from([0x15, 0x03, 0x03, 0x00, 0x02, 0x02, 0xfe]))).toEqual({ kind: "alert", alert: "alert 254" });
    expect(parseServerReply(Buffer.from("HTTP/1.1 400 Bad Request\r\n\r\n"))).toEqual({ kind: "not-tls" });
    expect(parseServerReply(Buffer.from("SSH-2.0-OpenSSH_9.6\r\n"))).toEqual({ kind: "not-tls" });
  });
});

describe("SSH wire format", () => {
  it("parses a real OpenSSH 9.6p1 KEXINIT", () => {
    const r = parseSshReply(OPENSSH);
    expect(r.kind).toBe("kexinit");
    if (r.kind !== "kexinit") return;
    expect(r.kexinit.banner).toMatch(/^SSH-2\.0-OpenSSH_9\.6p1/);
    expect(r.kexinit.kex[0]).toBe("sntrup761x25519-sha512@openssh.com");
    expect(r.kexinit.kex).toContain("curve25519-sha256");
    expect(r.kexinit.hostKey).toEqual(["ssh-ed25519"]);
    expect(r.kexinit.ciphers).toContain("chacha20-poly1305@openssh.com");
    expect(r.kexinit.macs.length).toBeGreaterThan(0);
  });

  it("waits for the whole packet, skips pre-banner lines, and refuses other protocols", () => {
    expect(parseSshReply(OPENSSH.subarray(0, 10))).toEqual({ kind: "incomplete" });
    expect(parseSshReply(OPENSSH.subarray(0, OPENSSH.length - 1))).toEqual({ kind: "incomplete" });
    expect(parseSshReply(Buffer.concat([Buffer.from("Welcome\r\n"), OPENSSH])).kind).toBe("kexinit");
    expect(parseSshReply(Buffer.from("SSH-1.5-old\r\n"))).toMatchObject({ kind: "not-ssh", detail: expect.stringMatching(/unsupported protocol/) });
    expect(parseSshReply(Buffer.from("HTTP/1.1 400 Bad Request\r\n" + "x".repeat(9000)))).toMatchObject({ kind: "not-ssh" });
  });

  it("drops algorithm names that are not plain RFC 4251 names, so remote text stays inert", () => {
    const r = parseSshReply(kexinit("SSH-2.0-Evil", ["<script>alert(1)</script>,curve25519-sha256,x\x1b[31m", "ssh-ed25519", "aes128-ctr", "aes128-ctr", "hmac-sha2-256", "hmac-sha2-256"]));
    expect(r).toMatchObject({ kind: "kexinit", kexinit: { kex: ["curve25519-sha256"] } });
  });
});

/** A KEXINIT packet with the given name-lists (the rest empty), after a version line. */
function kexinit(banner: string, lists: string[]): Buffer {
  const all = [...lists, ...Array(10 - lists.length).fill("")];
  const payload = Buffer.concat([Buffer.from([20]), Buffer.alloc(16), ...all.map((l) => { const b = Buffer.from(l, "latin1"); const n = Buffer.alloc(4); n.writeUInt32BE(b.length); return Buffer.concat([n, b]); }), Buffer.alloc(5)]);
  const pad = 8 - ((payload.length + 5) % 8) + 8;
  const len = Buffer.alloc(4); len.writeUInt32BE(payload.length + pad + 1);
  return Buffer.concat([Buffer.from(`${banner}\r\n`), len, Buffer.from([pad]), payload, Buffer.alloc(pad)]);
}

describe("probing local servers", () => {
  let classic: number, tls12: number, legacy: number, refused: number, silent: number, ssh: number;
  beforeAll(async () => {
    classic = await tlsAt({ ecdhCurve: "X25519:P-256" });
    tls12 = await tlsAt({ maxVersion: "TLSv1.2" });
    legacy = await tlsAt({ minVersion: "TLSv1", ciphers: "DEFAULT@SECLEVEL=0", ecdhCurve: "X25519:P-256" });
    const closed = netServer(); refused = await listen(closed); await new Promise((r) => closed.close(r));
    silent = await listen(netServer(() => { /* accepts, never answers */ }));
    ssh = await listen(netServer((c) => { c.write(OPENSSH.subarray(0, 40)); setTimeout(() => c.write(OPENSSH.subarray(40)), 20); c.on("data", () => {}); }));
  });

  it.runIf(HYBRID_OK)("sees X25519MLKEM768 negotiated by a hybrid server", async () => {
    const port = await tlsAt({ ecdhCurve: "X25519MLKEM768:X25519" });
    const r = await probeTls(t(`127.0.0.1:${port}`));
    expect(r.best).toMatchObject({ version: "TLSv1.3", group: "X25519MLKEM768", helloRetry: false });
    expect(r.cert?.trusted).toBe(false);
  });

  it("sees a classical group, refused old versions and the certificate", async () => {
    const r = await probeTls(t(`127.0.0.1:${classic}`));
    expect(r.reachable).toBe(true);
    expect(r.best).toMatchObject({ version: "TLSv1.3", group: "x25519" });
    expect(r.legacy.map((l) => [l.version, l.accepted])).toEqual([["TLSv1.2", true], ["TLSv1.1", false], ["TLSv1.0", false]]);
    expect(r.cert?.der.length).toBeGreaterThan(500);
  });

  it("sees a TLS 1.2-only server and a server that still accepts TLS 1.0 and 1.1", async () => {
    expect((await probeTls(t(`127.0.0.1:${tls12}`))).best).toMatchObject({ version: "TLSv1.2" });
    const old = await probeTls(t(`127.0.0.1:${legacy}`));
    expect(old.legacy.filter((l) => l.accepted).map((l) => l.version)).toEqual(["TLSv1.2", "TLSv1.1", "TLSv1.0"]);
  });

  it("reports refused connections and timeouts instead of failing", async () => {
    expect(await probeTls(t(`127.0.0.1:${refused}`))).toMatchObject({ reachable: false, error: "connection refused" });
    const start = Date.now();
    expect(await probeTls(t(`127.0.0.1:${silent}`), { timeoutMs: 200 })).toMatchObject({ reachable: false, error: "timed out" });
    expect(Date.now() - start).toBeLessThan(2000);
    expect(await probeSsh(t(`ssh://127.0.0.1:${refused}`))).toMatchObject({ reachable: false, error: "connection refused" });
    expect(await probeSsh(t(`ssh://127.0.0.1:${classic}`), { timeoutMs: 1000 })).toMatchObject({ error: expect.any(String) });
  });

  it("reads an SSH server's KEXINIT", async () => {
    const r = await probeSsh(t(`ssh://127.0.0.1:${ssh}`));
    expect(r).toMatchObject({ reachable: true, kexinit: { hostKey: ["ssh-ed25519"] } });
  });

  it("probes a list in order, a few at a time", async () => {
    const list = [t(`127.0.0.1:${classic}`), t(`ssh://127.0.0.1:${ssh}`), t(`127.0.0.1:${refused}`)];
    const out = await probeAll(list);
    expect(out.map((r) => [targetUri(r.target), r.reachable])).toEqual(list.map((x, i) => [targetUri(x), i < 2]));
  });
});

describe("findings from probes", () => {
  const tgt = (s: string) => t(s);
  const cert = { der: Buffer.from(CERT.toString().replace(/-----[^-]+-----|\s/g, ""), "base64"), trusted: true };
  const tls = (over: Partial<TlsProbe>): TlsProbe => ({ target: tgt("api.example.com"), reachable: true, legacy: [{ version: "TLSv1.2", accepted: true, cipher: "TLS_ECDHE_RSA_WITH_AES_128_GCM_SHA256" }, { version: "TLSv1.1", accepted: false }, { version: "TLSv1.0", accepted: false }], ...over });
  const ssh = (kex: string, hostKey = "ssh-ed25519", extra: string[] = []) => {
    const r = parseSshReply(kexinit("SSH-2.0-OpenSSH_9.9", [kex, hostKey, ["aes256-gcm@openssh.com", ...extra].join(","), "aes256-gcm@openssh.com", "hmac-sha2-256-etm@openssh.com", "hmac-sha2-256-etm@openssh.com"]));
    if (r.kind !== "kexinit") throw new Error("bad fixture");
    return { target: tgt("ssh://bastion.example.com"), reachable: true, kexinit: r.kexinit };
  };
  const plan = (results: Parameters<typeof liveFindings>[0]) => {
    const live = liveFindings(results);
    return { live, plan: buildPlan({ result: { tool: { name: "QSafe", version: "0" }, root: "live", startedAt: "2026-12-11T00:00:00Z", filesScanned: 0, filesSkipped: 0, findings: live.findings, live: { probed: live.probed, reachable: live.reachable } }, sector: sectorProfile(), owners: () => ({ owner: null, source: "none", confidence: "low", evidence: [] }), now: new Date("2026-12-11T00:00:00Z") }) };
  };

  it("hybrid TLS is fine; classical TLS 1.3 is Wave 1; TLS 1.2-only says why", () => {
    const { live, plan: p } = plan([
      tls({ best: { version: "TLSv1.3", cipher: "TLS_AES_128_GCM_SHA256", group: "X25519MLKEM768", helloRetry: false }, cert }),
      tls({ target: tgt("old.example.com"), best: { version: "TLSv1.3", cipher: "TLS_AES_128_GCM_SHA256", group: "x25519", helloRetry: true } }),
      tls({ target: tgt("legacy.example.com"), best: { version: "TLSv1.2", cipher: "TLS_ECDHE_RSA_WITH_AES_128_GCM_SHA256", helloRetry: false } }),
    ]);
    const kx = (host: string) => live.findings.find((f) => f.file === `tls://${host}:443` && f.ruleId === "live.tls.key-exchange")!;
    expect(kx("api.example.com")).toMatchObject({ risk: "hybrid", quantumVulnerable: false, line: 1 });
    expect(kx("old.example.com")).toMatchObject({ risk: "quantum-vulnerable", replacement: expect.stringMatching(/X25519MLKEM768/) });
    expect(kx("old.example.com").snippet).toMatch(/HelloRetryRequest/);
    expect(kx("legacy.example.com").message).toMatch(/needs TLS 1\.3/);
    const item = (host: string) => p.items.find((i) => i.file === `tls://${host}:443` && i.line === 1)!;
    expect(item("old.example.com").wave).toBe(1);
    expect(item("old.example.com").effort.basis).toMatch(/X25519MLKEM768/);
    expect(live.findings.find((f) => f.ruleId === "live.tls.certificate")).toMatchObject({ detector: "live/tls", cert: expect.objectContaining({ subject: expect.stringMatching(/api\.acme-bank\.example/) }) });
    expect(p.items.find((i) => i.ruleId === "live.tls.certificate")!.wave).toBe(2);
    expect(p.live).toEqual({ probed: 3, reachable: 3, codeScanned: false });
  });

  it("old versions and weak suites are weak today (Wave 0)", () => {
    const { live, plan: p } = plan([tls({ best: { version: "TLSv1.3", cipher: "TLS_AES_128_GCM_SHA256", group: "x25519", helloRetry: false }, legacy: [{ version: "TLSv1.2", accepted: true, cipher: "TLS_RSA_WITH_3DES_EDE_CBC_SHA" }, { version: "TLSv1.1", accepted: true, cipher: "TLS_RSA_WITH_3DES_EDE_CBC_SHA" }, { version: "TLSv1.0", accepted: true, cipher: "TLS_RSA_WITH_AES_128_CBC_SHA" }] })]);
    expect(live.findings.find((f) => f.ruleId === "live.tls.versions")).toMatchObject({ risk: "classically-weak", message: expect.stringMatching(/TLS 1\.1 and TLS 1\.0.*RFC 8996/) });
    expect(live.findings.find((f) => f.ruleId === "live.tls.weak-cipher")).toMatchObject({ risk: "classically-weak", snippet: "chose TLS_RSA_WITH_3DES_EDE_CBC_SHA" });
    expect(p.items.filter((i) => i.risk === "classically-weak").every((i) => i.wave === 0)).toBe(true);
  });

  it("SSH: ML-KEM hybrid, sntrup only, classical only, weak algorithms, and the host key in Wave 2", () => {
    const { live, plan: p } = plan([ssh("mlkem768x25519-sha256,curve25519-sha256,ext-info-s,kex-strict-s-v00@openssh.com")]);
    expect(live.findings[0]).toMatchObject({ ruleId: "live.ssh.key-exchange", risk: "hybrid" });
    expect(live.findings[0].snippet).not.toMatch(/ext-info|kex-strict/);
    expect(live.findings[0].replacement).toBeUndefined();
    expect(p.items.find((i) => i.ruleId === "live.ssh.host-key")).toMatchObject({ risk: "quantum-vulnerable", wave: 2 });

    const sntrup = liveFindings([ssh("sntrup761x25519-sha512@openssh.com,curve25519-sha256")]).findings[0];
    expect(sntrup).toMatchObject({ risk: "hybrid", replacement: expect.stringMatching(/OpenSSH 9\.9/) });
    expect(sntrup.message).toMatch(/not a NIST standard/);

    const old = liveFindings([ssh("curve25519-sha256,diffie-hellman-group1-sha1", "ssh-rsa", ["3des-cbc"])]);
    expect(old.findings.find((f) => f.ruleId === "live.ssh.key-exchange")).toMatchObject({ risk: "classically-weak", quantumVulnerable: true, message: expect.stringMatching(/group1-sha1/) });
    expect(old.findings.find((f) => f.ruleId === "live.ssh.host-key")).toMatchObject({ classicallyWeak: true });
    expect(old.findings.find((f) => f.ruleId === "live.ssh.weak-algorithms")?.snippet).toMatch(/3des-cbc/);
    const kx = plan([ssh("curve25519-sha256")]).plan.items.find((i) => i.ruleId === "live.ssh.key-exchange")!;
    expect(kx.wave).toBe(1);
  });

  it("keeps unreachable targets as warnings and counts only answers as reachable", () => {
    const live = liveFindings([{ target: tgt("down.example.com"), reachable: false, error: "timed out", legacy: [] }, tls({ best: { version: "TLSv1.3", cipher: "TLS_AES_128_GCM_SHA256", group: "x25519", helloRetry: false } })]);
    expect(live.warnings).toEqual([{ file: "tls://down.example.com:443", message: "not probed: timed out" }]);
    expect([live.probed, live.reachable]).toEqual([2, 1]);
    expect(new Set(live.findings.map((f) => f.id)).size).toBe(live.findings.length);
  });

  it("cleans text from the server before it reaches a report", () => {
    const f = liveFindings([{ target: tgt("ssh://bastion.example.com"), reachable: true, kexinit: { banner: "SSH-2.0-Evil\u001b[2J<b>", kex: ["curve25519-sha256"], hostKey: ["ssh-ed25519"], ciphers: [], macs: [] } }]).findings[0];
    expect(f.snippet).toBe("Evil?[2J<b>: kex curve25519-sha256");
    expect(f.message).not.toMatch(/\u001b/);
  });
});

describe("qsafe probe (CLI)", () => {
  let out: string, port: number, sshPort: number, refused: number;
  const lines: string[] = [];
  beforeAll(async () => {
    port = await tlsAt({ ecdhCurve: "X25519:P-256", minVersion: "TLSv1", ciphers: "DEFAULT@SECLEVEL=0" });
    sshPort = await listen(netServer((c) => { c.end(OPENSSH); }));
    const closed = netServer(); refused = await listen(closed); await new Promise((r) => closed.close(r));
    const dir = mkdtempSync(join(tmpdir(), "qsafe-probe-"));
    out = join(dir, "out");
    writeFileSync(join(dir, "targets.txt"), `# servers we own\n127.0.0.1:${port}  @edge-team\nssh://127.0.0.1:${sshPort} @infra\n127.0.0.1:${refused}\n`);
    const err = vi.spyOn(console, "error").mockImplementation((s) => { lines.push(String(s)); });
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try { expect(await main(["probe", "--targets", join(dir, "targets.txt"), "--out", out, "--quiet", "--timeout", "2000"])).toBe(0); }
    finally { err.mockRestore(); log.mockRestore(); }
  });
  const read = (f: string) => readFileSync(join(out, f), "utf8");

  it("always says what it is about to contact", () => {
    expect(lines.join("\n")).toMatch(/Probing 3 servers you listed.*Only probe systems you own or are authorised to test/);
  });

  it("writes a plan with owners from the targets file and the unreachable server as a warning", () => {
    const plan = JSON.parse(read("plan.json"));
    expect(plan.live).toEqual({ probed: 3, reachable: 2, codeScanned: false });
    const items = plan.items as { file: string; ruleId: string; owner: { owner: string | null; source: string } }[];
    expect(items.filter((i) => i.file === `tls://127.0.0.1:${port}`).every((i) => i.owner.owner === "@edge-team" && i.owner.source === "metadata")).toBe(true);
    expect(items.find((i) => i.ruleId === "live.ssh.host-key")?.owner.owner).toBe("@infra");
    expect(items.some((i) => i.ruleId === "live.tls.versions")).toBe(true);
    expect(plan.warnings).toEqual([{ file: `tls://127.0.0.1:${refused}`, message: "not probed: connection refused" }]);
    expect(read("migration-plan.md")).toMatch(/Not analysed:[\s\S]*connection refused/);
  });

  it("keeps live findings out of SARIF (no repository file to point at) but in the CBOM, which stays valid", () => {
    expect(JSON.parse(read("qsafe.sarif")).runs[0].results).toEqual([]);
    const cbom = JSON.parse(read("cbom.cdx.json"));
    expect(cbom.components.some((c: { name: string }) => c.name === `SSH (ssh://127.0.0.1:${sshPort}:1)`)).toBe(true);
    const ajv = new Ajv.default({ strict: false, allErrors: true });
    addFormats.default(ajv);
    for (const f of ["spdx.schema.json", "jsf-0.82.schema.json", "cryptography-defs.schema.json"]) ajv.addSchema(JSON.parse(readFileSync(join(SCHEMA, f), "utf8")), f);
    const validate = ajv.compile(JSON.parse(readFileSync(join(SCHEMA, "bom-1.7.schema.json"), "utf8")));
    expect(validate(cbom), JSON.stringify(validate.errors?.slice(0, 3))).toBe(true);
  });

  it("tells the CISO what was and was not checked", () => {
    expect(read("ciso-summary.md")).toMatch(/Live check of the servers you listed only: no code, configuration or contracts were scanned\. 2 of 3 listed live servers answered the probe/);
  });

  it("refuses ranges and too many targets before contacting anything", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await main(["probe", "10.0.0.0/24"])).toBe(2);
      expect(await main(["probe"])).toBe(2);
      expect(await main(["probe", "--targets", Array.from({ length: MAX_TARGETS + 1 }, (_, i) => `h${i}.example.com`).join(",")])).toBe(2);
      expect(err.mock.calls.flat().join("\n")).toMatch(/ranges, wildcards[\s\S]*no targets[\s\S]*at most 256/);
      expect(err.mock.calls.flat().join("\n")).not.toMatch(/Probing/);
    } finally { err.mockRestore(); }
  });

  it("adds live servers to a code scan with --probe", async () => {
    const dir = mkdtempSync(join(tmpdir(), "qsafe-probe-scan-"));
    writeFileSync(join(dir, "app.py"), "from cryptography.hazmat.primitives.asymmetric import rsa\nkey = rsa.generate_private_key(65537, 2048)\n");
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try { expect(await main(["scan", dir, "--no-git", "--quiet", "--out", join(dir, "out"), "--probe", `127.0.0.1:${port}`])).toBe(0); }
    finally { err.mockRestore(); log.mockRestore(); }
    const plan = JSON.parse(readFileSync(join(dir, "out", "plan.json"), "utf8"));
    expect(plan.live).toEqual({ probed: 1, reachable: 1, codeScanned: true });
    expect(new Set(plan.items.map((i: { file: string }) => i.file))).toEqual(new Set(["app.py", `tls://127.0.0.1:${port}`]));
    expect(readFileSync(join(dir, "out", "ciso-summary.md"), "utf8")).toMatch(/Automated scan of code and configuration; no contracts were reviewed \(use --contracts\)\. 1 of 1 listed live server answered/);
  });
});
