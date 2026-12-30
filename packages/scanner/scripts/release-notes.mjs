// Prints the GitHub release notes for a version: its section of CHANGELOG.md, then how to download and verify.
// Fails if CHANGELOG.md has no section for the version, so a release can't go out without notes.
//   node scripts/release-notes.mjs 0.1.0 ghcr.io/owner/qsafe
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const [version, image = "ghcr.io/<owner>/qsafe"] = process.argv.slice(2);
if (!version) { console.error("usage: release-notes.mjs <version> [image]"); process.exit(2); }
const changelog = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "CHANGELOG.md"), "utf8");
const lines = changelog.split("\n");
const start = lines.findIndex((l) => l.startsWith(`## ${version} `) || l === `## ${version}`);
if (start < 0) { console.error(`CHANGELOG.md has no "## ${version}" section`); process.exit(1); }
let end = lines.findIndex((l, i) => i > start && l.startsWith("## "));
if (end < 0) end = lines.length;
const body = lines.slice(start + 1, end).join("\n").trim();

console.log(`${body}

### Get it

**Single file** (Node.js 20+; PDF contracts need 22.13+). Download \`qsafe.mjs\` and \`SHA256SUMS\`, then:

\`\`\`bash
grep ' qsafe.mjs$' SHA256SUMS | sha256sum -c -   # macOS: ... | shasum -a 256 -c -
node qsafe.mjs scan path/to/repo --sector bank
\`\`\`

**Container** (the image holds the same \`qsafe.mjs\`): \`docker pull ${image}:${version}\`

Start with the [pilot guide](https://github.com/mindyjwu/quantum-playground/blob/qsafe-v${version}/docs/pilot-guide.md). QSafe runs
where you run it: nothing is uploaded, and the optional AI review can use a local model.

Licensed under the Apache License 2.0. \`THIRD_PARTY_NOTICES.txt\` lists the packages bundled into \`qsafe.mjs\` and their licenses.`);
