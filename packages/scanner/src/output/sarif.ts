// SARIF 2.1.0 (OASIS) output, for GitHub code scanning and any other tool that reads SARIF, plus the short Markdown
// summary shown on a CI run page.
//
// What goes in: rule id, file path, line, the rule-based explanation and fix, priority and score, and suggested
// edits as SARIF fixes (positions plus text from the fix catalogue, never text from the file). What stays out:
// snippets (code scanning shows the line from the repository itself), owners, AI notes, contract findings
// (confidential clause text; they live in the migration plan), and findings that need no action.
import { BRAND } from "../brand.ts";
import { FINGERPRINT_KEY, type BaselineComparison } from "../baseline.ts";
import type { Plan, PlanItem } from "../plan.ts";
import type { Risk } from "../types.ts";
import type { FixSuggestion } from "../fix/fixes.ts";
import { RISK_TEXT } from "./plan-formats.ts";

/** Risks that become SARIF results. Hybrid, quantum-safe and info are good news or context, not alerts. */
export const SARIF_RISKS: Risk[] = ["secret-exposed", "classically-weak", "quantum-vulnerable", "quantum-weakened"];
const LEVEL: Partial<Record<Risk, "error" | "warning" | "note">> = { "secret-exposed": "error", "classically-weak": "error", "quantum-vulnerable": "warning", "quantum-weakened": "note" };
/** GitHub's security-severity scale: 9+ critical, 7–8.9 high, 4–6.9 medium, below 4 low. */
const SECURITY_SEVERITY: Partial<Record<Risk, number>> = { "secret-exposed": 9.0, "classically-weak": 7.5, "quantum-vulnerable": 6.0, "quantum-weakened": 3.0 };

const RISK_HELP: Partial<Record<Risk, string>> = {
  "secret-exposed": "Secret material (a private key, credential or token) is committed to the repository. Rotate it and move it to a secrets manager.",
  "classically-weak": "Cryptography that is already weak against today's attackers, before any quantum computer.",
  "quantum-vulnerable": "Public-key cryptography (RSA, elliptic curves, Diffie-Hellman) that a large quantum computer could break. Data recorded today can be decrypted later.",
  "quantum-weakened": "Symmetric or hash cryptography whose security margin a quantum computer reduces (Grover's algorithm). Usually fixed by larger keys or hashes.",
};
/** "secrets.private-key" → "private key"; "code.python.rsa-keygen" → "python rsa keygen". */
const humanize = (id: string) => id.split(".").slice(1).join(" ").replace(/[-_]/g, " ") || id;
const sentence = (s: string) => s.trim().replace(/[.\s]+$/, "");
// Live server results have no file in the repository to point at, so they stay out of SARIF too.
export const inSarif = (i: PlanItem) => i.detector !== "contract" && !i.detector.startsWith("live/") && SARIF_RISKS.includes(i.risk);

export interface SarifOptions {
  /** Finding id → line-independent fingerprint (baseline.fingerprints). */
  fingerprints: Map<string, string>;
  baseline?: BaselineComparison;
  /** Prepended to every path so URIs are relative to the repository root, e.g. "services/api/". */
  uriPrefix?: string;
}

/** A SARIF fix. Columns count Unicode code points (columnKind). Inserted text comes from the fix catalogue only. */
function sarifFix(f: FixSuggestion, uri: string) {
  const col = (idx: number) => [...f.before.slice(0, idx)].length + 1;
  return {
    description: { text: `${f.id}: ${f.title}. ${f.safety === "check-versions" ? `Check versions first: ${f.requires ?? ""}` : "Removes weak options; very old peers may no longer connect."}`.trim() },
    artifactChanges: [{
      artifactLocation: { uri: encodeURI(uri), uriBaseId: "%SRCROOT%" },
      replacements: f.replacements.map((r) => ({
        deletedRegion: { startLine: f.line, startColumn: col(r.start), endColumn: col(r.end) },
        ...(r.text ? { insertedContent: { text: r.text } } : {}),
      })),
    }],
  };
}

