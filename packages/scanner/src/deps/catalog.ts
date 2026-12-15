// Which versions of common crypto libraries and language runtimes can do post-quantum cryptography.
// Every entry was checked by hand against a primary source (release notes, changelog, the library's own source or
// the published package) on the date given. Only what was checked is claimed: a library is listed as having no
// post-quantum support only for the latest version we looked at, and "not listed" means "not checked", never "no".
// To add an entry, link the source you read and say which version you checked.
import type { Ecosystem } from "./parse.ts";

export type Capability = "ML-KEM" | "ML-DSA" | "SLH-DSA" | "hybrid TLS" | "hybrid SSH";

export interface CapabilitySince { cap: Capability; since: string; note?: string }

export interface LibraryEntry {
  ecosystem: Ecosystem;
  /** Names the package is published under (lower case for PyPI, Composer and NuGet; matched case-insensitively). */
  names: string[];
  display: string;
  /** Post-quantum capabilities and the first version with each. Empty: none in any version we checked. */
  caps: CapabilitySince[];
  /** A condition every capability depends on. */
  needs?: string;
  /** Another package in the same ecosystem this one needs at a minimum version for its post-quantum support. */
  requiresPackage?: { name: string; since: string };
  /** Only for experiments: shown as "prototype" whatever the version. */
  prototype?: string;
  /** Post-quantum support comes from the system's crypto library, not from the package version. */
  system?: string;
  /** A caution that applies even when the version is new enough. */
  caution?: string;
  /** What to use instead, or how to get there, when this library can't. */
  alternative?: string;
  /** Latest version we looked at. */
  latestChecked: string;
  source: string;
  checked: string;
}

const CHECKED = "2026-12-11";
const CHECKED_M19 = "2026-12-15";
const CHECKED_M20 = "2026-12-15";

