// Sector profiles: what changes in the risk score and plan for a bank, a healthcare provider or a federal contractor.
// Every regulatory reference carries a status. "verified" = read in the official source on the `checked` date, with the
// quote copied from it. "unverified" = we could not read the source (reason in `note`); shown in reports, labelled, and
// never used to raise a score. Assumptions (like how long data stays sensitive) are labelled as assumptions, not law.

export type SectorId = "bank" | "healthcare" | "federal";
export type RefStatus = "verified" | "unverified";
/** Which findings a reference is relevant to. */
export type RefTopic = "key-establishment" | "signatures" | "weak-crypto" | "inventory" | "data-protection" | "contracts";

export interface RegRef {
  id: string;
  title: string;
  citation: string;
  url: string;
  status: RefStatus;
  checked: string;
  quote?: string;
  note?: string;
  topics: RefTopic[];
}

export interface SectorProfile {
  id: SectorId | "generic";
  name: string;
  /** How long data handled by this kind of organisation typically stays sensitive. An assumption, editable with --shelf-life. */
  shelfLifeYears: number;
  shelfLifeBasis: string;
  /** Planning dates the plan counts down to, each tied to a reference. */
  deadlines: { label: string; date: string; topic: RefTopic; refId: string }[];
  /** Extra points added to the risk score for this sector, with the reason shown in the report. */
  /** Each boost must cite a verified reference (enforced by a test). */
  boosts: { topic: RefTopic; points: number; reason: string; refId: string }[];
  refs: RegRef[];
}

const IR8547_URL = "https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf";
const EO14412_URL = "https://www.whitehouse.gov/presidential-actions/2026/06/securing-the-nation-against-advanced-cryptographic-attacks/";

/** Applies to every sector: NIST's own transition timeline. */
const NIST_REFS: RegRef[] = [
  {
    id: "nist-ir-8547-sig", title: "NIST IR 8547 (final): quantum-vulnerable signatures", citation: "NIST IR 8547, Table 2", url: IR8547_URL,
    status: "verified", checked: "2026-12-09", topics: ["signatures"],
    quote: "NIST will instead deprecate all quantum-vulnerable digital signature algorithms after 2030 and disallow their use under NIST standards and guidelines after 2035.",
  },
  {
    id: "nist-ir-8547-ke", title: "NIST IR 8547 (final): quantum-vulnerable key establishment", citation: "NIST IR 8547, Table 4", url: IR8547_URL,
    status: "verified", checked: "2026-12-09", topics: ["key-establishment"],
    quote: "Similar to the transition for digital signature algorithms, NIST will deprecate all quantum-vulnerable cryptography after 2030 and disallow its use under NIST standards and guidelines after 2035.",
  },
  {
    id: "nist-cmvp-140-2", title: "NIST CMVP: FIPS 140-2 modules usable for new systems until September 21, 2026",
    citation: "NIST CMVP, FIPS 140-3 transition", url: "https://csrc.nist.gov/projects/cryptographic-module-validation-program",
    status: "verified", checked: "2026-12-10", topics: ["contracts"],
    quote: "September 21, 2026 FIPS 140-2 active modules can be used until this date for new systems. After this date, FIPS 140-2 validation certificates will be moved to the Historical List.",
  },
  {
    id: "nist-fips-186-4", title: "FIPS 186-4 withdrawn, superseded by FIPS 186-5", citation: "FIPS 186-4 (withdrawn)", url: "https://csrc.nist.gov/pubs/fips/186-4/final",
    status: "verified", checked: "2026-12-10", topics: ["contracts"],
    quote: "FIPS 186-4 Withdrawn on February 03, 2024. Superseded by FIPS 186-5",
  },
];

const BANK_REFS: RegRef[] = [
  {
    id: "pci-dss-12.3.3", title: "PCI DSS v4.0.1 Requirement 12.3.3: cipher suite and protocol inventory, reviewed every 12 months",
    citation: "PCI DSS v4.0.1, Req. 12.3.3", url: "https://www.pcisecuritystandards.org/document_library/", status: "unverified", checked: "2026-12-10",
    topics: ["inventory", "weak-crypto"],
    note: "The standard's PDF sits behind the PCI SSC licence page (HTTP 403 to automated requests), so the requirement text was not read. The document library page confirms PCI DSS v4.0.1 is the current published version. Check the requirement wording yourself before citing it.",
  },
  {
    id: "dora-rts-2024-1774", title: "EU DORA RTS on ICT risk management: encryption and cryptographic controls",
    citation: "Commission Delegated Regulation (EU) 2024/1774", url: "https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng", status: "unverified", checked: "2026-12-10",
    topics: ["key-establishment", "signatures", "inventory"],
    note: "Applies to EU financial entities only. EUR-Lex answered with a bot-check page (HTTP 202, empty body), so the article text was not read. We do not claim it mentions quantum computing.",
  },
  {
    id: "g7-ceg-quantum-2024", title: "G7 Cyber Expert Group statement on planning for quantum computing risks (2024)",
    citation: "G7 Cyber Expert Group, September 2024", url: "https://home.treasury.gov/", status: "unverified", checked: "2026-12-10",
    topics: ["inventory"],
    note: "Not located: the Treasury site search returned 404 to automated requests. Non-binding guidance in any case.",
  },
];

