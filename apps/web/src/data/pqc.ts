import { FACTS } from "./pqc-facts";

export type FactStatus = "verified" | "derived" | "unverified" | "contradicted";
export type FactRecord = {
  claim: string; value: string; status: FactStatus; source: string; url: string;
  /** Exact text from the source, when we found it. */
  quote: string; docDate?: string; checked: string; note?: string;
};
export type Fact = FactRecord & { id: string };

export function fact(id: string): Fact {
  const f = FACTS[id];
  if (!f) throw new Error(`Unknown fact: ${id}`);
  return { id, ...f };
}
export const ALL_FACTS: Fact[] = Object.keys(FACTS).map(fact);

type Size = { label: string; bytes: number };
export type ParamSet = { name: string; category: number; note?: string; fact: string; sizes: Size[] };
export type Standard = {
  id: string; name: string; doc: string; final: boolean; statusText: string; statusFact: string;
  role: string; replaces: string; family: string; where: string;
  params: ParamSet[];
  baseline?: { name: string; basis: string; fact: string; sizes: Size[] };
};

const kem = (name: string, category: number, ek: number, dk: number, ct: number, id: string, note?: string): ParamSet =>
  ({ name, category, note, fact: id, sizes: [{ label: "Public (encapsulation) key", bytes: ek }, { label: "Ciphertext", bytes: ct }, { label: "Private (decapsulation) key", bytes: dk }] });
const dsa = (name: string, category: number, pk: number, sk: number, sig: number, id: string, note?: string): ParamSet =>
  ({ name, category, note, fact: id, sizes: [{ label: "Public key", bytes: pk }, { label: "Signature", bytes: sig }, { label: "Private key", bytes: sk }] });
const slh = (name: string, category: number, pk: number, sig: number, id: string, note?: string): ParamSet =>
  ({ name, category, note, fact: id, sizes: [{ label: "Public key", bytes: pk }, { label: "Signature", bytes: sig }] });

const RSA_BASE = { name: "RSA-2048", basis: "a 2048-bit modulus is 256 bytes; encoding overhead ignored", fact: "derived-rsa2048", sizes: [{ label: "public key", bytes: 256 }, { label: "ciphertext", bytes: 256 }] };
const P256_BASE = { name: "ECDSA P-256", basis: "two 32-byte values, raw encoding", fact: "derived-p256", sizes: [{ label: "public key", bytes: 64 }, { label: "signature", bytes: 64 }] };

