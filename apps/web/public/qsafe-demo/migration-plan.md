# QSafe migration plan: acme-bank

Generated 2026-12-10 by QSafe 0.1.0 · Sector: **Bank / financial services** · No AI used: every field is rule-based.

**89 items** · P1 22 · P2 22 · P3 40 · P4 5 · rough effort 114–331.5 engineer-days · 11 without an owner

> Effort figures are rough planning ranges, not quotes. Scores order the work; they are not probabilities. Assumption: account, transaction and loan data stays sensitive for about 10 years. Not a legal retention period. Set your own with --shelf-life. 5 contract documents were reviewed with English-language rules; contract items are a triage aid for Legal and Vendor Management, not legal advice, and their effort is legal and vendor time.

**Not analysed:**

- `contracts/scanned-addendum.pdf`: No text layer on 1 page(s): this looks like a scanned image. OCR is not supported, so this document was not analysed.

## Wave 0: fix now (exposed secrets, broken crypto) (33)

| ID | Pri | Score | Where | What | Risk | Fix | Effort (days) | Owner |
|---|---|---|---|---|---|---|---|---|
| Q-001 | P1 | 90 | `certs/api.acme-bank.example.key:2` | RSA-2048 | Exposed secret | Rotate the key, store it in a secrets manager, then plan its post-quantum replacement | 1–3 | unassigned |
| Q-002 | P1 | 90 | `deploy/keys/deploy_ed25519:1` | Ed25519 | Exposed secret | Rotate the key, store it in a secrets manager, then plan its post-quantum replacement | 1–3 | unassigned |
| Q-003 | P1 | 90 | `infra/vpn/wg0.conf:5` | private key | Exposed secret | Rotate, then load from a secrets manager or environment variable | 1–3 | @acme-bank-demo/network |
| Q-004 | P1 | 90 | `k8s/db-secret.yaml:3` | credential | Exposed secret | Use Sealed Secrets, External Secrets or SOPS, and rotate the exposed values | 0.5–1 | @acme-bank-demo/sre |
| Q-005 | P1 | 90 | `k8s/tls-secret.yaml:3` | private key | Exposed secret | Use Sealed Secrets, External Secrets or SOPS, and rotate the exposed values | 1–3 | @acme-bank-demo/sre |
| Q-006 | P1 | 90 | `services/payments/settings.py:4` | credential | Exposed secret | Rotate, then load from a secrets manager or environment variable | 0.5–1 | @acme-bank-demo/payments |
| Q-007 | P1 | 90 | `services/payments/settings.py:5` | secret key | Exposed secret | Rotate, then load from a secrets manager or environment variable | 0.5–1 | @acme-bank-demo/payments |
| Q-008 | P1 | 90 | `services/payments/settings.py:6` | password | Exposed secret | Rotate, then load from a secrets manager or environment variable | 0.5–1 | @acme-bank-demo/payments |
| Q-009 | P1 | 80 | `gateway/main.go:24` | TLS 1.0 | Weak today | TLS 1.2 minimum, prefer TLS 1.3 (with a hybrid ML-KEM group where supported) | 1–3 | @acme-bank-demo/api-gateway |
| Q-010 | P1 | 80 | `infra/nginx/nginx.conf:6` | TLS 1.0, TLS 1.1, TLS 1.2 | Weak today | TLS 1.2 and 1.3 only | 0.5–1 | @acme-bank-demo/sre |
| Q-011 | P1 | 80 | `infra/nginx/nginx.conf:7` | TLS | Weak today | Prefer TLS 1.3 with a hybrid ML-KEM group; drop weak suites | 0.5–1 | @acme-bank-demo/sre |
| Q-012 | P1 | 80 | `infra/openssl/openssl.cnf:2` | RSA-1024 | Weak today | ML-KEM-768 for key establishment; ML-DSA-65 if the key is used for signing | 0.5–1 | @acme-bank-demo/sre |
| Q-013 | P1 | 80 | `infra/openssl/openssl.cnf:3` | SHA-1 | Weak today | SHA-256 or SHA-3 | 0.5–1 | @acme-bank-demo/sre |
| Q-014 | P1 | 80 | `infra/ssh/sshd_config:4` | SSH | Weak today | Add mlkem768x25519-sha256 (OpenSSH 9.9+) first in KexAlgorithms | 0.5–1 | @acme-bank-demo/sre |
| Q-015 | P1 | 80 | `infra/ssh/sshd_config:5` | SSH | Weak today | No post-quantum SSH signatures are standardized yet; drop ssh-rsa/ssh-dss now and track OpenSSH releases | 0.5–1 | @acme-bank-demo/sre |
| Q-016 | P1 | 80 | `infra/ssh/sshd_config:6` | SSH | Weak today | chacha20-poly1305@openssh.com, aes256-gcm@openssh.com | 0.5–1 | @acme-bank-demo/sre |
| Q-017 | P1 | 80 | `infra/vpn/client.ovpn:4` | TLS | Weak today | AES-256-GCM | 0.5–1 | @acme-bank-demo/network |
| Q-018 | P1 | 80 | `infra/vpn/client.ovpn:6` | TLS 1.0 | Weak today | TLS 1.2 and 1.3 only | 0.5–1 | @acme-bank-demo/network |
| Q-019 | P1 | 80 | `infra/vpn/ipsec.conf:3` | IKE | Weak today | Add an ML-KEM additional key exchange (RFC 9370), e.g. ke1_mlkem768 in strongSwan 6 | 0.5–1 | @acme-bank-demo/network |
| Q-020 | P1 | 80 | `web/src/auth.ts:34` | TLS 1.0 | Weak today | TLS 1.2 minimum, prefer TLS 1.3 (with a hybrid ML-KEM group where supported) | 1–3 | @acme-bank-demo/web |
| Q-021 | P1 | 76 | `k8s/db-secret.yaml:9` | credential | Exposed secret | Rotate, then load from a secrets manager or environment variable | 0.5–1 | @acme-bank-demo/sre |
| Q-022 | P1 | 76 | `k8s/tls-secret.yaml:10` | credential | Exposed secret | Rotate, then load from a secrets manager or environment variable | 0.5–1 | @acme-bank-demo/sre |
| Q-023 | P2 | 70 | `certs/legacy-batch.crt:1` | Certificate O=Acme Bank (demo), CN=legacy-batch.acme-bank.example (RSA-1024, RSA signature (SHA-1)) | Weak today | Reissue with an ML-DSA key when your CA supports it; plan shorter lifetimes meanwhile | 0.5–2 | unassigned |
| Q-024 | P2 | 70 | `reporting/Crypto.cs:11` | SHA-1 | Weak today | SHA-256 or SHA-3 | 1–3 | unassigned |
| Q-025 | P2 | 70 | `services/ledger/src/main/java/com/acme/ledger/Signer.java:15` | RSA-1024 | Weak today | ML-KEM-768 for key establishment; ML-DSA-65 if the key is used for signing | 1–3 | @acme-bank-demo/ledger |
| Q-026 | P2 | 70 | `services/ledger/src/main/java/com/acme/ledger/Signer.java:27` | RSA signature (SHA-1) | Weak today | ML-DSA-65 (or SLH-DSA for long-lived roots of trust) | 1–3 | @acme-bank-demo/ledger |
| Q-027 | P2 | 70 | `services/ledger/src/main/java/com/acme/ledger/Signer.java:34` | AES-ECB | Weak today | AES-256-GCM | 1–3 | @acme-bank-demo/ledger |
| Q-028 | P2 | 70 | `services/payments/app.py:28` | MD5 | Weak today | SHA-256 or SHA-3 | 1–3 | @acme-bank-demo/payments |
| Q-029 | P2 | 70 | `web/src/auth.ts:19` | SHA-1 | Weak today | SHA-256 or SHA-3 | 1–3 | @acme-bank-demo/web |
| Q-034 | P2 | 68 | `infra/apache/ssl.conf:3` | TLS 1.0, TLS 1.1, TLS 1.2, TLS 1.3 | Weak today | TLS 1.2 and 1.3 only | 0.5–1 | @acme-bank-demo/sre |
| Q-035 | P2 | 68 | `infra/terraform/kms.tf:40` | TLS | Weak today | An AWS TLS 1.3 policy with post-quantum hybrid key exchange, where available in your region | 1–3 | @acme-bank-demo/cloud |
| Q-039 | P2 | 59 | `reporting/Crypto.cs:12` | 3DES | Weak today | AES-256-GCM | 1–3 | unassigned |
| Q-074 | P3 | 35 | `gateway/main.go:4` | DES | Weak today | AES-256-GCM | 1–3 | @acme-bank-demo/api-gateway |

## Wave 1: key exchange and encryption (harvest-now-decrypt-later) (18)

| ID | Pri | Score | Where | What | Risk | Fix | Effort (days) | Owner |
|---|---|---|---|---|---|---|---|---|
| Q-040 | P2 | 58 | `infra/apache/ssl.conf:4` | TLS | Quantum-vulnerable | Prefer TLS 1.3 with a hybrid ML-KEM group; drop weak suites | 1–3 | @acme-bank-demo/sre |
| Q-041 | P2 | 58 | `infra/nginx/nginx.conf:8` | TLS | Quantum-vulnerable | Put X25519MLKEM768 first in the groups list (needs OpenSSL 3.5+ or BoringSSL) | 1–3 | @acme-bank-demo/sre |
| Q-042 | P2 | 58 | `infra/ssh/authorized_keys:1` | RSA-2048 | Quantum-vulnerable | ML-KEM-768 for key establishment; ML-DSA-65 if the key is used for signing | 1–3 | @acme-bank-demo/sre |
| Q-043 | P2 | 58 | `infra/vpn/ipsec.conf:4` | IKE | Quantum-vulnerable | Add an ML-KEM additional key exchange (RFC 9370), e.g. ke1_mlkem768 in strongSwan 6 | 1–3 | @acme-bank-demo/network |
| Q-044 | P2 | 58 | `infra/vpn/wg0.conf:2` | X25519 | Quantum-vulnerable | Add a PresharedKey per peer (distributed out of band) for post-quantum protection | 1–3 | @acme-bank-demo/network |
| Q-060 | P3 | 49 | `infra/ssh/sshd_config:2` | RSA | Quantum-vulnerable | ML-KEM-768 for key establishment; ML-DSA-65 if the key is used for signing | 1–3 | @acme-bank-demo/sre |
| Q-061 | P3 | 48 | `gateway/main.go:17` | RSA-3072 | Quantum-vulnerable | ML-KEM-768 for key establishment; ML-DSA-65 if the key is used for signing | 3–8 | @acme-bank-demo/api-gateway |
| Q-062 | P3 | 48 | `infra/cloudformation/kms.yaml:6` | EC key P-384 | Quantum-vulnerable | ML-KEM-768 for key establishment; ML-DSA-65 if the key is used for signing | 1–3 | @acme-bank-demo/sre |
| Q-063 | P3 | 48 | `infra/cloudformation/kms.yaml:12` | RSA-2048 | Quantum-vulnerable | ML-KEM-768 for key establishment; ML-DSA-65 if the key is used for signing | 1–3 | @acme-bank-demo/sre |
| Q-064 | P3 | 48 | `infra/terraform/kms.tf:4` | RSA-2048 | Quantum-vulnerable | ML-KEM-768 for key establishment; ML-DSA-65 if the key is used for signing | 1–3 | @acme-bank-demo/cloud |
| Q-065 | P3 | 48 | `infra/terraform/kms.tf:19` | RSA-4096 | Quantum-vulnerable | ML-KEM-768 for key establishment; ML-DSA-65 if the key is used for signing | 1–3 | @acme-bank-demo/cloud |
| Q-066 | P3 | 48 | `infra/terraform/kms.tf:25` | EC key P-256 | Quantum-vulnerable | ML-KEM-768 for key establishment; ML-DSA-65 if the key is used for signing | 1–3 | @acme-bank-demo/cloud |
| Q-067 | P3 | 48 | `reporting/Crypto.cs:9` | RSA-2048 | Quantum-vulnerable | ML-KEM-768 for key establishment; ML-DSA-65 if the key is used for signing | 3–8 | unassigned |
| Q-068 | P3 | 48 | `services/ledger/src/main/java/com/acme/ledger/Signer.java:21` | EC key P-384 | Quantum-vulnerable | ML-KEM-768 for key establishment; ML-DSA-65 if the key is used for signing | 3–8 | @acme-bank-demo/ledger |
| Q-069 | P3 | 48 | `services/ledger/src/main/java/com/acme/ledger/Signer.java:42` | ECDH | Quantum-vulnerable | ML-KEM-768, or a hybrid such as X25519MLKEM768 during the transition | 3–8 | @acme-bank-demo/ledger |
| Q-070 | P3 | 48 | `services/payments/app.py:16` | RSA-2048 | Quantum-vulnerable | ML-KEM-768 for key establishment; ML-DSA-65 if the key is used for signing | 3–8 | @acme-bank-demo/payments |
| Q-071 | P3 | 48 | `services/payments/app.py:20` | EC key P-256 | Quantum-vulnerable | ML-KEM-768 for key establishment; ML-DSA-65 if the key is used for signing | 3–8 | @acme-bank-demo/payments |
| Q-072 | P3 | 48 | `web/src/auth.ts:9` | RSA-2048 | Quantum-vulnerable | ML-KEM-768 for key establishment; ML-DSA-65 if the key is used for signing | 3–8 | @acme-bank-demo/web |

## Wave 2: signatures and certificates (16)

| ID | Pri | Score | Where | What | Risk | Fix | Effort (days) | Owner |
|---|---|---|---|---|---|---|---|---|
| Q-036 | P2 | 60 | `certs/api.acme-bank.example.pem:1` | Certificate O=Acme Bank (demo), CN=api.acme-bank.example (RSA-2048, RSA signature (SHA-256)) | Quantum-vulnerable | Reissue with an ML-DSA key when your CA supports it; plan shorter lifetimes meanwhile | 5–15 | unassigned |
| Q-037 | P2 | 60 | `infra/ssh/authorized_keys:2` | Ed25519 | Quantum-vulnerable | ML-DSA-65 (or SLH-DSA for long-lived roots of trust) | 1–3 | @acme-bank-demo/sre |
| Q-038 | P2 | 60 | `k8s/tls-secret.yaml:9` | Certificate O=Acme Bank (demo), CN=api.acme-bank.example (RSA-2048, RSA signature (SHA-256)) | Quantum-vulnerable | Reissue with an ML-DSA key when your CA supports it; plan shorter lifetimes meanwhile | 5–15 | @acme-bank-demo/sre |
| Q-045 | P3 | 51 | `infra/ssh/sshd_config:3` | Ed25519 | Quantum-vulnerable | ML-DSA-65 (or SLH-DSA for long-lived roots of trust) | 1–3 | @acme-bank-demo/sre |
| Q-046 | P3 | 50 | `certs/mobile-ec.crt:1` | Certificate O=Acme Bank (demo), CN=mobile.acme-bank.example (EC key P-256, ECDSA (SHA-256)) | Quantum-vulnerable | Reissue with an ML-DSA key when your CA supports it; plan shorter lifetimes meanwhile | 5–15 | unassigned |
| Q-047 | P3 | 50 | `certs/mobile-ec.der:1` | Certificate O=Acme Bank (demo), CN=mobile.acme-bank.example (EC key P-256, ECDSA (SHA-256)) | Quantum-vulnerable | Reissue with an ML-DSA key when your CA supports it; plan shorter lifetimes meanwhile | 5–15 | unassigned |
| Q-048 | P3 | 50 | `gateway/main.go:18` | ECDSA P-256 | Quantum-vulnerable | ML-DSA-65 (or SLH-DSA for long-lived roots of trust) | 3–8 | @acme-bank-demo/api-gateway |
| Q-049 | P3 | 50 | `infra/terraform/kms.tf:33` | ECDSA P-256 | Quantum-vulnerable | ML-DSA-65 (or SLH-DSA for long-lived roots of trust) | 1–3 | @acme-bank-demo/cloud |
| Q-050 | P3 | 50 | `k8s/certificate.yaml:9` | ECDSA P-256 | Quantum-vulnerable | ML-DSA-65 (or SLH-DSA for long-lived roots of trust) | 0.5–2 | @acme-bank-demo/sre |
| Q-051 | P3 | 50 | `reporting/Crypto.cs:10` | ECDSA P-384 | Quantum-vulnerable | ML-DSA-65 (or SLH-DSA for long-lived roots of trust) | 3–8 | unassigned |
| Q-052 | P3 | 50 | `services/ledger/src/main/resources/truststore.jks:1` | Certificate O=Acme Bank (demo), CN=mobile.acme-bank.example (EC key P-256, ECDSA (SHA-256)) | Quantum-vulnerable | Reissue with an ML-DSA key when your CA supports it; plan shorter lifetimes meanwhile | 5–15 | @acme-bank-demo/ledger |
| Q-053 | P3 | 50 | `services/payments/app.py:24` | ECDSA (SHA-256) | Quantum-vulnerable | ML-DSA-65 (or SLH-DSA for long-lived roots of trust) | 3–8 | @acme-bank-demo/payments |
| Q-054 | P3 | 50 | `services/payments/app.py:45` | RSA signature (SHA-256) | Quantum-vulnerable | ML-DSA-65 (or SLH-DSA for long-lived roots of trust) | 3–8 | @acme-bank-demo/payments |
| Q-055 | P3 | 50 | `web/src/auth.ts:15` | RSA signature (SHA-256) | Quantum-vulnerable | ML-DSA-65 (or SLH-DSA for long-lived roots of trust) | 3–8 | @acme-bank-demo/web |
| Q-056 | P3 | 50 | `web/src/auth.ts:27` | ECDSA P-256 | Quantum-vulnerable | ML-DSA-65 (or SLH-DSA for long-lived roots of trust) | 3–8 | @acme-bank-demo/web |
| Q-057 | P3 | 50 | `web/src/auth.ts:31` | ECDSA P-256 (SHA-256) | Quantum-vulnerable | ML-DSA-65 (or SLH-DSA for long-lived roots of trust) | 3–8 | @acme-bank-demo/web |

