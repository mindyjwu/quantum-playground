// Contract clause rules. Deterministic and English-only: regular expressions over extracted paragraphs, no AI.
// A contract finding is a clause that commits the organisation to quantum-vulnerable or weak cryptography, or that
// will slow the migration down (outdated standards, change locks, long terms, long key lifetimes, no agility clause).
// This is a triage aid for Legal and Vendor Management, not legal advice: every finding quotes the clause it is based on.
import { A, algoFinding, assess, curve, findingId } from "../catalog.ts";
import { snippet } from "../redact.ts";
import type { Algo, Finding } from "../types.ts";
import type { ContractDoc } from "./extract.ts";

export interface ContractParty { name: string; role: string }
export interface ContractContext {
  parties: ContractParty[];
  counterparty?: string;
  /** "Attention: Name, Title" from a notices clause addressed to our side, if any. */
  ourContact?: { name: string; title?: string; clause: string };
  theirContact?: { name: string; title?: string; clause: string };
  effective?: string;
  end?: string;
  autoRenews: boolean;
}

/** The planning date contract terms are compared with: NIST IR 8547 deprecates quantum-vulnerable algorithms after 2030. */
export const CONTRACT_HORIZON = "2030-12-31";

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const DATE = /\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),\s+(\d{4})\b/;
const iso = (m: RegExpMatchArray) => `${m[3]}-${String(MONTHS.indexOf(m[1].toLowerCase()) + 1).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
const NUM_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20 };
const SUPPLIER_ROLE = /^(provider|vendor|supplier|partner|contractor|processor|licensor|service provider)$/i;

/** "N years", "five (5) years", "five years". */
function years(s: string): number | undefined {
  const m = s.match(/\b(?:([a-z]+)\s+)?\(?(\d{1,2})?\)?\s*years?\b/i);
  if (!m) return undefined;
  if (m[2]) return Number(m[2]);
  return m[1] ? NUM_WORDS[m[1].toLowerCase()] : undefined;
}

const CLAUSE = /^(\d+(?:\.\d+)*)\.?\s/;
export const clauseOf = (p: string) => p.match(CLAUSE)?.[1];

/** One paragraph with its position: `line` is the 1-based paragraph number across the whole document. */
interface Para { text: string; page: number; line: number; clause?: string }
function paragraphs(d: ContractDoc): Para[] {
  const out: Para[] = [];
  let n = 0;
  for (const p of d.pages) for (const t of p.paragraphs) out.push({ text: t, page: p.page, line: ++n, clause: clauseOf(t) });
  return out;
}

export function contractContext(d: ContractDoc): ContractContext {
  const ps = paragraphs(d);
  const all = ps.map((p) => p.text).join("\n");
  const parties: ContractParty[] = [];
  const between = all.match(/Between\s+(.+?),\s+the\s+[“"]([^”"]+)[”"],?\s+and\s+(.+?),\s+the\s+[“"]([^”"]+)[”"]/i);
  if (between) parties.push({ name: between[1].trim(), role: between[2] }, { name: between[3].trim(), role: between[4] });
  const supplier = parties.find((p) => SUPPLIER_ROLE.test(p.role));
  const counterparty = supplier?.name ?? parties[1]?.name;
  const ours = parties.find((p) => p.name !== counterparty);

  let ourContact: ContractContext["ourContact"], theirContact: ContractContext["theirContact"];
  for (const p of ps) {
    const m = p.text.match(/Notices?\s+to\s+the\s+([A-Za-z ]+?)(?:\s+shall\s+be\s+sent\s+to|:).*?Attention:\s*([^,.]+)(?:,\s*([^.]+))?/i);
    if (!m) continue;
    const c = { name: m[2].trim(), title: m[3]?.trim(), clause: p.clause ?? `paragraph ${p.line}` };
    if (ours && m[1].trim().toLowerCase() === ours.role.toLowerCase()) ourContact = c;
    else if (supplier && m[1].trim().toLowerCase() === supplier.role.toLowerCase()) theirContact = c;
  }

  // Effective date: a defined "Effective Date", or "effective from <date>", or "commences on <date>".
  let effective: string | undefined;
  for (const p of ps) {
    const m = p.text.match(/(?:Effective Date[”"]?\s+means|effective\s+(?:from|as of|on)|commenc\w*\s+on)\s+([^.;]*)/i);
    const dm = m?.[1].match(DATE);
    if (dm) { effective = iso(dm); break; }
  }
  // End: "through/until <date>", or effective date + "term of N years". Auto-renewal is tracked separately.
  let end: string | undefined, autoRenews = false;
  for (const p of ps) {
    if (/\b(automatically\s+renew|renews?\s+automatically|auto-?renew)/i.test(p.text)) autoRenews = true;
    const through = p.text.match(/\b(?:through|until)\s+([^.;]*)/i)?.[1].match(DATE);
    if (through && /\b(term|in force|agreement|addendum|continues|remains)\b/i.test(p.text)) { end = iso(through); continue; }
    const term = p.text.match(/\bterm\s+of\s+([^.;,]*?years?)/i);
    if (term && effective && !end) {
      const y = years(term[1]);
      if (y) end = `${Number(effective.slice(0, 4)) + y}${effective.slice(4)}`;
    }
  }
  return { parties, counterparty, ourContact, theirContact, effective, end, autoRenews };
}

// ---------- algorithm mentions in prose ----------
interface Mention { algo: Algo; index: number; length: number }
type Matcher = [RegExp, (m: RegExpExecArray, sentence: string) => Algo];
const SIGNING = /\b(sign(ed|ing|ature)?s?)\b/i;
// Order matters: longer, more specific names first; each match is masked so it is not matched twice
// (e.g. the "sha1" inside diffie-hellman-group1-sha1, or "ML-KEM" inside X25519MLKEM768).
const MATCHERS: Matcher[] = [
  [/\b(X25519|SecP256r1|SecP384r1)[-_ ]?MLKEM(\d{3,4})\b/gi, (m) => A.hybridKem(`${m[1]}MLKEM${m[2]}`)],
  [/\bdiffie-hellman-group(1|14|15|16|17|18)-sha(1|256|512)\b/gi, (m) => A.dh({ "1": 1024, "14": 2048, "15": 3072, "16": 4096, "17": 6144, "18": 8192 }[m[1]] ?? undefined)],
  [/\bML-KEM(?:-(512|768|1024))?\b/g, (m) => A.mlkem(m[1] ? Number(m[1]) : undefined)],
  [/\bML-DSA(?:-(44|65|87))?\b/g, (m) => A.mldsa(m[1] ? Number(m[1]) : undefined)],
  [/\bSLH-DSA\b/g, () => A.slhdsa()],
  [/\bRSA[- ]?(\d{3,5})(?:[- ]bits?)?\b(?:\s+(?:with|and)\s+(SHA-?\d{1,3}))?/gi, (m, s) => (SIGNING.test(s) ? A.rsaSig(m[2], Number(m[1])) : A.rsa(Number(m[1])))],
  [/\b(\d{3,5})[- ]bit\s+RSA\b/gi, (m, s) => (SIGNING.test(s) ? A.rsaSig(undefined, Number(m[1])) : A.rsa(Number(m[1])))],
  [/\b(?:RSA|PGP|OpenPGP)\s+keys?\s+of\s+(?:at\s+least\s+)?(\d{3,5})\s+bits\b/gi, (m) => A.rsa(Number(m[1]))],
  [/\bECDSA(?:\s+(?:with\s+)?(P-?\d{3}|secp\d{3}[rk]1))?\b/gi, (m) => A.ecdsa(curve(m[1]?.replace(/^P(\d)/i, "P-$1")))],
  [/\bECDHE?(?:\s+(P-?\d{3}))?\b/gi, (m) => A.ecdh(curve(m[1]?.replace(/^P(\d)/i, "P-$1")))],
  [/\bEd25519\b/gi, () => A.ed25519()],
  [/\b(?:Triple[- ]DES|3DES|TDEA|DES-EDE3)\b(?:\s*\((?:3DES|TDEA)\))?/gi, () => A.tdes()],
  [/\bAES[- ]?(128|192|256)(?:[- ](GCM|CBC|CTR|ECB|CCM))?\b/gi, (m) => A.aes(Number(m[1]), m[2])],
  [/\bRC4\b/g, () => A.rc4()],
  [/\bMD5\b/g, () => A.hash("MD5")],
  [/\bSHA-?1\b/gi, () => A.hash("SHA-1")],
  [/\b(?:SSL\s?v?[23](?:\.0)?|TLS\s?(?:v)?1\.[01])\b(?!\s+or\s+higher)/gi, (m) => ({ name: m[0].replace(/\s+/g, " "), base: /ssl/i.test(m[0]) ? (/2/.test(m[0]) ? "SSLv2" : "SSLv3") : /1\.0/.test(m[0]) ? "TLS1.0" : "TLS1.1", primitive: "other" })],
];

/** Every algorithm named in a sentence, longest-first, without double counting. */
export function mentions(sentence: string): Mention[] {
  let masked = sentence;
  const out: Mention[] = [];
  for (const [re, make] of MATCHERS) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    const found: RegExpExecArray[] = [];
    while ((m = re.exec(masked))) found.push(m);
    for (const x of found) {
      out.push({ algo: make(x, sentence), index: x.index, length: x[0].length });
      masked = masked.slice(0, x.index) + " ".repeat(x[0].length) + masked.slice(x.index + x[0].length);
    }
  }
  return out.sort((a, b) => a.index - b.index);
}

/** A requirement: shall / must / will / is required to / agrees to. */
const MODAL = /\b(shall|must|will|is required to|are required to|agrees? to|undertakes? to)\b/i;
/** A prohibition: what follows is what must NOT be used, so it is not a commitment to use it. */
const NEGATION = /\b(shall|must|will|may)\s+not\b|\b(?:neither|no)\s+party\s+(?:shall|may|will)\b|\bprohibit\w*|\bforbid\w*|\bnever\b|\bno longer\b|\bdisallow\w*|\bnot\s+(?:be\s+)?(?:use|permitted|allowed)\w*/i;

export function sentences(p: string): string[] {
  return p.split(/(?<=[.;])\s+(?=[A-Z(])/).map((s) => s.trim()).filter(Boolean);
}

/** Language that already plans for a change of algorithm. */
export const AGILITY = /\b(crypto(?:graphic)?\s+agility|algorithm\s+agility|post-quantum|quantum[- ](?:resistant|safe)|PQC|FIPS\s+20[345]|ML-KEM|ML-DSA|SLH-DSA|(?:migrate|transition|upgrade)\s+to\s+(?:new|stronger|successor|updated)?\s*(?:cryptographic\s+)?algorithms?)\b/i;
const CHANGE_LOCK = /\b(?:(?:shall|may|will)\s+not|(?:neither|no)\s+party\s+(?:shall|may|will))\s+(?:modify|change|alter|replace|amend)\b[^.]*\b(cryptograph\w*|algorithms?|key\s+lengths?|protocols?|cipher)\b[^.]*\bwithout\b[^.]*\bconsent\b/i;
const KEY_LIFETIME = /\b(validity\s+period|valid\s+for|rotated\s+every|rotation\s+period|lifetime|cryptoperiod)\b/i;
const PUBLIC_KEY_CONTEXT = /\b(certificates?|sign(?:ing|ature)\s+keys?|signing|key\s+pairs?|public\s+keys?|private\s+keys?)\b/i;

type Raw = Omit<Finding, "id">;
const base = (file: string, p: Para, ctx: ContractContext, kind: string) => ({
  detector: "contract", file, line: p.line, snippet: snippet(p.text, 300),
  contract: { page: p.page, clause: p.clause, counterparty: ctx.counterparty, kind },
});

/** A finding that is about the contract itself rather than one algorithm. */
function gap(file: string, p: Para, ctx: ContractContext, ruleId: string, message: string, replacement: string, confidence: Finding["confidence"] = "high"): Raw {
  return { ...base(file, p, ctx, ruleId.split(".")[1]), ruleId, asset: "related-crypto-material", quantumVulnerable: false, classicallyWeak: false, risk: "contract-gap", confidence, message, replacement };
}

export function scanContract(d: ContractDoc): Finding[] {
  const file = d.file;
  const ps = paragraphs(d);
  const ctx = contractContext(d);
  const out: Raw[] = [];
  const where = (p: Para) => (p.clause ? `Clause ${p.clause}` : `Paragraph ${p.line}`);

  // 1. Algorithms the contract requires. Prohibitions ("shall not use MD5") are skipped.
  for (const p of ps) {
    if (/SYNTHETIC DEMO CONTRACT/.test(p.text)) continue;
    const seen = new Set<string>();
    for (const s of sentences(p.text)) {
      if (NEGATION.test(s)) continue;
      for (const m of mentions(s)) {
        const a = assess(m.algo);
        const pq = ["ML-KEM", "ML-DSA", "SLH-DSA"].includes(m.algo.base);
        if (!a.quantumVulnerable && !a.classicallyWeak && !pq && !a.hybrid) continue; // AES-256, SHA-256: nothing to change
        if (seen.has(m.algo.name)) continue;
        seen.add(m.algo.name);
        const modal = MODAL.test(s);
        const ruleId = pq || a.hybrid ? "contract.pqc-commitment" : "contract.algorithm-mandate";
        const what = pq || a.hybrid
          ? `${where(p)} commits ${ctx.counterparty ?? "the other party"} to ${m.algo.name}.`
          : `${where(p)} requires ${m.algo.name}${ctx.counterparty ? ` (with ${ctx.counterparty})` : ""}, so changing it needs the other party.`;
        const f = algoFinding({ ruleId, detector: "contract", file, line: p.line, snippet: snippet(p.text, 300), algo: m.algo, confidence: modal ? "high" : "medium", message: what });
        out.push({ ...f, asset: "algorithm", contract: base(file, p, ctx, ruleId.split(".")[1]).contract });
      }
    }
  }
  const mandates = out.filter((f) => f.ruleId === "contract.algorithm-mandate" && (f.quantumVulnerable || f.classicallyWeak));
  const hasQv = mandates.length > 0;

  // 2. Outdated standards.
  for (const p of ps) {
    if (/\bFIPS\s*(?:PUB\s*)?140-2\b/i.test(p.text) && !/\b140-3\b/.test(p.text))
      out.push(gap(file, p, ctx, "contract.fips-140-2",
        `${where(p)} requires FIPS 140-2 validated modules. NIST's CMVP says FIPS 140-2 modules can be used for new systems only until September 21, 2026; after that the certificates move to the Historical List and remain usable for existing systems only.`,
        "Require FIPS 140-3 validated modules, with a roadmap to modules that implement FIPS 203/204/205."));
    if (/\bFIPS\s*(?:PUB\s*)?186-[34]\b/i.test(p.text))
      out.push(gap(file, p, ctx, "contract.fips-186-4",
        `${where(p)} cites FIPS 186-4 (or older), which NIST withdrew on February 3, 2024 and replaced with FIPS 186-5.`,
        "Cite FIPS 186-5 for classical signatures and FIPS 204 (ML-DSA) or FIPS 205 (SLH-DSA) for post-quantum signatures."));
  }

  // 3. Clauses that lock the current cryptography in place.
  for (const p of ps) if (CHANGE_LOCK.test(p.text))
    out.push(gap(file, p, ctx, "contract.change-lock",
      `${where(p)} forbids changing algorithms, key lengths or protocols without the other party's written consent, so every post-quantum change needs an amendment.`,
      "Add an exception allowing either party to move to NIST-approved post-quantum or hybrid algorithms on notice."));

  // 4. Long key and certificate lifetimes for public-key material that this contract ties to quantum-vulnerable algorithms.
  if (hasQv) for (const p of ps) {
    if (!KEY_LIFETIME.test(p.text) || !PUBLIC_KEY_CONTEXT.test(p.text) || /\bmaster\s+keys?\b/i.test(p.text)) continue;
    const y = years(p.text.slice(p.text.search(KEY_LIFETIME)));
    if (y && y >= 3)
      out.push(gap(file, p, ctx, "contract.long-key-lifetime",
        `${where(p)} sets a ${y}-year lifetime for keys or certificates, while this contract requires quantum-vulnerable algorithms. Keys issued near the end of 2030 would stay in use well past NIST's 2030 deprecation date.`,
        "Shorten lifetimes (for example 1 year for certificates) or allow re-keying to post-quantum algorithms at any time."));
  }

  // 5. Term: still in force after 2030 while requiring quantum-vulnerable or weak algorithms.
  if (hasQv && (ctx.autoRenews || (ctx.end && ctx.end > CONTRACT_HORIZON))) {
    const p = ps.find((x) => /\b(term|renew\w*|in force|through|until)\b/i.test(x.text) && (DATE.test(x.text) || /\byears?\b/i.test(x.text))) ?? ps.find((x) => x.clause) ?? ps[0];
    const why = ctx.end && ctx.end > CONTRACT_HORIZON
      ? `runs until ${ctx.end}${ctx.autoRenews ? " and then renews automatically" : ""}`
      : "renews automatically with no end date";
    out.push(gap(file, p, ctx, "contract.term-past-2030",
      `The agreement ${why}, past NIST's planned deprecation of quantum-vulnerable algorithms after 2030 (NIST IR 8547), while it requires ${[...new Set(mandates.map((m) => m.algorithm!.name))].join(", ")}.`,
      "Add post-quantum migration milestones before the end of 2030, or renegotiate the security schedule at the next renewal."));
  }

  // 6. No crypto-agility language at all in a contract that requires quantum-vulnerable or weak algorithms.
  if (hasQv && !AGILITY.test(ps.map((p) => p.text).join("\n"))) {
    const first = ps.find((p) => p.line === Math.min(...mandates.map((m) => m.line)))!;
    out.push(gap(file, first, ctx, "contract.no-crypto-agility",
      `This contract requires quantum-vulnerable or weak algorithms and has no crypto-agility or post-quantum clause, so a migration depends on renegotiation.`,
      "Add a crypto-agility clause: either party may require a move to NIST post-quantum algorithms (FIPS 203/204/205) within a set period."));
  }

  return out.map((f) => ({ id: findingId(f), ...f }));
}