export const STANDARDS: Standard[] = [
  {
    id: "ml-kem", name: "ML-KEM", doc: "FIPS 203", final: true, statusText: "Final · 13 Aug 2024", statusFact: "fips203-date",
    role: "Key establishment: two parties agree on a shared secret (a key-encapsulation mechanism, KEM).",
    replaces: "RSA key transport, Diffie–Hellman and elliptic-curve Diffie–Hellman (ECDH).",
    family: "Module lattices (module learning-with-errors).",
    where: "TLS key exchange on the web (Chrome moved its hybrid exchange to X25519 + ML-KEM-768 in Chrome 131), VPNs, SSH and messaging. NIST recommends ML-KEM-768 as the default parameter set. NIST SP 800-227 (final, September 2025) explains how to use KEMs safely.",
    params: [
      kem("ML-KEM-512", 1, 800, 1632, 768, "fips203-sizes-512"),
      kem("ML-KEM-768", 3, 1184, 2400, 1088, "fips203-sizes-768", "NIST's recommended default"),
      kem("ML-KEM-1024", 5, 1568, 3168, 1568, "fips203-sizes-1024"),
    ],
    baseline: RSA_BASE,
  },
  {
    id: "ml-dsa", name: "ML-DSA", doc: "FIPS 204", final: true, statusText: "Final · 13 Aug 2024", statusFact: "fips204-date",
    role: "Digital signatures: prove who sent something and that it wasn't changed.",
    replaces: "RSA signatures, ECDSA and EdDSA.",
    family: "Module lattices (the same family as ML-KEM).",
    where: "The general-purpose signature: certificates, code and firmware signing, document signing. Chrome supports ML-DSA in private PKI from Chrome 150; for the public web it is building a separate quantum-resistant root store instead of adding post-quantum X.509 certificates.",
    params: [
      dsa("ML-DSA-44", 2, 1312, 2560, 2420, "fips204-sizes-44"),
      dsa("ML-DSA-65", 3, 1952, 4032, 3309, "fips204-sizes-65"),
      dsa("ML-DSA-87", 5, 2592, 4896, 4627, "fips204-sizes-87"),
    ],
    baseline: P256_BASE,
  },
  {
    id: "slh-dsa", name: "SLH-DSA", doc: "FIPS 205", final: true, statusText: "Final · 13 Aug 2024", statusFact: "fips205-date",
    role: "Digital signatures built only from hash functions.",
    replaces: "RSA and ECDSA signatures where a conservative, long-lived choice matters more than size or speed.",
    family: "Hash functions (SHA-2 or SHAKE). No lattice assumption, so it's a hedge if lattices ever fall.",
    where: "Tiny public keys but large, slow signatures. A fit for long-lived roots of trust and firmware signing. 12 parameter sets: SHA-2 and SHAKE versions of each row below ('s' = small signature, 'f' = fast signing).",
    params: [
      slh("128s", 1, 32, 7856, "fips205-sizes-128s"),
      slh("128f", 1, 32, 17088, "fips205-sizes-128f"),
      slh("192s", 3, 48, 16224, "fips205-sizes-192s"),
      slh("192f", 3, 48, 35664, "fips205-sizes-192f"),
      slh("256s", 5, 64, 29792, "fips205-sizes-256s"),
      slh("256f", 5, 64, 49856, "fips205-sizes-256f"),
    ],
    baseline: P256_BASE,
  },
  {
    id: "fn-dsa", name: "FN-DSA", doc: "FIPS 206 (planned)", final: false, statusText: "In development · no draft yet", statusFact: "fips206-status",
    role: "Digital signatures with smaller signatures than ML-DSA.",
    replaces: "RSA and ECDSA where signature size matters (e.g. certificate chains).",
    family: "NTRU lattices (derived from the Falcon algorithm).",
    where: "NIST says it is developing this standard, but as of 9 December 2026 not even a draft has been published. We don't show sizes: Falcon's competition sizes are not the standard's, and there is no official FN-DSA document to take them from.",
    params: [],
  },
  {
    id: "hqc", name: "HQC", doc: "FIPS number not yet assigned", final: false, statusText: "Selected Mar 2025 · in development", statusFact: "hqc-current-status",
    role: "Key establishment (a KEM): a backup to ML-KEM.",
    replaces: "Nothing directly. It exists so there is a non-lattice option if ML-KEM's maths is ever weakened.",
    family: "Error-correcting codes (quasi-cyclic codes), a different kind of maths from lattices.",
    where: "Selected on 11 March 2025. NIST then planned a draft in about a year and a final standard in 2027; as of 9 December 2026 no draft has appeared. No sizes shown until NIST publishes them.",
    params: [],
  },
];

export type Migration = { from: string; use: string; impact: string; to: string; transition: string; facts: string[] };

