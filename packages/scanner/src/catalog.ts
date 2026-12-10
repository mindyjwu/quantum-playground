import type { Algo, Confidence, Finding, Primitive, Risk } from "./types.ts";
import { sha256Hex } from "./hash.ts";

/** Map common curve spellings to CycloneDX ellipticCurvesEnum values. */
const CURVES: Record<string, string> = {
  "p-256": "nist/P-256", p256: "nist/P-256", secp256r1: "nist/P-256", prime256v1: "nist/P-256", nistp256: "nist/P-256", "ecc_nist_p256": "nist/P-256",
  "p-384": "nist/P-384", p384: "nist/P-384", secp384r1: "nist/P-384", nistp384: "nist/P-384", "ecc_nist_p384": "nist/P-384",
  "p-521": "nist/P-521", p521: "nist/P-521", secp521r1: "nist/P-521", nistp521: "nist/P-521", "ecc_nist_p521": "nist/P-521",
  "p-224": "nist/P-224", secp224r1: "nist/P-224", "p-192": "nist/P-192", secp192r1: "nist/P-192", prime192v1: "nist/P-192",
  secp256k1: "secg/secp256k1", "ecc_secg_p256k1": "secg/secp256k1",
  x25519: "other/Curve25519", curve25519: "other/Curve25519", ed25519: "other/Ed25519",
  x448: "other/Curve448", curve448: "other/Curve448", ed448: "other/Ed448",
  brainpoolp256r1: "brainpool/brainpoolP256r1",
};
export const curve = (s?: string) => (s ? CURVES[s.toLowerCase().replace(/^ecdh_|^ecdsa_/, "")] : undefined);
const curveLabel = (c?: string) => (c ? c.split("/")[1] : undefined);
const curveBits = (c?: string) => { const m = c?.match(/(\d{3})/); return m ? Number(m[1]) : c?.includes("25519") ? 255 : c?.includes("448") ? 448 : undefined; };

export const A = {
  rsa: (size?: number, primitive: Primitive = "pke"): Algo => ({ name: size ? `RSA-${size}` : "RSA", base: "RSA", primitive, keySize: size }),
  rsaSig: (hash?: string, size?: number, padding?: string): Algo => ({ name: `RSA${size ? `-${size}` : ""} signature${hash ? ` (${hash})` : ""}`, base: "RSA", primitive: "signature", keySize: size, padding }),
  ecdsa: (c?: string, hash?: string): Algo => ({ name: `ECDSA${c ? ` ${curveLabel(c)}` : ""}${hash ? ` (${hash})` : ""}`, base: "ECDSA", primitive: "signature", curve: c, keySize: curveBits(c) }),
  ec: (c?: string): Algo => ({ name: `EC key${c ? ` ${curveLabel(c)}` : ""}`, base: "EC", primitive: "pke", curve: c, keySize: curveBits(c) }),
  ecdh: (c?: string): Algo => ({ name: `ECDH${c ? ` ${curveLabel(c)}` : ""}`, base: "ECDH", primitive: "key-agree", curve: c, keySize: curveBits(c) }),
  x25519: (): Algo => ({ name: "X25519", base: "ECDH", primitive: "key-agree", curve: "other/Curve25519", keySize: 255 }),
  x448: (): Algo => ({ name: "X448", base: "ECDH", primitive: "key-agree", curve: "other/Curve448", keySize: 448 }),
  ed25519: (): Algo => ({ name: "Ed25519", base: "EdDSA", primitive: "signature", curve: "other/Ed25519", keySize: 255 }),
  ed448: (): Algo => ({ name: "Ed448", base: "EdDSA", primitive: "signature", curve: "other/Ed448", keySize: 448 }),
  dsa: (size?: number): Algo => ({ name: size ? `DSA-${size}` : "DSA", base: "DSA", primitive: "signature", keySize: size }),
  dh: (size?: number): Algo => ({ name: size ? `DH-${size}` : "Diffie-Hellman", base: "FFDH", primitive: "key-agree", keySize: size }),
  mlkem: (p?: number): Algo => ({ name: p ? `ML-KEM-${p}` : "ML-KEM", base: "ML-KEM", primitive: "kem" }),
  mldsa: (p?: number): Algo => ({ name: p ? `ML-DSA-${p}` : "ML-DSA", base: "ML-DSA", primitive: "signature" }),
  slhdsa: (p?: string): Algo => ({ name: p ? `SLH-DSA-${p}` : "SLH-DSA", base: "SLH-DSA", primitive: "signature" }),
  hybridKem: (name: string): Algo => ({ name, base: "ML-KEM", primitive: "kem" }),
  aes: (size?: number, mode?: string): Algo => ({ name: `AES${size ? `-${size}` : ""}${mode ? `-${mode.toUpperCase()}` : ""}`, base: "AES", primitive: mode && /gcm|ccm|ocb|siv/i.test(mode) ? "ae" : "block-cipher", keySize: size, mode: mode?.toLowerCase() }),
  des: (): Algo => ({ name: "DES", base: "DES", primitive: "block-cipher", keySize: 56 }),
  tdes: (): Algo => ({ name: "3DES", base: "3DES", primitive: "block-cipher", keySize: 168 }),
  rc4: (): Algo => ({ name: "RC4", base: "RC4", primitive: "stream-cipher" }),
  blowfish: (): Algo => ({ name: "Blowfish", base: "Blowfish", primitive: "block-cipher" }),
  chacha: (): Algo => ({ name: "ChaCha20-Poly1305", base: "ChaCha20", primitive: "ae", keySize: 256 }),
  hash: (h: string): Algo => {
    const n = normHash(h);
    return { name: n, base: n.startsWith("SHA-2") || /^SHA-(224|256|384|512)/.test(n) ? "SHA-2" : n.startsWith("SHA3") ? "SHA-3" : n, primitive: "hash" };
  },
  hmac: (h: string): Algo => ({ name: `HMAC-${normHash(h)}`, base: "HMAC", primitive: "mac" }),
  other: (name: string, primitive: Primitive = "unknown"): Algo => ({ name, base: name, primitive }),
};