export function toSarif(plan: Plan, o: SarifOptions) {
  const items = plan.items.filter(inSarif);
  const ruleIds = [...new Set(items.map((i) => i.ruleId))].sort();
  const rules = ruleIds.map((id) => {
    const mine = items.filter((i) => i.ruleId === id);
    const worst = SARIF_RISKS.find((r) => mine.some((i) => i.risk === r))!;
    const fix = mine.find((i) => i.replacement)?.replacement;
    return {
      id,
      name: id.replace(/[^A-Za-z0-9]+(.)?/g, (_, ch: string | undefined) => (ch ? ch.toUpperCase() : "")),
      shortDescription: { text: `${RISK_TEXT[worst]}: ${humanize(id)}` },
      fullDescription: { text: RISK_HELP[worst]! },
      help: { text: fix ? `Suggested fix: ${fix}` : "See the QSafe migration plan for this finding.", markdown: fix ? `**Suggested fix:** ${fix}` : "See the QSafe migration plan for this finding." },
      helpUri: `${BRAND.homepage}/tree/main/packages/scanner#readme`,
      defaultConfiguration: { level: LEVEL[worst] },
      properties: { tags: ["security", "cryptography", ...(worst === "quantum-vulnerable" || worst === "quantum-weakened" ? ["post-quantum"] : []), ...(worst === "secret-exposed" ? ["secret"] : [])], "security-severity": SECURITY_SEVERITY[worst]!.toFixed(1) },
    };
  });
  const index = new Map(ruleIds.map((id, n) => [id, n]));
  const p = (o.uriPrefix ?? "").replace(/\\/g, "/").replace(/^(\.\/)+/, "").replace(/\/+$/, "");
  const prefix = p && p !== "." ? `${p}/` : "";
  const fixesFor = (i: PlanItem) => (plan.fixes ?? []).filter((f) => f.findingIds.includes(i.findingId));
  const results = items.map((i) => ({
    ruleId: i.ruleId,
    ruleIndex: index.get(i.ruleId)!,
    level: LEVEL[i.risk]!,
    message: { text: `${sentence(i.what)}: ${sentence(i.message)}.${i.replacement ? ` Suggested fix: ${sentence(i.replacement)}.` : ""} (${BRAND.name} ${i.id}: priority ${i.priority}, score ${i.score}, ${i.waveName}.)` },
    locations: [{ physicalLocation: { artifactLocation: { uri: encodeURI(`${prefix}${i.file}`), uriBaseId: "%SRCROOT%" }, region: { startLine: Math.max(1, i.line) } } }],
    partialFingerprints: { [FINGERPRINT_KEY]: o.fingerprints.get(i.findingId)! },
    ...(o.baseline ? { baselineState: o.baseline.state.get(i.findingId) ?? "new" } : {}),
    ...(fixesFor(i).length ? { fixes: fixesFor(i).map((f) => sarifFix(f, `${prefix}${f.file}`)) } : {}),
    properties: { qsafeId: i.id, risk: i.risk, priority: i.priority, score: i.score, wave: i.wave, confidence: i.confidence },
  }));
  return {
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    version: "2.1.0",
    runs: [{
      tool: { driver: { name: BRAND.name, version: BRAND.version, semanticVersion: BRAND.version, informationUri: BRAND.homepage, rules } },
      columnKind: "unicodeCodePoints",
      results,
      properties: { sector: plan.sector.id, contractFindingsExcluded: plan.items.filter((i) => i.detector === "contract").length },
    }],
  };
}

// ---------- CI summary (GitHub step summary, or any Markdown viewer) ----------
const PRIORITY_ICON: Record<string, string> = { P1: "🔴", P2: "🟠", P3: "🟡", P4: "⚪" };
/** Escape text for a Markdown table cell: no pipes, no HTML, no line breaks, and no @mentions. */
export const mdCell = (s: string) => s.replace(/[\r\n]+/g, " ").replace(/[\\|`*_<>[\]]/g, (c) => `\\${c}`).replace(/@/g, "@​");

export interface CiSummaryOptions { baseline?: BaselineComparison; failOn?: Risk; failing?: number; limit?: number }

export function ciSummaryMarkdown(plan: Plan, o: CiSummaryOptions = {}): string {
  const act = plan.items.filter((i) => i.risk !== "quantum-safe" && i.risk !== "info" && i.risk !== "hybrid");
  const isNew = (i: PlanItem) => !o.baseline || o.baseline.state.get(i.findingId) !== "unchanged";
  const shown = act.filter(isNew);
  const limit = o.limit ?? 25;
  const pri = (xs: PlanItem[]) => (["P1", "P2", "P3", "P4"] as const).map((p) => `${p} ${xs.filter((i) => i.priority === p).length}`).join(" · ");
  const L: string[] = [`## ${BRAND.name}: cryptography scan`, ""];
  L.push(`**${act.length} findings need action** (${pri(act)}), sector: ${plan.sector.name}.`);
  if (o.baseline) L.push("", `Against the baseline: **${o.baseline.newCount} new**, ${o.baseline.unchangedCount} already known, ${o.baseline.fixedCount} fixed or moved since.`);
  if (o.failOn) {
    const n = o.failing ?? 0;
    L.push("", n ? `❌ **Gate failed:** ${n} ${o.baseline ? "new " : ""}finding${n === 1 ? "" : "s"} at \`${o.failOn}\` or worse.` : `✅ **Gate passed:** no ${o.baseline ? "new " : ""}findings at \`${o.failOn}\` or worse.`);
  }
  if (shown.length) {
    L.push("", `### ${o.baseline ? "New findings" : "Findings"}${shown.length > limit ? ` (top ${limit} of ${shown.length})` : ""}`, "", "| | Priority | Risk | Where | What | Suggested fix |", "|---|---|---|---|---|---|");
    for (const i of shown.slice(0, limit)) L.push(`| ${PRIORITY_ICON[i.priority] ?? ""} | ${i.priority} (${i.score}) | ${RISK_TEXT[i.risk]} | \`${i.file.replace(/`/g, "'")}:${i.line}\` | ${mdCell(i.what)} | ${mdCell(i.replacement ?? "")} |`);
  } else if (o.baseline) L.push("", "No new findings since the baseline.");
  if (plan.fixes?.length) L.push("", `🛠️ **${plan.fixes.length} suggested edit${plan.fixes.length === 1 ? "" : "s"}** in \`fixes.patch\`. Nothing was applied; review them before \`git apply\`.`);
  L.push("", `Scores and priorities are rule-based. The full migration plan, CBOM and CISO summary are in the run's \`qsafe-report\` artifact.`);
  return L.join("\n") + "\n";
}
