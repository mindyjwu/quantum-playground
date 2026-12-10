import { A, algoFinding, curve, normHash } from "../catalog.ts";
import { snippet } from "../redact.ts";
import type { Algo, Confidence, Finding } from "../types.ts";
import { stripComments } from "./strip.ts";

export type Lang = "python" | "java" | "js" | "go" | "csharp";

export function langOf(path: string): Lang | null {
  const ext = path.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];
  switch (ext) {
    case "py": return "python";
    case "java": case "kt": case "kts": case "scala": return "java";
    case "js": case "mjs": case "cjs": case "jsx": case "ts": case "tsx": case "mts": case "cts": return "js";
    case "go": return "go";
    case "cs": return "csharp";
    default: return null;
  }
}

interface Ctx {
  /** Search this line and the next `n` lines (comment-stripped) for a pattern. */
  near(re: RegExp, n?: number): RegExpMatchArray | null;
}
interface Rule {
  id: string;
  langs: Lang[];
  re: RegExp;
  algo: (m: RegExpMatchArray, ctx: Ctx) => Algo | null;
  confidence?: Confidence;
  asset?: Finding["asset"];
  /** Only run when the (comment-stripped) file also matches this, e.g. an import that gives a bare name its meaning. */
  requires?: RegExp;
  /** Import-only evidence: dropped when the same file has a usage finding for the same algorithm family. */
  importOnly?: boolean;
  message?: string;
}

const num = (s?: string) => (s ? Number(s) : undefined);
export const tls = (v: string): Algo => {
  const n = v.replace(/^(?:tls)?v?/i, "").replace(/_/g, ".").replace(/^1$/, "1.0").replace(/^10$/, "1.0").replace(/^11$/, "1.1").replace(/^12$/, "1.2").replace(/^13$/, "1.3");
  if (/ssl.?v?2|ssl2/i.test(v)) return { name: "SSL 2.0", base: "SSLv2", primitive: "other" };
  if (/ssl.?v?3|ssl30|ssl3/i.test(v)) return { name: "SSL 3.0", base: "SSLv3", primitive: "other" };
  return { name: `TLS ${n}`, base: `TLS${n}`, primitive: "other" };
};
const keySize = (ctx: Ctx, re: RegExp, n = 8) => num(ctx.near(re, n)?.[1]);

