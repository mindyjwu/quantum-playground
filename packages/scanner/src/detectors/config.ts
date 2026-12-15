import { A, algoFinding, assess, curve, normHash, riskOf } from "../catalog.ts";
import { snippet } from "../redact.ts";
import type { Algo, Confidence, Finding, ProtocolInfo } from "../types.ts";
import { tls } from "./code.ts";
import { hooks } from "./hooks.ts";

type F = Omit<Finding, "id">;
interface Line { n: number; raw: string; shown: string }

const isHybridGroup = (g: string) => /mlkem|kyber|sntrup|frodo|hqc/i.test(g);
const WEAK_TLS = new Set(["SSLv2", "SSLv3", "TLS1.0", "TLS1.1"]);

function proto(p: {
  ruleId: string; detector: string; file: string; l: Line; protocol: ProtocolInfo; qv: boolean; weak: boolean; hybrid?: boolean;
  message: string; replacement?: string; confidence?: Confidence; algorithm?: Algo;
}): F {
  return {
    ruleId: p.ruleId, detector: p.detector, file: p.file, line: p.l.n, snippet: snippet(p.l.shown), asset: "protocol",
    protocol: p.protocol, algorithm: p.algorithm, quantumVulnerable: p.qv, classicallyWeak: p.weak,
    risk: riskOf({ quantumVulnerable: p.qv, classicallyWeak: p.weak, hybrid: p.hybrid }), confidence: p.confidence ?? "high",
    message: p.message, replacement: p.replacement,
  };
}
const algo = (ruleId: string, detector: string, file: string, l: Line, a: Algo, confidence: Confidence = "high", message?: string): F =>
  algoFinding({ ruleId, detector, file, line: l.n, snippet: snippet(l.shown), algo: a, confidence, message });

/** A list of TLS/SSH/IKE groups: hybrid if any post-quantum group is offered, quantum-vulnerable otherwise. */
function groups(ruleId: string, detector: string, file: string, l: Line, type: ProtocolInfo["type"], list: string[], what: string): F {
  const hybrid = list.some(isHybridGroup);
  const weakGroups = list.filter((g) => /modp(768|1024|1536)\b|^dh(1|2|5)$|diffie-hellman-group1-|diffie-hellman-group14-sha1|secp192|prime192/i.test(g));
  return proto({
    ruleId, detector, file, l, protocol: { type, groups: list }, qv: !hybrid, weak: weakGroups.length > 0, hybrid,
    message: hybrid
      ? `${what} offers a post-quantum hybrid group (${list.filter(isHybridGroup).join(", ")}). Clients that support it get quantum-resistant key exchange.${weakGroups.length ? ` Also offers weak groups: ${weakGroups.join(", ")}.` : ""}`
      : `${what} uses only classical groups (${list.join(", ")}), which Shor's algorithm breaks. Recorded sessions could be decrypted later.${weakGroups.length ? ` ${weakGroups.join(", ")} ${weakGroups.length > 1 ? "are" : "is"} already weak today.` : ""}`,
    replacement: hybrid ? undefined : type === "ssh" ? "Add mlkem768x25519-sha256 (OpenSSH 9.9+) first in KexAlgorithms" : type === "ipsec" || type === "ike" ? "Add an ML-KEM additional key exchange (RFC 9370), e.g. ke1_mlkem768 in strongSwan 6" : "Put X25519MLKEM768 first in the groups list (needs OpenSSL 3.5+ or BoringSSL)",
  });
}

function tlsVersions(ruleId: string, detector: string, file: string, l: Line, versions: string[], confidence: Confidence = "high"): F {
  const algos = versions.map((v) => tls(v));
  const weak = algos.filter((a) => WEAK_TLS.has(a.base));
  return proto({
    ruleId, detector, file, l, protocol: { type: "tls", versions: algos.map((a) => a.name) }, qv: false, weak: weak.length > 0, confidence,
    message: weak.length ? `Allows ${weak.map((a) => a.name).join(", ")}, which ${weak.length > 1 ? "are" : "is"} deprecated and weak today. This is separate from quantum risk.` : `Allows ${algos.map((a) => a.name).join(", ")}.`,
    replacement: weak.length ? "TLS 1.2 and 1.3 only" : undefined,
  });
}

