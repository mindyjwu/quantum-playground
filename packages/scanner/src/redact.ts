/**
 * Secret detection and masking. Every snippet that leaves the scanner (reports, CBOM, and later any LLM prompt)
 * goes through redact(). The rules are deliberately broad: masking a harmless value is cheap, leaking a key is not.
 */
export interface SecretMatch { kind: string; index: number; length: number }

const PEM_PRIVATE = /-----BEGIN ((?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY)-----[\s\S]*?(?:-----END \1-----|$)/g;
/** textOnly rules match unquoted values (key=value files); in source code a hard-coded secret is always a quoted literal. */
const RULES: { kind: string; re: RegExp; group?: number; textOnly?: boolean }[] = [
  { kind: "aws-access-key-id", re: /\b((?:AKIA|ASIA)[0-9A-Z]{16})\b/g, group: 1 },
  { kind: "aws-secret-access-key", re: /aws_secret_access_key["']?\s*[:=]\s*["']?([A-Za-z0-9/+=]{40})/gi, group: 1 },
  { kind: "github-token", re: /\b(gh[pousr]_[A-Za-z0-9]{36,})\b/g, group: 1 },
  { kind: "slack-token", re: /\b(xox[abprs]-[A-Za-z0-9-]{10,})\b/g, group: 1 },
  { kind: "jwt", re: /\b(eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,})\b/g, group: 1 },
  { kind: "bearer-token", re: /\bBearer\s+([A-Za-z0-9._~+/-]{16,}=*)/g, group: 1 },
  { kind: "wireguard-key", re: /^\s*(?:PrivateKey|PresharedKey)\s*=\s*([A-Za-z0-9+/]{42,43}=)/gim, group: 1 },
  { kind: "k8s-secret-value", re: /^\s*(?:tls\.key|[\w.-]*?(?:password|passwd|secret|token|key))\s*:\s*["']?([A-Za-z0-9+/=]{16,})["']?\s*$/gim, group: 1, textOnly: true },
  { kind: "password-assignment", re: /(?:password|passwd|pwd|passphrase|secret|api[_-]?key|apikey|access[_-]?token|auth[_-]?token|client[_-]?secret|private[_-]?key)["']?\s*[:=]\s*["']([^"'\s]{6,})["']/gi, group: 1 },
  { kind: "password-assignment", re: /^\s*[\w.-]*?(?:password|passwd|secret|passphrase)["']?\s*[:=]\s*([^\s"'#;]{6,})\s*$/gim, group: 1, textOnly: true },
  { kind: "connection-string-password", re: /\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:([^\s@/]{3,})@/gi, group: 1 },
];

/** Values that look like secrets but are placeholders, so masking them would only hide useful context. */
const PLACEHOLDER = /^(?:changeme|change-me|password|secret|example|xxx+|\*+|<[^>]+>|\$\{[^}]+\}|\{\{[^}]+\}\}|%\([^)]+\)s|null|none|true|false|redacted|«redacted:[a-z-]+»)$/i;

export function findSecrets(text: string, opts: { code?: boolean } = {}): SecretMatch[] {
  const out: SecretMatch[] = [];
  for (const m of text.matchAll(PEM_PRIVATE)) out.push({ kind: "private-key", index: m.index!, length: m[0].length });
  for (const { kind, re, group, textOnly } of RULES) {
    if (textOnly && opts.code) continue;
    for (const m of text.matchAll(re)) {
      const v = group ? m[group] : m[0];
      if (!v || PLACEHOLDER.test(v) || /^(0x[0-9a-f]+|\d+)$/i.test(v)) continue;
      // Function calls, env lookups and file paths are references to secrets, not secrets.
      if (kind.startsWith("password") && /[()]|^\/|^\.\/|^env\b|^os\.|^process\./.test(v)) continue;
      const index = m.index! + m[0].indexOf(v);
      out.push({ kind, index, length: v.length });
    }
  }
  // Drop matches nested inside a larger match (e.g. a value inside a PEM block).
  out.sort((a, b) => a.index - b.index || b.length - a.length);
  const merged: SecretMatch[] = [];
  for (const s of out) {
    const last = merged[merged.length - 1];
    if (last && s.index < last.index + last.length) continue;
    merged.push(s);
  }
  return merged;
}

export function redact(text: string): string {
  const ms = findSecrets(text);
  let out = text;
  for (const m of ms.reverse()) out = out.slice(0, m.index) + `«redacted:${m.kind}»` + out.slice(m.index + m.length);
  return out;
}

/** Like redact(), but keeps every newline so line numbers still line up (used on whole files before snippets are cut). */
export function redactKeepLines(text: string): string {
  const ms = findSecrets(text);
  let out = text;
  for (const m of ms.reverse()) {
    const nl = (text.slice(m.index, m.index + m.length).match(/\n/g) ?? []).length;
    out = out.slice(0, m.index) + `«redacted:${m.kind}»` + "\n".repeat(nl) + out.slice(m.index + m.length);
  }
  return out;
}

/** Safe one-line snippet for reports: masked, trimmed and capped. */
export function snippet(line: string, max = 200): string {
  const s = redact(line).replace(/\t/g, " ").trim();
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}
