# Changelog

QSafe's releases. Each version's section is also its GitHub release notes (`packages/scanner/scripts/release-notes.mjs`).

## 0.1.0 (pilot release)

The first release, for pilots. Everything runs where you run it: by default nothing leaves the machine, and the
optional AI review can use a local model. Licensed under the Apache License 2.0.

**Find** the cryptography a quantum computer would break, plus what is weak today and secrets exposed along the way:
- Code in Python, Java/Kotlin, Android, Swift, Objective-C, Dart/Flutter, JavaScript/TypeScript, Go, C#, Rust, C/C++,
  PHP and Ruby.
- TLS, SSH and VPN configs; X.509 certificates, keys and keystores; Terraform and CloudFormation key settings;
  Kubernetes and Helm; iOS App Transport Security.
- Saved container images (`docker save`): what the image adds, secrets a later layer deleted, OS packages and the
  libraries that actually ship.
- Contracts (DOCX, PDF, text): clauses that lock you into quantum-vulnerable cryptography.
- Live servers you list (`qsafe probe`): what TLS and SSH actually negotiate, including hybrid ML-KEM.
- Private keys and credentials are masked in every report and never sent to an AI model.

**Plan** the migration:
- A CycloneDX 1.7 CBOM, a migration plan with a risk score that explains every point, owners with the evidence behind
  them, effort ranges, sector references, and a one-page CISO summary.
- "Can we migrate yet?": which libraries and runtimes support ML-KEM, ML-DSA or hybrid key exchange at the version you
  use, from 33 catalogue entries checked against each project's own sources.
- A "reissue by" date for every certificate, with a calendar file.
- Suggested fixes for mechanical config changes as a reviewable `fixes.patch`. QSafe never changes your files.

**Track** it:
- SARIF for GitHub code scanning, and a CI gate that fails only on new findings.
- `qsafe compare` for progress over time; `qsafe portfolio` for many repositories and images at once.
- An optional AI review (Claude, or a local open-weight model through Ollama) that explains findings and never changes a
  score, with `qsafe eval-ai` to measure it before you trust it.

**Measured:** 100% precision and recall on five labelled fixtures (demo bank, polyglot, mobile, container image,
contracts). Those fixtures were written alongside the code, so real codebases are likely to score lower. The README's Accuracy
section also reports manual reviews of public repositories, and Known limitations lists what QSafe misses.