export function normHash(h: string): string {
  const s = h.toLowerCase().replace(/[^a-z0-9]/g, "");
  const map: Record<string, string> = { md5: "MD5", md4: "MD4", sha1: "SHA-1", sha: "SHA-1", sha224: "SHA-224", sha256: "SHA-256", sha384: "SHA-384", sha512: "SHA-512", sha3256: "SHA3-256", sha3384: "SHA3-384", sha3512: "SHA3-512", ripemd160: "RIPEMD-160" };
  return map[s] ?? h.toUpperCase();
}

/** "PK-SIG" = a public-key signature whose key type is set elsewhere but can only be RSA, DSA or ECDSA (e.g. Node's createSign). */
const QV_BASES = new Set(["RSA", "ECDSA", "EC", "ECDH", "EdDSA", "DSA", "FFDH", "ECIES", "ElGamal", "SM2", "PK-SIG"]);
const PQ_BASES = new Set(["ML-KEM", "ML-DSA", "SLH-DSA", "FN-DSA", "HQC", "LMS", "XMSS"]);

export interface Assessment { quantumVulnerable: boolean; classicallyWeak: boolean; quantumWeakened: boolean; hybrid: boolean; reasons: string[]; replacement?: string }

/** Deterministic risk rules. Quantum risk and classical weakness are assessed separately. */
export function assess(a: Algo): Assessment {
  const r: string[] = [];
  const qv = QV_BASES.has(a.base);
  const pq = PQ_BASES.has(a.base);
  const hybrid = pq && /x25519|p256|p-256|secp|ecdh|\+/i.test(a.name);
  let weak = false;
  if (qv) r.push(`${a.base === "EC" ? "Elliptic-curve cryptography" : a.base === "PK-SIG" ? "RSA, DSA and ECDSA are all" : a.base === "FFDH" ? "Diffie-Hellman" : a.base} ${a.base === "PK-SIG" ? "" : "is "}broken by Shor's algorithm on a large quantum computer.`);
  if (a.base === "RSA" && a.keySize && a.keySize < 2048) { weak = true; r.push(`RSA keys under 2048 bits are already too weak today.`); }
  if (a.base === "FFDH" && a.keySize && a.keySize < 2048) { weak = true; r.push(`Diffie-Hellman groups under 2048 bits are already too weak today.`); }
  if (a.base === "DSA" && a.keySize && a.keySize < 2048) { weak = true; r.push(`DSA keys under 2048 bits are already too weak today.`); }
  if (["EC", "ECDSA", "ECDH"].includes(a.base) && a.keySize && a.keySize < 224) { weak = true; r.push(`Curves under 224 bits are already too weak today.`); }
  if (/^(SSLv2|SSLv3|TLS1\.0|TLS1\.1)$/.test(a.base)) { weak = true; r.push(`${a.name} is deprecated and has known weaknesses; use TLS 1.2 or 1.3.`); }
  if (a.base !== "HMAC" && (["MD5", "MD4", "SHA-1", "RIPEMD-160"].includes(a.base) || /\b(MD5|SHA-1)\b/.test(a.name))) { weak = true; r.push(`${a.name.includes("MD5") ? "MD5" : "SHA-1"} has practical collision attacks on ordinary computers.`); }
  if (["DES", "3DES", "RC4", "Blowfish"].includes(a.base)) { weak = true; r.push(`${a.base} is weak on ordinary computers (small key or block size, or known biases).`); }
  if (a.mode === "ecb") { weak = true; r.push(`ECB mode leaks patterns in the data.`); }
  const weakened = a.base === "AES" && (a.keySize ?? 256) < 256;
  if (weakened) r.push(`Grover's algorithm roughly halves AES-${a.keySize ?? 128}'s effective strength; NIST still accepts it, but AES-256 is the long-term choice.`);
  return { quantumVulnerable: qv, classicallyWeak: weak, quantumWeakened: weakened, hybrid, reasons: r, replacement: replacementFor(a, weak) };
}

