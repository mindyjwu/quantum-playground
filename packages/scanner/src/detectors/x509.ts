import { X509Certificate, type KeyObject } from "node:crypto";
import { A, algoFinding, assess, curve, riskOf } from "../catalog.ts";
import { snippet } from "../redact.ts";
import type { Algo, CertInfo, Finding } from "../types.ts";
import { scanKeyText } from "./keys.ts";
import { TEST_PATH } from "./secrets.ts";

type F = Omit<Finding, "id">;

// ---------- Minimal DER reader: just enough to pull the signature algorithm OID out of a certificate ----------
function tlv(buf: Buffer, off: number) {
  const tag = buf[off];
  let len = buf[off + 1];
  let hdr = 2;
  if (len & 0x80) {
    const n = len & 0x7f;
    len = 0;
    for (let i = 0; i < n; i++) len = (len << 8) | buf[off + 2 + i];
    hdr = 2 + n;
  }
  return { tag, start: off + hdr, end: off + hdr + len };
}
function oid(bytes: Buffer): string {
  const parts = [Math.floor(bytes[0] / 40), bytes[0] % 40];
  let v = 0;
  for (let i = 1; i < bytes.length; i++) { v = v * 128 + (bytes[i] & 0x7f); if (!(bytes[i] & 0x80)) { parts.push(v); v = 0; } }
  return parts.join(".");
}
/** Certificate ::= SEQUENCE { tbsCertificate, signatureAlgorithm AlgorithmIdentifier, signature } */
export function certSignatureOid(der: Buffer): string | null {
  try {
    const cert = tlv(der, 0);
    const tbs = tlv(der, cert.start);
    const algId = tlv(der, tbs.end);
    const o = tlv(der, algId.start);
    return o.tag === 0x06 ? oid(der.subarray(o.start, o.end)) : null;
  } catch { return null; }
}

const SIG_OIDS: Record<string, () => Algo> = {
  "1.2.840.113549.1.1.4": () => A.rsaSig("MD5"),
  "1.2.840.113549.1.1.5": () => A.rsaSig("SHA-1"),
  "1.2.840.113549.1.1.11": () => A.rsaSig("SHA-256"),
  "1.2.840.113549.1.1.12": () => A.rsaSig("SHA-384"),
  "1.2.840.113549.1.1.13": () => A.rsaSig("SHA-512"),
  "1.2.840.113549.1.1.10": () => A.rsaSig(undefined, undefined, "pss"),
  "1.2.840.10045.4.1": () => A.ecdsa(undefined, "SHA-1"),
  "1.2.840.10045.4.3.2": () => A.ecdsa(undefined, "SHA-256"),
  "1.2.840.10045.4.3.3": () => A.ecdsa(undefined, "SHA-384"),
  "1.2.840.10045.4.3.4": () => A.ecdsa(undefined, "SHA-512"),
  "1.2.840.10040.4.3": () => ({ ...A.dsa(), name: "DSA (SHA-1)" }),
  "2.16.840.1.101.3.4.3.2": () => ({ ...A.dsa(), name: "DSA (SHA-256)" }),
  "1.3.101.112": () => A.ed25519(),
  "1.3.101.113": () => A.ed448(),
  "2.16.840.1.101.3.4.3.17": () => A.mldsa(44),
  "2.16.840.1.101.3.4.3.18": () => A.mldsa(65),
  "2.16.840.1.101.3.4.3.19": () => A.mldsa(87),
};
const sigAlgo = (o: string | null): Algo => (o && SIG_OIDS[o] ? SIG_OIDS[o]() : o && /^2\.16\.840\.1\.101\.3\.4\.3\.(2[0-9]|3[01])$/.test(o) ? A.slhdsa() : A.other(`Unknown signature (OID ${o ?? "?"})`, "signature"));

