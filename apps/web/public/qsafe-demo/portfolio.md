# QSafe portfolio: 3 repositories

Bank / financial services · 2026-12-10

**3 repositories: 3 need action now (10 exposed secrets, 36 weak today); 27 P1 and 27 P2 findings; 3 certificates (1 to reissue now, 0 within 90 days, 1 in more than one repository); rough effort 166–465 engineer-days.**

## What to do next

1. Fix today's problems first in acme-bank, polyglot, mobile-gateway: rotate exposed secrets and remove weak cryptography (Wave 0 in each plan).
2. Replace jsonwebtoken in 2 repositories (acme-bank, mobile-gateway), as one piece of work: jose 6.1.0 or later signs and verifies ML-DSA JWTs.
3. Upgrade Node.js once for 2 repositories (acme-bank, mobile-gateway) to 24.7.0 or later.
4. Coordinate 1 shared certificate: it is one reissue, rolled out to every repository that holds it (mobile.acme-bank.example in acme-bank, mobile-gateway).
5. Put the reissue dates in the team calendar: certificates.ics has 3 dates across all repositories.
6. 42 findings have no owner; add CODEOWNERS or run without --no-git so git history can suggest one.

## Repositories, most urgent first

Ranked by findings to fix now (exposed secrets and cryptography that is weak today), then P1, then P2, then all open findings.

| # | Repository | Team | Fix now | P1 | P2 | P3 | P4 | Open | Effort (days) | Certificates now / 90 days | Blocking libraries | Unowned |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | acme-bank | Core Banking | 10 exposed secrets, 23 weak today | 22 | 18 | 27 | 4 | 71 | 105.5–297 | 1 / 0 | 12 of 13 | 10 |
| 2 | polyglot | Platform | 12 weak today | 5 | 8 | 14 | 1 | 28 | 51.5–141.5 | — | 6 of 8 | 28 |
| 3 | mobile-gateway | Mobile | 1 weak today | 0 | 1 | 2 | 1 | 4 | 9–26.5 | 0 / 0 | 2 of 2 | 4 |

## Teams

| Team | Repositories | Fix now | P1 | P2 | P3 | P4 | Open | Effort (days) | Certificates now | Unowned |
|---|---|---|---|---|---|---|---|---|---|---|
| Core Banking | 1 | 33 | 22 | 18 | 27 | 4 | 71 | 105.5–297 | 1 | 10 |
| Platform | 1 | 12 | 5 | 8 | 14 | 1 | 28 | 51.5–141.5 | 0 | 28 |
| Mobile | 1 | 1 | 0 | 1 | 2 | 1 | 4 | 9–26.5 | 0 | 4 |

## Libraries across repositories

Upgrade a library once and every repository that uses it can move. Blocking means the version found can't do post-quantum cryptography (or needs an upgrade first).

