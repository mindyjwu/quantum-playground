#!/usr/bin/env node
import { fileURLToPath } from "node:url";
import { accessSync, constants as fsConstants, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { suggestFixes } from "./fix/fixes.ts";
import { fixesPatch } from "./fix/patch.ts";
import { analyzeWithAi, type AiRunResult } from "./ai/analyze.ts";
import { AiProviderError, claudeProvider, DEFAULT_CLAUDE_MODEL } from "./ai/claude.ts";
import { DEFAULT_OLLAMA_MODEL, describeHost, ollamaProvider, parseOllamaHost } from "./ai/ollama.ts";
import { PROVIDERS, type LlmProvider, type ProviderId } from "./ai/provider.ts";
import { evaluateProvider, loadVerdictSet, parseVerdictSet, verdictReportMarkdown } from "./ai/verdict-eval.ts";
import { compareToBaseline, fingerprints, readBaseline, toBaseline, type BaselineComparison, type BaselineEntry } from "./baseline.ts";
import { BRAND } from "./brand.ts";
import { contractOwner, scanContracts, type ContractScan } from "./contracts/index.ts";
import { toCbom } from "./output/cbom.ts";
import { cisoHtml, cisoMarkdown } from "./output/ciso.ts";
import { planCsv, planHtml, planMarkdown } from "./output/plan-formats.ts";
import { certificatesCsv, certificatesHeadline, certificatesIcs } from "./output/certs-formats.ts";
import { portfolioCsv, portfolioHeadline, portfolioHtml, portfolioMarkdown } from "./output/portfolio-formats.ts";
import { buildPortfolio, checkPlan, type Portfolio, type PortfolioInput } from "./portfolio.ts";
import { ciSummaryMarkdown, toSarif } from "./output/sarif.ts";
import { OwnerResolver } from "./owners.ts";
import { buildPlan, type Plan } from "./plan.ts";
import { compareSnapshots, type PlanSnapshot } from "./progress.ts";
import { progressHeadline, progressHtml, progressMarkdown } from "./output/progress-formats.ts";
import { liveFindings } from "./live/findings.ts";
import { MAX_TARGETS, parseTarget, parseTargetsFile, probeAll, targetUri, type Target } from "./live/probe.ts";
import { scan, sortFindings, summarize } from "./scan.ts";
import { SECTOR_IDS, sectorProfile } from "./sectors.ts";
import type { Risk, ScanResult } from "./types.ts";
import { IMAGE_FILE } from "./image/index.ts";

const FORMATS = ["json", "cbom", "csv", "md", "html", "ciso", "sarif", "summary", "baseline", "patch", "ics"] as const;

const HELP = `${BRAND.name} ${BRAND.version}: find quantum-vulnerable cryptography and exposed secrets, and plan the migration.

Usage:
  ${BRAND.cli} scan <path> [options]
                         Also reads manifests and lockfiles (npm, PyPI, Cargo, Go, Maven/Gradle, RubyGems, Composer,
                         NuGet) to say whether your crypto libraries and runtimes can do post-quantum cryptography yet
  ${BRAND.cli} probe <host[:port]>... [--targets <file>] [options]
                         Check what live servers you own actually negotiate: TLS versions, whether they choose
                         post-quantum hybrid key exchange (X25519MLKEM768) when offered, weak suites, and the
                         certificate; for SSH (port 22 or ssh://host), the key exchange and host key algorithms.
                         Writes the same reports as scan. A targets file has one host per line, optionally followed
                         by an owner. Only the hosts you list are contacted; no ranges or port scans
  ${BRAND.cli} compare <report> <report> [<report>...] [--out <dir>]
                         Track migration progress across scans. Each <report> is a report folder (or its
                         plan.json) from an earlier scan; they are put in date order and the oldest is the
                         baseline. Writes progress.json, progress.md and progress.html (default: ./${BRAND.cli}-progress)
  ${BRAND.cli} portfolio <repo-or-report>... [--repos <file>] [--out <dir>]
                         Roll many repositories up into one view: which need work first, totals per team,
                         certificates found in more than one repository, and libraries that block several at once.
                         Each argument is a repository folder (scanned now, full reports in <out>/repos/<name>) or an
                         earlier report folder or plan.json. A repos file has one path per line, optionally followed
                         by a team. Writes portfolio.md, portfolio.html, portfolio.csv, portfolio.json and one
                         certificates.ics for every repository (default: ./${BRAND.cli}-portfolio). --sector, --no-git,
                         --no-fixes, --include-vendor and --fail-on apply to each scan
  ${BRAND.cli} eval-ai [--provider <name>] [--model <id>] [--ollama-host <url>] [--dry-run] [--max-dismissed <rate>]
                         Measure an AI reviewer on ${BRAND.name}'s hand-labelled findings before you trust it: how many real
                         issues it dismisses, and how many false positives it catches. Writes ai-eval.json and
                         ai-eval.md (default: ./${BRAND.cli}-ai-eval). --dry-run writes the requests and sends nothing.
                         --max-dismissed 0.05 exits 1 if more than 5% of real issues are called false positives

Options:
  --out <dir>            Where to write reports (default: ./${BRAND.cli}-report)
  --format <list>        Comma-separated: ${FORMATS.join(", ")} (default: all)
  --sector <name>        Risk profile and references: general | ${SECTOR_IDS.join(" | ")} (default: general)
  --shelf-life <years>   How long your data stays sensitive (overrides the sector's assumption)
  --contracts <path>     Also review contracts (folder or file: .docx, .pdf, .txt, .md) for clauses that
                         require quantum-vulnerable or weak cryptography or would slow the migration
  --probe <targets>      With scan: also probe live servers (a targets file, or a comma-separated list) and
                         put the results in the same plan
  --timeout <ms>         Per-connection timeout for probes (default 5000)
  --no-fixes             Don't suggest fixes (by default, mechanical fixes are written to fixes.patch; nothing is applied)
  --no-git               Do not use git blame/log for owner assignment (CODEOWNERS is still used)
  --fail-on <risk>       Exit with code 1 if any finding is at least this severe:
                         secret-exposed | classically-weak | quantum-vulnerable
  --baseline <file>      Known findings from an earlier scan (qsafe-baseline.json, findings.json or qsafe.sarif).
                         --fail-on then counts only NEW findings, and SARIF marks each result new or unchanged
  --include-vendor       Also scan vendor/ and third_party/ directories
  --quiet                Only print the summary line
  -h, --help             Show this help
  -V, --version          Show the version

AI review (optional, off by default):
  --ai                   Ask an AI model to review findings (explanations, steps, effort, false positives)
  --provider <name>      claude (default), or ollama: an open-weight model on your own machine or network,
                         so code never leaves your environment
  --model <id>           Model id (default for claude: ${DEFAULT_CLAUDE_MODEL}; for ollama: ${DEFAULT_OLLAMA_MODEL})
  --ollama-host <url>    Where Ollama runs (default: $OLLAMA_HOST, then http://127.0.0.1:11434)
  --ai-dry-run           Write the exact AI requests to ai-requests.json and send nothing
  --ai-max <n>           Review at most n distinct finding patterns (default 200)
  --ai-batch <n>         Finding patterns per request (default 20 for claude, 5 for ollama)

Without --ai everything runs locally and nothing is sent over the network.
With --ai, only redacted one-line snippets, file paths and rule ids are sent. Secret findings,
owner names, emails, git history and contract text are never sent, and every request is checked for secrets first.
Claude credentials: \`ant auth login\`, or set ANTHROPIC_API_KEY.
Ollama: install from ollama.com, then \`ollama pull ${DEFAULT_OLLAMA_MODEL}\`. No account or key needed.`;

const PLANNED: Record<string, string> = {};
const SEVERITY: Risk[] = ["secret-exposed", "classically-weak", "quantum-vulnerable"];

export function parseArgs(argv: string[]) {
  const o = {
    cmd: "", path: "", out: `./${BRAND.cli}-report`, formats: [...FORMATS] as string[], failOn: undefined as Risk | undefined,
    includeVendor: false, quiet: false, help: false, version: false, error: "",
    contracts: undefined as string | undefined, baseline: undefined as string | undefined, more: [] as string[], outSet: false,
    sector: undefined as string | undefined, shelfLife: undefined as number | undefined, git: true, fixes: true,
    ai: false, provider: "claude" as ProviderId, model: undefined as string | undefined, aiDryRun: false, aiMax: 200,
    aiBatch: undefined as number | undefined, ollamaHost: undefined as string | undefined,
    dryRun: false, maxDismissed: undefined as number | undefined, cases: undefined as string | undefined,
    probe: undefined as string | undefined, targets: undefined as string | undefined, timeout: 5000,
    repos: undefined as string | undefined,
  };
  const rest = [...argv];
  const val = (a: string) => { const v = rest.shift(); if (v === undefined || v.startsWith("--")) { o.error = `${a} needs a value`; return ""; } return v; };
  while (rest.length) {
    const a = rest.shift()!;
    if (a === "-h" || a === "--help") o.help = true;
    else if (a === "-V" || a === "--version") o.version = true;
    else if (a === "--out") { o.out = val(a); o.outSet = true; }
    else if (a === "--format") o.formats = val(a).split(",").map((s) => s.trim()).filter(Boolean);
    else if (a === "--fail-on") { const v = val(a) as Risk; if (!SEVERITY.includes(v)) o.error = `--fail-on must be one of ${SEVERITY.join(", ")}`; else o.failOn = v; }
    else if (a === "--sector") { const v = val(a); if (v === "general" || v === "generic") o.sector = undefined; else if (!(SECTOR_IDS as string[]).includes(v)) o.error = `--sector must be one of general, ${SECTOR_IDS.join(", ")}`; else o.sector = v; }
    else if (a === "--shelf-life") { const v = Number(val(a)); if (!Number.isFinite(v) || v < 0 || v > 100) o.error = "--shelf-life must be a number of years between 0 and 100"; else o.shelfLife = v; }
    else if (a === "--contracts") o.contracts = val(a);
    else if (a === "--probe") o.probe = val(a);
    else if (a === "--targets") o.targets = val(a);
    else if (a === "--repos") o.repos = val(a);
    else if (a === "--timeout") { const v = Number(val(a)); if (!Number.isInteger(v) || v < 100 || v > 60000) o.error = "--timeout must be a whole number of milliseconds from 100 to 60000"; else o.timeout = v; }
    else if (a === "--baseline") o.baseline = val(a);
    else if (a === "--no-git") o.git = false;
    else if (a === "--no-fixes") o.fixes = false;
    else if (a === "--include-vendor") o.includeVendor = true;
    else if (a === "--quiet") o.quiet = true;
    else if (a === "--ai") o.ai = true;
    else if (a === "--ai-dry-run") { o.ai = true; o.aiDryRun = true; }
    else if (a === "--dry-run") o.dryRun = true;
    else if (a === "--cases") o.cases = val(a);
    else if (a === "--max-dismissed") { const v = Number(val(a)); if (!Number.isFinite(v) || v < 0 || v > 1) o.error = "--max-dismissed must be a fraction from 0 to 1, e.g. 0.05"; else o.maxDismissed = v; }
    else if (a === "--provider") { const v = val(a) as ProviderId; if (!PROVIDERS.includes(v)) o.error = `--provider must be one of ${PROVIDERS.join(", ")}`; else o.provider = v; }
    else if (a === "--model") o.model = val(a);
    else if (a === "--ai-max") { const v = Number(val(a)); if (!Number.isInteger(v) || v < 1) o.error = "--ai-max must be a positive whole number"; else o.aiMax = v; }
    else if (a === "--ai-batch") { const v = Number(val(a)); if (!Number.isInteger(v) || v < 1 || v > 100) o.error = "--ai-batch must be a whole number from 1 to 100"; else o.aiBatch = v; }
    else if (a === "--ollama-host") { o.ollamaHost = val(a); try { parseOllamaHost(o.ollamaHost); } catch (e) { o.error = (e as Error).message; } }
    else if (PLANNED[a.split("=")[0]]) { o.error = `${a.split("=")[0]} is planned for milestone ${PLANNED[a.split("=")[0]]} and not available yet.`; if (!a.includes("=")) rest.shift(); }
    else if (a.startsWith("-")) o.error = `Unknown option ${a}`;
    else if (!o.cmd) o.cmd = a;
    else if (!o.path) o.path = a;
    else if (o.cmd === "compare" || o.cmd === "probe" || o.cmd === "portfolio") o.more.push(a);
    else o.error = `Unexpected argument ${a}`;
  }
  for (const f of o.formats) if (!(FORMATS as readonly string[]).includes(f)) o.error = `Unknown format ${f} (${FORMATS.join(", ")})`;
  return o;
}

const COLOR = process.stdout.isTTY && !process.env.NO_COLOR;
const c = (code: number, s: string) => (COLOR ? `\x1b[${code}m${s}\x1b[0m` : s);
const RISK_LABEL: Record<Risk, string> = {
  "secret-exposed": c(35, "SECRET   "), "classically-weak": c(31, "WEAK NOW "), "quantum-vulnerable": c(33, "QUANTUM  "), "contract-gap": c(34, "CONTRACT "),
  "quantum-weakened": c(36, "WEAKENED "), hybrid: c(32, "HYBRID   "), "quantum-safe": c(32, "OK       "), info: c(90, "INFO     "),
};

export interface ProviderOptions { ollamaHost?: string }
export interface MainDeps { provider?: (id: ProviderId, model: string | undefined, opts: ProviderOptions) => Promise<LlmProvider>; now?: Date }

/** The real providers. Claude goes to the Anthropic API; Ollama stays on this machine or the network you point it at. */
export function makeProvider(id: ProviderId, model: string | undefined, opts: ProviderOptions): Promise<LlmProvider> {
  if (id === "claude") return claudeProvider({ model });
  if (id === "ollama") return ollamaProvider({ model, host: opts.ollamaHost });
  return Promise.reject(new AiProviderError(`${id} is not available`));
}

export async function main(argv: string[], deps: MainDeps = {}): Promise<number> {
  const o = parseArgs(argv);
  if (o.version) { console.log(`${BRAND.name} ${BRAND.version}`); return 0; }
  if (o.help || (!o.cmd && !o.error)) { console.log(HELP); return o.help ? 0 : 2; }
  if (o.error) { console.error(`error: ${o.error}\n\n${HELP}`); return 2; }
  if (o.cmd === "compare") return compare(o);
  if (o.cmd === "eval-ai") return evalAi(o, deps);
  if (o.cmd === "portfolio") return portfolio(o, deps);
  if (o.cmd !== "scan" && o.cmd !== "probe") { console.error(`error: unknown command "${o.cmd}"\n\n${HELP}`); return 2; }
  const probeOnly = o.cmd === "probe";
  let targets: Target[] = [];
  if (probeOnly || o.probe) {
    const t = readTargets(probeOnly ? [o.path, ...o.more].filter(Boolean) : [], probeOnly ? o.targets : o.probe);
    if ("error" in t) { console.error(`error: ${t.error}`); return 2; }
    targets = t.targets;
  }
  if (probeOnly) { o.path = "."; o.git = false; }
  else if (!o.path || !existsSync(o.path)) { console.error(`error: path not found: ${o.path || "(none)"}`); return 2; }
  const outError = writableDir(resolve(o.out));
  if (outError) { console.error(`error: ${outError}`); return 2; }

  if (o.contracts !== undefined && !existsSync(o.contracts)) { console.error(`error: contracts path not found: ${o.contracts}`); return 2; }
  let known: BaselineEntry[] | undefined;
  if (o.baseline !== undefined) {
    if (!existsSync(o.baseline)) { console.error(`error: baseline not found: ${o.baseline}`); return 2; }
    try { known = readBaseline(readFileSync(o.baseline, "utf8")); }
    catch (e) { console.error(`error: ${o.baseline}: ${(e as Error).message}`); return 2; }
  }

  let code: ScanResult;
  try {
    code = probeOnly
      ? { tool: { name: BRAND.name, version: BRAND.version }, root: "live-servers", startedAt: (deps.now ?? new Date()).toISOString(), filesScanned: 0, filesSkipped: 0, findings: [], warnings: [] }
      : scan(o.path, { includeVendor: o.includeVendor, now: deps.now });
  } catch (e) {
    // Only a container image is read as a whole archive; anything else here is a bad input, said plainly.
    console.error(`error: ${o.path}: ${(e as Error).message}. ${BRAND.cli} reads .tar files written by \`docker save\` (or an OCI image layout); to scan a source archive, unpack it and scan the folder.`);
    return 2;
  }
  const liveOwner = new Map(targets.map((t) => [targetUri(t), t.owner]));
  if (targets.length) {
    // Always said, even with --quiet: this contacts other machines.
    console.error(c(90, `Probing ${targets.length} server${targets.length === 1 ? "" : "s"} you listed (TLS: 5 short connections each; SSH: 1). Only probe systems you own or are authorised to test.`));
    const live = liveFindings(await probeAll(targets, { timeoutMs: o.timeout }));
    code.findings = sortFindings([...code.findings, ...live.findings]);
    code.warnings = [...(code.warnings ?? []), ...live.warnings];
    code.live = { probed: live.probed, reachable: live.reachable };
  }
  let contracts: ContractScan | undefined;
  if (o.contracts) contracts = await scanContracts(o.contracts);
  const r = contracts ? { ...code, findings: [...code.findings, ...contracts.findings], warnings: [...(code.warnings ?? []), ...contracts.warnings], contractsScanned: contracts.scanned } : code;
  const s = summarize(r);
  const sector = sectorProfile(o.sector, o.shelfLife);
  // An image's paths are inside the image, not this checkout: no owners from git or CODEOWNERS, and no fixes.
  const isImage = !!code.image;
  const owners = new OwnerResolver(o.path, { git: o.git && !isImage });
  const scanDir = statSync(o.path).isDirectory() ? resolve(o.path) : dirname(resolve(o.path));
  const fileCache = new Map<string, string | undefined>();
  const readScanned = (f: string) => {
    if (f.includes("://") || isImage) return undefined; // a live server or a file inside an image, not a file here
    if (!fileCache.has(f)) {
      const abs = resolve(scanDir, f);
      // Only files inside the scanned folder.
      let text: string | undefined;
      if (!relative(scanDir, abs).startsWith("..")) { try { text = readFileSync(abs, "utf8"); } catch { text = undefined; } }
      fileCache.set(f, text);
    }
    return fileCache.get(f);
  };
  const out = resolve(o.out);
  mkdirSync(out, { recursive: true });
  const written: string[] = [];
  const write = (name: string, body: string) => { writeFileSync(join(out, name), body); written.push(name); };

  let ai: AiRunResult | undefined;
  let aiMeta: { used: boolean; provider?: string; model?: string; sent?: number; flaggedFalsePositive?: number; error?: string } = { used: false };
  if (o.ai) {
    try {
      const provider = o.aiDryRun
        ? { id: o.provider, model: o.model ?? (o.provider === "ollama" ? DEFAULT_OLLAMA_MODEL : DEFAULT_CLAUDE_MODEL), local: o.provider === "ollama", generateJson: async () => ({ items: [] }) }
        : await (deps.provider ?? makeProvider)(o.provider, o.model, { ollamaHost: o.ollamaHost });
      if (!o.aiDryRun) {
        const host = (provider as { host?: Parameters<typeof describeHost>[0] }).host;
        const where = host ? ` ${describeHost(host)}` : provider.local ? " on this machine" : "";
        // Leaving the machine is worth saying even with --quiet.
        if (!o.quiet || (host && !host.loopback)) console.error(c(host && !host.loopback ? 33 : 90, `AI review: sending redacted finding patterns to ${provider.id} (${provider.model})${where}. Secrets, owners, git history and contract text are not sent.`));
      }
      ai = await analyzeWithAi(r.findings, provider, { max: o.aiMax, dryRun: o.aiDryRun, batchSize: o.aiBatch ?? (o.provider === "ollama" ? 5 : 20) });
      if (o.aiDryRun) {
        write("ai-requests.json", JSON.stringify({ provider: provider.id, model: provider.model, note: "Nothing was sent. These are the exact requests --ai would send.", requests: ai.requests }, null, 2));
        aiMeta = { used: false };
      } else {
        const flagged = [...ai.notes.values()].filter((n) => n.verdict === "likely-false-positive").length;
        aiMeta = { used: ai.notes.size > 0, provider: provider.id, model: provider.model, sent: ai.sent, flaggedFalsePositive: flagged, error: ai.error };
        if (ai.error) console.error(c(33, `AI review stopped: ${ai.error} The plan below is complete without it.`));
      }
    } catch (e) {
      aiMeta = { used: false, error: (e as Error).message };
      console.error(c(33, `AI review skipped: ${(e as Error).message} The plan below is complete without it.`));
    }
  }

  const fixes = o.fixes ? suggestFixes(r.findings, (f, n) => readScanned(f)?.split("\n")[n - 1]) : [];
  const plan = buildPlan({ fixes: o.fixes ? fixes : undefined, result: r, sector, owners: (f) => (f.detector.startsWith("live/") ? liveOwnerOf(liveOwner.get(f.file), f.file) : f.detector === "contract" && contracts ? contractOwner(contracts, f.file) : isImage ? { owner: null, source: "none", confidence: "low", evidence: [] } : owners.resolve(f.file, f.line)), ai: o.aiDryRun ? undefined : ai?.notes, aiMeta, now: deps.now });
  if (o.formats.includes("json")) { write("findings.json", JSON.stringify(r, null, 2)); write("plan.json", JSON.stringify(plan, null, 2)); }
  if (o.formats.includes("cbom")) write("cbom.cdx.json", JSON.stringify(toCbom(code), null, 2));
  if (o.formats.includes("csv")) { write("migration-plan.csv", planCsv(plan)); if (plan.certificates) write("certificates.csv", certificatesCsv(plan)); }
  if (o.formats.includes("ics") && plan.certificates) write("certificates.ics", certificatesIcs(plan));
  if (o.formats.includes("md")) write("migration-plan.md", planMarkdown(plan));
  if (o.formats.includes("html")) write("migration-plan.html", planHtml(plan));
  if (o.formats.includes("ciso")) { write("ciso-summary.md", cisoMarkdown(plan)); write("ciso-summary.html", cisoHtml(plan)); }

  const fps = fingerprints(r.findings);
  const base: BaselineComparison | undefined = known ? compareToBaseline(r.findings, known) : undefined;
  const gate = o.failOn ? SEVERITY.indexOf(o.failOn) : -1;
  const failing = r.findings.filter((f) => { const i = SEVERITY.indexOf(f.risk); return gate >= 0 && i >= 0 && i <= gate && base?.state.get(f.id) !== "unchanged"; });
  if (o.formats.includes("sarif")) {
    // Paths in SARIF are relative to the repository root, which in CI is the working directory.
    const rel = relative(process.cwd(), resolve(o.path)).replace(/\\/g, "/");
    write("qsafe.sarif", JSON.stringify(toSarif(plan, { fingerprints: fps, baseline: base, uriPrefix: isImage || rel.startsWith("..") || isAbsolute(rel) ? "" : rel }), null, 2));
  }
  if (o.formats.includes("summary")) {
    write("ci-summary.md", ciSummaryMarkdown(plan, { baseline: base, failOn: o.failOn, failing: failing.length }));
    const needAction = r.findings.filter((f) => !["quantum-safe", "info", "hybrid"].includes(f.risk));
    write("ci-result.json", JSON.stringify({
      findings: needAction.length, newFindings: base ? needAction.filter((f) => base.state.get(f.id) === "new").length : needAction.length,
      fixedSinceBaseline: base?.fixedCount ?? null, failOn: o.failOn ?? null, failing: failing.length, gate: o.failOn ? (failing.length ? "failed" : "passed") : "off",
    }, null, 2));
  }
  let patchNote = "";
  if (o.formats.includes("patch") && fixes.length) {
    // Always use repository-root paths inside git, even with --no-git: `git apply` run in a subfolder with
    // folder-relative paths exits 0 and silently changes nothing.
    const prefix = gitPrefix(scanDir);
    const { patch, skipped } = fixesPatch(fixes, readScanned, { prefix });
    const where = prefix !== undefined ? "from the repository root" : "from the scanned folder";
    write("fixes.patch", [
      `${BRAND.name} suggested fixes: ${fixes.length} edit${fixes.length === 1 ? "" : "s"}. Nothing has been applied.`,
      `Review each one (migration-plan.md explains why, what it needs and how to check it), then apply ${where}:`,
      `  git apply --check fixes.patch && git apply fixes.patch      (or: patch -p1 < fixes.patch)`,
      `Edits marked "check versions" add post-quantum options that older software may not recognise.`,
      "", patch,
    ].join("\n"));
    patchNote = `${fixes.length} suggested edit${fixes.length === 1 ? "" : "s"} in fixes.patch (${fixes.filter((f) => f.safety === "tighten").length} tighten, ${fixes.filter((f) => f.safety === "check-versions").length} ${fixes.filter((f) => f.safety === "check-versions").length === 1 ? "needs" : "need"} a version check). Nothing was applied.${skipped.length ? ` Left out (file changed since the scan): ${skipped.join(", ")}.` : ""}`;
  }
  if (o.formats.includes("baseline")) write("qsafe-baseline.json", JSON.stringify(toBaseline(r.findings, deps.now), null, 2));

  if (!o.quiet) {
    for (const i of plan.items.filter((x) => x.risk !== "info" && x.risk !== "quantum-safe")) {
      console.log(`${RISK_LABEL[i.risk]} ${c(1, i.priority)} ${c(1, `${i.file}:${i.line}`)}  ${i.what}`);
      console.log(`          ${c(90, i.message)}`);
      if (i.replacement) console.log(`          ${c(32, "→ " + i.replacement)}`);
      if (i.owner.owner) console.log(`          ${c(90, `owner: ${i.owner.owner} (${i.owner.source})`)}`);
    }
    console.log("");
  }
  for (const w of r.warnings ?? []) console.error(c(33, `warning: ${w.file}: ${w.message}`));
  const by = summarize(code).byRisk, ps = plan.summary;
  if (code.live) {
    const lf = code.findings.filter((f) => f.detector.startsWith("live/"));
    const kx = lf.filter((f) => f.ruleId.endsWith(".key-exchange"));
    console.log(`Live: ${code.live.reachable} of ${code.live.probed} servers answered — key exchange ${kx.filter((f) => f.risk === "hybrid").length} post-quantum hybrid, ${kx.filter((f) => f.risk !== "hybrid").length} classical only; ${lf.filter((f) => f.classicallyWeak).length} weak today.`);
  }
  if (!probeOnly) console.log(`${BRAND.name}: ${code.filesScanned} files, ${code.findings.length} findings — ${by["secret-exposed"] ?? 0} exposed secrets, ${by["classically-weak"] ?? 0} weak today, ${by["quantum-vulnerable"] ?? 0} quantum-vulnerable, ${by["hybrid"] ?? 0} hybrid, ${(by["quantum-safe"] ?? 0) + (by["quantum-weakened"] ?? 0)} OK.`);
  if (contracts) console.log(`Contracts: ${contracts.scanned} documents, ${contracts.findings.length} findings (${contracts.findings.filter((f) => f.risk === "contract-gap").length} contract gaps)${contracts.warnings.length ? `, ${contracts.warnings.length} not analysed` : ""}.`);
  console.log(`Plan (${sector.name}): P1 ${ps.byPriority.P1}, P2 ${ps.byPriority.P2}, P3 ${ps.byPriority.P3}, P4 ${ps.byPriority.P4}; rough effort ${ps.effortDays[0]}–${ps.effortDays[1]} engineer-days; ${ps.unowned} without owner.`);
  if (plan.certificates) console.log(`Certificates: ${certificatesHeadline(plan)}. Reissue-by dates in migration-plan.md and certificates.ics.`);
  if (plan.libraries?.length && plan.summary.readiness) console.log(`Libraries: ${plan.summary.readiness.answer} (migration-plan.md, "Can we migrate yet?")`);
  if (patchNote) console.log(`Fixes: ${patchNote}`);
  if (base) console.log(`Baseline: ${base.newCount} new, ${base.unchangedCount} already known${base.editedCount ? ` (${base.editedCount} on edited lines)` : ""}, ${base.fixedCount} fixed or moved since.`);
  console.log(`Reports: ${written.map((w) => join(o.out, w)).join(", ")}`);

  if (o.failOn) {
    if (failing.length) {
      console.error(c(31, `${BRAND.name} gate failed: ${failing.length} ${base ? "new " : ""}finding${failing.length === 1 ? "" : "s"} at ${o.failOn} or worse.`));
      for (const f of failing.slice(0, 10)) console.error(`  ${f.file}:${f.line}  ${f.risk}  ${f.ruleId}`);
      if (failing.length > 10) console.error(`  … and ${failing.length - 10} more (see the reports).`);
      return 1;
    }
    if (!o.quiet) console.log(`${BRAND.name} gate passed: no ${base ? "new " : ""}findings at ${o.failOn} or worse.`);
  }
  return 0;
}

/** qsafe compare: progress across two or more earlier scans. */
function compare(o: ReturnType<typeof parseArgs>): number {
  const inputs = [o.path, ...o.more].filter(Boolean);
  if (inputs.length < 2) { console.error(`error: compare needs at least two reports (folders with plan.json, or plan.json files)\n\n${HELP}`); return 2; }
  const snaps: PlanSnapshot[] = [];
  for (const p of inputs) {
    const file = existsSync(p) && statSync(p).isDirectory() ? join(p, "plan.json") : p;
    if (!existsSync(file)) { console.error(`error: no plan.json at ${p}. Point compare at a ${BRAND.cli} report folder or its plan.json.`); return 2; }
    let plan: Plan;
    try { plan = JSON.parse(readFileSync(file, "utf8")); } catch { console.error(`error: ${file} is not valid JSON.`); return 2; }
    if (!plan || !Array.isArray(plan.items) || typeof plan.generatedAt !== "string" || !plan.sector) { console.error(`error: ${file} is not a ${BRAND.name} plan.json.`); return 2; }
    snaps.push({ plan });
  }
  const progress = compareSnapshots(snaps);
  const out = resolve(o.outSet ? o.out : `./${BRAND.cli}-progress`);
  const outError = writableDir(out);
  if (outError) { console.error(`error: ${outError}`); return 2; }
  writeFileSync(join(out, "progress.json"), JSON.stringify(progress, null, 2));
  writeFileSync(join(out, "progress.md"), progressMarkdown(progress));
  writeFileSync(join(out, "progress.html"), progressHtml(progress));
  for (const w of progress.warnings) console.error(c(33, `warning: ${w}`));
  console.log(progressHeadline(progress));
  if (!o.quiet) for (const b of progress.byWave.filter((x) => x.baseline || x.open)) console.log(`  ${b.key}: ${b.fixed}/${b.baseline} fixed (${b.percentFixed}%), ${b.added} new, ${b.open} open`);
  console.log(`Reports: ${["progress.json", "progress.md", "progress.html"].map((f) => join(out, f)).join(", ")}`);
  return 0;
}

/** Repository folders and report paths from the command line and a repos file ("path [team]" per line). */
export function parseReposFile(text: string, baseDir: string): { entries: { path: string; team?: string }[]; errors: string[] } {
  const entries: { path: string; team?: string }[] = [], errors: string[] = [];
  text.split(/\r?\n/).forEach((raw, n) => {
    const line = raw.replace(/\s+#.*$/, "").trim();
    if (!line || line.startsWith("#")) return;
    const m = line.match(/^("([^"]+)"|\S+)(?:\s+(.+))?$/);
    if (!m) { errors.push(`line ${n + 1}: can't read "${line}"`); return; }
    const path = m[2] ?? m[1], team = m[3]?.trim();
    entries.push({ path: isAbsolute(path) ? path : join(baseDir, path), ...(team ? { team } : {}) });
  });
  return { entries, errors };
}

/** qsafe portfolio: scan or read many repositories and roll them up. */
async function portfolio(o: ReturnType<typeof parseArgs>, deps: MainDeps): Promise<number> {
  const entries: { path: string; team?: string }[] = [o.path, ...o.more].filter(Boolean).map((path) => ({ path }));
  if (o.repos !== undefined) {
    if (!existsSync(o.repos) || !statSync(o.repos).isFile()) { console.error(`error: repos file not found: ${o.repos}`); return 2; }
    const f = parseReposFile(readFileSync(o.repos, "utf8"), dirname(resolve(o.repos)));
    if (f.errors.length) { console.error(`error: ${o.repos} ${f.errors.join(`\n       ${o.repos} `)}`); return 2; }
    entries.push(...f.entries);
  }
  const unique = [...new Map(entries.map((e) => [resolve(e.path), e])).values()];
  if (!unique.length) { console.error(`error: portfolio needs repository folders or reports. Example: ${BRAND.cli} portfolio ../payments ../mobile-api, or --repos repos.txt\n\n${HELP}`); return 2; }
  const out = resolve(o.outSet ? o.out : `./${BRAND.cli}-portfolio`);
  const outError = writableDir(out);
  if (outError) { console.error(`error: ${outError}`); return 2; }

  const inputs: PortfolioInput[] = [], failed: Portfolio["failed"] = [], used = new Set<string>();
  const uniqueName = (n: string) => { let name = n || "repository", k = 2; while (used.has(name.toLowerCase())) name = `${n}-${k++}`; used.add(name.toLowerCase()); return name; };
  const folder = (n: string) => n.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[.-]+/, "") || "repository";
  const gateFailed: string[] = [];
  for (const e of unique) {
    const abs = resolve(e.path);
    if (!existsSync(abs)) { failed.push({ name: e.path, reason: "path not found" }); continue; }
    const isDir = statSync(abs).isDirectory();
    const report = !isDir ? (abs.endsWith(".json") ? abs : undefined) : existsSync(join(abs, "plan.json")) ? join(abs, "plan.json") : undefined;
    if (report) {
      let plan: Plan;
      try { plan = JSON.parse(readFileSync(report, "utf8")); } catch { failed.push({ name: e.path, reason: `${report} is not valid JSON` }); continue; }
      const bad = checkPlan(plan);
      if (bad) { failed.push({ name: e.path, reason: `${report}: ${bad}` }); continue; }
      const name = uniqueName(plan.root && plan.root !== "live-servers" ? plan.root : basename(dirname(report)));
      inputs.push({ name, team: e.team, plan, source: "report", reportDir: relative(out, dirname(report)).replace(/\\/g, "/") });
      if (!o.quiet) console.log(`  ${name}: read report from ${plan.generatedAt.slice(0, 10)}`);
      continue;
    }
    if (!isDir && !IMAGE_FILE.test(abs)) { failed.push({ name: e.path, reason: "not a folder, a saved container image (.tar), a report folder or a plan.json" }); continue; }
    const name = uniqueName(isDir ? basename(abs) : basename(abs).replace(IMAGE_FILE, ""));
    let dir = join("repos", folder(name)), k = 2;
    while (inputs.some((x) => x.reportDir === dir.replace(/\\/g, "/"))) dir = join("repos", `${folder(name)}-${k++}`);
    const args = ["scan", abs, "--out", join(out, dir), "--quiet", "--format", "json,cbom,csv,md,html,ciso,patch,ics",
      ...(o.sector ? ["--sector", o.sector] : []), ...(o.shelfLife !== undefined ? ["--shelf-life", String(o.shelfLife)] : []),
      ...(o.git ? [] : ["--no-git"]), ...(o.fixes ? [] : ["--no-fixes"]), ...(o.includeVendor ? ["--include-vendor"] : []), ...(o.failOn ? ["--fail-on", o.failOn] : [])];
    const log = console.log;
    let code: number;
    console.log = () => {};
    try { code = await main(args, { now: deps.now }); } catch (err) { code = 2; console.error(`error: ${name}: ${(err as Error).message}`); } finally { console.log = log; }
    if (code === 2 || !existsSync(join(out, dir, "plan.json"))) { failed.push({ name, reason: "the scan failed (see the error above)" }); continue; }
    if (code === 1) gateFailed.push(name);
    const plan: Plan = JSON.parse(readFileSync(join(out, dir, "plan.json"), "utf8"));
    inputs.push({ name, team: e.team, plan, source: "scanned", reportDir: dir.replace(/\\/g, "/") });
    if (!o.quiet) console.log(`  ${name}${e.team ? ` (${e.team})` : ""}: ${plan.summary.total} open, P1 ${plan.summary.byPriority.P1}, P2 ${plan.summary.byPriority.P2}`);
  }
  for (const f of failed) console.error(c(33, `warning: not included: ${f.name}: ${f.reason}`));
  if (!inputs.length) { console.error("error: nothing to roll up: every repository failed."); return 2; }

  const p = buildPortfolio(inputs, { now: deps.now, failed });
  const files: [string, string][] = [
    ["portfolio.json", JSON.stringify(p, null, 2)], ["portfolio.md", portfolioMarkdown(p)], ["portfolio.html", portfolioHtml(p)], ["portfolio.csv", portfolioCsv(p)],
  ];
  if (p.certificates.length) {
    const view = { generatedAt: p.generatedAt, tool: p.tool, root: `portfolio of ${p.totals.repos} repositories`, certificates: p.certificates };
    files.push(["certificates.ics", certificatesIcs(view)], ["certificates.csv", certificatesCsv(view)]);
  }
  for (const [n, body] of files) writeFileSync(join(out, n), body);
  for (const w of p.warnings) console.error(c(33, `warning: ${w}`));
  console.log(`Portfolio: ${portfolioHeadline(p)}`);
  if (!o.quiet) for (const r of p.repos.slice(0, 5)) console.log(`  ${r.rank}. ${r.name}${r.team !== "No team given" ? ` (${r.team})` : ""}: ${r.fixNow} to fix now, P1 ${r.byPriority.P1}, P2 ${r.byPriority.P2}, ${r.open} open`);
  console.log(`Reports: ${files.map(([n]) => join(o.outSet ? o.out : `./${BRAND.cli}-portfolio`, n)).join(", ")}${inputs.some((x) => x.source === "scanned") ? `; each repository's full reports in ${join(o.outSet ? o.out : `./${BRAND.cli}-portfolio`, "repos")}` : ""}`);
  if (failed.length) return 2;
  if (gateFailed.length) { console.error(c(31, `${BRAND.name} gate failed in ${gateFailed.length} repositor${gateFailed.length === 1 ? "y" : "ies"}: ${gateFailed.join(", ")}.`)); return 1; }
  return 0;
}

/** Targets from the command line and/or a targets file (or a comma-separated list, for --probe). */
function readTargets(args: string[], fileOrList?: string): { targets: Target[] } | { error: string } {
  const targets: Target[] = [], errors: string[] = [];
  for (const a of args) { const t = parseTarget(a); if ("error" in t) errors.push(t.error); else targets.push(t); }
  if (fileOrList !== undefined) {
    if (existsSync(fileOrList) && statSync(fileOrList).isFile()) {
      const f = parseTargetsFile(readFileSync(fileOrList, "utf8"));
      targets.push(...f.targets); errors.push(...f.errors.map((e) => `${fileOrList} ${e}`));
    } else for (const a of fileOrList.split(",").filter((x) => x.trim())) { const t = parseTarget(a); if ("error" in t) errors.push(t.error); else targets.push(t); }
  }
  if (errors.length) return { error: errors.join("\n       ") };
  const unique = [...new Map(targets.map((t) => [targetUri(t), t])).values()];
  if (!unique.length) return { error: `no targets to probe. Example: ${BRAND.cli} probe api.example.com ssh://bastion.example.com` };
  if (unique.length > MAX_TARGETS) return { error: `${unique.length} targets; at most ${MAX_TARGETS} per run` };
  return { targets: unique };
}

/** Create the report folder and check it can be written, before any work is done. Returns an error message, or undefined. */
function writableDir(dir: string): string | undefined {
  try { mkdirSync(dir, { recursive: true }); accessSync(dir, fsConstants.W_OK); return undefined; }
  catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    const why = code === "EROFS" ? "the file system is read-only" : code === "EACCES" || code === "EPERM" ? "permission denied" : code === "ENOTDIR" || code === "EEXIST" ? "a file is in the way" : (e as Error).message;
    return `can't write reports to ${dir}: ${why}. Choose a writable folder with --out <dir>. In Docker, mount one: -v "$PWD/qsafe-report:/out" and add --out /out.`;
  }
}

const liveOwnerOf = (owner: string | undefined, file: string) => owner
  ? { owner, source: "metadata" as const, confidence: "high" as const, evidence: [{ source: "metadata" as const, owner, detail: `owner given for ${file} in the targets file` }] }
  : { owner: null, source: "none" as const, confidence: "low" as const, evidence: [] };

/** Path of `dir` inside its git repository ("" at the root), or undefined outside git. */
function gitPrefix(dir: string): string | undefined {
  try { return execFileSync("git", ["rev-parse", "--show-prefix"], { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return undefined; }
}

/** qsafe eval-ai: score an AI reviewer against the hand-labelled verdicts. */
async function evalAi(o: ReturnType<typeof parseArgs>, deps: MainDeps): Promise<number> {
  if (o.path) { console.error(`error: eval-ai takes no path; use --cases <file> for your own labelled set\n\n${HELP}`); return 2; }
  // The single-file build carries the labelled set inline (scripts/bundle.mjs), since there is no fixtures folder.
  const embedded = (globalThis as { __QSAFE_AI_VERDICTS__?: string }).__QSAFE_AI_VERDICTS__;
  const casesFile = o.cases ?? (embedded === undefined ? fileURLToPath(new URL("../fixtures/ai-verdicts.json", import.meta.url)) : "built-in labelled set");
  let set;
  try { set = o.cases === undefined && embedded !== undefined ? parseVerdictSet(embedded) : loadVerdictSet(casesFile); } catch (e) { console.error(`error: can't read ${casesFile}: ${(e as Error).message}`); return 2; }
  const model = o.model ?? (o.provider === "ollama" ? DEFAULT_OLLAMA_MODEL : DEFAULT_CLAUDE_MODEL);
  let provider: LlmProvider;
  try {
    provider = o.dryRun ? { id: o.provider, model, local: o.provider === "ollama", generateJson: async () => ({ items: [] }) } : await (deps.provider ?? makeProvider)(o.provider, o.model, { ollamaHost: o.ollamaHost });
  } catch (e) { console.error(`error: ${(e as Error).message}`); return 2; }
  if (!o.dryRun) console.error(c(90, `Sending ${set.cases.length} fictional labelled findings to ${provider.id} (${provider.model}). No code from your repositories is sent.`));
  let r;
  try { r = await evaluateProvider(set, provider, { batchSize: o.aiBatch ?? (o.provider === "ollama" ? 5 : 20), dryRun: o.dryRun }); }
  catch (e) { console.error(`error: ${(e as Error).message}`); return 2; }
  const out = resolve(o.outSet ? o.out : `./${BRAND.cli}-ai-eval`);
  const outError = writableDir(out);
  if (outError) { console.error(`error: ${outError}`); return 2; }
  if (o.dryRun) {
    writeFileSync(join(out, "ai-eval-requests.json"), JSON.stringify({ provider: provider.id, model: provider.model, note: "Nothing was sent. These are the exact requests eval-ai would send.", requests: r.requests }, null, 2));
    console.log(`Dry run: ${r.requests.length} request(s) for ${set.cases.length} cases written to ${join(out, "ai-eval-requests.json")}. Nothing was sent.`);
    return 0;
  }
  const { requests: _requests, ...json } = r;
  writeFileSync(join(out, "ai-eval.json"), JSON.stringify(json, null, 2));
  writeFileSync(join(out, "ai-eval.md"), verdictReportMarkdown(r, set));
  const s = r.score, p = (x: number) => `${(x * 100).toFixed(1)}%`;
  if (r.error) console.error(c(33, `The run stopped early: ${r.error} Unanswered cases count as wrong.`));
  console.log(`${provider.id} (${provider.model}): dismissed ${s.realDismissed.count} of ${s.realDismissed.of} real issues (${p(s.realDismissed.rate)}), caught ${s.falsePositivesCaught.count} of ${s.falsePositivesCaught.of} false positives (${p(s.falsePositivesCaught.rate)}), exact accuracy ${p(s.accuracy)} (rules alone: ${p(r.baseline.accuracy)}), answered ${s.answered} of ${s.total}.`);
  console.log(`Reports: ${join(out, "ai-eval.json")}, ${join(out, "ai-eval.md")}`);
  if (o.maxDismissed !== undefined && (s.realDismissed.rate > o.maxDismissed || s.answered < s.total)) {
    console.error(c(31, s.answered < s.total ? `Fail: ${s.total - s.answered} case(s) unanswered.` : `Fail: ${p(s.realDismissed.rate)} of real issues dismissed, above --max-dismissed ${p(o.maxDismissed)}.`));
    return 1;
  }
  return 0;
}

// Run when started as `node dist/cli.js` or `tsx src/cli.ts`. The installed `qsafe` command and the single-file build
// start from bin.ts instead, so a symlinked or renamed launcher still runs.
const invoked = process.argv[1] && /cli\.(js|ts)$/.test(process.argv[1]);
if (invoked) main(process.argv.slice(2)).then((code) => (process.exitCode = code));