## Wave 3: monitor and verify (5)

| ID | Pri | Score | Where | What | Risk | Fix | Effort (days) | Owner |
|---|---|---|---|---|---|---|---|---|
| Q-085 | P4 | 5 | `contracts/cirrus-hosting-dpa.pdf:8` | X25519MLKEM768 in cirrus-hosting-dpa.pdf §6.2 | Hybrid (OK) |  | 0–0.5 | unassigned |
| Q-086 | P4 | 5 | `gateway/main.go:25` | X25519MLKEM768 | Hybrid (OK) | TLS 1.3 with a hybrid ML-KEM group where supported | 0–0.5 | @acme-bank-demo/api-gateway |
| Q-087 | P4 | 5 | `infra/nginx/pq-edge.conf:5` | TLS | Hybrid (OK) | TLS 1.3 with a hybrid ML-KEM group where supported | 0–0.5 | @acme-bank-demo/sre |
| Q-088 | P4 | 5 | `infra/ssh/sshd_config.d/10-pq.conf:1` | SSH | Hybrid (OK) |  | 0–0.5 | @acme-bank-demo/sre |
| Q-089 | P4 | 5 | `infra/vpn/swanctl.conf:3` | IKE | Hybrid (OK) |  | 0–0.5 | @acme-bank-demo/network |

## Wave 4: contracts (amend, or renegotiate at renewal) (17)

| ID | Pri | Score | Where | What | Risk | Fix | Effort (days) | Owner |
|---|---|---|---|---|---|---|---|---|
| Q-030 | P2 | 70 | `contracts/harbor-file-exchange-2018.pdf:6` | 3DES in harbor-file-exchange-2018.pdf §3.1 | Weak today | AES-256-GCM | 0.5–2 | Casey Morgan |
| Q-031 | P2 | 70 | `contracts/harbor-file-exchange-2018.pdf:6` | RSA-1024 in harbor-file-exchange-2018.pdf §3.1 | Weak today | ML-KEM-768 for key establishment; ML-DSA-65 if the key is used for signing | 0.5–2 | Casey Morgan |
| Q-032 | P2 | 70 | `contracts/harbor-file-exchange-2018.pdf:7` | SHA-1 in harbor-file-exchange-2018.pdf §3.2 | Weak today | SHA-256 or SHA-3 | 0.5–2 | Casey Morgan |
| Q-033 | P2 | 70 | `contracts/harbor-file-exchange-2018.pdf:8` | DH-1024 in harbor-file-exchange-2018.pdf §3.3 | Weak today | ML-KEM-768, or a hybrid such as X25519MLKEM768 during the transition | 0.5–2 | Casey Morgan |
| Q-058 | P3 | 50 | `contracts/bluefin-payments-msa.docx:8` | RSA-2048 signature (SHA-256) in bluefin-payments-msa.docx §5.1 | Quantum-vulnerable | ML-DSA-65 (or SLH-DSA for long-lived roots of trust) | 0.5–2 | Jordan Blake |
| Q-059 | P3 | 50 | `contracts/keystone-hsm-support.docx:7` | ECDSA P-384 in keystone-hsm-support.docx §4.1 | Quantum-vulnerable | ML-DSA-65 (or SLH-DSA for long-lived roots of trust) | 0.5–2 | Riley Chen |
| Q-073 | P3 | 48 | `contracts/bluefin-payments-msa.docx:9` | ECDH in bluefin-payments-msa.docx §5.2 | Quantum-vulnerable | ML-KEM-768, or a hybrid such as X25519MLKEM768 during the transition | 0.5–2 | Jordan Blake |
| Q-075 | P3 | 35 | `contracts/bluefin-payments-msa.docx:8` | No crypto-agility clause in bluefin-payments-msa.docx §5.1 | Contract gap | Add a crypto-agility clause: either party may require a move to NIST post-quantum algorithms (FIPS 203/204/205) within a set period. | 0.5–2 | Jordan Blake |
| Q-076 | P3 | 35 | `contracts/bluefin-payments-msa.docx:11` | FIPS 140-2 requirement in bluefin-payments-msa.docx §5.4 | Contract gap | Require FIPS 140-3 validated modules, with a roadmap to modules that implement FIPS 203/204/205. | 0.5–2 | Jordan Blake |
| Q-077 | P3 | 35 | `contracts/bluefin-payments-msa.docx:12` | Algorithm change needs consent in bluefin-payments-msa.docx §5.5 | Contract gap | Add an exception allowing either party to move to NIST-approved post-quantum or hybrid algorithms on notice. | 0.5–2 | Jordan Blake |
| Q-078 | P3 | 35 | `contracts/bluefin-payments-msa.docx:13` | Long key lifetime in bluefin-payments-msa.docx §5.6 | Contract gap | Shorten lifetimes (for example 1 year for certificates) or allow re-keying to post-quantum algorithms at any time. | 0.5–2 | Jordan Blake |
| Q-079 | P3 | 35 | `contracts/bluefin-payments-msa.docx:15` | Term runs past 2030 in bluefin-payments-msa.docx §9.1 | Contract gap | Add post-quantum migration milestones before the end of 2030, or renegotiate the security schedule at the next renewal. | 0.5–2 | Jordan Blake |
| Q-080 | P3 | 35 | `contracts/harbor-file-exchange-2018.pdf:4` | Term runs past 2030 in harbor-file-exchange-2018.pdf §1.1 | Contract gap | Add post-quantum migration milestones before the end of 2030, or renegotiate the security schedule at the next renewal. | 0.5–2 | Casey Morgan |
| Q-081 | P3 | 35 | `contracts/harbor-file-exchange-2018.pdf:6` | No crypto-agility clause in harbor-file-exchange-2018.pdf §3.1 | Contract gap | Add a crypto-agility clause: either party may require a move to NIST post-quantum algorithms (FIPS 203/204/205) within a set period. | 0.5–2 | Casey Morgan |
| Q-082 | P3 | 35 | `contracts/keystone-hsm-support.docx:5` | Term runs past 2030 in keystone-hsm-support.docx §2.1 | Contract gap | Add post-quantum migration milestones before the end of 2030, or renegotiate the security schedule at the next renewal. | 0.5–2 | Riley Chen |
| Q-083 | P3 | 35 | `contracts/keystone-hsm-support.docx:7` | Withdrawn FIPS 186-4 cited in keystone-hsm-support.docx §4.1 | Contract gap | Cite FIPS 186-5 for classical signatures and FIPS 204 (ML-DSA) or FIPS 205 (SLH-DSA) for post-quantum signatures. | 0.5–2 | Riley Chen |
| Q-084 | P3 | 35 | `contracts/keystone-hsm-support.docx:9` | Long key lifetime in keystone-hsm-support.docx §4.3 | Contract gap | Shorten lifetimes (for example 1 year for certificates) or allow re-keying to post-quantum algorithms at any time. | 0.5–2 | Riley Chen |

## Certificates: reissue by (3)

**3 certificates · 1 to reissue now · 1 valid past 2030-12-31 with a quantum-vulnerable key or signature**

> “Reissue by” is the earliest of: now (expired or weak today), the renewal date (a third of the lifetime before expiry, at most 30 days), and the planning date for quantum-vulnerable signatures when a certificate outlives it. Publicly trusted TLS certificates may last at most 200 days from 2026-03-15, 100 days from 2027-03-15, 47 days from 2029-03-15 (CA/B Forum TLS BR 2.3.2, §6.3.2); private CAs set their own limits. Dates are also in certificates.ics.

| ID | Reissue by | When | Certificate | Key / signature | Expires | Lifetime | Trust | Why | Found in | Owner |
|---|---|---|---|---|---|---|---|---|---|---|
| C-001 | **2026-12-10** | Now | legacy-batch.acme-bank.example | RSA-1024 / RSA signature (SHA-1) | 2027-12-09 | 366 days | Private (self-signed) | Weak today (RSA-1024, RSA signature (SHA-1)), whatever its expiry. | certs/legacy-batch.crt:1 | unassigned |
| C-002 | **2027-12-11** | Later | mobile.acme-bank.example | EC key P-256 / ECDSA (SHA-256) | 2028-01-10 | 398 days | Private (self-signed) | Renew 30 days before it expires on 2028-01-10. | certs/mobile-ec.crt:1, certs/mobile-ec.der:1, services/ledger/src/main/resources/truststore.jks:1 | @acme-bank-demo/ledger |
| C-003 | **2030-12-31** | Later | api.acme-bank.example | RSA-2048 / RSA signature (SHA-256) | 2037-11-21 | 4001 days | Private (self-signed) | Valid until 2037-11-21, past 2030-12-31 (NIST deprecates quantum-vulnerable signatures): replace it with a post-quantum (ML-DSA) certificate before then, or shorten its life now. | certs/api.acme-bank.example.pem:1, k8s/tls-secret.yaml:9 | @acme-bank-demo/sre |

## Can we migrate yet? Crypto libraries and runtimes (13)

**Not yet everywhere. Of 13 crypto libraries and runtimes found, 10 need an upgrade and 2 have no post-quantum support yet. 1 can already do post-quantum cryptography.**

> Read from manifests and lockfiles. Each status comes from QSafe's catalogue, checked by hand against each project's release notes or source; libraries not in the catalogue are not listed. These are not findings and do not change scores: they say whether the changes above are possible with the versions you have.

| Library | Version | Status | Has now | Next step | Where |
|---|---|---|---|---|---|
| jsonwebtoken | 9.0.2 | No post-quantum support | — | Instead: jose 6.1.0 or later signs and verifies ML-DSA JWTs | web/package-lock.json:29 |
| PyJWT | 2.10.1 | No post-quantum support | — | Instead: keep JWT signing classical for now and plan for ML-DSA when your JWT library supports it | services/payments/requirements.txt:3 |
| Bouncy Castle (bcprov-jdk18on) | 1.78.1 | Upgrade needed | — | ML-KEM, ML-DSA from 1.79 | services/ledger/pom.xml:16 |
| BouncyCastle.Cryptography | 2.4.0 | Upgrade needed | — | ML-KEM, ML-DSA from 2.5.0 | reporting/Reporting.csproj:7 |
| cryptography (pyca) | 46.0.3 | Upgrade needed | — | ML-KEM, ML-DSA from 48.0.0 | services/payments/requirements.txt:2 |
| golang.org/x/crypto (ssh) | v0.31.0 | Upgrade needed | — | hybrid SSH from v0.38.0 | gateway/go.mod:9 |
| jose | 5.9.6 | Upgrade needed | — | ML-DSA from 6.1.0 | web/package-lock.json:24 |
| Paramiko | ≥ 3.4 | Upgrade needed | — | hybrid SSH from 5.1.0 | services/payments/requirements.txt:4 |
| .NET | ≥ 8.0 | Upgrade needed | — | ML-KEM, ML-DSA from 10.0 | reporting/Reporting.csproj:3 |
| Go | 1.23.4 | Upgrade needed | — | hybrid TLS, ML-KEM from 1.24; ML-DSA from 1.27 | gateway/go.mod:5 |
| Java (JDK) | ≥ 17 | Upgrade needed | — | ML-KEM, ML-DSA from 24; hybrid TLS from 27 | services/ledger/pom.xml:9 |
| Node.js | ≥ 20 | Upgrade needed | — | hybrid TLS from 24.5.0; ML-KEM, ML-DSA from 24.7.0 | web/package.json:6 |
| CIRCL | v1.6.1 | Ready | ML-KEM, ML-DSA |  | gateway/go.mod:8 |

