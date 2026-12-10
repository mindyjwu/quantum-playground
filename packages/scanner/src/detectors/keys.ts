// Private and public keys in text files (PEM, OpenSSH, authorized_keys/known_hosts), with no Node.js built-ins, so
// Node and the browser report exactly the same findings. A minimal DER reader pulls out the key type and size:
// PKCS#1, SEC1, PKCS#8, SubjectPublicKeyInfo and the OpenSSH key formats. Key material is never kept or printed.
import { A, assess, curve, riskOf } from "../catalog.ts";
import { snippet } from "../redact.ts";
import type { Algo, Finding } from "../types.ts";
import { TEST_PATH } from "./secrets.ts";

type F = Omit<Finding, "id">;

// ---------- bytes ----------
export function b64(s: string): Uint8Array {
  const bin = atob(s.replace(/[^A-Za-z0-9+/=]/g, ""));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
const u32 = (b: Uint8Array, off: number) => ((b[off] << 24) | (b[off + 1] << 16) | (b[off + 2] << 8) | b[off + 3]) >>> 0;
const latin1 = (b: Uint8Array) => String.fromCharCode(...b);

// ---------- DER ----------
export function tlv(buf: Uint8Array, off: number) {
  if (off + 2 > buf.length) throw new Error("DER: truncated");
  const tag = buf[off];
  let len = buf[off + 1];
  let hdr = 2;
  if (len & 0x80) {
    const n = len & 0x7f;
    if (n > 4) throw new Error("DER: length too long");
    len = 0;
    for (let i = 0; i < n; i++) len = len * 256 + buf[off + 2 + i];
    hdr = 2 + n;
  }
  const end = off + hdr + len;
  if (end > buf.length) throw new Error("DER: truncated");
  return { tag, start: off + hdr, end };
}
export function oid(bytes: Uint8Array): string {
  const parts = [Math.floor(bytes[0] / 40), bytes[0] % 40];
  let v = 0;
  for (let i = 1; i < bytes.length; i++) { v = v * 128 + (bytes[i] & 0x7f); if (!(bytes[i] & 0x80)) { parts.push(v); v = 0; } }
  return parts.join(".");
}
/** Children of a constructed DER element. */
function children(buf: Uint8Array, el: { start: number; end: number }) {
  const out: ReturnType<typeof tlv>[] = [];
  for (let p = el.start; p < el.end;) { const c = tlv(buf, p); out.push(c); p = c.end; }
  return out;
}
/** Bit length of a DER INTEGER (e.g. an RSA modulus). */
function intBits(buf: Uint8Array, el: { start: number; end: number }): number {
  let s = el.start;
  while (s < el.end - 1 && buf[s] === 0) s++;
  return (el.end - s - 1) * 8 + (32 - Math.clz32(buf[s]));
}

const CURVE_OIDS: Record<string, string> = {
  "1.2.840.10045.3.1.7": "prime256v1", "1.3.132.0.34": "secp384r1", "1.3.132.0.35": "secp521r1", "1.3.132.0.10": "secp256k1",
  "1.3.132.0.33": "secp224r1", "1.2.840.10045.3.1.1": "prime192v1", "1.3.36.3.3.2.8.1.1.7": "brainpoolP256r1",
};
const SLH = ["sha2-128s", "sha2-128f", "sha2-192s", "sha2-192f", "sha2-256s", "sha2-256f", "shake-128s", "shake-128f", "shake-192s", "shake-192f", "shake-256s", "shake-256f"];

/** Key algorithm from an AlgorithmIdentifier plus the key body (to size RSA keys). */
function algoFromOid(buf: Uint8Array, algId: ReturnType<typeof tlv>, rsaModulus: () => ReturnType<typeof tlv> | undefined): Algo {
  const [o, params] = children(buf, algId);
  const id = oid(buf.subarray(o.start, o.end));
  if (id === "1.2.840.113549.1.1.1" || id === "1.2.840.113549.1.1.10") { const m = rsaModulus(); return A.rsa(m ? intBits(buf, m) : undefined); }
  if (id === "1.2.840.10045.2.1") return A.ec(params?.tag === 0x06 ? curve(CURVE_OIDS[oid(buf.subarray(params.start, params.end))]) : undefined);
  if (id === "1.2.840.10040.4.1") return A.dsa(params?.tag === 0x30 ? intBits(buf, children(buf, params)[0]) : undefined);
  if (id === "1.2.840.113549.1.3.1") return A.dh(params?.tag === 0x30 ? intBits(buf, children(buf, params)[0]) : undefined);
  if (id === "1.3.101.112") return A.ed25519();
  if (id === "1.3.101.113") return A.ed448();
  if (id === "1.3.101.110") return A.x25519();
  if (id === "1.3.101.111") return A.x448();
  const pq = id.match(/^2\.16\.840\.1\.101\.3\.4\.(3|4)\.(\d+)$/);
  if (pq && pq[1] === "3" && +pq[2] >= 17 && +pq[2] <= 19) return A.mldsa([44, 65, 87][+pq[2] - 17]);
  if (pq && pq[1] === "3" && +pq[2] >= 20 && +pq[2] <= 31) return A.slhdsa(SLH[+pq[2] - 20]);
  if (pq && pq[1] === "4" && +pq[2] >= 1 && +pq[2] <= 3) return A.mlkem([512, 768, 1024][+pq[2] - 1]);
  return A.other(`OID ${id}`, "unknown");
}

/** Private key algorithm from a PEM label and its DER body. Returns undefined when the format isn't recognised. */
export function privateKeyAlgo(label: string, der: Uint8Array): Algo | undefined {
  try {
    const top = tlv(der, 0);
    const kids = children(der, top);
    if (label === "RSA PRIVATE KEY") return A.rsa(intBits(der, kids[1])); // PKCS#1: version, modulus, ...
    if (label === "EC PRIVATE KEY") { // SEC1: version, privateKey, [0] parameters (curve OID), [1] publicKey
      const p = kids.find((k) => k.tag === 0xa0);
      const c = p && tlv(der, p.start);
      return A.ec(c?.tag === 0x06 ? curve(CURVE_OIDS[oid(der.subarray(c.start, c.end))]) : undefined);
    }
    if (label === "DSA PRIVATE KEY") return A.dsa(intBits(der, kids[1])); // version, p, q, g, ...
    if (label === "PRIVATE KEY") { // PKCS#8: version, AlgorithmIdentifier, privateKey OCTET STRING
      return algoFromOid(der, kids[1], () => {
        const inner = tlv(der, kids[2].start); // RSAPrivateKey SEQUENCE inside the OCTET STRING
        return children(der, inner)[1];
      });
    }
  } catch { /* malformed */ }
  return undefined;
}

/** Public key algorithm from a SubjectPublicKeyInfo ("PUBLIC KEY") or PKCS#1 ("RSA PUBLIC KEY") DER body. */
export function publicKeyAlgo(label: string, der: Uint8Array): Algo | undefined {
  try {
    const top = tlv(der, 0);
    const kids = children(der, top);
    if (label === "RSA PUBLIC KEY") return A.rsa(intBits(der, kids[0]));
    return algoFromOid(der, kids[0], () => {
      const bits = kids[1]; // BIT STRING: one "unused bits" byte, then RSAPublicKey SEQUENCE { modulus, exponent }
      return children(der, tlv(der, bits.start + 1))[0];
    });
  } catch { return undefined; }
}

// ---------- OpenSSH ----------
function sshString(buf: Uint8Array, off: number) { const n = u32(buf, off); if (off + 4 + n > buf.length) throw new Error("ssh: truncated"); return { v: buf.subarray(off + 4, off + 4 + n), next: off + 4 + n }; }
export function sshPublicKeyAlgo(blob: Uint8Array): Algo {
  const t = sshString(blob, 0);
  const type = latin1(t.v);
  if (type === "ssh-rsa") {
    const e = sshString(blob, t.next);
    const n = sshString(blob, e.next).v;
    const bits = (n.length - (n[0] === 0 ? 1 : 0)) * 8;
    return A.rsa(Math.round(bits / 256) * 256 || bits);
  }
  if (type === "ssh-dss") return A.dsa(1024);
  if (type.startsWith("ecdsa-sha2-")) return A.ecdsa(curve(type.slice(11)));
  if (type === "ssh-ed25519") return A.ed25519();
  if (type === "ssh-ed448") return A.ed448();
  return A.other(type, "signature");
}
export function opensshPrivateAlgo(der: Uint8Array): { algo: Algo; encrypted: boolean } | null {
  const magic = "openssh-key-v1\0";
  if (latin1(der.subarray(0, magic.length)) !== magic) return null;
  let off = magic.length;
  const cipher = sshString(der, off); off = cipher.next;
  off = sshString(der, off).next; // kdf name
  off = sshString(der, off).next; // kdf options
  off += 4; // number of keys
  const pub = sshString(der, off).v;
  return { algo: sshPublicKeyAlgo(pub), encrypted: latin1(cipher.v) !== "none" };
}

// ---------- findings ----------
export function materialFinding(kind: "private-key" | "public-key", algo: Algo, file: string, line: number, shownLine: string, extra = ""): F {
  const a = assess(algo);
  const priv = kind === "private-key";
  return {
    ruleId: priv ? "secrets.private-key" : "x509.public-key", detector: priv ? "secrets" : "x509", file, line, snippet: snippet(shownLine),
    asset: "related-crypto-material", algorithm: algo, material: { type: kind, size: algo.keySize },
    quantumVulnerable: a.quantumVulnerable, classicallyWeak: a.classicallyWeak,
    risk: riskOf({ ...a, secret: priv }), confidence: priv && TEST_PATH.test(file) ? "low" : "high",
    message: priv
      ? `A ${algo.name} private key is committed in this file${extra}. ${TEST_PATH.test(file) ? "It is in a test or example path, so it is probably a test key; confirm it isn't used anywhere real." : "Anyone with read access to the repository has it: rotate it and move it to a secrets manager."} ${a.reasons.join(" ")}`.trim()
      : `${algo.name} public key${extra}. ${a.reasons.join(" ")}`.trim(),
    replacement: priv ? "Rotate the key, store it in a secrets manager, then plan its post-quantum replacement" : a.replacement,
  };
}

const PEM = /-----BEGIN ([A-Z0-9 ]+)-----\r?\n([\s\S]*?)-----END \1-----/g;

/** PEM keys and OpenSSH public keys in a text file. Certificates are handled by x509.ts (Node only). */
export function scanKeyText(file: string, text: string, redacted: string): F[] {
  const out: F[] = [];
  const shown = redacted.split("\n");
  const lower = file.toLowerCase();
  const lineOf = (idx: number) => text.slice(0, idx).split("\n").length;
  for (const m of text.matchAll(PEM)) {
    const label = m[1];
    const line = lineOf(m.index!);
    const sl = shown[line - 1] ?? `-----BEGIN ${label}-----`;
    const body = () => b64(m[2].replace(/^[\w-]+:.*$/gm, ""));
    if (/PRIVATE KEY$/.test(label)) {
      let algo: Algo = A.other("Private key", "unknown");
      let extra = "";
      try {
        if (label === "OPENSSH PRIVATE KEY") {
          const o = opensshPrivateAlgo(body());
          if (o) { algo = o.algo; extra = o.encrypted ? " (passphrase-protected)" : ""; }
        } else if (label === "ENCRYPTED PRIVATE KEY" || /Proc-Type:.*ENCRYPTED/.test(m[2])) {
          extra = " (passphrase-protected; algorithm not visible)";
        } else {
          algo = privateKeyAlgo(label, body()) ?? algo;
        }
      } catch { /* unreadable body: still reported as a private key of unknown type */ }
      out.push(materialFinding("private-key", algo, file, line, sl, extra));
    } else if (label === "PUBLIC KEY" || label === "RSA PUBLIC KEY") {
      try { const a = publicKeyAlgo(label, body()); if (a) out.push(materialFinding("public-key", a, file, line, sl)); } catch { /* skip */ }
    }
  }
  // OpenSSH public keys: authorized_keys, known_hosts, *.pub
  if (/(^|\/)(authorized_keys2?|known_hosts)$|\.pub$/.test(lower)) {
    text.split("\n").forEach((l, i) => {
      const m = l.match(/(?:^|\s)(ssh-rsa|ssh-dss|ssh-ed25519|ssh-ed448|ecdsa-sha2-nistp(?:256|384|521))\s+([A-Za-z0-9+/]{40,}={0,3})/);
      if (!m) return;
      try {
        const algo = sshPublicKeyAlgo(b64(m[2]));
        const host = /known_hosts$/.test(lower) ? " (host key)" : /authorized_keys/.test(lower) ? " (authorized login key)" : "";
        out.push({ ...materialFinding("public-key", algo, file, i + 1, l.replace(m[2], m[2].slice(0, 12) + "…"), host), ruleId: "ssh.public-key", detector: "config/ssh" });
      } catch { /* malformed */ }
    });
  }
  return out;
}
