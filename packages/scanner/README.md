# QSafe scanner

QSafe finds the cryptography in a codebase that a quantum computer would break, plus classical weaknesses and exposed
secrets found along the way. It writes a CycloneDX 1.7 **Cryptographic Bill of Materials (CBOM)**.

This is milestone 3 of the MVP: **deterministic detectors only**. No AI model is involved yet, nothing is sent over the
network, and the package has **zero runtime dependencies** (Node.js 20+ only), so it runs in air-gapped environments.

> The product name lives in one place: `src/brand.ts` (plus the `bin` entry in `package.json`).

## Run it

From the repository root:

```bash
npm install
npm run qsafe -- scan ./path/to/repo                    # builds, then scans
npm run qsafe -- scan ./path/to/repo --out ./report --fail-on quantum-vulnerable
```

Or, inside this package: `npm run build && node dist/cli.js scan <path>`.

| Option | Meaning |
|---|---|
| `--out <dir>` | Report folder (default `./qsafe-report`) |
| `--format json,cbom` | `findings.json` (every finding, with plain-language messages) and/or `cbom.cdx.json` |
| `--fail-on <risk>` | Exit code 1 if any finding is at least `secret-exposed`, `classically-weak` or `quantum-vulnerable`, for CI |
| `--include-vendor` | Also scan `vendor/` and `third_party/` |

`--sector`, `--ai` (M4) and `--contracts` (M5) are rejected with a clear message until their milestones land.

## What it detects

