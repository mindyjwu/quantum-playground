#!/usr/bin/env node
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { BRAND } from "./brand.js";
import { toCbom } from "./output/cbom.js";
import { scan, summarize } from "./scan.js";
import type { Risk } from "./types.js";

const HELP = `${BRAND.name} ${BRAND.version}: find quantum-vulnerable cryptography and exposed secrets.

Usage:
  ${BRAND.cli} scan <path> [options]

Options:
  --out <dir>            Where to write reports (default: ./${BRAND.cli}-report)
  --format <list>        Comma-separated: json, cbom (default: json,cbom)
  --fail-on <risk>       Exit with code 1 if any finding is at least this severe:
                         secret-exposed | classically-weak | quantum-vulnerable
  --include-vendor       Also scan vendor/ and third_party/ directories
  --quiet                Only print the summary line
  -h, --help             Show this help

Everything runs locally. Nothing is sent over the network.
Planned: --sector (M4), --contracts (M5), --ai (M4).`;

const PLANNED: Record<string, string> = { "--sector": "M4", "--contracts": "M5", "--ai": "M4", "--provider": "M4" };
const SEVERITY: Risk[] = ["secret-exposed", "classically-weak", "quantum-vulnerable"];

export function parseArgs(argv: string[]) {
  const o = { cmd: "", path: "", out: `./${BRAND.cli}-report`, formats: ["json", "cbom"], failOn: undefined as Risk | undefined, includeVendor: false, quiet: false, help: false, error: "" };
  const rest = [...argv];
  while (rest.length) {
    const a = rest.shift()!;
    if (a === "-h" || a === "--help") o.help = true;
    else if (a === "--out") o.out = rest.shift() ?? "";
    else if (a === "--format") o.formats = (rest.shift() ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    else if (a === "--fail-on") { const v = rest.shift() as Risk; if (!SEVERITY.includes(v)) o.error = `--fail-on must be one of ${SEVERITY.join(", ")}`; else o.failOn = v; }
    else if (a === "--include-vendor") o.includeVendor = true;
    else if (a === "--quiet") o.quiet = true;
    else if (PLANNED[a.split("=")[0]]) { o.error = `${a.split("=")[0]} is planned for milestone ${PLANNED[a.split("=")[0]]} and not available yet.`; if (!a.includes("=")) rest.shift(); }
    else if (a.startsWith("-")) o.error = `Unknown option ${a}`;
    else if (!o.cmd) o.cmd = a;
    else if (!o.path) o.path = a;
    else o.error = `Unexpected argument ${a}`;
  }
  for (const f of o.formats) if (!["json", "cbom"].includes(f)) o.error = `Unknown format ${f} (json, cbom)`;
  return o;
}

const COLOR = process.stdout.isTTY && !process.env.NO_COLOR;
const c = (code: number, s: string) => (COLOR ? `\x1b[${code}m${s}\x1b[0m` : s);
const RISK_LABEL: Record<Risk, string> = {
  "secret-exposed": c(35, "SECRET   "), "classically-weak": c(31, "WEAK NOW "), "quantum-vulnerable": c(33, "QUANTUM  "),
  "quantum-weakened": c(36, "WEAKENED "), hybrid: c(32, "HYBRID   "), "quantum-safe": c(32, "OK       "), info: c(90, "INFO     "),
};

export function main(argv: string[]): number {
  const o = parseArgs(argv);
  if (o.help || (!o.cmd && !o.error)) { console.log(HELP); return o.help ? 0 : 2; }
  if (o.error) { console.error(`error: ${o.error}\n\n${HELP}`); return 2; }
  if (o.cmd !== "scan") { console.error(`error: unknown command "${o.cmd}"\n\n${HELP}`); return 2; }
  if (!o.path || !existsSync(o.path)) { console.error(`error: path not found: ${o.path || "(none)"}`); return 2; }

  const r = scan(o.path, { includeVendor: o.includeVendor });
  const s = summarize(r);
  const out = resolve(o.out);
  mkdirSync(out, { recursive: true });
  const written: string[] = [];
  if (o.formats.includes("json")) { writeFileSync(join(out, "findings.json"), JSON.stringify(r, null, 2)); written.push("findings.json"); }
  if (o.formats.includes("cbom")) { writeFileSync(join(out, "cbom.cdx.json"), JSON.stringify(toCbom(r), null, 2)); written.push("cbom.cdx.json"); }

  if (!o.quiet) {
    for (const f of r.findings.filter((x) => x.risk !== "info" && x.risk !== "quantum-safe")) {
      console.log(`${RISK_LABEL[f.risk]} ${c(1, `${f.file}:${f.line}`)}  ${f.algorithm?.name ?? f.cert?.publicKey.name ?? f.protocol?.type.toUpperCase() ?? f.material?.type ?? ""}`);
      console.log(`          ${c(90, f.message)}`);
      if (f.replacement) console.log(`          ${c(32, "→ " + f.replacement)}`);
    }
    console.log("");
  }
  const by = s.byRisk;
  console.log(`${BRAND.name}: ${r.filesScanned} files, ${s.total} findings — ${by["secret-exposed"] ?? 0} exposed secrets, ${by["classically-weak"] ?? 0} weak today, ${by["quantum-vulnerable"] ?? 0} quantum-vulnerable, ${by["hybrid"] ?? 0} hybrid, ${(by["quantum-safe"] ?? 0) + (by["quantum-weakened"] ?? 0)} OK.`);
  console.log(`Reports: ${written.map((w) => join(o.out, w)).join(", ")}`);

  if (o.failOn) {
    const limit = SEVERITY.indexOf(o.failOn);
    if (r.findings.some((f) => { const i = SEVERITY.indexOf(f.risk); return i >= 0 && i <= limit; })) return 1;
  }
  return 0;
}

const invoked = process.argv[1] && /cli\.(js|ts)$/.test(process.argv[1]);
if (invoked) process.exitCode = main(process.argv.slice(2));
