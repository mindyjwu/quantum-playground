// Who should fix each finding, and why we think so. Sources, strongest first:
//   1. CODEOWNERS (the team that formally owns the path)
//   2. git blame (who last changed that exact line)
//   3. git log (who last changed the file)
//   4. package metadata (package.json author or maintainers)
// Every source that answers is kept as evidence, so a reviewer can see when they disagree.
// Runs git as a subprocess with an argument list (no shell). Nothing here is sent to any AI provider.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

export type OwnerSource = "codeowners" | "git-blame" | "git-log" | "metadata" | "none";
export interface OwnerEvidence { source: Exclude<OwnerSource, "none">; owner: string; detail: string }
export interface OwnerAssignment { owner: string | null; source: OwnerSource; confidence: "high" | "medium" | "low"; evidence: OwnerEvidence[] }

// ---------- CODEOWNERS ----------
export interface CodeownersRule { pattern: string; owners: string[]; line: number; re: RegExp }

/** GitHub CODEOWNERS pattern -> RegExp over a repo-relative path with forward slashes. */
export function codeownersPattern(p: string): RegExp {
  let pat = p.trim();
  const anchored = pat.startsWith("/") || pat.replace(/\/$/, "").includes("/");
  pat = pat.replace(/^\//, "");
  const dirOnly = pat.endsWith("/");
  pat = pat.replace(/\/$/, "");
  let re = "";
  for (let i = 0; i < pat.length; i++) {
    const ch = pat[i];
    if (ch === "*" && pat[i + 1] === "*") {
      if (pat[i + 2] === "/") { re += "(?:.*/)?"; i += 2; } else { re += ".*"; i += 1; }
    } else if (ch === "*") re += "[^/]*";
    else if (ch === "?") re += "[^/]";
    else re += ch.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  const prefix = anchored ? "^" : "^(?:.*/)?";
  // A directory pattern, or a plain name that may be a directory, matches everything below it. A last segment with a
  // wildcard does not: GitHub documents that "docs/*" matches docs/a.md but not docs/sub/a.md.
  const lastHasWildcard = /[*?]/.test(pat.split("/").pop() ?? "");
  const suffix = dirOnly ? "/.*$" : lastHasWildcard ? "$" : "(?:/.*)?$";
  return new RegExp(prefix + re + suffix);
}

export function parseCodeowners(text: string): CodeownersRule[] {
  const rules: CodeownersRule[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const l = raw.replace(/(^|\s)#.*$/, "").trim();
    if (!l || l.startsWith("[")) return; // skip comments and GitLab-style sections
    const [pattern, ...owners] = l.split(/\s+/);
    rules.push({ pattern, owners, line: i + 1, re: codeownersPattern(pattern) });
  });
  return rules;
}

/** Last matching rule wins, as on GitHub. A matching rule with no owners means "explicitly unowned". */
export function matchCodeowners(rules: CodeownersRule[], path: string): CodeownersRule | undefined {
  for (let i = rules.length - 1; i >= 0; i--) if (rules[i].re.test(path)) return rules[i];
  return undefined;
}

const CODEOWNERS_PLACES = [".github/CODEOWNERS", "CODEOWNERS", "docs/CODEOWNERS"];

// ---------- git ----------
function git(cwd: string, args: string[]): string | null {
  try { return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 * 1024 * 1024 }); }
  catch { return null; }
}

interface BlameLine { name: string; mail: string; time: number; summary: string; commit: string }

function parseBlame(porcelain: string): Map<number, BlameLine> {
  const out = new Map<number, BlameLine>();
  const commits = new Map<string, Partial<BlameLine>>();
  let cur: { commit: string; final: number } | null = null;
  for (const l of porcelain.split("\n")) {
    const head = l.match(/^([0-9a-f]{40}) \d+ (\d+)/);
    if (head) { cur = { commit: head[1], final: Number(head[2]) }; if (!commits.has(head[1])) commits.set(head[1], { commit: head[1] }); continue; }
    if (!cur) continue;
    const c = commits.get(cur.commit)!;
    if (l.startsWith("author ")) c.name = l.slice(7);
    else if (l.startsWith("author-mail ")) c.mail = l.slice(12).replace(/[<>]/g, "");
    else if (l.startsWith("author-time ")) c.time = Number(l.slice(12));
    else if (l.startsWith("summary ")) c.summary = l.slice(8);
    else if (l.startsWith("\t")) out.set(cur.final, c as BlameLine);
  }
  return out;
}