const HEALTH_REFS: RegRef[] = [
  {
    id: "hipaa-164.312-a2iv", title: "HIPAA Security Rule: encryption and decryption of ePHI (addressable)",
    citation: "45 CFR 164.312(a)(2)(iv)", url: "https://www.ecfr.gov/current/title-45/subtitle-A/subchapter-C/part-164/subpart-C/section-164.312",
    status: "verified", checked: "2026-12-10", topics: ["data-protection", "weak-crypto"],
    quote: "(iv) Encryption and decryption (Addressable). Implement a mechanism to encrypt and decrypt electronic protected health information.",
    note: "Does not mention quantum computing or name algorithms. Relevant because weak or broken encryption undermines this safeguard.",
  },
  {
    id: "hipaa-164.312-e2ii", title: "HIPAA Security Rule: encryption of ePHI in transit (addressable)",
    citation: "45 CFR 164.312(e)(2)(ii)", url: "https://www.ecfr.gov/current/title-45/subtitle-A/subchapter-C/part-164/subpart-C/section-164.312",
    status: "verified", checked: "2026-12-10", topics: ["data-protection", "key-establishment", "weak-crypto"],
    quote: "(ii) Encryption (Addressable). Implement a mechanism to encrypt electronic protected health information whenever deemed appropriate.",
  },
  {
    id: "hhs-security-rule-nprm-2025", title: "HHS proposed rule to strengthen the HIPAA Security Rule (not final)",
    citation: "90 FR 898 (January 6, 2025), FR Doc. 2024-30983", status: "verified", checked: "2026-12-10", topics: ["data-protection"],
    url: "https://www.federalregister.gov/documents/2025/01/06/2024-30983/hipaa-security-rule-to-strengthen-the-cybersecurity-of-electronic-protected-health-information",
    quote: "The proposed modifications would revise existing standards to better protect the confidentiality, integrity, and availability of electronic protected health information (ePHI).",
    note: "Verified: title, date, citation and that it is a Proposed Rule (Federal Register API). A Federal Register search on 2026-12-10 found no final Security Rule. The full text was not reachable, so we do not quote its specific encryption proposals.",
  },
];

const FEDERAL_REFS: RegRef[] = [
  {
    id: "eo-14412-kem", title: "EO 14412: PQC key establishment for HVAs and high impact systems by Dec 31, 2030", citation: "EO 14412, Sec. 4(b)(ii)",
    url: EO14412_URL, status: "verified", checked: "2026-12-09", topics: ["key-establishment"],
    quote: "(ii)  transition all HVAs and high impact systems to use PQC for key establishment by December 31, 2030;",
    note: "Scope: federal agencies' high value assets and high impact systems, excluding National Security Systems.",
  },
  {
    id: "eo-14412-sig", title: "EO 14412: PQC signatures for HVAs and high impact systems by Dec 31, 2031", citation: "EO 14412, Sec. 4(b)(iii)",
    url: EO14412_URL, status: "verified", checked: "2026-12-09", topics: ["signatures"],
    quote: "(iii)  transition all HVAs and high impact systems to use PQC for digital signatures by December 31, 2031; and",
  },
  {
    id: "eo-14412-far", title: "EO 14412: proposed FAR rule requiring covered contractors to comply with PQC FIPS by Dec 31, 2030", citation: "EO 14412",
    url: EO14412_URL, status: "verified", checked: "2026-12-09", topics: ["key-establishment", "signatures", "inventory"],
    quote: "shall publish a proposed rule amending the Federal Acquisition Regulation (FAR) to require covered contractors to comply by December 31, 2030, with NIST’s FIPS, including all applicable FIPS incorporating PQC compliant algorithms.",
    note: "The EO directs a proposed rule. Whether it has been published, and its final text, were not checked.",
  },
  {
    id: "omb-m-26-15", title: "OMB M-26-15: Execution of the Migration to Post-Quantum Cryptography", citation: "OMB M-26-15 (June 24, 2026)",
    url: "https://www.whitehouse.gov/wp-content/uploads/2026/06/M-26-15-Execution-of-the-Migration-to-Post-Quantum-Cryptography.pdf",
    status: "verified", checked: "2026-12-09", topics: ["signatures", "inventory"],
    quote: "Phase 4 (Signature Migration – 2031): The signature migration phase should migrate to the use of PQC for digital signatures all HVAs, high impact systems, systems with highly sensitive data, and systems that an agency determines are likely to be particularly vulnerable to CRQC-based attacks.",
    note: "Applies to agencies, not directly to contractors; contractors are reached through the FAR rule.",
  },
  {
    id: "cnsa-2.0", title: "NSA CNSA 2.0 algorithm suite and timelines (National Security Systems only)", citation: "NSA CNSA 2.0",
    url: "https://media.defense.gov/2022/Sep/07/2003071834/-1/-1/0/CSA_CNSA_2.0_ALGORITHMS_.PDF", status: "unverified", checked: "2026-12-09",
    topics: ["key-establishment", "signatures"],
    note: "media.defense.gov refuses automated requests (HTTP 403), so the dates were not read. Only relevant if you build National Security Systems.",
  },
];