function javaKpg(alg: string, ctx: Ctx): Algo | null {
  const a = alg.toUpperCase();
  const size = keySize(ctx, /\.initialize\s*\(\s*(\d{3,5})|KeyGenParameterSpec\s*\(\s*(\d{3,5})/);
  if (a === "RSA") return A.rsa(size ?? keySize(ctx, /RSAKeyGenParameterSpec\s*\(\s*(\d{3,5})/));
  if (a === "EC") return A.ec(curve(ctx.near(/ECGenParameterSpec\s*\(\s*"([\w-]+)"/)?.[1]) ?? (size === 256 ? "nist/P-256" : size === 384 ? "nist/P-384" : undefined));
  if (a === "DSA") return A.dsa(size);
  if (a === "DH" || a === "DIFFIEHELLMAN") return A.dh(size);
  if (a === "ED25519" || a === "EDDSA") return A.ed25519();
  if (a === "ED448") return A.ed448();
  if (a === "X25519" || a === "XDH") return A.x25519();
  if (a === "X448") return A.x448();
  if (a.startsWith("ML-KEM")) return A.mlkem(num(a.match(/(\d+)/)?.[1]));
  if (a.startsWith("ML-DSA")) return A.mldsa(num(a.match(/(\d+)/)?.[1]));
  return null;
}

function cipher(spec: string): Algo | null {
  const s = spec.toLowerCase();
  const [alg, mode, pad] = s.split("/");
  if (/^rsa/.test(alg)) return { ...A.rsa(undefined, "pke"), padding: /oaep/.test(s) ? "oaep" : /pkcs1/.test(s) ? "pkcs1v15" : undefined };
  if (/^(desede|tripledes|des-ede3|des3|3des)/.test(alg)) return A.tdes();
  if (/^des(-|$)/.test(alg) || alg === "des") return A.des();
  if (/^(rc4|arcfour)/.test(alg)) return A.rc4();
  if (/^(bf|blowfish)/.test(alg)) return A.blowfish();
  if (/^chacha20/.test(alg)) return A.chacha();
  const aes = alg.match(/^aes[-_]?(128|192|256)?(?:[-_](\w+))?/);
  if (aes) {
    const m = mode ?? aes[2] ?? (alg === "aes" && !mode ? "ecb" : undefined);
    void pad;
    return A.aes(num(aes[1]), m === "gcmnopadding" ? "gcm" : m?.replace(/nopadding$/, ""));
  }
  return null;
}

function jwt(fam: string, bits: string): Algo {
  const h = `SHA-${bits}`;
  if (/^(RS|RsaSha)$/i.test(fam)) return A.rsaSig(h, undefined, "pkcs1v15");
  if (/^(PS|RsaSsaPssSha)$/i.test(fam)) return A.rsaSig(h, undefined, "pss");
  return A.ecdsa(bits === "256" ? "nist/P-256" : bits === "384" ? "nist/P-384" : "nist/P-521", h);
}

function webCrypto(name: string, ctx: Ctx): Algo | null {
  const n = name.toUpperCase();
  const c = curve(ctx.near(/namedCurve\s*:\s*['"`]([\w-]+)['"`]/, 4)?.[1]);
  const bits = keySize(ctx, /modulusLength\s*:\s*(\d{3,5})/, 4);
  if (n.startsWith("RSA")) return n === "RSA-OAEP" ? { ...A.rsa(bits), padding: "oaep" } : A.rsaSig(undefined, bits, n === "RSA-PSS" ? "pss" : "pkcs1v15");
  if (n === "ECDSA") return A.ecdsa(c);
  if (n === "ECDH") return A.ecdh(c);
  if (n === "ED25519") return A.ed25519();
  if (n === "X25519") return A.x25519();
  if (n.startsWith("AES")) return A.aes(keySize(ctx, /length\s*:\s*(128|192|256)/, 4), n.split("-")[1]?.toLowerCase());
  if (n.startsWith("ML-KEM")) return A.mlkem(num(n.match(/(\d+)/)?.[1]));
  if (n.startsWith("ML-DSA")) return A.mldsa(num(n.match(/(\d+)/)?.[1]));
  return null;
}

const MODP: Record<string, number> = { modp1: 768, modp2: 1024, modp5: 1536, modp14: 2048, modp15: 3072, modp16: 4096, modp17: 6144, modp18: 8192 };
const CS_CURVE: Record<string, string> = { nistP256: "nist/P-256", nistP384: "nist/P-384", nistP521: "nist/P-521", brainpoolP256r1: "brainpool/brainpoolP256r1" };
const GO_CURVE: Record<string, string> = { P224: "nist/P-224", P256: "nist/P-256", P384: "nist/P-384", P521: "nist/P-521" };

export const CODE_RULES: Rule[] = [
  // ---------- Python (cryptography, PyCryptodome, hashlib, paramiko, ssl) ----------
  { id: "py.rsa.keygen", langs: ["python"], re: /\brsa\.generate_private_key\s*\(/g, algo: (_, c) => A.rsa(keySize(c, /key_size\s*=\s*(\d{3,5})/, 4)) },
  { id: "py.ec.keygen", langs: ["python"], re: /\bec\.generate_private_key\s*\(\s*(?:curve\s*=\s*)?ec\.(SECP\w+|BrainpoolP\w+)/g, algo: (m) => A.ec(curve(m[1])) },
  { id: "py.ec.curve", langs: ["python"], re: /\bec\.(SECP256R1|SECP384R1|SECP521R1|SECP256K1|SECP224R1|SECP192R1)\b/g, algo: (m) => A.ec(curve(m[1])), confidence: "medium" },
  { id: "py.ecdsa", langs: ["python"], re: /\bec\.ECDSA\s*\(\s*(?:hashes\.(\w+))?/g, algo: (m) => A.ecdsa(undefined, m[1] ? normHash(m[1]) : undefined) },
  { id: "py.ecdh", langs: ["python"], re: /\bec\.ECDH\s*\(/g, algo: () => A.ecdh() },
  { id: "py.dsa.keygen", langs: ["python"], re: /\bdsa\.generate_private_key\s*\(/g, algo: (_, c) => A.dsa(keySize(c, /key_size\s*=\s*(\d{3,5})/, 4)) },
  { id: "py.dh.params", langs: ["python"], re: /\bdh\.generate_parameters\s*\(/g, algo: (_, c) => A.dh(keySize(c, /key_size\s*=\s*(\d{3,5})/, 4)) },
  { id: "py.ed25519", langs: ["python"], re: /\bEd25519PrivateKey\.(?:generate|from_private_bytes)\s*\(/g, algo: () => A.ed25519() },
  { id: "py.ed448", langs: ["python"], re: /\bEd448PrivateKey\.(?:generate|from_private_bytes)\s*\(/g, algo: () => A.ed448() },
  { id: "py.x25519", langs: ["python"], re: /\bX25519PrivateKey\.(?:generate|from_private_bytes)\s*\(/g, algo: () => A.x25519() },
  { id: "py.x448", langs: ["python"], re: /\bX448PrivateKey\.(?:generate|from_private_bytes)\s*\(/g, algo: () => A.x448() },
  { id: "py.rsa.padding", langs: ["python"], re: /\bpadding\.(PKCS1v15|OAEP|PSS)\s*\(/g, algo: (m) => ({ ...A.rsa(undefined, m[1] === "PSS" ? "signature" : "pke"), padding: m[1] === "OAEP" ? "oaep" : m[1] === "PSS" ? "other" : "pkcs1v15" }), confidence: "medium" },
  { id: "py.pycryptodome.rsa", langs: ["python"], re: /\bRSA\.generate\s*\(\s*(?:bits\s*=\s*)?(\d{3,5})?/g, algo: (m) => A.rsa(num(m[1])) },
  { id: "py.pycryptodome.rsa.import", langs: ["python"], re: /\bRSA\.(?:import_key|importKey)\s*\(/g, algo: () => A.rsa(), confidence: "medium" },
  { id: "py.pycryptodome.ecc", langs: ["python"], re: /\bECC\.generate\s*\(\s*curve\s*=\s*['"]([\w-]+)['"]/g, algo: (m) => A.ec(curve(m[1])) },
  { id: "py.pycryptodome.dsa", langs: ["python"], re: /\bDSA\.generate\s*\(\s*(\d{3,5})?/g, algo: (m) => A.dsa(num(m[1])) },
  { id: "py.pycryptodome.pkcs1", langs: ["python"], re: /\b(pkcs1_15|PKCS1_v1_5|PKCS1_OAEP|pss)\.new\s*\(/g, algo: (m) => m[1] === "PKCS1_OAEP" ? { ...A.rsa(), padding: "oaep" } : A.rsaSig(undefined, undefined, m[1] === "pss" ? "pss" : "pkcs1v15"), confidence: "medium" },
  { id: "py.pycryptodome.cipher", langs: ["python"], re: /\b(DES3|DES|ARC4|Blowfish)\.new\s*\(/g, algo: (m) => (m[1] === "DES3" ? A.tdes() : m[1] === "DES" ? A.des() : m[1] === "ARC4" ? A.rc4() : A.blowfish()) },
  { id: "py.aes.mode", langs: ["python"], re: /\bAES\.new\s*\([^)\n]*AES\.MODE_(\w+)/g, algo: (m) => A.aes(undefined, m[1].toLowerCase()) },
  { id: "py.cryptography.cipher", langs: ["python"], re: /\balgorithms\.(TripleDES|Blowfish|ARC4|CAST5|IDEA|SEED)\s*\(/g, algo: (m) => (m[1] === "TripleDES" ? A.tdes() : m[1] === "ARC4" ? A.rc4() : m[1] === "Blowfish" ? A.blowfish() : A.other(m[1], "block-cipher")) },
  { id: "py.cryptography.ecb", langs: ["python"], re: /\bmodes\.ECB\s*\(/g, algo: () => A.aes(undefined, "ecb") },
  { id: "py.hashlib", langs: ["python"], re: /\bhashlib\.(md5|sha1|sha224|sha256|sha384|sha512|sha3_256|sha3_512)\s*\((?![^)\n]*usedforsecurity\s*=\s*False)/g, algo: (m) => A.hash(m[1]) },
  { id: "py.hashlib.new", langs: ["python"], re: /\bhashlib\.new\s*\(\s*['"](md5|sha1|sha256|sha512)['"](?![^)\n]*usedforsecurity\s*=\s*False)/gi, algo: (m) => A.hash(m[1]) },
  { id: "py.hashlib.bare", langs: ["python"], re: /(?<![\w.])(md5|sha1)\s*\(/g, requires: /^\s*from\s+hashlib\s+import\s+[^\n]*\b(md5|sha1)\b/m, algo: (m) => A.hash(m[1]), confidence: "medium" },
  { id: "py.nacl.signing", langs: ["python"], re: /\bnacl\.signing\.(SigningKey|VerifyKey)\b/g, algo: () => A.ed25519() },
  { id: "py.hashes", langs: ["python"], re: /\bhashes\.(MD5|SHA1|SHA224|SHA256|SHA384|SHA512|SHA3_256)\s*\(/g, algo: (m) => A.hash(m[1]) },
  { id: "py.hmac", langs: ["python"], re: /\bhmac\.new\s*\([^)\n]*(?:hashlib\.|digestmod\s*=\s*['"]?)(md5|sha1|sha256|sha512)/g, algo: (m) => A.hmac(m[1]) },
  { id: "py.paramiko", langs: ["python"], re: /\b(RSAKey|DSSKey|ECDSAKey|Ed25519Key)\.generate\s*\(\s*(?:bits\s*=\s*)?(\d{3,5})?/g, algo: (m) => (m[1] === "RSAKey" ? A.rsa(num(m[2])) : m[1] === "DSSKey" ? A.dsa(num(m[2])) : m[1] === "ECDSAKey" ? A.ecdsa() : A.ed25519()) },
  { id: "py.ssl.protocol", langs: ["python"], re: /\bssl\.PROTOCOL_(TLSv1_1|TLSv1_2|TLSv1|SSLv3|SSLv2)\b/g, algo: (m) => tls(m[1]), asset: "protocol" },
  { id: "py.ssl.minversion", langs: ["python"], re: /\bTLSVersion\.(TLSv1_1|TLSv1_2|TLSv1_3|TLSv1|SSLv3)\b/g, algo: (m) => tls(m[1]), asset: "protocol" },

  // ---------- Java / Kotlin (JCA, BouncyCastle) ----------
  { id: "java.kpg", langs: ["java"], re: /KeyPairGenerator\.getInstance\s*\(\s*"([\w-]+)"/g, algo: (m, c) => javaKpg(m[1], c) },
  { id: "java.signature", langs: ["java"], re: /Signature\.getInstance\s*\(\s*"(\w+?)with(RSA|ECDSA|DSA|RSAandMGF1)(?:\/PSS)?"/gi, algo: (m) => (/rsa/i.test(m[2]) ? A.rsaSig(normHash(m[1]), undefined, /mgf1|pss/i.test(m[0]) ? "pss" : "pkcs1v15") : /ecdsa/i.test(m[2]) ? A.ecdsa(undefined, normHash(m[1])) : { ...A.dsa(), name: `DSA (${normHash(m[1])})` }) },
  { id: "java.signature.named", langs: ["java"], re: /Signature\.getInstance\s*\(\s*"(Ed25519|EdDSA|Ed448|RSASSA-PSS|ML-DSA(?:-\d+)?|SLH-DSA[\w-]*)"/g, algo: (m) => (/^ed448/i.test(m[1]) ? A.ed448() : /^ed/i.test(m[1]) ? A.ed25519() : /^RSASSA/.test(m[1]) ? A.rsaSig(undefined, undefined, "pss") : /^ML-DSA/.test(m[1]) ? A.mldsa(num(m[1].match(/(\d+)/)?.[1])) : A.slhdsa()) },
  { id: "java.cipher", langs: ["java"], re: /Cipher\.getInstance\s*\(\s*"([^"]+)"/g, algo: (m) => cipher(m[1]) },
  { id: "java.keyagreement", langs: ["java"], re: /KeyAgreement\.getInstance\s*\(\s*"(ECDH|DH|DiffieHellman|X25519|XDH|X448)"/g, algo: (m) => (/^ECDH$/.test(m[1]) ? A.ecdh() : /^(DH|DiffieHellman)$/.test(m[1]) ? A.dh() : m[1] === "X448" ? A.x448() : A.x25519()) },
  { id: "java.digest", langs: ["java"], re: /MessageDigest\.getInstance\s*\(\s*"([\w-]+)"/g, algo: (m) => A.hash(m[1]) },
  { id: "java.mac", langs: ["java"], re: /Mac\.getInstance\s*\(\s*"Hmac(\w+)"/g, algo: (m) => A.hmac(m[1]) },
  { id: "java.keyfactory", langs: ["java"], re: /KeyFactory\.getInstance\s*\(\s*"(RSA|EC|DSA|DH)"/g, algo: (m) => (m[1] === "RSA" ? A.rsa() : m[1] === "EC" ? A.ec() : m[1] === "DSA" ? A.dsa() : A.dh()), confidence: "medium" },
  { id: "java.sslcontext", langs: ["java"], re: /SSLContext\.getInstance\s*\(\s*"(SSLv3|TLSv1\.1|TLSv1\.2|TLSv1\.3|TLSv1)"/g, algo: (m) => tls(m[1]), asset: "protocol" },
  { id: "java.bc.pqc", langs: ["java"], re: /\b(MLKEMParameterSpec|MLDSAParameterSpec|SLHDSAParameterSpec)\.(\w+)/g, algo: (m) => (m[1].startsWith("MLKEM") ? A.mlkem(num(m[2].match(/(\d+)/)?.[1])) : m[1].startsWith("MLDSA") ? A.mldsa(num(m[2].match(/(\d+)/)?.[1])) : A.slhdsa()) },
  { id: "java.jwt", langs: ["java"], re: /\b(?:SignatureAlgorithm|SIG)\.(RS|PS|ES)(256|384|512)\b/g, algo: (m) => jwt(m[1], m[2]) },

  // ---------- JavaScript / TypeScript (Node crypto, WebCrypto, jsonwebtoken, node-forge) ----------
  { id: "js.keygen", langs: ["js"], re: /generateKeyPair(?:Sync)?\s*\(\s*['"`]([\w-]+)['"`]/g, algo: (m, c) => {
    const t = m[1].toLowerCase();
    if (t === "rsa" || t === "rsa-pss") return A.rsa(keySize(c, /modulusLength\s*:\s*(\d{3,5})/, 4));
    if (t === "ec") return A.ec(curve(c.near(/namedCurve\s*:\s*['"`]([\w-]+)['"`]/, 4)?.[1]));
    if (t === "dsa") return A.dsa(keySize(c, /modulusLength\s*:\s*(\d{3,5})/, 4));
    if (t === "dh") return A.dh(keySize(c, /primeLength\s*:\s*(\d{3,5})/, 4));
    if (t === "ed25519") return A.ed25519();
    if (t === "ed448") return A.ed448();
    if (t === "x25519") return A.x25519();
    if (t === "x448") return A.x448();
    if (t.startsWith("ml-kem")) return A.mlkem(num(t.match(/(\d+)/)?.[1]));
    if (t.startsWith("ml-dsa")) return A.mldsa(num(t.match(/(\d+)/)?.[1]));
    return null;
  } },
  { id: "js.ecdh", langs: ["js"], re: /createECDH\s*\(\s*['"`]([\w-]+)['"`]/g, algo: (m) => A.ecdh(curve(m[1])) },
  { id: "js.dh", langs: ["js"], re: /createDiffieHellman(?:Group)?\s*\(\s*(?:['"`](modp\d+)['"`]|(\d{3,5}))?/g, algo: (m) => A.dh(m[1] ? MODP[m[1]] : num(m[2])) },
  { id: "js.sign", langs: ["js"], re: /\bcreate(?:Sign|Verify)\s*\(\s*['"`]([\w-]+)['"`]/g, algo: (m) => {
    const s = m[1].toUpperCase();
    const h = normHash(s.replace(/^(RSA|ECDSA|DSA)-?/, ""));
    if (s.startsWith("RSA")) return A.rsaSig(h);
    return { name: `Signature with createSign (RSA, DSA or ECDSA key, ${h})`, base: "PK-SIG", primitive: "signature" };
  } },
  { id: "js.rsa.pke", langs: ["js"], re: /\b(?:crypto\.)?(publicEncrypt|privateDecrypt)\s*\(/g, algo: () => A.rsa(), confidence: "medium" },
  { id: "js.hash", langs: ["js"], re: /\bcreateHash\s*\(\s*['"`]([\w-]+)['"`]/g, algo: (m) => A.hash(m[1]) },
  { id: "js.hmac", langs: ["js"], re: /\bcreateHmac\s*\(\s*['"`]([\w-]+)['"`]/g, algo: (m) => A.hmac(m[1]) },
  { id: "js.cipher", langs: ["js"], re: /\bcreate(?:Cipheriv|Decipheriv)\s*\(\s*['"`]([\w-]+)['"`]/g, algo: (m) => cipher(m[1]) },
  { id: "js.webcrypto", langs: ["js"], re: /\bname\s*:\s*['"`](RSA-OAEP|RSASSA-PKCS1-v1_5|RSA-PSS|ECDSA|ECDH|Ed25519|X25519|AES-GCM|AES-CBC|AES-CTR|ML-KEM-\d+|ML-DSA-\d+)['"`]/g, algo: (m, c) => webCrypto(m[1], c) },
  { id: "js.forge.rsa", langs: ["js"], re: /\bpki\.rsa\.generateKeyPair\s*\(\s*(?:\{\s*bits\s*:\s*)?(\d{3,5})?/g, algo: (m) => A.rsa(num(m[1])) },
  { id: "js.tls.version", langs: ["js"], re: /\b(?:minVersion|maxVersion)\s*:\s*['"`](TLSv1\.1|TLSv1\.2|TLSv1\.3|TLSv1)['"`]|\bsecureProtocol\s*:\s*['"`](SSLv3|TLSv1|TLSv1_1|TLSv1_2)_method['"`]/g, algo: (m) => tls(m[1] ?? m[2]), asset: "protocol" },
  { id: "js.tls.ecdhcurve", langs: ["js"], re: /\becdhCurve\s*:\s*['"`]([^'"`]+)['"`]/g, algo: (m) => (/mlkem/i.test(m[1]) ? A.hybridKem(m[1].split(":").find((g) => /mlkem/i.test(g))!) : A.ecdh(curve(m[1].split(":")[0]))) },

  // ---------- JWT libraries (several languages) ----------
  { id: "jwt.algorithm", langs: ["python", "js"], re: /\balgorithms?["']?\s*[:=]\s*\[?\s*["'`](RS|PS|ES)(256|384|512)["'`]/g, algo: (m) => jwt(m[1], m[2]) },

  // ---------- Go ----------
  { id: "go.rsa.keygen", langs: ["go"], re: /\brsa\.GenerateKey\s*\(\s*[^,\n]+,\s*(\d{3,5})?/g, algo: (m) => A.rsa(num(m[1])) },
  { id: "go.rsa.use", langs: ["go"], re: /\brsa\.(SignPKCS1v15|SignPSS|VerifyPKCS1v15|VerifyPSS|EncryptOAEP|DecryptOAEP|EncryptPKCS1v15|DecryptPKCS1v15)\s*\(/g, algo: (m) => (/Sign|Verify/.test(m[1]) ? A.rsaSig(undefined, undefined, /PSS/.test(m[1]) ? "pss" : "pkcs1v15") : { ...A.rsa(), padding: /OAEP/.test(m[1]) ? "oaep" : "pkcs1v15" }) },
  { id: "go.ecdsa.keygen", langs: ["go"], re: /\becdsa\.GenerateKey\s*\(\s*elliptic\.(P224|P256|P384|P521)\s*\(/g, algo: (m) => A.ecdsa(GO_CURVE[m[1]]) },
  { id: "go.ecdsa.use", langs: ["go"], re: /\becdsa\.(Sign|SignASN1|Verify|VerifyASN1)\s*\(/g, algo: () => A.ecdsa() },
  { id: "go.elliptic", langs: ["go"], re: /\belliptic\.(P224|P256|P384|P521)\s*\(\s*\)/g, algo: (m) => A.ec(GO_CURVE[m[1]]), confidence: "medium" },
  { id: "go.ecdh", langs: ["go"], re: /\becdh\.(P256|P384|P521|X25519)\s*\(\s*\)/g, algo: (m) => (m[1] === "X25519" ? A.x25519() : A.ecdh(GO_CURVE[m[1]])) },
  { id: "go.ed25519", langs: ["go"], re: /\bed25519\.(GenerateKey|Sign|NewKeyFromSeed)\s*\(/g, algo: () => A.ed25519() },
  { id: "go.dsa", langs: ["go"], re: /\bdsa\.(GenerateParameters|GenerateKey|Sign)\s*\(/g, algo: (_, c) => A.dsa(num(c.near(/dsa\.L(\d{4})N/, 3)?.[1])) },
  { id: "go.hash", langs: ["go"], re: /\b(md5|sha1|sha256|sha512)\.(New|Sum|Sum256|Sum512|Sum384)\s*\(/g, algo: (m) => A.hash(m[1]) },
  { id: "go.cipher", langs: ["go"], re: /\b(des\.NewCipher|des\.NewTripleDESCipher|rc4\.NewCipher)\s*\(/g, algo: (m) => (m[1].includes("Triple") ? A.tdes() : m[1].startsWith("rc4") ? A.rc4() : A.des()) },
  { id: "go.tls.version", langs: ["go"], re: /\btls\.Version(SSL30|TLS10|TLS11|TLS12|TLS13)\b/g, algo: (m) => tls(m[1].replace("SSL30", "SSLv3").replace(/^TLS/, "")), asset: "protocol" },
  { id: "go.tls.hybrid", langs: ["go"], re: /\btls\.(X25519MLKEM768|SecP256r1MLKEM768|SecP384r1MLKEM1024)\b/g, algo: (m) => A.hybridKem(m[1]) },
  { id: "go.tls.curve", langs: ["go"], re: /\btls\.(CurveP256|CurveP384|CurveP521|X25519)\b/g, algo: (m) => (m[1] === "X25519" ? A.x25519() : A.ecdh(GO_CURVE[m[1].replace("Curve", "")])), confidence: "medium" },
  { id: "go.mlkem", langs: ["go"], re: /\bmlkem\.(GenerateKey768|GenerateKey1024|NewDecapsulationKey768|NewDecapsulationKey1024|NewEncapsulationKey768)\s*\(/g, algo: (m) => A.mlkem(num(m[1].match(/(\d+)/)?.[1])) },
  { id: "go.jwt", langs: ["go"], re: /\bSigningMethod(RS|PS|ES)(256|384|512)\b/g, algo: (m) => jwt(m[1], m[2]) },
  { id: "go.import", langs: ["go"], re: /^\s*(?:import\s+)?(?:\w+\s+)?"crypto\/(rsa|ecdsa|dsa|ecdh|ed25519|md5|sha1|des|rc4|elliptic)"/gm, importOnly: true, confidence: "low", algo: (m) => ({ rsa: A.rsa(), ecdsa: A.ecdsa(), dsa: A.dsa(), ecdh: A.ecdh(), ed25519: A.ed25519(), md5: A.hash("md5"), sha1: A.hash("sha1"), des: A.des(), rc4: A.rc4(), elliptic: A.ec() })[m[1]] ?? null, message: "Package imported; no direct call matched in this file." },

  // ---------- C# / .NET ----------
  { id: "cs.rsa", langs: ["csharp"], re: /\bRSA\.Create\s*\(\s*(\d{3,5})?|\bnew\s+RSACryptoServiceProvider\s*\(\s*(\d{3,5})?|\bnew\s+RSACng\s*\(\s*(\d{3,5})?/g, algo: (m, c) => A.rsa(num(m[1] ?? m[2] ?? m[3]) ?? keySize(c, /\.KeySize\s*=\s*(\d{3,5})/, 4)) },
  { id: "cs.ecdsa", langs: ["csharp"], re: /\bECDsa\.Create\s*\(\s*(?:ECCurve\.NamedCurves\.(\w+))?|\bnew\s+ECDsaCng\s*\(/g, algo: (m) => A.ecdsa(m[1] ? CS_CURVE[m[1]] : undefined) },
  { id: "cs.ecdh", langs: ["csharp"], re: /\bECDiffieHellman\.Create\s*\(\s*(?:ECCurve\.NamedCurves\.(\w+))?/g, algo: (m) => A.ecdh(m[1] ? CS_CURVE[m[1]] : undefined) },
  { id: "cs.dsa", langs: ["csharp"], re: /\bDSA\.Create\s*\(\s*(\d{3,5})?|\bnew\s+DSACryptoServiceProvider\s*\(\s*(\d{3,5})?/g, algo: (m) => A.dsa(num(m[1] ?? m[2])) },
  { id: "cs.hash", langs: ["csharp"], re: /\b(MD5|SHA1|SHA256|SHA384|SHA512)\.(Create|HashData)\s*\(|\bnew\s+(MD5CryptoServiceProvider|SHA1Managed|SHA1CryptoServiceProvider|SHA256Managed)\s*\(/g, algo: (m) => A.hash((m[1] ?? m[3]).replace(/CryptoServiceProvider|Managed/, "")) },
  { id: "cs.hmac", langs: ["csharp"], re: /\bnew\s+HMAC(MD5|SHA1|SHA256|SHA384|SHA512)\s*\(/g, algo: (m) => A.hmac(m[1]) },
  { id: "cs.cipher", langs: ["csharp"], re: /\b(TripleDES|DES|RC2|Aes)\.Create\s*\(|\bnew\s+(TripleDESCryptoServiceProvider|DESCryptoServiceProvider|RC2CryptoServiceProvider|RijndaelManaged|AesManaged)\s*\(/g, algo: (m) => {
    const n = m[1] ?? m[2];
    if (/^TripleDES/.test(n)) return A.tdes();
    if (/^DES/.test(n)) return A.des();
    if (/^RC2/.test(n)) return A.other("RC2", "block-cipher");
    return A.aes();
  }, confidence: "medium" },
  { id: "cs.ecb", langs: ["csharp"], re: /\bCipherMode\.ECB\b/g, algo: () => A.aes(undefined, "ecb") },
  { id: "cs.tls", langs: ["csharp"], re: /\b(?:SslProtocols|SecurityProtocolType)\.(Ssl2|Ssl3|Tls13|Tls12|Tls11|Tls)\b/g, algo: (m) => tls(m[1].replace(/^Ssl/, "SSLv").replace(/^Tls$/, "1.0").replace(/^Tls/, "")), asset: "protocol" },
  { id: "cs.pqc", langs: ["csharp"], re: /\b(MLKem|MLDsa|SlhDsa)\.(GenerateKey|Import\w*)\s*\(\s*(?:\w+Algorithm\.(\w+))?/g, algo: (m) => (m[1] === "MLKem" ? A.mlkem(num(m[3]?.match(/(\d+)/)?.[1])) : m[1] === "MLDsa" ? A.mldsa(num(m[3]?.match(/(\d+)/)?.[1])) : A.slhdsa()) },
  { id: "cs.jwt", langs: ["csharp"], re: /\bSecurityAlgorithms\.(RsaSha|RsaSsaPssSha|EcdsaSha)(256|384|512)\b/g, algo: (m) => jwt(m[1], m[2]) },
];

/** Algorithms that are one asset when they appear on the same line (e.g. ecdsa.GenerateKey(elliptic.P256())). */
const FAMILY_GROUP: Record<string, string> = { EC: "ECC", ECDSA: "ECC", ECDH: "ECC" };

/** Run the code rules for one file. `original` is the raw text (for line numbers and redacted snippets). */
export function scanCode(file: string, original: string, redacted: string): Omit<Finding, "id">[] {
  const lang = langOf(file);
  if (!lang) return [];
  const stripped = stripComments(original, lang === "python" ? "python" : "c");
  const lines = stripped.split("\n");
  const shown = redacted.split("\n");
  const lineStarts: number[] = [0];
  for (let i = 0; i < stripped.length; i++) if (stripped[i] === "\n") lineStarts.push(i + 1);
  const lineAt = (idx: number) => { let lo = 0, hi = lineStarts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (lineStarts[mid] <= idx) lo = mid; else hi = mid - 1; } return lo; };

  const out: (Omit<Finding, "id"> & { importOnly?: boolean })[] = [];
  for (const rule of CODE_RULES) {
    if (!rule.langs.includes(lang)) continue;
    if (rule.requires && !rule.requires.test(stripped)) continue;
    for (const m of stripped.matchAll(rule.re)) {
      const li = lineAt(m.index!);
      const ctx: Ctx = { near: (re, n = 8) => { for (let k = li; k <= Math.min(lines.length - 1, li + n); k++) { const r = lines[k].match(re); if (r) return r.slice(1).some((x) => x !== undefined) ? [r[0], ...r.slice(1).filter((x) => x !== undefined)] as unknown as RegExpMatchArray : r; } return null; } };
      const algo = rule.algo(m, ctx);
      if (!algo) continue;
      out.push({ ...algoFinding({ ruleId: rule.id, detector: `code/${lang}`, file, line: li + 1, snippet: snippet(shown[li] ?? ""), algo, confidence: rule.confidence ?? "high", message: rule.message, asset: rule.asset }), importOnly: rule.importOnly });
    }
  }
  // One finding per line and algorithm family: the first (most specific) rule wins.
  const seen = new Set<string>();
  const usageBases = new Set(out.filter((f) => !f.importOnly).map((f) => f.algorithm!.base));
  return out.filter((f) => {
    if (f.importOnly && usageBases.has(f.algorithm!.base)) return false;
    const k = `${f.line}|${FAMILY_GROUP[f.algorithm!.base] ?? f.algorithm!.base}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).map(({ importOnly: _i, ...f }) => f);
}
