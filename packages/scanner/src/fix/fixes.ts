// Fix suggestions: exact, reviewable edits for findings whose fix is mechanical.
//
// Rules for every fixer:
// - It only edits the matched line, and only the part it must change. Text it inserts comes from this catalogue, never
//   from the scanned file, so a fix can be shown anywhere (SARIF, the website) without leaking code.
// - It re-reads the real line and checks the pattern itself. If the line doesn't match exactly (templated values,
//   unusual formatting, a comment), it suggests nothing.
// - It never touches a line that contains anything secret-shaped.
// - It never applies anything. People review the patch and apply it.
//
// Pure functions with no Node imports, so the browser scanner uses the same code.
import { findSecrets } from "../redact.ts";
import type { Finding } from "../types.ts";

/**
 * tighten: removes weak options or raises a protocol floor. Software keeps working, but very old peers that only speak
 * the removed options can no longer connect.
 * check-versions: adds a post-quantum option. Software that doesn't know it may refuse to start, so check versions first.
 */
export type FixSafety = "tighten" | "check-versions";

/** Replace line.slice(start, end) with text. Offsets are UTF-16 indices into the line; start === end inserts. */
export interface Replacement { start: number; end: number; text: string }

export interface FixSuggestion {
  /** FIX-1, FIX-2… in file and line order. */
  id: string;
  fixer: string;
  title: string;
  why: string;
  safety: FixSafety;
  /** Versions or conditions the fix depends on. */
  requires?: string;
  /** How to check the result before deploying. */
  verify?: string;
  file: string;
  line: number;
  findingIds: string[];
  replacements: Replacement[];
  /** The whole line before and after this fix alone (fixes.patch combines fixes on the same line). Never built from a line with anything secret-shaped. */
  before: string;
  after: string;
}

interface Fixer {
  id: string;
  rules: string[];
  title: string;
  why: string;
  safety: FixSafety;
  requires?: string;
  verify?: (f: Finding) => string | undefined;
  edit: (line: string, f: Finding) => Replacement[] | undefined;
}

// ---------------- helpers ----------------

/** Match `re` (which must have a named group `v`) and return the group's text and offsets. */
function group(line: string, re: RegExp, name = "v"): { text: string; start: number; end: number; m: RegExpExecArray } | undefined {
  const r = new RegExp(re.source, re.flags.includes("d") ? re.flags : `${re.flags}d`);
  const m = r.exec(line);
  const idx = m?.indices?.groups?.[name];
  if (!m || !idx) return undefined;
  return { text: m.groups![name], start: idx[0], end: idx[1], m };
}

