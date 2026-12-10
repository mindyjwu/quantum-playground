// A made-up migration story for the demo bank, used for the website's Progress view and the progress tests.
// Each quarter edits a copy of fixtures/acme-bank; the fixture itself is never changed. Everything here is synthetic.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

export interface DemoQuarter {
  label: string;
  date: Date;
  /** What the demo team did that quarter, shown next to the chart. */
  story: string;
  remove?: string[];
  write?: Record<string, string>;
  /** Exact text replacements: file -> [from, to] pairs. Each "from" must be present. */
  edit?: Record<string, [string, string][]>;
}

export const DEMO_QUARTERS: DemoQuarter[] = [
  { label: "Dec 2026", date: new Date("2026-12-10T12:00:00Z"), story: "First scan: the baseline." },
  {
    label: "Mar 2027", date: new Date("2027-03-15T12:00:00Z"),
    story: "Wave 0: committed keys and passwords removed and rotated (the VPN key now lives on the host), SSH bastion and OpenSSL defaults hardened, legacy VPN profile retired. A new export job added one SHA-1 use.",
    remove: ["certs/api.acme-bank.example.key", "deploy/keys/deploy_ed25519", "k8s/db-secret.yaml", "k8s/tls-secret.yaml", "infra/vpn/client.ovpn"],
    write: {
      "services/payments/settings.py": `import os\n\n# Credentials come from the secrets manager at runtime.\nAWS_ACCESS_KEY_ID = os.environ["AWS_ACCESS_KEY_ID"]\nAWS_SECRET_ACCESS_KEY = os.environ["AWS_SECRET_ACCESS_KEY"]\nDATABASE_URL = os.environ["DATABASE_URL"]\n`,
      "infra/ssh/sshd_config": `# Bastion host (demo)\nHostKey /etc/ssh/ssh_host_ed25519_key\nKexAlgorithms mlkem768x25519-sha256,curve25519-sha256\nHostKeyAlgorithms ssh-ed25519\nCiphers aes256-gcm@openssh.com\nMACs hmac-sha2-256-etm@openssh.com\n`,
      "infra/openssl/openssl.cnf": `[ req ]\ndefault_md = sha256\n\n[ system_default_sect ]\nMinProtocol = TLSv1.2\n`,
      "services/payments/export.py": `import hashlib\n\n\ndef row_checksum(row: bytes) -> str:\n    return hashlib.sha1(row).hexdigest()\n`,
      "infra/vpn/wg0.conf": `# DEMO ONLY - fake WireGuard config for QSafe tests.\n[Interface]\nAddress = 10.20.0.1/24\nListenPort = 51820\n# The key now lives on the host, outside the repository.\nPostUp = wg set %i private-key /etc/wireguard/private.key\n\n[Peer]\nPublicKey = NGFawNHPlFpENVzWFKRPWHQJxqZPw7K49Loy2EfBwTw=\nAllowedIPs = 10.20.0.2/32\n`,
    },
  },
  {
    label: "Jun 2027", date: new Date("2027-06-15T12:00:00Z"),
    story: "Wave 1 started: public site on TLS 1.3 with hybrid ML-KEM key exchange, the old Apache front end retired, MD5 and SHA-1 removed from payments, including the new export job.",
    remove: ["infra/apache/ssl.conf"],
    write: {
      "infra/nginx/nginx.conf": `# Public banking site (demo)\nserver {\n    listen 443 ssl;\n    server_name www.acme-bank.example;\n    ssl_certificate     /etc/ssl/api.acme-bank.example.pem;\n    ssl_protocols TLSv1.3;\n    ssl_ecdh_curve X25519MLKEM768:X25519;\n}\n`,
      "services/payments/export.py": `import hashlib\n\n\ndef row_checksum(row: bytes) -> str:\n    return hashlib.sha256(row).hexdigest()\n`,
    },
    edit: {
      "services/payments/app.py": [
        ["hashlib.md5(data).hexdigest()", "hashlib.sha256(data).hexdigest()"],
        ["hmac.new(secret, body, hashlib.sha1)", "hmac.new(secret, body, hashlib.sha256)"],
      ],
    },
  },
];

/** A temporary copy of the demo fixture as it stood after quarter `n` (0 = baseline). The caller deletes it. */
export function demoRepoAt(fixture: string, n: number): string {
  const dir = join(mkdtempSync(join(tmpdir(), "qsafe-demo-q")), "acme-bank");
  cpSync(fixture, dir, { recursive: true });
  rmSync(join(dir, ".git"), { recursive: true, force: true });
  for (const q of DEMO_QUARTERS.slice(0, n + 1)) {
    for (const f of q.remove ?? []) rmSync(join(dir, f), { force: true });
    for (const [f, body] of Object.entries(q.write ?? {})) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), body); }
    for (const [f, pairs] of Object.entries(q.edit ?? {})) {
      let text = readFileSync(join(dir, f), "utf8");
      for (const [from, to] of pairs) {
        if (!text.includes(from)) throw new Error(`demo edit: "${from}" not found in ${f}`);
        text = text.replace(from, to);
      }
      writeFileSync(join(dir, f), text);
    }
  }
  return dir;
}