/** OpenSSL cipher strings (nginx ssl_ciphers, Apache SSLCipherSuite, OpenSSL CipherString). */
function cipherString(ruleId: string, detector: string, file: string, l: Line, spec: string): F {
  const tokens = spec.split(/[:,\s]+/).filter((t) => t && !/^[!-]/.test(t));
  const weak = tokens.filter((t) => /(^|-)(3DES|DES|RC4|MD5|NULL|EXPORT|EXP|ADH|AECDH|aNULL|eNULL|DES-CBC3)(-|$)/i.test(t) || /^(LOW|MEDIUM)$/.test(t));
  const kx = tokens.some((t) => /ECDHE|DHE|EDH|^RSA$|kRSA|^AES|^DES|^CAMELLIA|^HIGH$|^DEFAULT$|^ALL$/i.test(t));
  const staticRsa = tokens.filter((t) => /^(AES|DES|CAMELLIA|SEED|IDEA|RC4)[\w-]*$|^RSA$|kRSA/i.test(t));
  return proto({
    ruleId, detector, file, l, protocol: { type: "tls", cipherSuites: tokens }, qv: kx || tokens.length > 0, weak: weak.length > 0,
    message: [
      `TLS 1.2 cipher list (${tokens.length} entr${tokens.length === 1 ? "y" : "ies"}). Its key exchange (ECDHE, DHE or RSA) is broken by Shor's algorithm; TLS 1.2 has no post-quantum option.`,
      staticRsa.length ? `Includes static-RSA key exchange (${staticRsa.slice(0, 3).join(", ")}), which also lacks forward secrecy.` : "",
      weak.length ? `Weak today: ${weak.join(", ")}.` : "",
    ].filter(Boolean).join(" "),
    replacement: "Prefer TLS 1.3 with a hybrid ML-KEM group; drop weak suites",
  });
}

function apacheProtocols(spec: string): string[] {
  const all = ["TLSv1", "TLSv1.1", "TLSv1.2", "TLSv1.3"];
  const on = new Set<string>();
  for (const t of spec.split(/\s+/).filter(Boolean)) {
    const sign = t[0] === "-" ? "-" : "+";
    const name = t.replace(/^[+-]/, "");
    const names = /^all$/i.test(name) ? all : [name];
    for (const n of names) (sign === "-" ? on.delete(n) : on.add(n));
  }
  return [...on];
}

