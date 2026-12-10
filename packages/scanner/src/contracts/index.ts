// Contract scanning entry point: find documents, extract text, run clause rules, and name an owner for each one.
import { lstatSync, readdirSync } from "node:fs";
import { basename, join, relative, resolve, sep } from "node:path";
import { sortFindings } from "../scan.ts";
import type { OwnerAssignment, OwnerEvidence } from "../owners.ts";
import type { Finding } from "../types.ts";
import { CONTRACT_EXT, extractContract, type ContractDoc } from "./extract.ts";
import { contractContext, scanContract, type ContractContext } from "./rules.ts";

export { CONTRACT_EXT, extractContract, type ContractDoc } from "./extract.ts";
export { contractContext, scanContract, mentions, CONTRACT_HORIZON, type ContractContext } from "./rules.ts";

const MAX_DOCS = 2000;
const SKIP_DIRS = new Set([".git", "node_modules"]);

export interface ContractScan {
  findings: Finding[];
  warnings: { file: string; message: string }[];
  scanned: number;
  docs: Map<string, { meta: ContractDoc["meta"]; context: ContractContext }>;
}

function listDocs(abs: string): string[] {
  const st = lstatSync(abs);
  if (st.isFile()) return CONTRACT_EXT.test(abs) ? [abs] : [];
  const out: string[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (out.length >= MAX_DOCS) return;
      const p = join(d, e.name);
      if (e.isSymbolicLink()) continue; // never follow links out of the folder
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(p); }
      else if (e.isFile() && CONTRACT_EXT.test(e.name) && !/^readme\.md$/i.test(e.name)) out.push(p);
    }
  };
  walk(abs);
  return out;
}

/**
 * Scan a folder (or one file) of contracts. `prefix` is put in front of each relative path in findings,
 * so reports show e.g. "contracts/bluefin-msa.docx". Nothing leaves the machine.
 */
export async function scanContracts(path: string, opts: { prefix?: string } = {}): Promise<ContractScan> {
  const abs = resolve(path);
  const isFile = lstatSync(abs).isFile();
  const prefix = opts.prefix ?? basename(isFile ? resolve(abs, "..") : abs);
  const res: ContractScan = { findings: [], warnings: [], scanned: 0, docs: new Map() };
  for (const p of listDocs(abs)) {
    const rel = [prefix, isFile ? basename(p) : relative(abs, p).split(sep).join("/")].filter(Boolean).join("/");
    const doc = await extractContract(rel, p);
    res.scanned++;
    for (const w of doc.warnings) res.warnings.push({ file: rel, message: w });
    if (!doc.pages.some((pg) => pg.paragraphs.length)) continue;
    res.docs.set(rel, { meta: doc.meta, context: contractContext(doc) });
    res.findings.push(...scanContract(doc));
  }
  res.findings = sortFindings(res.findings);
  return res;
}

/**
 * Owner of a contract finding, with evidence. Preference: the named contact in a notices clause addressed to our
 * side (who receives legal notices about this agreement), then the document's author metadata. The other party's
 * contact is listed as evidence but never assigned as owner.
 */
export function contractOwner(scan: ContractScan, file: string): OwnerAssignment {
  const d = scan.docs.get(file);
  if (!d) return { owner: null, source: "none", confidence: "low", evidence: [] };
  const ev: OwnerEvidence[] = [];
  const c = d.context;
  if (c.ourContact) ev.push({ source: "metadata", owner: c.ourContact.name, detail: `${file} clause ${c.ourContact.clause}: notices to our side, "Attention: ${c.ourContact.name}${c.ourContact.title ? `, ${c.ourContact.title}` : ""}"` });
  const author = d.meta.author ?? d.meta.lastModifiedBy;
  if (author) ev.push({ source: "metadata", owner: author, detail: `${file} document properties: author "${author}"${c.counterparty && author.toLowerCase().includes(c.counterparty.split(/\s/)[0].toLowerCase()) ? " (looks like the other party)" : ""}` });
  const ownerEv = ev.find((e) => !/looks like the other party/.test(e.detail));
  if (c.theirContact) ev.push({ source: "metadata", owner: c.theirContact.name, detail: `${file} clause ${c.theirContact.clause}: the other party's contact (${c.counterparty ?? "counterparty"}), not an owner` });
  if (!ownerEv) return { owner: null, source: "none", confidence: "low", evidence: ev };
  return { owner: ownerEv.owner, source: "metadata", confidence: c.ourContact && ownerEv.owner === c.ourContact.name ? "medium" : "low", evidence: ev };
}
