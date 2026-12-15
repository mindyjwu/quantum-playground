import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { scanFiles } from "../src/browser.js";
import { evaluate, type Expected } from "../src/eval.js";
import { assessDependencies, purlOf } from "../src/deps/assess.js";
import { normalizeSwiftPackage, parseDependencyFile } from "../src/deps/parse.js";
import { scan, scanText } from "../src/scan.js";
import { walk } from "../src/walk.js";

const FX = join(import.meta.dirname, "..", "fixtures");
const run = (file: string, src: string) => scanText(file, Buffer.from(src), src);
const names = (file: string, src: string) => run(file, src).map((f) => `${f.algorithm?.name ?? f.ruleId}:${f.risk}`);

describe("mobile fixture (Swift, Objective-C, Info.plist, Android, Flutter)", () => {
  const exp = JSON.parse(readFileSync(join(FX, "mobile.expected.json"), "utf8")) as { expected: Expected[] };

  it("finds every labelled finding and nothing else, with the labelled risk", () => {
    const r = evaluate(scan(join(FX, "mobile")).findings, exp.expected);
    expect(r.misses).toEqual([]);
    expect(r.falsePositives.map((f) => `${f.file}:${f.line} ${f.ruleId}`)).toEqual([]);
    expect(r.riskMismatches).toEqual([]);
    expect(r.overall.recall).toBe(1);
  });

  it("gives the same result in the browser", () => {
    const files = [...walk(join(FX, "mobile"))].flatMap((f) => ("skipped" in f || f.text === null ? [] : [{ path: f.rel, text: f.text }]));
    const r = evaluate(scanFiles(files).findings, exp.expected);
    expect(r.overall.tp).toBe(exp.expected.length);
    expect(r.overall.fp).toBe(0);
  });

  it("reads Package.resolved and pubspec.lock and says what each library can do", () => {
    const libs = assessDependencies(scan(join(FX, "mobile")).dependencies ?? []);
    const by = (d: string) => libs.find((l) => l.display === d)!;
    expect(by("swift-crypto")).toMatchObject({ version: "3.15.1", state: "upgrade", upgradeTo: "4.0.0" });
    expect(by("swift-crypto").notes.join(" ")).toMatch(/CryptoKit/);
    expect(by("PointyCastle")).toMatchObject({ version: "3.9.1" });
    expect(by("PointyCastle").state).not.toBe("upgrade");
    expect(by("dart_jsonwebtoken").version).toBe("2.14.2");
    expect(purlOf(by("swift-crypto"))).toBe("pkg:swift/github.com/apple/swift-crypto@3.15.1");
    expect(purlOf(by("PointyCastle"))).toBe("pkg:pub/pointycastle@3.9.1");
  });
});

/**
 * Held-out checks: written after the rules, in wordings the fixture doesn't use. [file, source, expected "algorithm:risk" list].
 * When one of these needed a rule change, the change is noted.
 */
