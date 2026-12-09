import { describe, expect, it } from "vitest";
import { scanText } from "../src/scan.js";

const run = (file: string, src: string) => scanText(file, Buffer.from(src), src);
const names = (file: string, src: string) => run(file, src).map((f) => `${f.ruleId}:${f.algorithm?.name}:${f.risk}`);

/** [file, source, expected "ruleId:algorithm:risk" list] — positives and negatives for every language. */
const CASES: [string, string, string[]][] = [
  // Python
  ["a.py", "k = rsa.generate_private_key(public_exponent=65537,\n    key_size=3072)", ["py.rsa.keygen:RSA-3072:quantum-vulnerable"]],
  ["a.py", "k = rsa.generate_private_key(public_exponent=65537, key_size=1024)", ["py.rsa.keygen:RSA-1024:classically-weak"]],
  ["a.py", "k = ec.generate_private_key(ec.SECP384R1())", ["py.ec.keygen:EC key P-384:quantum-vulnerable"]],
  ["a.py", "k = X25519PrivateKey.generate()", ["py.x25519:X25519:quantum-vulnerable"]],
  ["a.py", "from Crypto.PublicKey import RSA\nkey = RSA.generate(2048)", ["py.pycryptodome.rsa:RSA-2048:quantum-vulnerable"]],
  ["a.py", "c = DES3.new(key, DES3.MODE_CBC)", ["py.pycryptodome.cipher:3DES:classically-weak"]],
  ["a.py", "c = AES.new(key, AES.MODE_ECB)", ["py.aes.mode:AES-ECB:classically-weak"]],
  ["a.py", "c = AES.new(key, AES.MODE_GCM)", ["py.aes.mode:AES-GCM:quantum-safe"]],
  ["a.py", "h = hashlib.sha1(b)", ["py.hashlib:SHA-1:classically-weak"]],
  ["a.py", "token = jwt.encode(c, k, algorithm='PS256')", ["jwt.algorithm:RSA signature (SHA-256):quantum-vulnerable"]],
  ["a.py", "ctx = ssl.SSLContext(ssl.PROTOCOL_TLSv1_1)", ["py.ssl.protocol:TLS 1.1:classically-weak"]],
  ["a.py", "k = paramiko.RSAKey.generate(bits=4096)", ["py.paramiko:RSA-4096:quantum-vulnerable"]],
  ["a.py", "from hashlib import sha1\nh = sha1(data).digest()", ["py.hashlib.bare:SHA-1:classically-weak"]],
  ["a.py", "def sha1(x):\n    return x\ny = sha1(2)", []],
  ["a.py", "CURVES = [_Curve(ec.SECP384R1, 'nistp384')]", ["py.ec.curve:EC key P-384:quantum-vulnerable"]],
  ["a.py", "key = nacl.signing.SigningKey(seed)", ["py.nacl.signing:Ed25519:quantum-vulnerable"]],
  ["a.py", "# rsa.generate_private_key(key_size=1024)\nx = 1", []],
  ["a.py", '"""\nhashlib.md5(x)\n"""\nx = 1', []],
  ["a.py", "h = hashlib.md5(b, usedforsecurity=False)", []],
  ["a.py", "s = 'we use RSA keys'", []],

  // Java
  ["A.java", 'var g = KeyPairGenerator.getInstance("RSA");\ng.initialize(4096);', ["java.kpg:RSA-4096:quantum-vulnerable"]],
  ["A.java", 'var g = KeyPairGenerator.getInstance("Ed25519");', ["java.kpg:Ed25519:quantum-vulnerable"]],
  ["A.java", 'var g = KeyPairGenerator.getInstance("ML-KEM-768");', ["java.kpg:ML-KEM-768:quantum-safe"]],
  ["A.java", 'var s = Signature.getInstance("SHA256withECDSA");', ["java.signature:ECDSA (SHA-256):quantum-vulnerable"]],
  ["A.java", 'var c = Cipher.getInstance("DESede/CBC/PKCS5Padding");', ["java.cipher:3DES:classically-weak"]],
  ["A.java", 'var c = Cipher.getInstance("RSA/ECB/OAEPWithSHA-256AndMGF1Padding");', ["java.cipher:RSA:quantum-vulnerable"]],
  ["A.java", 'var d = MessageDigest.getInstance("MD5");', ["java.digest:MD5:classically-weak"]],
  ["A.java", 'var x = SSLContext.getInstance("TLSv1.3");', ["java.sslcontext:TLS 1.3:info"]],
  ["A.kt", 'val k = KeyAgreement.getInstance("X25519")', ["java.keyagreement:X25519:quantum-vulnerable"]],
  ["A.java", '// Cipher.getInstance("DES")\n/* MessageDigest.getInstance("MD5") */\nint x;', []],

  // JavaScript / TypeScript
  ["a.ts", 'generateKeyPairSync("ec", { namedCurve: "secp256k1" })', ["js.keygen:EC key secp256k1:quantum-vulnerable"]],
  ["a.js", "crypto.generateKeyPair('rsa', { modulusLength: 1024 }, cb)", ["js.keygen:RSA-1024:classically-weak"]],
  ["a.js", "const e = crypto.createECDH('prime256v1')", ["js.ecdh:ECDH P-256:quantum-vulnerable"]],
  ["a.js", "const d = crypto.createDiffieHellmanGroup('modp2')", ["js.dh:DH-1024:classically-weak"]],
  ["a.js", "createSign('sha256')", ["js.sign:Signature with createSign (RSA, DSA or ECDSA key, SHA-256):quantum-vulnerable"]],
  ["a.mjs", "createCipheriv('des-ede3-cbc', k, iv)", ["js.cipher:3DES:classically-weak"]],
  ["a.mjs", "createCipheriv('aes-128-cbc', k, iv)", ["js.cipher:AES-128-CBC:quantum-weakened"]],
  ["a.ts", "await subtle.generateKey({ name: 'RSA-PSS', modulusLength: 2048, hash: 'SHA-256' }, true, ['sign'])", ["js.webcrypto:RSA-2048 signature:quantum-vulnerable"]],
  ["a.ts", "tls.createServer({ ecdhCurve: 'X25519MLKEM768:X25519' })", ["js.tls.ecdhcurve:X25519MLKEM768:hybrid"]],
  ["a.ts", "// createHash('md5')\n/* createCipheriv('des-cbc', k, iv) */\nconst x = 1;", []],

  // Go
  ["a.go", "k, _ := rsa.GenerateKey(rand.Reader, 2048)", ["go.rsa.keygen:RSA-2048:quantum-vulnerable"]],
  ["a.go", "priv, _ := ecdh.X25519().GenerateKey(rand.Reader)", ["go.ecdh:X25519:quantum-vulnerable"]],
  ["a.go", "sum := sha1.Sum(data)", ["go.hash:SHA-1:classically-weak"]],
  ["a.go", "dk, _ := mlkem.GenerateKey768()", ["go.mlkem:ML-KEM-768:quantum-safe"]],
  ["a.go", "t := jwt.NewWithClaims(jwt.SigningMethodES384, c)", ["go.jwt:ECDSA P-384 (SHA-384):quantum-vulnerable"]],
  ["a.go", 'import "crypto/rsa"\nvar _ = rsa.PSSSaltLengthAuto', ["go.import:RSA:quantum-vulnerable"]],
  ["a.go", 'import "crypto/rsa"\nk, _ := rsa.GenerateKey(rand.Reader, 2048)', ["go.rsa.keygen:RSA-2048:quantum-vulnerable"]],
  ["a.go", "// rsa.GenerateKey(rand.Reader, 512)\nvar x int", []],

  // C#
  ["A.cs", "using var rsa = new RSACryptoServiceProvider(1024);", ["cs.rsa:RSA-1024:classically-weak"]],
  ["A.cs", "var e = ECDiffieHellman.Create(ECCurve.NamedCurves.nistP256);", ["cs.ecdh:ECDH P-256:quantum-vulnerable"]],
  ["A.cs", "var h = MD5.Create();", ["cs.hash:MD5:classically-weak"]],
  ["A.cs", "aes.Mode = CipherMode.ECB;", ["cs.ecb:AES-ECB:classically-weak"]],
  ["A.cs", "ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls11;", ["cs.tls:TLS 1.1:classically-weak"]],
  ["A.cs", "var c = new SigningCredentials(k, SecurityAlgorithms.RsaSha256);", ["cs.jwt:RSA signature (SHA-256):quantum-vulnerable"]],
  ["A.cs", "// RSA.Create(512)\nint x;", []],

  // Not a supported language: never scanned as code
  ["notes.md", "rsa.generate_private_key(key_size=1024)", []],
];