const person = (name: string, mail: string) => (mail && mail !== "not.committed.yet" ? `${name} <${mail}>` : name);

// ---------- metadata ----------
function packageAuthor(dir: string, stop: string): { owner: string; file: string } | null {
  for (let d = dir; d.startsWith(stop); d = dirname(d)) {
    const pj = join(d, "package.json");
    if (existsSync(pj)) {
      try {
        const j = JSON.parse(readFileSync(pj, "utf8"));
        const a = j.maintainers?.[0] ?? j.author;
        const s = typeof a === "string" ? a : a?.name ? (a.email ? `${a.name} <${a.email}>` : a.name) : null;
        if (s) return { owner: s, file: relative(stop, pj).split(sep).join("/") };
      } catch { /* ignore unparsable package.json */ }
    }
    if (d === stop || dirname(d) === d) break;
  }
  return null;
}

// ---------- resolver ----------
export class OwnerResolver {
  private rules: CodeownersRule[] = [];
  private codeownersFile: string | null = null;
  private gitRoot: string | null = null;
  private blameCache = new Map<string, Map<number, BlameLine> | null>();
  private logCache = new Map<string, OwnerEvidence | null>();

  private root: string;
  constructor(root: string, opts: { git?: boolean } = {}) {
    this.root = resolve(root);
    for (const p of CODEOWNERS_PLACES) {
      const f = join(this.root, p);
      if (existsSync(f)) { this.rules = parseCodeowners(readFileSync(f, "utf8")); this.codeownersFile = p; break; }
    }
    if (opts.git !== false) {
      const top = git(this.root, ["rev-parse", "--show-toplevel"]);
      this.gitRoot = top ? top.trim() : null;
    }
  }

  get hasGit() { return this.gitRoot !== null; }
  get codeowners() { return this.codeownersFile; }

  private blame(file: string) {
    if (!this.blameCache.has(file)) {
      const out = git(this.root, ["blame", "--line-porcelain", "--", file]);
      this.blameCache.set(file, out ? parseBlame(out) : null);
    }
    return this.blameCache.get(file)!;
  }

  private lastCommit(file: string): OwnerEvidence | null {
    if (!this.logCache.has(file)) {
      const out = git(this.root, ["log", "-1", "--format=%an%x00%ae%x00%h%x00%as%x00%s", "--", file]);
      const [an, ae, h, date, subj] = (out ?? "").trim().split("\0");
      this.logCache.set(file, h ? { source: "git-log", owner: person(an, ae), detail: `last commit to ${file}: ${h} on ${date} ("${subj}")` } : null);
    }
    return this.logCache.get(file)!;
  }

  resolve(file: string, line: number): OwnerAssignment {
    const evidence: OwnerEvidence[] = [];
    const rule = matchCodeowners(this.rules, file);
    if (rule && rule.owners.length) evidence.push({ source: "codeowners", owner: rule.owners.join(" "), detail: `${this.codeownersFile} line ${rule.line}: "${rule.pattern}" -> ${rule.owners.join(" ")}` });
    if (this.gitRoot) {
      const b = this.blame(file)?.get(line);
      if (b && b.commit !== "0".repeat(40)) {
        const date = new Date(b.time * 1000).toISOString().slice(0, 10);
        evidence.push({ source: "git-blame", owner: person(b.name, b.mail), detail: `git blame ${file}:${line}: ${b.commit.slice(0, 7)} on ${date} ("${b.summary}")` });
      }
      const l = this.lastCommit(file);
      if (l) evidence.push(l);
    }
    const meta = packageAuthor(dirname(join(this.root, file)), this.root);
    if (meta) evidence.push({ source: "metadata", owner: meta.owner, detail: `${meta.file} author/maintainers` });

    const first = evidence[0];
    if (!first) return { owner: null, source: "none", confidence: "low", evidence: [] };
    // Confidence: CODEOWNERS is an explicit statement. Blame and log agreeing on a person is medium; anything else is low.
    const people = evidence.filter((e) => e.source !== "codeowners").map((e) => e.owner);
    const conf = first.source === "codeowners" ? "high" : people.length >= 2 && new Set(people).size === 1 ? "medium" : first.source === "git-blame" ? "medium" : "low";
    return { owner: first.owner, source: first.source, confidence: conf, evidence };
  }
}