export const SECTORS: Record<SectorId | "generic", SectorProfile> = {
  generic: {
    id: "generic", name: "General", shelfLifeYears: 5,
    shelfLifeBasis: "Assumption: data stays sensitive for about 5 years. Set your own with --shelf-life.",
    deadlines: [
      { label: "NIST deprecates quantum-vulnerable key establishment", date: "2030-12-31", topic: "key-establishment", refId: "nist-ir-8547-ke" },
      { label: "NIST deprecates quantum-vulnerable signatures", date: "2030-12-31", topic: "signatures", refId: "nist-ir-8547-sig" },
      { label: "NIST disallows quantum-vulnerable algorithms", date: "2035-12-31", topic: "key-establishment", refId: "nist-ir-8547-ke" },
    ],
    boosts: [],
    refs: NIST_REFS,
  },
  bank: {
    id: "bank", name: "Bank / financial services", shelfLifeYears: 10,
    shelfLifeBasis: "Assumption: account, transaction and loan data stays sensitive for about 10 years. Not a legal retention period. Set your own with --shelf-life.",
    deadlines: [
      { label: "NIST deprecates quantum-vulnerable key establishment", date: "2030-12-31", topic: "key-establishment", refId: "nist-ir-8547-ke" },
      { label: "NIST deprecates quantum-vulnerable signatures", date: "2030-12-31", topic: "signatures", refId: "nist-ir-8547-sig" },
    ],
    // No score boost: the bank-specific references could not be verified, and unverified references never raise a score.
    boosts: [],
    refs: [...NIST_REFS, ...BANK_REFS],
  },
  healthcare: {
    id: "healthcare", name: "Healthcare", shelfLifeYears: 25,
    shelfLifeBasis: "Assumption: patient records stay sensitive for decades (diagnoses and genetics do not expire). 25 years is our planning figure, not a legal retention period. Set your own with --shelf-life.",
    deadlines: [
      { label: "NIST deprecates quantum-vulnerable key establishment", date: "2030-12-31", topic: "key-establishment", refId: "nist-ir-8547-ke" },
      { label: "NIST deprecates quantum-vulnerable signatures", date: "2030-12-31", topic: "signatures", refId: "nist-ir-8547-sig" },
    ],
    boosts: [
      { topic: "data-protection", points: 5, reason: "Healthcare: encryption of ePHI at rest and in transit is a HIPAA safeguard (45 CFR 164.312, verified).", refId: "hipaa-164.312-e2ii" },
    ],
    refs: [...NIST_REFS, ...HEALTH_REFS],
  },
  federal: {
    id: "federal", name: "Federal contractor", shelfLifeYears: 25,
    shelfLifeBasis: "Assumption: government data stays sensitive for about 25 years. Set your own with --shelf-life.",
    deadlines: [
      { label: "PQC key establishment for federal HVAs (EO 14412); contractor FAR rule proposed for the same date", date: "2030-12-31", topic: "key-establishment", refId: "eo-14412-kem" },
      { label: "PQC signatures for federal HVAs (EO 14412)", date: "2031-12-31", topic: "signatures", refId: "eo-14412-sig" },
    ],
    boosts: [
      { topic: "key-establishment", points: 10, reason: "Federal contractor: EO 14412 directs a FAR rule requiring PQC FIPS compliance by Dec 31, 2030 (verified).", refId: "eo-14412-far" },
      { topic: "signatures", points: 5, reason: "Federal contractor: PQC signatures for federal HVAs by Dec 31, 2031 (EO 14412, verified).", refId: "eo-14412-sig" },
    ],
    refs: [...NIST_REFS, ...FEDERAL_REFS],
  },
};

export function sectorProfile(id?: string, shelfLife?: number): SectorProfile {
  const base = SECTORS[(id as SectorId) ?? "generic"] ?? SECTORS.generic;
  if (shelfLife === undefined) return base;
  return { ...base, shelfLifeYears: shelfLife, shelfLifeBasis: `Set by you: data stays sensitive for ${shelfLife} years.` };
}

export const SECTOR_IDS = Object.keys(SECTORS).filter((k) => k !== "generic") as SectorId[];