export function replacementFor(a: Algo, weak = false): string | undefined {
  switch (a.primitive) {
    case "key-agree": case "kem": return QV_BASES.has(a.base) ? "ML-KEM-768, or a hybrid such as X25519MLKEM768 during the transition" : undefined;
    case "pke": return QV_BASES.has(a.base) ? "ML-KEM-768 for key establishment; ML-DSA-65 if the key is used for signing" : undefined;
    case "signature": return QV_BASES.has(a.base) ? "ML-DSA-65 (or SLH-DSA for long-lived roots of trust)" : undefined;
    case "hash": return weak ? "SHA-256 or SHA-3" : undefined;
    case "mac": return weak ? "HMAC-SHA-256" : undefined;
    case "block-cipher": case "stream-cipher": case "ae":
      if (weak) return "AES-256-GCM";
      if (a.base === "AES" && (a.keySize ?? 256) < 256) return "AES-256 for data that must stay secret long-term";
      return undefined;
  }
  return undefined;
}

export function riskOf(x: { quantumVulnerable: boolean; classicallyWeak: boolean; quantumWeakened?: boolean; hybrid?: boolean; secret?: boolean; pq?: boolean }): Risk {
  if (x.secret) return "secret-exposed";
  if (x.classicallyWeak) return "classically-weak";
  if (x.quantumVulnerable) return "quantum-vulnerable";
  if (x.quantumWeakened) return "quantum-weakened";
  if (x.hybrid) return "hybrid";
  if (x.pq) return "quantum-safe";
  return "info";
}

export const RISK_ORDER: Risk[] = ["secret-exposed", "classically-weak", "quantum-vulnerable", "contract-gap", "quantum-weakened", "hybrid", "quantum-safe", "info"];

/** Build a finding for an algorithm, filling risk fields from the deterministic rules. */
export function algoFinding(p: { ruleId: string; detector: string; file: string; line: number; snippet: string; algo: Algo; confidence: Confidence; message?: string; asset?: Finding["asset"] }): Omit<Finding, "id"> {
  const s = assess(p.algo);
  const pq = PQ_BASES.has(p.algo.base);
  const risk = riskOf({ ...s, pq: pq || (!s.quantumVulnerable && !s.classicallyWeak && !s.quantumWeakened && ["AES", "SHA-2", "SHA-3", "HMAC", "ChaCha20"].includes(p.algo.base)) });
  return {
    ruleId: p.ruleId, detector: p.detector, file: p.file, line: p.line, snippet: p.snippet, asset: p.asset ?? "algorithm",
    algorithm: p.algo, quantumVulnerable: s.quantumVulnerable, classicallyWeak: s.classicallyWeak, risk, confidence: p.confidence,
    message: [p.message ?? `${p.algo.name} in use.`, ...s.reasons].join(" "), replacement: s.replacement,
  };
}

export const findingId = (f: Pick<Finding, "ruleId" | "file" | "line" | "snippet">) =>
  sha256Hex(`${f.ruleId}|${f.file}|${f.line}|${f.snippet.trim()}`).slice(0, 12);

export function sortFindings(fs: Finding[]): Finding[] {
  return [...fs].sort((a, b) => RISK_ORDER.indexOf(a.risk) - RISK_ORDER.indexOf(b.risk) || a.file.localeCompare(b.file) || a.line - b.line || a.ruleId.localeCompare(b.ruleId));
}
