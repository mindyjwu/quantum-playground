/**
 * Blank out comments (and Python docstrings) while keeping every newline and column, so regex rules don't fire on
 * prose and line numbers stay exact. String literals are kept: algorithm names often live in strings ("RSA", "RS256").
 */
/** c: // and block comments. rust: the same, but ' starts a lifetime, not a string. php: c plus # (not #[ attributes). ruby: # and =begin/=end. */
export type CommentStyle = "c" | "python" | "rust" | "php" | "ruby";

export function stripComments(src: string, style: CommentStyle): string {
  const out: string[] = [];
  let i = 0;
  const n = src.length;
  const blank = (s: string) => s.replace(/[^\n]/g, " ");
  const cLike = style === "c" || style === "rust" || style === "php";
  const hashComments = style === "python" || style === "ruby" || style === "php";
  while (i < n) {
    const c = src[i];
    const two = src.slice(i, i + 2);
    const three = src.slice(i, i + 3);
    if (style === "python" && (three === '"""' || three === "'''")) {
      const end = src.indexOf(three, i + 3);
      const stop = end < 0 ? n : end + 3;
      // Keep triple-quoted strings that are assigned or passed as values; blank docstrings (statement-level strings).
      const before = src.slice(src.lastIndexOf("\n", i - 1) + 1, i);
      out.push(/^\s*$/.test(before) ? blank(src.slice(i, stop)) : src.slice(i, stop));
      i = stop;
      continue;
    }
    if (style === "ruby" && src.startsWith("=begin", i) && (i === 0 || src[i - 1] === "\n")) {
      const end = src.indexOf("\n=end", i);
      const stop = end < 0 ? n : src.indexOf("\n", end + 1) < 0 ? n : src.indexOf("\n", end + 1);
      out.push(blank(src.slice(i, stop)));
      i = stop;
      continue;
    }
    if ((cLike && two === "//") || (hashComments && c === "#" && !(style === "php" && src[i + 1] === "[") && !(style === "ruby" && src[i + 1] === "{"))) {
      const end = src.indexOf("\n", i);
      const stop = end < 0 ? n : end;
      out.push(blank(src.slice(i, stop)));
      i = stop;
      continue;
    }
    if (cLike && two === "/*") {
      const end = src.indexOf("*/", i + 2);
      const stop = end < 0 ? n : end + 2;
      out.push(blank(src.slice(i, stop)));
      i = stop;
      continue;
    }
    if (c === '"' || (c === "'" && style !== "rust") || (cLike && style !== "rust" && c === "`") || (style === "ruby" && c === "`")) {
      let j = i + 1;
      while (j < n && src[j] !== c) {
        if (src[j] === "\\") j++;
        else if (src[j] === "\n" && c !== "`") break;
        j++;
      }
      out.push(src.slice(i, Math.min(j + 1, n)));
      i = j + 1;
      continue;
    }
    out.push(c);
    i++;
  }
  return out.join("");
}