| Area | Covered |
|---|---|
| **Python** | `cryptography`, PyCryptodome, `hashlib`, `hmac`, PyNaCl, paramiko, `ssl`, PyJWT |
| **Java / Kotlin** | JCA: `KeyPairGenerator`, `Signature`, `Cipher`, `KeyAgreement`, `MessageDigest`, `Mac`, `SSLContext`; BouncyCastle PQC; JJWT |
| **JS / TS** | Node `crypto`, WebCrypto, jsonwebtoken, node-forge, TLS options |
| **Go** | `crypto/*` (rsa, ecdsa, ecdh, ed25519, dsa, des, rc4, md5, sha1, mlkem), `crypto/tls` versions and curves, golang-jwt |
| **C# / .NET** | `RSA`, `ECDsa`, `ECDiffieHellman`, `DSA`, hashes, legacy ciphers, `SslProtocols`, `MLKem`/`MLDsa`, JWT |
| **TLS servers** | nginx, Apache, OpenSSL config: protocols, cipher strings, key-exchange groups (hybrid ML-KEM detected), DH params |
| **SSH** | `sshd_config`/`ssh_config` (KEX incl. `mlkem768x25519`, host keys, ciphers, MACs), `authorized_keys`, `known_hosts`, `*.pub` |
| **X.509** | PEM/DER certificates: key type and size, signature algorithm (read from the certificate's own OID), expiry past 2030 |
| **Keys and keystores** | PEM and OpenSSH private keys (algorithm named, value masked), JKS/JCEKS truststores (certificates parsed), PKCS#12/BKS flagged |
| **Cloud KMS** | Terraform and CloudFormation: AWS KMS key specs, ACM key algorithms, Google Cloud KMS, Azure Key Vault, `tls_private_key`, ELB/CloudFront TLS policies |
| **Kubernetes** | Secrets (key names and whether values are committed, never the values), TLS secrets (certificate parsed), cert-manager `Certificate` keys |
| **VPN / IPsec** | strongSwan and Libreswan proposals (MODP/ECP groups, ML-KEM additional key exchange), OpenVPN, WireGuard (pre-shared key recognised) |
| **Secrets** | Private keys, AWS keys, GitHub/Slack tokens, JWTs, bearer tokens, passwords in config and connection strings |

Each finding records **two separate questions**:
- **Is it quantum-vulnerable?** Yes for RSA, ECC, DH, DSA and EdDSA.
- **Is it weak today?** Yes for MD5, SHA-1, DES/3DES, RC4, ECB mode, TLS ≤ 1.1, and RSA or DH under 2048 bits.

The overall risk is the worse of the two. Every finding also gets a plain-language message, a confidence level and, where one applies, a suggested replacement.

## Secrets never leave the scanner

- Every file is redacted **before** any snippet is cut from it.
- Snippets are redacted a second time on their way out.
- A test scans the fixture and fails if any planted secret appears anywhere in `findings.json` or the CBOM. That covers every private-key line, the AWS keys, the passwords and the keystore password.
- The same `redact()` function will guard the AI layer in M4.

## Accuracy

### On the demo fixture (`fixtures/acme-bank`)

A fake bank codebase with 85 hand-labelled findings across all 17 detector families. It also contains deliberate traps that must **not** be reported:
- algorithm names in comments, docstrings and Markdown
- `usedforsecurity=False`
- environment-variable lookups and `${PLACEHOLDER}` values

`npm run eval` prints this table, and a test fails if it drops below 100%:

| | Expected | Found | False positives | Misses | Precision | Recall |
|---|---|---|---|---|---|---|
| acme-bank | 85 | 85 | 0 | 0 | 100% | 100% |

That is a regression gate, not a claim about real code: I wrote the fixture and the rules together.

### On public repositories (manually reviewed, 9 Dec 2026)

| Repository (commit) | Findings in library code | Findings in tests |
|---|---|---|
| [paramiko](https://github.com/paramiko/paramiko) `e930732` | 25 | 68 (test keys, test passwords, test crypto calls) |
| [node-jsonwebtoken](https://github.com/auth0/node-jsonwebtoken) `b924272` | 0 | 74 (test keys, test JWTs, JWT algorithm options) |

What the review found in paramiko's library code:
- **All 25 findings point at real cryptography.**
- **3 false positives fixed during the review.**
  - The cases: `password=password` (a keyword argument), `POLICY_CREATE_SECRET = 0x00000020`, and `bag.passphrase = passphrase`.
  - The fix: unquoted `key = value` secrets are now only matched in config files, never in source code. All three cases are now regression tests.
- **Misses found by searching the source by hand, now covered by rules and tests:**
  - bare `sha1()` after `from hashlib import sha1`
  - curves referenced as `ec.SECP256R1` without a call
  - Ed25519 via PyNaCl
- **Risk overstated (5 of 25):**
  - **2 findings:** X25519 in `kex_mlkem.py` is reported as quantum-vulnerable, but it is the classical half of an ML-KEM hybrid.
  - **2 findings:** SHA-1 is reported as weak, but OpenSSH's file formats require it there (the `%C` token and hashed `known_hosts`).
  - **1 finding:** a type annotation is counted as a use.

In node-jsonwebtoken, the library declares its algorithms in lists (`['RS256', …]`) rather than in calls, so nothing in the library code is reported. The usages in its tests are found.

**Honest headline:** on real code the detectors find real cryptography with very few outright false positives. The risk label is context-free, though, so expect some findings that are technically right but low-impact. Ranking those, and spotting hybrid context, is a job for M4's AI layer.

## Known limitations

- **Line-based rules, not a parser:**
  - Code quoted inside a string (e.g. a template string containing `createHash('md5')`) is still reported.
  - A key size set far from the call (more than about 8 lines away) is missed; the finding then shows "RSA" without a size.
- **No data flow:** a hash used for a cache key looks the same as one used for a signature, unless the code says `usedforsecurity=False`.
- **Hybrid context:** the classical half of a hybrid scheme in code is reported as quantum-vulnerable. In configs, hybrid groups are recognised.
- **Encrypted material:** keystores and passphrase-protected keys can't be inspected without the password; they're reported as exposed secrets of unknown algorithm.
- **AWS ELB policy names:** "PQ" in a policy name is taken as hybrid key exchange at low confidence; check AWS's policy table.
- **Not covered yet:** Rust, C/C++, PHP and Ruby code; Helm templates; and binaries other than certificates and keystores.

## Tests

`npm test` runs 131 tests:
- positive and negative cases for every language and config type
- certificate, keystore and SSH-key parsing
- secret detection and redaction
- the full-fixture evaluation
- CBOM validation against the official CycloneDX 1.7 JSON schema (`schema/`, downloaded from cyclonedx.org)
- CLI exit codes

## Fixture data

- `fixtures/generate-keys.mjs` created the demo keys, certificates, truststore and WireGuard config.
- The output is **committed**, so the tests run on versioned files and history shows any change.
- Everything in `fixtures/` is fake and labelled as such. AWS's own documented example key stands in for real credentials.
- GitHub's secret scanning is left on: if it flags these files, review the alert and dismiss it as test data.
