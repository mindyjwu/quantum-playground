// Probe results as findings, so live servers go through the same risk scores, waves, plan and CBOM as code.
// The "file" of a live finding is its target URI (tls://host:443, ssh://host:22); line 1 is the main result.
import { A, findingId, riskOf } from "../catalog.ts";
import { certFinding } from "../detectors/x509.ts";
import { tls as tlsVersion } from "../detectors/code.ts";
import type { Algo, Finding, ProtocolInfo } from "../types.ts";
import { targetUri, type ProbeResult, type SshProbe, type TlsProbe } from "./probe.ts";
import { isPqGroup } from "./wire.ts";

type F = Omit<Finding, "id">;
const withId = (f: F): Finding => ({ ...f, id: findingId(f) });
/** Text from a remote server: printable ASCII only, and short. */
const clean = (s: string) => s.replace(/[^\x20-\x7e]/g, "?").slice(0, 200);

function proto(p: { ruleId: string; detector: string; file: string; line: number; snippet: string; protocol: ProtocolInfo; qv: boolean; weak: boolean; hybrid?: boolean; message: string; replacement?: string; algorithm?: Algo }): F {
  return {
    ruleId: p.ruleId, detector: p.detector, file: p.file, line: p.line, snippet: clean(p.snippet), asset: "protocol", protocol: p.protocol,
    ...(p.algorithm ? { algorithm: p.algorithm } : {}), quantumVulnerable: p.qv, classicallyWeak: p.weak,
    risk: riskOf({ quantumVulnerable: p.qv, classicallyWeak: p.weak, hybrid: p.hybrid }), confidence: "high", message: p.message, ...(p.replacement ? { replacement: p.replacement } : {}),
  };
}

const WEAK_SUITE = /3DES|DES-CBC|RC4|NULL|EXPORT|MD5/;

