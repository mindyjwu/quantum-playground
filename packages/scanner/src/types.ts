import type { ImageInfo } from "./image/types.ts";
import type { Dependency } from "./deps/parse.ts";
export type Primitive =
  | "pke" | "signature" | "kem" | "key-agree" | "hash" | "mac" | "block-cipher" | "stream-cipher" | "ae" | "kdf" | "drbg" | "other" | "unknown";

/** One cryptographic algorithm as found in code or config. */
export interface Algo {
  /** Display name, e.g. "RSA-2048", "ECDSA P-256", "AES-256-GCM", "SHA-1". */
  name: string;
  /** Base algorithm, e.g. "RSA", "ECDSA", "AES", "SHA-1", "ML-KEM". */
  base: string;
  primitive: Primitive;
  keySize?: number;
  /** Curve as a CycloneDX ellipticCurvesEnum value where known, e.g. "nist/P-256". */
  curve?: string;
  mode?: string;
  padding?: string;
}

export type Risk = "secret-exposed" | "classically-weak" | "quantum-vulnerable" | "contract-gap" | "quantum-weakened" | "hybrid" | "quantum-safe" | "info";
export type Confidence = "high" | "medium" | "low";
export type AssetType = "algorithm" | "certificate" | "protocol" | "related-crypto-material";

export interface CertInfo {
  subject: string; issuer: string; serial: string; notBefore: string; notAfter: string;
  signatureAlgorithm: Algo; publicKey: Algo; selfSigned: boolean;
  /** Live probes only: whether the certificate verified against the default trust store. */
  trusted?: boolean;
}
export interface ProtocolInfo { type: "tls" | "ssh" | "ipsec" | "ike" | "other"; versions?: string[]; cipherSuites?: string[]; groups?: string[] }
/** Where a contract finding sits. `line` on the finding is the paragraph number across the document. */
export interface ContractInfo { page: number; clause?: string; counterparty?: string; kind: string }
export interface MaterialInfo { type: "private-key" | "public-key" | "secret-key" | "password" | "token" | "credential"; size?: number }

export interface Finding {
  /** Stable id: same rule, file, line and text gives the same id across runs. */
  id: string;
  ruleId: string;
  /** e.g. "code/python", "config/nginx", "x509", "secrets". */
  detector: string;
  /** Path relative to the scan root, with forward slashes. */
  file: string;
  line: number;
  /** The matching line, with secrets masked. Never contains raw secret material. */
  snippet: string;
  asset: AssetType;
  algorithm?: Algo;
  cert?: CertInfo;
  protocol?: ProtocolInfo;
  material?: MaterialInfo;
  contract?: ContractInfo;
  quantumVulnerable: boolean;
  classicallyWeak: boolean;
  /** Worst applicable risk, for sorting and summaries. */
  risk: Risk;
  confidence: Confidence;
  /** Plain-language explanation of what was found and why it matters. */
  message: string;
  /** Suggested replacement, if any. */
  replacement?: string;
}

export interface ScanResult {
  tool: { name: string; version: string };
  root: string;
  startedAt: string;
  filesScanned: number;
  filesSkipped: number;
  findings: Finding[];
  /** Documents that could not be analysed (e.g. a scanned PDF with no text), with the reason. */
  warnings?: { file: string; message: string }[];
  contractsScanned?: number;
  /** Packages and runtime versions read from manifests and lockfiles (see deps/). */
  dependencies?: Dependency[];
  /** Live servers checked with `qsafe probe` or `--probe`: how many were listed and how many answered. */
  live?: { probed: number; reachable: number };
  /** Set when a saved container image was scanned (`qsafe scan app.tar`). */
  image?: ImageInfo;
}