describe("code detectors", () => {
  it.each(CASES)("%s: %s", (file, src, want) => {
    expect(names(file, src)).toEqual(want);
  });

  it("known limitation: code quoted inside a string literal is still reported (documented in the README)", () => {
    expect(names("a.ts", "const help = `call createHash('md5')`;")).toEqual(["js.hash:MD5:classically-weak"]);
  });

  it("reports exact line numbers even after comments and docstrings", () => {
    const src = '"""doc\nmore doc\n"""\n# comment\nk = rsa.generate_private_key(key_size=2048)\n';
    expect(run("a.py", src).map((f) => f.line)).toEqual([5]);
  });

  it("separates quantum risk from classical weakness", () => {
    const [f] = run("a.py", "rsa.generate_private_key(key_size=1024)");
    expect(f.quantumVulnerable).toBe(true);
    expect(f.classicallyWeak).toBe(true);
    const [h] = run("a.py", "hashlib.md5(b)");
    expect(h.quantumVulnerable).toBe(false);
    expect(h.classicallyWeak).toBe(true);
  });

  it("gives each finding a replacement suggestion when one applies", () => {
    expect(run("a.py", "rsa.generate_private_key(key_size=2048)")[0].replacement).toMatch(/ML-KEM|ML-DSA/);
    expect(run("a.py", "hashlib.sha1(b)")[0].replacement).toMatch(/SHA-256/);
    expect(run("a.py", "hashlib.sha256(b)")[0].replacement).toBeUndefined();
  });
});