| Library or runtime | Worst status | Blocking in | Versions | Next |
|---|---|---|---|---|
| jsonwebtoken (npm) | No post-quantum support | 2 of 2 | acme-bank 9.0.2, mobile-gateway 9.0.2 | Instead: jose 6.1.0 or later signs and verifies ML-DSA JWTs |
| Node.js (runtime) | Upgrade needed | 2 of 2 | acme-bank 20, mobile-gateway 20 | Upgrade to 24.7.0+ |
| firebase/php-jwt (composer) | No post-quantum support | 1 of 1 | polyglot 6.10.1 | Instead: keep JWT signing classical for now and plan for ML-DSA when your JWT library supports it |
| phpseclib (composer) | No post-quantum support | 1 of 1 | polyglot 3.0.47 | Instead: terminate TLS and SSH in front of PHP with software that has hybrid key exchange (for example OpenSSL 3.5 or OpenSSH 10) |
| PyJWT (pypi) | No post-quantum support | 1 of 1 | acme-bank 2.10.1 | Instead: keep JWT signing classical for now and plan for ML-DSA when your JWT library supports it |
| ring (cargo) | No post-quantum support | 1 of 1 | polyglot 0.17.8 | Instead: aws-lc-rs for ML-KEM, and rustls with the aws-lc-rs provider for hybrid TLS |
| ruby-jwt (gem) | No post-quantum support | 1 of 1 | polyglot 2.9.3 | Instead: keep JWT signing classical for now and plan for ML-DSA when your JWT library supports it |
| .NET (runtime) | Upgrade needed | 1 of 1 | acme-bank 8.0 | Upgrade to 10.0+ |
| Bouncy Castle (bcprov-jdk18on) (maven) | Upgrade needed | 1 of 1 | acme-bank 1.78.1 | Upgrade to 1.79+ |
| BouncyCastle.Cryptography (nuget) | Upgrade needed | 1 of 1 | acme-bank 2.4.0 | Upgrade to 2.5.0+ |
| cryptography (pyca) (pypi) | Upgrade needed | 1 of 1 | acme-bank 46.0.3 | Upgrade to 48.0.0+ |
| Go (runtime) | Upgrade needed | 1 of 1 | acme-bank 1.23.4 | Upgrade to 1.27+ |
| golang.org/x/crypto (ssh) (go) | Upgrade needed | 1 of 1 | acme-bank v0.31.0 | Upgrade to v0.38.0+ |
| Java (JDK) (runtime) | Upgrade needed | 1 of 1 | acme-bank 17 | Upgrade to 27+ |
| jose (npm) | Upgrade needed | 1 of 1 | acme-bank 5.9.6 | Upgrade to 6.1.0+ |
| net-ssh (gem) | Upgrade needed | 1 of 1 | polyglot 7.3.0 | Upgrade to 8.3.0+ |
| Paramiko (pypi) | Upgrade needed | 1 of 1 | acme-bank 3.4 | Upgrade to 5.1.0+ |
| rustls (cargo) | Upgrade needed | 1 of 1 | polyglot 0.23.20 | Upgrade to 0.23.27+ |
| openssl (Rust bindings) (cargo) | Depends on system OpenSSL | 0 of 1 | polyglot 0.10.68 |  |
| aws-lc-rs (cargo) | Ready | 0 of 1 | polyglot 1.12.0 |  |
| CIRCL (go) | Ready | 0 of 1 | acme-bank v1.6.1 |  |

## Certificates across repositories (3)

> “Reissue by” is the earliest of: now (expired or weak today), the renewal date (a third of the lifetime before expiry, at most 30 days), and the planning date for quantum-vulnerable signatures when a certificate outlives it. Publicly trusted TLS certificates may last at most 200 days from 2026-03-15, 100 days from 2027-03-15, 47 days from 2029-03-15 (CA/B Forum TLS BR 2.3.2, §6.3.2); private CAs set their own limits. Dates are also in certificates.ics.

| ID | Reissue by | When | Certificate | Key / signature | Expires | Repositories | Found in |
|---|---|---|---|---|---|---|---|
| C-001 | **2026-12-10** | Now | legacy-batch.acme-bank.example | RSA-1024 / RSA signature (SHA-1) | 2027-12-09 | acme-bank | acme-bank/certs/legacy-batch.crt:1 |
| C-002 | **2027-12-11** | Later | mobile.acme-bank.example | EC key P-256 / ECDSA (SHA-256) | 2028-01-10 | acme-bank, mobile-gateway | acme-bank/certs/mobile-ec.crt:1, acme-bank/certs/mobile-ec.der:1, acme-bank/services/ledger/src/main/resources/truststore.jks:1, mobile-gateway/certs/mobile-ec.crt:1 |
| C-003 | **2030-12-31** | Later | api.acme-bank.example | RSA-2048 / RSA signature (SHA-256) | 2037-11-21 | acme-bank | acme-bank/certs/api.acme-bank.example.pem:1, acme-bank/k8s/tls-secret.yaml:9 |

---
Generated by QSafe 0.1.0. Each repository's full plan, fixes and evidence are in its own report folder. Effort is the plans' rule-based estimate, not a quote.