export const MIGRATIONS: Migration[] = [
  { from: "RSA (encryption / key transport)", use: "Key establishment", impact: "Broken by Shor", to: "ML-KEM-768", transition: "Hybrid key exchange: run a classical and a post-quantum exchange together, so it stays safe if either holds.", facts: ["ir8547-keyestablishment", "ir8547-ml-kem-default"] },
  { from: "Diffie–Hellman (finite field)", use: "Key establishment", impact: "Broken by Shor", to: "ML-KEM-768", transition: "Hybrid key exchange, as above.", facts: ["ir8547-keyestablishment", "fips203-date"] },
  { from: "ECDH (X25519, P-256)", use: "Key establishment", impact: "Broken by Shor", to: "ML-KEM-768", transition: "X25519MLKEM768 hybrid, already the default in Chrome since Chrome 131.", facts: ["ir8547-keyestablishment", "chrome-mlkem-tls"] },
  { from: "RSA signatures", use: "Signatures", impact: "Broken by Shor", to: "ML-DSA-65; SLH-DSA for long-lived roots and firmware", transition: "Signatures can't be harvested and decrypted later, so this can follow key exchange, but certificates live for years: plan now.", facts: ["ir8547-signatures", "fips204-date"] },
  { from: "ECDSA / EdDSA", use: "Signatures", impact: "Broken by Shor", to: "ML-DSA (FN-DSA once standardized)", transition: "Dual or composite certificates in private PKI. The public web is moving to Chrome's separate quantum-resistant root program.", facts: ["ir8547-signatures", "chrome-pq-rootstore"] },
  { from: "DSA", use: "Signatures", impact: "Broken by Shor", to: "ML-DSA", transition: "Rare in new systems: replace it rather than adding a hybrid step.", facts: ["fips204-date"] },
  { from: "AES-128", use: "Symmetric encryption", impact: "Weakened by Grover, still acceptable", to: "Keep (NIST category 1); AES-256 for long-lived secrets", transition: "No rush. Prefer AES-256 in new designs.", facts: ["ir8547-symmetric"] },
  { from: "AES-256", use: "Symmetric encryption", impact: "Weakened by Grover, still strong", to: "Keep", transition: "No change needed.", facts: ["ir8547-symmetric"] },
  { from: "3DES (TDEA)", use: "Symmetric encryption", impact: "Classically weak (112-bit), not a quantum issue", to: "AES-256", transition: "NIST disallows 112-bit symmetric standards in 2030. Fix now.", facts: ["ir8547-symmetric"] },
  { from: "SHA-1", use: "Hashing", impact: "Classically broken (collisions), not a quantum issue", to: "SHA-256 or SHA-3", transition: "Disallowed in FIPS-validated modules after 2030. Fix now.", facts: ["ir8547-symmetric"] },
];

export type Deadline = { when: string; sort: string; kind: "mandate" | "guidance" | "standard" | "industry"; who: string; what: string; applies?: string; fact: string };

