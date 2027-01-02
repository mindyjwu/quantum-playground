# QSafe scanner

QSafe finds the cryptography in a codebase that a quantum computer would break, plus classical weaknesses and exposed
secrets found along the way. It writes a CycloneDX 1.7 **Cryptographic Bill of Materials (CBOM)**. It can also read
your **contracts** (DOCX, PDF, text) and flag clauses that lock you into quantum-vulnerable cryptography.

It then turns the findings into a **migration plan**. Each item has a risk score that explains every point, an owner
with the evidence behind the assignment, a rough effort, and the regulatory references for your sector. It also writes
a **one-page CISO summary**.

It also reads your **manifests and lockfiles** and answers **"can we migrate yet?"**: which of your crypto libraries and
runtimes can already do ML-KEM, ML-DSA or hybrid key exchange at the version you use, and which need an upgrade or a
replacement. See [Can we migrate yet?](#can-we-migrate-yet-libraries-and-runtimes).

Every **certificate** it finds gets a **"reissue by" date**, with the reasons, in the plan and in a calendar file
(`certificates.ics`). See [Certificate lifetimes](#certificate-lifetimes-reissue-by).

Files only show what is configured. **`qsafe probe`** checks **live servers you list**: what TLS and SSH actually
negotiate, whether X25519MLKEM768 hybrid key exchange is used, which old versions are still accepted, and the
certificate presented. See [Live servers](#live-servers-qsafe-probe).

**Deterministic first.** Detection, scoring, owners and the plan are rule-based, so the same input always gives the
same output. By default nothing is sent over the network, so it runs in air-gapped environments. The two opt-in exceptions are `--ai` with Claude and `qsafe probe` / `--probe`. Code and config
scanning needs only Node.js 20+. There are two package dependencies, each loaded only when needed: the Anthropic SDK
for `--ai`, and Mozilla's pdf.js (`pdfjs-dist`) for PDF contracts, which needs Node.js 22.13+.

An **optional AI review** (`--ai`: Claude, or a local open-weight model through Ollama so code never leaves your machine) adds plain-English explanations, migration steps, effort
estimates and a second opinion on false positives. It never changes a score or a priority.

**Try it on the web:** the [Scanner page](https://quantum-playground-five.vercel.app/scanner) shows a full demo report and
can scan files you pick **inside your browser**. Nothing is uploaded. See [Web Scanner page](#web-scanner-page).

> The product name lives in one place: `src/brand.ts` (plus the `bin` entry in `package.json`).

## Run it

**Piloting QSafe?** Start with the [pilot guide](../../docs/pilot-guide.md): install, first scan and how to read the
results, in 15 minutes.

Three ways to run it, all the same scanner:

| | Needs | Command |
|---|---|---|
| Container | Docker | `docker run --rm --network none --user "$(id -u):$(id -g)" -v "$PWD:/scan:ro" -v "$PWD/qsafe-report:/out" ghcr.io/mindyjwu/qsafe:0.1.0 scan /scan --out /out` |
| Single file | Node.js 20+ (22.13+ for PDF contracts) | `node qsafe.mjs scan .` (from the [releases page](https://github.com/mindyjwu/quantum-playground/releases), with `SHA256SUMS`, `LICENSE` and `THIRD_PARTY_NOTICES.txt`) |
| From source | Node.js 20+, npm | `npm install && npm run qsafe -- scan .` (below) |

The single file (`npm run bundle` writes `release/qsafe.mjs`) carries the scanner, the Anthropic SDK, pdf.js and the
labelled AI-evaluation set. It isn't minified. The image holds exactly that file, on `node:22-slim` with git (for
owners from git blame), running as a non-root user. `--network none` shows nothing leaves the container.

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
| `--format <list>` | Any of `json, cbom, csv, md, html, ciso, sarif, summary, baseline, patch, ics` (default: all). See [Reports](#reports) |
| `--sector <name>` | `general`, `bank`, `healthcare` or `federal`: changes scoring, deadlines and references (default: general) |
| `--shelf-life <years>` | How long your data stays sensitive; overrides the sector's assumption |
| `--contracts <path>` | Also review contracts in this folder or file (`.docx`, `.pdf`, `.txt`, `.md`). See [Contracts](#contracts) |
| `--no-git` | Don't use git blame/log for owners (CODEOWNERS is still used) |
| `--fail-on <risk>` | Exit code 1 if any finding is at least `secret-exposed`, `classically-weak` or `quantum-vulnerable`, for CI |
| `--baseline <file>` | Known findings from an earlier scan. `--fail-on` then counts only new ones. See [CI and GitHub code scanning](#ci-and-github-code-scanning) |
| `--include-vendor` | Also scan `vendor/` and `third_party/` |
| `--probe <targets>` | Also check live servers: a targets file or a comma-separated list. See [Live servers](#live-servers-qsafe-probe) |
| `--timeout <ms>` | Per-connection timeout for probes (default 5000) |
| `--ai` | Optional AI review. See [AI review](#ai-review-optional) |
| `--ai-dry-run` | Write the exact AI requests to `ai-requests.json` and send nothing |
| `--provider`, `--model`, `--ai-max`, `--ai-batch` | AI provider (`claude` or `ollama`), model id, cap on distinct patterns reviewed, patterns per request |
| `--ollama-host` | Where Ollama runs (default `$OLLAMA_HOST`, then `http://127.0.0.1:11434`) |

```bash
npm run qsafe -- scan ./repo --sector bank                 # full plan, no network
npm run qsafe -- scan ./repo --sector bank --contracts ./contracts   # plus contract clauses
npm run qsafe -- scan ./repo --sector federal --ai-dry-run # see exactly what --ai would send
npm run qsafe -- scan ./repo --sector healthcare --ai      # with Claude review (needs credentials)
npm run qsafe -- probe api.example.com ssh://bastion.example.com   # live servers you own, no code
npm run qsafe -- scan ./repo --probe servers.txt           # code and live servers in one plan
npm run qsafe -- portfolio --repos repos.txt --sector bank # many repositories, one roll-up
```

## What it detects

| Area | Covered |
|---|---|
| **Python** | `cryptography`, PyCryptodome, `hashlib`, `hmac`, PyNaCl, paramiko, `ssl`, PyJWT |
| **Java / Kotlin** | JCA: `KeyPairGenerator`, `Signature`, `Cipher`, `KeyAgreement`, `KeyGenerator`, `MessageDigest`, `Mac`, `SSLContext`; BouncyCastle PQC; JJWT |
| **Android** | Android Keystore: `KeyProperties.KEY_ALGORITHM_RSA`/`_EC` with the key size or curve from `KeyGenParameterSpec`, weak `DIGEST_MD5`/`DIGEST_SHA1`, `BLOCK_MODE_ECB` |
| **Swift** | CryptoKit (`P256`/`P384`/`P521`, `Curve25519`, `Insecure.MD5`/`SHA1`, `HMAC<…>`, `SHA256`…, `AES.GCM`, `ChaChaPoly`, and the post-quantum `MLKEM768`/`MLKEM1024`, `MLDSA65`/`MLDSA87`, X-Wing hybrid), the Security framework (`SecKey` key types and sizes, `SecKeyAlgorithm`), CommonCrypto, Network framework TLS versions |
| **Objective-C** | CommonCrypto (`CC_MD5`/`CC_SHA1`, `CCHmac`, `kCCAlgorithmDES`/`3DES`/`RC4`, `kCCOptionECBMode`), the Security framework, `kTLSProtocol…`, and the OpenSSL C rules |
| **Dart / Flutter** | `package:crypto` hashes and HMAC, PointyCastle (RSA and EC keys, `Signer`, ciphers, digests), `package:cryptography`, `package:encrypt` (AES modes, RSA), dart_jsonwebtoken |
| **JS / TS** | Node `crypto`, WebCrypto, jsonwebtoken, node-forge, TLS options |
| **Go** | `crypto/*` (rsa, ecdsa, ecdh, ed25519, dsa, des, rc4, md5, sha1, mlkem), `crypto/tls` versions and curves, golang-jwt |
| **C# / .NET** | `RSA`, `ECDsa`, `ECDiffieHellman`, `DSA`, hashes, legacy ciphers, `SslProtocols`, `MLKem`/`MLDsa`, JWT |
| **Rust** | RustCrypto (`rsa`, `p256`/`p384`/`k256`, `sha1`, `md-5`, `hmac`, `ml-kem`), ring, ed25519-dalek, x25519-dalek, the `openssl` crate, rustls versions, jsonwebtoken |
| **C / C++** | OpenSSL (`EVP_PKEY` keygen incl. ML-KEM/ML-DSA by name, legacy `RSA_`/`EC_KEY_`/`DH_`/`DSA_` APIs, digests, ciphers, TLS versions and groups), libsodium |
| **PHP** | OpenSSL extension (`openssl_pkey_new`, `openssl_sign`, `openssl_encrypt`), `md5`/`sha1`/`hash`/`hash_hmac`, phpseclib, sodium, firebase/php-jwt, stream and cURL TLS versions |
| **Ruby** | `OpenSSL::PKey` (RSA, EC, DSA, DH, `generate_key`), signing calls (`sign`, `sign_pss`, `dsa_sign_asn1`), `Digest`, `OpenSSL::HMAC`, `OpenSSL::Cipher`, TLS versions, RbNaCl, ruby-jwt |
| **iOS App Transport Security** | `Info.plist`: exception domains with `NSExceptionMinimumTLSVersion` below TLS 1.2, and `NSAllowsArbitraryLoads` |
| **TLS servers** | nginx, Apache, OpenSSL config: protocols, cipher strings, key-exchange groups (hybrid ML-KEM detected), DH params |
| **SSH** | `sshd_config`/`ssh_config` (KEX incl. `mlkem768x25519`, host keys, ciphers, MACs), `authorized_keys`, `known_hosts`, `*.pub` |
| **X.509** | PEM/DER certificates: key type and size, signature algorithm (read from the certificate's own OID), expiry past 2030 |
| **Keys and keystores** | PEM and OpenSSH private keys (algorithm named, value masked), JKS/JCEKS truststores (certificates parsed), PKCS#12/BKS flagged |
| **Cloud KMS** | Terraform and CloudFormation: AWS KMS key specs, ACM key algorithms, Google Cloud KMS, Azure Key Vault, `tls_private_key`, ELB/CloudFront TLS policies |
| **Kubernetes** | Secrets (key names and whether values are committed, never the values), TLS secrets (certificate parsed), cert-manager `Certificate` keys, ingress-nginx `ssl-protocols`/`ssl-ciphers`/`ssl-ecdh-curve` (ConfigMaps, annotations, Helm values) |
| **Helm** | Templates are rendered with the chart's `values.yaml` (line numbers kept), so a cert-manager key set in values is read correctly and the finding names the value to change. Values that look like credentials are never rendered into templates |
| **VPN / IPsec** | strongSwan and Libreswan proposals (MODP/ECP groups, ML-KEM additional key exchange), OpenVPN, WireGuard (pre-shared key recognised) |
| **Container images** | `docker save` and OCI archives: the files the image adds, secrets deleted by later layers, OS packages (dpkg, apk), installed Python, Node and Java libraries, Go build info and OpenSSL inside binaries. See [Container images](#container-images-qsafe-scan-apptar) |
| **Secrets** | Private keys, AWS keys, GitHub/Slack tokens, JWTs, bearer tokens, passwords in config and connection strings |

Each finding records **two separate questions**:
- **Is it quantum-vulnerable?** Yes for RSA, ECC, DH, DSA and EdDSA.
- **Is it weak today?** Yes for MD5, SHA-1, DES/3DES, RC4, ECB mode, TLS ≤ 1.1, and RSA or DH under 2048 bits.

The overall risk is the worse of the two. Every finding also gets a plain-language message, a confidence level and, where one applies, a suggested replacement.

## Reports

| File | For |
|---|---|
| `findings.json` | Every finding, with a plain-language message, plus documents that could not be read |
| `cbom.cdx.json` | CycloneDX 1.7 CBOM, for tools that read SBOM/CBOM. Crypto libraries are listed with their purl and post-quantum status, runtimes as platforms. Contract clauses are obligations, not deployed assets, so they are left out |
| `plan.json` | The full migration plan, machine-readable |
| `migration-plan.csv` | Spreadsheets and ticket imports. Cells that a spreadsheet would run as a formula are neutralised |
| `migration-plan.md` | Pull requests and wikis. Includes "Can we migrate yet?" for your crypto libraries and runtimes |
| `migration-plan.html` | One self-contained page: no scripts, no external fonts or images, light and dark mode |
| `ciso-summary.md` / `.html` | One page: headline, top 5, next 90 days, deadlines, and how sure we are |
| `qsafe.sarif` | SARIF 2.1.0 for GitHub code scanning and other tools. Actionable code findings only: no snippets, owners, AI notes or contract findings |
| `qsafe-baseline.json` | Today's findings as fingerprints (no code), to commit and pass to `--baseline` |
| `ci-summary.md` / `ci-result.json` | Short Markdown summary for a CI run page, and the counts and gate result as JSON |
| `certificates.csv` / `.ics` | A reissue-by date for every certificate found, as a spreadsheet and as calendar events. Written only when there are certificates (see [Certificate lifetimes](#certificate-lifetimes-reissue-by)) |
| `fixes.patch` | Suggested edits for mechanical fixes, as a unified diff. Written only when there are some; nothing is applied (see [Suggested fixes](#suggested-fixes)) |

## Suggested fixes

Where a fix is mechanical, QSafe writes the exact edit to `fixes.patch` and shows it as a diff in the migration plan,
the HTML report, SARIF (`result.fixes`) and the web Scanner page. **It never changes your files.** You review the edit,
then apply it yourself:

```bash
git apply --check qsafe-report/fixes.patch && git apply qsafe-report/fixes.patch   # from the repository root
```

Paths in the patch are relative to the repository root when the scanned folder is in git (even with `--no-git`;
`git apply` run in a subfolder with folder-relative paths exits successfully and changes nothing), otherwise to the
scanned folder (`patch -p1 < fixes.patch` there). `--no-fixes` turns it off.

| Kind | What it does | Where |
|---|---|---|
| **Tightens** | Raises the TLS floor to 1.2 (and a maximum to 1.3) | nginx, Apache, ingress-nginx, OpenSSL config, OpenVPN, Go, Node.js, Python, Ruby, Rust, C (OpenSSL), PHP, C# |
| **Tightens** | Removes weak cipher suites, keeping the strong ones already listed | nginx, Apache, OpenSSL `CipherString`, ingress-nginx |
| **Tightens** | Removes weak SSH ciphers, MACs, SHA-1 key exchange and `ssh-rsa`/`ssh-dss` signatures | `sshd_config`, `ssh_config` |
| **Tightens** | `default_md` to sha256, `default_bits` below 2048 to 3072 | `openssl.cnf` |
| **Check versions** | Puts `X25519MLKEM768` first in the TLS groups | nginx, ingress-nginx, Apache, OpenSSL config, C (OpenSSL), Node.js, Go |
| **Check versions** | Puts `mlkem768x25519-sha256,sntrup761x25519-sha512@openssh.com` first in `KexAlgorithms` | `sshd_config`, `ssh_config` |
| **Check versions** | `cipher BF-CBC` (and other 64-bit ciphers) to `AES-256-GCM` | OpenVPN |

"Tightens" edits remove weak options: modern peers are unaffected, but very old ones that only speak the removed
options can't connect any more. "Check versions" edits add something older software may not recognise. An nginx built
with OpenSSL before 3.5, or an sshd before 9.9, refuses to start with an unknown group, so each of these fixes says
what it needs and how to check it (`nginx -t`, `sshd -t`, …).

**Guarantees, each checked by a test:**
- Each fix re-reads the real line and checks the pattern itself. Templated values (`{{ }}`, `${ }`), lists using
  `+`/`-`/`^` modifiers, lines that are entirely weak options, and anything that doesn't match exactly get no fix.
- A line with anything secret-shaped is never touched.
- Inserted text comes from QSafe's fix catalogue, never from your files, so SARIF and the web page can carry a fix
  without carrying your code.
- If a file changed since the scan, it's left out of the patch rather than guessed.
- Applying the patch to both demo fixtures fixes every targeted finding and changes nothing else: on the demo bank,
  findings that are weak today drop from 23 to 11 and two key exchanges become post-quantum hybrid; on the polyglot
  fixture, 12 to 8. The patched Go, Ruby and PHP files still parse.

**What it doesn't fix, on purpose:** key generation, signatures, JWT algorithms, certificates, hashes and ciphers in
code, cloud key specs and IPsec proposals. These change stored data, key material or what a peer must accept, so a
correct edit depends on context a line can't show. The plan gives the replacement and the steps instead.

## Can we migrate yet? (libraries and runtimes)

A finding tells you RSA is in your code; it doesn't tell you whether your libraries can do anything else yet. QSafe
reads manifests and lockfiles and checks each crypto library and language runtime against a catalogue of versions
we checked by hand. The result is in `plan.json` (`libraries`, `summary.readiness`), the Markdown and HTML plans, the
CISO summary, the CBOM and the web Scanner page, and one line on the console:

```
Libraries: Not yet everywhere. Of 13 crypto libraries and runtimes found, 10 need an upgrade and 2 have no post-quantum support yet. 1 can already do post-quantum cryptography.
```

| Ecosystem | Files read |
|---|---|
| JavaScript | `package-lock.json` / `npm-shrinkwrap.json` (v1 to v3), `yarn.lock` (v1 and Berry), `pnpm-lock.yaml`, `package.json` (including `engines.node`), `.nvmrc`, `.node-version` |
| Python | `requirements*.txt`, `poetry.lock`, `uv.lock`, `pdm.lock`, `Pipfile.lock`, `pyproject.toml` (PEP 621 and Poetry) |
| Rust, Go | `Cargo.lock`; `go.mod` (`toolchain`, else the `go` directive, and `require`) |
| Java | `pom.xml` (with `${properties}` and `maven.compiler.release`), `build.gradle(.kts)` (including toolchains), `gradle.lockfile` |
| Ruby, PHP, .NET | `Gemfile.lock`, `Gemfile`; `composer.lock`, `composer.json`; `*.csproj`, `Directory.Packages.props`, `packages.lock.json` (`TargetFramework` gives the .NET version) |
| Dart / Flutter, Swift | `pubspec.lock`, `pubspec.yaml`; `Package.resolved` (v1 to v3), `Package.swift` (packages are named by repository, e.g. `github.com/apple/swift-crypto`) |
| Container images | dpkg and apk databases (system OpenSSL and OpenSSH), Python `dist-info`, `node_modules`, Java archives, the JDK `release` file, Go build info, OpenSSL version strings in binaries, and `NODE_VERSION`/`JAVA_VERSION`/`GOLANG_VERSION` in the image's environment. See [Container images](#container-images-qsafe-scan-apptar) |

Each library gets one status: **Ready**, **Partly ready** (some capabilities need a newer version), **Upgrade
needed** (with the version for each capability), **No post-quantum support** (with what to use instead),
**Prototype only**, **Depends on system OpenSSL**, or **Version unknown**. A lockfile beats its manifest in the same
folder; across folders the oldest version counts. When the version comes from a constraint (`>=3.4`) or a build
target (`maven.compiler.release`), the report says so: the version you run may be newer.

**The catalogue** (`src/deps/catalog.ts`) has 33 libraries and runtimes. Every entry was checked on 11 Dec 2026 (the Swift, Dart, system OpenSSL and OpenSSH ones on 15 Dec 2026)
against a primary source (release notes, changelog, the library's source or the published package) and links it.
Some of what that turned up:

| | ML-KEM | ML-DSA | Hybrid key exchange |
|---|---|---|---|
| Go | 1.24 (`crypto/mlkem`) | 1.27 (`crypto/mldsa`) | TLS: 1.24, on by default |
| Node.js | 24.7.0 | 24.7.0 | TLS: 24.5.0 (bundled OpenSSL 3.5) |
| Java (JDK) | 24 | 24 | TLS: 27 (`X25519MLKEM768` first by default) |
| .NET | 10 | 10 | |
| Python `cryptography` | 48.0.0 (wheels, or OpenSSL 3.5+) | 48.0.0 | |
| PyCryptodome | 4.2.0 | 4.1.0 | |
| Bouncy Castle (Java / .NET) | 1.79 / 2.5.0 | 1.79 / 2.5.0 | |
| `@noble/post-quantum` | 0.2.0 | 0.2.0 | |
| `jose` (npm) | | 6.1.0 (JWS) | |
| CIRCL (Go) | v1.4.0 | v1.5.0 | |
| `aws-lc-rs` / `rustls` | 1.12.0 | | `rustls` TLS: 0.23.27 by default |
| Paramiko / `x/crypto/ssh` / net-ssh | | | SSH: 5.1.0 / v0.38.0 / 8.3.0 |

`jsonwebtoken`, `node-forge`, PyJWT, `ring`, ruby-jwt, phpseclib and `firebase/php-jwt` had no ML-KEM or ML-DSA up
to the latest version we checked (each entry names it). `liboqs-python` is marked prototype-only, as Open Quantum Safe
describes it.

**Limits:** a library not in the catalogue isn't listed; that means "not checked", never "not supported". Versions
come from files, not from the running system, and a library compiled against a system OpenSSL depends on that
OpenSSL. These are not findings: they don't change scores or `--fail-on`. They say whether the fixes in the plan are
possible with the versions you have.

## Certificate lifetimes (reissue by)

Certificates are where the post-quantum switch becomes a date in someone's calendar. Every distinct certificate QSafe
finds (in PEM/DER files, keystores, Kubernetes secrets, or presented by a [live server](#live-servers-qsafe-probe))
gets one row, however many places it was found in, with a **reissue-by date**: the earliest of

| Rule | Date |
|---|---|
| Expired, or weak today (e.g. RSA-1024, SHA-1) | Now |
| Renewal | A third of its lifetime before expiry, at most 30 days early (the usual margin for automated renewal) |
| Quantum-vulnerable key or signature, valid past the sector's signature deadline | That deadline: 2030-12-31 ([NIST IR 8547](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf) deprecates quantum-vulnerable signatures after 2030) |

A certificate valid until 2037 with an RSA key is therefore due by 2030-12-31, not 2037.

**Publicly trusted TLS certificates** also get the longest lifetime their *next* certificate may have, and so how many
renewals a year to automate. The CA/Browser Forum's
[Baseline Requirements §6.3.2](https://github.com/cabforum/servercert/blob/main/docs/BR.md#632-certificate-operational-periods-and-key-pair-usage-periods)
(version 2.3.2, Ballot SC-081v3) cap them at:

| Issued on or after | Maximum validity |
|---|---|
| (before 2026-03-15) | 398 days |
| 2026-03-15 | 200 days |
| 2027-03-15 | 100 days |
| 2029-03-15 | 47 days |

Validity is counted as the BR counts it: notBefore through notAfter inclusive, any part of a day counting as a day.
These limits don't apply to private CAs, which set their own. QSafe says how it judged trust: a live probe that
verified against the default trust store means **public**; self-signed, or a probe that didn't verify, means
**private**; a certificate found in a file is **unknown**, and gets the public limits as "if publicly trusted".

Where it shows up:
- `migration-plan.md` / `.html`: a "Certificates: reissue by" table, linked to the plan items.
- `certificates.csv`: every field, for a spreadsheet or ticket import.
- `certificates.ics`: one all-day event per reissue date (with the reasons, owners and locations), plus the dates the
  public limits drop if any certificate might be public. Import it into Outlook, Google Calendar or Apple Calendar.
- `ciso-summary`: one line in "Next 90 days" when something is due.
- `plan.json`: `certificates` and `summary.certificates`.

## Live servers (`qsafe probe`)

Config files say what *should* happen. A load balancer, CDN or old appliance in front of them decides what *does*.
`qsafe probe` connects to servers **you list** and records what they negotiate:

```bash
npm run qsafe -- probe api.example.com mail.example.com:993 ssh://bastion.example.com
npm run qsafe -- probe --targets servers.txt --sector bank
npm run qsafe -- scan ./repo --probe servers.txt          # one plan for code and servers
```

A targets file has one server per line, optionally followed by its owner, which goes into the plan as the owner, with
the evidence "owner given for tls://… in the targets file":

```text
# servers.txt
api.example.com           @edge-team
ldaps://dir.example.com   Identity Team
ssh://bastion.example.com @infra
10.20.0.5:8443
```

`host` means TLS on port 443; port 22 or `ssh://` means SSH. `tls://`, `https://`, `ldaps://` (636), `imaps://` (993),
`smtps://` (465) and `wss://` are accepted. Ranges, wildcards and CIDR blocks are refused, and a run takes at most 256
targets: QSafe is not a network scanner. Before connecting it always prints what it will contact, even with
`--quiet`. **Only probe systems you own or are authorised to test.**

**What it checks and reports**

| Line | TLS | SSH |
|---|---|---|
| 1 | Key exchange chosen when offered X25519MLKEM768 first: hybrid, or the classical group (Wave 1). A server without TLS 1.3 can't use post-quantum key exchange | Key exchange offered: ML-KEM or sntrup761 hybrid, or classical only (Wave 1); SHA-1 and 1024-bit groups are weak today |
| 2 | Versions accepted; TLS 1.0 and 1.1 are weak today (RFC 8996) | Host key algorithms: quantum-vulnerable signatures (Wave 2); `ssh-rsa` (SHA-1) and DSA are weak today |
| 3 | Weak cipher suites chosen for an old client (3DES, RC4, NULL, export) | Weak ciphers and MACs offered (CBC, 3DES, arcfour, MD5, 96-bit) |
| 4 | Certificate: key, signature, expiry, and whether it verifies against the default trust store (Wave 2) | |

Findings go through the same scoring, waves, owners, plan, CBOM and CISO summary as code. They have no file in the
repository, so they are left out of SARIF. Servers that don't answer are listed under "Not analysed", and the CISO
summary says how many of the listed servers answered.

**What it sends.** Each TLS target gets five short connections: a TLS 1.3 ClientHello that offers X25519MLKEM768
first, then one hello each at TLS 1.2, 1.1 and 1.0, and one full handshake to read the certificate (not verified,
so self-signed and internal certificates can still be reported). The hellos stop at the server's reply; no key is
ever used. The ML-KEM part of the hybrid key share is a well-formed ML-KEM-768 key with all-zero coefficients
(FIPS 203 accepts it), so building it needs no post-quantum library. Each SSH target gets one connection: QSafe
sends its version line (`SSH-2.0-QSafe_probe`), reads the server's KEXINIT, and closes. No login is attempted.
Text from the server is reduced to plain printable characters before it reaches a report.

**Limits**

- It sees what the server answers to **this** client from **this** network. A CDN or load balancer may answer differently in other regions or to other clients, and a server behind a VPN isn't reachable from outside it.
- **Proxies:** connections are direct. Through a TLS-intercepting proxy you would be probing the proxy, not the server.
- SSH: it reports what the server **offers**; which algorithm is used also depends on the client.
- TLS: one hello per version shows what the server picks for our list, not every suite it accepts. It is not a full TLS audit (no checks for renegotiation, compression or known implementation bugs).
- Validated against OpenSSL 3.5 (through Node.js) and OpenSSH 9.6p1. Other servers should work, since only standard messages are read, but haven't been tested.

## CI and GitHub code scanning

Turning on a scanner in a large codebase usually fails hundreds of builds on day one, so the gate gets switched off.
QSafe avoids that with a **baseline**: record what is there today, then fail only on findings that are **new**.
Legacy findings stay visible in the plan and in code scanning; they just don't block merges.

**GitHub Action** (this repository's `action.yml`):

```yaml
# .github/workflows/qsafe.yml
name: QSafe
on: [pull_request, push]
permissions:
  contents: read
  security-events: write   # to upload SARIF to code scanning
jobs:
  qsafe:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: mindyjwu/quantum-playground@main   # pin a release tag or commit SHA in production
        with:
          sector: bank
          fail-on: classically-weak
          baseline: .qsafe/qsafe-baseline.json
```

The action builds QSafe and scans the folder you give it. It then:
- uploads `qsafe.sarif` to code scanning, so findings appear in the Security tab and on pull requests
- writes the summary to the run page
- uploads the full report as an artifact
- fails the job only if `fail-on` is hit by a finding that isn't in the baseline

Its inputs are `path`, `sector`, `fail-on` (default `secret-exposed`), `baseline`, `contracts`, `upload-sarif`, `category`, `upload-report` and `report-name`. Its outputs are `findings`, `new-findings`, `gate`, `sarif-file` and `report-dir`.

Inputs reach the shell only as environment variables, so a crafted input can't run commands. A test enforces this.

**Baselines:**
- To create one, run a scan once and commit `qsafe-baseline.json`, for example under `.qsafe/`.
- To accept new findings later, regenerate the file and commit it. The diff shows exactly which entries were added.
- A finding's fingerprint is the rule, the file and the line's text with whitespace normalised. The line number is not part of it, so moving code doesn't create new findings. Identical lines in one file are counted separately.
- Editing a flagged line, or moving it to another file, makes it new. Its old entry counts as "fixed or moved".
- A previous `findings.json` or `qsafe.sarif` also works as a baseline.

**SARIF levels:**

| Risk | SARIF level | GitHub severity |
|---|---|---|
| Exposed secret | error | critical (9.0) |
| Weak today | error | high (7.5) |
| Quantum-vulnerable | warning | medium (6.0) |
| Quantum-weakened | note | low (3.0) |

Hybrid and quantum-safe findings are good news and are left out of SARIF.

**Notes:**
- Code scanning is free for public repositories. Private repositories need GitHub Code Security (Advanced Security), or set `upload-sarif: false` and use the summary and artifact.
- Contract findings never go into SARIF. If you pass `contracts`, the run summary and report artifact name the document and clause number but don't quote clause text. Anyone who can read the workflow runs can see them.

## Risk score, waves and sectors

Each item gets a score from 0 to 100, built from labelled factors that are printed in every report, so anyone can
check or dispute one:

| Factor | Points |
|---|---|
| Base: exposed secret / weak today / quantum-vulnerable / contract gap / quantum-weakened | 90 / 70 / 40 / 35 / 15 |
| Key exchange or encryption (harvest now, decrypt later): 0.8 × data shelf life in years, capped | up to +20 |
| Signature deadline within 6 years / certificate valid past the deadline | +10 / +10 |
| Network-facing configuration (TLS, SSH, VPN) | +10 |
| Sector boost, only when backed by a **verified** reference | +5 to +10 |
| Medium / low detection confidence (e.g. test paths) | × 0.85 / × 0.5 |

Priority: **P1** ≥ 75, **P2** ≥ 55, **P3** ≥ 30, **P4** below that. The score orders the work; it is not a probability.

The plan groups items into waves:

| Wave | Contents |
|---|---|
| **0** | Fix now: exposed secrets and broken crypto |
| **1** | Quantum-vulnerable key exchange and encryption: the harvest-now-decrypt-later exposure |
| **2** | Signatures and certificates |
| **3** | Monitor |
| **4** | Contracts: amend, or renegotiate at renewal (Legal and Vendor Management) |

**Sector profiles** (`src/sectors.ts`). Every regulatory reference is either **verified** (read in the official source,
with the date checked and the exact quote stored) or **unverified** (the reason is stored). Unverified references
appear in reports with that label and never raise a score; a test enforces this.

| Sector | Shelf-life assumption | Verified references | Unverified (reason) |
|---|---|---|---|
| Bank | 10 years | NIST IR 8547 (deprecated after 2030, disallowed after 2035) | PCI DSS v4.0.1 Req. 12.3.3 (licence wall), EU DORA RTS 2024/1774 (EUR-Lex bot check), G7 Cyber Expert Group 2024 statement (not located) |
| Healthcare | 25 years | NIST IR 8547; 45 CFR 164.312(a)(2)(iv) and (e)(2)(ii), both "Addressable"; HHS Security Rule proposal 90 FR 898 (no final rule found as of 2026-12-10) | none |
| Federal contractor | 25 years | NIST IR 8547; EO 14412 (PQC key establishment by 2030-12-31, signatures by 2031-12-31, proposed FAR rule for contractors); OMB M-26-15 | NSA CNSA 2.0 (site refuses automated requests) |

Shelf-life figures are planning assumptions, not legal retention periods. Set your own with `--shelf-life`.

## Owners, with evidence

The owner of each item comes from the strongest source available. Every source that answers is listed, so a reviewer can see when they disagree:

1. **CODEOWNERS** (`.github/`, the root or `docs/`). Uses GitHub's matching rules: the last matching rule wins, and `docs/*` doesn't match nested folders. High confidence.
2. **git blame** on the exact line, e.g. `git blame infra/nginx/nginx.conf:6: 3f2a1c9 on 2022-08-21 ("Re-enable TLS 1.0/1.1 for the legacy batch partner")`.
3. **git log**: the last commit to the file.
4. **package.json** author or maintainers.

How git is used:
- It runs as a subprocess with an argument list, never through a shell.
- Owner names and emails stay on your machine. They are never sent to an AI provider.

The demo fixture has a fictional CODEOWNERS file and a fictional history (`fixtures/acme-bank.history.json`). Git can't store a nested `.git` folder as content, so the tests replay that history into a temporary repository and check the blame results line by line.

## Contracts

`--contracts ./contracts` reads Word, PDF and text files and checks each clause with English-language rules. No AI is used. The goal is a triage list for Legal and Vendor Management: which agreements tie you to cryptography you need to replace, and which terms will slow the replacement down.

| Rule | Flags | Example |
|---|---|---|
| `contract.algorithm-mandate` | A clause that **requires** a quantum-vulnerable or weak algorithm. Prohibitions ("shall not use MD5", "neither party shall use RC4") are skipped | "Files shall be signed using RSA-2048" |
| `contract.no-crypto-agility` | The contract requires such an algorithm and has **no** agility or post-quantum language anywhere | |
| `contract.change-lock` | Changing algorithms needs the other party's written consent | "Neither party shall modify the cryptographic algorithms … without the prior written consent" |
| `contract.term-past-2030` | The term ends after 2030-12-31, or renews automatically, while requiring quantum-vulnerable algorithms (NIST IR 8547 deprecates them after 2030) | "through December 31, 2034" |
| `contract.long-key-lifetime` | Certificates or signing keys valid for 3+ years in a contract that requires quantum-vulnerable algorithms. Symmetric "master keys" are ignored | "validity period of five (5) years" |
| `contract.fips-140-2` | FIPS 140-2 modules required, with no mention of 140-3 | |
| `contract.fips-186-4` | Cites FIPS 186-4, which NIST withdrew | |
| `contract.pqc-commitment` | Good news: the other party commits to ML-KEM, ML-DSA, SLH-DSA or a hybrid | "hybrid post-quantum key exchange (X25519MLKEM768)" |

Every finding quotes the clause, with its number, page and the counterparty. FIPS facts are **verified** references, checked on csrc.nist.gov on 2026-12-10:
- **CMVP:** "FIPS 140-2 active modules can be used until this date [September 21, 2026] for new systems."
- **FIPS 186-4:** "Withdrawn on February 03, 2024. Superseded by FIPS 186-5".

**Owner** is the person named in a notices clause addressed to *your* side ("Notices to the Customer … Attention: Jordan Blake"), with the clause as evidence. The document's author is the fallback. The other party's contact is listed as evidence but never assigned.

**Privacy:** documents are read in memory and nothing is written or sent. Contract text is **never sent to an AI provider**, even with `--ai`; a test checks this.

**Hostile files:** contracts come from outside, so the readers are defensive:
- DOCX is read with a small built-in ZIP reader that caps entry count, size and compression ratio (zip bombs), and never expands XML entities.
- PDFs go through pdf.js with fonts and XFA forms disabled, reading text only.
- An unreadable file becomes a warning in the report, not a crash.

**Limits (read these):**
- **Not legal advice.** It's a pattern match on wording; a lawyer decides what a clause means.
- **English only**, and only clause wording close to the patterns above. An algorithm defined in an annex ("the Approved Algorithms") is missed.
- **No OCR.** A scanned PDF with no text layer is listed under "Not analysed" and skipped, never guessed.
- **Dates:** "Month D, YYYY" only. Terms counted from a date defined elsewhere may be missed.
- Tables in PDFs may come out as run-on text.

## Container images (`qsafe scan app.tar`)

Source code says what you meant to ship; the image is what runs. Save it and scan the file:

```bash
docker save shop-api:1.4.2 -o shop-api.tar        # or: docker save … | gzip > shop-api.tar.gz
qsafe scan shop-api.tar --sector bank
```

QSafe reads the archive in memory. Nothing from the image is written to disk, run, or followed through a symlink, and
an entry that tries to climb out with `..` is ignored and reported. It understands the Docker layout (before and since
Docker 25) and the OCI image layout (skopeo, buildah), with plain, gzip or zstd layers (zstd needs Node.js 22.15 or
later). It applies the layers in order, whiteouts included, to get the filesystem the container starts with, then:

| | What it reads |
|---|---|
| **Your files** | Everything the image adds (application code, configs, certificates, keys) goes through the usual detectors. Each finding says which layer added it, e.g. `Added by layer 3 (COPY . /app/)`. |
| **Deleted secrets** | A key that a later layer deleted or replaced is still inside the image, because every layer ships. It is reported with both layers: `Deleted in layer 5 (RUN rm …), but still inside the image: it can be extracted from layer 3`. |
| **OS packages** | dpkg (Debian, Ubuntu, distroless) and apk (Alpine, Wolfi): the system OpenSSL and OpenSSH go into "Can we migrate yet?", with distro purls (`pkg:deb/debian/libssl3@3.0.11-1~deb12u2?arch=amd64&distro=debian-12`). Files a package installed are skipped, **unless the image changed them**: an edited `sshd_config` no longer matches the package's checksum and is scanned, with a note saying so. |
| **What ships** | Python `dist-info`, `node_modules`, Java archives (their `pom.properties`, plus libraries nested in Spring Boot `BOOT-INF/lib` and WAR `WEB-INF/lib`, named from the file when there's no `pom.properties`), the JDK's `release` file, Go build info (Go version and modules, from Go 1.18 binaries on), and the OpenSSL version compiled into `libcrypto` or into a binary that bundles it (Node.js does). |
| **Left out** | The system CA bundle, runtime and library trees (Python's standard library, `site-packages`, `node_modules`, the JDK, Go's toolchain, `/usr/share`) and vendored code: read for versions, not reported as your findings. `--include-vendor` scans `vendor/` too. |

The report adds a **Container image** section (name, distro, layers and what was read), the CBOM's root component
becomes a `container`, and SARIF paths are paths inside the image. Owners and suggested fixes are left out, because the
paths are inside the image, not in this checkout: fix the source the image is built from, then rebuild. A `.tar` that
isn't an image is refused with a plain message (exit 2); unpack a source archive and scan the folder.

`qsafe portfolio` takes saved images too: list `shop-api.tar team=payments` in the repos file, next to repository folders.

## Many repositories (`qsafe portfolio`)

A bank has hundreds of repositories, not one. `qsafe portfolio` scans a list of them (or reads reports you already
have) and rolls them up into one view:

```bash
qsafe portfolio ../payments ../mobile-api ../ledger --sector bank          # repository folders
qsafe portfolio --repos repos.txt --sector bank --out portfolio            # a list, with a team for each
qsafe portfolio reports/payments reports/ledger/plan.json                  # earlier reports, read not rescanned
```

A repos file has one path per line, optionally followed by the team that owns it; paths are relative to the file
([`examples/repos.txt`](examples/repos.txt)). Each repository is scanned on this machine, like `scan`, and gets its
full reports in `<out>/repos/<name>/`. `--sector`, `--shelf-life`, `--no-git`, `--no-fixes`, `--include-vendor` and
`--fail-on` apply to each scan.

| File | For |
|---|---|
| `portfolio.md` / `.html` | Headline, what to do next, repositories most urgent first (linked to each one's plan), teams, libraries across repositories, certificates across repositories |
| `portfolio.csv` | One row per repository, for a spreadsheet or a dashboard |
| `portfolio.json` | All of it, machine-readable |
| `certificates.ics` / `.csv` | Every certificate in every repository, once, with its reissue-by date |

What the roll-up adds over separate reports:
- **Order:** repositories ranked by what needs fixing now (exposed secrets and cryptography weak today), then P1,
  then P2, then all open findings. The rule is printed with the table.
- **Teams:** totals per team from the repos file, so each team sees its share of the work.
- **Shared certificates:** a certificate (same issuer and serial number) in several repositories is listed once, with
  every place it was found. That is one reissue, rolled out everywhere. Its calendar event has the same id as in each
  repository's own `certificates.ics`, so subscribing to both doesn't double it.
- **Libraries across repositories:** each crypto library and runtime, with the repositories where its version blocks
  post-quantum cryptography. Replacing `jsonwebtoken` or upgrading Node.js once can unblock several repositories.
- **Dates re-based on today:** an older report's reissue-by dates that have passed show as "now".

**Warnings** say when repositories were scanned with different sectors (scores aren't comparable), when a report is
more than 90 days old, and when reports come from different QSafe versions. A path that can't be scanned or read is
listed in the report as not included, the rest are still rolled up, and the exit code is 2. With `--fail-on`, the exit
code is 1 if any repository fails the gate. The portfolio files hold counts, names, certificate locations and library
versions; no snippets or code.

Example headline from the demo (the demo bank, the polyglot fixture and a small mobile gateway that shares the bank's
mobile certificate):

> 3 repositories: 3 need action now (10 exposed secrets, 36 weak today); 27 P1 and 27 P2 findings; 3 certificates (1 to reissue now, 0 within 90 days, 1 in more than one repository); rough effort 166–465 engineer-days.

## Progress over time

`qsafe compare` puts two or more earlier reports in date order and reports what changed since the first one: what
was **fixed**, what is **new**, and what is **still open**. It also breaks this down by wave and owner, and shows the
engineer-days left. A CISO can use it for a quarterly update.

```bash
qsafe scan ./repo --sector bank --out reports/2026-12      # each quarter, keep the report folder
qsafe scan ./repo --sector bank --out reports/2027-03
qsafe compare reports/2026-12 reports/2027-03 --out progress
```

It writes `progress.json`, `progress.md` and `progress.html`. The HTML file is one page with an inline SVG chart of
open findings by priority at each scan. Example headline from the demo:

> Since Dec 2026, 25 of 84 findings are fixed (29.8%), 0 new findings appeared, and 59 remain open. P1 went from 22 to 3.

**How findings are matched** (the CI baseline uses the same rules):
1. **Same fingerprint:** rule, file and line text, ignoring the line number. Moving code is not progress.
2. **Same rule and file, with the same or a lower risk:** the line was edited but the problem is still there, or only
   partly fixed. It stays **open**. For example, `HostKeyAlgorithms ssh-ed25519,ssh-rsa` became `ssh-ed25519`: weak
   today became quantum-vulnerable. That is not counted as one fixed and one new.
3. Anything left over is fixed (it was in the earlier scan) or new (it is in the later one). A line made **worse** is new.

**Warnings:** `compare` warns when the scans use different sectors (priorities then differ), when two scans have the
same date, or when the latest scan has no contract findings. The last one usually means `--contracts` was left out,
which would otherwise look like every contract was fixed.

The reports contain file paths, rule ids, risk, priority, owner and effort. They contain no snippets or code.

## Web Scanner page

`apps/web/src/app/scanner` has three tabs:

- **Demo: Acme Bank (fictional)** shows the full report for `fixtures/acme-bank` plus `fixtures/contracts` (bank sector), with every download (HTML plan, CISO summary, CSV, Markdown, CBOM).
  - The files are generated by `npm run web-demo -w packages/scanner` into `apps/web/public/qsafe-demo/` and committed.
  - The generator uses a fixed date and CBOM serial, and runs without git, so no commit author ends up in a public file.
  - A test regenerates the report and fails if the committed copy is out of date, or if it contains a planted secret, an email address or a local path.
- **Demo: progress over time** shows `qsafe compare` across three made-up quarters of the same bank (`scripts/demo-progress.ts` edits a copy of the fixture; the fixture itself never changes). Below it, visitors can choose their own `plan.json` files and compare them in the page; nothing is uploaded.
- **Scan your own code** runs the scanner **in the browser**. You can pick files or a folder, or paste a snippet; there are three samples to try.
  - Files are read with the browser's File API and scanned in the page. Nothing is uploaded, and no AI is used.
  - A browser test watched every request during a scan: the only ones were Next.js prefetching other pages, with no file content.
  - Downloads are generated in the page too.

**How it runs in the browser:** `src/browser.ts` is an entry point with no Node.js built-ins and no dependencies. A test walks its whole import graph to enforce that. Two changes made this possible:
- **Finding ids** use a small SHA-256 in TypeScript (`src/hash.ts`), tested against `node:crypto`. A file therefore gets the same finding ids on the website and in the CLI.
- **Private and public keys** (PEM, PKCS#1, SEC1, PKCS#8, SPKI, OpenSSH) are parsed by `src/detectors/keys.ts`, a minimal DER reader, now used by the CLI as well.
  - Its answers were checked against Node's own parser for every classical key type Node can generate.
  - The post-quantum OIDs are checked with hand-built keys, because Node 22 can't generate them.

The web app compiles the scanner straight from `src`. The scanner's imports therefore end in `.ts`, and `tsc` rewrites them to `.js` in `dist` (`rewriteRelativeImportExtensions`).

**In the browser vs the CLI** (on the demo repo, the browser finds 80 of the CLI's 85 findings):

| | Browser | CLI |
|---|---|---|
| Code, configs, secrets, private and public keys | ✓ | ✓ |
| X.509 certificates and Java keystores | — (needs `node:crypto`; 5 findings on the demo) | ✓ |
| Owners (CODEOWNERS, git) | — | ✓ |
| Contracts | demo only | ✓ |
| AI review | — | optional |

Limits: 2,000 files, 2 MB per file and 50 MB in total. Dependency and build folders are skipped.

## AI review (optional)

`--ai` sends finding patterns to a model, which returns for each one:
- a verdict: confirmed, likely false positive, or needs review
- a short explanation
- migration steps
- an effort estimate

These appear next to the rule-based fields, labelled as AI output. **They never change the score, the priority or the wave.**

**What is sent:**
- the rule id
- the file path and line number
- the algorithm name and risk label
- the one-line snippet, already redacted

Identical patterns are grouped, so each one is sent once.

**What is never sent:**
- secret findings (they are excluded entirely)
- contract text and contract findings
- owner names and emails
- git history
- whole files

**How sending is guarded:**
- Every request passes through `guarded()`, which runs the secret detector on the exact outgoing text and refuses to send if anything secret-shaped is present.
- Each snippet is also checked before it is encoded as JSON, so escaping can't hide a value from the check.
- `--ai-dry-run` writes the exact requests to disk so you can inspect them first.

**Prompt injection:** the system prompt tells the model to treat file contents as data, and the answer must match a strict JSON schema (structured output). The answer is then validated: unknown references are dropped, numbers are clamped, text is masked again, and HTML output is escaped.

**Providers** (one `LlmProvider` interface; the same secret guard runs before every request):
- **Claude** via the official Anthropic SDK, default model `claude-opus-5-5`. The SDK is loaded only when `--ai` is used.
  Credentials: `ant auth login`, or `ANTHROPIC_API_KEY`.
- **Local model via [Ollama](https://ollama.com)** (`--provider ollama`): an open-weight model on your own machine, so
  code never leaves it. No account or key. Default model `qwen2.5-coder:7b`; any model you have pulled works with `--model`.
  - Install Ollama, then `ollama pull qwen2.5-coder:7b`, then `qsafe scan . --ai --provider ollama`.
  - Requests go to `http://127.0.0.1:11434` unless you set `--ollama-host` or `OLLAMA_HOST`. If that is another machine,
    QSafe says so before sending (even with `--quiet`) and warns when the connection is unencrypted http.
  - QSafe checks the server is running and the model is pulled before sending anything, and sends one
    non-streaming request per batch with the JSON schema as `format` and temperature 0. Batches are 5 patterns by
    default, because local models are slower and have smaller context windows (`--ai-batch` changes it).

**Simulated model, for trying it without Ollama:** `npm run ollama-sim` starts a stand-in Ollama server on
`http://127.0.0.1:11435` with a model called `qsafe-simulated`. It answers with simple rules (comments and log
messages are "likely false positive", test files "needs review", everything else "confirmed"), and every answer starts
with **[Simulated]**. It exists to test the plumbing and show the output; it is not an AI review.

```bash
npm run ollama-sim &
qsafe scan fixtures/acme-bank --ai --provider ollama --ollama-host http://127.0.0.1:11435 --model qsafe-simulated
```

**If the AI fails** (no credentials, Ollama not running, model not pulled, rate limit, refusal, invalid JSON), the
scan and plan complete without it, and the reason is recorded in `plan.json`.

### Measuring the AI review before you trust it

`qsafe eval-ai` scores any provider on a hand-labelled set of 58 fictional one-line findings
(`fixtures/ai-verdicts.json`): 31 real issues, 19 false positives (algorithm names in messages, MD5 as a cache key,
the classical half of a hybrid, denylists, type annotations, test vectors, dead code) and 8 that need a human
(generated code, benchmarks, compatibility shims, feature flags…). Each case has a written reason, and the labelling
policy is in the file.

```bash
qsafe eval-ai --provider ollama                         # your local model
qsafe eval-ai --provider claude                         # Claude (ant auth login, or ANTHROPIC_API_KEY)
qsafe eval-ai --dry-run                                 # write the exact requests, send nothing
qsafe eval-ai --provider ollama --max-dismissed 0.05    # exit 1 if over 5% of real issues are dismissed
```

- **The number that matters is real issues dismissed as false positives.** A missed false positive costs a reviewer a
  minute; a dismissed real issue can leave RSA in production. The report also shows false positives caught, how often a
  "false positive" verdict was right, exact accuracy, and a rules-only baseline (everything confirmed).
- **The model can't see the labels:** cases are scanned with the current rules, shuffled with a fixed seed and sent
  as neutral refs (`R1`, `R2`…), through the same request builder and secret guard as a real scan.
- **Your own set:** `--cases mine.json`, same format. Only send cases you are allowed to share with that provider.
- Writes `ai-eval.json` and `ai-eval.md` (default `./qsafe-ai-eval`). CI runs it against the simulator with
  `--max-dismissed 0`.

**Results so far (11 Dec 2026):**

| Provider | Real issues dismissed | False positives caught | Exact accuracy |
|---|---|---|---|
| Rules only (no AI) | 0 of 31 | 0 of 19 | 53.4% |
| Simulated model (`qsafe-simulated`) | 0 of 31 | 4 of 19 | 62.1% |
| Claude | not yet run | | |
| A real local model | not yet run | | |

Read these honestly:
- The simulator is a few lines of pattern matching, not an AI. It was written before this set, but its "log message"
  rule happens to suit the string-mention cases, which is where all 4 of its catches come from.
- 58 one-line cases is small, and the labels were written by the same author as the rules. Treat it as a smoke test
  for a provider, not a benchmark. Independent labels and real (consented) findings would make it stronger.
- Live runs against Claude and a real local model are still to do; they are waiting on API credentials and a machine
  that can run Ollama.

## Secrets never leave the scanner

- Every file is redacted **before** any snippet is cut from it.
- Snippets are redacted a second time on their way out.
- A test scans the fixture and fails if any planted secret appears anywhere in `findings.json` or the CBOM. That covers every private-key line, the AWS keys, the passwords and the keystore password.
- The same detector guards the AI layer (see above). A test checks that no planted secret, owner name or email appears in an AI request.
- Every report format (CSV, Markdown, HTML, CISO summary, `plan.json`) is checked for planted secrets too.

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

### On the synthetic contracts (`fixtures/contracts`)

Five fictional agreements, generated by `fixtures/generate-contracts.py`:
- two Word files
- a reportlab PDF
- a LibreOffice PDF
- a scanned image with no text layer

There are 19 hand-labelled findings (`fixtures/contracts.expected.json`), plus deliberate traps:
- a prohibition list ("shall not use MD5, SHA-1, 3DES or RC4")
- symmetric master keys
- AES-256
- a term that ends in 2029
- an agility clause

| | Expected | Found | False positives | Misses | Precision | Recall |
|---|---|---|---|---|---|---|
| contracts | 19 | 19 | 0 | 0 | 100% | 100% |

Same caveat, and stronger: I wrote these contracts and the rules together. Labelling them still caught one real miss: "Neither party shall modify…" contains no "not", so the change-lock rule never fired. That case is now fixed and tested.

`tests/contracts.test.ts` also holds 19 **held-out** checks, written separately from the fixtures, covering:
- different wordings ("1024-bit RSA", "Triple-DES", "agrees to encrypt")
- prohibitions ("is prohibited", "will no longer accept")
- mixed clauses ("signed with RSA-3072. MD5 shall not be used.")

They all passed on the first run. **No real contracts have been tested.** That is the next accuracy step, and it needs real (anonymised) agreements.

### On the polyglot fixture (`fixtures/polyglot`)

Fictional Rust, C/C++, PHP and Ruby services and a Helm chart, with 36 hand-labelled findings (`fixtures/polyglot.expected.json`).
The labels were written before the first scan, then compared line by line. Deliberate traps that must **not** be reported:
- algorithm names in `//`, `/* */`, `#` and Ruby `=begin`/`=end` comments
- a Rust lifetime (`'a`) before a `//` comment, which a C-style string reader would mistake for a string
- a PHP attribute `#[...]`, a PHP method named `md5` and `$obj->md5()`
- a Helm Secret whose values come from `values.yaml`

| | Expected | Found | False positives | Misses | Precision | Recall |
|---|---|---|---|---|---|---|
| polyglot | 36 | 36 | 0 | 0 | 100% | 100% |

Same caveat as above: fixture and rules were written together. What the process caught anyway:
- **Writing the fixture** exposed three false positives, fixed before labelling: a Rust `use` line reported as a call, a PHP method named `md5` reported as the function, and Helm values rendered into a Secret making it look like committed credentials.
- **45 held-out checks** in `tests/languages.test.ts`, in wordings the fixture doesn't use. Writing them exposed one more: the digest passed to Ruby's `OpenSSL::HMAC` was also reported as a bare hash. With that fixed, all passed.
- **The Helm unit tests** caught a real bug: values nested three levels deep weren't read.

### On the mobile fixture (`fixtures/mobile`)

A fictional banking app: Swift (CryptoKit, Keychain, Network framework), an Objective-C legacy module (CommonCrypto),
`Info.plist`, Android Keystore code in Kotlin, and a Flutter client, with 33 hand-labelled findings
(`fixtures/mobile.expected.json`). The labels were written before the first scan. Deliberate traps that must **not** be reported:
- algorithm calls in Swift, Kotlin, Objective-C and Dart comments
- a CryptoKit call inside a Swift `print("…")` string, and PointyCastle and `md5.convert` calls inside a Dart `print` string
- a `Telemetry.SHA256.hash(...)` call on the app's own type
- a TLS 1.2 exception domain in `Info.plist` (only versions below 1.2 are reported)
- a Dart file that calls `sha1.convert` without importing `package:crypto`

| | Expected | Found | False positives | Misses | Precision | Recall |
|---|---|---|---|---|---|---|
| mobile | 33 | 33 | 0 | 0 | 100% | 100% |

What the first scan caught: two misses and one false positive, all fixed in the rules, not the labels.
- Flutter code usually imports with a prefix (`import '...' as cg;`), so `cg.Ed25519()` and `enc.AESMode.ecb` were missed.
- A CryptoKit call quoted in a `print` string was reported. The mobile rules now skip matches that start inside a string literal.

**28 held-out checks** in `tests/mobile.test.ts`, in wordings the fixture doesn't use, all passed. One held-out label
was wrong: it marked `KeyGenerator.getInstance("HmacSHA1")` as weak today, but HMAC-SHA-1 is not broken by SHA-1
collisions, and the scanner treats it as quantum-safe in every language. The label was corrected, not the rule.

The library facts were checked in the libraries' own source: swift-crypto has `MLKEM768`, `MLKEM1024`, `MLDSA65`,
`MLDSA87` and X-Wing from tag 4.0.0 (absent at 3.15.1). PointyCastle 4.0.0, `cryptography` 2.9.0 and
dart_jsonwebtoken 3.4.1 have no ML-KEM or ML-DSA. On Apple platforms swift-crypto uses CryptoKit, so the OS
version matters too; we could not check Apple's availability notes, so the report says to check them rather than
naming an iOS version.

### On container images (`fixtures/images`)

One fictional image (`acme/shop-api:1.4.2`: a Debian base, a Python runtime, the app, a Go binary and a Spring Boot
jar, then a `RUN rm`) written by `fixtures/generate-images.mjs` in three layouts: Docker 25+, Docker before 25 and pure
OCI. 9 hand-labelled findings (`fixtures/images.expected.json`), written before the first scan. Traps that must **not**
be reported: the system CA bundle (holding a real RSA-1024 demo certificate), Python's `hashlib.py`, code in
`node_modules` and `vendor/`, a comment, package files left unchanged, and a deleted config that holds no secret.

| | Expected | Found | False positives | Misses | Precision | Recall |
|---|---|---|---|---|---|---|
| each of the three layouts | 9 | 9 | 0 | 0 | 100% | 100% |

The first scan matched all 9 labels in all three layouts. As with the other fixtures, the fixture and the code were written together,
so this says the traps hold, not that every image will score this well. Two checks on real `docker save` output (Docker
29, built in this environment because registries weren't reachable from it):
- **An image built from real parts:** this machine's Ubuntu 24.04 dpkg database (845 packages) and OpenSSL 3.0.13, a Go
  binary compiled here with `golang.org/x/crypto` v0.17.0, jars built with `jar`, and `RUN rm` on a private key. QSafe found the
  deleted key (and named both layers), the edited `ssh_config`, and the real versions: OpenSSL 3.0.13, OpenSSH 9.6,
  Go 1.24.7, x/crypto v0.17.0, Bouncy Castle 1.77 (directly and inside a Spring Boot jar). The OpenSSL version bundled
  in the `node` binary (3.5.9) matched `process.versions.openssl`.
- **A 570 MB image** of this machine's `/etc`, `/usr/bin`, `/usr/lib` and dpkg database: 10,038 files, of which 5,597
  belonged unchanged to packages and 4,247 sat in library trees, so 185 were scanned. 17 seconds. Seven findings, all
  real: the SSH host private keys and the "snakeoil" TLS key that Ubuntu generates at install time, baked into the
  image (every container from it would share them).

The library facts were checked in the projects' own source: OpenSSL 3.5.0 added ML-KEM, ML-DSA and SLH-DSA and offers
X25519MLKEM768 by default (`NEWS.md` at tag `openssl-3.5.0`; latest checked 4.1.1); OpenSSH's default key exchange is
`sntrup761x25519-sha512` from 9.0, and `mlkem768x25519-sha256` is offered from 9.9 and first from 10.0 (`myproposal.h`
at tags `V_9_0_P1`, `V_9_9_P1`, `V_10_0_P1`; latest checked 10.6p2).

### On public repositories (manually reviewed, 11 Dec 2026)

| Repository (commit) | Findings in library code | Reviewed by hand |
|---|---|---|
| [firebase/php-jwt](https://github.com/firebase/php-jwt) `80013d0` | 6 | All real cryptography. The review found 4 misses, now covered: `openssl_sign`/`openssl_verify` with the hash in a variable, and `sodium_crypto_sign_verify_detached`. |
| [jwt/ruby-jwt](https://github.com/jwt/ruby-jwt) `26a453e` | 22 | All real cryptography. The review found 10 misses, now covered: `sign_pss`/`verify_pss`, `dsa_sign_asn1`/`dsa_verify_asn1`, `key.sign(OpenSSL::Digest...)`, and EC keys built from a variable curve. Its ML-DSA support is declared in a table and isn't reported (see limitations). |

Both READMEs also hold example keys, HMAC secrets and JWTs, which are reported as exposed secrets, as with paramiko's tests.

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
  - Code quoted inside a string (e.g. a template string containing `createHash('md5')`) is still reported, except by the Swift, Apple, Dart and Android rules, which skip matches that start inside a string. The flip side: a call inside Swift or Kotlin string interpolation (`"\(P256.Signing.PrivateKey())"`) is missed.
  - A key size set far from the call (more than about 8 lines away) is missed; the finding then shows "RSA" without a size.
- **No data flow:** a hash used for a cache key looks the same as one used for a signature, unless the code says `usedforsecurity=False`.
- **Hybrid context:** the classical half of a hybrid scheme in code is reported as quantum-vulnerable. In configs, hybrid groups are recognised.
- **Encrypted material:** keystores and passphrase-protected keys can't be inspected without the password; they're reported as exposed secrets of unknown algorithm.
- **AWS ELB policy names:** "PQ" in a policy name is taken as hybrid key exchange at low confidence; check AWS's policy table.
- **Effort figures** are rule-based ranges per kind of change, not estimates for your codebase.
- **Owners from git blame** name the last person to touch a line, not necessarily the person responsible for it. That's why the evidence is shown.
- **Declared algorithms:** libraries that list algorithms in a table (`'RS256' => ['openssl', 'SHA256']`, ruby-jwt's ML-DSA table) rather than in calls aren't reported from the table; the calls that use them are.
- **Helm:** only `.Values` references are rendered, from the chart's own `values.yaml`. `include`, `tpl`, `.Release`, subchart values and `--set` overrides are not; a cert-manager algorithm we can't resolve is reported at low confidence as cert-manager's default (RSA-2048).
- **Live servers:** only the ones you list, from where QSafe runs. See [Live servers](#live-servers-qsafe-probe).
- **Mobile:** iOS keys created in the Secure Enclave or through a Keychain query are reported from the key type and algorithm constants, not from what the device does at run time. Kotlin Multiplatform, React Native and Xamarin crypto libraries are not covered; their Swift, Kotlin or JS code is. `.xcodeproj` build settings are not read.
- **Container images:**
  - RPM package databases (Red Hat, Fedora, Amazon Linux) are not read; QSafe says so, and still finds OpenSSL from the version string in `libcrypto`.
  - Go binaries built before Go 1.18, and binaries stripped of their OpenSSL banner, give no version.
  - Distro versions are compared by their upstream version (`3.0.11-1~deb12u2` counts as 3.0.11). Distros backport security fixes, but not post-quantum features, so this is the right number for "can we migrate yet?", not for CVEs.
  - An archive is read into memory: images over 4 GB uncompressed are refused. A multi-platform archive is read for linux/amd64 (or its first image), and one holding several images is read for the first, with a warning.
  - Only saved archives: QSafe doesn't pull from a registry or talk to a Docker daemon. Run `docker save` first.
- **Not covered yet:** Elixir code; Kustomize overlays; and binaries other than certificates, keystores, Java archives, Go build info and OpenSSL version strings.
- **Contracts:** see the limits in [Contracts](#contracts).
- **Fixes in Helm templates:** a value set through a template (`{{ .Values.x }}`) gets no fix, even when the value
  comes from `values.yaml`. Values written directly in `values.yaml` do.

## Tests

`npm test` runs 527 tests:
- positive and negative cases for every language and config type
- sector references: verified ones must carry a quote; unverified ones can't raise a score
- risk factors that add up to the score
- CODEOWNERS matching and git blame owners on the replayed demo history
- the AI guard, request contents, response validation, and the Claude request shape against a mocked SDK
- suggested fixes: 24 held-out examples (positive and negative) in every supported language and config, inserted text that only comes from the catalogue, secret and templated lines left alone, CRLF files and files without a final newline, stale files, SARIF fixes that validate and reproduce the fixed line, and applying the patch to both fixtures with `git apply`, then rescanning
- the AI evaluation: every labelled case fires its rule and is eligible for AI, labels are hidden from the model, the metric maths, mock reviewers (perfect, always-dismiss, always-confirm, partial, failing), dry runs that send nothing, credentials masked in custom cases, the `--max-dismissed` gate, and a CLI run against the simulator
- the Ollama provider against the simulated server: host parsing, the exact request, every failure mode, the secret guard, and an end-to-end CLI run that checks no secret, person or contract text reaches the model
- every report format checked for leaked secrets, CSV formula injection and HTML escaping
- certificate, keystore and SSH-key parsing
- secret detection and redaction
- the full-fixture evaluation, for code (the demo bank, the polyglot fixture, the mobile fixture and the container image in three layouts) and for contracts
- container images (`tests/images.test.ts`): the fixture in three layouts with identical findings, ids and libraries; whiteouts, opaque directories, replaced files and hardlinks; entries with `..` ignored and reported; symlinks not followed; gzip, gzipped archives and zstd layers; a missing layer; corrupt, truncated and non-image archives (exit 2); pax and GNU long names; deleted secrets reported once, deleted non-secrets not at all; dpkg (installed only, `deinstall` skipped), distroless `status.d`, apk with origins and checksums, upstream versions, a package file the image changed; RPM warned about; OpenSSL banners; Go build info with replacements, and a real Go binary built during the test when Go is installed; Python, Node, JDK and Java archive readers; reports with an image section, a `container` CBOM, image paths in SARIF, no owners or fixes; untrusted build steps escaped in Markdown and HTML; and images in a portfolio
- mobile (`tests/mobile.test.ts`): held-out checks for Swift, Objective-C, the Security framework, CommonCrypto, Android Keystore and Dart, comment and string traps, `Info.plist` App Transport Security, the pub and SwiftPM files (`pubspec.lock`, `pubspec.yaml`, `Package.resolved` v1 to v3, `Package.swift`), repository-URL normalisation, and swift-crypto readiness
- held-out checks for Rust, C/C++, PHP and Ruby, and Helm rendering: nested values, template defaults, unresolved values, credentials never rendered into Secrets, and the same results in the browser
- contract extraction (DOCX, two PDF producers, a scanned PDF, broken files, a zip bomb), clause rules on held-out sentences, owners from notices clauses, and contract text kept away from the AI and the CBOM
- CBOM validation against the official CycloneDX 1.7 JSON schema (`schema/`, downloaded from cyclonedx.org)
- CLI exit codes
- progress tracking over three synthetic quarters of the demo bank (`scripts/demo-progress.ts`): totals that add up, a regression caught and then fixed, a partly fixed line kept open, moved code not counted, input order, warnings, bad input, and escaping
- CI integration: SARIF validated against the official OASIS SARIF 2.1.0 schema (`schema/sarif-schema-2.1.0.json`, from the OASIS spec repository); baselines that survive moved code, fail on exactly the new finding, and count removed ones; no snippets, secrets, people or contract text in SARIF or the baseline; Markdown escaping in the run summary; and the Action never pastes inputs into shell scripts
- dependency readiness: every manifest and lockfile format above, including scoped, nested and malformed files; version comparison and constraint lower bounds in each ecosystem's syntax; every status; a lockfile beating its manifest; a package that needs another one at a minimum version (Paramiko and `cryptography`); the catalogue's sources and the facts we checked; purls; the reports and the CBOM; and lockfiles producing no findings
- live probes (`tests/live.test.ts`): target parsing and the refusal of ranges, wildcards and CIDR blocks; the ClientHello bytes; a real hybrid ServerHello and a real OpenSSH 9.6p1 KEXINIT (recorded in `fixtures/live/`), including split records, HelloRetryRequest, alerts and non-TLS replies; local Node.js TLS servers configured as hybrid (where the local OpenSSL supports it), classical, TLS 1.2 only and legacy TLS 1.0; refused connections and timeouts; findings, risks and waves; remote text cleaned; and a CLI run with owners from a targets file, a valid CBOM, empty SARIF and the CISO caveat
- certificate lifetimes (`tests/certs.test.ts`): the BR §6.3.2 steps on their boundary dates, validity counted the BR way, the verified quote, the demo bank's three certificates (grouped from six findings) and their dates, expired and 90-day cases, short-lived renewal margins, public, private and unknown trust, the post-quantum deadline count, a calendar that holds against line-break injection and never splits a UTF-8 character when folding (also checked with the Python `icalendar` parser), CSV formula and HTML escaping, and the CISO line
- portfolios (`tests/portfolio.test.ts`): ranking and team totals, mixed-sector, stale and version warnings, a certificate in several repositories merged into one entry (the less certain trust and the weak-today fix win), dates re-based on today, libraries blocking several repositories with upgrade targets compared as versions, the repos file (comments, teams, quoted paths), hostile repository and team names escaped in Markdown, HTML and CSV, and CLI runs over three fixtures: full reports per repository, the shared mobile certificate, one calendar event per certificate with the same id as the repository's own, no planted secret in the roll-up, earlier reports read rather than rescanned, two folders with the same name, a missing path (exit 2) and a failed gate (exit 1)
- packaging (`tests/package.test.ts`): one version everywhere, `--version`, the launcher run through a symlink (as npm installs it), the report folder checked before any work, and the single-file build run from a folder with no `node_modules`: the same findings as the source, PDF contracts, the built-in AI-evaluation set, matching checksums, and the license, NOTICE and a notice for every bundled package with a permissive license; Apache-2.0 in every `package.json`, and release notes in `CHANGELOG.md` for the current version; plus the Dockerfile's promises (pinned base, only the release files added, non-root) and the sample targets file. CI's `package` job also builds the image and runs it with no network, as another user, with git owners, and runs the single file on Node.js 20
- the browser build: no Node built-ins in its import graph, SHA-256 parity with `node:crypto`, the same findings as the CLI except certificates, a key parser that never throws on malformed input, and the committed website demo being current and free of secrets

## Releasing

1. Set the version in `package.json` and `src/brand.ts` (a test keeps them equal) and add a `## <version>` section to
   `CHANGELOG.md` at the repository root: it becomes the release notes, and the release stops if it is missing.
2. Either push a tag `qsafe-v<version>`, or on GitHub's **Releases** page choose **Draft a new release**, type
   `qsafe-v<version>` as a new tag on `main`, and **Publish** (leave the notes empty: they are replaced). The `Release
   QSafe` workflow tests, builds `qsafe.mjs`, and creates the release, or fills in the one you published, with
   `qsafe.mjs`, `LICENSE`, `NOTICE`, `THIRD_PARTY_NOTICES.txt`, `SHA256SUMS` for all four, and the notes from
   `CHANGELOG.md`. It also pushes `ghcr.io/<owner>/qsafe:<version>` and `:latest`, holding the same four files in
   `/opt/qsafe/`. A release published on the website shows no files for the few minutes the workflow takes. Publishing
   on the website can start the workflow twice (for the new tag and for the release); the runs wait for each other and
   the second repeats the same work.
3. A new GitHub package is private: make it public once in the package's settings so pilots can pull it.

`npm run bundle` writes `THIRD_PARTY_NOTICES.txt` from the files esbuild actually bundled, with each package's own
license text. It stops if a package has no license field or file: add one under `scripts/licenses/` from the
package's source repository (`standardwebhooks`, used by the Anthropic SDK, ships without one; its MIT license is
there). A test checks that every package named in `qsafe.mjs` is listed with a permissive license.

## License

Apache License 2.0: see [`LICENSE`](../../LICENSE) and [`NOTICE`](../../NOTICE). Bundled third-party packages keep
their own licenses, listed in `release/THIRD_PARTY_NOTICES.txt`.

## Fixture data

- `fixtures/generate-keys.mjs` created the demo keys, certificates, truststore and WireGuard config.
- `fixtures/generate-contracts.py` created the synthetic contracts. It needs python-docx, reportlab, Pillow and LibreOffice. Every contract carries the banner "SYNTHETIC DEMO CONTRACT: NOT A REAL AGREEMENT", and every party and person in it is fictional.
- `fixtures/live/` holds bytes recorded from real servers on a local machine: the ServerHello of OpenSSL 3.5 configured with X25519MLKEM768, and the version line and KEXINIT of OpenSSH 9.6p1. Neither holds a secret: the ServerHello's key share is public and was used once, for that recording.
- The output is **committed**, so the tests run on versioned files and history shows any change.
- Everything in `fixtures/` is fake and labelled as such. AWS's own documented example key stands in for real credentials.
- GitHub's secret scanning is left on: if it flags these files, review the alert and dismiss it as test data.