const HELD_OUT: [string, string, string[]][] = [
  // Swift / CryptoKit
  ["a.swift", "let key = P521.KeyAgreement.PrivateKey()", ["ECDH P-521:quantum-vulnerable"]],
  ["a.swift", "let signer = Curve25519.Signing.PrivateKey()", ["Ed25519:quantum-vulnerable"]],
  ["a.swift", "let d = Insecure.SHA1.hash(data: blob)", ["SHA-1:classically-weak"]],
  ["a.swift", "var h = HMAC<SHA512>(key: k)", ["HMAC-SHA-512:quantum-safe"]],
  ["a.swift", "let box = try ChaChaPoly.seal(msg, using: key)", ["ChaCha20-Poly1305:quantum-safe"]],
  ["a.swift", "let sk = try MLDSA87.PrivateKey()", ["ML-DSA-87:quantum-safe"]],
  ["a.swift", "let kem = try MLKEM1024.PrivateKey.generate()", ["ML-KEM-1024:quantum-safe"]],
  ["a.swift", "// P256.Signing.PrivateKey() was the old way\nlet msg = \"use Insecure.MD5.hash for etags\"", []],
  // Security framework (Swift and Objective-C)
  ["a.swift", "let attrs: [String: Any] = [kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom, kSecAttrKeySizeInBits as String: 384]", ["EC key P-384:quantum-vulnerable"]],
  ["a.swift", "let ok = SecKeyVerifySignature(pub, .rsaSignatureDigestPSSSHA512, d as CFData, s as CFData, &err)", ["RSA signature (SHA-512):quantum-vulnerable"]],
  ["a.m", "SecKeyCreateSignature(key, kSecKeyAlgorithmECDSASignatureMessageX962SHA1, data, &error);", ["ECDSA (SHA-1):classically-weak"]],
  ["a.m", "CC_SHA1(data.bytes, (CC_LONG)data.length, digest);", ["SHA-1:classically-weak"]],
  ["a.m", "CCHmac(kCCHmacAlgSHA256, key, keyLen, data, dataLen, mac);", ["HMAC-SHA-256:quantum-safe"]],
  ["a.mm", "CCCrypt(kCCEncrypt, kCCAlgorithmDES, kCCOptionPKCS7Padding, k, kCCKeySizeDES, iv, in, n, out, m, &moved);", ["DES:classically-weak"]],
  ["a.swift", "config.tlsMinimumSupportedProtocolVersion = .TLSv11", ["TLS 1.1:classically-weak"]],
  ["a.swift", "sec_protocol_options_set_min_tls_protocol_version(opts, .TLSv13)", ["TLS 1.3:info"]],
  // Android Keystore and JCA (Kotlin and Java)
  ["a.kt", "val kpg = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_RSA, \"AndroidKeyStore\")\nkpg.initialize(KeyGenParameterSpec.Builder(alias, PURPOSE_SIGN).setKeySize(1024).build())", ["RSA-1024:classically-weak"]],
  ["a.java", "KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(alias, purposes).setDigests(KeyProperties.DIGEST_MD5).build();", ["MD5:classically-weak"]],
  ["a.kt", "builder.setBlockModes(KeyProperties.BLOCK_MODE_ECB)", ["AES-ECB:classically-weak"]],
  // Labelled classically-weak at first; corrected: like the other languages, HMAC-SHA-1 itself is not broken by SHA-1 collisions.
  ["a.java", "KeyGenerator kg = KeyGenerator.getInstance(\"HmacSHA1\");", ["HMAC-SHA-1:quantum-safe"]],
  ["a.kt", "Log.d(TAG, \"KeyProperties.DIGEST_SHA1 is deprecated\")", []],
  // Dart / Flutter
  ["a.dart", "import 'package:crypto/crypto.dart';\nfinal d = md5.convert(bytes);", ["MD5:classically-weak"]],
  ["a.dart", "import 'package:crypto/crypto.dart';\nfinal mac = Hmac(sha256, key).convert(msg);", ["HMAC-SHA-256:quantum-safe"]],
  ["a.dart", "import 'package:pointycastle/export.dart';\nfinal s = Signer('SHA-1/ECDSA');", ["ECDSA (SHA-1):classically-weak"]],
  ["a.dart", "import 'package:cryptography/cryptography.dart';\nfinal algo = X25519();", ["X25519:quantum-vulnerable"]],
  ["a.dart", "import 'package:cryptography/cryptography.dart' as c;\nfinal algo = c.Ed25519();", ["Ed25519:quantum-vulnerable"]],
  ["a.dart", "final jwt = JWT(payload).sign(key, algorithm: JWTAlgorithm.ES256);", ["ECDSA P-256 (SHA-256):quantum-vulnerable"]],
  // No import of package:crypto: `sha1` is the app's own helper.
  ["a.dart", "final id = sha1.convert(utf8.encode(s));", []],
];

describe("held-out checks for mobile code", () => {
  for (const [file, src, want] of HELD_OUT) {
    it(`${file}: ${src.split("\n").pop()!.slice(0, 70)}`, () => expect(names(file, src)).toEqual(want));
  }
});

describe("iOS App Transport Security (Info.plist)", () => {
  const plist = (body: string) => `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0">\n<dict>\n<key>NSAppTransportSecurity</key>\n<dict>\n${body}\n</dict>\n</dict>\n</plist>\n`;

  it("reports an exception domain that lowers the minimum TLS version below 1.2", () => {
    const f = run("Info.plist", plist("<key>NSExceptionMinimumTLSVersion</key>\n<string>TLSv1.1</string>"));
    expect(f.map((x) => [x.ruleId, x.line, x.risk])).toEqual([["ios.ats.min-tls", 7, "classically-weak"]]);
  });

  it("says nothing about TLS 1.2 or 1.3 exceptions", () => {
    expect(run("Info.plist", plist("<key>NSExceptionMinimumTLSVersion</key><string>TLSv1.2</string>"))).toEqual([]);
  });

  it("reports ATS turned off for every connection", () => {
    const f = run("Info.plist", plist("<key>NSAllowsArbitraryLoads</key>\n<true/>"));
    expect(f.map((x) => [x.ruleId, x.risk, x.confidence])).toEqual([["ios.ats.arbitrary-loads", "classically-weak", "medium"]]);
    expect(run("Info.plist", plist("<key>NSAllowsArbitraryLoads</key>\n<false/>"))).toEqual([]);
  });
});

