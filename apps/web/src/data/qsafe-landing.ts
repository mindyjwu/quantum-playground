// Content for the QSafe product page (/qsafe). Every number here is computed from the published demo report,
// and every dated claim points at a fact in pqc-facts.ts, so the page can't drift from the data it describes.
import plan from "../../public/qsafe-demo/plan.json";
import progress from "../../public/qsafe-demo/progress.json";
import { BRAND } from "@qsafe/brand";

export const REPO_URL = "https://github.com/mindyjwu/quantum-playground";
/** Where "Request a pilot" goes. Swap this for a booking link or a form once there is one; nothing else needs to change. */
export const PILOT_TEMPLATE = "pilot-request.yml";
export const PILOT_URL = `${REPO_URL}/issues/new?template=${PILOT_TEMPLATE}`;
export const DEMO_DIR = "/qsafe-demo";

export type DemoStats = {
  repo: string; findings: number; p1: number; unowned: number; effort: [number, number];
  progress: { quarters: number; fixed: number; of: number; percent: number; added: number; p1From: number; p1To: number; from: string; to: string };
};

export function demoStats(): DemoStats {
  const s = plan.summary;
  const snaps = progress.snapshots;
  const first = snaps[0], last = snaps[snaps.length - 1];
  return {
    repo: plan.root,
    findings: s.total,
    p1: s.byPriority.P1,
    unowned: s.unowned,
    effort: [Math.round(s.effortDays[0]), Math.round(s.effortDays[1])],
    progress: {
      quarters: snaps.length - 1,
      fixed: progress.fixed.length,
      of: first.open,
      percent: progress.percentFixed,
      added: progress.added.length,
      p1From: first.byPriority.P1,
      p1To: last.byPriority.P1,
      from: first.label,
      to: last.label,
    },
  };
}

export type Step = { n: string; title: string; text: string; output: { label: string; href: string } };
export const STEPS: Step[] = [
  { n: "1", title: "Scan", text: "Code in twelve languages (including Swift, Objective-C, Dart and Android Keystore), saved container images, TLS, SSH and VPN configs, certificates, keystores, cloud key settings, Kubernetes secrets, lockfiles, vendor contracts, and the live servers you list.", output: { label: "Cryptographic bill of materials (CycloneDX)", href: `${DEMO_DIR}/cbom.cdx.json` } },
  { n: "2", title: "Rank", text: "Each finding gets a risk score that shows every point: is it breakable by a quantum computer, is it weak today, and how long must the data stay secret.", output: { label: "Findings (JSON)", href: `${DEMO_DIR}/findings.json` } },
  { n: "3", title: "Assign", text: "An owner for every finding, from CODEOWNERS and git history, with the evidence shown, so nobody has to take it on trust.", output: { label: "Migration plan (spreadsheet)", href: `${DEMO_DIR}/migration-plan.csv` } },
  { n: "4", title: "Plan", text: "Findings grouped into waves: exposed secrets first, then key exchange (the harvest-now-decrypt-later risk), then signatures, then contracts at renewal.", output: { label: "One-page CISO summary", href: `${DEMO_DIR}/ciso-summary.html` } },
  { n: "5", title: "Track", text: "A GitHub Action fails pull requests that add new quantum-vulnerable crypto, and quarterly scans become a burn-down the board can read.", output: { label: "Progress report", href: `${DEMO_DIR}/progress.html` } },
];

export type Promise_ = { title: string; text: string };
export const PROMISES: Promise_[] = [
  { title: "Runs where your code lives", text: "A command-line tool and GitHub Action on your own machines. By default it makes no network calls, so it works air-gapped. The web demo scans files inside your browser; nothing is uploaded." },
  { title: "Secrets are masked first", text: "Files are redacted before any snippet is cut, and again on the way out. Tests fail the build if a planted key or password appears in any report." },
  { title: "AI is optional, and can stay local", text: "The AI review is off by default and never changes a score. Turn it on with Claude, or with an open-weight model through Ollama so code never leaves your network. A dry run shows exactly what would be sent, and a built-in evaluation measures how often a model dismisses a real issue before you rely on it." },
  { title: "Rules you can read", text: "Detection, scoring and owners are deterministic: the same input always gives the same plan. The source code is public on GitHub, so your security team can audit it." },
];

