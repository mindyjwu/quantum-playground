// Browser entry point for the web Scanner page. Everything here runs in the visitor's browser: no file content is
// uploaded anywhere. No Node.js built-ins are imported (checked by tests/browser.test.ts).
// Not available in the browser: certificate, private-key and keystore parsing (needs node:crypto), git owners,
// contracts (PDF parsing) and the AI review. Private keys are still caught and masked by the secrets detector.
import { BRAND } from "./brand.ts";
import { suggestFixes, type FixSuggestion } from "./fix/fixes.ts";
import { fixesPatch } from "./fix/patch.ts";
import { sortFindings } from "./catalog.ts";
import { scanTextCore } from "./scan-core.ts";
import { helmContext } from "./detectors/helm.ts";
import { parseDependencyFile, type Dependency } from "./deps/parse.ts";
import type { ScanResult } from "./types.ts";

export { BRAND } from "./brand.ts";
export { buildPlan, WAVES, whatOf, type Plan, type PlanItem } from "./plan.ts";
export { planCsv, planHtml, planMarkdown, RISK_TEXT, actionable } from "./output/plan-formats.ts";
export { cisoFacts, cisoHtml, cisoMarkdown } from "./output/ciso.ts";
export { toCbom } from "./output/cbom.ts";
export { compareSnapshots, needsAction, type Progress, type ProgressItem, type PlanSnapshot } from "./progress.ts";
export { burndownSvg, progressHeadline, progressHtml, progressMarkdown } from "./output/progress-formats.ts";
export { sectorProfile, SECTOR_IDS, SECTORS, type SectorId } from "./sectors.ts";
export { redact } from "./redact.ts";
export { suggestFixes, type FixSuggestion } from "./fix/fixes.ts";
export { fixesPatch } from "./fix/patch.ts";
export { assessDependencies, missingText, readinessSummary, STATE_TEXT, type LibraryStatus, type LibraryState, type ReadinessSummary } from "./deps/assess.ts";
export type { Finding, ScanResult, Risk } from "./types.ts";

export const BROWSER_LIMITS = { maxFiles: 2000, maxFileBytes: 2 * 1024 * 1024, maxTotalBytes: 50 * 1024 * 1024 };
const SKIP_DIR = /(^|\/)(\.git|node_modules|\.next|dist|build|out|target|__pycache__|\.venv|venv|\.tox|\.gradle|\.idea|\.vscode|coverage|\.terraform|vendor|third_party|third-party|bower_components)\//;

export interface BrowserFile { path: string; text: string; size?: number }

/** Scan files the visitor picked or pasted. Paths use forward slashes; binary files should be filtered by the caller. */
export function scanFiles(files: BrowserFile[], opts: { root?: string; now?: Date } = {}): ScanResult {
  let scanned = 0, skipped = 0, total = 0;
  const findings = [];
  const dependencies: Dependency[] = [];
  const helmValues = helmContext(files.map((f) => ({ path: f.path.replace(/\\/g, "/").replace(/^\/+/, ""), text: f.text })));
  for (const f of files) {
    const path = f.path.replace(/\\/g, "/").replace(/^\/+/, "");
    const size = f.size ?? f.text.length;
    total += size;
    if (scanned >= BROWSER_LIMITS.maxFiles || size > BROWSER_LIMITS.maxFileBytes || total > BROWSER_LIMITS.maxTotalBytes || SKIP_DIR.test(path) || f.text.slice(0, 8192).includes("\0")) { skipped++; continue; }
    scanned++;
    findings.push(...scanTextCore(path, f.text, undefined, undefined, { helmValues }));
    dependencies.push(...parseDependencyFile(path, f.text));
  }
  return {
    tool: { name: BRAND.name, version: BRAND.version }, root: opts.root ?? "browser-scan",
    startedAt: (opts.now ?? new Date()).toISOString(), filesScanned: scanned, filesSkipped: skipped, findings: sortFindings(findings), dependencies,
  };
}

/**
 * Fix suggestions for files scanned in the browser, and the patch. When every file sits under one picked folder, patch
 * paths are relative to that folder, so it applies from inside it.
 */
export function browserFixes(result: ScanResult, files: BrowserFile[]): { fixes: FixSuggestion[]; patch: string } {
  const byPath = new Map(files.map((f) => [f.path.replace(/\\/g, "/").replace(/^\/+/, ""), f.text]));
  const fixes = suggestFixes(result.findings, (file, n) => byPath.get(file)?.split("\n")[n - 1]);
  const tops = new Set([...byPath.keys()].map((p) => (p.includes("/") ? p.split("/")[0] : "")));
  const strip = tops.size === 1 && !tops.has("") ? [...tops][0] : undefined;
  const { patch } = fixesPatch(fixes, (file) => byPath.get(file), { stripPrefix: strip });
  return { fixes, patch: patch ? `${BRAND.name} suggested fixes: ${fixes.length} edit${fixes.length === 1 ? "" : "s"}. Nothing has been applied.\nReview each one, then apply ${strip ? "from inside the folder you picked" : "from the folder that holds these files"}: git apply fixes.patch (or: patch -p1 < fixes.patch)\n\n${patch}` : "" };
}
