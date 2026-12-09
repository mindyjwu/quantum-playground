// Facts behind every number and date in the PQC module, with the exact source text where we found it.
// Built from a source-by-source check on 2026-12-09. "verified" = read in the cited official document that day;
// "derived" = arithmetic, not a citation; "unverified" = we could not confirm it (reason in note);
// "contradicted" = a claim we were asked to include that the official source does not support. Never shown as a fact.
import type { FactRecord } from "./pqc";

export const FACTS: Record<string, FactRecord> = {
  "fips203-date": {
    "claim": "FIPS 203 (ML-KEM) publication date",
    "value": "Published and effective August 13, 2024; still the current final version (no revision published)",
    "status": "verified",
    "source": "FIPS 203, Module-Lattice-Based Key-Encapsulation Mechanism Standard",
    "url": "https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.203.pdf",
    "quote": "Published: August 13, 2024 / Effective: August 13, 2024",
    "checked": "2026-12-09",
    "docDate": "2024-08-13",
    "note": "CSRC page https://csrc.nist.gov/pubs/fips/203/final shows Document History 08/24/23 Draft, 08/13/24 Final, plus Planning Note (11/17/2025): \"We've identified an issue that will be corrected in a future update/revision of this publication. For details, see the 'Errata (potential updates)' spreadsheet\". No revision published as of check date."
  },
  "fips203-paramsets": {
    "claim": "FIPS 203 parameter sets",
    "value": "ML-KEM-512, ML-KEM-768, ML-KEM-1024",
    "status": "verified",
    "source": "FIPS 203, Module-Lattice-Based Key-Encapsulation Mechanism Standard",
    "url": "https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.203.pdf",
    "quote": "This standard specifies three parameter sets for ML-KEM. In order of increasing security strength and decreasing performance, these are ML-KEM-512, ML-KEM-768, and ML-KEM-1024.",
    "checked": "2026-12-09",
    "docDate": "2024-08-13",
    "note": "Quote from abstract (also on CSRC page)."
  },
  "fips203-sizes-512": {
    "claim": "ML-KEM-512 sizes in bytes (encapsulation key, decapsulation key, ciphertext, shared secret)",
    "value": "ek 800, dk 1632, ciphertext 768, shared secret 32",
    "status": "verified",
    "source": "FIPS 203, Module-Lattice-Based Key-Encapsulation Mechanism Standard",
    "url": "https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.203.pdf",
    "quote": "Table 3. Sizes (in bytes) of keys and ciphertexts of ML-KEM | encapsulation key decapsulation key ciphertext shared secret key | ML-KEM-512            800                 1632                768             32",
    "checked": "2026-12-09",
    "docDate": "2024-08-13"
  },
  "fips203-sizes-768": {
    "claim": "ML-KEM-768 sizes in bytes (encapsulation key, decapsulation key, ciphertext, shared secret)",
    "value": "ek 1184, dk 2400, ciphertext 1088, shared secret 32",
    "status": "verified",
    "source": "FIPS 203, Module-Lattice-Based Key-Encapsulation Mechanism Standard",
    "url": "https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.203.pdf",
    "quote": "Table 3. Sizes (in bytes) of keys and ciphertexts of ML-KEM | encapsulation key decapsulation key ciphertext shared secret key | ML-KEM-768           1184                 2400               1088             32",
    "checked": "2026-12-09",
    "docDate": "2024-08-13"
  },
  "fips203-sizes-1024": {
    "claim": "ML-KEM-1024 sizes in bytes (encapsulation key, decapsulation key, ciphertext, shared secret)",
    "value": "ek 1568, dk 3168, ciphertext 1568, shared secret 32",
    "status": "verified",
    "source": "FIPS 203, Module-Lattice-Based Key-Encapsulation Mechanism Standard",
    "url": "https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.203.pdf",
    "quote": "Table 3. Sizes (in bytes) of keys and ciphertexts of ML-KEM | encapsulation key decapsulation key ciphertext shared secret key | ML-KEM-1024          1568                 3168               1568             32",
    "checked": "2026-12-09",
    "docDate": "2024-08-13"
  },
  "fips203-categories": {
    "claim": "ML-KEM NIST security categories",
    "value": "ML-KEM-512: category 1; ML-KEM-768: category 3; ML-KEM-1024: category 5",
    "status": "verified",
    "source": "FIPS 203, Module-Lattice-Based Key-Encapsulation Mechanism Standard",
    "url": "https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.203.pdf",
    "quote": "Concretely, ML-KEM-512 is claimed to be in security category 1, ML-KEM-768 is claimed to be in security category 3, and ML-KEM-1024 is claimed to be in security category 5.",
    "checked": "2026-12-09",
    "docDate": "2024-08-13",
    "note": "NIST IR 8547 (final, Oct 2026) additionally says: \"NIST recommends using ML-KEM-768 as the default parameter set\"."
  },
  "fips204-date": {
    "claim": "FIPS 204 (ML-DSA) publication date",
    "value": "Published and effective August 13, 2024; still current final",
    "status": "verified",
    "source": "FIPS 204, Module-Lattice-Based Digital Signature Standard",
    "url": "https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.204.pdf",
    "quote": "Published: August 13, 2024 / Effective: August 13, 2024",
    "checked": "2026-12-09",
    "docDate": "2024-08-13",
    "note": "CSRC page https://csrc.nist.gov/pubs/fips/204/final Planning Note (07/31/2026): errata spreadsheet lists \"several minor issues that will be corrected in a future update/revision of this publication.\" No revision published yet."
  },
  "fips204-paramsets": {
    "claim": "FIPS 204 parameter sets",
    "value": "ML-DSA-44, ML-DSA-65, ML-DSA-87",
    "status": "verified",
    "source": "FIPS 204, Module-Lattice-Based Digital Signature Standard",
    "url": "https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.204.pdf",
    "quote": "Table 1. ML-DSA parameter sets ... ML-DSA-44 ML-DSA-65 ML-DSA-87",
    "checked": "2026-12-09",
    "docDate": "2024-08-13"
  },
  "fips204-sizes-44": {
    "claim": "ML-DSA-44 sizes in bytes (public key, private key, signature)",
    "value": "public key 1312, private key 2560, signature 2420",
    "status": "verified",
    "source": "FIPS 204, Module-Lattice-Based Digital Signature Standard",
    "url": "https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.204.pdf",
    "quote": "Table 2. Sizes (in bytes) of keys and signatures of ML-DSA | Private Key Public Key Signature Size | ML-DSA-44    2560                 1312            2420",
    "checked": "2026-12-09",
    "docDate": "2024-08-13",
    "note": "Note column order in the table is Private Key, Public Key, Signature."
  },
  "fips204-sizes-65": {
    "claim": "ML-DSA-65 sizes in bytes (public key, private key, signature)",
    "value": "public key 1952, private key 4032, signature 3309",
    "status": "verified",
    "source": "FIPS 204, Module-Lattice-Based Digital Signature Standard",
    "url": "https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.204.pdf",
    "quote": "Table 2. Sizes (in bytes) of keys and signatures of ML-DSA | Private Key Public Key Signature Size | ML-DSA-65    4032                 1952            3309",
    "checked": "2026-12-09",
    "docDate": "2024-08-13",
    "note": "Note column order in the table is Private Key, Public Key, Signature."
  },
  "fips204-sizes-87": {
    "claim": "ML-DSA-87 sizes in bytes (public key, private key, signature)",
    "value": "public key 2592, private key 4896, signature 4627",
    "status": "verified",
    "source": "FIPS 204, Module-Lattice-Based Digital Signature Standard",
    "url": "https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.204.pdf",
    "quote": "Table 2. Sizes (in bytes) of keys and signatures of ML-DSA | Private Key Public Key Signature Size | ML-DSA-87    4896                 2592            4627",
    "checked": "2026-12-09",
    "docDate": "2024-08-13",
    "note": "Note column order in the table is Private Key, Public Key, Signature."
  },
  "fips204-categories": {
    "claim": "ML-DSA NIST security categories",
    "value": "ML-DSA-44: category 2; ML-DSA-65: category 3; ML-DSA-87: category 5",
    "status": "verified",
    "source": "FIPS 204, Module-Lattice-Based Digital Signature Standard",
    "url": "https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.204.pdf",
    "quote": "Concretely, the parameter set ML-DSA-44 is claimed to be in security strength category 2, ML-DSA-65 is claimed to be in category 3, and ML-DSA-87 is claimed to be in category 5",
    "checked": "2026-12-09",
    "docDate": "2024-08-13",
    "note": "NIST IR 8547 final (Oct 2026) footnote: \"The security category for ML-DSA-44 is reduced to category 1 if an approved RBG with less than 192 bits of security is used.\""
  },
  "fips205-date": {
    "claim": "FIPS 205 (SLH-DSA) publication date",
    "value": "Published and effective August 13, 2024; still current final",
    "status": "verified",
    "source": "FIPS 205, Stateless Hash-Based Digital Signature Standard",
    "url": "https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.205.pdf",
    "quote": "Published: August 13, 2024 / Effective: August 13, 2024",
    "checked": "2026-12-09",
    "docDate": "2024-08-13",
    "note": "CSRC page lists related draft SP 800-230 (Additional SLH-DSA Parameter Sets for Limited Signature Use Cases, ipd released April 13, 2026 per NIST PQC news)."
  },
  "fips205-paramsets": {
    "claim": "FIPS 205 parameter sets",
    "value": "12 sets: SLH-DSA-SHA2-128s, -SHAKE-128s, -SHA2-128f, -SHAKE-128f, -SHA2-192s, -SHAKE-192s, -SHA2-192f, -SHAKE-192f, -SHA2-256s, -SHAKE-256s, -SHA2-256f, -SHAKE-256f",
    "status": "verified",
    "source": "FIPS 205, Stateless Hash-Based Digital Signature Standard",
    "url": "https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.205.pdf",
    "quote": "The 12 parameter sets included in Table 2 were designed to meet certain security strength categories",
    "checked": "2026-12-09",
    "docDate": "2024-08-13"
  },
  "fips205-sizes-128s": {
    "claim": "SLH-DSA-SHA2-128s / SLH-DSA-SHAKE-128s: public key and signature size (bytes), security category",
    "value": "public key 32, signature 7856, category 1 (same for SHA2 and SHAKE variants)",
    "status": "verified",
    "source": "FIPS 205, Stateless Hash-Based Digital Signature Standard",
    "url": "https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.205.pdf",
    "quote": "Table 2. SLH-DSA parameter sets (n h d h' a k lgw m security-category pk-bytes sig-bytes) | SLH-DSA-SHA2-128s / SLH-DSA-SHAKE-128s | 16    63      7    9     12      14    4    30        1         32       7 856",
    "checked": "2026-12-09",
    "docDate": "2024-08-13",
    "note": "Table groups SHA2 and SHAKE variants on the same row."
  },
  "fips205-sizes-128f": {
    "claim": "SLH-DSA-SHA2-128f / SLH-DSA-SHAKE-128f: public key and signature size (bytes), security category",
    "value": "public key 32, signature 17088, category 1 (same for SHA2 and SHAKE variants)",
    "status": "verified",
    "source": "FIPS 205, Stateless Hash-Based Digital Signature Standard",
    "url": "https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.205.pdf",
    "quote": "Table 2. SLH-DSA parameter sets (n h d h' a k lgw m security-category pk-bytes sig-bytes) | SLH-DSA-SHA2-128f / SLH-DSA-SHAKE-128f | 16    66    22     3         6   33    4    34        1         32      17 088",
    "checked": "2026-12-09",
    "docDate": "2024-08-13",
    "note": "Table groups SHA2 and SHAKE variants on the same row."
  },
  "fips205-sizes-192s": {
    "claim": "SLH-DSA-SHA2-192s / SLH-DSA-SHAKE-192s: public key and signature size (bytes), security category",
    "value": "public key 48, signature 16224, category 3 (same for SHA2 and SHAKE variants)",
    "status": "verified",
    "source": "FIPS 205, Stateless Hash-Based Digital Signature Standard",
    "url": "https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.205.pdf",
    "quote": "Table 2. SLH-DSA parameter sets (n h d h' a k lgw m security-category pk-bytes sig-bytes) | SLH-DSA-SHA2-192s / SLH-DSA-SHAKE-192s | 24    63      7    9     14      17    4    39        3         48      16 224",
    "checked": "2026-12-09",
    "docDate": "2024-08-13",
    "note": "Table groups SHA2 and SHAKE variants on the same row."
  },
  "fips205-sizes-192f": {
    "claim": "SLH-DSA-SHA2-192f / SLH-DSA-SHAKE-192f: public key and signature size (bytes), security category",
    "value": "public key 48, signature 35664, category 3 (same for SHA2 and SHAKE variants)",
    "status": "verified",
    "source": "FIPS 205, Stateless Hash-Based Digital Signature Standard",
    "url": "https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.205.pdf",
    "quote": "Table 2. SLH-DSA parameter sets (n h d h' a k lgw m security-category pk-bytes sig-bytes) | SLH-DSA-SHA2-192f / SLH-DSA-SHAKE-192f | 24    66    22     3         8   33    4    42        3         48      35 664",
    "checked": "2026-12-09",
    "docDate": "2024-08-13",
    "note": "Table groups SHA2 and SHAKE variants on the same row."
  },
  "fips205-sizes-256s": {
    "claim": "SLH-DSA-SHA2-256s / SLH-DSA-SHAKE-256s: public key and signature size (bytes), security category",
    "value": "public key 64, signature 29792, category 5 (same for SHA2 and SHAKE variants)",
    "status": "verified",
    "source": "FIPS 205, Stateless Hash-Based Digital Signature Standard",
    "url": "https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.205.pdf",
    "quote": "Table 2. SLH-DSA parameter sets (n h d h' a k lgw m security-category pk-bytes sig-bytes) | SLH-DSA-SHA2-256s / SLH-DSA-SHAKE-256s | 32    64      8    8     14      22    4    47        5         64      29 792",
    "checked": "2026-12-09",
    "docDate": "2024-08-13",
    "note": "Table groups SHA2 and SHAKE variants on the same row."
  },
  "fips205-sizes-256f": {
    "claim": "SLH-DSA-SHA2-256f / SLH-DSA-SHAKE-256f: public key and signature size (bytes), security category",
    "value": "public key 64, signature 49856, category 5 (same for SHA2 and SHAKE variants)",
    "status": "verified",
    "source": "FIPS 205, Stateless Hash-Based Digital Signature Standard",
    "url": "https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.205.pdf",
    "quote": "Table 2. SLH-DSA parameter sets (n h d h' a k lgw m security-category pk-bytes sig-bytes) | SLH-DSA-SHA2-256f / SLH-DSA-SHAKE-256f | 32    68    17     4         9   35    4    49        5         64      49 856",
    "checked": "2026-12-09",
    "docDate": "2024-08-13",
    "note": "Table groups SHA2 and SHAKE variants on the same row."
  },
  "fips206-status": {
    "claim": "FIPS 206 FN-DSA (Falcon): status",
    "value": "Not published, not even as a draft, as of 2026-12-09. NIST says the FIPS is still under development.",
    "status": "verified",
    "source": "NIST IR 8547, Transition to Post-Quantum Cryptography Standards (final)",
    "url": "https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf",
    "quote": "NIST is developing a FIPS that specifies a digital signature algorithm derived from FALCON as an additional alternative to these standards.",
    "checked": "2026-12-09",
    "docDate": "2026-10",
    "note": "Corroboration: CSRC PQC project page (updated Dec 09, 2026) says Falcon and HQC \"were selected for ongoing standardization; that process is underway.\" The NIST PQC news list (https://csrc.nist.gov/projects/post-quantum-cryptography/news) has no FIPS 206 draft entry, and https://csrc.nist.gov/pubs/fips/206/ipd returns 404. In March 2025 NIST said a FIPS 206 draft \"will be released shortly\" (https://www.nist.gov/news-events/news/2025/03/nist-selects-hqc-fifth-algorithm-post-quantum-encryption). That has not happened by the check date. Any site text saying a FIPS 206 draft or final has been published is wrong."
  },
  "fips206-sizes": {
    "claim": "FN-DSA key and signature sizes",
    "value": "No NIST document gives them (no FIPS 206 draft exists)",
    "status": "unverified",
    "source": "n/a",
    "url": "https://csrc.nist.gov/pubs/fips/206/ipd",
    "quote": "",
    "checked": "2026-12-09",
    "note": "No official NIST FN-DSA document exists to quote sizes from. The Falcon round-3 submission sizes are not FN-DSA standard values and were not checked here."
  },
  "hqc-selection-date": {
    "claim": "HQC selection date and announcing document",
    "value": "Selected March 11, 2025. Announced in NIST IR 8545, Status Report on the Fourth Round of the NIST PQC Standardization Process (March 2025).",
    "status": "verified",
    "source": "NIST CSRC Post-Quantum Cryptography project page",
    "url": "https://csrc.nist.gov/projects/post-quantum-cryptography",
    "quote": "HQC was selected for standardization on March 11, 2025. NIST IR 8545, Status Report on the Fourth Round of the NIST Post-Quantum Cryptography Standardization Process is now available.",
    "checked": "2026-12-09",
    "docDate": "2026-12-09 (page updated)",
    "note": "IR 8545 (https://nvlpubs.nist.gov/nistpubs/ir/2025/NIST.IR.8545.pdf, dated March 2025) abstract: \"The only key-establishment algorithm that will be standardized is HQC, and NIST will develop a standard based on HQC to augment its key-establishment portfolio.\""
  },
  "hqc-expected-final": {
    "claim": "HQC expected final standard date as NIST stated it",
    "value": "Draft \"in about a year\" (from March 2025), finalized standard expected in 2027",
    "status": "verified",
    "source": "NIST news: NIST Selects HQC as Fifth Algorithm for Post-Quantum Encryption",
    "url": "https://www.nist.gov/news-events/news/2025/03/nist-selects-hqc-fifth-algorithm-post-quantum-encryption",
    "quote": "NIST plans to issue a draft standard incorporating the HQC algorithm in about a year, with a finalized standard expected in 2027.",
    "checked": "2026-12-09",
    "docDate": "2025-03-11",
    "note": "IR 8545 says: \"After the comments are adjudicated, NIST will publish a final version in approximately two years.\""
  },
  "hqc-current-status": {
    "claim": "HQC standard: current status",
    "value": "No draft standard published as of 2026-12-09. NIST says the FIPS is still under development, so the 'draft in about a year' target (around March 2026) has passed.",
    "status": "verified",
    "source": "NIST IR 8547 (final)",
    "url": "https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf",
    "quote": "NIST selected HQC as an alternative to ML-KEM [NISTIR8545]. A FIPS that specifies HQC-KEM is under development.",
    "checked": "2026-12-09",
    "docDate": "2026-10",
    "note": "The NIST PQC news page lists no HQC draft FIPS. FIPS number for HQC not stated in any source read."
  },
  "sp800-227-status": {
    "claim": "NIST SP 800-227 Recommendations for Key-Encapsulation Mechanisms: status and date",
    "value": "Final, published September 2025 (posted 09/18/2025); initial public draft was 01/07/2025",
    "status": "verified",
    "source": "NIST SP 800-227 (final) and CSRC page",
    "url": "https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-227.pdf",
    "quote": "NIST SP 800-227 ... September 2025",
    "checked": "2026-12-09",
    "docDate": "2025-09",
    "note": "CSRC https://csrc.nist.gov/pubs/sp/800/227/final: Date Published: September 2025; Document History 01/07/25 SP 800-227 (Draft), 09/18/25 final. PQC news: \"NIST Publishes SP 800-227 September 18, 2025\"."
  },
  "ir8547-status": {
    "claim": "NIST IR 8547 status",
    "value": "FINAL version published October 2026 (posted 10/27/2026). Initial public draft was November 12, 2024 and has been withdrawn. There was no second draft.",
    "status": "contradicted",
    "source": "NIST IR 8547, Transition to Post-Quantum Cryptography Standards (final)",
    "url": "https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf",
    "quote": "Document History: 11/12/24: IR 8547 (Draft) 10/27/26: IR 8547 (Final)",
    "checked": "2026-12-09",
    "docDate": "2026-10",
    "note": "If the site calls IR 8547 a draft, it is out of date. The ipd PDF (https://nvlpubs.nist.gov/nistpubs/ir/2024/NIST.IR.8547.ipd.pdf) now carries a 'Withdrawn Draft' notice: \"Withdrawal Date October 27, 2026 / Original Release Date November 12, 2024 ... Stage Final ... Publication Date October 2026\". The quote is from the CSRC page https://csrc.nist.gov/pubs/ir/8547/final."
  },
  "ir8547-signatures": {
    "claim": "IR 8547: deprecation/disallowance of ECDSA, EdDSA, RSA signatures",
    "value": "ECDSA (>=112-bit), EdDSA (>=128-bit), RSA (>=112-bit): Deprecated after 2030, Disallowed after 2035",
    "status": "verified",
    "source": "NIST IR 8547, Transition to Post-Quantum Cryptography Standards (final)",
    "url": "https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf",
    "quote": "Table 2. Quantum-vulnerable digital signature algorithms | ECDSA [FIPS186] ≥ 112 bits of classical security strength Deprecated after 2030 Disallowed after 2035 | EdDSA [FIPS186] ≥ 128 bits ... Deprecated after 2030 Disallowed after 2035 | RSA [FIPS186] ≥ 112 bits ... Deprecated after 2030 Disallowed after 2035",
    "checked": "2026-12-09",
    "docDate": "2026-10",
    "note": "CHANGED FROM THE DRAFT. The Nov 2024 ipd deprecated only 112-bit strength after 2030 and disallowed >=128-bit after 2035 (e.g. ipd: \"ECDSA 112 bits of security strength Deprecated after 2030 Disallowed after 2035; ≥ 128 bits of security strength Disallowed after 2035\"). The final deprecates ALL strengths after 2030: \"NIST will instead deprecate all quantum-vulnerable digital signature algorithms after 2030 and disallow their use under NIST standards and guidelines after 2035.\""
  },
  "ir8547-keyestablishment": {
    "claim": "IR 8547: deprecation/disallowance of DH, ECDH (EC DH/MQV), RSA key establishment",
    "value": "Finite field DH/MQV, elliptic curve DH/MQV, RSA key establishment (all >=112-bit): Deprecated after 2030, Disallowed after 2035",
    "status": "verified",
    "source": "NIST IR 8547, Transition to Post-Quantum Cryptography Standards (final)",
    "url": "https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf",
    "quote": "Similar to the transition for digital signature algorithms, NIST will deprecate all quantum-vulnerable cryptography after 2030 and disallow its use under NIST standards and guidelines after 2035.",
    "checked": "2026-12-09",
    "docDate": "2026-10",
    "note": "Table 4 rows: 'Finite Field DH and MQV [SP80056A] ≥ 112 bits of classical security strength Deprecated after 2030 Disallowed after 2035'; 'Elliptic Curve DH and MQV [SP80056A] ≥ 112 bits ...'; 'RSA [SP80056B] ≥ 112 bits ...'. For federal HVAs/high impact systems, the earlier EO 14412 / M-26-15 deadlines apply."
  },
  "ir8547-symmetric": {
    "claim": "IR 8547 on AES-128 / symmetric crypto",
    "value": "Symmetric primitives with >=128-bit classical security (incl. AES-128, category 1) remain acceptable. 112-bit symmetric standards will be disallowed in 2030. SHA-1 is disallowed in FIPS-validated modules after 2030.",
    "status": "verified",
    "source": "NIST IR 8547, Transition to Post-Quantum Cryptography Standards (final)",
    "url": "https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf",
    "quote": "all NIST-approved symmetric primitives that provide at least 128 bits of classical security are believed to meet the requirements of at least Category 1 security ... NIST has a few symmetric cryptography standards at the 112-bit security level, which will be disallowed in 2030.",
    "checked": "2026-12-09",
    "docDate": "2026-10",
    "note": "Table 6 lists AES-128 (128 bits, category 1), AES-192 (cat 3), AES-256 (cat 5). Footnote 4: SHA-1 \"will be disallowed for use in FIPS-validated cryptographic modules after 2030.\""
  },
  "ir8547-ml-kem-default": {
    "claim": "IR 8547: recommended default ML-KEM parameter set",
    "value": "ML-KEM-768",
    "status": "verified",
    "source": "NIST IR 8547, Transition to Post-Quantum Cryptography Standards (final)",
    "url": "https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf",
    "quote": "NIST recommends using ML-KEM-768 as the default parameter set, as it provides a large security margin at a reasonable performance cost.",
    "checked": "2026-12-09",
    "docDate": "2026-10"
  },
  "onramp-round": {
    "claim": "NIST additional digital signature schemes ('on-ramp'): current round and date",
    "value": "Round 3. Nine candidates announced May 14, 2026 in NIST IR 8610: SQIsign, HAWK, MQOM, SDitH, MAYO, QR-UOV, SNOVA, UOV, FAEST. HAWK has since been withdrawn by its team.",
    "status": "verified",
    "source": "NIST CSRC PQC Digital Signature Schemes project",
    "url": "https://csrc.nist.gov/projects/pqc-dig-sig",
    "quote": "The Round 3 candidates were announced May 14, 2026. NIST IR 8610, Status Report on the Second Round of the Additional Digital Signature Schemes for the NIST Post-Quantum Cryptography Standardization Process is now available.",
    "checked": "2026-12-09",
    "docDate": "2026-05-14",
    "note": "Candidate list and HAWK note are from https://csrc.nist.gov/projects/pqc-dig-sig/round-3-additional-signatures: \"The 9 candidates that will be in the 3rd round are:\"; \"The submission team has withdrawn HAWK from the additional digital signatures standardization process.\""
  },
  "eo-kem-2030": {
    "claim": "Presidential action requiring quantum-resistant key establishment by Dec 31, 2030",
    "value": "EO 14412 (June 22, 2026), Sec. 4(b)(ii). Scope: all high value assets (HVAs) and high impact systems, excluding National Security Systems. The EO directs OMB to issue guidance requiring this.",
    "status": "verified",
    "source": "Executive Order 14412, Securing the Nation Against Advanced Cryptographic Attacks",
    "url": "https://www.whitehouse.gov/presidential-actions/2026/06/securing-the-nation-against-advanced-cryptographic-attacks/",
    "quote": "(ii)  transition all HVAs and high impact systems to use PQC for key establishment by December 31, 2030;",
    "checked": "2026-12-09",
    "docDate": "2026-06-22",
    "note": "Mechanism: Sec. 4(b) says \"Within 90 days of the date of this order, the Director of OMB shall ... issue guidance requiring each agency to: (i) review their inventory of HVAs and high impact systems, excluding National Security Systems\". OMB did so in M-26-15 (June 24, 2026, https://www.whitehouse.gov/wp-content/uploads/2026/06/M-26-15-Execution-of-the-Migration-to-Post-Quantum-Cryptography.pdf), which also says \"This memorandum does not apply to national security systems.\" Do not describe it as covering all federal systems or the private sector."
  },
  "eo-sig-2031": {
    "claim": "Presidential action requiring quantum-resistant signatures by Dec 31, 2031",
    "value": "EO 14412 (June 22, 2026), Sec. 4(b)(iii). Scope: HVAs and high impact systems, excluding NSS.",
    "status": "verified",
    "source": "Executive Order 14412, Securing the Nation Against Advanced Cryptographic Attacks",
    "url": "https://www.whitehouse.gov/presidential-actions/2026/06/securing-the-nation-against-advanced-cryptographic-attacks/",
    "quote": "(iii)  transition all HVAs and high impact systems to use PQC for digital signatures by December 31, 2031; and",
    "checked": "2026-12-09",
    "docDate": "2026-06-22",
    "note": "Same scope caveat as eo-kem-2030. Not EO 14144 or EO 14306."
  },
  "eo14412-far-2030": {
    "claim": "EO 14412: proposed FAR rule for covered contractors to comply with PQC FIPS by Dec 31, 2030",
    "value": "Within 180 days, the FAR Council is to publish a proposed rule requiring covered contractors to comply by Dec 31, 2030",
    "status": "verified",
    "source": "Executive Order 14412, Securing the Nation Against Advanced Cryptographic Attacks",
    "url": "https://www.whitehouse.gov/presidential-actions/2026/06/securing-the-nation-against-advanced-cryptographic-attacks/",
    "quote": "shall publish a proposed rule amending the Federal Acquisition Regulation (FAR) to require covered contractors to comply by December 31, 2030, with NIST’s FIPS, including all applicable FIPS incorporating PQC compliant algorithms.",
    "checked": "2026-12-09",
    "docDate": "2026-06-22",
    "note": "Extra context. Also Sec. 5(d) directs CISA, within 270 days, to release guidance on minimum elements for a cryptographic bill of materials."
  },
  "omb-m-26-15-phases": {
    "claim": "OMB M-26-15 migration phases",
    "value": "Phase 3 (2028-2030): PQC key establishment for HVAs/high impact/highly sensitive systems. Phase 4 (2031): PQC signatures. Phase 5 (2035): full migration.",
    "status": "verified",
    "source": "OMB M-26-15, Execution of the Migration to Post-Quantum Cryptography",
    "url": "https://www.whitehouse.gov/wp-content/uploads/2026/06/M-26-15-Execution-of-the-Migration-to-Post-Quantum-Cryptography.pdf",
    "quote": "Phase 4 (Signature Migration – 2031): The signature migration phase should migrate to the use of PQC for digital signatures all HVAs, high impact systems, systems with highly sensitive data, and systems that an agency determines are likely to be particularly vulnerable to CRQC-based attacks.",
    "checked": "2026-12-09",
    "docDate": "2026-06-24",
    "note": "Action One: agencies must mitigate \"as much quantum risk as feasible by December 31, 2030.\""
  },
  "nsm10-2035": {
    "claim": "NSM-10 (May 4, 2022) 2035 goal, exact wording",
    "value": "\"...with the goal of mitigating as much of the quantum risk as is feasible by 2035.\"",
    "status": "verified",
    "source": "NIST IR 8547 ipd (quoting NSM-10)",
    "url": "https://nvlpubs.nist.gov/nistpubs/ir/2024/NIST.IR.8547.ipd.pdf",
    "quote": "To mitigate this risk, the United States must prioritize the timely and equitable transition of cryptographic systems to quantum-resistant cryptography, with the goal of mitigating as much of the quantum risk as is feasible by 2035.",
    "checked": "2026-12-09",
    "docDate": "2024-11-12",
    "note": "The NSM-10 text itself is at https://bidenwhitehouse.archives.gov/briefing-room/statements-releases/2022/05/04/national-security-memorandum-on-promoting-united-states-leadership-in-quantum-computing-while-mitigating-risks-to-vulnerable-cryptographic-systems/ (blocked host, not read). The whitehouse.gov copy returns 404. This wording is NIST's verbatim quotation. IR 8547 final (Oct 2026) confirms: \"National Security Memorandum 10 [NSM10] established 2035 as the target for completing the federal migration to post-quantum cryptography. That overall goal remains in place.\""
  },
  "cnsa2-timeline": {
    "claim": "CNSA 2.0 per-category 'support and prefer by' / 'exclusively use by' dates (software/firmware signing, web browsers/servers/cloud, networking equipment, operating systems, niche equipment, custom/legacy)",
    "value": "",
    "status": "unverified",
    "source": "NSA CNSA 2.0 Algorithms / CNSA 2.0 FAQ",
    "url": "https://media.defense.gov/2022/Sep/07/2003071834/-1/-1/0/CSA_CNSA_2.0_ALGORITHMS_.PDF",
    "quote": "",
    "checked": "2026-12-09",
    "note": "media.defense.gov returns HTTP 403 'Access Denied' (Akamai edge) to every request from this environment, including the site root, so neither PDF could be read. The host is on the allowlist. The refusal comes from the server itself. Both URLs tried: https://media.defense.gov/2022/Sep/07/2003071834/-1/-1/0/CSA_CNSA_2.0_ALGORITHMS_.PDF ; https://media.defense.gov/2022/Sep/07/2003071836/-1/-1/0/CSI_CNSA_2.0_FAQ_.PDF. Nothing was filled in from memory."
  },
  "cnsa2-2027-acquisition": {
    "claim": "CNSA 2.0: from Jan 1, 2027 new NSS acquisitions must be CNSA 2.0 compliant",
    "value": "",
    "status": "unverified",
    "source": "NSA CNSA 2.0 Algorithms / CNSA 2.0 FAQ",
    "url": "https://media.defense.gov/2022/Sep/07/2003071836/-1/-1/0/CSI_CNSA_2.0_FAQ_.PDF",
    "quote": "",
    "checked": "2026-12-09",
    "note": "media.defense.gov returns HTTP 403 'Access Denied' (Akamai edge) to every request from this environment, including the site root, so neither PDF could be read. The host is on the allowlist. The refusal comes from the server itself. Both URLs tried: https://media.defense.gov/2022/Sep/07/2003071834/-1/-1/0/CSA_CNSA_2.0_ALGORITHMS_.PDF ; https://media.defense.gov/2022/Sep/07/2003071836/-1/-1/0/CSI_CNSA_2.0_FAQ_.PDF. Nothing was filled in from memory."
  },
  "cnsa2-2035": {
    "claim": "CNSA 2.0 2035 goal",
    "value": "",
    "status": "unverified",
    "source": "NSA CNSA 2.0 Algorithms / CNSA 2.0 FAQ",
    "url": "https://media.defense.gov/2022/Sep/07/2003071834/-1/-1/0/CSA_CNSA_2.0_ALGORITHMS_.PDF",
    "quote": "",
    "checked": "2026-12-09",
    "note": "media.defense.gov returns HTTP 403 'Access Denied' (Akamai edge) to every request from this environment, including the site root, so neither PDF could be read. The host is on the allowlist. The refusal comes from the server itself. Both URLs tried: https://media.defense.gov/2022/Sep/07/2003071834/-1/-1/0/CSA_CNSA_2.0_ALGORITHMS_.PDF ; https://media.defense.gov/2022/Sep/07/2003071836/-1/-1/0/CSI_CNSA_2.0_FAQ_.PDF. Nothing was filled in from memory."
  },
  "nsa-dec2026-advisory": {
    "claim": "NSA PQC advisory from December 2026",
    "value": "",
    "status": "unverified",
    "source": "n/a",
    "url": "https://media.defense.gov/",
    "quote": "",
    "checked": "2026-12-09",
    "note": "Could not search or read media.defense.gov (HTTP 403 from the server), and www.nsa.gov refuses automated requests. No allowed source read in this task mentions a December 2026 NSA PQC advisory. Its existence is not confirmed."
  },
  "chrome-p256-distrust": {
    "claim": "Chrome to distrust CA certificates with P-256 keys starting March 15, 2027",
    "value": "No such requirement in the current Chrome Root Program Policy (v1.8, last updated 2026-02-05). The policy does not mention P-256 at all. Its March 15, 2027 dates cover (a) subscriber certs having to assert only id-kp-serverAuth EKU and (b) mandatory automation (ACME/non-ACME) support for subordinate CAs.",
    "status": "contradicted",
    "source": "Chrome Root Program Policy, Version 1.8",
    "url": "https://googlechrome.github.io/chromerootprogram/crp/policy",
    "quote": "Effective March 15, 2027, all unexpired and unrevoked subordinate CA certificates signed by a root CA certificate included in the Chrome Root Store MUST be integrated with an automation solution",
    "checked": "2026-12-09",
    "docDate": "2026-02-05",
    "note": "Also in policy: \"All corresponding subscriber certificates issued on or after March 15, 2027, MUST include the extendedKeyUsage extension and only assert an extendedKeyUsage purpose of id-kp-serverAuth.\" A search of security.googleblog.com for 'P-256' found no distrust announcement. Read-only searches: CRP policy, CRP 'Moving Forward, Together', CQRP policy and FAQ."
  },
  "chrome-mlkem-tls": {
    "claim": "Chrome ML-KEM in TLS",
    "value": "Chrome 131 switched hybrid PQ key exchange from Kyber (0x6399) to X25519MLKEM768 (codepoint 0x11EC)",
    "status": "verified",
    "source": "Google Online Security Blog: A new path for Kyber on the web",
    "url": "https://security.googleblog.com/2024/09/a-new-path-for-kyber-on-web.html",
    "quote": "the codepoint in TLS for hybrid post-quantum key exchange is changing from 0x6399 for Kyber768+X25519, to 0x11EC for ML-KEM768+X25519. To handle this, we will be making the following changes in Chrome 131",
    "checked": "2026-12-09",
    "docDate": "2024-09-13"
  },
  "chrome-pq-rootstore": {
    "claim": "Chrome post-quantum root store plan",
    "value": "Chrome will not add traditional X.509 PQC certificates to the Chrome Root Store. It runs a separate Chrome Quantum-resistant Root Program based on Merkle Tree Certificates (CQRP Policy v1.0.0, final 2026-12-04). Phases: Phase 2 public MTC bootstrapping (target Q1 2027), Phase 3 CQRS launch (target Q3 2027). ML-DSA is supported for private PKI as of Chrome 150.",
    "status": "verified",
    "source": "Chrome Quantum-resistant Root Program Policy, Version 1.0.0",
    "url": "https://googlechrome.github.io/chromerootprogram/cqrp/policy",
    "quote": "As announced in February 2026, Chrome will not add traditional X.509 certificates containing post-quantum cryptography to the Chrome Root Store. Instead, the Chrome Quantum-resistant Root Store (CQRS) relies entirely on MTC CAs",
    "checked": "2026-12-09",
    "docDate": "2026-12-04",
    "note": "Phase targets come from https://googlechrome.github.io/chromerootprogram/cqrp/faq: \"Phase 2 (Target: Q1 2027): Initial public MTC bootstrapping\"; \"Phase 3 (Target: Q3 2027): Launch of the Chrome Quantum-resistant Root Store (CQRS)\". Also: \"Beginning in Chrome 150, Chrome supports ML-DSA in private PKI hierarchies\"."
  },
  "cisa-pqc-product-list-required": {
    "claim": "EO 14306 required CISA to publish a list of product categories supporting PQC",
    "value": "Required by December 1, 2025, then to be regularly updated",
    "status": "verified",
    "source": "Executive Order 14306",
    "url": "https://www.whitehouse.gov/presidential-actions/2025/06/sustaining-select-efforts-to-strengthen-the-nations-cybersecurity-and-amending-executive-order-13694-and-executive-order-14144/",
    "quote": "(i)   By December 1, 2025, the Secretary of Homeland Security, acting through the Director of the Cybersecurity and Infrastructure Security Agency (CISA), and in consultation with the Director of the National Security Agency, shall release and thereafter regularly update a list of product categories in which products that support post-quantum cryptography (PQC) are widely available.",
    "checked": "2026-12-09",
    "docDate": "2025-06-06",
    "note": "EO 14306 also sets a TLS 1.3 deadline: \"not later than January 2, 2030\"."
  },
  "cisa-pqc-product-list-published": {
    "claim": "CISA published the PQC product-categories list (title, URL, date)",
    "value": "Published as 'Product Categories for Technologies That Use Post-Quantum Cryptography Standards' at https://www.cisa.gov/resources-tools/resources/product-categories-technologies-use-post-quantum-cryptography-standards. Publication date not confirmed.",
    "status": "unverified",
    "source": "OMB M-26-15 (cites the CISA publication)",
    "url": "https://www.whitehouse.gov/wp-content/uploads/2026/06/M-26-15-Execution-of-the-Migration-to-Post-Quantum-Cryptography.pdf",
    "quote": "Agencies should reference the Cybersecurity and Infrastructure Security Agency (CISA) publication “Product Categories for Technologies That Use Post-Quantum Cryptography Standards” 8 ... 8 Available at https://www.cisa.gov/resources-tools/resources/product-categories-technologies-use-post-quantum-cryptography-standards.",
    "checked": "2026-12-09",
    "docDate": "2026-06-24",
    "note": "The publication's existence, title and URL are confirmed by OMB M-26-15 (June 24, 2026). www.cisa.gov returned HTTP 403 'Access Denied' from its own edge, so the page could not be read. The publication date, and whether CISA met the Dec 1, 2025 deadline, are not confirmed."
  },
  "cyclonedx-cbom-version": {
    "claim": "CycloneDX version that added CBOM",
    "value": "v1.6 (released April 9, 2024)",
    "status": "verified",
    "source": "CycloneDX v1.6 Released, Advances Software Supply Chain Security with Cryptographic Bill of Materials and Attestations",
    "url": "https://cyclonedx.org/news/cyclonedx-v1.6-released/",
    "quote": "The OWASP Foundation today announced the availability of CycloneDX v1.6. This significant release strengthens software supply chain security with the introduction of two innovative capabilities: Cryptographic Bill of Materials (CBOM), developed by IBM Research, and CycloneDX Attestations (CDXA).",
    "checked": "2026-12-09",
    "docDate": "2024-04-09",
    "note": "Cross-check: 'cryptoProperties' appears in https://cyclonedx.org/schema/bom-1.6.schema.json and not in bom-1.5.schema.json."
  },
  "cyclonedx-latest": {
    "claim": "Latest released CycloneDX version",
    "value": "1.7, released 2025-10-21 (ECMA-424 2nd edition, published 2025-12-10)",
    "status": "verified",
    "source": "CycloneDX Specification Overview",
    "url": "https://cyclonedx.org/specification/overview/",
    "quote": "Current Version 1.7 ... Release Date 2025-10-21 ... Standards ECMA-424 Published On 2025-12-10",
    "checked": "2026-12-09",
    "docDate": "2025-10-21",
    "note": "cyclonedx.org/docs/1.7/json/ also lists 'v2.0 Coming in 2026' (Transparency Exchange Language). It is not released per the pages read."
  },
  "cyclonedx-schema-url": {
    "claim": "JSON schema URL for latest CycloneDX version",
    "value": "https://cyclonedx.org/schema/bom-1.7.schema.json ($id http://cyclonedx.org/schema/bom-1.7.schema.json)",
    "status": "verified",
    "source": "CycloneDX 1.7 JSON Schema",
    "url": "https://cyclonedx.org/schema/bom-1.7.schema.json",
    "quote": "\"$id\":\"http://cyclonedx.org/schema/bom-1.7.schema.json\",\"type\":\"object\",\"title\":\"CycloneDX Bill of Materials Standard\"",
    "checked": "2026-12-09",
    "docDate": "2025-10-21",
    "note": "Fetched over HTTPS (HTTP 200, application/json). The $id uses http://."
  },
  "gri-edition": {
    "claim": "Global Risk Institute Quantum Threat Timeline Report: latest edition year",
    "value": "",
    "status": "unverified",
    "source": "Global Risk Institute, Quantum Threat Timeline Report",
    "url": "https://globalriskinst.com/",
    "quote": "",
    "checked": "2026-12-09",
    "note": "globalriskinst.com was unreachable for the whole session (proxy returned 'CONNECT tunnel failed, response 502' on 4 attempts). It is an upstream failure, not a policy block. Not filled from memory. Retry later."
  },
  "gri-10yr": {
    "claim": "GRI headline estimate: chance of CRQC within 10 years",
    "value": "",
    "status": "unverified",
    "source": "Global Risk Institute, Quantum Threat Timeline Report",
    "url": "https://globalriskinst.com/",
    "quote": "",
    "checked": "2026-12-09",
    "note": "globalriskinst.com was unreachable for the whole session (proxy returned 'CONNECT tunnel failed, response 502' on 4 attempts). It is an upstream failure, not a policy block. Not filled from memory. Retry later."
  },
  "gri-15yr": {
    "claim": "GRI headline estimate: chance of CRQC within 15 years",
    "value": "",
    "status": "unverified",
    "source": "Global Risk Institute, Quantum Threat Timeline Report",
    "url": "https://globalriskinst.com/",
    "quote": "",
    "checked": "2026-12-09",
    "note": "globalriskinst.com was unreachable for the whole session (proxy returned 'CONNECT tunnel failed, response 502' on 4 attempts). It is an upstream failure, not a policy block. Not filled from memory. Retry later."
  },
  "mosca-inequality": {
    "claim": "Mosca's inequality (x + y > z): citable primary source",
    "value": "M. Mosca, 'Cybersecurity in an era with quantum computers: will we be ready?', IACR ePrint 2015/1075 (not on arXiv)",
    "status": "unverified",
    "source": "Cryptology ePrint Archive 2015/1075",
    "url": "https://eprint.iacr.org/2015/1075",
    "quote": "",
    "checked": "2026-12-09",
    "note": "Searched arXiv: an author search for Mosca found no arXiv version of this paper, and the security-related Mosca arXiv papers (e.g. 1902.02332) do not state the inequality. The primary source is on eprint.iacr.org, which is not an allowed host. The bibliographic details are from general knowledge, not read in this task, so confirm them when the host is available."
  },
  "arxiv-shor": {
    "claim": "Shor's factoring paper on arXiv",
    "value": "arXiv:quant-ph/9508027, 'Polynomial-Time Algorithms for Prime Factorization and Discrete Logarithms on a Quantum Computer' (Peter W. Shor; v1 30 Aug 1995, v2 25 Jan 1996)",
    "status": "verified",
    "source": "arXiv abstract page",
    "url": "https://arxiv.org/abs/quant-ph/9508027",
    "quote": "Polynomial-Time Algorithms for Prime Factorization and Discrete Logarithms on a Quantum Computer",
    "checked": "2026-12-09",
    "docDate": "1995-08-30",
    "note": "v1 shows as withdrawn (1 KB). Cite v2."
  },
  "arxiv-grover": {
    "claim": "Grover's search paper on arXiv",
    "value": "arXiv:quant-ph/9605043, 'A fast quantum mechanical algorithm for database search' (Lov K. Grover; v1 29 May 1996, v3 19 Nov 1996)",
    "status": "verified",
    "source": "arXiv abstract page",
    "url": "https://arxiv.org/abs/quant-ph/9605043",
    "quote": "A fast quantum mechanical algorithm for database search",
    "checked": "2026-12-09",
    "docDate": "1996-05-29",
    "note": "Abstract: \"the desired phone number can be obtained in only O(sqrt(N)) steps.\""
  },
  "arxiv-gidney2025": {
    "claim": "Gidney 2025 RSA-2048 estimate",
    "value": "arXiv:2505.15917, 'How to factor 2048 bit RSA integers with less than a million noisy qubits' (Craig Gidney, 21 May 2025): less than a week with less than a million noisy qubits",
    "status": "verified",
    "source": "arXiv abstract page",
    "url": "https://arxiv.org/abs/2505.15917",
    "quote": "I estimate that a 2048 bit RSA integer could be factored in less than a week by a quantum computer with less than a million noisy qubits.",
    "checked": "2026-12-09",
    "docDate": "2025-05-21",
    "note": "Assumptions from the abstract: 0.1% uniform gate error rate, 1 microsecond surface code cycle, 10 microsecond control reaction time. Compare with Gidney+Ekerå 2019: \"eight hours by a quantum computer with 20 million noisy qubits.\""
  },
  "derived-rsa2048": {
    "claim": "RSA-2048 public key and ciphertext/signature size",
    "value": "256 bytes each: a 2048-bit modulus is 256 bytes (exponent and encoding overhead ignored)",
    "status": "derived",
    "source": "Arithmetic from the key length (not a quoted source)",
    "url": "https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf",
    "quote": "",
    "checked": "2026-12-09",
    "note": "Shown only as a rough comparison baseline. Real encodings add a few bytes."
  },
  "derived-p256": {
    "claim": "ECDSA P-256 public key and signature size",
    "value": "64 bytes each: two 32-byte values (x, y for the key; r, s for the signature), raw encoding without DER or point-format overhead",
    "status": "derived",
    "source": "Arithmetic from the key length (not a quoted source)",
    "url": "https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf",
    "quote": "",
    "checked": "2026-12-09",
    "note": "Shown only as a rough comparison baseline. Real encodings add a few bytes."
  }
};
