// Regenerates docs/sources.md from src/data/pqc-facts.ts. Run: node scripts/gen-sources.mjs
import { readFileSync, writeFileSync } from "node:fs";
const src = readFileSync(new URL("../src/data/pqc-facts.ts", import.meta.url), "utf8");
const facts = JSON.parse(src.slice(src.indexOf("= {") + 2).replace(/;\s*$/, ""));
const order = ["verified", "derived", "unverified", "contradicted"];
const esc = (s) => String(s ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
let md = `# Sources

Every standard, date and number in the PQC module, with where we checked it. Generated from \`src/data/pqc-facts.ts\` by \`node scripts/gen-sources.mjs\`.

- **verified**: read in the official document on the check date (quote kept in the data file).
- **derived**: arithmetic, not a citation.
- **unverified**: could not be confirmed (the note says why). Shown in the UI with an amber "unverified" badge.
- **contradicted**: a claim we were asked to include that the official source does not support. Shown only as a myth.
`;
for (const st of order) {
  const rows = Object.entries(facts).filter(([, f]) => f.status === st);
  if (!rows.length) continue;
  md += `\n## ${st[0].toUpperCase() + st.slice(1)} (${rows.length})\n\n| id | claim | value | source | checked |\n|---|---|---|---|---|\n`;
  for (const [id, f] of rows)
    md += `| \`${id}\` | ${esc(f.claim)} | ${esc(f.value || "—")}${f.note && st !== "verified" ? `<br><em>${esc(f.note)}</em>` : ""} | [${esc(f.source)}](${f.url})${f.docDate ? ` (${f.docDate})` : ""} | ${f.checked} |\n`;
}
writeFileSync(new URL("../../../docs/sources.md", import.meta.url), md);
console.log(`wrote docs/sources.md (${Object.keys(facts).length} facts)`);