export function keyAlgo(k: KeyObject): Algo {
  const t = k.asymmetricKeyType ?? "unknown";
  const d = k.asymmetricKeyDetails ?? {};
  if (t === "rsa" || t === "rsa-pss") return A.rsa(d.modulusLength);
  if (t === "ec") return A.ec(curve(d.namedCurve));
  if (t === "dsa") return A.dsa(d.modulusLength);
  if (t === "dh") return A.dh(d.modulusLength);
  if (t === "ed25519") return A.ed25519();
  if (t === "ed448") return A.ed448();
  if (t === "x25519") return A.x25519();
  if (t === "x448") return A.x448();
  if (t.startsWith("ml-dsa")) return A.mldsa(Number(t.split("-")[2]));
  if (t.startsWith("ml-kem")) return A.mlkem(Number(t.split("-")[2]));
  if (t.startsWith("slh-dsa")) return A.slhdsa(t.slice(8));
  return A.other(t, "unknown");
}

export function certFinding(der: Buffer, file: string, line: number, shownLine: string, where = ""): F | null {
  let c: X509Certificate;
  try { c = new X509Certificate(der); } catch { return null; }
  let pk: Algo;
  try { pk = keyAlgo(c.publicKey); } catch { pk = A.other("Unparsed public key", "unknown"); }
  const sa = sigAlgo(certSignatureOid(der));
  const info: CertInfo = {
    subject: c.subject.replace(/\n/g, ", "), issuer: c.issuer.replace(/\n/g, ", "), serial: c.serialNumber,
    notBefore: new Date(c.validFrom).toISOString(), notAfter: new Date(c.validTo).toISOString(),
    signatureAlgorithm: sa, publicKey: pk, selfSigned: c.subject === c.issuer,
  };
  const a1 = assess(pk), a2 = assess(sa);
  const qv = a1.quantumVulnerable || a2.quantumVulnerable;
  const weak = a1.classicallyWeak || a2.classicallyWeak;
  const exp = info.notAfter.slice(0, 10);
  const cn = c.subject.match(/CN=([^\n,]+)/)?.[1] ?? info.subject;
  const late = Number(exp.slice(0, 4)) > 2030 && qv;
  return {
    ruleId: "x509.certificate", detector: "x509", file, line, snippet: snippet(shownLine), asset: "certificate",
    algorithm: pk, cert: info, quantumVulnerable: qv, classicallyWeak: weak,
    risk: riskOf({ quantumVulnerable: qv, classicallyWeak: weak, pq: !qv && !weak }), confidence: "high",
    message: [`Certificate "${cn}"${where} uses a ${pk.name} key, signed with ${sa.name}, valid until ${exp}.`, ...new Set([...a1.reasons, ...a2.reasons]),
      late ? "It stays valid after 2030, when NIST deprecates quantum-vulnerable algorithms." : ""].filter(Boolean).join(" "),
    replacement: qv ? "Reissue with an ML-DSA key when your CA supports it; plan shorter lifetimes meanwhile" : a2.replacement,
  };
}

// ---------- Java keystores (JKS / JCEKS): certificates are stored unencrypted ----------
export function parseJks(buf: Buffer): { certs: { alias: string; der: Buffer }[]; privateKeys: string[]; secretKeys: string[] } | null {
  const magic = buf.readUInt32BE(0);
  if (magic !== 0xfeedfeed && magic !== 0xcececece) return null;
  const out = { certs: [] as { alias: string; der: Buffer }[], privateKeys: [] as string[], secretKeys: [] as string[] };
  let off = 8;
  const count = buf.readUInt32BE(off); off += 4;
  const utf = () => { const n = buf.readUInt16BE(off); const s = buf.subarray(off + 2, off + 2 + n).toString("utf8"); off += 2 + n; return s; };
  const cert = (alias: string) => { utf(); const n = buf.readUInt32BE(off); out.certs.push({ alias, der: buf.subarray(off + 4, off + 4 + n) }); off += 4 + n; };
  for (let i = 0; i < count; i++) {
    const tag = buf.readUInt32BE(off); off += 4;
    const alias = utf();
    off += 8; // timestamp
    if (tag === 1) {
      out.privateKeys.push(alias);
      const n = buf.readUInt32BE(off); off += 4 + n;
      const chain = buf.readUInt32BE(off); off += 4;
      for (let j = 0; j < chain; j++) cert(alias);
    } else if (tag === 2) cert(alias);
    else if (tag === 3) { out.secretKeys.push(alias); return out; } // JCEKS secret key: serialized Java object, stop here
    else return out;
  }
  return out;
}

