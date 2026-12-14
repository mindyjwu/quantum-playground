# Post-quantum readiness: acme-bank

Bank / financial services · 2026-12-10 · QSafe 0.1.0

**33 issues are a risk today (exposed secrets or broken or weak cryptography) and should be fixed first; 34 more need a post-quantum migration.**

**10** Exposed secrets · **23** Weak today · **34** Quantum-vulnerable · **22** P1 items · **17** Contract clauses

## Top 5

- P1 Q-001: RSA-2048 (Exposed secret), `certs/api.acme-bank.example.key:2`
- P1 Q-002: Ed25519 (Exposed secret), `deploy/keys/deploy_ed25519:1`
- P1 Q-003: private key (Exposed secret), `infra/vpn/wg0.conf:5`
- P1 Q-004: credential (Exposed secret), `k8s/db-secret.yaml:3`
- P1 Q-005: private key (Exposed secret), `k8s/tls-secret.yaml:3`

## Next 90 days

1. Rotate and remove 10 exposed secrets from the repository and its history (days, not weeks).
2. Retire 23 broken or weak uses (TLS 1.0, TLS 1.1, RSA-1024, SHA-1, …): 17–46 engineer-days.
3. Start Wave 1: turn on hybrid post-quantum key exchange for 11 network configurations, where the server, library and clients support it, to stop harvest-now-decrypt-later exposure.
4. Send 17 contract clauses in 3 agreements to Legal and Vendor Management (contacts named in the contracts: Casey Morgan, Jordan Blake, Riley Chen): add crypto-agility and post-quantum terms by amendment or at renewal.
5. Schedule certificate work (dates in certificates.ics): reissue 1 now; replace 1 that stays valid past 2030-12-31 with post-quantum certificates before then.
6. Upgrade 10 crypto libraries and runtimes to versions with post-quantum support (Bouncy Castle (bcprov-jdk18on), BouncyCastle.Cryptography, cryptography (pyca), golang.org/x/crypto (ssh), …), and choose replacements for 2 with none (jsonwebtoken, PyJWT): the migration depends on it.
7. Confirm owners: 11 items have no owner yet; 7 owners named, each with evidence to check.
8. Keep this inventory current: run QSafe in CI so new quantum-vulnerable code is caught at review time.

## Can we migrate yet?

Not yet everywhere. Of 13 crypto libraries and runtimes found, 10 need an upgrade and 2 have no post-quantum support yet. 1 can already do post-quantum cryptography. Details: migration-plan.md.

## Deadlines

- **2030-12-31**: NIST deprecates quantum-vulnerable key establishment (NIST IR 8547, Table 4, verified)
- **2030-12-31**: NIST deprecates quantum-vulnerable signatures (NIST IR 8547, Table 2, verified)

## How sure we are

- Automated scan of code, configuration and 5 contract documents (English text only; 1 could not be read, e.g. scanned images without OCR). Contract findings are a triage aid for Legal, not legal advice. Running systems and vendors are not covered (see qsafe probe).
- Effort is a rough rule-based range (114–331.5 engineer-days in total), not a quote.
- Assumption: account, transaction and loan data stays sensitive for about 10 years. Not a legal retention period. Set your own with --shelf-life.
- 3 sector references could not be verified at the source and are marked unverified; none of them raises a score.
- No AI was used for this report.