function tlsFindings(r: TlsProbe): F[] {
  const file = targetUri(r.target), D = "live/tls", out: F[] = [];
  const accepted = r.legacy.filter((l) => l.accepted);
  // If the TLS 1.3 hello was refused but an older one worked, the oldest-style hello tells us the best version.
  const b = r.best ?? (accepted[0] ? { version: accepted[0].version, cipher: accepted[0].cipher ?? "unknown", helloRetry: false } as TlsProbe["best"] & {} : undefined);
  const versions = [...(b?.version === "TLSv1.3" ? ["TLSv1.3"] : []), ...accepted.map((l) => l.version)];
  // 1. Key exchange: what the server picked when offered X25519MLKEM768 first.
  if (b?.version === "TLSv1.3") {
    const g = b.group ?? "unknown";
    const hybrid = isPqGroup(g);
    out.push(proto({
      ruleId: "live.tls.key-exchange", detector: D, file, line: 1, snippet: `${b.version} ${b.cipher} key exchange ${g}${b.helloRetry ? " (asked for by HelloRetryRequest)" : ""}`,
      protocol: { type: "tls", versions: ["TLS 1.3"], cipherSuites: [b.cipher], groups: [g] }, qv: !hybrid, weak: false, hybrid,
      algorithm: hybrid ? A.hybridKem(g) : g === "x25519" ? A.x25519() : A.ecdh(g),
      message: hybrid
        ? `The server negotiated post-quantum hybrid key exchange (${g}) when it was offered. Sessions with up-to-date clients are protected against harvest-now-decrypt-later.`
        : `Offered X25519MLKEM768 first, the server chose ${g}, a classical group that Shor's algorithm breaks. Traffic recorded today could be decrypted later.`,
      replacement: hybrid ? undefined : "Enable X25519MLKEM768 on this server (OpenSSL 3.5+, BoringSSL, Go 1.24+, Java 27+, or a CDN or load balancer that supports it)",
    }));
  } else if (b) {
    out.push(proto({
      ruleId: "live.tls.key-exchange", detector: D, file, line: 1, snippet: `${b.version} ${b.cipher} (TLS 1.3 not offered)`,
      protocol: { type: "tls", versions: [tlsVersion(b.version).name], cipherSuites: [b.cipher] }, qv: true, weak: false, algorithm: A.ecdh(),
      message: `The server's highest version is ${tlsVersion(b.version).name}. Post-quantum key exchange needs TLS 1.3, so every session's key exchange can be broken by Shor's algorithm.`,
      replacement: "Enable TLS 1.3 with X25519MLKEM768",
    }));
  }
  // 2. Versions: which old versions are still accepted.
  const weakV = accepted.filter((l) => l.version === "TLSv1.0" || l.version === "TLSv1.1");
  if (versions.length) out.push(proto({
    ruleId: "live.tls.versions", detector: D, file, line: 2, snippet: `accepts ${versions.join(", ")}`,
    protocol: { type: "tls", versions: versions.map((v) => tlsVersion(v).name) }, qv: false, weak: weakV.length > 0,
    message: weakV.length
      ? `The server still accepts ${weakV.map((l) => tlsVersion(l.version).name).join(" and ")}, deprecated by RFC 8996 and weak today. This is separate from quantum risk.`
      : `The server accepts ${versions.map((v) => tlsVersion(v).name).join(", ")} and refuses TLS 1.0 and 1.1.`,
    replacement: weakV.length ? "Accept TLS 1.2 and 1.3 only" : undefined,
  }));
  // 3. Weak cipher suites the server picks when an old client offers them.
  const weakSuites = [...new Set(accepted.filter((l) => l.cipher && WEAK_SUITE.test(l.cipher)).map((l) => l.cipher!))];
  if (weakSuites.length) out.push(proto({
    ruleId: "live.tls.weak-cipher", detector: D, file, line: 3, snippet: `chose ${weakSuites.join(", ")}`,
    protocol: { type: "tls", cipherSuites: weakSuites }, qv: false, weak: true,
    message: `When offered a list that included old cipher suites, the server chose ${weakSuites.join(", ")}, which ${weakSuites.length > 1 ? "are" : "is"} weak today.`,
    replacement: "Remove 3DES, RC4 and other legacy suites from the server's cipher list",
  }));
  // 4. The certificate the server presents.
  if (r.cert) {
    const c = certFinding(r.cert.der, file, 4, `certificate presented by ${r.target.host}`, ` presented by ${r.target.host}`);
    if (c) out.push({ ...c, ruleId: "live.tls.certificate", detector: D, cert: { ...c.cert!, trusted: r.cert.trusted }, message: `${c.message}${r.cert.trusted ? "" : " The certificate did not verify against the default trust store (self-signed, private CA or wrong name)."}` });
  }
  return out;
}

const SSH_PQ = /mlkem|sntrup|kyber/i;
const SSH_KEX_WEAK = /diffie-hellman-group1-sha1|diffie-hellman-group14-sha1|diffie-hellman-group-exchange-sha1/;
const SSH_PSEUDO = /^(ext-info-|kex-strict-|kex-strict-s-v00)/;