describe("pub and SwiftPM dependency files", () => {
  it("reads pubspec.lock packages, including dev and transitive ones", () => {
    const lock = "packages:\n  args:\n    dependency: transitive\n    description:\n      name: args\n    source: hosted\n    version: \"2.5.0\"\n  pointycastle:\n    dependency: \"direct main\"\n    source: hosted\n    version: \"3.9.1\"\nsdks:\n  dart: \">=3.4.0 <4.0.0\"\n";
    expect(parseDependencyFile("app/pubspec.lock", lock).map((d) => [d.name, d.version, d.exact, d.line])).toEqual([["args", "2.5.0", true, 2], ["pointycastle", "3.9.1", true, 8]]);
  });

  it("reads pubspec.yaml constraints and skips the Flutter SDK", () => {
    const y = "name: x\ndependencies:\n  flutter:\n    sdk: flutter\n  pointycastle: ^3.9.1\n  cryptography: '>=2.7.0 <3.0.0'\n  local_pkg:\n    path: ../local\ndev_dependencies:\n  test: any\n";
    expect(parseDependencyFile("pubspec.yaml", y).map((d) => [d.name, d.version, d.exact])).toEqual([
      ["pointycastle", "3.9.1", false], ["cryptography", "2.7.0", false], ["local_pkg", undefined, false], ["test", undefined, false],
    ]);
  });

  it("reads Package.resolved v1 and v2/v3", () => {
    const v1 = JSON.stringify({ object: { pins: [{ package: "swift-crypto", repositoryURL: "https://github.com/apple/swift-crypto.git", state: { branch: null, revision: "abc", version: "4.1.0" } }] }, version: 1 }, null, 2);
    const v2 = JSON.stringify({ pins: [{ identity: "swift-crypto", kind: "remoteSourceControl", location: "git@github.com:apple/swift-crypto.git", state: { revision: "abc", branch: "main" } }], version: 2 }, null, 2);
    expect(parseDependencyFile("Package.resolved", v1).map((d) => [d.name, d.version, d.exact])).toEqual([["github.com/apple/swift-crypto", "4.1.0", true]]);
    expect(parseDependencyFile("Package.resolved", v2).map((d) => [d.name, d.version, d.exact])).toEqual([["github.com/apple/swift-crypto", undefined, false]]);
  });

  it("reads Package.swift requirements", () => {
    const s = `let package = Package(\n  dependencies: [\n    .package(url: "https://github.com/apple/swift-crypto.git", from: "3.0.0"),\n    .package(url: "https://github.com/apple/swift-log", exact: "1.6.4"),\n    .package(url: "https://github.com/x/y.git", .upToNextMajor(from: "2.1.0")),\n  ]\n)`;
    expect(parseDependencyFile("Package.swift", s).map((d) => [d.name, d.version, d.exact, d.line])).toEqual([
      ["github.com/apple/swift-crypto", "3.0.0", false, 3], ["github.com/apple/swift-log", "1.6.4", true, 4], ["github.com/x/y", "2.1.0", false, 5],
    ]);
  });

  it("normalises SwiftPM repository URLs", () => {
    expect(normalizeSwiftPackage("https://GitHub.com/Apple/swift-crypto.git/")).toBe("github.com/apple/swift-crypto");
    expect(normalizeSwiftPackage("git@github.com:apple/swift-crypto.git")).toBe("github.com/apple/swift-crypto");
  });

  it("counts swift-crypto 4.0.0 and later as ready", () => {
    const [l] = assessDependencies(parseDependencyFile("Package.resolved", JSON.stringify({ pins: [{ location: "https://github.com/apple/swift-crypto.git", state: { version: "5.2.0" } }] })));
    expect(l.state).not.toBe("upgrade");
    expect(l.available.map((a) => a.cap)).toEqual(["ML-KEM", "ML-DSA"]);
  });
});
