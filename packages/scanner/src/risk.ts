// Risk score 0-100 for one finding, with every point explained. Deterministic: same input, same score.
// The score orders work; it is not a probability. The factors are printed in every report so anyone can disagree with one.
import { TEST_PATH } from "./detectors/secrets.ts";
import type { RefTopic, SectorProfile } from "./sectors.ts";
import type { Finding } from "./types.ts";

export type Priority = "P1" | "P2" | "P3" | "P4";
export interface Factor { label: string; points: number }
export interface RiskScore { score: number; priority: Priority; factors: Factor[]; topics: RefTopic[] }

const BASE: Record<Finding["risk"], [number, string]> = {
  "secret-exposed": [90, "Exposed secret: anyone who can read the repository can use it today"],
  "classically-weak": [70, "Breakable with today's computers"],
  "quantum-vulnerable": [40, "Breakable by a future quantum computer (Shor's algorithm)"],
  "contract-gap": [35, "Contract term that blocks or slows the post-quantum migration"],
  "quantum-weakened": [15, "Security margin reduced by a quantum computer (Grover's algorithm), still acceptable"],
  hybrid: [5, "Already uses hybrid post-quantum key exchange: verify and keep"],
  "quantum-safe": [0, "Post-quantum or quantum-resistant"],
  info: [0, "Informational"],
};

const NETWORK_DETECTORS = /^config\/(nginx|apache|openssl|ssh|ipsec|openvpn|wireguard|tls)/;

export function topicsOf(f: Finding): RefTopic[] {
  const t = new Set<RefTopic>(["inventory"]);
  // An exposed secret is a data-protection problem first; its algorithm is handled once the key is replaced.
  if (f.risk === "secret-exposed") return ["inventory", "data-protection"];
  if (f.detector === "contract") t.add("contracts");
  if (f.classicallyWeak) t.add("weak-crypto");
  const p = f.algorithm?.primitive;
  if (f.quantumVulnerable) {
    // A certificate is a signature problem: in TLS 1.3 its key only signs. (TLS 1.2 RSA key transport is caught as a protocol finding.)
    if (f.cert || p === "signature") t.add("signatures");
    else if (f.asset === "protocol" || p === "pke" || p === "kem" || p === "key-agree") t.add("key-establishment");
    if (!t.has("signatures") && !t.has("key-establishment")) t.add("key-establishment");
  }
  if (f.asset === "protocol" || ["ae", "block-cipher", "stream-cipher"].includes(p ?? "")) t.add("data-protection");
  return [...t];
}

export const priorityOf = (score: number): Priority => (score >= 75 ? "P1" : score >= 55 ? "P2" : score >= 30 ? "P3" : "P4");

export function scoreFinding(f: Finding, sector: SectorProfile, now = new Date()): RiskScore {
  const factors: Factor[] = [];
  const [base, why] = BASE[f.risk];
  factors.push({ label: why, points: base });
  const topics = topicsOf(f);

  if (f.quantumVulnerable && f.risk === "quantum-vulnerable") {
    if (topics.includes("key-establishment")) {
      const pts = Math.min(20, Math.round(sector.shelfLifeYears * 0.8));
      factors.push({ label: `Harvest now, decrypt later: traffic recorded today can be decrypted once a quantum computer exists; data stays sensitive ~${sector.shelfLifeYears} years (assumption)`, points: pts });
    }
    if (topics.includes("signatures")) {
      const dl = sector.deadlines.find((d) => d.topic === "signatures");
      const years = dl ? (Date.parse(dl.date) - now.getTime()) / (365.25 * 864e5) : 99;
      if (years <= 6) factors.push({ label: `Signature deadline ${dl!.date} is ${Math.max(0, Math.round(years))} years away`, points: 10 });
    }
    const dl = sector.deadlines.find((d) => topics.includes(d.topic));
    if (f.cert && dl && Date.parse(f.cert.notAfter) > Date.parse(dl.date)) factors.push({ label: `Certificate valid until ${f.cert.notAfter.slice(0, 10)}, past ${dl.date}`, points: 10 });
  }
  if ((f.asset === "protocol" || NETWORK_DETECTORS.test(f.detector)) && f.risk !== "quantum-safe" && f.risk !== "info" && f.risk !== "hybrid")
    factors.push({ label: "Network-facing configuration (TLS, SSH or VPN)", points: 10 });
  if (base > 0) for (const b of sector.boosts) if (topics.includes(b.topic)) factors.push({ label: b.reason, points: b.points });

  let score = factors.reduce((s, x) => s + x.points, 0);
  const mult = f.confidence === "low" ? 0.5 : f.confidence === "medium" ? 0.85 : 1;
  if (mult < 1) {
    const cut = Math.round(score * (1 - mult));
    factors.push({ label: `${f.confidence === "low" ? "Low" : "Medium"} detection confidence${f.confidence === "low" && TEST_PATH.test(f.file) ? " (test or example path)" : ""}`, points: -cut });
    score -= cut;
  }
  score = Math.max(0, Math.min(100, score));
  return { score, priority: priorityOf(score), factors, topics };
}
