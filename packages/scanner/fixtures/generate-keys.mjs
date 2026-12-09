// Creates the demo keys, certificates and keystore for the acme-bank fixture.
// The output is committed, so history shows exactly what the tests use. Re-run only to rotate the demo material:
//   node packages/scanner/fixtures/generate-keys.mjs
// EVERYTHING HERE IS FAKE DEMO DATA. None of it protects anything real.
import { execFileSync } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "acme-bank");
const W = (p, s) => { mkdirSync(dirname(join(root, p)), { recursive: true }); writeFileSync(join(root, p), s); };
const BANNER = "# DEMO ONLY - fake key generated for QSafe tests. Not used anywhere real.\n";
const tmp = mkdtempSync(join(tmpdir(), "qsafe-fx-"));
const ossl = (...a) => execFileSync("openssl", a, { stdio: ["ignore", "pipe", "pipe"] });

function cert(name, keyArgs, digest, cn, days) {
  const key = join(tmp, `${name}.key`), crt = join(tmp, `${name}.crt`);
  ossl("req", "-x509", "-newkey", ...keyArgs, "-nodes", `-${digest}`, "-days", String(days), "-subj", `/O=Acme Bank (demo)/CN=${cn}`, "-keyout", key, "-out", crt);
  return { key: readFileSync(key, "utf8"), crt: readFileSync(crt, "utf8"), crtPath: crt };
}

// Certificates
const api = cert("api", ["rsa:2048"], "sha256", "api.acme-bank.example", 4000);
W("certs/api.acme-bank.example.pem", api.crt);
W("certs/api.acme-bank.example.key", BANNER + api.key);
const legacy = cert("legacy", ["rsa:1024"], "sha1", "legacy-batch.acme-bank.example", 365);
W("certs/legacy-batch.crt", legacy.crt);
const ec = cert("ec", ["ec", "-pkeyopt", "ec_paramgen_curve:P-256"], "sha256", "mobile.acme-bank.example", 397);
W("certs/mobile-ec.crt", ec.crt);
W("certs/mobile-ec.der", ossl("x509", "-in", ec.crtPath, "-outform", "DER"));

// Kubernetes TLS secret with the API certificate and key (base64, as Kubernetes stores them)
const b64 = (s) => Buffer.from(s).toString("base64");
W("k8s/tls-secret.yaml", `# DEMO ONLY - fake TLS secret for QSafe tests.
apiVersion: v1
kind: Secret
metadata:
  name: api-tls
  namespace: payments
type: kubernetes.io/tls
data:
  tls.crt: ${b64(api.crt)}
  tls.key: ${b64(api.key)}
`);

// Java truststore (JKS) holding the EC certificate
const jks = join(tmp, "truststore.jks");
execFileSync("keytool", ["-importcert", "-noprompt", "-storetype", "JKS", "-alias", "mobile-ec", "-file", ec.crtPath, "-keystore", jks, "-storepass", "demo-only-changeit"], { stdio: "ignore" });
W("services/ledger/src/main/resources/truststore.jks", readFileSync(jks));

// OpenSSH keys, built by hand (no ssh-keygen needed)
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
const str = (b) => Buffer.concat([u32(b.length), Buffer.from(b)]);
const mpint = (b) => str(b[0] & 0x80 ? Buffer.concat([Buffer.from([0]), b]) : b);
const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 });
const rj = rsa.publicKey.export({ format: "jwk" });
const rsaBlob = Buffer.concat([str("ssh-rsa"), mpint(Buffer.from(rj.e, "base64url")), mpint(Buffer.from(rj.n, "base64url"))]);
const ed = generateKeyPairSync("ed25519");
const pub = Buffer.from(ed.publicKey.export({ format: "jwk" }).x, "base64url");
const priv = Buffer.from(ed.privateKey.export({ format: "jwk" }).d, "base64url");
const edBlob = Buffer.concat([str("ssh-ed25519"), str(pub)]);
W("infra/ssh/authorized_keys", `ssh-rsa ${rsaBlob.toString("base64")} ops@acme-bank.example\nssh-ed25519 ${edBlob.toString("base64")} deploy@acme-bank.example\n`);
const check = Buffer.from([1, 2, 3, 4]);
let privSection = Buffer.concat([check, check, str("ssh-ed25519"), str(pub), str(Buffer.concat([priv, pub])), str("deploy@acme-bank.example")]);
const pad = []; for (let i = 1; privSection.length % 8 !== 0; i++) { pad.push(i); privSection = Buffer.concat([privSection, Buffer.from([i])]); }
const openssh = Buffer.concat([Buffer.from("openssh-key-v1\0"), str("none"), str("none"), str(""), u32(1), str(edBlob), str(privSection)]);
W("deploy/keys/deploy_ed25519", `-----BEGIN OPENSSH PRIVATE KEY-----\n${openssh.toString("base64").match(/.{1,70}/g).join("\n")}\n-----END OPENSSH PRIVATE KEY-----\n`);

// WireGuard key (X25519, raw base64)
const wg = generateKeyPairSync("x25519");
const wgPriv = Buffer.from(wg.privateKey.export({ format: "jwk" }).d, "base64url").toString("base64");
const peer = Buffer.from(generateKeyPairSync("x25519").publicKey.export({ format: "jwk" }).x, "base64url").toString("base64");
W("infra/vpn/wg0.conf", `# DEMO ONLY - fake WireGuard config for QSafe tests.
[Interface]
Address = 10.20.0.1/24
ListenPort = 51820
PrivateKey = ${wgPriv}

[Peer]
PublicKey = ${peer}
AllowedIPs = 10.20.0.2/32
`);

rmSync(tmp, { recursive: true, force: true });
console.log("wrote demo keys and certificates under", root);