export const DEADLINES: Deadline[] = [
  { when: "13 Aug 2024", sort: "2024-08-13", kind: "standard", who: "NIST", what: "FIPS 203 (ML-KEM), 204 (ML-DSA) and 205 (SLH-DSA) published as final standards.", fact: "fips203-date" },
  { when: "Sep 2024", sort: "2024-09-13", kind: "industry", who: "Google Chrome", what: "Announces that Chrome 131 switches its hybrid post-quantum key exchange to X25519 + ML-KEM-768.", fact: "chrome-mlkem-tls" },
  { when: "11 Mar 2025", sort: "2025-03-11", kind: "standard", who: "NIST", what: "HQC selected as a backup key-establishment algorithm (NIST IR 8545).", fact: "hqc-selection-date" },
  { when: "Sep 2025", sort: "2025-09-18", kind: "standard", who: "NIST", what: "SP 800-227, recommendations for using KEMs, published as final.", fact: "sp800-227-status" },
  { when: "1 Dec 2025", sort: "2025-12-01", kind: "mandate", who: "CISA (EO 14306)", what: "Deadline for CISA to publish a list of product categories that support post-quantum cryptography. OMB later cites the published list; we couldn't confirm its publication date.", applies: "US federal procurement", fact: "cisa-pqc-product-list-required" },
  { when: "14 May 2026", sort: "2026-05-14", kind: "standard", who: "NIST", what: "Additional signature 'on-ramp' moves to round 3 with 9 candidates (HAWK later withdrawn).", fact: "onramp-round" },
  { when: "24 Jun 2026", sort: "2026-06-24", kind: "mandate", who: "OMB M-26-15", what: "Federal migration phases: PQC key establishment for high-value and high-impact systems in 2028–2030, signatures in 2031, full migration by 2035.", applies: "US federal agencies", fact: "omb-m-26-15-phases" },
  { when: "Oct 2026", sort: "2026-10-27", kind: "standard", who: "NIST IR 8547 (final)", what: "Sets the end dates for quantum-vulnerable RSA, ECDSA, EdDSA, DH and ECDH: deprecated after 2030, disallowed after 2035.", fact: "ir8547-signatures" },
  { when: "Dec 2026", sort: "2026-12-01", kind: "guidance", who: "NSA (reported)", what: "A reported NSA post-quantum advisory. We could not confirm that it exists; NSA sites refused our requests.", fact: "nsa-dec2026-advisory" },
  { when: "1 Jan 2027", sort: "2027-01-01", kind: "mandate", who: "NSA CNSA 2.0", what: "Widely reported: new National Security System acquisitions should be CNSA 2.0 compliant. Not checked against NSA's own documents.", applies: "National Security Systems only", fact: "cnsa2-2027-acquisition" },
  { when: "Q1 2027 (target)", sort: "2027-03-31", kind: "industry", who: "Google Chrome", what: "Phase 2 of the quantum-resistant root program: initial public Merkle Tree Certificate bootstrapping.", fact: "chrome-pq-rootstore" },
  { when: "2027 (NIST's 2025 estimate)", sort: "2027-06-30", kind: "standard", who: "NIST", what: "Final HQC standard expected, per NIST in March 2025. No draft has appeared yet, so this may slip.", fact: "hqc-expected-final" },
  { when: "Q3 2027 (target)", sort: "2027-09-30", kind: "industry", who: "Google Chrome", what: "Launch of the Chrome Quantum-resistant Root Store, based on Merkle Tree Certificates.", fact: "chrome-pq-rootstore" },
  { when: "2 Jan 2030", sort: "2030-01-02", kind: "mandate", who: "EO 14306", what: "Federal agencies to support TLS 1.3 or a successor.", applies: "US federal agencies", fact: "cisa-pqc-product-list-required" },
  { when: "End of 2030", sort: "2030-12-30", kind: "standard", who: "NIST IR 8547", what: "Quantum-vulnerable public-key algorithms deprecated after 2030; 112-bit symmetric standards disallowed; SHA-1 disallowed in FIPS-validated modules.", fact: "ir8547-symmetric" },
  { when: "31 Dec 2030", sort: "2030-12-31", kind: "mandate", who: "EO 14412", what: "Move all high-value assets and high-impact systems to post-quantum key establishment.", applies: "US federal HVAs and high-impact systems (not National Security Systems)", fact: "eo-kem-2030" },
  { when: "31 Dec 2030", sort: "2030-12-31b", kind: "mandate", who: "EO 14412 → FAR Council", what: "The order directs a proposed FAR rule requiring covered contractors to comply with PQC FIPS by this date. A proposed rule is not yet binding.", applies: "Covered federal contractors", fact: "eo14412-far-2030" },
  { when: "31 Dec 2031", sort: "2031-12-31", kind: "mandate", who: "EO 14412", what: "Move all high-value assets and high-impact systems to post-quantum digital signatures.", applies: "US federal HVAs and high-impact systems (not National Security Systems)", fact: "eo-sig-2031" },
  { when: "2035", sort: "2035-01-01", kind: "guidance", who: "NSM-10 (2022)", what: "US goal of “mitigating as much of the quantum risk as is feasible by 2035.”", applies: "US federal systems", fact: "nsm10-2035" },
  { when: "After 2035", sort: "2035-12-31", kind: "standard", who: "NIST IR 8547", what: "Quantum-vulnerable RSA, ECDSA, EdDSA, DH and ECDH disallowed under NIST standards.", fact: "ir8547-keyestablishment" },
  { when: "2035", sort: "2035-06-30", kind: "mandate", who: "NSA CNSA 2.0", what: "Widely reported goal for National Security Systems to be quantum-resistant. Not checked against NSA's own documents.", applies: "National Security Systems only", fact: "cnsa2-2035" },
];

/** Claims we were asked to include but that official sources don't support. Shown as myth-busting, never as facts. */
export const MYTHS = [{ claim: "Chrome will distrust CA certificates with P-256 keys from 15 March 2027.", fact: "chrome-p256-distrust" }];
