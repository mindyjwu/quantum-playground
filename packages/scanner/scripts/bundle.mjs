// Builds the single-file release: release/qsafe.mjs, runnable with `node qsafe.mjs` (Node.js 20+; PDF contracts need
// 22.13+) and nothing else installed. It carries the scanner, the Anthropic SDK and pdf.js, and the labelled AI-eval
// set. Not minified, so a security team can read what it runs. Also writes release/SHA256SUMS.
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "release");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
mkdirSync(out, { recursive: true });

await build({
  entryPoints: [join(root, "src", "bin.ts")],
  outfile: join(out, "qsafe.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  minify: false,
  legalComments: "eof",
  logLevel: "warning",
  // Bundled CommonJS dependencies may call require(); give ESM output a real one.
  banner: { js: `#!/usr/bin/env node\n// QSafe ${pkg.version}: single-file build. Source: https://github.com/mindyjwu/quantum-playground\nimport { createRequire as __qsafeRequire } from "node:module"; const require = __qsafeRequire(import.meta.url);` },
  define: { "globalThis.__QSAFE_AI_VERDICTS__": JSON.stringify(readFileSync(join(root, "fixtures", "ai-verdicts.json"), "utf8")) },
});

const file = join(out, "qsafe.mjs");
const body = readFileSync(file);
// esbuild keeps the source's own shebang line too; only the first one may stay.
const text = body.toString("utf8").replace(/^(#!.*\n)((?:.*\n){0,3}?)#!.*\n/, "$1$2");
writeFileSync(file, text, { mode: 0o755 });
const sum = createHash("sha256").update(text).digest("hex");
writeFileSync(join(out, "SHA256SUMS"), `${sum}  qsafe.mjs\n`);
console.log(`release/qsafe.mjs  ${(text.length / 1e6).toFixed(1)} MB  sha256 ${sum}`);
