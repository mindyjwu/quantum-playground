"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  BROWSER_LIMITS, browserFixes, buildPlan, cisoHtml, planCsv, planHtml, planMarkdown, scanFiles, SECTOR_IDS, SECTORS, sectorProfile, toCbom,
  type BrowserFile, type Plan, type ScanResult,
} from "@qsafe/browser";
import PlanView, { type Download } from "./PlanView";
import ProgressView from "./ProgressView";

const DEMO = "/qsafe-demo";
const DEMO_DOWNLOADS: Download[] = [
  { label: "Plan (HTML)", name: "migration-plan.html", href: `${DEMO}/migration-plan.html` },
  { label: "CISO summary", name: "ciso-summary.html", href: `${DEMO}/ciso-summary.html` },
  { label: "CSV", name: "migration-plan.csv", href: `${DEMO}/migration-plan.csv` },
  { label: "Markdown", name: "migration-plan.md", href: `${DEMO}/migration-plan.md` },
  { label: "CBOM (CycloneDX)", name: "cbom.cdx.json", href: `${DEMO}/cbom.cdx.json` },
  { label: "fixes.patch", name: "fixes.patch", href: `${DEMO}/fixes.patch` },
];

/** Short, fictional samples so a visitor can try the scanner without their own code. */
export const SAMPLES: { label: string; path: string; text: string }[] = [
  { label: "Python: RSA and MD5", path: "billing/sign.py", text: `from cryptography.hazmat.primitives.asymmetric import rsa\nimport hashlib\n\nkey = rsa.generate_private_key(public_exponent=65537, key_size=2048)\ndigest = hashlib.md5(payload).hexdigest()\n` },
  { label: "nginx: TLS settings", path: "deploy/nginx.conf", text: `server {\n  listen 443 ssl;\n  ssl_protocols TLSv1 TLSv1.2 TLSv1.3;\n  ssl_ecdh_curve X25519MLKEM768:X25519;\n  ssl_ciphers ECDHE-RSA-AES128-GCM-SHA256:DES-CBC3-SHA;\n}\n` },
  { label: "Rust: RSA and SHA-1", path: "ledger/src/keys.rs", text: `use rsa::RsaPrivateKey;\nuse sha1::{Digest, Sha1};\n\npub fn new_key() -> RsaPrivateKey {\n    RsaPrivateKey::new(&mut rand::thread_rng(), 2048).unwrap()\n}\n\npub fn checksum(b: &[u8]) -> Vec<u8> {\n    Sha1::digest(b).to_vec()\n}\n` },
  { label: "Python: requirements.txt", path: "payments/requirements.txt", text: `cryptography==46.0.3\nparamiko==5.1.0\nPyJWT==2.10.1\nrequests==2.32.3\n` },
  { label: "Go: ECDH and AES", path: "svc/keys.go", text: `package svc\n\nimport (\n  "crypto/ecdh"\n  "crypto/rand"\n)\n\nfunc newKey() (*ecdh.PrivateKey, error) {\n  return ecdh.P256().GenerateKey(rand.Reader)\n}\n` },
];

const NO_OWNER = () => ({ owner: null, source: "none" as const, confidence: "low" as const, evidence: [] });