/** Replace the `v` group with `text`. Refuses templated values. */
function setValue(line: string, re: RegExp, text: (v: string, m: RegExpExecArray) => string | undefined): Replacement[] | undefined {
  const g = group(line, re);
  if (!g || /\{\{|\$\{|%\{/.test(g.text)) return undefined;
  const t = text(g.text, g.m);
  return t === undefined || t === g.text ? undefined : [{ start: g.start, end: g.end, text: t }];
}

/**
 * Edit a separated list in the `v` group: delete entries `weak` matches (with one separator) and optionally insert
 * `prepend` at the front. Keeps at least one usable entry, and leaves lists with modifiers (+, -, ^) alone.
 */
function listEdit(line: string, re: RegExp, sep: string, o: { weak?: (t: string) => boolean; usable?: (t: string) => boolean; prepend?: (items: string[]) => string | undefined }): Replacement[] | undefined {
  const g = group(line, re);
  if (!g || /\{\{|\$\{|%\{/.test(g.text) || /^[+\-^]/.test(g.text)) return undefined;
  const items: { t: string; s: number }[] = [];
  let pos = 0;
  for (const t of g.text.split(sep)) { items.push({ t, s: g.start + pos }); pos += t.length + sep.length; }
  const usable = o.usable ?? (() => true);
  const out: Replacement[] = [];
  const pre = o.prepend?.(items.map((i) => i.t));
  if (pre) out.push({ start: g.start, end: g.start, text: pre });
  if (o.weak) {
    const isDrop = items.map((i) => usable(i.t) && o.weak!(i.t));
    const left = items.filter((i, n) => usable(i.t) && !isDrop[n]);
    if (left.length) {
      // Delete each run of dropped entries with the separators after it; a run at the end takes the separator before it.
      for (let i = 0; i < items.length; i++) {
        if (!isDrop[i]) continue;
        let j = i;
        while (j + 1 < items.length && isDrop[j + 1]) j++;
        if (j + 1 < items.length) out.push({ start: items[i].s, end: items[j + 1].s, text: "" });
        else out.push({ start: items[i - 1].s + items[i - 1].t.length, end: items[j].s + items[j].t.length, text: "" });
        i = j;
      }
    }
  }
  return out.length ? merge(out) : undefined;
}

/** Sort replacements and join touching deletions; undefined if any two overlap. */
function merge(rs: Replacement[]): Replacement[] | undefined {
  const s = [...rs].sort((a, b) => a.start - b.start || a.end - b.end);
  const out: Replacement[] = [];
  for (const r of s) {
    const last = out[out.length - 1];
    if (last && r.start < last.end) return undefined;
    if (last && last.text === "" && r.text === "" && r.start === last.end && r.start !== r.end) { last.end = r.end; continue; }
    out.push({ ...r });
  }
  return out;
}

export function applyReplacements(line: string, rs: Replacement[]): string {
  let out = line;
  for (const r of [...rs].sort((a, b) => b.start - a.start || b.end - a.end)) out = out.slice(0, r.start) + r.text + out.slice(r.end);
  return out;
}

const WEAK_TLS_VERSION = /(?<![\w.])(SSLv2|SSLv3|TLSv1|TLSv1\.1)(?![\w.])/;
const minOrMax = (k: string, min: string, max: string) => (/max/i.test(k) ? max : min);
const isPositiveCipher = (t: string) => !!t && !/^[!+\-@]/.test(t);
const WEAK_CIPHER = (t: string) => /(^|-)(3DES|DES|RC4|MD5|NULL|EXPORT|EXP|ADH|AECDH|aNULL|eNULL|DES-CBC3)(-|$)/i.test(t) || /^(LOW|MEDIUM)$/.test(t);
const HAS_PQ_GROUP = (items: string[]) => items.some((g) => /mlkem|kyber|sntrup|frodo|hqc/i.test(g));
const HYBRID_TLS_GROUP = "X25519MLKEM768";
const SSH_PQ_KEX = "mlkem768x25519-sha256,sntrup761x25519-sha512@openssh.com,";
const OPENSSL_35 = "OpenSSL 3.5 or later (or BoringSSL / AWS-LC). With an older library the group is unknown and the server may refuse to start.";

const TLS_WHY = "TLS 1.0 and 1.1 are deprecated (RFC 8996) and weak today. Only peers that can't do TLS 1.2 are affected.";
const CIPHER_WHY = "These suites are broken or weak today. The stronger suites already in the list stay, so modern clients are unaffected.";
const GROUP_WHY = "A hybrid ML-KEM group protects recorded sessions against a future quantum computer. Clients that don't support it fall back to the classical groups still in the list.";

// ---------------- the catalogue ----------------

export const FIXERS: Fixer[] = [
  // TLS protocol floors
  {
    id: "nginx.tls-floor", rules: ["nginx.ssl_protocols"], title: "Allow TLS 1.2 and 1.3 only", why: TLS_WHY, safety: "tighten",
    verify: () => "nginx -t",
    edit: (l) => setValue(l, /^\s*ssl_protocols\s+(?<v>[^;#]*[^;#\s])/, (v) => (WEAK_TLS_VERSION.test(v) ? "TLSv1.2 TLSv1.3" : undefined)),
  },
  {
    id: "ingress-nginx.tls-floor", rules: ["ingress-nginx.ssl-protocols"], title: "Allow TLS 1.2 and 1.3 only", why: TLS_WHY, safety: "tighten",
    edit: (l) => setValue(l, /ssl-protocols["']?\s*:\s*["']?(?<v>[^"'#\n]*[^"'#\s])/, (v) => (WEAK_TLS_VERSION.test(v) ? "TLSv1.2 TLSv1.3" : undefined)),
  },
  {
    id: "apache.tls-floor", rules: ["apache.SSLProtocol"], title: "Allow TLS 1.2 and 1.3 only", why: TLS_WHY, safety: "tighten",
    requires: "TLSv1.3 needs Apache 2.4.36+ with OpenSSL 1.1.1+.", verify: () => "apachectl configtest",
    edit: (l, f) => (f.risk === "classically-weak" ? setValue(l, /^\s*SSLProtocol\s+(?<v>[^#]*[^#\s])/i, () => "-all +TLSv1.2 +TLSv1.3") : undefined),
  },
  {
    id: "openssl.tls-floor", rules: ["openssl.MinProtocol"], title: "Raise the minimum to TLS 1.2", why: TLS_WHY, safety: "tighten",
    edit: (l) => setValue(l, /^\s*MinProtocol\s*=\s*(?<v>\S+)/, (v) => (WEAK_TLS_VERSION.test(v) ? "TLSv1.2" : undefined)),
  },
  {
    id: "openvpn.tls-floor", rules: ["openvpn.tls-version-min"], title: "Raise the minimum to TLS 1.2", why: TLS_WHY, safety: "tighten",
    requires: "Both ends must support TLS 1.2 (OpenVPN 2.3.3+).",
    edit: (l) => setValue(l, /^\s*tls-version-min\s+(?<v>1\.[01])(?![\d.])/, () => "1.2"),
  },
  {
    id: "go.tls-floor", rules: ["go.tls.version"], title: "Raise the TLS version to 1.2", why: TLS_WHY, safety: "tighten",
    verify: () => "go vet ./...",
    edit: (l) => setValue(l, /\b(?<k>MinVersion|MaxVersion)\s*[:=]\s*(?<v>tls\.Version(?:SSL30|TLS10|TLS11))\b/, (_, m) => `tls.Version${minOrMax(m.groups!.k, "TLS12", "TLS13")}`),
  },
  {
    id: "js.tls-floor", rules: ["js.tls.version"], title: "Raise the TLS version to 1.2", why: TLS_WHY, safety: "tighten",
    edit: (l) => setValue(l, /\b(?<k>minVersion|maxVersion)\s*:\s*(?<q>['"`])(?<v>TLSv1(?:\.1)?|SSLv3)\k<q>/, (_, m) => minOrMax(m.groups!.k, "TLSv1.2", "TLSv1.3")),
  },
  {
    id: "py.tls-floor", rules: ["py.ssl.minversion"], title: "Raise the TLS version to 1.2", why: TLS_WHY, safety: "tighten",
    edit: (l) => setValue(l, /\b(?<k>minimum_version|maximum_version)\s*=\s*(?:ssl\.)?TLSVersion\.(?<v>TLSv1_1|TLSv1|SSLv3)\b/, (_, m) => minOrMax(m.groups!.k, "TLSv1_2", "TLSv1_3")),
  },
  {
    id: "rb.tls-floor", rules: ["rb.tls"], title: "Raise the TLS version to 1.2", why: TLS_WHY, safety: "tighten",
    verify: () => "ruby -c <file>",
    edit: (l) => setValue(l, /\b(?<k>min_version|max_version)\s*=\s*(?<v>OpenSSL::SSL::(?:SSL3|TLS1_1|TLS1)_VERSION|:(?:SSLv3|TLSv1_1|TLSv1|TLS1_1|TLS1)(?![\w.]))/, (_, m) => `OpenSSL::SSL::${minOrMax(m.groups!.k, "TLS1_2", "TLS1_3")}_VERSION`),
  },
  {
    id: "rust.tls-floor", rules: ["rust.tls.version"], title: "Raise the TLS version to 1.2", why: TLS_WHY, safety: "tighten",
    verify: () => "cargo check",
    edit: (l) => setValue(l, /\bset_(?<k>min|max)_proto_version\s*\(\s*Some\s*\(\s*SslVersion::(?<v>SSL3|TLS1_1|TLS1)(?!\w)/, (_, m) => minOrMax(m.groups!.k, "TLS1_2", "TLS1_3")),
  },
  {
    id: "c.tls-floor", rules: ["c.openssl.tls"], title: "Raise the TLS version to 1.2", why: TLS_WHY, safety: "tighten",
    edit: (l) => setValue(l, /\bSSL(?:_CTX)?_set_(?<k>min|max)_proto_version\s*\([^,\n]+,\s*(?<v>(?:SSL3|TLS1_1|TLS1)_VERSION)\b/, (_, m) => `${minOrMax(m.groups!.k, "TLS1_2", "TLS1_3")}_VERSION`),
  },
  {
    id: "php.tls-floor", rules: ["php.tls"], title: "Allow TLS 1.2 and 1.3 only", why: TLS_WHY, safety: "tighten",
    requires: "STREAM_CRYPTO_METHOD_TLSv1_3_* needs PHP 7.4+.", verify: () => "php -l <file>",
    edit: (l) => {
      const s = setValue(l, /(?<v>\bSTREAM_CRYPTO_METHOD_\w+_(?:CLIENT|SERVER)(?:\s*\|\s*STREAM_CRYPTO_METHOD_\w+_(?:CLIENT|SERVER))*)/, (v) => {
        if (!/_(?:SSLv3|SSLv23|TLSv1_0|TLSv1_1)_/.test(v)) return undefined;
        const side = v.match(/_(CLIENT|SERVER)\b/)![1];
        return `STREAM_CRYPTO_METHOD_TLSv1_2_${side} | STREAM_CRYPTO_METHOD_TLSv1_3_${side}`;
      });
      return s ?? setValue(l, /\b(?<v>CURL_SSLVERSION_(?:SSLv3|TLSv1_0|TLSv1_1))\b/, () => "CURL_SSLVERSION_TLSv1_2");
    },
  },
  {
    id: "cs.tls-floor", rules: ["cs.tls"], title: "Allow TLS 1.2 and 1.3 only", why: TLS_WHY, safety: "tighten",
    requires: "Tls13 needs .NET Core 3.0+ / .NET 5+, or .NET Framework 4.8+ on an OS that supports TLS 1.3.",
    edit: (l) => setValue(l, /(?<v>\b(?<t>SslProtocols|SecurityProtocolType)\.\w+(?:\s*\|\s*(?:SslProtocols|SecurityProtocolType)\.\w+)*)/, (v, m) =>
      /\.(?:Ssl2|Ssl3|Tls|Tls11)\b/.test(v) ? `${m.groups!.t}.Tls12 | ${m.groups!.t}.Tls13` : undefined),
  },

  // Weak cipher lists
  ...([
    ["nginx.ssl_ciphers", /^\s*(?:proxy_)?ssl_ciphers\s+(?<q>['"]?)(?<v>[^'";#\s]+)\k<q>/, "nginx -t"],
    ["apache.SSLCipherSuite", /^\s*SSL(?:Proxy)?CipherSuite\s+(?:(?:SSL|TLSv1\.3)\s+)?(?<q>['"]?)(?<v>[^'"#\s]+)\k<q>\s*(?:#.*)?$/i, "apachectl configtest"],
    ["openssl.CipherString", /^\s*CipherString\s*=\s*(?<v>[^\s#]+)/, undefined],
    ["ingress-nginx.ssl-ciphers", /ssl-ciphers["']?\s*:\s*(?<q>["']?)(?<v>[^"'#\s]+)\k<q>/, undefined],
  ] as const).map(([rule, re, verify]): Fixer => ({
    id: `${rule.split(".")[0]}.drop-weak-ciphers`, rules: [rule], title: "Remove weak cipher suites", why: CIPHER_WHY, safety: "tighten",
    verify: verify ? () => verify : undefined,
    edit: (l) => listEdit(l, re, ":", { weak: WEAK_CIPHER, usable: isPositiveCipher }),
  })),

  // SSH
  {
    id: "ssh.drop-weak-ciphers", rules: ["ssh.Ciphers"], title: "Remove weak SSH ciphers", why: "CBC-mode, 3DES, Blowfish, CAST and RC4 ciphers are weak today. The remaining ciphers are offered by every supported OpenSSH.", safety: "tighten",
    verify: () => "sshd -t",
    edit: (l) => listEdit(l, /^\s*Ciphers\s+(?<v>[^#\s]+)/i, ",", { weak: (t) => /3des|arcfour|blowfish|cast128|-cbc$/.test(t) }),
  },
  {
    id: "ssh.drop-weak-macs", rules: ["ssh.MACs"], title: "Remove weak SSH MACs", why: "MD5 and truncated (-96) MACs are weak today.", safety: "tighten",
    verify: () => "sshd -t",
    edit: (l) => listEdit(l, /^\s*MACs\s+(?<v>[^#\s]+)/i, ",", { weak: (t) => /md5|-96/.test(t) }),
  },
  {
    id: "ssh.drop-sha1-signatures", rules: ["ssh.HostKeyAlgorithms", "ssh.PubkeyAcceptedAlgorithms", "ssh.PubkeyAcceptedKeyTypes", "ssh.CASignatureAlgorithms"],
    title: "Remove SHA-1 and DSA signature algorithms", why: "ssh-rsa signs with SHA-1 and ssh-dss is DSA; both are weak today. RSA keys still work through rsa-sha2-256/512 where those are listed or defaulted.", safety: "tighten",
    requires: "Clients older than OpenSSH 7.2 can't use rsa-sha2-*.", verify: () => "sshd -t",
    edit: (l) => listEdit(l, /^\s*(?:HostKeyAlgorithms|PubkeyAccepted(?:Algorithms|KeyTypes)|CASignatureAlgorithms)\s+(?<v>[^#\s]+)/i, ",", { weak: (t) => /^ssh-rsa$|^ssh-dss|^ssh-rsa-cert-v01/.test(t) }),
  },
  {
    id: "ssh.drop-weak-kex", rules: ["ssh.KexAlgorithms"], title: "Remove SHA-1 key exchange", why: "diffie-hellman-group1/group14-sha1 and group-exchange-sha1 are weak today.", safety: "tighten",
    verify: () => "sshd -t",
    edit: (l) => listEdit(l, /^\s*KexAlgorithms\s+(?<v>[^#\s]+)/i, ",", { weak: (t) => /diffie-hellman-group1-sha1|diffie-hellman-group14-sha1|diffie-hellman-group-exchange-sha1/.test(t) }),
  },
  {
    id: "ssh.add-pq-kex", rules: ["ssh.KexAlgorithms"], title: "Offer post-quantum hybrid key exchange first", why: "mlkem768x25519-sha256 and sntrup761x25519-sha512 protect recorded SSH sessions against a future quantum computer. Peers without them fall back to the classical methods still listed.", safety: "check-versions",
    requires: "mlkem768x25519-sha256 needs OpenSSH 9.9+; sntrup761x25519-sha512@openssh.com needs 8.5+. An older sshd refuses to start with an algorithm it doesn't know.",
    verify: () => "sshd -t",
    edit: (l) => listEdit(l, /^\s*KexAlgorithms\s+(?<v>[^#\s]+)/i, ",", { prepend: (items) => (HAS_PQ_GROUP(items) ? undefined : SSH_PQ_KEX) }),
  },

  // Post-quantum hybrid TLS groups
  ...([
    ["nginx.ssl_ecdh_curve", /^\s*ssl_ecdh_curve\s+(?<v>[^;#\s]+)/, "nginx -t", OPENSSL_35],
    ["ingress-nginx.ssl-ecdh-curve", /ssl-ecdh-curve["']?\s*:\s*["']?(?<v>[^"'#\s]+)/, undefined, `An ingress-nginx controller built with ${OPENSSL_35}`],
    ["openssl.groups", /^\s*(?:Groups|Curves)\s*=\s*(?<v>[^\s#]+)/, undefined, OPENSSL_35],
    ["apache.groups", /^\s*SSLOpenSSLConfCmd\s+(?:Curves|Groups)\s+["']?(?<v>[^"'\s#]+)/i, "apachectl configtest", `Apache linked against ${OPENSSL_35}`],
    ["c.openssl.groups", /\bSSL(?:_CTX)?_set1_(?:groups|curves)_list\s*\([^,\n]+,\s*"(?<v>[^"]+)"/, undefined, OPENSSL_35],
    ["js.tls.ecdhcurve", /\becdhCurve\s*:\s*['"`](?<v>[^'"`]+)['"`]/, undefined, "A Node.js build linked against OpenSSL 3.5 or later (check process.versions.openssl). Otherwise the TLS context fails to create."],
  ] as const).map(([rule, re, verify, requires]): Fixer => ({
    id: `${rule.split(".")[0]}.add-hybrid-group`, rules: [rule], title: "Offer the X25519MLKEM768 hybrid group first", why: GROUP_WHY, safety: "check-versions",
    requires, verify: verify ? () => verify : undefined,
    edit: (l, f) => (f.risk === "quantum-vulnerable" || f.risk === "classically-weak"
      ? listEdit(l, re, ":", { prepend: (items) => (HAS_PQ_GROUP(items) || items.includes("auto") ? undefined : `${HYBRID_TLS_GROUP}:`) })
      : undefined),
  })),
  {
    id: "go.add-hybrid-group", rules: ["go.tls.curve"], title: "Offer the X25519MLKEM768 hybrid group first", why: GROUP_WHY, safety: "check-versions",
    requires: "Go 1.24 or later. (With Go 1.24+, leaving CurvePreferences unset also enables it by default.)", verify: () => "go vet ./...",
    edit: (l) => listEdit(l, /\bCurvePreferences\s*:\s*\[\]tls\.CurveID\{\s*(?<v>[^}]*[^}\s])/, ", ", { prepend: (items) => (items.some((i) => /MLKEM|Kyber/i.test(i)) ? undefined : `tls.${HYBRID_TLS_GROUP}, `) }),
  },

  // Other config
  {
    id: "openssl.default-md", rules: ["openssl.default_md"], title: "Sign certificate requests with SHA-256", why: "MD5 and SHA-1 signatures are broken today.", safety: "tighten",
    edit: (l) => setValue(l, /^\s*default_md\s*=\s*(?<v>md5|sha1)\b/i, () => "sha256"),
  },
  {
    id: "openssl.default-bits", rules: ["openssl.default_bits"], title: "Raise the default RSA size to 3072 bits", why: "RSA below 2048 bits is weak today. This doesn't make RSA quantum-safe; it only removes today's weakness until you migrate.", safety: "tighten",
    edit: (l) => setValue(l, /^\s*default_bits\s*=\s*(?<v>\d{3,4})\b/, (v) => (Number(v) < 2048 ? "3072" : undefined)),
  },
  {
    id: "openvpn.cipher", rules: ["openvpn.cipher"], title: "Use AES-256-GCM", why: "Blowfish, DES and CAST are 64-bit block ciphers, vulnerable to Sweet32.", safety: "check-versions",
    requires: "Both ends need OpenVPN 2.4+. On 2.5+ also list it in data-ciphers.",
    edit: (l) => setValue(l, /^\s*cipher\s+(?<v>(?:BF|DES|DES-EDE3|DESX|RC2|CAST5)-\S+)/i, () => "AES-256-GCM"),
  },
];

const FIXABLE_RISKS = new Set<Finding["risk"]>(["classically-weak", "quantum-vulnerable"]);

/** Line numbers start at 1. Return undefined if the file or line can't be read. */
export type LineReader = (file: string, line: number) => string | undefined;

/** Suggest fixes for findings, re-reading each line. Deterministic: sorted by file, line and fixer order. */
export function suggestFixes(findings: Finding[], readLine: LineReader): FixSuggestion[] {
  const byKey = new Map<string, Omit<FixSuggestion, "id">>();
  for (const f of findings) {
    if (!FIXABLE_RISKS.has(f.risk) || f.detector === "contract") continue;
    for (const fx of FIXERS) {
      if (!fx.rules.includes(f.ruleId)) continue;
      const key = `${fx.id}\0${f.file}\0${f.line}`;
      const seen = byKey.get(key);
      if (seen) { if (!seen.findingIds.includes(f.id)) seen.findingIds.push(f.id); continue; }
      const raw = readLine(f.file, f.line);
      if (raw === undefined || raw.includes("«redacted") || findSecrets(raw).length) continue;
      const line = raw.replace(/\r$/, "");
      const rs = fx.edit(line, f);
      if (!rs?.length) continue;
      const after = applyReplacements(line, rs);
      if (after === line) continue;
      byKey.set(key, {
        fixer: fx.id, title: fx.title, why: fx.why, safety: fx.safety, requires: fx.requires, verify: fx.verify?.(f),
        file: f.file, line: f.line, findingIds: [f.id], replacements: rs, before: line, after,
      });
    }
  }
  const order = new Map(FIXERS.map((f, n) => [f.id, n]));
  const list = [...byKey.values()].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line || order.get(a.fixer)! - order.get(b.fixer)!));
  // Several fixes on one line: each keeps its own `after`; the patch combines them. Drop any that would overlap.
  const kept: Omit<FixSuggestion, "id">[] = [];
  for (const s of list) {
    const same = kept.filter((k) => k.file === s.file && k.line === s.line);
    if (same.length && !merge([...same.flatMap((k) => k.replacements), ...s.replacements])) continue;
    kept.push(s);
  }
  return kept.map((s, n) => ({ id: `FIX-${n + 1}`, ...s }));
}

/** All replacements for each file and line, combined. */
export function editsByFile(fixes: FixSuggestion[]): Map<string, Map<number, Replacement[]>> {
  const out = new Map<string, Map<number, Replacement[]>>();
  for (const f of fixes) {
    const lines = out.get(f.file) ?? new Map<number, Replacement[]>();
    lines.set(f.line, merge([...(lines.get(f.line) ?? []), ...f.replacements]) ?? lines.get(f.line) ?? []);
    out.set(f.file, lines);
  }
  return out;
}

/** Apply fixes to one file's text (for previews and tests). Keeps line endings. */
export function applyFixesToText(text: string, edits: Map<number, Replacement[]>): string {
  const lines = text.split("\n");
  for (const [n, rs] of edits) {
    const i = n - 1;
    if (i < 0 || i >= lines.length) continue;
    const cr = lines[i].endsWith("\r");
    const body = cr ? lines[i].slice(0, -1) : lines[i];
    lines[i] = applyReplacements(body, rs) + (cr ? "\r" : "");
  }
  return lines.join("\n");
}

/** The set of fixer ids, for documentation and tests. */
export const FIXER_IDS = FIXERS.map((f) => f.id);
