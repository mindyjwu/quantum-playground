// Builds the single-file release: release/qsafe.mjs, runnable with `node qsafe.mjs` (Node.js 20+; PDF contracts need
// 22.13+) and nothing else installed. It carries the scanner, the Anthropic SDK and pdf.js, and the labelled AI-eval
// set. Not minified, so a security team can read what it runs. Also writes release/LICENSE, NOTICE, THIRD_PARTY_NOTICES.txt
// (the license of every package bundled in, as their licenses require) and release/SHA256SUMS.
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "release");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
mkdirSync(out, { recursive: true });

const result = await build({
  entryPoints: [join(root, "src", "bin.ts")],
  outfile: join(out, "qsafe.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  minify: false,
  legalComments: "eof",
  logLevel: "warning",
  metafile: true,
  // Bundled CommonJS dependencies may call require(); give ESM output a real one.
  banner: { js: `#!/usr/bin/env node\n// QSafe ${pkg.version}: single-file build. Source: https://github.com/mindyjwu/quantum-playground\n// Licensed under the Apache License 2.0. Bundled packages and their licenses: THIRD_PARTY_NOTICES.txt\nimport { createRequire as __qsafeRequire } from "node:module"; const require = __qsafeRequire(import.meta.url);` },
  define: { "globalThis.__QSAFE_AI_VERDICTS__": JSON.stringify(readFileSync(join(root, "fixtures", "ai-verdicts.json"), "utf8")) },
});

const file = join(out, "qsafe.mjs");
const body = readFileSync(file);
// esbuild keeps the source's own shebang line too; only the first one may stay.
const text = body.toString("utf8").replace(/^(#!.*\n)((?:.*\n){0,3}?)#!.*\n/, "$1$2");
writeFileSync(file, text, { mode: 0o755 });

// Every package esbuild pulled in, found from the files it read, with its own license text.
const pkgDirs = new Map();
for (const input of Object.keys(result.metafile.inputs)) {
  const i = input.lastIndexOf("node_modules/");
  if (i < 0) continue;
  const rest = input.slice(i + "node_modules/".length).split("/");
  const name = rest[0].startsWith("@") ? `${rest[0]}/${rest[1]}` : rest[0];
  pkgDirs.set(name, join(process.cwd(), input.slice(0, i), "node_modules", name));
}
const notices = [...pkgDirs].sort(([a], [b]) => a.localeCompare(b)).map(([name, dir]) => {
  const meta = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  // A package that ships no license file gets one checked in under scripts/licenses/, with where it came from.
  const own = readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.(md|txt))?$/i.test(f));
  const fallback = join(root, "scripts", "licenses", `${name.replace("/", "__")}.txt`);
  const licensePath = own ? join(dir, own) : existsSync(fallback) ? fallback : undefined;
  if (!meta.license || !licensePath) throw new Error(`${name}: no license field or license file, so it can't be bundled. Add scripts/licenses/${name.replace("/", "__")}.txt from its source repository.`);
  const notice = existsSync(join(dir, "NOTICE")) ? `\n${readFileSync(join(dir, "NOTICE"), "utf8").trim()}\n` : "";
  return `${"=".repeat(78)}\n${name} ${meta.version} (${meta.license})\n${"=".repeat(78)}\n\n${readFileSync(licensePath, "utf8").trim()}\n${notice}`;
});
writeFileSync(join(out, "THIRD_PARTY_NOTICES.txt"),
  `QSafe ${pkg.version} is licensed under the Apache License 2.0 (see LICENSE). The single-file build qsafe.mjs also\n` +
  `contains the following ${notices.length} packages, under their own licenses:\n\n${notices.join("\n")}`);

copyFileSync(join(root, "..", "..", "LICENSE"), join(out, "LICENSE"));
copyFileSync(join(root, "..", "..", "NOTICE"), join(out, "NOTICE"));
const sums = ["qsafe.mjs", "LICENSE", "NOTICE", "THIRD_PARTY_NOTICES.txt"].map((f) => `${createHash("sha256").update(readFileSync(join(out, f))).digest("hex")}  ${f}`);
writeFileSync(join(out, "SHA256SUMS"), sums.join("\n") + "\n");
console.log(`release/qsafe.mjs  ${(text.length / 1e6).toFixed(1)} MB  ${sums[0].split(" ")[0]}`);
console.log(`release/THIRD_PARTY_NOTICES.txt  ${notices.length} packages: ${[...pkgDirs.keys()].sort().join(", ")}`);