export default function ScannerApp() {
  const [tab, setTab] = useState<"demo" | "progress" | "own">("demo");
  const [demo, setDemo] = useState<Plan | null>(null);
  const [demoError, setDemoError] = useState("");
  const [sector, setSector] = useState<string>("generic");
  const [files, setFiles] = useState<BrowserFile[]>([]);
  const [paste, setPaste] = useState({ path: SAMPLES[0].path, text: "" });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [result, setResult] = useState<ScanResult | null>(null);
  const [scannedInput, setScannedInput] = useState<BrowserFile[]>([]);
  const folderRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (tab !== "demo" || demo) return;
    fetch(`${DEMO}/plan.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then(setDemo).catch((e) => setDemoError(String(e.message ?? e)));
  }, [tab, demo]);
  useEffect(() => { folderRef.current?.setAttribute("webkitdirectory", ""); }, []);

  async function pick(list: FileList | null) {
    if (!list) return;
    setBusy(true);
    const out: BrowserFile[] = [];
    let skipped = 0;
    for (const f of Array.from(list)) {
      if (out.length >= BROWSER_LIMITS.maxFiles || f.size > BROWSER_LIMITS.maxFileBytes) { skipped++; continue; }
      const text = await f.text(); // read locally with the File API; nothing is uploaded
      if (text.slice(0, 8192).includes("\0")) { skipped++; continue; }
      out.push({ path: (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name, text, size: f.size });
    }
    setFiles(out);
    setNote(`${out.length} text file${out.length === 1 ? "" : "s"} ready${skipped ? `, ${skipped} skipped (binary, over 2 MB, or over the ${BROWSER_LIMITS.maxFiles}-file limit)` : ""}.`);
    setBusy(false);
  }

  function run() {
    const input = [...files, ...(paste.text.trim() ? [{ path: paste.path.trim() || "pasted.txt", text: paste.text }] : [])];
    if (!input.length) { setNote("Pick files or a folder, or paste some code first."); return; }
    setScannedInput(input);
    setResult(scanFiles(input, { root: files.length ? (files[0].path.split("/")[0] || "your-files") : "pasted-code" }));
  }

  const fx = useMemo(() => (result ? browserFixes(result, scannedInput) : { fixes: [], patch: "" }), [result, scannedInput]);
  const plan = result ? buildPlan({ result, sector: sectorProfile(sector === "generic" ? undefined : sector), owners: NO_OWNER, fixes: fx.fixes }) : null;
  const ownDownloads: Download[] = plan && result ? [
    { label: "Plan (HTML)", name: "migration-plan.html", make: () => ({ body: planHtml(plan), type: "text/html" }) },
    { label: "CISO summary", name: "ciso-summary.html", make: () => ({ body: cisoHtml(plan), type: "text/html" }) },
    { label: "CSV", name: "migration-plan.csv", make: () => ({ body: planCsv(plan), type: "text/csv" }) },
    { label: "Markdown", name: "migration-plan.md", make: () => ({ body: planMarkdown(plan), type: "text/markdown" }) },
    { label: "CBOM (CycloneDX)", name: "cbom.cdx.json", make: () => ({ body: JSON.stringify(toCbom(result), null, 2), type: "application/json" }) },
    ...(fx.patch ? [{ label: "fixes.patch", name: "fixes.patch", make: () => ({ body: fx.patch, type: "text/x-diff" }) }] : []),
    { label: "plan.json (to compare later)", name: "plan.json", make: () => ({ body: JSON.stringify(plan, null, 2), type: "application/json" }) },
  ] : [];

  return (
    <div className="mt-6">
      <div role="tablist" aria-label="Scanner mode" className="flex flex-wrap gap-2">
        <button role="tab" className="btn" aria-selected={tab === "demo"} aria-pressed={tab === "demo"} onClick={() => setTab("demo")}>Demo: Acme Bank (fictional)</button>
        <button role="tab" className="btn" aria-selected={tab === "progress"} aria-pressed={tab === "progress"} onClick={() => setTab("progress")}>Demo: progress over time</button>
        <button role="tab" className="btn" aria-selected={tab === "own"} aria-pressed={tab === "own"} onClick={() => setTab("own")}>Scan your own code</button>
      </div>

      {tab === "demo" && (
        <div role="tabpanel" className="fade-in">
          <p className="mt-4 max-w-3xl text-sm text-soft">
            A full report on a made-up bank: 32 files of Python, Java, JS, Go, C#, TLS, SSH, VPN, Kubernetes and Terraform, plus 5 synthetic vendor contracts.
            It was produced by the command-line scanner with <code className="mono">--sector bank --contracts</code>. Every name, key and contract is fake.
            Owners come from the demo&apos;s CODEOWNERS file and the contracts&apos; notices clauses.
          </p>
          {demoError && <p className="mt-4 text-rose">Could not load the demo report ({demoError}).</p>}
          {!demo && !demoError && <p className="mt-4 text-muted">Loading the demo report…</p>}
          {demo && <PlanView plan={demo} downloads={DEMO_DOWNLOADS} title="Demo report" />}
        </div>
      )}

      {tab === "progress" && (
        <div role="tabpanel" className="fade-in"><ProgressView /></div>
      )}

      {tab === "own" && (
        <div role="tabpanel" className="fade-in">
          <div className="card mt-4 border-teal/40 p-4 text-sm">
            <p className="font-semibold text-teal">Your code stays on your device.</p>
            <p className="mt-1 text-soft">
              The scanner runs inside this page. Files are read by your browser and never uploaded; no AI is used here.
              For a whole repository, certificates, git owners, contracts or CI, use the command-line tool instead (it runs offline too).
            </p>
          </div>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div className="card p-4">
              <h2 className="font-semibold">1. Choose files</h2>
              <div className="mt-3 flex flex-wrap gap-2">
                <label className="btn cursor-pointer">Pick files<input type="file" multiple className="sr-only" onChange={(e) => pick(e.target.files)} /></label>
                <label className="btn cursor-pointer">Pick a folder<input ref={folderRef} type="file" multiple className="sr-only" onChange={(e) => pick(e.target.files)} /></label>
                {files.length > 0 && <button className="btn" onClick={() => { setFiles([]); setNote(""); }}>Clear</button>}
              </div>
              <p className="mt-2 text-xs text-muted" aria-live="polite">{busy ? "Reading files…" : note}</p>
              <p className="mt-3 text-sm font-semibold">…or paste code</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {SAMPLES.map((s) => <button key={s.label} className="btn !min-h-8 !text-xs" onClick={() => setPaste({ path: s.path, text: s.text })}>{s.label}</button>)}
              </div>
              <label className="mt-2 block text-xs text-muted">File name (decides the language or config type)
                <input value={paste.path} onChange={(e) => setPaste({ ...paste, path: e.target.value })} className="mono mt-1 w-full rounded-lg border border-line bg-card2 px-3 py-2 text-sm text-ink" />
              </label>
              <label className="mt-2 block text-xs text-muted">Code or configuration
                <textarea value={paste.text} onChange={(e) => setPaste({ ...paste, text: e.target.value })} rows={8} spellCheck={false}
                  className="mono mt-1 w-full rounded-lg border border-line bg-card2 px-3 py-2 text-xs text-ink" placeholder="Paste a file here, or try a sample above" />
              </label>
            </div>
            <div className="card p-4">
              <h2 className="font-semibold">2. Pick your sector</h2>
              <div role="radiogroup" aria-label="Sector" className="mt-3 flex flex-wrap gap-2">
                {["generic", ...SECTOR_IDS].map((id) => (
                  <button key={id} role="radio" className="btn" aria-checked={sector === id} onClick={() => setSector(id)}>{SECTORS[id as keyof typeof SECTORS].name}</button>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted">{SECTORS[sector as keyof typeof SECTORS].shelfLifeBasis}</p>
              <h2 className="mt-5 font-semibold">3. Scan</h2>
              <button className="btn btn-primary mt-3" onClick={run} disabled={busy}>Scan in my browser</button>
              <p className="mt-3 text-xs text-muted">
                In the browser: Python, Java, JS/TS, Go, C#, Rust, C/C++, PHP and Ruby code; nginx, Apache, OpenSSL, SSH, VPN, Kubernetes, Helm, Terraform and CloudFormation configs; secrets (masked).
                Not in the browser: parsing certificates and keystores, git owners and contracts.
              </p>
            </div>
          </div>

          {result && plan && (
            <>
              <p className="mt-6 text-sm text-muted">Scanned {result.filesScanned} file{result.filesScanned === 1 ? "" : "s"}{result.filesSkipped ? `, skipped ${result.filesSkipped}` : ""}; {result.findings.length} findings. Owners are not assigned in the browser (no git history).</p>
              <PlanView plan={plan} downloads={ownDownloads} title="Your scan" />
            </>
          )}
        </div>
      )}
    </div>
  );
}