const PEM = /-----BEGIN ([A-Z0-9 ]+)-----\r?\n([\s\S]*?)-----END \1-----/g;

export function scanKeysAndCerts(file: string, bytes: Buffer, text: string | null, redacted: string | null): F[] {
  const out: F[] = [];
  const shown = (redacted ?? "").split("\n");
  const lower = file.toLowerCase();

  if (text === null) {
    const jks = bytes.length > 12 ? parseJks(bytes) : null;
    if (jks) {
      for (const c of jks.certs) { const f = certFinding(c.der, file, 1, `keystore entry "${c.alias}"`, ` (keystore alias "${c.alias}")`); if (f) out.push({ ...f, ruleId: "x509.keystore.certificate" }); }
      for (const a of jks.privateKeys) out.push({ ruleId: "secrets.keystore.private-key", detector: "secrets", file, line: 1, snippet: `keystore entry "${a}"`, asset: "related-crypto-material", material: { type: "private-key" }, quantumVulnerable: false, classicallyWeak: false, risk: "secret-exposed", confidence: "medium", message: `Java keystore with a private-key entry "${a}" is committed. It is password-protected, but keystore passwords are often weak or stored nearby. Move it out of the repository.`, replacement: "Store keystores in a secrets manager or HSM" });
      return out;
    }
    if (/\.(p12|pfx|bks)$/.test(lower)) {
      out.push({ ruleId: "secrets.keystore.encrypted", detector: "secrets", file, line: 1, snippet: "(binary keystore)", asset: "related-crypto-material", material: { type: "credential" }, quantumVulnerable: false, classicallyWeak: false, risk: "secret-exposed", confidence: "medium", message: "An encrypted keystore (PKCS#12/BKS) is committed. Its algorithms can't be inspected without the password; it likely holds a private key. Move it out of the repository.", replacement: "Store keystores in a secrets manager or HSM" });
      return out;
    }
    const f = certFinding(bytes, file, 1, "(DER certificate)");
    if (f) out.push(f);
    return out;
  }

  // Certificates need node:crypto; keys are parsed by keys.ts, which the browser build shares.
  const lineOf = (idx: number) => text.slice(0, idx).split("\n").length;
  for (const m of text.matchAll(PEM)) {
    if (m[1] !== "CERTIFICATE" && m[1] !== "TRUSTED CERTIFICATE") continue;
    const line = lineOf(m.index!);
    const f = certFinding(Buffer.from(m[2].replace(/^[\w-]+:.*$/gm, "").replace(/\s+/g, ""), "base64"), file, line, shown[line - 1] ?? `-----BEGIN ${m[1]}-----`);
    if (f) out.push(f);
  }
  out.push(...scanKeyText(file, text, redacted ?? text));
  return out;
}

export { algoFinding };

/** Node-only: certificate inside a Kubernetes TLS Secret's base64 `tls.crt`. Registered as hooks.k8sCert by scan.ts. */
export function k8sCertFromBase64(v: string, file: string, line: number, shown: string, where: string): F | null {
  const pem = Buffer.from(v, "base64").toString("utf8");
  const der = pem.match(/-----BEGIN CERTIFICATE-----([\s\S]*?)-----END CERTIFICATE-----/)?.[1];
  return der ? certFinding(Buffer.from(der.replace(/\s+/g, ""), "base64"), file, line, shown, where) : null;
}