- **jsonwebtoken:** No ML-KEM or ML-DSA in any release up to 9.0.3 (the latest we checked). [Source](https://www.npmjs.com/package/jsonwebtoken), checked 2026-12-11.
- **PyJWT:** No ML-KEM or ML-DSA in any release up to 2.15.1 (the latest we checked). [Source](https://pypi.org/project/PyJWT/), checked 2026-12-11.
- **Bouncy Castle (bcprov-jdk18on):** 1.78.1 and earlier only have the pre-standard Kyber and Dilithium, which do not interoperate with ML-KEM and ML-DSA. [Source](https://repo1.maven.org/maven2/org/bouncycastle/bcprov-jdk18on/1.79/), checked 2026-12-11.
- **Paramiko:** Lowest version allowed by ">=3.4"; a lockfile would show the exact one. [Source](https://pypi.org/project/paramiko/5.1.0/), checked 2026-12-11.
- **.NET:** Check MLKem.IsSupported and MLDsa.IsSupported at run time: support comes from the operating system's crypto library. A few members are still marked [Experimental]. Version from target framework net8.0; the one you run may be newer. [Source](https://github.com/dotnet/runtime/blob/release/10.0/src/libraries/Common/src/System/Security/Cryptography/MLKem.cs), checked 2026-12-11.
- **Java (JDK):** Version from maven.compiler.release (the oldest Java the build targets); the one you run may be newer. [Source](https://github.com/openjdk/jdk/blob/jdk-27-ga/src/java.base/share/classes/sun/security/ssl/NamedGroup.java), checked 2026-12-11.
- **Node.js:** Version from engines.node in package.json; the one you run may be newer. [Source](https://github.com/nodejs/node/blob/main/doc/changelogs/CHANGELOG_V24.md), checked 2026-12-11.
- **CIRCL:** ML-KEM: kem/mlkem. ML-DSA: sign/mldsa. [Source](https://github.com/cloudflare/circl/releases), checked 2026-12-11.

## Suggested fixes (14)

Exact edits for findings whose fix is mechanical, also written to `fixes.patch`. **Nothing has been applied.** Review each one, check the versions where it says so, and test before deploying. Inserted text comes from QSafe's fix catalogue, never from your files.

### FIX-1 · Raise the TLS version to 1.2

- **Where:** `gateway/main.go:24` · fixes Q-009
- **Why:** TLS 1.0 and 1.1 are deprecated (RFC 8996) and weak today. Only peers that can't do TLS 1.2 are affected.
- **Safety:** Tightens: removes weak options. Very old peers that only use them can no longer connect.
- **Check with:** `go vet ./...`

```diff
-		MinVersion:       tls.VersionTLS10,
+		MinVersion:       tls.VersionTLS12,
```

### FIX-2 · Allow TLS 1.2 and 1.3 only

- **Where:** `infra/apache/ssl.conf:3` · fixes Q-034
- **Why:** TLS 1.0 and 1.1 are deprecated (RFC 8996) and weak today. Only peers that can't do TLS 1.2 are affected.
- **Safety:** Tightens: removes weak options. Very old peers that only use them can no longer connect.
- **Requires:** TLSv1.3 needs Apache 2.4.36+ with OpenSSL 1.1.1+.
- **Check with:** `apachectl configtest`

```diff
-    SSLProtocol all -SSLv3
+    SSLProtocol -all +TLSv1.2 +TLSv1.3
```

### FIX-3 · Allow TLS 1.2 and 1.3 only

- **Where:** `infra/nginx/nginx.conf:6` · fixes Q-010
- **Why:** TLS 1.0 and 1.1 are deprecated (RFC 8996) and weak today. Only peers that can't do TLS 1.2 are affected.
- **Safety:** Tightens: removes weak options. Very old peers that only use them can no longer connect.
- **Check with:** `nginx -t`

```diff
-    ssl_protocols TLSv1 TLSv1.1 TLSv1.2;
+    ssl_protocols TLSv1.2 TLSv1.3;
```

### FIX-4 · Remove weak cipher suites

- **Where:** `infra/nginx/nginx.conf:7` · fixes Q-011
- **Why:** These suites are broken or weak today. The stronger suites already in the list stay, so modern clients are unaffected.
- **Safety:** Tightens: removes weak options. Very old peers that only use them can no longer connect.
- **Check with:** `nginx -t`

```diff
-    ssl_ciphers 'ECDHE-RSA-AES256-GCM-SHA384:DES-CBC3-SHA:!aNULL:!MD5';
+    ssl_ciphers 'ECDHE-RSA-AES256-GCM-SHA384:!aNULL:!MD5';
```

### FIX-5 · Offer the X25519MLKEM768 hybrid group first

- **Where:** `infra/nginx/nginx.conf:8` · fixes Q-041
- **Why:** A hybrid ML-KEM group protects recorded sessions against a future quantum computer. Clients that don't support it fall back to the classical groups still in the list.
- **Safety:** Check versions first: adds a post-quantum option that older software may not recognise.
- **Requires:** OpenSSL 3.5 or later (or BoringSSL / AWS-LC). With an older library the group is unknown and the server may refuse to start.
- **Check with:** `nginx -t`

```diff
-    ssl_ecdh_curve X25519:prime256v1;
+    ssl_ecdh_curve X25519MLKEM768:X25519:prime256v1;
```

### FIX-6 · Raise the default RSA size to 3072 bits

- **Where:** `infra/openssl/openssl.cnf:2` · fixes Q-012
- **Why:** RSA below 2048 bits is weak today. This doesn't make RSA quantum-safe; it only removes today's weakness until you migrate.
- **Safety:** Tightens: removes weak options. Very old peers that only use them can no longer connect.

```diff
-default_bits = 1024
+default_bits = 3072
```

### FIX-7 · Sign certificate requests with SHA-256

- **Where:** `infra/openssl/openssl.cnf:3` · fixes Q-013
- **Why:** MD5 and SHA-1 signatures are broken today.
- **Safety:** Tightens: removes weak options. Very old peers that only use them can no longer connect.

```diff
-default_md = sha1
+default_md = sha256
```

### FIX-8 · Remove SHA-1 key exchange

- **Where:** `infra/ssh/sshd_config:4` · fixes Q-014
- **Why:** diffie-hellman-group1/group14-sha1 and group-exchange-sha1 are weak today.
- **Safety:** Tightens: removes weak options. Very old peers that only use them can no longer connect.
- **Check with:** `sshd -t`

```diff
-KexAlgorithms curve25519-sha256,diffie-hellman-group14-sha1
+KexAlgorithms curve25519-sha256
```

### FIX-9 · Offer post-quantum hybrid key exchange first

- **Where:** `infra/ssh/sshd_config:4` · fixes Q-014
- **Why:** mlkem768x25519-sha256 and sntrup761x25519-sha512 protect recorded SSH sessions against a future quantum computer. Peers without them fall back to the classical methods still listed.
- **Safety:** Check versions first: adds a post-quantum option that older software may not recognise.
- **Requires:** mlkem768x25519-sha256 needs OpenSSH 9.9+; sntrup761x25519-sha512@openssh.com needs 8.5+. An older sshd refuses to start with an algorithm it doesn't know.
- **Check with:** `sshd -t`

```diff
-KexAlgorithms curve25519-sha256,diffie-hellman-group14-sha1
+KexAlgorithms mlkem768x25519-sha256,sntrup761x25519-sha512@openssh.com,curve25519-sha256,diffie-hellman-group14-sha1
```

### FIX-10 · Remove SHA-1 and DSA signature algorithms

- **Where:** `infra/ssh/sshd_config:5` · fixes Q-015
- **Why:** ssh-rsa signs with SHA-1 and ssh-dss is DSA; both are weak today. RSA keys still work through rsa-sha2-256/512 where those are listed or defaulted.
- **Safety:** Tightens: removes weak options. Very old peers that only use them can no longer connect.
- **Requires:** Clients older than OpenSSH 7.2 can't use rsa-sha2-*.
- **Check with:** `sshd -t`

```diff
-HostKeyAlgorithms ssh-ed25519,ssh-rsa
+HostKeyAlgorithms ssh-ed25519
```

### FIX-11 · Remove weak SSH ciphers

- **Where:** `infra/ssh/sshd_config:6` · fixes Q-016
- **Why:** CBC-mode, 3DES, Blowfish, CAST and RC4 ciphers are weak today. The remaining ciphers are offered by every supported OpenSSH.
- **Safety:** Tightens: removes weak options. Very old peers that only use them can no longer connect.
- **Check with:** `sshd -t`

```diff
-Ciphers aes256-gcm@openssh.com,3des-cbc
+Ciphers aes256-gcm@openssh.com
```

### FIX-12 · Use AES-256-GCM

- **Where:** `infra/vpn/client.ovpn:4` · fixes Q-017
- **Why:** Blowfish, DES and CAST are 64-bit block ciphers, vulnerable to Sweet32.
- **Safety:** Check versions first: adds a post-quantum option that older software may not recognise.
- **Requires:** Both ends need OpenVPN 2.4+. On 2.5+ also list it in data-ciphers.

```diff
-cipher BF-CBC
+cipher AES-256-GCM
```

### FIX-13 · Raise the minimum to TLS 1.2

- **Where:** `infra/vpn/client.ovpn:6` · fixes Q-018
- **Why:** TLS 1.0 and 1.1 are deprecated (RFC 8996) and weak today. Only peers that can't do TLS 1.2 are affected.
- **Safety:** Tightens: removes weak options. Very old peers that only use them can no longer connect.
- **Requires:** Both ends must support TLS 1.2 (OpenVPN 2.3.3+).

```diff
-tls-version-min 1.0
+tls-version-min 1.2
```

### FIX-14 · Raise the TLS version to 1.2

- **Where:** `web/src/auth.ts:34` · fixes Q-020
- **Why:** TLS 1.0 and 1.1 are deprecated (RFC 8996) and weak today. Only peers that can't do TLS 1.2 are affected.
- **Safety:** Tightens: removes weak options. Very old peers that only use them can no longer connect.

```diff
-export const legacyAgent = new https.Agent({ minVersion: "TLSv1" });
+export const legacyAgent = new https.Agent({ minVersion: "TLSv1.2" });
```

## Details

### Q-001 · P1 · RSA-2048

- **Where:** `certs/api.acme-bank.example.key:2` · rule `secrets.private-key` · confidence high
- **Line:** `«redacted:private-key»`
- **Why:** A RSA-2048 private key is committed in this file. Anyone with read access to the repository has it: rotate it and move it to a secrets manager. RSA is broken by Shor's algorithm on a large quantum computer.
- **Fix:** Rotate the key, store it in a secrets manager, then plan its post-quantum replacement
- **Score 90:** Exposed secret: anyone who can read the repository can use it today (+90)
- **Effort:** M, 1–3 days (rule-based: Rotate the key pair, reissue anything it signed or protects, remove it from the repository and its history)
- **Owner:** unassigned
- **References:** [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-002 · P1 · Ed25519

- **Where:** `deploy/keys/deploy_ed25519:1` · rule `secrets.private-key` · confidence high
- **Line:** `«redacted:private-key»`
- **Why:** A Ed25519 private key is committed in this file. Anyone with read access to the repository has it: rotate it and move it to a secrets manager. EdDSA is broken by Shor's algorithm on a large quantum computer.
- **Fix:** Rotate the key, store it in a secrets manager, then plan its post-quantum replacement
- **Score 90:** Exposed secret: anyone who can read the repository can use it today (+90)
- **Effort:** M, 1–3 days (rule-based: Rotate the key pair, reissue anything it signed or protects, remove it from the repository and its history)
- **Owner:** unassigned
- **References:** [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-003 · P1 · private key

- **Where:** `infra/vpn/wg0.conf:5` · rule `secrets.wireguard-key` · confidence high
- **Line:** `PrivateKey = «redacted:wireguard-key»`
- **Why:** WireGuard key committed in plain text. Rotate it and load it from a secrets manager. It is masked in this report and never sent to any AI model.
- **Fix:** Rotate, then load from a secrets manager or environment variable
- **Score 90:** Exposed secret: anyone who can read the repository can use it today (+90)
- **Effort:** M, 1–3 days (rule-based: Rotate the key pair, reissue anything it signed or protects, remove it from the repository and its history)
- **Owner:** @acme-bank-demo/network (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 10: "/infra/vpn/" -> @acme-bank-demo/network
- **References:** [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-004 · P1 · credential

- **Where:** `k8s/db-secret.yaml:3` · rule `k8s.secret` · confidence high
- **Line:** `kind: Secret`
- **Why:** Kubernetes Secret "ledger-db" (Opaque) is committed with values for: username, password. Base64 is not encryption; anyone with repository access can read them.
- **Fix:** Use Sealed Secrets, External Secrets or SOPS, and rotate the exposed values
- **Score 90:** Exposed secret: anyone who can read the repository can use it today (+90)
- **Effort:** S, 0.5–1 days (rule-based: Rotate the credential, move it to a secrets manager, remove it from the repository and its history)
- **Owner:** @acme-bank-demo/sre (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 12: "/k8s/" -> @acme-bank-demo/sre
- **References:** [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-005 · P1 · private key

- **Where:** `k8s/tls-secret.yaml:3` · rule `k8s.secret` · confidence high
- **Line:** `kind: Secret`
- **Why:** Kubernetes Secret "api-tls" (kubernetes.io/tls) is committed with values for: tls.crt, tls.key. Base64 is not encryption; anyone with repository access can read them.
- **Fix:** Use Sealed Secrets, External Secrets or SOPS, and rotate the exposed values
- **Score 90:** Exposed secret: anyone who can read the repository can use it today (+90)
- **Effort:** M, 1–3 days (rule-based: Rotate the key pair, reissue anything it signed or protects, remove it from the repository and its history)
- **Owner:** @acme-bank-demo/sre (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 12: "/k8s/" -> @acme-bank-demo/sre
- **References:** [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-006 · P1 · credential

- **Where:** `services/payments/settings.py:4` · rule `secrets.aws-access-key-id` · confidence high
- **Line:** `AWS_ACCESS_KEY_ID = "«redacted:aws-access-key-id»"`
- **Why:** AWS access key ID committed in plain text. Rotate it and load it from a secrets manager. It is masked in this report and never sent to any AI model.
- **Fix:** Rotate, then load from a secrets manager or environment variable
- **Score 90:** Exposed secret: anyone who can read the repository can use it today (+90)
- **Effort:** S, 0.5–1 days (rule-based: Rotate the credential, move it to a secrets manager, remove it from the repository and its history)
- **Owner:** @acme-bank-demo/payments (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 5: "/services/payments/" -> @acme-bank-demo/payments
- **References:** [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-007 · P1 · secret key

- **Where:** `services/payments/settings.py:5` · rule `secrets.aws-secret-access-key` · confidence high
- **Line:** `aws_secret_access_key = "«redacted:aws-secret-access-key»"`
- **Why:** AWS secret access key committed in plain text. Rotate it and load it from a secrets manager. It is masked in this report and never sent to any AI model.
- **Fix:** Rotate, then load from a secrets manager or environment variable
- **Score 90:** Exposed secret: anyone who can read the repository can use it today (+90)
- **Effort:** S, 0.5–1 days (rule-based: Rotate the credential, move it to a secrets manager, remove it from the repository and its history)
- **Owner:** @acme-bank-demo/payments (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 5: "/services/payments/" -> @acme-bank-demo/payments
- **References:** [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-008 · P1 · password

- **Where:** `services/payments/settings.py:6` · rule `secrets.connection-string-password` · confidence high
- **Line:** `DATABASE_URL = "postgres://ledger_app:«redacted:connection-string-password»@db.internal:5432/ledger"`
- **Why:** Password in a connection string committed in plain text. Rotate it and load it from a secrets manager. It is masked in this report and never sent to any AI model.
- **Fix:** Rotate, then load from a secrets manager or environment variable
- **Score 90:** Exposed secret: anyone who can read the repository can use it today (+90)
- **Effort:** S, 0.5–1 days (rule-based: Rotate the credential, move it to a secrets manager, remove it from the repository and its history)
- **Owner:** @acme-bank-demo/payments (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 5: "/services/payments/" -> @acme-bank-demo/payments
- **References:** [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-009 · P1 · TLS 1.0

- **Where:** `gateway/main.go:24` · rule `go.tls.version` · confidence high
- **Line:** `MinVersion:       tls.VersionTLS10,`
- **Why:** TLS 1.0 in use. TLS 1.0 is deprecated and has known weaknesses; use TLS 1.2 or 1.3.
- **Fix:** TLS 1.2 minimum, prefer TLS 1.3 (with a hybrid ML-KEM group where supported)
- **Suggested edit:** FIX-1 (under Suggested fixes, and in fixes.patch)
- **Score 80:** Breakable with today's computers (+70); Network-facing configuration (TLS, SSH or VPN) (+10)
- **Effort:** M, 1–3 days (rule-based: Replace the weak primitive in code; migrate stored data or hashes if any)
- **Owner:** @acme-bank-demo/api-gateway (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 8: "/gateway/" -> @acme-bank-demo/api-gateway
- **References:** [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-010 · P1 · TLS 1.0, TLS 1.1, TLS 1.2

- **Where:** `infra/nginx/nginx.conf:6` · rule `nginx.ssl_protocols` · confidence high
- **Line:** `ssl_protocols TLSv1 TLSv1.1 TLSv1.2;`
- **Why:** Allows TLS 1.0, TLS 1.1, which are deprecated and weak today. This is separate from quantum risk.
- **Fix:** TLS 1.2 and 1.3 only
- **Suggested edit:** FIX-3 (under Suggested fixes, and in fixes.patch)
- **Score 80:** Breakable with today's computers (+70); Network-facing configuration (TLS, SSH or VPN) (+10)
- **Effort:** S, 0.5–1 days (rule-based: Remove the weak protocol or cipher from the configuration and test clients)
- **Owner:** @acme-bank-demo/sre (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 9: "/infra/" -> @acme-bank-demo/sre
- **References:** [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-011 · P1 · TLS

- **Where:** `infra/nginx/nginx.conf:7` · rule `nginx.ssl_ciphers` · confidence high
- **Line:** `ssl_ciphers 'ECDHE-RSA-AES256-GCM-SHA384:DES-CBC3-SHA:!aNULL:!MD5';`
- **Why:** TLS 1.2 cipher list (2 entries). Its key exchange (ECDHE, DHE or RSA) is broken by Shor's algorithm; TLS 1.2 has no post-quantum option. Includes static-RSA key exchange (DES-CBC3-SHA), which also lacks forward secrecy. Weak today: DES-CBC3-SHA.
- **Fix:** Prefer TLS 1.3 with a hybrid ML-KEM group; drop weak suites
- **Suggested edit:** FIX-4 (under Suggested fixes, and in fixes.patch)
- **Score 80:** Breakable with today's computers (+70); Network-facing configuration (TLS, SSH or VPN) (+10)
- **Effort:** S, 0.5–1 days (rule-based: Remove the weak protocol or cipher from the configuration and test clients)
- **Owner:** @acme-bank-demo/sre (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 9: "/infra/" -> @acme-bank-demo/sre
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable key establishment
- **References:** [NIST IR 8547, Table 4](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-012 · P1 · RSA-1024

- **Where:** `infra/openssl/openssl.cnf:2` · rule `openssl.default_bits` · confidence high
- **Line:** `default_bits = 1024`
- **Why:** Default RSA size for keys created with `openssl req`. RSA is broken by Shor's algorithm on a large quantum computer. RSA keys under 2048 bits are already too weak today.
- **Fix:** ML-KEM-768 for key establishment; ML-DSA-65 if the key is used for signing
- **Suggested edit:** FIX-6 (under Suggested fixes, and in fixes.patch)
- **Score 80:** Breakable with today's computers (+70); Network-facing configuration (TLS, SSH or VPN) (+10)
- **Effort:** S, 0.5–1 days (rule-based: Remove the weak protocol or cipher from the configuration and test clients)
- **Owner:** @acme-bank-demo/sre (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 9: "/infra/" -> @acme-bank-demo/sre
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable key establishment
- **References:** [NIST IR 8547, Table 4](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-013 · P1 · SHA-1

- **Where:** `infra/openssl/openssl.cnf:3` · rule `openssl.default_md` · confidence high
- **Line:** `default_md = sha1`
- **Why:** Default hash for certificate requests and signatures. SHA-1 has practical collision attacks on ordinary computers.
- **Fix:** SHA-256 or SHA-3
- **Suggested edit:** FIX-7 (under Suggested fixes, and in fixes.patch)
- **Score 80:** Breakable with today's computers (+70); Network-facing configuration (TLS, SSH or VPN) (+10)
- **Effort:** S, 0.5–1 days (rule-based: Remove the weak protocol or cipher from the configuration and test clients)
- **Owner:** @acme-bank-demo/sre (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 9: "/infra/" -> @acme-bank-demo/sre
- **References:** [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-014 · P1 · SSH

- **Where:** `infra/ssh/sshd_config:4` · rule `ssh.KexAlgorithms` · confidence high
- **Line:** `KexAlgorithms curve25519-sha256,diffie-hellman-group14-sha1`
- **Why:** SSH key exchange uses only classical groups (curve25519-sha256, diffie-hellman-group14-sha1), which Shor's algorithm breaks. Recorded sessions could be decrypted later. diffie-hellman-group14-sha1 is already weak today. SHA-1 based or 1024-bit groups are weak today.
- **Fix:** Add mlkem768x25519-sha256 (OpenSSH 9.9+) first in KexAlgorithms
- **Suggested edit:** FIX-8, FIX-9 (under Suggested fixes, and in fixes.patch)
- **Score 80:** Breakable with today's computers (+70); Network-facing configuration (TLS, SSH or VPN) (+10)
- **Effort:** S, 0.5–1 days (rule-based: Remove the weak protocol or cipher from the configuration and test clients)
- **Owner:** @acme-bank-demo/sre (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 9: "/infra/" -> @acme-bank-demo/sre
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable key establishment
- **References:** [NIST IR 8547, Table 4](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-015 · P1 · SSH

- **Where:** `infra/ssh/sshd_config:5` · rule `ssh.HostKeyAlgorithms` · confidence high
- **Line:** `HostKeyAlgorithms ssh-ed25519,ssh-rsa`
- **Why:** SSH signature algorithms (ssh-ed25519, ssh-rsa): RSA, ECDSA and Ed25519 are all broken by Shor's algorithm. ssh-rsa uses SHA-1 or DSA and is weak today.
- **Fix:** No post-quantum SSH signatures are standardized yet; drop ssh-rsa/ssh-dss now and track OpenSSH releases
- **Suggested edit:** FIX-10 (under Suggested fixes, and in fixes.patch)
- **Score 80:** Breakable with today's computers (+70); Network-facing configuration (TLS, SSH or VPN) (+10)
- **Effort:** S, 0.5–1 days (rule-based: Remove the weak protocol or cipher from the configuration and test clients)
- **Owner:** @acme-bank-demo/sre (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 9: "/infra/" -> @acme-bank-demo/sre
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable key establishment
- **References:** [NIST IR 8547, Table 4](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-016 · P1 · SSH

- **Where:** `infra/ssh/sshd_config:6` · rule `ssh.Ciphers` · confidence high
- **Line:** `Ciphers aes256-gcm@openssh.com,3des-cbc`
- **Why:** SSH ciphers include weak options: 3des-cbc.
- **Fix:** chacha20-poly1305@openssh.com, aes256-gcm@openssh.com
- **Suggested edit:** FIX-11 (under Suggested fixes, and in fixes.patch)
- **Score 80:** Breakable with today's computers (+70); Network-facing configuration (TLS, SSH or VPN) (+10)
- **Effort:** S, 0.5–1 days (rule-based: Remove the weak protocol or cipher from the configuration and test clients)
- **Owner:** @acme-bank-demo/sre (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 9: "/infra/" -> @acme-bank-demo/sre
- **References:** [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-017 · P1 · TLS

- **Where:** `infra/vpn/client.ovpn:4` · rule `openvpn.cipher` · confidence high
- **Line:** `cipher BF-CBC`
- **Why:** OpenVPN data cipher BF-CBC is weak today (64-bit block, Sweet32).
- **Fix:** AES-256-GCM
- **Suggested edit:** FIX-12 (under Suggested fixes, and in fixes.patch)
- **Score 80:** Breakable with today's computers (+70); Network-facing configuration (TLS, SSH or VPN) (+10)
- **Effort:** S, 0.5–1 days (rule-based: Remove the weak protocol or cipher from the configuration and test clients)
- **Owner:** @acme-bank-demo/network (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 10: "/infra/vpn/" -> @acme-bank-demo/network
- **References:** [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-018 · P1 · TLS 1.0

- **Where:** `infra/vpn/client.ovpn:6` · rule `openvpn.tls-version-min` · confidence high
- **Line:** `tls-version-min 1.0`
- **Why:** Allows TLS 1.0, which is deprecated and weak today. This is separate from quantum risk.
- **Fix:** TLS 1.2 and 1.3 only
- **Suggested edit:** FIX-13 (under Suggested fixes, and in fixes.patch)
- **Score 80:** Breakable with today's computers (+70); Network-facing configuration (TLS, SSH or VPN) (+10)
- **Effort:** S, 0.5–1 days (rule-based: Remove the weak protocol or cipher from the configuration and test clients)
- **Owner:** @acme-bank-demo/network (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 10: "/infra/vpn/" -> @acme-bank-demo/network
- **References:** [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-019 · P1 · IKE

- **Where:** `infra/vpn/ipsec.conf:3` · rule `ipsec.ike` · confidence high
- **Line:** `ike=aes256-sha256-modp1024!`
- **Why:** IPsec/IKE key exchange uses only classical groups (modp1024), which Shor's algorithm breaks. Recorded sessions could be decrypted later. modp1024 is already weak today.
- **Fix:** Add an ML-KEM additional key exchange (RFC 9370), e.g. ke1_mlkem768 in strongSwan 6
- **Score 80:** Breakable with today's computers (+70); Network-facing configuration (TLS, SSH or VPN) (+10)
- **Effort:** S, 0.5–1 days (rule-based: Remove the weak protocol or cipher from the configuration and test clients)
- **Owner:** @acme-bank-demo/network (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 10: "/infra/vpn/" -> @acme-bank-demo/network
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable key establishment
- **References:** [NIST IR 8547, Table 4](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-020 · P1 · TLS 1.0

- **Where:** `web/src/auth.ts:34` · rule `js.tls.version` · confidence high
- **Line:** `export const legacyAgent = new https.Agent({ minVersion: "TLSv1" });`
- **Why:** TLS 1.0 in use. TLS 1.0 is deprecated and has known weaknesses; use TLS 1.2 or 1.3.
- **Fix:** TLS 1.2 minimum, prefer TLS 1.3 (with a hybrid ML-KEM group where supported)
- **Suggested edit:** FIX-14 (under Suggested fixes, and in fixes.patch)
- **Score 80:** Breakable with today's computers (+70); Network-facing configuration (TLS, SSH or VPN) (+10)
- **Effort:** M, 1–3 days (rule-based: Replace the weak primitive in code; migrate stored data or hashes if any)
- **Owner:** @acme-bank-demo/web (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 7: "/web/" -> @acme-bank-demo/web
- **References:** [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-021 · P1 · credential

- **Where:** `k8s/db-secret.yaml:9` · rule `secrets.k8s-secret-value` · confidence medium
- **Line:** `password: «redacted:password-assignment»`
- **Why:** Kubernetes secret value committed in plain text. Rotate it and load it from a secrets manager. It is masked in this report and never sent to any AI model.
- **Fix:** Rotate, then load from a secrets manager or environment variable
- **Score 76:** Exposed secret: anyone who can read the repository can use it today (+90); Medium detection confidence (-14)
- **Effort:** S, 0.5–1 days (rule-based: Rotate the credential, move it to a secrets manager, remove it from the repository and its history)
- **Owner:** @acme-bank-demo/sre (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 12: "/k8s/" -> @acme-bank-demo/sre
- **References:** [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-022 · P1 · credential

- **Where:** `k8s/tls-secret.yaml:10` · rule `secrets.k8s-secret-value` · confidence medium
- **Line:** `tls.key: «redacted:k8s-secret-value»`
- **Why:** Kubernetes secret value committed in plain text. Rotate it and load it from a secrets manager. It is masked in this report and never sent to any AI model.
- **Fix:** Rotate, then load from a secrets manager or environment variable
- **Score 76:** Exposed secret: anyone who can read the repository can use it today (+90); Medium detection confidence (-14)
- **Effort:** S, 0.5–1 days (rule-based: Rotate the credential, move it to a secrets manager, remove it from the repository and its history)
- **Owner:** @acme-bank-demo/sre (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 12: "/k8s/" -> @acme-bank-demo/sre
- **References:** [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-023 · P2 · Certificate O=Acme Bank (demo), CN=legacy-batch.acme-bank.example (RSA-1024, RSA signature (SHA-1))

- **Where:** `certs/legacy-batch.crt:1` · rule `x509.certificate` · confidence high
- **Line:** `-----BEGIN CERTIFICATE-----`
- **Why:** Certificate "legacy-batch.acme-bank.example" uses a RSA-1024 key, signed with RSA signature (SHA-1), valid until 2027-12-09. RSA is broken by Shor's algorithm on a large quantum computer. RSA keys under 2048 bits are already too weak today. SHA-1 has practical collision attacks on ordinary computers.
- **Fix:** Reissue with an ML-DSA key when your CA supports it; plan shorter lifetimes meanwhile
- **Score 70:** Breakable with today's computers (+70)
- **Effort:** S, 0.5–2 days (rule-based: Reissue the certificate with a current key size and SHA-256 signature, then roll it out)
- **Owner:** unassigned
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable signatures
- **References:** [NIST IR 8547, Table 2](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-024 · P2 · SHA-1

- **Where:** `reporting/Crypto.cs:11` · rule `cs.hash` · confidence high
- **Line:** `public static byte[] LegacyChecksum(byte[] data) => SHA1.HashData(data);`
- **Why:** SHA-1 in use. SHA-1 has practical collision attacks on ordinary computers.
- **Fix:** SHA-256 or SHA-3
- **Score 70:** Breakable with today's computers (+70)
- **Effort:** M, 1–3 days (rule-based: Replace the weak primitive in code; migrate stored data or hashes if any)
- **Owner:** unassigned
- **References:** [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-025 · P2 · RSA-1024

- **Where:** `services/ledger/src/main/java/com/acme/ledger/Signer.java:15` · rule `java.kpg` · confidence high
- **Line:** `KeyPairGenerator kpg = KeyPairGenerator.getInstance("RSA");`
- **Why:** RSA-1024 in use. RSA is broken by Shor's algorithm on a large quantum computer. RSA keys under 2048 bits are already too weak today.
- **Fix:** ML-KEM-768 for key establishment; ML-DSA-65 if the key is used for signing
- **Score 70:** Breakable with today's computers (+70)
- **Effort:** M, 1–3 days (rule-based: Replace the weak primitive in code; migrate stored data or hashes if any)
- **Owner:** @acme-bank-demo/ledger (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 6: "/services/ledger/" -> @acme-bank-demo/ledger
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable key establishment
- **References:** [NIST IR 8547, Table 4](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-026 · P2 · RSA signature (SHA-1)

- **Where:** `services/ledger/src/main/java/com/acme/ledger/Signer.java:27` · rule `java.signature` · confidence high
- **Line:** `Signature s = Signature.getInstance("SHA1withRSA");`
- **Why:** RSA signature (SHA-1) in use. RSA is broken by Shor's algorithm on a large quantum computer. SHA-1 has practical collision attacks on ordinary computers.
- **Fix:** ML-DSA-65 (or SLH-DSA for long-lived roots of trust)
- **Score 70:** Breakable with today's computers (+70)
- **Effort:** M, 1–3 days (rule-based: Replace the weak primitive in code; migrate stored data or hashes if any)
- **Owner:** @acme-bank-demo/ledger (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 6: "/services/ledger/" -> @acme-bank-demo/ledger
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable signatures
- **References:** [NIST IR 8547, Table 2](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-027 · P2 · AES-ECB

- **Where:** `services/ledger/src/main/java/com/acme/ledger/Signer.java:34` · rule `java.cipher` · confidence high
- **Line:** `return Cipher.getInstance("AES");`
- **Why:** AES-ECB in use. ECB mode leaks patterns in the data.
- **Fix:** AES-256-GCM
- **Score 70:** Breakable with today's computers (+70)
- **Effort:** M, 1–3 days (rule-based: Replace the weak primitive in code; migrate stored data or hashes if any)
- **Owner:** @acme-bank-demo/ledger (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 6: "/services/ledger/" -> @acme-bank-demo/ledger
- **References:** [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-028 · P2 · MD5

- **Where:** `services/payments/app.py:28` · rule `py.hashlib` · confidence high
- **Line:** `return hashlib.md5(data).hexdigest()`
- **Why:** MD5 in use. MD5 has practical collision attacks on ordinary computers.
- **Fix:** SHA-256 or SHA-3
- **Score 70:** Breakable with today's computers (+70)
- **Effort:** M, 1–3 days (rule-based: Replace the weak primitive in code; migrate stored data or hashes if any)
- **Owner:** @acme-bank-demo/payments (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 5: "/services/payments/" -> @acme-bank-demo/payments
- **References:** [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-029 · P2 · SHA-1

- **Where:** `web/src/auth.ts:19` · rule `js.hash` · confidence high
- **Line:** `return createHash("sha1").update(body).digest("hex");`
- **Why:** SHA-1 in use. SHA-1 has practical collision attacks on ordinary computers.
- **Fix:** SHA-256 or SHA-3
- **Score 70:** Breakable with today's computers (+70)
- **Effort:** M, 1–3 days (rule-based: Replace the weak primitive in code; migrate stored data or hashes if any)
- **Owner:** @acme-bank-demo/web (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 7: "/web/" -> @acme-bank-demo/web
- **References:** [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-030 · P2 · 3DES in harbor-file-exchange-2018.pdf §3.1

- **Where:** `contracts/harbor-file-exchange-2018.pdf:6` · rule `contract.algorithm-mandate` · confidence high
- **Line:** `3.1 Files shall be encrypted using Triple DES (3DES) in CBC mode with PGP keys of at least 1024 bits.`
- **Why:** Clause 3.1 requires 3DES (with Harbor File Exchange LLC (fictional)), so changing it needs the other party. 3DES is weak on ordinary computers (small key or block size, or known biases).
- **Fix:** AES-256-GCM
- **Score 70:** Breakable with today's computers (+70)
- **Effort:** S, 0.5–2 days (rule-based: Legal and vendor management, per clause: amend it, or renegotiate at renewal (several clauses usually go in one amendment); the engineering change follows)
- **Owner:** Casey Morgan (metadata, medium confidence)
  - metadata: contracts/harbor-file-exchange-2018.pdf clause 8.1: notices to our side, "Attention: Casey Morgan, IT Operations"
  - metadata: contracts/harbor-file-exchange-2018.pdf document properties: author "Harbor File Exchange (fictional)" (looks like the other party)
- **References:** [NIST CMVP, FIPS 140-3 transition](https://csrc.nist.gov/projects/cryptographic-module-validation-program), [FIPS 186-4 (withdrawn)](https://csrc.nist.gov/pubs/fips/186-4/final), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-031 · P2 · RSA-1024 in harbor-file-exchange-2018.pdf §3.1

- **Where:** `contracts/harbor-file-exchange-2018.pdf:6` · rule `contract.algorithm-mandate` · confidence high
- **Line:** `3.1 Files shall be encrypted using Triple DES (3DES) in CBC mode with PGP keys of at least 1024 bits.`
- **Why:** Clause 3.1 requires RSA-1024 (with Harbor File Exchange LLC (fictional)), so changing it needs the other party. RSA is broken by Shor's algorithm on a large quantum computer. RSA keys under 2048 bits are already too weak today.
- **Fix:** ML-KEM-768 for key establishment; ML-DSA-65 if the key is used for signing
- **Score 70:** Breakable with today's computers (+70)
- **Effort:** S, 0.5–2 days (rule-based: Legal and vendor management, per clause: amend it, or renegotiate at renewal (several clauses usually go in one amendment); the engineering change follows)
- **Owner:** Casey Morgan (metadata, medium confidence)
  - metadata: contracts/harbor-file-exchange-2018.pdf clause 8.1: notices to our side, "Attention: Casey Morgan, IT Operations"
  - metadata: contracts/harbor-file-exchange-2018.pdf document properties: author "Harbor File Exchange (fictional)" (looks like the other party)
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable key establishment
- **References:** [NIST IR 8547, Table 4](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [NIST CMVP, FIPS 140-3 transition](https://csrc.nist.gov/projects/cryptographic-module-validation-program), [FIPS 186-4 (withdrawn)](https://csrc.nist.gov/pubs/fips/186-4/final), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-032 · P2 · SHA-1 in harbor-file-exchange-2018.pdf §3.2

- **Where:** `contracts/harbor-file-exchange-2018.pdf:7` · rule `contract.algorithm-mandate` · confidence high
- **Line:** `3.2 File integrity shall be verified with SHA-1 checksums.`
- **Why:** Clause 3.2 requires SHA-1 (with Harbor File Exchange LLC (fictional)), so changing it needs the other party. SHA-1 has practical collision attacks on ordinary computers.
- **Fix:** SHA-256 or SHA-3
- **Score 70:** Breakable with today's computers (+70)
- **Effort:** S, 0.5–2 days (rule-based: Legal and vendor management, per clause: amend it, or renegotiate at renewal (several clauses usually go in one amendment); the engineering change follows)
- **Owner:** Casey Morgan (metadata, medium confidence)
  - metadata: contracts/harbor-file-exchange-2018.pdf clause 8.1: notices to our side, "Attention: Casey Morgan, IT Operations"
  - metadata: contracts/harbor-file-exchange-2018.pdf document properties: author "Harbor File Exchange (fictional)" (looks like the other party)
- **References:** [NIST CMVP, FIPS 140-3 transition](https://csrc.nist.gov/projects/cryptographic-module-validation-program), [FIPS 186-4 (withdrawn)](https://csrc.nist.gov/pubs/fips/186-4/final), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-033 · P2 · DH-1024 in harbor-file-exchange-2018.pdf §3.3

- **Where:** `contracts/harbor-file-exchange-2018.pdf:8` · rule `contract.algorithm-mandate` · confidence high
- **Line:** `3.3 The SFTP server shall support the diffie-hellman-group1-sha1 key exchange for compatibility with the Partner's systems.`
- **Why:** Clause 3.3 requires DH-1024 (with Harbor File Exchange LLC (fictional)), so changing it needs the other party. Diffie-Hellman is broken by Shor's algorithm on a large quantum computer. Diffie-Hellman groups under 2048 bits are already too weak today.
- **Fix:** ML-KEM-768, or a hybrid such as X25519MLKEM768 during the transition
- **Score 70:** Breakable with today's computers (+70)
- **Effort:** S, 0.5–2 days (rule-based: Legal and vendor management, per clause: amend it, or renegotiate at renewal (several clauses usually go in one amendment); the engineering change follows)
- **Owner:** Casey Morgan (metadata, medium confidence)
  - metadata: contracts/harbor-file-exchange-2018.pdf clause 8.1: notices to our side, "Attention: Casey Morgan, IT Operations"
  - metadata: contracts/harbor-file-exchange-2018.pdf document properties: author "Harbor File Exchange (fictional)" (looks like the other party)
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable key establishment
- **References:** [NIST IR 8547, Table 4](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [NIST CMVP, FIPS 140-3 transition](https://csrc.nist.gov/projects/cryptographic-module-validation-program), [FIPS 186-4 (withdrawn)](https://csrc.nist.gov/pubs/fips/186-4/final), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-034 · P2 · TLS 1.0, TLS 1.1, TLS 1.2, TLS 1.3

- **Where:** `infra/apache/ssl.conf:3` · rule `apache.SSLProtocol` · confidence medium
- **Line:** `SSLProtocol all -SSLv3`
- **Why:** Allows TLS 1.0, TLS 1.1, which are deprecated and weak today. This is separate from quantum risk.
- **Fix:** TLS 1.2 and 1.3 only
- **Suggested edit:** FIX-2 (under Suggested fixes, and in fixes.patch)
- **Score 68:** Breakable with today's computers (+70); Network-facing configuration (TLS, SSH or VPN) (+10); Medium detection confidence (-12)
- **Effort:** S, 0.5–1 days (rule-based: Remove the weak protocol or cipher from the configuration and test clients)
- **Owner:** @acme-bank-demo/sre (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 9: "/infra/" -> @acme-bank-demo/sre
- **References:** [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-035 · P2 · TLS

- **Where:** `infra/terraform/kms.tf:40` · rule `aws.elb.ssl_policy` · confidence medium
- **Line:** `ssl_policy = "ELBSecurityPolicy-2016-08"`
- **Why:** Load balancer policy ELBSecurityPolicy-2016-08 still allows TLS 1.0/1.1. Its key exchange is also quantum-vulnerable.
- **Fix:** An AWS TLS 1.3 policy with post-quantum hybrid key exchange, where available in your region
- **Score 68:** Breakable with today's computers (+70); Network-facing configuration (TLS, SSH or VPN) (+10); Medium detection confidence (-12)
- **Effort:** S, 1–3 days (rule-based: Change the key spec or policy, plan key rotation and data re-encryption)
- **Owner:** @acme-bank-demo/cloud (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 11: "*.tf" -> @acme-bank-demo/cloud
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable key establishment
- **References:** [NIST IR 8547, Table 4](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-036 · P2 · Certificate O=Acme Bank (demo), CN=api.acme-bank.example (RSA-2048, RSA signature (SHA-256))

- **Where:** `certs/api.acme-bank.example.pem:1` · rule `x509.certificate` · confidence high
- **Line:** `-----BEGIN CERTIFICATE-----`
- **Why:** Certificate "api.acme-bank.example" uses a RSA-2048 key, signed with RSA signature (SHA-256), valid until 2037-11-21. RSA is broken by Shor's algorithm on a large quantum computer. It stays valid after 2030, when NIST deprecates quantum-vulnerable algorithms.
- **Fix:** Reissue with an ML-DSA key when your CA supports it; plan shorter lifetimes meanwhile
- **Score 60:** Breakable by a future quantum computer (Shor's algorithm) (+40); Signature deadline 2030-12-31 is 4 years away (+10); Certificate valid until 2037-11-21, past 2030-12-31 (+10)
- **Effort:** L, 5–15 days (rule-based: Plan the move to post-quantum or hybrid certificates; depends on CA, client and HSM support)
- **Owner:** unassigned
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable signatures
- **References:** [NIST IR 8547, Table 2](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-037 · P2 · Ed25519

- **Where:** `infra/ssh/authorized_keys:2` · rule `ssh.public-key` · confidence high
- **Line:** `ssh-ed25519 AAAAC3NzaC1l… deploy@acme-bank.example`
- **Why:** Ed25519 public key (authorized login key). EdDSA is broken by Shor's algorithm on a large quantum computer.
- **Fix:** ML-DSA-65 (or SLH-DSA for long-lived roots of trust)
- **Score 60:** Breakable by a future quantum computer (Shor's algorithm) (+40); Signature deadline 2030-12-31 is 4 years away (+10); Network-facing configuration (TLS, SSH or VPN) (+10)
- **Effort:** M, 1–3 days (rule-based: Generate new keys, update keystores and every consumer)
- **Owner:** @acme-bank-demo/sre (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 9: "/infra/" -> @acme-bank-demo/sre
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable signatures
- **References:** [NIST IR 8547, Table 2](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-038 · P2 · Certificate O=Acme Bank (demo), CN=api.acme-bank.example (RSA-2048, RSA signature (SHA-256))

- **Where:** `k8s/tls-secret.yaml:9` · rule `k8s.secret.tls-cert` · confidence high
- **Line:** `tls.crt: «base64 certificate»`
- **Why:** Certificate "api.acme-bank.example" (Kubernetes Secret "api-tls") uses a RSA-2048 key, signed with RSA signature (SHA-256), valid until 2037-11-21. RSA is broken by Shor's algorithm on a large quantum computer. It stays valid after 2030, when NIST deprecates quantum-vulnerable algorithms.
- **Fix:** Reissue with an ML-DSA key when your CA supports it; plan shorter lifetimes meanwhile
- **Score 60:** Breakable by a future quantum computer (Shor's algorithm) (+40); Signature deadline 2030-12-31 is 4 years away (+10); Certificate valid until 2037-11-21, past 2030-12-31 (+10)
- **Effort:** L, 5–15 days (rule-based: Plan the move to post-quantum or hybrid certificates; depends on CA, client and HSM support)
- **Owner:** @acme-bank-demo/sre (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 12: "/k8s/" -> @acme-bank-demo/sre
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable signatures
- **References:** [NIST IR 8547, Table 2](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-039 · P2 · 3DES

- **Where:** `reporting/Crypto.cs:12` · rule `cs.cipher` · confidence medium
- **Line:** `public static SymmetricAlgorithm ArchiveCipher() => TripleDES.Create();`
- **Why:** 3DES in use. 3DES is weak on ordinary computers (small key or block size, or known biases).
- **Fix:** AES-256-GCM
- **Score 59:** Breakable with today's computers (+70); Medium detection confidence (-11)
- **Effort:** M, 1–3 days (rule-based: Replace the weak primitive in code; migrate stored data or hashes if any)
- **Owner:** unassigned
- **References:** [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-040 · P2 · TLS

- **Where:** `infra/apache/ssl.conf:4` · rule `apache.SSLCipherSuite` · confidence high
- **Line:** `SSLCipherSuite HIGH:!aNULL:!MD5`
- **Why:** TLS 1.2 cipher list (1 entry). Its key exchange (ECDHE, DHE or RSA) is broken by Shor's algorithm; TLS 1.2 has no post-quantum option.
- **Fix:** Prefer TLS 1.3 with a hybrid ML-KEM group; drop weak suites
- **Score 58:** Breakable by a future quantum computer (Shor's algorithm) (+40); Harvest now, decrypt later: traffic recorded today can be decrypted once a quantum computer exists; data stays sensitive ~10 years (assumption) (+8); Network-facing configuration (TLS, SSH or VPN) (+10)
- **Effort:** S, 1–3 days (rule-based: Enable hybrid post-quantum key exchange where server, library and clients support it; test compatibility)
- **Owner:** @acme-bank-demo/sre (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 9: "/infra/" -> @acme-bank-demo/sre
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable key establishment
- **References:** [NIST IR 8547, Table 4](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-041 · P2 · TLS

- **Where:** `infra/nginx/nginx.conf:8` · rule `nginx.ssl_ecdh_curve` · confidence high
- **Line:** `ssl_ecdh_curve X25519:prime256v1;`
- **Why:** TLS key exchange uses only classical groups (X25519, prime256v1), which Shor's algorithm breaks. Recorded sessions could be decrypted later.
- **Fix:** Put X25519MLKEM768 first in the groups list (needs OpenSSL 3.5+ or BoringSSL)
- **Suggested edit:** FIX-5 (under Suggested fixes, and in fixes.patch)
- **Score 58:** Breakable by a future quantum computer (Shor's algorithm) (+40); Harvest now, decrypt later: traffic recorded today can be decrypted once a quantum computer exists; data stays sensitive ~10 years (assumption) (+8); Network-facing configuration (TLS, SSH or VPN) (+10)
- **Effort:** S, 1–3 days (rule-based: Enable hybrid post-quantum key exchange where server, library and clients support it; test compatibility)
- **Owner:** @acme-bank-demo/sre (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 9: "/infra/" -> @acme-bank-demo/sre
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable key establishment
- **References:** [NIST IR 8547, Table 4](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-042 · P2 · RSA-2048

- **Where:** `infra/ssh/authorized_keys:1` · rule `ssh.public-key` · confidence high
- **Line:** `ssh-rsa AAAAB3NzaC1y… ops@acme-bank.example`
- **Why:** RSA-2048 public key (authorized login key). RSA is broken by Shor's algorithm on a large quantum computer.
- **Fix:** ML-KEM-768 for key establishment; ML-DSA-65 if the key is used for signing
- **Score 58:** Breakable by a future quantum computer (Shor's algorithm) (+40); Harvest now, decrypt later: traffic recorded today can be decrypted once a quantum computer exists; data stays sensitive ~10 years (assumption) (+8); Network-facing configuration (TLS, SSH or VPN) (+10)
- **Effort:** M, 1–3 days (rule-based: Generate new keys, update keystores and every consumer)
- **Owner:** @acme-bank-demo/sre (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 9: "/infra/" -> @acme-bank-demo/sre
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable key establishment
- **References:** [NIST IR 8547, Table 4](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-043 · P2 · IKE

- **Where:** `infra/vpn/ipsec.conf:4` · rule `ipsec.esp` · confidence high
- **Line:** `esp=aes128gcm16-ecp256`
- **Why:** IPsec/IKE key exchange uses only classical groups (ecp256), which Shor's algorithm breaks. Recorded sessions could be decrypted later.
- **Fix:** Add an ML-KEM additional key exchange (RFC 9370), e.g. ke1_mlkem768 in strongSwan 6
- **Score 58:** Breakable by a future quantum computer (Shor's algorithm) (+40); Harvest now, decrypt later: traffic recorded today can be decrypted once a quantum computer exists; data stays sensitive ~10 years (assumption) (+8); Network-facing configuration (TLS, SSH or VPN) (+10)
- **Effort:** S, 1–3 days (rule-based: Enable hybrid post-quantum key exchange where server, library and clients support it; test compatibility)
- **Owner:** @acme-bank-demo/network (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 10: "/infra/vpn/" -> @acme-bank-demo/network
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable key establishment
- **References:** [NIST IR 8547, Table 4](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-044 · P2 · X25519

- **Where:** `infra/vpn/wg0.conf:2` · rule `wireguard.handshake` · confidence high
- **Line:** `[Interface]`
- **Why:** WireGuard handshake uses X25519, which Shor's algorithm breaks. Recorded tunnels could be decrypted later.
- **Fix:** Add a PresharedKey per peer (distributed out of band) for post-quantum protection
- **Score 58:** Breakable by a future quantum computer (Shor's algorithm) (+40); Harvest now, decrypt later: traffic recorded today can be decrypted once a quantum computer exists; data stays sensitive ~10 years (assumption) (+8); Network-facing configuration (TLS, SSH or VPN) (+10)
- **Effort:** S, 1–3 days (rule-based: Enable hybrid post-quantum key exchange where server, library and clients support it; test compatibility)
- **Owner:** @acme-bank-demo/network (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 10: "/infra/vpn/" -> @acme-bank-demo/network
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable key establishment
- **References:** [NIST IR 8547, Table 4](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-045 · P3 · Ed25519

- **Where:** `infra/ssh/sshd_config:3` · rule `ssh.HostKey` · confidence medium
- **Line:** `HostKey /etc/ssh/ssh_host_ed25519_key`
- **Why:** SSH host key (ssh_host_ed25519_key). EdDSA is broken by Shor's algorithm on a large quantum computer.
- **Fix:** ML-DSA-65 (or SLH-DSA for long-lived roots of trust)
- **Score 51:** Breakable by a future quantum computer (Shor's algorithm) (+40); Signature deadline 2030-12-31 is 4 years away (+10); Network-facing configuration (TLS, SSH or VPN) (+10); Medium detection confidence (-9)
- **Effort:** S, 1–3 days (rule-based: Enable hybrid post-quantum key exchange where server, library and clients support it; test compatibility)
- **Owner:** @acme-bank-demo/sre (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 9: "/infra/" -> @acme-bank-demo/sre
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable signatures
- **References:** [NIST IR 8547, Table 2](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-046 · P3 · Certificate O=Acme Bank (demo), CN=mobile.acme-bank.example (EC key P-256, ECDSA (SHA-256))

- **Where:** `certs/mobile-ec.crt:1` · rule `x509.certificate` · confidence high
- **Line:** `-----BEGIN CERTIFICATE-----`
- **Why:** Certificate "mobile.acme-bank.example" uses a EC key P-256 key, signed with ECDSA (SHA-256), valid until 2028-01-10. Elliptic-curve cryptography is broken by Shor's algorithm on a large quantum computer. ECDSA is broken by Shor's algorithm on a large quantum computer.
- **Fix:** Reissue with an ML-DSA key when your CA supports it; plan shorter lifetimes meanwhile
- **Score 50:** Breakable by a future quantum computer (Shor's algorithm) (+40); Signature deadline 2030-12-31 is 4 years away (+10)
- **Effort:** L, 5–15 days (rule-based: Plan the move to post-quantum or hybrid certificates; depends on CA, client and HSM support)
- **Owner:** unassigned
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable signatures
- **References:** [NIST IR 8547, Table 2](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-047 · P3 · Certificate O=Acme Bank (demo), CN=mobile.acme-bank.example (EC key P-256, ECDSA (SHA-256))

- **Where:** `certs/mobile-ec.der:1` · rule `x509.certificate` · confidence high
- **Line:** `(DER certificate)`
- **Why:** Certificate "mobile.acme-bank.example" uses a EC key P-256 key, signed with ECDSA (SHA-256), valid until 2028-01-10. Elliptic-curve cryptography is broken by Shor's algorithm on a large quantum computer. ECDSA is broken by Shor's algorithm on a large quantum computer.
- **Fix:** Reissue with an ML-DSA key when your CA supports it; plan shorter lifetimes meanwhile
- **Score 50:** Breakable by a future quantum computer (Shor's algorithm) (+40); Signature deadline 2030-12-31 is 4 years away (+10)
- **Effort:** L, 5–15 days (rule-based: Plan the move to post-quantum or hybrid certificates; depends on CA, client and HSM support)
- **Owner:** unassigned
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable signatures
- **References:** [NIST IR 8547, Table 2](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-048 · P3 · ECDSA P-256

- **Where:** `gateway/main.go:18` · rule `go.ecdsa.keygen` · confidence high
- **Line:** `e, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)`
- **Why:** ECDSA P-256 in use. ECDSA is broken by Shor's algorithm on a large quantum computer.
- **Fix:** ML-DSA-65 (or SLH-DSA for long-lived roots of trust)
- **Score 50:** Breakable by a future quantum computer (Shor's algorithm) (+40); Signature deadline 2030-12-31 is 4 years away (+10)
- **Effort:** M, 3–8 days (rule-based: Change the algorithm in code and tests, keep interoperability, migrate stored keys or signatures)
- **Owner:** @acme-bank-demo/api-gateway (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 8: "/gateway/" -> @acme-bank-demo/api-gateway
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable signatures
- **References:** [NIST IR 8547, Table 2](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-049 · P3 · ECDSA P-256

- **Where:** `infra/terraform/kms.tf:33` · rule `gcp.kms.algorithm` · confidence high
- **Line:** `algorithm = "EC_SIGN_P256_SHA256"`
- **Why:** Google Cloud KMS key (EC_SIGN_P256_SHA256). ECDSA is broken by Shor's algorithm on a large quantum computer.
- **Fix:** ML-DSA-65 (or SLH-DSA for long-lived roots of trust)
- **Score 50:** Breakable by a future quantum computer (Shor's algorithm) (+40); Signature deadline 2030-12-31 is 4 years away (+10)
- **Effort:** S, 1–3 days (rule-based: Change the key spec or policy, plan key rotation and data re-encryption)
- **Owner:** @acme-bank-demo/cloud (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 11: "*.tf" -> @acme-bank-demo/cloud
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable signatures
- **References:** [NIST IR 8547, Table 2](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-050 · P3 · ECDSA P-256

- **Where:** `k8s/certificate.yaml:9` · rule `k8s.cert-manager.privateKey` · confidence high
- **Line:** `algorithm: ECDSA`
- **Why:** cert-manager Certificate "payments-api" issues ECDSA P-256 keys. ECDSA is broken by Shor's algorithm on a large quantum computer.
- **Fix:** ML-DSA-65 (or SLH-DSA for long-lived roots of trust)
- **Score 50:** Breakable by a future quantum computer (Shor's algorithm) (+40); Signature deadline 2030-12-31 is 4 years away (+10)
- **Effort:** S, 0.5–2 days (rule-based: Update the manifest or cert-manager issuer and redeploy)
- **Owner:** @acme-bank-demo/sre (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 12: "/k8s/" -> @acme-bank-demo/sre
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable signatures
- **References:** [NIST IR 8547, Table 2](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-051 · P3 · ECDSA P-384

- **Where:** `reporting/Crypto.cs:10` · rule `cs.ecdsa` · confidence high
- **Line:** `public static ECDsa ExportKey() => ECDsa.Create(ECCurve.NamedCurves.nistP384);`
- **Why:** ECDSA P-384 in use. ECDSA is broken by Shor's algorithm on a large quantum computer.
- **Fix:** ML-DSA-65 (or SLH-DSA for long-lived roots of trust)
- **Score 50:** Breakable by a future quantum computer (Shor's algorithm) (+40); Signature deadline 2030-12-31 is 4 years away (+10)
- **Effort:** M, 3–8 days (rule-based: Change the algorithm in code and tests, keep interoperability, migrate stored keys or signatures)
- **Owner:** unassigned
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable signatures
- **References:** [NIST IR 8547, Table 2](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-052 · P3 · Certificate O=Acme Bank (demo), CN=mobile.acme-bank.example (EC key P-256, ECDSA (SHA-256))

- **Where:** `services/ledger/src/main/resources/truststore.jks:1` · rule `x509.keystore.certificate` · confidence high
- **Line:** `keystore entry "mobile-ec"`
- **Why:** Certificate "mobile.acme-bank.example" (keystore alias "mobile-ec") uses a EC key P-256 key, signed with ECDSA (SHA-256), valid until 2028-01-10. Elliptic-curve cryptography is broken by Shor's algorithm on a large quantum computer. ECDSA is broken by Shor's algorithm on a large quantum computer.
- **Fix:** Reissue with an ML-DSA key when your CA supports it; plan shorter lifetimes meanwhile
- **Score 50:** Breakable by a future quantum computer (Shor's algorithm) (+40); Signature deadline 2030-12-31 is 4 years away (+10)
- **Effort:** L, 5–15 days (rule-based: Plan the move to post-quantum or hybrid certificates; depends on CA, client and HSM support)
- **Owner:** @acme-bank-demo/ledger (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 6: "/services/ledger/" -> @acme-bank-demo/ledger
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable signatures
- **References:** [NIST IR 8547, Table 2](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-053 · P3 · ECDSA (SHA-256)

- **Where:** `services/payments/app.py:24` · rule `py.ecdsa` · confidence high
- **Line:** `return key.sign(data, ec.ECDSA(hashes.SHA256()))`
- **Why:** ECDSA (SHA-256) in use. ECDSA is broken by Shor's algorithm on a large quantum computer.
- **Fix:** ML-DSA-65 (or SLH-DSA for long-lived roots of trust)
- **Score 50:** Breakable by a future quantum computer (Shor's algorithm) (+40); Signature deadline 2030-12-31 is 4 years away (+10)
- **Effort:** M, 3–8 days (rule-based: Change the algorithm in code and tests, keep interoperability, migrate stored keys or signatures)
- **Owner:** @acme-bank-demo/payments (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 5: "/services/payments/" -> @acme-bank-demo/payments
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable signatures
- **References:** [NIST IR 8547, Table 2](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-054 · P3 · RSA signature (SHA-256)

- **Where:** `services/payments/app.py:45` · rule `jwt.algorithm` · confidence high
- **Line:** `return jwt.encode(claims, private_key, algorithm="RS256")`
- **Why:** RSA signature (SHA-256) in use. RSA is broken by Shor's algorithm on a large quantum computer.
- **Fix:** ML-DSA-65 (or SLH-DSA for long-lived roots of trust)
- **Score 50:** Breakable by a future quantum computer (Shor's algorithm) (+40); Signature deadline 2030-12-31 is 4 years away (+10)
- **Effort:** M, 3–8 days (rule-based: Change the algorithm in code and tests, keep interoperability, migrate stored keys or signatures)
- **Owner:** @acme-bank-demo/payments (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 5: "/services/payments/" -> @acme-bank-demo/payments
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable signatures
- **References:** [NIST IR 8547, Table 2](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-055 · P3 · RSA signature (SHA-256)

- **Where:** `web/src/auth.ts:15` · rule `js.sign` · confidence high
- **Line:** `return createSign("RSA-SHA256").update(body).sign(key, "base64");`
- **Why:** RSA signature (SHA-256) in use. RSA is broken by Shor's algorithm on a large quantum computer.
- **Fix:** ML-DSA-65 (or SLH-DSA for long-lived roots of trust)
- **Score 50:** Breakable by a future quantum computer (Shor's algorithm) (+40); Signature deadline 2030-12-31 is 4 years away (+10)
- **Effort:** M, 3–8 days (rule-based: Change the algorithm in code and tests, keep interoperability, migrate stored keys or signatures)
- **Owner:** @acme-bank-demo/web (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 7: "/web/" -> @acme-bank-demo/web
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable signatures
- **References:** [NIST IR 8547, Table 2](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-056 · P3 · ECDSA P-256

- **Where:** `web/src/auth.ts:27` · rule `js.webcrypto` · confidence high
- **Line:** `return webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);`
- **Why:** ECDSA P-256 in use. ECDSA is broken by Shor's algorithm on a large quantum computer.
- **Fix:** ML-DSA-65 (or SLH-DSA for long-lived roots of trust)
- **Score 50:** Breakable by a future quantum computer (Shor's algorithm) (+40); Signature deadline 2030-12-31 is 4 years away (+10)
- **Effort:** M, 3–8 days (rule-based: Change the algorithm in code and tests, keep interoperability, migrate stored keys or signatures)
- **Owner:** @acme-bank-demo/web (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 7: "/web/" -> @acme-bank-demo/web
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable signatures
- **References:** [NIST IR 8547, Table 2](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-057 · P3 · ECDSA P-256 (SHA-256)

- **Where:** `web/src/auth.ts:31` · rule `jwt.algorithm` · confidence high
- **Line:** `return jwt.sign(claims, key, { algorithm: "ES256" });`
- **Why:** ECDSA P-256 (SHA-256) in use. ECDSA is broken by Shor's algorithm on a large quantum computer.
- **Fix:** ML-DSA-65 (or SLH-DSA for long-lived roots of trust)
- **Score 50:** Breakable by a future quantum computer (Shor's algorithm) (+40); Signature deadline 2030-12-31 is 4 years away (+10)
- **Effort:** M, 3–8 days (rule-based: Change the algorithm in code and tests, keep interoperability, migrate stored keys or signatures)
- **Owner:** @acme-bank-demo/web (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 7: "/web/" -> @acme-bank-demo/web
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable signatures
- **References:** [NIST IR 8547, Table 2](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-058 · P3 · RSA-2048 signature (SHA-256) in bluefin-payments-msa.docx §5.1

- **Where:** `contracts/bluefin-payments-msa.docx:8` · rule `contract.algorithm-mandate` · confidence high
- **Line:** `5.1 Settlement Files exchanged under this Agreement shall be signed using RSA-2048 with SHA-256 and verified by the receiving party before processing.`
- **Why:** Clause 5.1 requires RSA-2048 signature (SHA-256) (with Bluefin Payments Ltd. (fictional)), so changing it needs the other party. RSA is broken by Shor's algorithm on a large quantum computer.
- **Fix:** ML-DSA-65 (or SLH-DSA for long-lived roots of trust)
- **Score 50:** Breakable by a future quantum computer (Shor's algorithm) (+40); Signature deadline 2030-12-31 is 4 years away (+10)
- **Effort:** S, 0.5–2 days (rule-based: Legal and vendor management, per clause: amend it, or renegotiate at renewal (several clauses usually go in one amendment); the engineering change follows)
- **Owner:** Jordan Blake (metadata, medium confidence)
  - metadata: contracts/bluefin-payments-msa.docx clause 14.1: notices to our side, "Attention: Jordan Blake, Head of Vendor Management"
  - metadata: contracts/bluefin-payments-msa.docx document properties: author "Acme Bank Legal (demo)"
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable signatures
- **References:** [NIST IR 8547, Table 2](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [NIST CMVP, FIPS 140-3 transition](https://csrc.nist.gov/projects/cryptographic-module-validation-program), [FIPS 186-4 (withdrawn)](https://csrc.nist.gov/pubs/fips/186-4/final), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-059 · P3 · ECDSA P-384 in keystone-hsm-support.docx §4.1

- **Where:** `contracts/keystone-hsm-support.docx:7` · rule `contract.algorithm-mandate` · confidence high
- **Line:** `4.1 Firmware updates shall be signed with ECDSA P-384 in accordance with FIPS 186-4.`
- **Why:** Clause 4.1 requires ECDSA P-384 (with Keystone HSM Systems Inc. (fictional)), so changing it needs the other party. ECDSA is broken by Shor's algorithm on a large quantum computer.
- **Fix:** ML-DSA-65 (or SLH-DSA for long-lived roots of trust)
- **Score 50:** Breakable by a future quantum computer (Shor's algorithm) (+40); Signature deadline 2030-12-31 is 4 years away (+10)
- **Effort:** S, 0.5–2 days (rule-based: Legal and vendor management, per clause: amend it, or renegotiate at renewal (several clauses usually go in one amendment); the engineering change follows)
- **Owner:** Riley Chen (metadata, medium confidence)
  - metadata: contracts/keystone-hsm-support.docx clause 11.1: notices to our side, "Attention: Riley Chen, Head of Cryptographic Services"
  - metadata: contracts/keystone-hsm-support.docx document properties: author "Acme Bank Procurement (demo)"
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable signatures
- **References:** [NIST IR 8547, Table 2](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [NIST CMVP, FIPS 140-3 transition](https://csrc.nist.gov/projects/cryptographic-module-validation-program), [FIPS 186-4 (withdrawn)](https://csrc.nist.gov/pubs/fips/186-4/final), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-060 · P3 · RSA

- **Where:** `infra/ssh/sshd_config:2` · rule `ssh.HostKey` · confidence medium
- **Line:** `HostKey /etc/ssh/ssh_host_rsa_key`
- **Why:** SSH host key (ssh_host_rsa_key). RSA is broken by Shor's algorithm on a large quantum computer.
- **Fix:** ML-KEM-768 for key establishment; ML-DSA-65 if the key is used for signing
- **Score 49:** Breakable by a future quantum computer (Shor's algorithm) (+40); Harvest now, decrypt later: traffic recorded today can be decrypted once a quantum computer exists; data stays sensitive ~10 years (assumption) (+8); Network-facing configuration (TLS, SSH or VPN) (+10); Medium detection confidence (-9)
- **Effort:** S, 1–3 days (rule-based: Enable hybrid post-quantum key exchange where server, library and clients support it; test compatibility)
- **Owner:** @acme-bank-demo/sre (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 9: "/infra/" -> @acme-bank-demo/sre
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable key establishment
- **References:** [NIST IR 8547, Table 4](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-061 · P3 · RSA-3072

- **Where:** `gateway/main.go:17` · rule `go.rsa.keygen` · confidence high
- **Line:** `r, _ := rsa.GenerateKey(rand.Reader, 3072)`
- **Why:** RSA-3072 in use. RSA is broken by Shor's algorithm on a large quantum computer.
- **Fix:** ML-KEM-768 for key establishment; ML-DSA-65 if the key is used for signing
- **Score 48:** Breakable by a future quantum computer (Shor's algorithm) (+40); Harvest now, decrypt later: traffic recorded today can be decrypted once a quantum computer exists; data stays sensitive ~10 years (assumption) (+8)
- **Effort:** M, 3–8 days (rule-based: Change the algorithm in code and tests, keep interoperability, migrate stored keys or signatures)
- **Owner:** @acme-bank-demo/api-gateway (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 8: "/gateway/" -> @acme-bank-demo/api-gateway
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable key establishment
- **References:** [NIST IR 8547, Table 4](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-062 · P3 · EC key P-384

- **Where:** `infra/cloudformation/kms.yaml:6` · rule `kms.key_spec` · confidence high
- **Line:** `KeySpec: ECC_NIST_P384`
- **Why:** Cloud KMS key (ECC_NIST_P384). Elliptic-curve cryptography is broken by Shor's algorithm on a large quantum computer.
- **Fix:** ML-KEM-768 for key establishment; ML-DSA-65 if the key is used for signing
- **Score 48:** Breakable by a future quantum computer (Shor's algorithm) (+40); Harvest now, decrypt later: traffic recorded today can be decrypted once a quantum computer exists; data stays sensitive ~10 years (assumption) (+8)
- **Effort:** S, 1–3 days (rule-based: Change the key spec or policy, plan key rotation and data re-encryption)
- **Owner:** @acme-bank-demo/sre (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 9: "/infra/" -> @acme-bank-demo/sre
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable key establishment
- **References:** [NIST IR 8547, Table 4](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-063 · P3 · RSA-2048

- **Where:** `infra/cloudformation/kms.yaml:12` · rule `acm.key_algorithm` · confidence high
- **Line:** `KeyAlgorithm: RSA_2048`
- **Why:** Managed certificate key (RSA_2048). RSA is broken by Shor's algorithm on a large quantum computer.
- **Fix:** ML-KEM-768 for key establishment; ML-DSA-65 if the key is used for signing
- **Score 48:** Breakable by a future quantum computer (Shor's algorithm) (+40); Harvest now, decrypt later: traffic recorded today can be decrypted once a quantum computer exists; data stays sensitive ~10 years (assumption) (+8)
- **Effort:** S, 1–3 days (rule-based: Change the key spec or policy, plan key rotation and data re-encryption)
- **Owner:** @acme-bank-demo/sre (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 9: "/infra/" -> @acme-bank-demo/sre
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable key establishment
- **References:** [NIST IR 8547, Table 4](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-064 · P3 · RSA-2048

- **Where:** `infra/terraform/kms.tf:4` · rule `kms.key_spec` · confidence high
- **Line:** `customer_master_key_spec = "RSA_2048"`
- **Why:** Cloud KMS key (RSA_2048). RSA is broken by Shor's algorithm on a large quantum computer.
- **Fix:** ML-KEM-768 for key establishment; ML-DSA-65 if the key is used for signing
- **Score 48:** Breakable by a future quantum computer (Shor's algorithm) (+40); Harvest now, decrypt later: traffic recorded today can be decrypted once a quantum computer exists; data stays sensitive ~10 years (assumption) (+8)
- **Effort:** S, 1–3 days (rule-based: Change the key spec or policy, plan key rotation and data re-encryption)
- **Owner:** @acme-bank-demo/cloud (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 11: "*.tf" -> @acme-bank-demo/cloud
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable key establishment
- **References:** [NIST IR 8547, Table 4](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-065 · P3 · RSA-4096

- **Where:** `infra/terraform/kms.tf:19` · rule `tf.tls_private_key` · confidence high
- **Line:** `algorithm = "RSA"`
- **Why:** Terraform generates this private key, and stores it unencrypted in the Terraform state file. RSA is broken by Shor's algorithm on a large quantum computer.
- **Fix:** ML-KEM-768 for key establishment; ML-DSA-65 if the key is used for signing
- **Score 48:** Breakable by a future quantum computer (Shor's algorithm) (+40); Harvest now, decrypt later: traffic recorded today can be decrypted once a quantum computer exists; data stays sensitive ~10 years (assumption) (+8)
- **Effort:** S, 1–3 days (rule-based: Change the key spec or policy, plan key rotation and data re-encryption)
- **Owner:** @acme-bank-demo/cloud (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 11: "*.tf" -> @acme-bank-demo/cloud
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable key establishment
- **References:** [NIST IR 8547, Table 4](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-066 · P3 · EC key P-256

- **Where:** `infra/terraform/kms.tf:25` · rule `azure.key_vault_key` · confidence high
- **Line:** `key_type = "EC"`
- **Why:** Azure Key Vault key (EC). Elliptic-curve cryptography is broken by Shor's algorithm on a large quantum computer.
- **Fix:** ML-KEM-768 for key establishment; ML-DSA-65 if the key is used for signing
- **Score 48:** Breakable by a future quantum computer (Shor's algorithm) (+40); Harvest now, decrypt later: traffic recorded today can be decrypted once a quantum computer exists; data stays sensitive ~10 years (assumption) (+8)
- **Effort:** S, 1–3 days (rule-based: Change the key spec or policy, plan key rotation and data re-encryption)
- **Owner:** @acme-bank-demo/cloud (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 11: "*.tf" -> @acme-bank-demo/cloud
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable key establishment
- **References:** [NIST IR 8547, Table 4](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-067 · P3 · RSA-2048

- **Where:** `reporting/Crypto.cs:9` · rule `cs.rsa` · confidence high
- **Line:** `public static RSA SigningKey() => RSA.Create(2048);`
- **Why:** RSA-2048 in use. RSA is broken by Shor's algorithm on a large quantum computer.
- **Fix:** ML-KEM-768 for key establishment; ML-DSA-65 if the key is used for signing
- **Score 48:** Breakable by a future quantum computer (Shor's algorithm) (+40); Harvest now, decrypt later: traffic recorded today can be decrypted once a quantum computer exists; data stays sensitive ~10 years (assumption) (+8)
- **Effort:** M, 3–8 days (rule-based: Change the algorithm in code and tests, keep interoperability, migrate stored keys or signatures)
- **Owner:** unassigned
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable key establishment
- **References:** [NIST IR 8547, Table 4](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-068 · P3 · EC key P-384

- **Where:** `services/ledger/src/main/java/com/acme/ledger/Signer.java:21` · rule `java.kpg` · confidence high
- **Line:** `KeyPairGenerator kpg = KeyPairGenerator.getInstance("EC");`
- **Why:** EC key P-384 in use. Elliptic-curve cryptography is broken by Shor's algorithm on a large quantum computer.
- **Fix:** ML-KEM-768 for key establishment; ML-DSA-65 if the key is used for signing
- **Score 48:** Breakable by a future quantum computer (Shor's algorithm) (+40); Harvest now, decrypt later: traffic recorded today can be decrypted once a quantum computer exists; data stays sensitive ~10 years (assumption) (+8)
- **Effort:** M, 3–8 days (rule-based: Change the algorithm in code and tests, keep interoperability, migrate stored keys or signatures)
- **Owner:** @acme-bank-demo/ledger (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 6: "/services/ledger/" -> @acme-bank-demo/ledger
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable key establishment
- **References:** [NIST IR 8547, Table 4](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-069 · P3 · ECDH

- **Where:** `services/ledger/src/main/java/com/acme/ledger/Signer.java:42` · rule `java.keyagreement` · confidence high
- **Line:** `return KeyAgreement.getInstance("ECDH");`
- **Why:** ECDH in use. ECDH is broken by Shor's algorithm on a large quantum computer.
- **Fix:** ML-KEM-768, or a hybrid such as X25519MLKEM768 during the transition
- **Score 48:** Breakable by a future quantum computer (Shor's algorithm) (+40); Harvest now, decrypt later: traffic recorded today can be decrypted once a quantum computer exists; data stays sensitive ~10 years (assumption) (+8)
- **Effort:** M, 3–8 days (rule-based: Change the algorithm in code and tests, keep interoperability, migrate stored keys or signatures)
- **Owner:** @acme-bank-demo/ledger (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 6: "/services/ledger/" -> @acme-bank-demo/ledger
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable key establishment
- **References:** [NIST IR 8547, Table 4](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-070 · P3 · RSA-2048

- **Where:** `services/payments/app.py:16` · rule `py.rsa.keygen` · confidence high
- **Line:** `return rsa.generate_private_key(public_exponent=65537, key_size=2048)`
- **Why:** RSA-2048 in use. RSA is broken by Shor's algorithm on a large quantum computer.
- **Fix:** ML-KEM-768 for key establishment; ML-DSA-65 if the key is used for signing
- **Score 48:** Breakable by a future quantum computer (Shor's algorithm) (+40); Harvest now, decrypt later: traffic recorded today can be decrypted once a quantum computer exists; data stays sensitive ~10 years (assumption) (+8)
- **Effort:** M, 3–8 days (rule-based: Change the algorithm in code and tests, keep interoperability, migrate stored keys or signatures)
- **Owner:** @acme-bank-demo/payments (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 5: "/services/payments/" -> @acme-bank-demo/payments
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable key establishment
- **References:** [NIST IR 8547, Table 4](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-071 · P3 · EC key P-256

- **Where:** `services/payments/app.py:20` · rule `py.ec.keygen` · confidence high
- **Line:** `return ec.generate_private_key(ec.SECP256R1())`
- **Why:** EC key P-256 in use. Elliptic-curve cryptography is broken by Shor's algorithm on a large quantum computer.
- **Fix:** ML-KEM-768 for key establishment; ML-DSA-65 if the key is used for signing
- **Score 48:** Breakable by a future quantum computer (Shor's algorithm) (+40); Harvest now, decrypt later: traffic recorded today can be decrypted once a quantum computer exists; data stays sensitive ~10 years (assumption) (+8)
- **Effort:** M, 3–8 days (rule-based: Change the algorithm in code and tests, keep interoperability, migrate stored keys or signatures)
- **Owner:** @acme-bank-demo/payments (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 5: "/services/payments/" -> @acme-bank-demo/payments
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable key establishment
- **References:** [NIST IR 8547, Table 4](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-072 · P3 · RSA-2048

- **Where:** `web/src/auth.ts:9` · rule `js.keygen` · confidence high
- **Line:** `return generateKeyPairSync("rsa", {`
- **Why:** RSA-2048 in use. RSA is broken by Shor's algorithm on a large quantum computer.
- **Fix:** ML-KEM-768 for key establishment; ML-DSA-65 if the key is used for signing
- **Score 48:** Breakable by a future quantum computer (Shor's algorithm) (+40); Harvest now, decrypt later: traffic recorded today can be decrypted once a quantum computer exists; data stays sensitive ~10 years (assumption) (+8)
- **Effort:** M, 3–8 days (rule-based: Change the algorithm in code and tests, keep interoperability, migrate stored keys or signatures)
- **Owner:** @acme-bank-demo/web (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 7: "/web/" -> @acme-bank-demo/web
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable key establishment
- **References:** [NIST IR 8547, Table 4](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-073 · P3 · ECDH in bluefin-payments-msa.docx §5.2

- **Where:** `contracts/bluefin-payments-msa.docx:9` · rule `contract.algorithm-mandate` · confidence high
- **Line:** `5.2 All connections to the Provider API must use TLS 1.2 or higher with ECDHE key exchange.`
- **Why:** Clause 5.2 requires ECDH (with Bluefin Payments Ltd. (fictional)), so changing it needs the other party. ECDH is broken by Shor's algorithm on a large quantum computer.
- **Fix:** ML-KEM-768, or a hybrid such as X25519MLKEM768 during the transition
- **Score 48:** Breakable by a future quantum computer (Shor's algorithm) (+40); Harvest now, decrypt later: traffic recorded today can be decrypted once a quantum computer exists; data stays sensitive ~10 years (assumption) (+8)
- **Effort:** S, 0.5–2 days (rule-based: Legal and vendor management, per clause: amend it, or renegotiate at renewal (several clauses usually go in one amendment); the engineering change follows)
- **Owner:** Jordan Blake (metadata, medium confidence)
  - metadata: contracts/bluefin-payments-msa.docx clause 14.1: notices to our side, "Attention: Jordan Blake, Head of Vendor Management"
  - metadata: contracts/bluefin-payments-msa.docx document properties: author "Acme Bank Legal (demo)"
- **Deadline:** 2030-12-31, NIST deprecates quantum-vulnerable key establishment
- **References:** [NIST IR 8547, Table 4](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf), [NIST CMVP, FIPS 140-3 transition](https://csrc.nist.gov/projects/cryptographic-module-validation-program), [FIPS 186-4 (withdrawn)](https://csrc.nist.gov/pubs/fips/186-4/final), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-074 · P3 · DES

- **Where:** `gateway/main.go:4` · rule `go.import` · confidence low
- **Line:** `"crypto/des"`
- **Why:** Package imported; no direct call matched in this file. DES is weak on ordinary computers (small key or block size, or known biases).
- **Fix:** AES-256-GCM
- **Score 35:** Breakable with today's computers (+70); Low detection confidence (-35)
- **Effort:** M, 1–3 days (rule-based: Replace the weak primitive in code; migrate stored data or hashes if any)
- **Owner:** @acme-bank-demo/api-gateway (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 8: "/gateway/" -> @acme-bank-demo/api-gateway
- **References:** [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-075 · P3 · No crypto-agility clause in bluefin-payments-msa.docx §5.1

- **Where:** `contracts/bluefin-payments-msa.docx:8` · rule `contract.no-crypto-agility` · confidence high
- **Line:** `5.1 Settlement Files exchanged under this Agreement shall be signed using RSA-2048 with SHA-256 and verified by the receiving party before processing.`
- **Why:** This contract requires quantum-vulnerable or weak algorithms and has no crypto-agility or post-quantum clause, so a migration depends on renegotiation.
- **Fix:** Add a crypto-agility clause: either party may require a move to NIST post-quantum algorithms (FIPS 203/204/205) within a set period.
- **Score 35:** Contract term that blocks or slows the post-quantum migration (+35)
- **Effort:** S, 0.5–2 days (rule-based: Legal and vendor management, per clause: amend it, or renegotiate at renewal (several clauses usually go in one amendment); the engineering change follows)
- **Owner:** Jordan Blake (metadata, medium confidence)
  - metadata: contracts/bluefin-payments-msa.docx clause 14.1: notices to our side, "Attention: Jordan Blake, Head of Vendor Management"
  - metadata: contracts/bluefin-payments-msa.docx document properties: author "Acme Bank Legal (demo)"
- **References:** [NIST CMVP, FIPS 140-3 transition](https://csrc.nist.gov/projects/cryptographic-module-validation-program), [FIPS 186-4 (withdrawn)](https://csrc.nist.gov/pubs/fips/186-4/final), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-076 · P3 · FIPS 140-2 requirement in bluefin-payments-msa.docx §5.4

- **Where:** `contracts/bluefin-payments-msa.docx:11` · rule `contract.fips-140-2` · confidence high
- **Line:** `5.4 The Provider shall store all signing keys in hardware security modules validated to FIPS 140-2 Level 3.`
- **Why:** Clause 5.4 requires FIPS 140-2 validated modules. NIST's CMVP says FIPS 140-2 modules can be used for new systems only until September 21, 2026; after that the certificates move to the Historical List and remain usable for existing systems only.
- **Fix:** Require FIPS 140-3 validated modules, with a roadmap to modules that implement FIPS 203/204/205.
- **Score 35:** Contract term that blocks or slows the post-quantum migration (+35)
- **Effort:** S, 0.5–2 days (rule-based: Legal and vendor management, per clause: amend it, or renegotiate at renewal (several clauses usually go in one amendment); the engineering change follows)
- **Owner:** Jordan Blake (metadata, medium confidence)
  - metadata: contracts/bluefin-payments-msa.docx clause 14.1: notices to our side, "Attention: Jordan Blake, Head of Vendor Management"
  - metadata: contracts/bluefin-payments-msa.docx document properties: author "Acme Bank Legal (demo)"
- **References:** [NIST CMVP, FIPS 140-3 transition](https://csrc.nist.gov/projects/cryptographic-module-validation-program), [FIPS 186-4 (withdrawn)](https://csrc.nist.gov/pubs/fips/186-4/final), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-077 · P3 · Algorithm change needs consent in bluefin-payments-msa.docx §5.5

- **Where:** `contracts/bluefin-payments-msa.docx:12` · rule `contract.change-lock` · confidence high
- **Line:** `5.5 Neither party shall modify the cryptographic algorithms, key lengths or protocols specified in this Section 5 without the prior written consent of the other party.`
- **Why:** Clause 5.5 forbids changing algorithms, key lengths or protocols without the other party's written consent, so every post-quantum change needs an amendment.
- **Fix:** Add an exception allowing either party to move to NIST-approved post-quantum or hybrid algorithms on notice.
- **Score 35:** Contract term that blocks or slows the post-quantum migration (+35)
- **Effort:** S, 0.5–2 days (rule-based: Legal and vendor management, per clause: amend it, or renegotiate at renewal (several clauses usually go in one amendment); the engineering change follows)
- **Owner:** Jordan Blake (metadata, medium confidence)
  - metadata: contracts/bluefin-payments-msa.docx clause 14.1: notices to our side, "Attention: Jordan Blake, Head of Vendor Management"
  - metadata: contracts/bluefin-payments-msa.docx document properties: author "Acme Bank Legal (demo)"
- **References:** [NIST CMVP, FIPS 140-3 transition](https://csrc.nist.gov/projects/cryptographic-module-validation-program), [FIPS 186-4 (withdrawn)](https://csrc.nist.gov/pubs/fips/186-4/final), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-078 · P3 · Long key lifetime in bluefin-payments-msa.docx §5.6

- **Where:** `contracts/bluefin-payments-msa.docx:13` · rule `contract.long-key-lifetime` · confidence high
- **Line:** `5.6 Signing certificates issued under this Agreement shall have a validity period of five (5) years.`
- **Why:** Clause 5.6 sets a 5-year lifetime for keys or certificates, while this contract requires quantum-vulnerable algorithms. Keys issued near the end of 2030 would stay in use well past NIST's 2030 deprecation date.
- **Fix:** Shorten lifetimes (for example 1 year for certificates) or allow re-keying to post-quantum algorithms at any time.
- **Score 35:** Contract term that blocks or slows the post-quantum migration (+35)
- **Effort:** S, 0.5–2 days (rule-based: Legal and vendor management, per clause: amend it, or renegotiate at renewal (several clauses usually go in one amendment); the engineering change follows)
- **Owner:** Jordan Blake (metadata, medium confidence)
  - metadata: contracts/bluefin-payments-msa.docx clause 14.1: notices to our side, "Attention: Jordan Blake, Head of Vendor Management"
  - metadata: contracts/bluefin-payments-msa.docx document properties: author "Acme Bank Legal (demo)"
- **References:** [NIST CMVP, FIPS 140-3 transition](https://csrc.nist.gov/projects/cryptographic-module-validation-program), [FIPS 186-4 (withdrawn)](https://csrc.nist.gov/pubs/fips/186-4/final), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-079 · P3 · Term runs past 2030 in bluefin-payments-msa.docx §9.1

- **Where:** `contracts/bluefin-payments-msa.docx:15` · rule `contract.term-past-2030` · confidence high
- **Line:** `9.1 This Agreement commences on the Effective Date and continues for an initial term of seven (7) years, and thereafter automatically renews for successive one (1) year periods unless either party gives notice of non-renewal.`
- **Why:** The agreement runs until 2032-01-15 and then renews automatically, past NIST's planned deprecation of quantum-vulnerable algorithms after 2030 (NIST IR 8547), while it requires RSA-2048 signature (SHA-256), ECDH.
- **Fix:** Add post-quantum migration milestones before the end of 2030, or renegotiate the security schedule at the next renewal.
- **Score 35:** Contract term that blocks or slows the post-quantum migration (+35)
- **Effort:** S, 0.5–2 days (rule-based: Legal and vendor management, per clause: amend it, or renegotiate at renewal (several clauses usually go in one amendment); the engineering change follows)
- **Owner:** Jordan Blake (metadata, medium confidence)
  - metadata: contracts/bluefin-payments-msa.docx clause 14.1: notices to our side, "Attention: Jordan Blake, Head of Vendor Management"
  - metadata: contracts/bluefin-payments-msa.docx document properties: author "Acme Bank Legal (demo)"
- **References:** [NIST CMVP, FIPS 140-3 transition](https://csrc.nist.gov/projects/cryptographic-module-validation-program), [FIPS 186-4 (withdrawn)](https://csrc.nist.gov/pubs/fips/186-4/final), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-080 · P3 · Term runs past 2030 in harbor-file-exchange-2018.pdf §1.1

- **Where:** `contracts/harbor-file-exchange-2018.pdf:4` · rule `contract.term-past-2030` · confidence high
- **Line:** `1.1 This Agreement is effective from June 1, 2018 and renews automatically for successive one (1) year terms unless either party gives ninety (90) days written notice.`
- **Why:** The agreement renews automatically with no end date, past NIST's planned deprecation of quantum-vulnerable algorithms after 2030 (NIST IR 8547), while it requires 3DES, RSA-1024, SHA-1, DH-1024.
- **Fix:** Add post-quantum migration milestones before the end of 2030, or renegotiate the security schedule at the next renewal.
- **Score 35:** Contract term that blocks or slows the post-quantum migration (+35)
- **Effort:** S, 0.5–2 days (rule-based: Legal and vendor management, per clause: amend it, or renegotiate at renewal (several clauses usually go in one amendment); the engineering change follows)
- **Owner:** Casey Morgan (metadata, medium confidence)
  - metadata: contracts/harbor-file-exchange-2018.pdf clause 8.1: notices to our side, "Attention: Casey Morgan, IT Operations"
  - metadata: contracts/harbor-file-exchange-2018.pdf document properties: author "Harbor File Exchange (fictional)" (looks like the other party)
- **References:** [NIST CMVP, FIPS 140-3 transition](https://csrc.nist.gov/projects/cryptographic-module-validation-program), [FIPS 186-4 (withdrawn)](https://csrc.nist.gov/pubs/fips/186-4/final), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-081 · P3 · No crypto-agility clause in harbor-file-exchange-2018.pdf §3.1

- **Where:** `contracts/harbor-file-exchange-2018.pdf:6` · rule `contract.no-crypto-agility` · confidence high
- **Line:** `3.1 Files shall be encrypted using Triple DES (3DES) in CBC mode with PGP keys of at least 1024 bits.`
- **Why:** This contract requires quantum-vulnerable or weak algorithms and has no crypto-agility or post-quantum clause, so a migration depends on renegotiation.
- **Fix:** Add a crypto-agility clause: either party may require a move to NIST post-quantum algorithms (FIPS 203/204/205) within a set period.
- **Score 35:** Contract term that blocks or slows the post-quantum migration (+35)
- **Effort:** S, 0.5–2 days (rule-based: Legal and vendor management, per clause: amend it, or renegotiate at renewal (several clauses usually go in one amendment); the engineering change follows)
- **Owner:** Casey Morgan (metadata, medium confidence)
  - metadata: contracts/harbor-file-exchange-2018.pdf clause 8.1: notices to our side, "Attention: Casey Morgan, IT Operations"
  - metadata: contracts/harbor-file-exchange-2018.pdf document properties: author "Harbor File Exchange (fictional)" (looks like the other party)
- **References:** [NIST CMVP, FIPS 140-3 transition](https://csrc.nist.gov/projects/cryptographic-module-validation-program), [FIPS 186-4 (withdrawn)](https://csrc.nist.gov/pubs/fips/186-4/final), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-082 · P3 · Term runs past 2030 in keystone-hsm-support.docx §2.1

- **Where:** `contracts/keystone-hsm-support.docx:5` · rule `contract.term-past-2030` · confidence high
- **Line:** `2.1 This Agreement is effective from July 1, 2024 and remains in force through December 31, 2034.`
- **Why:** The agreement runs until 2034-12-31, past NIST's planned deprecation of quantum-vulnerable algorithms after 2030 (NIST IR 8547), while it requires ECDSA P-384.
- **Fix:** Add post-quantum migration milestones before the end of 2030, or renegotiate the security schedule at the next renewal.
- **Score 35:** Contract term that blocks or slows the post-quantum migration (+35)
- **Effort:** S, 0.5–2 days (rule-based: Legal and vendor management, per clause: amend it, or renegotiate at renewal (several clauses usually go in one amendment); the engineering change follows)
- **Owner:** Riley Chen (metadata, medium confidence)
  - metadata: contracts/keystone-hsm-support.docx clause 11.1: notices to our side, "Attention: Riley Chen, Head of Cryptographic Services"
  - metadata: contracts/keystone-hsm-support.docx document properties: author "Acme Bank Procurement (demo)"
- **References:** [NIST CMVP, FIPS 140-3 transition](https://csrc.nist.gov/projects/cryptographic-module-validation-program), [FIPS 186-4 (withdrawn)](https://csrc.nist.gov/pubs/fips/186-4/final), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-083 · P3 · Withdrawn FIPS 186-4 cited in keystone-hsm-support.docx §4.1

- **Where:** `contracts/keystone-hsm-support.docx:7` · rule `contract.fips-186-4` · confidence high
- **Line:** `4.1 Firmware updates shall be signed with ECDSA P-384 in accordance with FIPS 186-4.`
- **Why:** Clause 4.1 cites FIPS 186-4 (or older), which NIST withdrew on February 3, 2024 and replaced with FIPS 186-5.
- **Fix:** Cite FIPS 186-5 for classical signatures and FIPS 204 (ML-DSA) or FIPS 205 (SLH-DSA) for post-quantum signatures.
- **Score 35:** Contract term that blocks or slows the post-quantum migration (+35)
- **Effort:** S, 0.5–2 days (rule-based: Legal and vendor management, per clause: amend it, or renegotiate at renewal (several clauses usually go in one amendment); the engineering change follows)
- **Owner:** Riley Chen (metadata, medium confidence)
  - metadata: contracts/keystone-hsm-support.docx clause 11.1: notices to our side, "Attention: Riley Chen, Head of Cryptographic Services"
  - metadata: contracts/keystone-hsm-support.docx document properties: author "Acme Bank Procurement (demo)"
- **References:** [NIST CMVP, FIPS 140-3 transition](https://csrc.nist.gov/projects/cryptographic-module-validation-program), [FIPS 186-4 (withdrawn)](https://csrc.nist.gov/pubs/fips/186-4/final), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-084 · P3 · Long key lifetime in keystone-hsm-support.docx §4.3

- **Where:** `contracts/keystone-hsm-support.docx:9` · rule `contract.long-key-lifetime` · confidence high
- **Line:** `4.3 Firmware signing keys shall be rotated every five (5) years during a witnessed key ceremony.`
- **Why:** Clause 4.3 sets a 5-year lifetime for keys or certificates, while this contract requires quantum-vulnerable algorithms. Keys issued near the end of 2030 would stay in use well past NIST's 2030 deprecation date.
- **Fix:** Shorten lifetimes (for example 1 year for certificates) or allow re-keying to post-quantum algorithms at any time.
- **Score 35:** Contract term that blocks or slows the post-quantum migration (+35)
- **Effort:** S, 0.5–2 days (rule-based: Legal and vendor management, per clause: amend it, or renegotiate at renewal (several clauses usually go in one amendment); the engineering change follows)
- **Owner:** Riley Chen (metadata, medium confidence)
  - metadata: contracts/keystone-hsm-support.docx clause 11.1: notices to our side, "Attention: Riley Chen, Head of Cryptographic Services"
  - metadata: contracts/keystone-hsm-support.docx document properties: author "Acme Bank Procurement (demo)"
- **References:** [NIST CMVP, FIPS 140-3 transition](https://csrc.nist.gov/projects/cryptographic-module-validation-program), [FIPS 186-4 (withdrawn)](https://csrc.nist.gov/pubs/fips/186-4/final), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-085 · P4 · X25519MLKEM768 in cirrus-hosting-dpa.pdf §6.2

- **Where:** `contracts/cirrus-hosting-dpa.pdf:8` · rule `contract.pqc-commitment` · confidence high
- **Line:** `6.2 Data in transit shall be protected with TLS 1.3. Provider shall enable hybrid post-quantum key exchange (X25519MLKEM768) on all customer-facing endpoints where the client supports it.`
- **Why:** Clause 6.2 commits Cirrus Hosting Inc. (fictional) to X25519MLKEM768.
- **Score 5:** Already uses hybrid post-quantum key exchange: verify and keep (+5)
- **Effort:** S, 0–0.5 days (rule-based: Confirm the commitment is being delivered)
- **Owner:** unassigned
  - metadata: contracts/cirrus-hosting-dpa.pdf document properties: author "Cirrus Hosting Legal (fictional)" (looks like the other party)
  - metadata: contracts/cirrus-hosting-dpa.pdf clause 12.1: the other party's contact (Cirrus Hosting Inc. (fictional)), not an owner
- **References:** [NIST CMVP, FIPS 140-3 transition](https://csrc.nist.gov/projects/cryptographic-module-validation-program), [FIPS 186-4 (withdrawn)](https://csrc.nist.gov/pubs/fips/186-4/final), [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-086 · P4 · X25519MLKEM768

- **Where:** `gateway/main.go:25` · rule `go.tls.hybrid` · confidence high
- **Line:** `CurvePreferences: []tls.CurveID{tls.X25519MLKEM768},`
- **Why:** X25519MLKEM768 in use.
- **Fix:** TLS 1.3 with a hybrid ML-KEM group where supported
- **Score 5:** Already uses hybrid post-quantum key exchange: verify and keep (+5)
- **Effort:** S, 0–0.5 days (rule-based: Confirm the configuration and keep it)
- **Owner:** @acme-bank-demo/api-gateway (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 8: "/gateway/" -> @acme-bank-demo/api-gateway
- **References:** [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-087 · P4 · TLS

- **Where:** `infra/nginx/pq-edge.conf:5` · rule `nginx.ssl_ecdh_curve` · confidence high
- **Line:** `ssl_ecdh_curve X25519MLKEM768:X25519;`
- **Why:** TLS key exchange offers a post-quantum hybrid group (X25519MLKEM768). Clients that support it get quantum-resistant key exchange.
- **Fix:** TLS 1.3 with a hybrid ML-KEM group where supported
- **Score 5:** Already uses hybrid post-quantum key exchange: verify and keep (+5)
- **Effort:** S, 0–0.5 days (rule-based: Confirm the configuration and keep it)
- **Owner:** @acme-bank-demo/sre (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 9: "/infra/" -> @acme-bank-demo/sre
- **References:** [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-088 · P4 · SSH

- **Where:** `infra/ssh/sshd_config.d/10-pq.conf:1` · rule `ssh.KexAlgorithms` · confidence high
- **Line:** `KexAlgorithms mlkem768x25519-sha256,sntrup761x25519-sha512@openssh.com,curve25519-sha256`
- **Why:** SSH key exchange offers a post-quantum hybrid group (mlkem768x25519-sha256, sntrup761x25519-sha512@openssh.com). Clients that support it get quantum-resistant key exchange.
- **Score 5:** Already uses hybrid post-quantum key exchange: verify and keep (+5)
- **Effort:** S, 0–0.5 days (rule-based: Confirm the configuration and keep it)
- **Owner:** @acme-bank-demo/sre (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 9: "/infra/" -> @acme-bank-demo/sre
- **References:** [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

### Q-089 · P4 · IKE

- **Where:** `infra/vpn/swanctl.conf:3` · rule `ipsec.proposals` · confidence high
- **Line:** `proposals = aes256-sha384-x25519-ke1_mlkem768`
- **Why:** IPsec/IKE key exchange offers a post-quantum hybrid group (ke1_mlkem768). Clients that support it get quantum-resistant key exchange.
- **Score 5:** Already uses hybrid post-quantum key exchange: verify and keep (+5)
- **Effort:** S, 0–0.5 days (rule-based: Confirm the configuration and keep it)
- **Owner:** @acme-bank-demo/network (codeowners, high confidence)
  - codeowners: .github/CODEOWNERS line 10: "/infra/vpn/" -> @acme-bank-demo/network
- **References:** [PCI DSS v4.0.1, Req. 12.3.3 (unverified)](https://www.pcisecuritystandards.org/document_library/), [Commission Delegated Regulation (EU) 2024/1774 (unverified)](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng), [G7 Cyber Expert Group, September 2024 (unverified)](https://home.treasury.gov/)

## References

- **VERIFIED** · [NIST IR 8547, Table 2](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf): NIST IR 8547 (final): quantum-vulnerable signatures. Checked 2026-12-09. Quote: “NIST will instead deprecate all quantum-vulnerable digital signature algorithms after 2030 and disallow their use under NIST standards and guidelines after 2035.”
- **VERIFIED** · [NIST IR 8547, Table 4](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf): NIST IR 8547 (final): quantum-vulnerable key establishment. Checked 2026-12-09. Quote: “Similar to the transition for digital signature algorithms, NIST will deprecate all quantum-vulnerable cryptography after 2030 and disallow its use under NIST standards and guidelines after 2035.”
- **VERIFIED** · [NIST CMVP, FIPS 140-3 transition](https://csrc.nist.gov/projects/cryptographic-module-validation-program): NIST CMVP: FIPS 140-2 modules usable for new systems until September 21, 2026. Checked 2026-12-10. Quote: “September 21, 2026 FIPS 140-2 active modules can be used until this date for new systems. After this date, FIPS 140-2 validation certificates will be moved to the Historical List.”
- **VERIFIED** · [FIPS 186-4 (withdrawn)](https://csrc.nist.gov/pubs/fips/186-4/final): FIPS 186-4 withdrawn, superseded by FIPS 186-5. Checked 2026-12-10. Quote: “FIPS 186-4 Withdrawn on February 03, 2024. Superseded by FIPS 186-5”
- **UNVERIFIED** · [PCI DSS v4.0.1, Req. 12.3.3](https://www.pcisecuritystandards.org/document_library/): PCI DSS v4.0.1 Requirement 12.3.3: cipher suite and protocol inventory, reviewed every 12 months. Checked 2026-12-10. Note: The standard's PDF sits behind the PCI SSC licence page (HTTP 403 to automated requests), so the requirement text was not read. The document library page confirms PCI DSS v4.0.1 is the current published version. Check the requirement wording yourself before citing it.
- **UNVERIFIED** · [Commission Delegated Regulation (EU) 2024/1774](https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng): EU DORA RTS on ICT risk management: encryption and cryptographic controls. Checked 2026-12-10. Note: Applies to EU financial entities only. EUR-Lex answered with a bot-check page (HTTP 202, empty body), so the article text was not read. We do not claim it mentions quantum computing.
- **UNVERIFIED** · [G7 Cyber Expert Group, September 2024](https://home.treasury.gov/): G7 Cyber Expert Group statement on planning for quantum computing risks (2024). Checked 2026-12-10. Note: Not located: the Treasury site search returned 404 to automated requests. Non-binding guidance in any case.
- **VERIFIED** · [CA/B Forum TLS BR 2.3.2, §6.3.2](https://github.com/cabforum/servercert/blob/main/docs/BR.md#632-certificate-operational-periods-and-key-pair-usage-periods): CA/Browser Forum TLS Baseline Requirements 2.3.2: maximum validity of publicly trusted TLS certificates. Checked 2026-12-14. Quote: “Subscriber Certificates issued on or after 2027-03-15 and before 2029-03-15 SHOULD NOT have a Validity Period greater than 99 days and MUST NOT have a Validity Period greater than 100 days.” Note: Adopted by Ballot SC-081v3 (11 April 2025). Applies only to publicly trusted TLS server certificates; private CAs set their own rules.
