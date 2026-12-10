// Text scanning shared by Node (scan.ts) and the browser (browser.ts). No Node.js built-ins here.
import { findingId } from "./catalog.ts";
import { langOf, scanCode } from "./detectors/code.ts";
import { scanConfig } from "./detectors/config.ts";
import { scanKeyText } from "./detectors/keys.ts";
import { scanSecrets } from "./detectors/secrets.ts";
import { redactKeepLines } from "./redact.ts";
import type { Finding } from "./types.ts";

/**
 * Code, config, key and secret detectors on one file's text. `extra` = findings from Node-only detectors
 * (certificates, keystores), which also report text keys themselves, so `keys` is false then.
 */
export function scanTextCore(file: string, text: string | null, extra?: Omit<Finding, "id">[], redacted = text === null ? null : redactKeepLines(text)): Finding[] {
  const raw: Omit<Finding, "id">[] = [...(extra ?? [])];
  if (text !== null && redacted !== null) {
    if (!extra) raw.push(...scanKeyText(file, text, redacted));
    if (langOf(file)) raw.push(...scanCode(file, text, redacted));
    else raw.push(...scanConfig(file, text, redacted));
    raw.push(...scanSecrets(file, text, redacted));
  }
  // A secret already reported by a more specific detector (k8s Secret, keystore) on the same line is not repeated.
  const specific = new Set(raw.filter((f) => f.risk === "secret-exposed" && f.detector !== "secrets").map((f) => f.line));
  const kept = raw.filter((f) => !(f.detector === "secrets" && f.ruleId === "secrets.k8s-secret-value" && specific.has(f.line)));
  return kept.map((f) => ({ id: findingId(f), ...f }));
}