// ---------------- TLS servers: nginx, Apache, OpenSSL config ----------------
function scanTlsServer(file: string, lines: Line[]): F[] {
  const out: F[] = [];
  const D = "config/tls";
  for (const l of lines) {
    const s = l.raw.replace(/#.*$/, "").trim();
    let m: RegExpMatchArray | null;
    if ((m = s.match(/^ssl_protocols\s+([^;]+);?/))) out.push(tlsVersions("nginx.ssl_protocols", "config/nginx", file, l, m[1].trim().split(/\s+/)));
    else if ((m = s.match(/^(?:proxy_)?ssl_ciphers\s+["']?([^;"']+)["']?;?/))) out.push(cipherString("nginx.ssl_ciphers", "config/nginx", file, l, m[1]));
    else if ((m = s.match(/^ssl_(?:ecdh_curve|conf_command\s+(?:Groups|Curves))\s+([^;]+);?/))) {
      const list = m[1].trim().split(/[:\s]+/).filter(Boolean);
      if (!(list.length === 1 && list[0] === "auto")) out.push(groups("nginx.ssl_ecdh_curve", "config/nginx", file, l, "tls", list, "TLS key exchange"));
    } else if ((m = s.match(/^ssl_dhparam\s+([^;]+);?/))) out.push(algo("nginx.ssl_dhparam", "config/nginx", file, l, A.dh(Number(m[1].match(/(\d{3,4})/)?.[1]) || undefined), "medium", "Finite-field Diffie-Hellman parameters configured for TLS."));
    else if ((m = s.match(/^SSLProtocol\s+(.+)$/i))) out.push(tlsVersions("apache.SSLProtocol", "config/apache", file, l, apacheProtocols(m[1]), /\ball\b/i.test(m[1]) ? "medium" : "high"));
    else if ((m = s.match(/^(?:SSL|SSLProxy)CipherSuite\s+(?:(?:SSL|TLSv1\.3)\s+)?["']?([^"']+)["']?$/i))) out.push(cipherString("apache.SSLCipherSuite", "config/apache", file, l, m[1]));
    else if ((m = s.match(/^SSLOpenSSLConfCmd\s+(?:Curves|Groups)\s+["']?([^"']+)["']?$/i))) out.push(groups("apache.groups", "config/apache", file, l, "tls", m[1].split(/[:\s]+/).filter(Boolean), "TLS key exchange"));
    else if ((m = s.match(/^(?:Groups|Curves)\s*=\s*(.+)$/))) out.push(groups("openssl.groups", "config/openssl", file, l, "tls", m[1].split(/[:,\s]+/).filter(Boolean), "OpenSSL TLS key exchange"));
    else if ((m = s.match(/^CipherString\s*=\s*(.+)$/))) out.push(cipherString("openssl.CipherString", "config/openssl", file, l, m[1]));
    else if ((m = s.match(/^MinProtocol\s*=\s*(\S+)/))) out.push(tlsVersions("openssl.MinProtocol", "config/openssl", file, l, [m[1]]));
    else if ((m = s.match(/^default_bits\s*=\s*(\d{3,5})/))) out.push(algo("openssl.default_bits", "config/openssl", file, l, A.rsa(Number(m[1])), "high", "Default RSA size for keys created with `openssl req`."));
    else if ((m = s.match(/^default_md\s*=\s*(md5|sha1|sha256|sha384|sha512)\b/i))) out.push(algo("openssl.default_md", "config/openssl", file, l, A.hash(m[1]), "high", "Default hash for certificate requests and signatures."));
  }
  void D;
  return out;
}

// ---------------- SSH ----------------
const SSH_KEX_WEAK = /diffie-hellman-group1-sha1|diffie-hellman-group14-sha1|diffie-hellman-group-exchange-sha1/;
function scanSsh(file: string, lines: Line[]): F[] {
  const out: F[] = [];
  const D = "config/ssh";
  for (const l of lines) {
    const s = l.raw.replace(/#.*$/, "").trim();
    const m = s.match(/^(\w+)\s+(.+)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const list = m[2].split(",").map((x) => x.trim().replace(/^[+\-^]/, "")).filter(Boolean);
    if (key === "kexalgorithms") {
      const f = groups("ssh.KexAlgorithms", D, file, l, "ssh", list, "SSH key exchange");
      if (list.some((x) => SSH_KEX_WEAK.test(x))) { f.classicallyWeak = true; f.risk = "classically-weak"; f.message += " SHA-1 based or 1024-bit groups are weak today."; }
      out.push(f);
    } else if (["hostkeyalgorithms", "pubkeyacceptedalgorithms", "pubkeyacceptedkeytypes", "casignaturealgorithms"].includes(key)) {
      const weak = list.filter((x) => /^ssh-rsa$|^ssh-dss|ssh-rsa-cert-v01/.test(x));
      const pq = list.some((x) => /mldsa|ml-dsa|sphincs|slh/i.test(x));
      out.push(proto({ ruleId: `ssh.${m[1]}`, detector: D, file, l, protocol: { type: "ssh", cipherSuites: list }, qv: !pq, weak: weak.length > 0, hybrid: pq,
        message: `SSH signature algorithms (${list.join(", ")}): RSA, ECDSA and Ed25519 are all broken by Shor's algorithm.${weak.length ? ` ${weak.join(", ")} use${weak.length === 1 ? "s" : ""} SHA-1 or DSA and ${weak.length === 1 ? "is" : "are"} weak today.` : ""}`,
        replacement: "No post-quantum SSH signatures are standardized yet; drop ssh-rsa/ssh-dss now and track OpenSSH releases" }));
    } else if (key === "ciphers") {
      const weak = list.filter((x) => /3des|arcfour|blowfish|cast128|-cbc$/.test(x));
      out.push(proto({ ruleId: "ssh.Ciphers", detector: D, file, l, protocol: { type: "ssh", cipherSuites: list }, qv: false, weak: weak.length > 0,
        message: weak.length ? `SSH ciphers include weak options: ${weak.join(", ")}.` : `SSH ciphers: ${list.join(", ")}. Symmetric ciphers are only mildly affected by quantum computers.`,
        replacement: weak.length ? "chacha20-poly1305@openssh.com, aes256-gcm@openssh.com" : undefined }));
    } else if (key === "macs") {
      const weak = list.filter((x) => /md5|-96/.test(x));
      if (weak.length) out.push(proto({ ruleId: "ssh.MACs", detector: D, file, l, protocol: { type: "ssh", cipherSuites: list }, qv: false, weak: true, message: `SSH MACs include weak options: ${weak.join(", ")}.`, replacement: "hmac-sha2-256-etm@openssh.com" }));
    } else if (key === "hostkey") {
      const p = m[2].trim();
      const a = /_rsa_/.test(p) ? A.rsa() : /_dsa_/.test(p) ? A.dsa(1024) : /_ecdsa_/.test(p) ? A.ecdsa() : /_ed25519_/.test(p) ? A.ed25519() : null;
      if (a) out.push(algo("ssh.HostKey", D, file, l, a, "medium", `SSH host key (${p.split("/").pop()}).`));
    }
  }
  return out;
}

// ---------------- VPN: IPsec (strongSwan, Libreswan), OpenVPN, WireGuard ----------------
const DH_IDS: Record<string, string> = { dh1: "modp768", dh2: "modp1024", dh5: "modp1536", dh14: "modp2048", dh15: "modp3072", dh16: "modp4096", dh19: "ecp256", dh20: "ecp384", dh21: "ecp521", dh31: "curve25519", dh32: "curve448" };
function ipsecProposal(ruleId: string, file: string, l: Line, spec: string): F[] {
  const toks = spec.toLowerCase().replace(/!$/, "").split(/[-,;:+\s]+/).map((t) => DH_IDS[t] ?? t).filter(Boolean);
  const grp = toks.filter((t) => /^(ke\d_)?(modp\d+|ecp\d+|x25519|curve25519|x448|curve448|mlkem\d+|kyber\d*)$/.test(t));
  const weakSym = toks.filter((t) => /^(3des|des|md5|blowfish|cast128)$/.test(t));
  const out: F[] = [];
  if (grp.length) {
    const f = groups(ruleId, "config/ipsec", file, l, "ike", grp, "IPsec/IKE key exchange");
    if (weakSym.length) { f.classicallyWeak = true; f.risk = "classically-weak"; f.message += ` Weak today: ${weakSym.join(", ")}.`; }
    out.push(f);
  } else if (weakSym.length) {
    out.push(proto({ ruleId, detector: "config/ipsec", file, l, protocol: { type: "ipsec", cipherSuites: toks }, qv: false, weak: true, message: `IPsec proposal uses weak algorithms: ${weakSym.join(", ")}.`, replacement: "aes256gcm16 with sha256 or better" }));
  }
  return out;
}
function scanVpn(file: string, lines: Line[], text: string): F[] {
  const out: F[] = [];
  const isOvpn = /\.ovpn$/i.test(file) || /^\s*(client|dev\s+tun|dev\s+tap|remote\s+\S+)\s*$/m.test(text);
  const isWg = /^\s*\[Interface\]/m.test(text) && /^\s*PrivateKey\s*=/m.test(text);
  for (const l of lines) {
    const s = l.raw.replace(/#.*$/, "").trim();
    let m: RegExpMatchArray | null;
    if ((m = s.match(/^(ike|esp|ah|phase2alg|proposals|esp_proposals|ah_proposals)\s*=\s*(.+)$/i))) out.push(...ipsecProposal(`ipsec.${m[1].toLowerCase()}`, file, l, m[2]));
    else if (isOvpn && (m = s.match(/^(cipher|data-ciphers|data-ciphers-fallback|ncp-ciphers)\s+(\S+)/))) {
      const list = m[2].split(":");
      const weak = list.filter((c) => /^(bf|des|rc2|cast|desx|des-ede)/i.test(c));
      out.push(proto({ ruleId: `openvpn.${m[1]}`, detector: "config/openvpn", file, l, protocol: { type: "tls", cipherSuites: list }, qv: false, weak: weak.length > 0,
        message: weak.length ? `OpenVPN data cipher ${weak.join(", ")} is weak today (64-bit block, Sweet32).` : `OpenVPN data ciphers: ${list.join(", ")}.`, replacement: weak.length ? "AES-256-GCM" : undefined }));
    } else if (isOvpn && (m = s.match(/^tls-version-min\s+(\S+)/))) out.push(tlsVersions("openvpn.tls-version-min", "config/openvpn", file, l, [m[1]]));
    else if (isOvpn && (m = s.match(/^dh\s+(\S+)/)) && m[1] !== "none") out.push(algo("openvpn.dh", "config/openvpn", file, l, A.dh(Number(m[1].match(/(\d{3,4})/)?.[1]) || undefined), "medium", "OpenVPN uses finite-field Diffie-Hellman for its TLS control channel."));
    else if (isOvpn && (m = s.match(/^ecdh-curve\s+(\S+)/))) out.push(algo("openvpn.ecdh-curve", "config/openvpn", file, l, A.ecdh(curve(m[1])), "high", "OpenVPN control channel key exchange."));
    else if (isOvpn && (m = s.match(/^auth\s+(md5|sha1|sha256|sha512)\b/i))) out.push(algo("openvpn.auth", "config/openvpn", file, l, A.hmac(m[1]), "high", "OpenVPN packet authentication."));
  }
  if (isWg) {
    const iface = lines.find((l) => /^\s*\[Interface\]/.test(l.raw))!;
    const psk = /^\s*PresharedKey\s*=/m.test(text);
    out.push(proto({ ruleId: "wireguard.handshake", detector: "config/wireguard", file, l: iface, protocol: { type: "other", groups: ["X25519"] }, algorithm: A.x25519(), qv: !psk, weak: false, hybrid: psk, confidence: "high",
      message: psk ? "WireGuard handshake uses X25519, combined with a pre-shared key. If the PSK is distributed out of band, recorded traffic stays protected against a future quantum computer."
        : "WireGuard handshake uses X25519, which Shor's algorithm breaks. Recorded tunnels could be decrypted later.",
      replacement: psk ? undefined : "Add a PresharedKey per peer (distributed out of band) for post-quantum protection" }));
  }
  return out;
}

// ---------------- Cloud KMS and certificates: Terraform and CloudFormation ----------------
function kmsSpec(v: string): Algo | null {
  let m: RegExpMatchArray | null;
  if ((m = v.match(/^RSA_(\d{4})$/))) return A.rsa(Number(m[1]));
  if ((m = v.match(/^ECC_NIST_P(\d{3})$/))) return A.ec(`nist/P-${m[1]}`);
  if (v === "ECC_SECG_P256K1") return A.ec("secg/secp256k1");
  if (v === "SYMMETRIC_DEFAULT") return A.aes(256, "gcm");
  if ((m = v.match(/^HMAC_(\d{3})$/))) return A.hmac(`SHA${m[1]}`);
  if (v === "SM2") return { name: "SM2", base: "SM2", primitive: "signature" };
  if ((m = v.match(/^ML_DSA_(\d+)$/))) return A.mldsa(Number(m[1]));
  if ((m = v.match(/^RSA_(\d{4})$|^EC_(prime256v1|secp384r1|secp521r1)$/))) return m[1] ? A.rsa(Number(m[1])) : A.ec(curve(m[2]));
  return null;
}
function gcpAlgo(v: string): Algo | null {
  let m: RegExpMatchArray | null;
  if ((m = v.match(/^RSA_(?:SIGN|DECRYPT)_\w*?(\d{4})/))) return A.rsa(Number(m[1]), /SIGN/.test(v) ? "signature" : "pke");
  if ((m = v.match(/^EC_SIGN_(P256|P384|SECP256K1)/))) return A.ecdsa(curve(m[1]));
  if (v === "GOOGLE_SYMMETRIC_ENCRYPTION") return A.aes(256, "gcm");
  if ((m = v.match(/ML_DSA_(\d+)/))) return A.mldsa(Number(m[1]));
  if (/SLH_DSA/.test(v)) return A.slhdsa();
  if ((m = v.match(/^HMAC_SHA(\d+)/))) return A.hmac(`SHA${m[1]}`);
  return null;
}
const LEGACY_ELB = /ELBSecurityPolicy-(2015-05|2016-08|TLS-1-0-2015-04|TLS-1-1-2017-01)\b/;

function scanIac(file: string, lines: Line[], text: string): F[] {
  const out: F[] = [];
  const isTf = /\.tf$/i.test(file);
  const isCfn = !isTf && /AWSTemplateFormatVersion|AWS::[A-Za-z]+::/.test(text);
  if (!isTf && !isCfn) return out;
  const D = isTf ? "config/terraform" : "config/cloudformation";
  let res = "";
  const near = (i: number, re: RegExp, n = 12) => { for (let k = i; k < Math.min(lines.length, i + n); k++) { const r = lines[k].raw.match(re); if (r) return r; if (k > i && /^\s*resource\s+"/.test(lines[k].raw)) break; } return null; };
  lines.forEach((l, i) => {
    const s = l.raw.replace(/(^|\s)#.*$/, "").trim();
    let m: RegExpMatchArray | null;
    if ((m = s.match(/^resource\s+"(\w+)"/))) { res = m[1]; return; }
    if ((m = s.match(/^"?(?:customer_master_key_spec|key_spec|KeySpec)"?\s*[:=]\s*"?([A-Z0-9_]+)"?/))) {
      const a = kmsSpec(m[1]);
      if (a) out.push(algo("kms.key_spec", D, file, l, a, "high", `Cloud KMS key (${m[1]}).`));
    } else if ((m = s.match(/^"?(?:key_algorithm|KeyAlgorithm)"?\s*[:=]\s*"?(RSA_\d{4}|EC_\w+)"?/))) {
      const a = kmsSpec(m[1]);
      if (a) out.push(algo("acm.key_algorithm", D, file, l, a, "high", `Managed certificate key (${m[1]}).`));
    } else if (isTf && res.startsWith("google_kms") && (m = s.match(/^algorithm\s*=\s*"([A-Z0-9_]+)"/))) {
      const a = gcpAlgo(m[1]);
      if (a) out.push(algo("gcp.kms.algorithm", D, file, l, a, "high", `Google Cloud KMS key (${m[1]}).`));
    } else if (isTf && res.startsWith("azurerm_key_vault_key") && (m = s.match(/^key_type\s*=\s*"(RSA|RSA-HSM|EC|EC-HSM)"/))) {
      const size = Number(near(i, /key_size\s*=\s*(\d{3,5})/)?.[1]) || undefined;
      const c = near(i, /curve\s*=\s*"([\w-]+)"/)?.[1];
      out.push(algo("azure.key_vault_key", D, file, l, m[1].startsWith("RSA") ? A.rsa(size) : A.ec(curve(c)), "high", `Azure Key Vault key (${m[1]}).`));
    } else if (isTf && res === "tls_private_key" && (m = s.match(/^algorithm\s*=\s*"(RSA|ECDSA|ED25519)"/))) {
      const a = m[1] === "RSA" ? A.rsa(Number(near(i, /rsa_bits\s*=\s*(\d{3,5})/)?.[1]) || 2048) : m[1] === "ECDSA" ? A.ecdsa(curve(near(i, /ecdsa_curve\s*=\s*"(\w+)"/)?.[1] ?? "P224")) : A.ed25519();
      out.push(algo("tf.tls_private_key", D, file, l, a, "high", "Terraform generates this private key, and stores it unencrypted in the Terraform state file."));
    } else if ((m = s.match(/^"?(?:ssl_policy|SslPolicy)"?\s*[:=]\s*"?(ELBSecurityPolicy[\w-]+)"?/))) {
      const legacy = LEGACY_ELB.test(m[1]);
      const pq = /PQ/.test(m[1]);
      out.push(proto({ ruleId: "aws.elb.ssl_policy", detector: D, file, l, protocol: { type: "tls", cipherSuites: [m[1]] }, qv: !pq, weak: legacy, hybrid: pq, confidence: pq ? "low" : "medium",
        message: legacy ? `Load balancer policy ${m[1]} still allows TLS 1.0/1.1. Its key exchange is also quantum-vulnerable.` : pq ? `Load balancer policy ${m[1]} appears to include post-quantum hybrid key exchange (inferred from its name; check AWS's policy table).` : `Load balancer policy ${m[1]}: classical TLS key exchange, broken by Shor's algorithm.`,
        replacement: pq ? undefined : "An AWS TLS 1.3 policy with post-quantum hybrid key exchange, where available in your region" }));
    } else if ((m = s.match(/^"?(?:minimum_protocol_version|MinimumProtocolVersion)"?\s*[:=]\s*"?(TLSv1(?:\.\d)?(?:_\d{4})?|SSLv3)"?/))) {
      out.push(tlsVersions("aws.cloudfront.min_tls", D, file, l, [m[1].replace(/_\d{4}$/, "")]));
    }
  });
  return out;
}

// ---------------- Kubernetes manifests: Secrets (metadata only) and cert-manager ----------------
function scanK8s(file: string, lines: Line[], text: string): F[] {
  if (!/\.(ya?ml)$/i.test(file) || !/^\s*kind:\s*\w+/m.test(text) || !/^\s*apiVersion:/m.test(text)) return [];
  const out: F[] = [];
  const docs: Line[][] = [[]];
  for (const l of lines) { if (/^---/.test(l.raw)) docs.push([]); else docs[docs.length - 1].push(l); }
  for (const doc of docs) {
    const kind = doc.find((l) => /^kind:\s*/.test(l.raw));
    if (!kind) continue;
    const k = kind.raw.replace(/^kind:\s*/, "").trim();
    const name = doc.find((l) => /^\s{2}name:\s*/.test(l.raw))?.raw.replace(/^\s*name:\s*/, "").trim() ?? "?";
    if (k === "Secret") {
      const type = doc.find((l) => /^type:\s*/.test(l.raw))?.raw.replace(/^type:\s*/, "").trim().replace(/["']/g, "") ?? "Opaque";
      const keys: string[] = [];
      let inData = false;
      let hasValues = false;
      for (const l of doc) {
        if (/^(data|stringData):\s*$/.test(l.raw)) { inData = true; continue; }
        if (/^\S/.test(l.raw)) inData = false;
        const m = inData && l.raw.match(/^\s+([\w.-]+):\s*(.*)$/);
        if (m) {
          keys.push(m[1]);
          const v = m[2].trim().replace(/^["']|["']$/g, "");
          if (v && !/^(\$\{.*\}|\{\{.*\}\}|<.*>|changeme|REPLACE_ME)$/i.test(v)) hasValues = true;
          if (m[1] === "tls.crt" && v.length > 100 && hooks.k8sCert) {
            try {
              const f = hooks.k8sCert(v, file, l.n, `${m[1]}: «base64 certificate»`, ` (Kubernetes Secret "${name}")`);
              if (f) out.push({ ...f, ruleId: "k8s.secret.tls-cert", detector: "config/kubernetes" });
            } catch { /* not a certificate */ }
          }
        }
      }
      out.push({
        ruleId: "k8s.secret", detector: "config/kubernetes", file, line: kind.n, snippet: snippet(kind.shown), asset: "related-crypto-material",
        material: { type: type === "kubernetes.io/tls" ? "private-key" : "credential" }, quantumVulnerable: false, classicallyWeak: false,
        risk: hasValues ? "secret-exposed" : "info", confidence: hasValues ? "high" : "medium",
        message: hasValues
          ? `Kubernetes Secret "${name}" (${type}) is committed with values for: ${keys.join(", ")}. Base64 is not encryption; anyone with repository access can read them.`
          : `Kubernetes Secret "${name}" (${type}) is defined with keys ${keys.join(", ") || "(none)"} but no literal values.`,
        replacement: hasValues ? "Use Sealed Secrets, External Secrets or SOPS, and rotate the exposed values" : undefined,
      });
    } else if (k === "Certificate") {
      const algRaw = doc.find((l) => /^\s+algorithm:\s*/.test(l.raw));
      const algL = algRaw && !/\{\{/.test(algRaw.raw) ? algRaw : undefined; // an unresolved Helm value tells us nothing
      const size = Number(doc.find((l) => /^\s+size:\s*\d+/.test(l.raw))?.raw.match(/(\d+)/)?.[1]) || undefined;
      const alg = algL?.raw.replace(/^\s*algorithm:\s*/, "").trim().replace(/["']/g, "") ?? "RSA";
      const a = /^ECDSA$/i.test(alg) ? A.ecdsa(size === 384 ? "nist/P-384" : size === 521 ? "nist/P-521" : "nist/P-256") : /^Ed25519$/i.test(alg) ? A.ed25519() : A.rsa(size ?? 2048);
      out.push(algoFinding({ ruleId: "k8s.cert-manager.privateKey", detector: "config/kubernetes", file, line: (algL ?? kind).n, snippet: snippet((algL ?? kind).shown), algo: a, confidence: algL ? "high" : "low",
        message: `cert-manager Certificate "${name}" issues ${a.name} keys${algL ? "" : algRaw ? " (assumed: privateKey.algorithm comes from a Helm value we couldn't resolve, and RSA is cert-manager's default)" : " (cert-manager's default, as no privateKey.algorithm is set)"}.` }));
    }
  }
  return out;
}

// ---------------- ingress-nginx (ConfigMap keys, Ingress annotations, Helm values) ----------------
function scanIngressNginx(file: string, lines: Line[]): F[] {
  const out: F[] = [];
  const D = "config/ingress-nginx";
  for (const l of lines) {
    const m = l.raw.replace(/\s+#.*$/, "").match(/^\s*["']?(?:nginx\.ingress\.kubernetes\.io\/)?(ssl-protocols|ssl-ciphers|ssl-ecdh-curve)["']?\s*:\s*["']?([^"'\n]+?)["']?\s*$/);
    if (!m || /\{\{/.test(m[2])) continue;
    if (m[1] === "ssl-protocols") out.push(tlsVersions("ingress-nginx.ssl-protocols", D, file, l, m[2].split(/\s+/).filter(Boolean)));
    else if (m[1] === "ssl-ciphers") out.push(cipherString("ingress-nginx.ssl-ciphers", D, file, l, m[2]));
    else out.push(groups("ingress-nginx.ssl-ecdh-curve", D, file, l, "tls", m[2].split(":").map((g) => g.trim()).filter(Boolean), "ingress-nginx TLS key exchange"));
  }
  return out;
}

const TLS_FILE = /\.(conf|cnf|cfg|config|include|vhost|j2|tmpl|template)$|(^|\/)(nginx|httpd|apache2?|ssl|openssl)[^/]*$/i;
const SSH_FILE = /(^|\/)(sshd?_config)(\.d\/.*)?$|(^|\/)sshd?_config[^/]*$|(^|\/)\.ssh\/config$/i;
const VPN_FILE = /\.(ovpn|conf|secrets)$|(^|\/)(ipsec|swanctl|strongswan|libreswan|openvpn|wg\d*)[^/]*$/i;

/** iOS App Transport Security (Info.plist): a per-domain exception that lowers the minimum TLS version, or ATS turned off. */
function scanAts(file: string, lines: Line[]): F[] {
  const out: F[] = [];
  const D = "config/ios";
  const valueAfter = (i: number) => {
    for (let j = i; j < Math.min(lines.length, i + 3); j++) {
      const m = lines[j].raw.slice(j === i ? lines[j].raw.indexOf("</key>") + 6 : 0).match(/<(string|true|false)\s*\/?>([^<]*)/);
      if (m) return { l: lines[j], kind: m[1], text: m[2].trim() };
    }
    return undefined;
  };
  lines.forEach((l, i) => {
    if (/<key>\s*NSExceptionMinimumTLSVersion\s*<\/key>/.test(l.raw)) {
      const v = valueAfter(i);
      const m = v?.text.match(/^TLSv(1)\.([0-3])$/);
      if (v && m && (m[2] === "0" || m[2] === "1")) out.push(tlsVersions("ios.ats.min-tls", D, file, v.l, [`TLSv1.${m[2]}`]));
    } else if (/<key>\s*NSAllowsArbitraryLoads\s*<\/key>/.test(l.raw)) {
      const v = valueAfter(i);
      if (v?.kind === "true") out.push(proto({ ruleId: "ios.ats.arbitrary-loads", detector: D, file, l: v.l, protocol: { type: "tls" }, qv: false, weak: true, confidence: "medium",
        message: "App Transport Security is turned off for all connections, so the app may use plain HTTP or old TLS. This is separate from quantum risk.",
        replacement: "Remove NSAllowsArbitraryLoads; add narrow per-domain exceptions only where needed" }));
    }
  });
  return out;
}

export function scanConfig(file: string, text: string, redacted: string): F[] {
  const shown = redacted.split("\n");
  const lines: Line[] = text.split("\n").map((raw, i) => ({ n: i + 1, raw, shown: shown[i] ?? "" }));
  const out: F[] = [];
  if (SSH_FILE.test(file)) out.push(...scanSsh(file, lines));
  else if (TLS_FILE.test(file)) out.push(...scanTlsServer(file, lines));
  if (VPN_FILE.test(file)) out.push(...scanVpn(file, lines, text));
  if (/\.(tf|ya?ml|json|template)$/i.test(file)) out.push(...scanIac(file, lines, text));
  out.push(...scanK8s(file, lines, text));
  if (/\.plist$/i.test(file) && /NSAppTransportSecurity/.test(text)) out.push(...scanAts(file, lines));
  if (/\.ya?ml$/i.test(file) && /ssl-(protocols|ciphers|ecdh-curve)/.test(text)) out.push(...scanIngressNginx(file, lines));
  return out;
}

export { assess, normHash };