export const LIBRARIES: LibraryEntry[] = [
  // ---------- runtimes ----------
  {
    ecosystem: "runtime", names: ["node"], display: "Node.js",
    caps: [
      { cap: "hybrid TLS", since: "24.5.0", note: "X25519MLKEM768 offered by default through the bundled OpenSSL 3.5; a Node built against a shared system OpenSSL depends on that version" },
      { cap: "ML-KEM", since: "24.7.0", note: "crypto.encapsulate() and crypto.decapsulate()" },
      { cap: "ML-DSA", since: "24.7.0" },
    ],
    latestChecked: "24.x (no ML-KEM or ML-DSA in the Node 22 changelog)",
    source: "https://github.com/nodejs/node/blob/main/doc/changelogs/CHANGELOG_V24.md", checked: CHECKED,
  },
  {
    ecosystem: "runtime", names: ["go"], display: "Go",
    caps: [
      { cap: "hybrid TLS", since: "1.24", note: "X25519MLKEM768 on by default in crypto/tls (GODEBUG tlsmlkem=0 turns it off)" },
      { cap: "ML-KEM", since: "1.24", note: "crypto/mlkem" },
      { cap: "ML-DSA", since: "1.27", note: "crypto/mldsa, and ML-DSA in crypto/x509 and TLS 1.3 signatures" },
    ],
    latestChecked: "1.27",
    source: "https://go.dev/doc/go1.24", checked: CHECKED,
  },
  {
    ecosystem: "runtime", names: ["java"], display: "Java (JDK)",
    caps: [
      { cap: "ML-KEM", since: "24", note: "KEM API, algorithm ML-KEM" },
      { cap: "ML-DSA", since: "24" },
      { cap: "hybrid TLS", since: "27", note: "X25519MLKEM768 is the first TLS named group by default" },
    ],
    latestChecked: "27",
    source: "https://github.com/openjdk/jdk/blob/jdk-27-ga/src/java.base/share/classes/sun/security/ssl/NamedGroup.java", checked: CHECKED,
  },
  {
    ecosystem: "runtime", names: ["dotnet"], display: ".NET",
    caps: [{ cap: "ML-KEM", since: "10.0", note: "System.Security.Cryptography.MLKem" }, { cap: "ML-DSA", since: "10.0", note: "System.Security.Cryptography.MLDsa" }],
    caution: "Check MLKem.IsSupported and MLDsa.IsSupported at run time: support comes from the operating system's crypto library. A few members are still marked [Experimental].",
    latestChecked: "10.0",
    source: "https://github.com/dotnet/runtime/blob/release/10.0/src/libraries/Common/src/System/Security/Cryptography/MLKem.cs", checked: CHECKED,
  },

  // ---------- JavaScript ----------
  {
    ecosystem: "npm", names: ["@noble/post-quantum"], display: "@noble/post-quantum",
    caps: [{ cap: "ML-KEM", since: "0.2.0" }, { cap: "ML-DSA", since: "0.2.0" }, { cap: "SLH-DSA", since: "0.2.0" }],
    caution: "0.1.x implemented the draft standards, not final FIPS 203/204/205.",
    latestChecked: "0.8.0",
    source: "https://github.com/paulmillr/noble-post-quantum/releases", checked: CHECKED,
  },
  {
    ecosystem: "npm", names: ["jose"], display: "jose",
    caps: [{ cap: "ML-DSA", since: "6.1.0", note: "JWS algorithms ML-DSA-44, ML-DSA-65 and ML-DSA-87" }],
    needs: "a JavaScript runtime whose Web Crypto supports ML-DSA",
    latestChecked: "6.3.1",
    source: "https://github.com/panva/jose/blob/main/CHANGELOG.md", checked: CHECKED,
  },
  {
    ecosystem: "npm", names: ["jsonwebtoken"], display: "jsonwebtoken", caps: [],
    alternative: "jose 6.1.0 or later signs and verifies ML-DSA JWTs",
    latestChecked: "9.0.3", source: "https://www.npmjs.com/package/jsonwebtoken", checked: CHECKED,
  },
  {
    ecosystem: "npm", names: ["node-forge"], display: "node-forge", caps: [],
    alternative: "node:crypto on Node.js 24.7 or later, or @noble/post-quantum",
    latestChecked: "1.4.4", source: "https://www.npmjs.com/package/node-forge", checked: CHECKED,
  },

  // ---------- Python ----------
  {
    ecosystem: "pypi", names: ["cryptography"], display: "cryptography (pyca)",
    caps: [
      { cap: "ML-KEM", since: "48.0.0", note: "with the official wheels, or when built against OpenSSL 3.5 or later (47.x only with AWS-LC or BoringSSL builds)" },
      { cap: "ML-DSA", since: "48.0.0", note: "same build conditions as ML-KEM" },
    ],
    latestChecked: "48.x",
    source: "https://github.com/pyca/cryptography/blob/main/CHANGELOG.rst", checked: CHECKED,
  },
  {
    ecosystem: "pypi", names: ["pycryptodome", "pycryptodomex"], display: "PyCryptodome",
    caps: [{ cap: "ML-DSA", since: "4.1.0", note: "Crypto.PublicKey.MLDSA" }, { cap: "ML-KEM", since: "4.2.0", note: "Crypto.PublicKey.MLKEM, plus the X-Wing hybrid" }, { cap: "SLH-DSA", since: "4.6.0" }],
    latestChecked: "4.7.0",
    source: "https://github.com/Legrandin/pycryptodome/blob/master/Changelog.rst", checked: CHECKED,
  },
  {
    ecosystem: "pypi", names: ["paramiko"], display: "Paramiko",
    caps: [{ cap: "hybrid SSH", since: "5.1.0", note: "mlkem768x25519-sha256, offered first when available" }],
    needs: "cryptography with ML-KEM (48.0.0 or later)",
    requiresPackage: { name: "cryptography", since: "48.0.0" },
    latestChecked: "5.1.0",
    source: "https://pypi.org/project/paramiko/5.1.0/", checked: CHECKED,
  },
  {
    ecosystem: "pypi", names: ["pyjwt"], display: "PyJWT", caps: [],
    alternative: "keep JWT signing classical for now and plan for ML-DSA when your JWT library supports it",
    latestChecked: "2.15.1", source: "https://pypi.org/project/PyJWT/", checked: CHECKED,
  },
  {
    ecosystem: "pypi", names: ["liboqs-python"], display: "liboqs-python", caps: [],
    prototype: "Open Quantum Safe describes liboqs as being for prototyping and experimenting with quantum-resistant cryptography, not production.",
    alternative: "for production, cryptography 48.0.0 or later, or PyCryptodome 4.2.0 or later",
    latestChecked: "0.16.0.2", source: "https://github.com/open-quantum-safe/liboqs-python", checked: CHECKED,
  },

  // ---------- Go modules ----------
  {
    ecosystem: "go", names: ["golang.org/x/crypto"], display: "golang.org/x/crypto (ssh)",
    caps: [{ cap: "hybrid SSH", since: "v0.38.0", note: "mlkem768x25519-sha256, preferred first" }],
    needs: "building with Go 1.24 or later",
    latestChecked: "v0.61.0",
    source: "https://pkg.go.dev/golang.org/x/crypto@v0.38.0/ssh", checked: CHECKED,
  },
  {
    ecosystem: "go", names: ["github.com/cloudflare/circl"], display: "CIRCL",
    caps: [{ cap: "ML-KEM", since: "v1.4.0", note: "kem/mlkem" }, { cap: "ML-DSA", since: "v1.5.0", note: "sign/mldsa" }],
    latestChecked: "v1.6.x",
    source: "https://github.com/cloudflare/circl/releases", checked: CHECKED,
  },

  // ---------- Rust ----------
  {
    ecosystem: "cargo", names: ["rustls"], display: "rustls",
    caps: [{ cap: "hybrid TLS", since: "0.23.27", note: "X25519MLKEM768 preferred by default with the aws-lc-rs provider (0.23.22 to 0.23.26: only with the prefer-post-quantum feature)" }],
    needs: "the aws-lc-rs crypto provider (the default)",
    latestChecked: "0.23.x",
    source: "https://github.com/rustls/rustls/releases", checked: CHECKED,
  },
  {
    ecosystem: "cargo", names: ["aws-lc-rs"], display: "aws-lc-rs",
    caps: [{ cap: "ML-KEM", since: "1.12.0", note: "kem::ML_KEM_768 and friends; ML-DSA is still behind the unstable feature" }],
    latestChecked: "1.19.0",
    source: "https://docs.rs/aws-lc-rs/latest/aws_lc_rs/kem/", checked: CHECKED,
  },
  {
    ecosystem: "cargo", names: ["ring"], display: "ring", caps: [],
    alternative: "aws-lc-rs for ML-KEM, and rustls with the aws-lc-rs provider for hybrid TLS",
    latestChecked: "0.17.14", source: "https://crates.io/crates/ring", checked: CHECKED,
  },
  {
    ecosystem: "cargo", names: ["ml-kem"], display: "ml-kem (RustCrypto)",
    caps: [{ cap: "ML-KEM", since: "0.2.0", note: "final FIPS 203 (0.1.x was the draft)" }],
    caution: "Its README says it has never been independently audited: \"USE AT YOUR OWN RISK\".",
    latestChecked: "0.3.7", source: "https://github.com/RustCrypto/KEMs/tree/master/ml-kem", checked: CHECKED,
  },
  {
    ecosystem: "cargo", names: ["ml-dsa"], display: "ml-dsa (RustCrypto)",
    caps: [{ cap: "ML-DSA", since: "0.1.0", note: "final FIPS 204; earlier releases were pre-releases" }],
    caution: "Its README says it has never been independently audited: \"USE AT YOUR OWN RISK\".",
    latestChecked: "0.1.3", source: "https://github.com/RustCrypto/signatures/tree/master/ml-dsa", checked: CHECKED,
  },
  {
    ecosystem: "cargo", names: ["openssl"], display: "openssl (Rust bindings)", caps: [],
    system: "Uses the system OpenSSL. OpenSSL 3.5 or later has ML-KEM, ML-DSA and SLH-DSA, and offers X25519MLKEM768 in TLS by default; check the crate exposes the API you need.",
    latestChecked: "0.10.82", source: "https://github.com/openssl/openssl/blob/master/NEWS.md", checked: CHECKED,
  },

  // ---------- Java ----------
  {
    ecosystem: "maven", names: ["org.bouncycastle:bcprov-jdk18on"], display: "Bouncy Castle (bcprov-jdk18on)",
    caps: [{ cap: "ML-KEM", since: "1.79" }, { cap: "ML-DSA", since: "1.79" }],
    caution: "1.78.1 and earlier only have the pre-standard Kyber and Dilithium, which do not interoperate with ML-KEM and ML-DSA.",
    latestChecked: "1.79", source: "https://repo1.maven.org/maven2/org/bouncycastle/bcprov-jdk18on/1.79/", checked: CHECKED,
  },

  // ---------- .NET ----------
  {
    ecosystem: "nuget", names: ["bouncycastle.cryptography"], display: "BouncyCastle.Cryptography",
    caps: [{ cap: "ML-KEM", since: "2.5.0" }, { cap: "ML-DSA", since: "2.5.0" }],
    latestChecked: "2.7.0", source: "https://www.nuget.org/packages/BouncyCastle.Cryptography/2.5.0", checked: CHECKED,
  },

  // ---------- Ruby ----------
  {
    ecosystem: "gem", names: ["net-ssh"], display: "net-ssh",
    caps: [{ cap: "hybrid SSH", since: "8.3.0", note: "mlkem768x25519-sha256, offered first when available" }],
    needs: "OpenSSL 3.5 or later, plus the net-ssh-ext gem (no released openssl gem has PKey#decapsulate yet)",
    latestChecked: "8.3.0", source: "https://github.com/net-ssh/net-ssh/blob/master/CHANGES.txt", checked: CHECKED,
  },
  {
    ecosystem: "gem", names: ["jwt"], display: "ruby-jwt", caps: [],
    alternative: "keep JWT signing classical for now and plan for ML-DSA when your JWT library supports it",
    latestChecked: "3.4.0", source: "https://rubygems.org/gems/jwt", checked: CHECKED,
  },

  // ---------- PHP ----------
  {
    ecosystem: "composer", names: ["phpseclib/phpseclib"], display: "phpseclib", caps: [],
    alternative: "terminate TLS and SSH in front of PHP with software that has hybrid key exchange (for example OpenSSL 3.5 or OpenSSH 10)",
    latestChecked: "4.0.4", source: "https://github.com/phpseclib/phpseclib/blob/master/CHANGELOG.md", checked: CHECKED,
  },
  {
    ecosystem: "composer", names: ["firebase/php-jwt"], display: "firebase/php-jwt", caps: [],
    alternative: "keep JWT signing classical for now and plan for ML-DSA when your JWT library supports it",
    latestChecked: "7.3.0", source: "https://github.com/firebase/php-jwt/blob/main/CHANGELOG.md", checked: CHECKED,
  },
  // ---------- system software found in container images (OS packages or version strings in binaries) ----------
  {
    ecosystem: "system", names: ["openssl"], display: "OpenSSL (system)",
    caps: [
      { cap: "ML-KEM", since: "3.5.0" },
      { cap: "ML-DSA", since: "3.5.0", note: "SLH-DSA too" },
      { cap: "hybrid TLS", since: "3.5.0", note: "X25519MLKEM768 is offered by default in TLS 1.3" },
    ],
    caution: "Applications that bundle their own OpenSSL (Node.js, Python wheels such as cryptography) use that copy, not this one.",
    latestChecked: "4.1.1",
    source: "https://github.com/openssl/openssl/blob/openssl-3.5.0/NEWS.md", checked: CHECKED_M20,
  },
  {
    ecosystem: "system", names: ["openssh"], display: "OpenSSH (system)",
    caps: [
      { cap: "hybrid SSH", since: "9.0", note: "sntrup761x25519-sha512 is the default key exchange from 9.0; mlkem768x25519-sha256 is offered from 9.9 and preferred from 10.0" },
    ],
    latestChecked: "10.6p2",
    source: "https://github.com/openssh/openssh-portable/blob/V_10_0_P1/myproposal.h", checked: CHECKED_M20,
  },

  // ---------- Swift (SwiftPM) and Dart (pub); checked for M19 ----------
  {
    ecosystem: "swiftpm", names: ["github.com/apple/swift-crypto"], display: "swift-crypto",
    caps: [
      { cap: "ML-KEM", since: "4.0.0", note: "MLKEM768 and MLKEM1024, plus the X-Wing hybrid (XWingMLKEM768X25519)" },
      { cap: "ML-DSA", since: "4.0.0", note: "MLDSA65 and MLDSA87" },
    ],
    caution: "On Apple platforms swift-crypto re-exports CryptoKit, so these types also depend on the OS version the app targets; check Apple's availability notes for MLKEM768 and MLDSA65 before relying on them.",
    latestChecked: "5.2.0",
    source: "https://github.com/apple/swift-crypto/blob/4.0.0/Sources/Crypto/KEM/MLKEM.swift", checked: CHECKED_M19,
  },
  {
    ecosystem: "pub", names: ["pointycastle"], display: "PointyCastle", caps: [],
    alternative: "no maintained Dart package we checked has ML-KEM or ML-DSA yet: do the post-quantum step on the server, or through platform code (swift-crypto on iOS, a JCA provider such as Bouncy Castle on Android)",
    latestChecked: "4.0.0", source: "https://github.com/bcgit/pc-dart", checked: CHECKED_M19,
  },
  {
    ecosystem: "pub", names: ["cryptography"], display: "cryptography (Dart)", caps: [],
    alternative: "no maintained Dart package we checked has ML-KEM or ML-DSA yet: do the post-quantum step on the server, or through platform code (swift-crypto on iOS, a JCA provider such as Bouncy Castle on Android)",
    latestChecked: "2.9.0", source: "https://github.com/dint-dev/cryptography", checked: CHECKED_M19,
  },
  {
    ecosystem: "pub", names: ["dart_jsonwebtoken"], display: "dart_jsonwebtoken", caps: [],
    alternative: "keep JWT signing classical for now and plan for ML-DSA when your JWT library supports it",
    latestChecked: "3.4.1", source: "https://github.com/jonasroussel/dart_jsonwebtoken", checked: CHECKED_M19,
  },
];

const key = (eco: Ecosystem, name: string) => `${eco}:${name.toLowerCase()}`;
const INDEX = new Map(LIBRARIES.flatMap((e) => e.names.map((n) => [key(e.ecosystem, n), e] as const)));
export const libraryEntry = (eco: Ecosystem, name: string) => INDEX.get(key(eco, name));
