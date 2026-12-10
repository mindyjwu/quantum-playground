// Replays fixtures/acme-bank.history.json into a fresh git repository, so owner tests can use real git blame
// with fictional authors and fixed dates (same commits, same hashes, every run).
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "fixtures");
type FileSpec = string | { path: string; withoutLines: number[] };
interface Commit { author: string; email: string; date: string; message: string; files: FileSpec[] }

function listFiles(dir: string, root = dir): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? listFiles(p, root) : [relative(root, p).split("\\").join("/")];
  });
}

export function replayHistory(name = "acme-bank"): string {
  const src = join(FIXTURES, name);
  const { commits } = JSON.parse(readFileSync(join(FIXTURES, `${name}.history.json`), "utf8")) as { commits: Commit[] };
  const repo = mkdtempSync(join(tmpdir(), `qsafe-history-${name}-`));
  const all = listFiles(src);
  const git = (args: string[], env: Record<string, string> = {}) =>
    execFileSync("git", ["-c", "commit.gpgsign=false", "-c", "core.autocrlf=false", ...args], { cwd: repo, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
  git(["init", "-q", "-b", "main"]);
  const placed = new Set<string>();
  for (const c of [...commits, { author: "Dana Okafor", email: "dana.okafor@acme-bank.example", date: "2023-02-01T08:00:00Z", message: "Import remaining files", files: ["" ] } as Commit]) {
    const partial = new Map(c.files.filter((f): f is { path: string; withoutLines: number[] } => typeof f !== "string").map((f) => [f.path, f.withoutLines]));
    const prefixes = c.files.filter((f): f is string => typeof f === "string");
    const files = all.filter((f) => partial.has(f) || prefixes.some((p) => (p.endsWith("/") || p === "" ? f.startsWith(p) : f === p)));
    for (const f of files) {
      const skip = partial.get(f);
      if (!skip && placed.has(f)) continue;
      mkdirSync(dirname(join(repo, f)), { recursive: true });
      if (skip) writeFileSync(join(repo, f), readFileSync(join(src, f), "utf8").split("\n").filter((_, i) => !skip.includes(i + 1)).join("\n"));
      else { cpSync(join(src, f), join(repo, f)); placed.add(f); }
    }
    git(["add", "-A"]);
    const env = { GIT_AUTHOR_NAME: c.author, GIT_AUTHOR_EMAIL: c.email, GIT_AUTHOR_DATE: c.date, GIT_COMMITTER_NAME: c.author, GIT_COMMITTER_EMAIL: c.email, GIT_COMMITTER_DATE: c.date };
    git(["commit", "-q", "--allow-empty", "-m", c.message], env);
  }
  return repo;
}
