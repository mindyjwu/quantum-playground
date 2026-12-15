import { sha256Hex } from "../hash.ts";
import { BRAND } from "../brand.ts";
import { assessDependencies, purlOf, STATE_TEXT } from "../deps/assess.ts";
import type { Algo, Finding, ScanResult } from "../types.ts";

/** CycloneDX 1.7 Cryptographic Bill of Materials. Validated against the official schema in tests. */
export const CBOM_SPEC = "1.7";

const FAMILY: Record<string, string> = {
  ECDSA: "ECDSA", ECDH: "ECDH", EdDSA: "EdDSA", DSA: "DSA", FFDH: "FFDH", "ML-KEM": "ML-KEM", "ML-DSA": "ML-DSA", "SLH-DSA": "SLH-DSA",
  AES: "AES", "3DES": "3DES", DES: "DES", RC4: "RC4", Blowfish: "Blowfish", ChaCha20: "ChaCha20", MD5: "MD5", "SHA-1": "SHA-1", "SHA-2": "SHA-2", "SHA-3": "SHA-3", HMAC: "HMAC", SM2: "SM2",
};
function family(a: Algo): string | undefined {
  if (a.base === "RSA") {
    if (a.primitive === "signature") return a.padding === "pss" ? "RSASSA-PSS" : "RSASSA-PKCS1";
    if (a.padding === "oaep") return "RSAES-OAEP";
    if (a.padding === "pkcs1v15") return "RSAES-PKCS1";
    return undefined;
  }
  return FAMILY[a.base];
}