function sshFindings(r: SshProbe): F[] {
  const file = targetUri(r.target), D = "live/ssh", k = r.kexinit!, out: F[] = [];
  const software = clean(k.banner.replace(/^SSH-[\d.]+-/, ""));
  const kex = k.kex.filter((x) => !SSH_PSEUDO.test(x));
  const pq = kex.filter((x) => SSH_PQ.test(x)), weakKex = kex.filter((x) => SSH_KEX_WEAK.test(x));
  out.push(proto({
    ruleId: "live.ssh.key-exchange", detector: D, file, line: 1, snippet: `${software}: kex ${kex.join(",")}`,
    protocol: { type: "ssh", groups: kex }, qv: pq.length === 0, weak: weakKex.length > 0, hybrid: pq.length > 0,
    algorithm: pq.length ? A.hybridKem(pq[0]) : A.x25519(),
    message: [
      pq.length
        ? `The server (${software}) offers post-quantum hybrid key exchange: ${pq.join(", ")}.${pq.every((x) => /sntrup/.test(x)) ? " sntrup761 is not a NIST standard; OpenSSH 9.9 and later also offer mlkem768x25519-sha256 (ML-KEM)." : ""} Clients that support it are protected against harvest-now-decrypt-later.`
        : `The server (${software}) offers only classical key exchange (${kex.slice(0, 4).join(", ")}${kex.length > 4 ? ", …" : ""}), which Shor's algorithm breaks. Recorded sessions could be decrypted later.`,
      weakKex.length ? `It also offers ${weakKex.join(", ")}, weak today (SHA-1 or a 1024-bit group).` : "",
    ].filter(Boolean).join(" "),
    replacement: pq.length && !pq.some((x) => /mlkem/.test(x)) ? "Upgrade to OpenSSH 9.9+ for mlkem768x25519-sha256" : pq.length ? undefined : "Upgrade to OpenSSH 9.9+ (or a server with mlkem768x25519-sha256) and offer it first",
  }));
  const weakHost = k.hostKey.filter((x) => /^ssh-rsa$|^ssh-dss|ssh-rsa-cert-v01/.test(x));
  const hostAlgo = /ed25519/.test(k.hostKey[0] ?? "") ? A.ed25519() : /ecdsa/.test(k.hostKey[0] ?? "") ? A.ecdsa() : /dss/.test(k.hostKey[0] ?? "") ? A.dsa(1024) : A.rsa(undefined, "signature");
  out.push(proto({
    ruleId: "live.ssh.host-key", detector: D, file, line: 2, snippet: `host key ${k.hostKey.join(",")}`,
    protocol: { type: "ssh", cipherSuites: k.hostKey }, qv: true, weak: weakHost.length > 0, algorithm: hostAlgo,
    message: `The server's host key signs with ${k.hostKey.join(", ")}; Shor's algorithm breaks all of these. No post-quantum SSH signature is standardized yet.${weakHost.length ? ` ${weakHost.join(", ")} use${weakHost.length === 1 ? "s" : ""} SHA-1 or DSA and ${weakHost.length === 1 ? "is" : "are"} weak today.` : ""}`,
    replacement: weakHost.length ? "Drop ssh-rsa (SHA-1) and ssh-dss; use Ed25519 host keys and track OpenSSH for post-quantum signatures" : "Track OpenSSH releases for post-quantum host keys",
  }));
  const weakC = k.ciphers.filter((x) => /3des|arcfour|blowfish|cast128|-cbc$/.test(x)), weakM = k.macs.filter((x) => /md5|-96/.test(x));
  if (weakC.length || weakM.length) out.push(proto({
    ruleId: "live.ssh.weak-algorithms", detector: D, file, line: 3, snippet: `weak ${[...weakC, ...weakM].join(",")}`,
    protocol: { type: "ssh", cipherSuites: [...weakC, ...weakM] }, qv: false, weak: true,
    message: `The server still offers weak ${[weakC.length ? `ciphers (${weakC.join(", ")})` : "", weakM.length ? `MACs (${weakM.join(", ")})` : ""].filter(Boolean).join(" and ")}.`,
    replacement: "chacha20-poly1305@openssh.com and aes256-gcm@openssh.com; hmac-sha2-256-etm@openssh.com",
  }));
  return out;
}

export interface LiveScan { findings: Finding[]; warnings: { file: string; message: string }[]; probed: number; reachable: number }

export function liveFindings(results: ProbeResult[]): LiveScan {
  const findings: Finding[] = [], warnings: { file: string; message: string }[] = [];
  for (const r of results) {
    const file = targetUri(r.target);
    if ("kexinit" in r && r.kexinit) findings.push(...sshFindings(r).map(withId));
    else if ("legacy" in r && r.reachable && (r.best || r.legacy.some((l) => l.accepted))) findings.push(...tlsFindings(r).map(withId));
    if (r.error) warnings.push({ file, message: `not probed: ${r.error}` });
  }
  return { findings, warnings, probed: results.length, reachable: results.filter((r) => r.reachable && !r.error).length };
}