export type Faq = { q: string; a: string; link?: { label: string; href: string } };
export const FAQ: Faq[] = [
  { q: "How accurate is it?", a: "On the fictional demo bank it finds all 85 hand-labelled findings with no false positives, all 36 on a second fixture in Rust, C/C++, PHP, Ruby and Helm, and 19 of 19 on synthetic contracts. That is a regression gate, not proof: the fixtures and rules were written together. On manual reviews of paramiko, php-jwt and ruby-jwt, every finding in library code was real cryptography; some overstated the risk, and the misses the reviews found are now covered. A pilot on your code is the real test." },
  { q: "What doesn't it cover yet?", a: "Elixir code, Kotlin Multiplatform and React Native crypto libraries, Kustomize overlays, RPM-based container images (their package list; OpenSSL is still found), and binaries other than certificates, keystores, Java archives and Go programs. It reads lines, not data flow, so a hash used as a cache key looks like one used for a signature unless the code says otherwise." },
  { q: "Can our libraries do post-quantum cryptography yet?", a: "It reads your lockfiles and manifests (npm, PyPI, Cargo, Go, Maven, Gradle, RubyGems, Composer, NuGet, pub, Swift Package Manager), and in a saved container image the OS packages and libraries that actually ship, and checks 33 crypto libraries and runtimes against release notes we read ourselves. For example, Go has ML-KEM and hybrid TLS from 1.24, Bouncy Castle for Java needs 1.79, and PyJWT has no ML-DSA yet. A library it doesn't know is left out, not guessed." },
  { q: "Can it check our running servers?", a: "Yes, the ones you list. qsafe probe connects to each server and records what it actually negotiates: whether TLS uses hybrid X25519MLKEM768 key exchange, which old TLS versions are still accepted, the certificate it presents, and which SSH key exchange and host keys it offers. It is not a network scanner: ranges and wildcards are refused, and it should only be pointed at systems you own or are authorised to test. The results go into the same plan as your code." },
  { q: "Can it tell us when to replace our certificates?", a: "Yes. Every certificate it finds, in files or on live servers, gets a reissue-by date: now if it has expired or is weak, before it expires otherwise, and before 2030 if it uses a quantum-vulnerable key and would outlive NIST's deprecation date. Publicly trusted TLS certificates also get the shortest lifetime their next renewal is allowed: 200 days today, 100 days from March 2027 and 47 days from March 2029, under the CA/Browser Forum rules. The dates come as a calendar file you can import." },
  { q: "We have hundreds of repositories. Where do we start?", a: "qsafe portfolio scans a list of repositories (or reads reports you already have) and rolls them into one view: which repositories need work first, totals per team, certificates that sit in more than one repository, and libraries that block several at once, so one upgrade helps all of them. Each repository still gets its own full plan, and every certificate date goes into one calendar file.", link: { label: "See a sample portfolio", href: `${DEMO_DIR}/portfolio.html` } },
  { q: "Does it change my code?", a: "Never on its own. It reports, ranks and plans. Where a fix is mechanical (TLS versions, weak cipher lists, hybrid ML-KEM key exchange in nginx, SSH and OpenSSL) it writes the exact edit to a patch, with what each one needs and how to check it. You review it and apply it with git apply. Everything else gets a named replacement and migration steps, and people make the change." },
  { q: "Can we use it at work?", a: "Yes. QSafe is open source under the Apache License 2.0, which lets you run, read, change and share it, including commercially, with an explicit patent grant. The release carries a list of every package bundled into it and its license, for your legal and procurement review." },
  { q: "Is it a product yet?", a: "It's a working prototype. It has been tested on fictional data and two public repositories, not yet inside a company. That is what the pilot is for." },
];

export const PILOT_STEPS = [
  "A 30-minute call about your systems, sector and deadlines.",
  "You run QSafe on one repository on your own machines: one container or one file, switched off from the network if you like. No code leaves your network.",
  "We go through the plan together: what's real, what's noise, what's missing.",
  "You keep the report. Your feedback decides what gets built next.",
];

export const BRAND_NAME = BRAND.name;