/** NIST PQC security category (0 = broken by a quantum computer). Values from FIPS 203/204 and NIST IR 8547 Table 6. */
function nistQuantumLevel(a: Algo): number | undefined {
  if (["RSA", "ECDSA", "EC", "ECDH", "EdDSA", "DSA", "FFDH", "SM2", "PK-SIG"].includes(a.base)) return 0;
  const p = Number(a.name.match(/-(\d+)$/)?.[1]);
  if (a.base === "ML-KEM") return ({ 512: 1, 768: 3, 1024: 5 } as Record<number, number>)[p];
  if (a.base === "ML-DSA") return ({ 44: 2, 65: 3, 87: 5 } as Record<number, number>)[p];
  if (a.base === "AES" && a.keySize) return ({ 128: 1, 192: 3, 256: 5 } as Record<number, number>)[a.keySize];
  return undefined;
}
/** Classical strength in bits (NIST SP 800-57 Part 1 equivalences). */
function classicalLevel(a: Algo): number | undefined {
  const k = a.keySize;
  if (!k) return undefined;
  if (a.base === "RSA" || a.base === "FFDH" || a.base === "DSA") return k >= 15360 ? 256 : k >= 7680 ? 192 : k >= 3072 ? 128 : k >= 2048 ? 112 : k >= 1024 ? 80 : undefined;
  if (["EC", "ECDSA", "ECDH", "EdDSA"].includes(a.base)) return Math.floor(k / 2) - (k === 255 ? -1 : 0);
  if (a.base === "AES") return k;
  if (a.base === "3DES") return 112;
  return undefined;
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const ext = (f: string) => f.match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase();
const props = (f: Finding) => [
  { name: `${BRAND.cli}:risk`, value: f.risk },
  { name: `${BRAND.cli}:quantumVulnerable`, value: String(f.quantumVulnerable) },
  { name: `${BRAND.cli}:classicallyWeak`, value: String(f.classicallyWeak) },
  ...(f.replacement ? [{ name: `${BRAND.cli}:replacement`, value: f.replacement }] : []),
];
const occurrence = (f: Finding) => ({ location: f.file, line: f.line, additionalContext: `${f.ruleId} (${f.confidence} confidence)` });

function algorithmComponent(a: Algo, ref: string) {
  const ap: Record<string, unknown> = { primitive: a.primitive, executionEnvironment: "unknown", implementationPlatform: "unknown" };
  const fam = family(a);
  if (fam) ap.algorithmFamily = fam;
  const param = a.name.match(/-(\d+)$/)?.[1] ?? (a.keySize ? String(a.keySize) : undefined);
  if (param) ap.parameterSetIdentifier = param;
  if (a.curve) ap.ellipticCurve = a.curve;
  if (a.mode && ["cbc", "ecb", "ccm", "gcm", "cfb", "ofb", "ctr"].includes(a.mode)) ap.mode = a.mode;
  if (a.padding && ["pkcs5", "pkcs7", "pkcs1v15", "oaep", "raw"].includes(a.padding)) ap.padding = a.padding;
  const cl = classicalLevel(a);
  if (cl !== undefined) ap.classicalSecurityLevel = cl;
  const ql = nistQuantumLevel(a);
  if (ql !== undefined) ap.nistQuantumSecurityLevel = ql;
  return { type: "cryptographic-asset", "bom-ref": ref, name: a.name, cryptoProperties: { assetType: "algorithm", algorithmProperties: ap } };
}

export function toCbom(r: ScanResult, opts: { serial?: string } = {}) {
  const components = new Map<string, Record<string, any>>();
  const algoRef = (a: Algo) => {
    const ref = `crypto/algorithm/${slug(a.name)}`;
    if (!components.has(ref)) components.set(ref, { ...algorithmComponent(a, ref), evidence: { occurrences: [] as unknown[] }, properties: [] as unknown[] });
    return ref;
  };

  /** Reference an algorithm from a protocol or key, and record this location as evidence for it too. */
  const linked = (f: Finding) => { const ref = algoRef(f.algorithm!); components.get(ref)!.evidence.occurrences.push(occurrence(f)); return ref; };

  // Contract clauses are obligations, not deployed cryptographic assets, so they are not part of the CBOM.
  for (const f of r.findings.filter((x) => x.detector !== "contract")) {
    if (f.asset === "algorithm" && f.algorithm) {
      const c = components.get(algoRef(f.algorithm))!;
      c.evidence.occurrences.push(occurrence(f));
      if (!c.properties.length) c.properties = props(f);
    } else if (f.asset === "certificate" && f.cert) {
      const ref = `crypto/certificate/${sha256Hex(f.cert.subject + f.cert.serial).slice(0, 12)}`;
      const existing = components.get(ref);
      if (existing) { existing.evidence.occurrences.push(occurrence(f)); continue; }
      const keyRef = algoRef(f.cert.publicKey);
      const sigRef = algoRef(f.cert.signatureAlgorithm);
      for (const r2 of [keyRef, sigRef]) components.get(r2)!.evidence.occurrences.push(occurrence(f));
      components.set(ref, {
        type: "cryptographic-asset", "bom-ref": ref, name: f.cert.subject.match(/CN=([^,]+)/)?.[1] ?? f.cert.subject,
        cryptoProperties: { assetType: "certificate", certificateProperties: {
          serialNumber: f.cert.serial, subjectName: f.cert.subject, issuerName: f.cert.issuer, notValidBefore: f.cert.notBefore, notValidAfter: f.cert.notAfter,
          certificateFormat: "X.509", ...(ext(f.file) ? { certificateFileExtension: ext(f.file) } : {}),
          relatedCryptographicAssets: [{ type: "publicKey", ref: keyRef }, { type: "algorithm", ref: sigRef }],
        } },
        evidence: { occurrences: [occurrence(f)] }, properties: props(f),
      });
    } else if (f.asset === "protocol" && f.protocol) {
      const ref = `crypto/protocol/${f.id}`;
      const groups = f.protocol.groups ?? [];
      components.set(ref, {
        type: "cryptographic-asset", "bom-ref": ref, name: `${f.protocol.type.toUpperCase()} (${f.file}:${f.line})`,
        cryptoProperties: { assetType: "protocol", protocolProperties: {
          type: f.protocol.type,
          ...(f.protocol.versions?.length ? { version: f.protocol.versions.map((v) => v.replace(/^\D+/, "")).join(", ") } : {}),
          ...(f.protocol.cipherSuites?.length || groups.length ? { cipherSuites: [{ ...(f.protocol.cipherSuites?.length ? { name: f.protocol.cipherSuites.join(":") } : {}), ...(groups.length ? { tlsGroups: groups } : {}) }] } : {}),
          ...(f.algorithm ? { relatedCryptographicAssets: [{ type: "algorithm", ref: linked(f) }] } : {}),
        } },
        evidence: { occurrences: [occurrence(f)] }, properties: props(f),
      });
    } else if (f.asset === "related-crypto-material" && f.material) {
      const ref = `crypto/material/${f.id}`;
      components.set(ref, {
        type: "cryptographic-asset", "bom-ref": ref, name: `${f.material.type} (${f.file}:${f.line})`,
        cryptoProperties: { assetType: "related-crypto-material", relatedCryptoMaterialProperties: {
          type: f.material.type, ...(f.material.size ? { size: f.material.size } : {}),
          ...(f.algorithm ? { relatedCryptographicAssets: [{ type: "algorithm", ref: linked(f) }] } : {}),
        } },
        evidence: { occurrences: [occurrence(f)] }, properties: props(f),
      });
    }
  }
  // Crypto libraries and runtimes the project depends on, with what post-quantum cryptography each version can do.
  for (const l of assessDependencies(r.dependencies ?? [])) {
    const [group, name] = l.ecosystem === "maven" ? l.name.split(":") : [undefined, l.name];
    const purl = purlOf(l);
    const ref = `${l.kind}/${l.ecosystem}/${l.name}`;
    components.set(ref, {
      type: l.kind === "runtime" ? "platform" : "library", "bom-ref": ref, ...(group ? { group } : {}), name: l.kind === "runtime" ? l.display : name,
      ...(l.version ? { version: l.exact ? l.version : `>=${l.version}` } : {}), ...(purl ? { purl } : {}),
      evidence: { occurrences: l.locations.map((x) => ({ location: x.file, line: x.line, ...(x.version ? { additionalContext: `version ${x.version}${x.basis ? ` (${x.basis})` : ""}` } : {}) })) },
      properties: [
        { name: `${BRAND.cli}:pqcStatus`, value: STATE_TEXT[l.state] },
        { name: `${BRAND.cli}:pqcCapabilities`, value: l.available.map((a) => a.cap).join(", ") || "none" },
        ...(l.upgradeTo ? [{ name: `${BRAND.cli}:pqcUpgradeTo`, value: l.upgradeTo }] : []),
        { name: `${BRAND.cli}:pqcSource`, value: `${l.source} (checked ${l.checked})` },
      ],
    });
  }
  return {
    $schema: "http://cyclonedx.org/schema/bom-1.7.schema.json",
    bomFormat: "CycloneDX", specVersion: CBOM_SPEC, serialNumber: `urn:uuid:${opts.serial ?? globalThis.crypto.randomUUID()}`, version: 1,
    metadata: {
      timestamp: r.startedAt,
      tools: { components: [{ type: "application", name: BRAND.name, version: BRAND.version }] },
      component: { type: r.image ? "container" : "application", "bom-ref": "scanned-root", name: r.root },
    },
    components: [...components.values()].map((c): Record<string, any> => {
      const { properties, evidence, ...rest } = c;
      return { ...rest, ...(evidence?.occurrences?.length ? { evidence } : {}), ...(properties?.length ? { properties } : {}) };
    }),
  };
}
