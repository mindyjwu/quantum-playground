import { A, algoFinding, curve, normHash } from "../catalog.ts";
import { snippet } from "../redact.ts";
import type { Algo, Confidence, Finding } from "../types.ts";
import { stripComments } from "./strip.ts";

export type Lang = "python" | "java" | "js" | "go" | "csharp" | "rust" | "c" | "php" | "ruby" | "swift" | "objc" | "dart";

export function langOf(path: string): Lang | null {
  const ext = path.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];
  switch (ext) {
    case "py": return "python";
    case "java": case "kt": case "kts": case "scala": return "java";
    case "js": case "mjs": case "cjs": case "jsx": case "ts": case "tsx": case "mts": case "cts": return "js";
    case "go": return "go";
    case "cs": return "csharp";
    case "rs": return "rust";
    case "c": case "h": case "cc": case "cpp": case "cxx": case "hpp": case "hh": case "hxx": return "c";
    case "php": return "php";
    case "rb": case "rake": return "ruby";
    case "swift": return "swift";
    case "m": case "mm": return "objc";
    case "dart": return "dart";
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
/** Version constants such as TLS1_2, TLS12, TLS1 or SSL3 (OpenSSL, rustls, Ruby). */
const tlsConst = (v: string): Algo => (v === "SSL3" ? tls("SSLv3") : tls(v.replace(/^TLS/, "TLSv")));
const keySize = (ctx: Ctx, re: RegExp, n = 8) => num(ctx.near(re, n)?.[1]);

function javaKpg(alg: string, ctx: Ctx): Algo | null {
  const a = alg.toUpperCase();
  const size = keySize(ctx, /\.initialize\s*\(\s*(\d{3,5})|KeyGenParameterSpec\s*\(\s*(\d{3,5})|\.setKeySize\s*\(\s*(\d{3,5})/);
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
  { id: "jwt.algorithm", langs: ["python", "js", "ruby"], re: /\balgorithms?["']?\s*[:=]\s*\[?\s*["'`](RS|PS|ES)(256|384|512)["'`]/g, algo: (m) => jwt(m[1], m[2]) },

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

  // ---------- Rust (RustCrypto, ring, dalek, openssl crate, rustls) ----------
  { id: "rust.rsa.keygen", langs: ["rust"], re: /\bRsaPrivateKey::new\s*\(\s*[^,\n]+,\s*(\d{3,5})?/g, algo: (m) => A.rsa(num(m[1])) },
  { id: "rust.rsa.padding", langs: ["rust"], re: /(?<!^[ \t]*(?:pub\s+)?use\b[^;\n]*)\b(Pkcs1v15Encrypt|Pkcs1v15Sign|Oaep|Pss)\b(?:\s*(?:::new\w*|::<|\{|[,)]))/gm, requires: /\brsa::/, algo: (m) => (/Sign|Pss/.test(m[1]) ? A.rsaSig(undefined, undefined, m[1] === "Pss" ? "pss" : "pkcs1v15") : { ...A.rsa(), padding: m[1] === "Oaep" ? "oaep" : "pkcs1v15" }), confidence: "medium" },
  { id: "rust.ecc", langs: ["rust"], re: /\b(p256|p384|p521|k256)::(ecdsa|ecdh)::/g, algo: (m) => { const c = { p256: "nist/P-256", p384: "nist/P-384", p521: "nist/P-521", k256: "secg/secp256k1" }[m[1]]; return m[2] === "ecdsa" ? A.ecdsa(c) : A.ecdh(c); } },
  { id: "rust.ring.signature", langs: ["rust"], re: /\bsignature::(RSA_PKCS1_\w+?|RSA_PSS_\w+?|ECDSA_(P256|P384)_SHA(256|384)_\w+?|ED25519)\b/g, algo: (m) => (m[1] === "ED25519" ? A.ed25519() : m[2] ? A.ecdsa(m[2] === "P256" ? "nist/P-256" : "nist/P-384", `SHA-${m[3]}`) : A.rsaSig(normHash(m[1].match(/SHA(\d+)/)?.[0] ?? ""), undefined, /PSS/.test(m[1]) ? "pss" : "pkcs1v15")) },
  { id: "rust.ring.keypair", langs: ["rust"], re: /\b(Ed25519KeyPair|EcdsaKeyPair|RsaKeyPair)::(?:generate_pkcs8|from_pkcs8|from_der)\s*\(/g, algo: (m) => (m[1] === "Ed25519KeyPair" ? A.ed25519() : m[1] === "EcdsaKeyPair" ? A.ecdsa() : A.rsaSig()) },
  { id: "rust.ring.agreement", langs: ["rust"], re: /\bagreement::(X25519|ECDH_P256|ECDH_P384)\b/g, algo: (m) => (m[1] === "X25519" ? A.x25519() : A.ecdh(m[1] === "ECDH_P256" ? "nist/P-256" : "nist/P-384")) },
  { id: "rust.dalek.ed25519", langs: ["rust"], re: /\bSigningKey::(?:generate|from_bytes)\s*\(/g, requires: /\bed25519_dalek\b/, algo: () => A.ed25519() },
  { id: "rust.dalek.x25519", langs: ["rust"], re: /\b(?:EphemeralSecret|StaticSecret|ReusableSecret)::(?:random_from_rng|random|new)\s*\(/g, requires: /\bx25519_dalek\b/, algo: () => A.x25519() },
  { id: "rust.hash", langs: ["rust"], re: /\b(Md5|Sha1|Sha256|Sha384|Sha512)::(?:new|digest)\s*\(|\bmd5::compute\s*\(/g, algo: (m) => A.hash(m[1] ?? "md5") },
  { id: "rust.hmac", langs: ["rust"], re: /\bHmac\s*<\s*(Md5|Sha1|Sha256|Sha384|Sha512)\s*>/g, algo: (m) => A.hmac(m[1]) },
  { id: "rust.openssl.pkey", langs: ["rust"], re: /\b(Rsa|Dsa)::generate\s*\(\s*(\d{3,5})?|\bEcKey::generate\s*\(|\bPKey::generate_(ed25519|x25519|ed448|x448)\s*\(/g, algo: (m, c) => (m[1] === "Rsa" ? A.rsa(num(m[2])) : m[1] === "Dsa" ? A.dsa(num(m[2])) : m[3] ? ({ ed25519: A.ed25519(), x25519: A.x25519(), ed448: A.ed448(), x448: A.x448() } as Record<string, Algo>)[m[3]] : A.ec(curve(c.near(/Nid::(X9_62_PRIME256V1|SECP384R1|SECP521R1)/, 4)?.[1]?.replace(/^X9_62_/, "")))) },
  { id: "rust.openssl.digest", langs: ["rust"], re: /\bMessageDigest::(md5|sha1|sha256|sha384|sha512)\s*\(\s*\)/g, algo: (m) => A.hash(m[1]) },
  { id: "rust.openssl.cipher", langs: ["rust"], re: /\bCipher::(des_ede3_cbc|des_ede3|des_cbc|des_ecb|rc4|bf_cbc|bf_ecb|aes_(?:128|192|256)_ecb)\s*\(\s*\)/g, algo: (m) => cipher(m[1].replace(/_/g, "-")) },
  { id: "rust.tls.version", langs: ["rust"], re: /\bSslVersion::(SSL3|TLS1_1|TLS1_2|TLS1_3|TLS1)\b|\brustls::version::(TLS12|TLS13)\b/g, algo: (m) => tlsConst(m[1] ?? m[2]), asset: "protocol" },
  { id: "rust.mlkem", langs: ["rust"], re: /\bMlKem(512|768|1024)\b/g, algo: (m) => A.mlkem(num(m[1])) },
  { id: "rust.jwt", langs: ["rust"], re: /\bAlgorithm::(RS|PS|ES)(256|384|512)\b/g, requires: /\bjsonwebtoken\b/, algo: (m) => jwt(m[1], m[2]) },

  // ---------- C / C++ (OpenSSL, libsodium) ----------
  { id: "c.openssl.rsa", langs: ["c", "objc"], re: /\bRSA_generate_key(_ex)?\s*\(([^)\n]*)/g, algo: (m) => A.rsa(num((m[1] ? m[2].split(",")[1] : m[2].split(",")[0])?.trim().match(/^(\d{3,5})$/)?.[1])) },
  { id: "c.openssl.evp", langs: ["c", "objc"], re: /\bEVP_PKEY_(?:CTX_new_id\s*\(\s*|Q_keygen\s*\([^,\n]*,[^,\n]*,\s*)EVP_PKEY_(RSA|RSA_PSS|EC|DSA|DH|ED25519|ED448|X25519|X448)\b|\bEVP_PKEY_(?:Q_keygen\s*\([^,\n]*,[^,\n]*,\s*|CTX_new_from_name\s*\([^,\n]*,\s*)"([\w-]+)"/g, algo: (m, c) => {
    const t = (m[1] ?? m[2]).toUpperCase().replace(/_/g, "-");
    if (t.startsWith("RSA")) return A.rsa(keySize(c, /set_rsa_keygen_bits\s*\([^,\n]+,\s*(\d{3,5})|"RSA"\s*,\s*\(size_t\)\s*(\d{3,5})|"RSA"\s*,\s*(\d{3,5})/, 6));
    if (t === "EC") return A.ec(curve(c.near(/NID_(?:X9_62_)?(\w+)|"(P-\d{3}|prime256v1|secp\d{3}r1)"/, 6)?.[1]));
    if (t === "DSA") return A.dsa(keySize(c, /set_dsa_paramgen_bits\s*\([^,\n]+,\s*(\d{3,5})/, 6));
    if (t === "DH") return A.dh(keySize(c, /set_dh_paramgen_prime_len\s*\([^,\n]+,\s*(\d{3,5})/, 6));
    if (t === "ED25519") return A.ed25519();
    if (t === "ED448") return A.ed448();
    if (t === "X25519") return A.x25519();
    if (t === "X448") return A.x448();
    if (t.startsWith("ML-KEM")) return A.mlkem(num(t.match(/(\d+)/)?.[1]));
    if (t.startsWith("ML-DSA")) return A.mldsa(num(t.match(/(\d+)/)?.[1]));
    if (t.startsWith("SLH-DSA")) return A.slhdsa();
    return null;
  } },
  { id: "c.openssl.ec", langs: ["c", "objc"], re: /\bEC_KEY_new_by_curve_name\s*\(\s*NID_(?:X9_62_)?(\w+)/g, algo: (m) => A.ec(curve(m[1])) },
  { id: "c.openssl.ecdsa", langs: ["c", "objc"], re: /\bECDSA_(?:do_)?(?:sign|verify)\s*\(/g, algo: () => A.ecdsa() },
  { id: "c.openssl.ecdh", langs: ["c", "objc"], re: /\bECDH_compute_key\s*\(/g, algo: () => A.ecdh() },
  { id: "c.openssl.dh", langs: ["c", "objc"], re: /\bDH_generate_parameters(?:_ex)?\s*\(\s*(?:[^,\n]+,\s*)?(\d{3,5})?/g, algo: (m) => A.dh(num(m[1])) },
  { id: "c.openssl.dsa", langs: ["c", "objc"], re: /\bDSA_generate_parameters(?:_ex)?\s*\(\s*(?:[^,\n]+,\s*)?(\d{3,5})?/g, algo: (m) => A.dsa(num(m[1])) },
  { id: "c.openssl.rsa.use", langs: ["c", "objc"], re: /\bRSA_(public_encrypt|private_decrypt|sign|verify)\s*\(/g, algo: (m) => (/sign|verify/.test(m[1]) ? A.rsaSig() : A.rsa()), confidence: "medium" },
  { id: "c.openssl.digest", langs: ["c", "objc"], re: /\bEVP_(md5|sha1|sha224|sha256|sha384|sha512)\s*\(\s*\)|\b(MD5|SHA1)(?:_Init)?\s*\(/g, algo: (m) => A.hash(m[1] ?? m[2]) },
  { id: "c.openssl.cipher", langs: ["c", "objc"], re: /\bEVP_(des_ede3_cbc|des_ede3|des_cbc|des_ecb|rc4|bf_cbc|bf_ecb|aes_(?:128|192|256)_ecb)\s*\(\s*\)/g, algo: (m) => cipher(m[1].replace(/_/g, "-")) },
  { id: "c.openssl.tls", langs: ["c", "objc"], re: /\b(SSLv3|TLSv1|TLSv1_1|TLSv1_2)_(?:client_|server_)?method\s*\(|\bSSL_CTX_set_(?:min|max)_proto_version\s*\([^,\n]+,\s*(SSL3|TLS1|TLS1_1|TLS1_2|TLS1_3)_VERSION/g, algo: (m) => (m[1] ? tls(m[1]) : tlsConst(m[2])), asset: "protocol" },
  { id: "c.openssl.groups", langs: ["c", "objc"], re: /\bSSL(?:_CTX)?_set1_(?:groups|curves)_list\s*\([^,\n]+,\s*"([^"]+)"/g, algo: (m) => (/mlkem/i.test(m[1]) ? A.hybridKem(m[1].split(":").find((g) => /mlkem/i.test(g))!) : A.ecdh(curve(m[1].split(":")[0]))) },
  { id: "c.sodium", langs: ["c", "objc"], re: /\bcrypto_(sign(?:_ed25519)?_(?:keypair|seed_keypair|detached)|box_(?:keypair|easy)|kx_keypair|scalarmult(?:_curve25519)?)\s*\(/g, algo: (m) => (m[1].startsWith("sign") ? A.ed25519() : A.x25519()) },

  // ---------- PHP (OpenSSL extension, hash, phpseclib, sodium, firebase/php-jwt) ----------
  { id: "php.openssl.pkey", langs: ["php"], re: /\bopenssl_pkey_new\s*\(/g, algo: (_, c) => {
    const t = c.near(/OPENSSL_KEYTYPE_(RSA|EC|DSA|DH)/, 6)?.[1] ?? "RSA";
    const bits = keySize(c, /["']private_key_bits["']\s*=>\s*(\d{3,5})/, 6);
    if (t === "EC") return A.ec(curve(c.near(/["']curve_name["']\s*=>\s*["']([\w-]+)["']/, 6)?.[1]));
    return t === "DSA" ? A.dsa(bits) : t === "DH" ? A.dh(bits) : A.rsa(bits);
  } },
  { id: "php.openssl.pke", langs: ["php"], re: /\bopenssl_(public_encrypt|private_decrypt|private_encrypt|public_decrypt)\s*\(/g, algo: () => A.rsa(), confidence: "medium" },
  { id: "php.openssl.sign", langs: ["php"], re: /\bopenssl_(?:sign|verify)\s*\((?:[^\n]*?OPENSSL_ALGO_(MD5|SHA1|SHA256|SHA384|SHA512))?/g, algo: (m) => ({ name: `Signature with openssl_sign (RSA, DSA or ECDSA key${m[1] ? `, ${normHash(m[1])}` : ""})`, base: "PK-SIG", primitive: "signature" }) },
  { id: "php.openssl.cipher", langs: ["php"], re: /\bopenssl_(?:encrypt|decrypt)\s*\([^,\n]+,\s*["']([\w-]+)["']/g, algo: (m) => cipher(m[1]) },
  { id: "php.hash", langs: ["php"], re: /(?<![\w$>:])(?<!function\s+)(md5|sha1)(?:_file)?\s*\(|\bhash(?:_file|_init)?\s*\(\s*["'](md5|sha1|sha256|sha384|sha512)["']/gi, algo: (m) => A.hash(m[1] ?? m[2]), confidence: "medium" },
  { id: "php.hmac", langs: ["php"], re: /\bhash_hmac(?:_file)?\s*\(\s*["'](md5|sha1|sha256|sha384|sha512)["']/gi, algo: (m) => A.hmac(m[1]) },
  { id: "php.phpseclib", langs: ["php"], re: /\b(RSA|EC|DSA)::createKey\s*\(\s*(?:(\d{3,5})|["']([\w-]+)["'])?/g, requires: /phpseclib/i, algo: (m) => (m[1] === "RSA" ? A.rsa(num(m[2])) : m[1] === "EC" ? (/^ed25519$/i.test(m[3] ?? "") ? A.ed25519() : A.ec(curve(m[3]))) : A.dsa(num(m[2]))) },
  { id: "php.sodium", langs: ["php"], re: /\bsodium_crypto_(sign_keypair|sign_detached|sign_verify_detached|sign_open|sign_seed_keypair|box_keypair|kx_keypair|scalarmult)\s*\(/g, algo: (m) => (m[1].startsWith("sign") ? A.ed25519() : A.x25519()) },
  { id: "php.jwt", langs: ["php"], re: /\b(?:JWT::(?:encode|decode)\s*\(|new\s+Key\s*\()[^\n]*?["'](RS|PS|ES)(256|384|512)["']/g, algo: (m) => jwt(m[1], m[2]) },
  { id: "php.tls", langs: ["php"], re: /\bSTREAM_CRYPTO_METHOD_(SSLv3|TLSv1_0|TLSv1_1|TLSv1_2|TLSv1_3)_(?:CLIENT|SERVER)\b|\bCURL_SSLVERSION_(SSLv3|TLSv1_0|TLSv1_1|TLSv1_2|TLSv1_3)\b/g, algo: (m) => tls((m[1] ?? m[2]).replace("TLSv1_0", "TLSv1")), asset: "protocol" },

  // ---------- Ruby (OpenSSL, Digest, RbNaCl, ruby-jwt) ----------
  { id: "rb.pkey", langs: ["ruby"], re: /\bOpenSSL::PKey::(RSA|DSA|DH)\.(?:new|generate)\s*\(?\s*(\d{3,5})?|\bOpenSSL::PKey::(EC)\.(?:generate|new)\s*\(\s*(?:["']([\w-]+)["'])?/g, algo: (m) => (m[3] === "EC" ? A.ec(curve(m[4])) : m[1] === "RSA" ? A.rsa(num(m[2])) : m[1] === "DSA" ? A.dsa(num(m[2])) : A.dh(num(m[2]))) },
  { id: "rb.pkey.generic", langs: ["ruby"], re: /\bOpenSSL::PKey\.generate_key\s*\(\s*["'](ED25519|X25519|ED448|X448|RSA|EC)["']/gi, algo: (m, c) => { const t = m[1].toUpperCase(); return t === "ED25519" ? A.ed25519() : t === "X25519" ? A.x25519() : t === "ED448" ? A.ed448() : t === "X448" ? A.x448() : t === "RSA" ? A.rsa(keySize(c, /rsa_keygen_bits["']?\s*(?:=>|:)\s*(\d{3,5})/, 3)) : A.ec(); } },
  { id: "rb.rsa.pss", langs: ["ruby"], re: /\.(?:sign|verify)_pss\s*\(/g, algo: () => A.rsaSig(undefined, undefined, "pss"), confidence: "medium" },
  { id: "rb.ecdsa", langs: ["ruby"], re: /\.dsa_(?:sign|verify)_asn1\s*\(/g, algo: () => A.ecdsa(), confidence: "medium" },
  { id: "rb.pkey.sign", langs: ["ruby"], re: /\.(?:sign|verify)\s*\(\s*OpenSSL::Digest(?:::(\w+)|\.new\s*\(\s*["'](\w+)["'])?/g, algo: (m) => ({ name: `Signature with OpenSSL::PKey (RSA, DSA or ECDSA key${m[1] ?? m[2] ? `, ${normHash(m[1] ?? m[2])}` : ""})`, base: "PK-SIG", primitive: "signature" }), confidence: "medium" },
  { id: "rb.nacl", langs: ["ruby"], re: /\b(?:RbNaCl::SigningKey|Ed25519::SigningKey)\.(?:generate|new)\b|\bRbNaCl::(?:PrivateKey|Box)\.(?:generate|new)\b/g, algo: (m) => (/Signing/.test(m[0]) ? A.ed25519() : A.x25519()) },
  { id: "rb.digest", langs: ["ruby"], re: /(?<!HMAC\.\w+\s*\(\s*(?:OpenSSL::)?)\b(?:OpenSSL::)?Digest::(MD5|SHA1|SHA256|SHA384|SHA512)\b(?=\s*[.(])|(?<!HMAC\.\w+\s*\(\s*)\bOpenSSL::Digest\.new\s*\(\s*["'](MD5|SHA1|SHA256|SHA384|SHA512)["']/g, algo: (m) => A.hash(m[1] ?? m[2]) },
  { id: "rb.hmac", langs: ["ruby"], re: /\bOpenSSL::HMAC\.(?:hexdigest|digest|base64digest|new)\s*\(\s*(?:["'](\w+)["']|OpenSSL::Digest(?:::(\w+)|\.new\s*\(\s*["'](\w+)["']))/g, algo: (m) => A.hmac(m[1] ?? m[2] ?? m[3]) },
  { id: "rb.cipher", langs: ["ruby"], re: /\bOpenSSL::Cipher(?:::Cipher)?\.new\s*\(\s*["']([\w-]+)["']/g, algo: (m) => cipher(m[1]) },
  { id: "rb.tls", langs: ["ruby"], re: /\b(?:ssl_version|min_version|max_version)\s*=\s*:?["']?(SSLv3|TLSv1_1|TLSv1_2|TLSv1)\b|\bOpenSSL::SSL::(SSL3|TLS1|TLS1_1|TLS1_2|TLS1_3)_VERSION\b/g, algo: (m) => (m[1] ? tls(m[1]) : tlsConst(m[2])), asset: "protocol" },
  { id: "rb.jwt", langs: ["ruby"], re: /\bJWT\.(?:encode|decode)\s*\([^\n]*?["'](RS|PS|ES)(256|384|512)["']/g, algo: (m) => jwt(m[1], m[2]) },

  // ---------- Android Keystore (Java and Kotlin) ----------
  { id: "android.kpg", langs: ["java"], re: /KeyPairGenerator\.getInstance\s*\(\s*KeyProperties\.KEY_ALGORITHM_(RSA|EC)\b/g, algo: (m, c) => javaKpg(m[1], c) },
  { id: "android.digest", langs: ["java"], re: /\bKeyProperties\.DIGEST_(MD5|SHA1)\b/g, algo: (m) => A.hash(m[1]), confidence: "medium", message: "A key in Android Keystore is allowed to use this weak digest." },
  { id: "android.ecb", langs: ["java"], re: /\bKeyProperties\.BLOCK_MODE_ECB\b/g, algo: () => A.aes(undefined, "ecb") },
  { id: "java.keygenerator", langs: ["java"], re: /\bKeyGenerator\.getInstance\s*\(\s*(?:"(DESede|DES|Blowfish|RC4|ARCFOUR|HmacMD5|HmacSHA1)"|KeyProperties\.KEY_ALGORITHM_(3DES|HMAC_SHA1))/g, algo: (m) => { const a = (m[1] ?? m[2]).toUpperCase(); return a === "DESEDE" || a === "3DES" ? A.tdes() : a === "DES" ? A.des() : a === "BLOWFISH" ? A.blowfish() : a === "RC4" || a === "ARCFOUR" ? A.rc4() : A.hmac(a.replace(/^HMAC_?/, "")); } },

  // ---------- Apple: CryptoKit / swift-crypto (Swift) ----------
  { id: "swift.cryptokit.ecc", langs: ["swift"], re: /\b(P256|P384|P521)\.(Signing|KeyAgreement)\.(?:PrivateKey|PublicKey)\s*\(/g, algo: (m) => { const c = `nist/P-${m[1].slice(1)}`; return m[2] === "Signing" ? A.ecdsa(c) : A.ecdh(c); } },
  { id: "swift.cryptokit.curve25519", langs: ["swift"], re: /\bCurve25519\.(Signing|KeyAgreement)\.(?:PrivateKey|PublicKey)\s*\(/g, algo: (m) => (m[1] === "Signing" ? A.ed25519() : A.x25519()) },
  { id: "swift.cryptokit.pqc", langs: ["swift"], re: /\b(MLKEM768|MLKEM1024|MLDSA65|MLDSA87|XWingMLKEM768X25519)\.(?:PrivateKey|PublicKey|OneTimePrivateKey)\b/g, algo: (m) => (m[1].startsWith("XWing") ? A.hybridKem("X-Wing (ML-KEM-768 + X25519)") : m[1].startsWith("MLKEM") ? A.mlkem(num(m[1].slice(5))) : A.mldsa(num(m[1].slice(5)))) },
  { id: "swift.cryptokit.hmac", langs: ["swift"], re: /\bHMAC\s*<\s*(?:Insecure\.)?(MD5|SHA1|SHA256|SHA384|SHA512)\s*>/g, algo: (m) => A.hmac(m[1]) },
  { id: "swift.cryptokit.insecure", langs: ["swift"], re: /(?<!HMAC\s*<\s*)\bInsecure\.(MD5|SHA1)\b/g, algo: (m) => A.hash(m[1]) },
  { id: "swift.cryptokit.hash", langs: ["swift"], re: /(?<![\w.])(SHA256|SHA384|SHA512)\.hash\s*\(/g, algo: (m) => A.hash(m[1]) },
  { id: "swift.cryptokit.aead", langs: ["swift"], re: /\b(AES\.GCM|ChaChaPoly)\.(?:seal|open)\s*\(/g, algo: (m) => (m[1] === "ChaChaPoly" ? A.chacha() : A.aes(undefined, "gcm")), confidence: "medium" },

  // ---------- Apple: Security framework, CommonCrypto, Network (Swift, Objective-C, C headers) ----------
  { id: "apple.seckey.type", langs: ["swift", "objc", "c"], re: /\bkSecAttrKeyType(RSA|ECSECPrimeRandom|EC)\b/g, algo: (m, c) => {
    const bits = keySize(c, /kSecAttrKeySizeInBits[^\n]*?(\d{3,5})/, 6);
    return m[1] === "RSA" ? A.rsa(bits) : A.ec(bits === 384 ? "nist/P-384" : bits === 521 ? "nist/P-521" : bits === 256 ? "nist/P-256" : undefined);
  } },
  { id: "apple.seckey.algorithm", langs: ["swift", "objc", "c"], re: /(?:\bkSecKeyAlgorithm|(?<![\w])\.)(RSA|ECDSA|ECDH)(Signature|Encryption|KeyExchange)(\w*)/gi, requires: /\bSecKey/, algo: (m) => {
    const fam = m[1].toUpperCase(), kind = m[2].toLowerCase(), rest = m[3];
    const h = rest.match(/SHA(\d+)/i)?.[1];
    if (fam === "RSA" && kind === "signature") return A.rsaSig(h ? normHash(`SHA${h}`) : undefined, undefined, /PSS/i.test(rest) ? "pss" : "pkcs1v15");
    if (fam === "RSA" && kind === "encryption") return { ...A.rsa(), padding: /OAEP/i.test(rest) ? "oaep" : /PKCS1/i.test(rest) ? "pkcs1v15" : "none" };
    if (fam === "ECDSA" && kind === "signature") return A.ecdsa(undefined, h ? normHash(`SHA${h}`) : undefined);
    if (fam === "ECDH" && kind === "keyexchange") return A.ecdh();
    return null;
  } },
  { id: "apple.commoncrypto.hash", langs: ["swift", "objc", "c"], re: /\bCC_(MD5|SHA1|SHA224|SHA256|SHA384|SHA512)(?:_Init)?\s*\(/g, algo: (m) => A.hash(m[1]) },
  { id: "apple.commoncrypto.hmac", langs: ["swift", "objc", "c"], re: /\bkCCHmacAlg(MD5|SHA1|SHA224|SHA256|SHA384|SHA512)\b/g, algo: (m) => A.hmac(m[1]) },
  { id: "apple.commoncrypto.cipher", langs: ["swift", "objc", "c"], re: /\bkCCAlgorithm(3DES|DES|RC4|RC2|Blowfish|CAST)\b/g, algo: (m) => (m[1] === "3DES" ? A.tdes() : m[1] === "DES" ? A.des() : m[1] === "RC4" ? A.rc4() : m[1] === "Blowfish" ? A.blowfish() : A.other(m[1], "block-cipher")) },
  { id: "apple.commoncrypto.ecb", langs: ["swift", "objc", "c"], re: /\bkCCOptionECBMode\b/g, algo: () => A.aes(undefined, "ecb") },
  { id: "apple.tls.version", langs: ["swift", "objc", "c"], re: /(?:\btls_protocol_version_t\.|\btls_protocol_version_|(?<![\w])\.)(TLSv1[0-3])\b|\bkTLSProtocol(1|11|12|13)\b|\bkSSLProtocol(2|3)\b/g, algo: (m) => (m[1] ? tls(m[1]) : m[2] ? tls(m[2]) : tls(`SSLv${m[3]}`)), asset: "protocol" },

  // ---------- Dart / Flutter (crypto, pointycastle, cryptography, encrypt, dart_jsonwebtoken) ----------
  { id: "dart.crypto.hash", langs: ["dart"], re: /(?<![\w.])(md5|sha1|sha224|sha256|sha384|sha512)\.(?:convert|startChunkedConversion|bind)\s*\(/g, requires: /package:crypto\//, algo: (m) => A.hash(m[1]) },
  { id: "dart.crypto.hmac", langs: ["dart"], re: /\bHmac\s*\(\s*(md5|sha1|sha224|sha256|sha384|sha512)\s*,/g, requires: /package:crypto\//, algo: (m) => A.hmac(m[1]) },
  { id: "dart.pointycastle.rsa", langs: ["dart"], re: /\bRSAKeyGeneratorParameters\s*\(\s*[^,\n]+,\s*(\d{3,5})?/g, algo: (m) => A.rsa(num(m[1])) },
  { id: "dart.pointycastle.ec", langs: ["dart"], re: /\bECDomainParameters\s*\(\s*['"]([\w-]+)['"]|\bECCurve_(secp\d+[rk]1|prime256v1|brainpoolp\d+r1)\s*\(/g, algo: (m) => A.ec(curve(m[1] ?? m[2])) },
  { id: "dart.pointycastle.signer", langs: ["dart"], re: /\bSigner\s*\(\s*['"]([\w-]+)\/(RSA|ECDSA|DET-ECDSA|PSS)['"]/g, algo: (m) => (m[2] === "RSA" ? A.rsaSig(normHash(m[1])) : m[2] === "PSS" ? A.rsaSig(normHash(m[1]), undefined, "pss") : A.ecdsa(undefined, normHash(m[1]))) },
  { id: "dart.pointycastle.cipher", langs: ["dart"], re: /\b(?:Padded)?(?:BlockCipher|StreamCipher)\s*\(\s*['"]([\w-]+)(?:\/(\w+))?/g, algo: (m) => cipher(m[2] ? `${m[1]}/${m[2]}` : m[1]) },
  { id: "dart.pointycastle.rsa.engine", langs: ["dart"], re: /\b(OAEPEncoding|PKCS1Encoding|RSAEngine)\s*\(/g, algo: (m) => ({ ...A.rsa(), padding: m[1] === "OAEPEncoding" ? "oaep" : m[1] === "PKCS1Encoding" ? "pkcs1v15" : undefined }), confidence: "medium" },
  { id: "dart.pointycastle.digest", langs: ["dart"], re: /\bDigest\s*\(\s*['"](MD5|SHA-1|SHA-256|SHA-384|SHA-512)['"]|\b(MD5Digest|SHA1Digest)\s*\(/g, algo: (m) => A.hash(m[1] ?? m[2].replace("Digest", "")) },
  { id: "dart.cryptography.curve25519", langs: ["dart"], re: /(?<![\w.])(?:\w+\.)?(Ed25519|X25519)\s*\(\s*\)/g, requires: /package:cryptography\//, algo: (m) => (m[1] === "Ed25519" ? A.ed25519() : A.x25519()) },
  { id: "dart.cryptography.ecc", langs: ["dart"], re: /\b(Ecdsa|Ecdh)\.(p256|p384|p521)\s*\(\s*(?:(Sha\d+)\s*\(\s*\))?/g, requires: /package:cryptography\//, algo: (m) => { const c = `nist/P-${m[2].slice(1)}`; return m[1] === "Ecdsa" ? A.ecdsa(c, m[3] ? normHash(m[3]) : undefined) : A.ecdh(c); } },
  { id: "dart.cryptography.rsa", langs: ["dart"], re: /\b(RsaPss|RsaSsaPkcs1v15)\s*\(\s*(?:(Sha\d+)\s*\(\s*\))?/g, requires: /package:cryptography\//, algo: (m) => A.rsaSig(m[2] ? normHash(m[2]) : undefined, undefined, m[1] === "RsaPss" ? "pss" : "pkcs1v15") },
  { id: "dart.cryptography.hash", langs: ["dart"], re: /(?<![\w.])(Sha1)\s*\(\s*\)|\bHmac\.(sha1)\s*\(/g, requires: /package:cryptography\//, algo: (m) => (m[1] ? A.hash("sha1") : A.hmac("sha1")) },
  { id: "dart.encrypt.aes", langs: ["dart"], re: /\bAES\s*\([^)\n]*\bmode\s*:\s*(?:\w+\.)?AESMode\.(ecb|cbc|gcm|ctr|cfb64|ofb64|sic)\b/g, requires: /package:encrypt\//, algo: (m) => A.aes(undefined, m[1] === "sic" ? "ctr" : m[1].replace(/64$/, "")) },
  { id: "dart.encrypt.rsa", langs: ["dart"], re: /(?<![\w.])RSA\s*\(\s*(?:publicKey|privateKey)\s*:|\bRSASigner\s*\(\s*RSASignDigest\.(SHA1|SHA256)/g, requires: /package:encrypt\//, algo: (m) => (m[1] ? A.rsaSig(normHash(m[1])) : A.rsa()) },
  { id: "dart.jwt", langs: ["dart"], re: /\bJWTAlgorithm\.(RS|PS|ES)(256|384|512)\b/g, algo: (m) => jwt(m[1], m[2]) },
];

/** Algorithms that are one asset when they appear on the same line (e.g. ecdsa.GenerateKey(elliptic.P256())). */
const FAMILY_GROUP: Record<string, string> = { EC: "ECC", ECDSA: "ECC", ECDH: "ECC" };

/** Run the code rules for one file. `original` is the raw text (for line numbers and redacted snippets). */
/** True when column `col` of `line` sits inside a "..." or '...' literal (backslash escapes honoured). */
function inString(line: string, col: number): boolean {
  let q = "";
  for (let i = 0; i < col; i++) {
    const c = line[i];
    if (q) { if (c === "\\") i++; else if (c === q) q = ""; }
    else if (c === '"' || c === "'") q = c;
  }
  return q !== "";
}
/** Rule families for platform APIs that are never called from inside a string, so a match in one is prose or a log line. */
const CODE_ONLY = /^(swift|apple|dart|android)\./;

export function scanCode(file: string, original: string, redacted: string): Omit<Finding, "id">[] {
  const lang = langOf(file);
  if (!lang) return [];
  const stripped = stripComments(original, lang === "python" ? "python" : lang === "rust" || lang === "php" || lang === "ruby" ? lang : "c");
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
      if (CODE_ONLY.test(rule.id) && inString(lines[li], m.index! - lineStarts[li])) continue;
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
