import { generateKeyPairSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { certSignatureOid, parseJks } from "../src/detectors/x509.js";
import { sshPublicKeyAlgo } from "../src/detectors/keys.js";
import { findSecrets, redact, redactKeepLines, snippet } from "../src/redact.js";
import { scanText } from "../src/scan.js";

const FX = join(import.meta.dirname, "..", "fixtures", "acme-bank");
const read = (p: string) => readFileSync(join(FX, p));
const scanFile = (p: string) => { const b = read(p); const binary = b.subarray(0, 8192).includes(0); return scanText(p, b, binary ? null : b.toString("utf8")); };

describe("x509 and key material", () => {
  it("reads the signature algorithm OID straight from the certificate", () => {
    const pem = read("certs/legacy-batch.crt").toString().replace(/-----[^-]+-----|\s/g, "");
    expect(certSignatureOid(Buffer.from(pem, "base64"))).toBe("1.2.840.113549.1.1.5"); // sha1WithRSAEncryption
  });

  it("flags a SHA-1 / RSA-1024 certificate as weak today and quantum-vulnerable", () => {
    const [f] = scanFile("certs/legacy-batch.crt");
    expect(f.cert?.publicKey.name).toBe("RSA-1024");
    expect(f.cert?.signatureAlgorithm.name).toBe("RSA signature (SHA-1)");
    expect(f.classicallyWeak && f.quantumVulnerable).toBe(true);
  });

  it("notes certificates that outlive NIST's 2030 deprecation date", () => {
    const [f] = scanFile("certs/api.acme-bank.example.pem");
    expect(Number(f.cert!.notAfter.slice(0, 4))).toBeGreaterThan(2030);
    expect(f.message).toMatch(/after 2030/);
  });

  it("parses DER certificates and JKS truststores", () => {
    expect(scanFile("certs/mobile-ec.der")[0].cert?.publicKey.name).toBe("EC key P-256");
    const jks = parseJks(read("services/ledger/src/main/resources/truststore.jks"))!;
    expect(jks.certs.map((c) => c.alias)).toEqual(["mobile-ec"]);
    expect(jks.privateKeys).toEqual([]);
  });

  it("names the algorithm of committed private keys, including OpenSSH format", () => {
    expect(scanFile("certs/api.acme-bank.example.key")[0]).toMatchObject({ ruleId: "secrets.private-key", risk: "secret-exposed", algorithm: { name: "RSA-2048" } });
    expect(scanFile("deploy/keys/deploy_ed25519")[0].algorithm?.name).toBe("Ed25519");
  });

  it("reads key sizes out of SSH public keys", () => {
    const line = read("infra/ssh/authorized_keys").toString().split("\n")[0].split(" ")[1];
    expect(sshPublicKeyAlgo(Buffer.from(line, "base64")).name).toBe("RSA-2048");
  });

  it("handles PEM public keys and ignores files without key material", () => {
    const pub = generateKeyPairSync("ec", { namedCurve: "P-384" }).publicKey.export({ type: "spki", format: "pem" }).toString();
    expect(scanText("k.pem", Buffer.from(pub), pub)[0]).toMatchObject({ ruleId: "x509.public-key", algorithm: { name: "EC key P-384" } });
    expect(scanText("notes.txt", Buffer.from("nothing to see"), "nothing to see")).toEqual([]);
  });
});

describe("secret detection and redaction", () => {
  const POS: [string, string][] = [
    ["aws-access-key-id", 'key = "AKIAIOSFODNN7EXAMPLE"'],
    ["github-token", "token: ghp_" + "a".repeat(36)],
    ["jwt", "Authorization: eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c"],
    ["password-assignment", 'db_password = "Tr0ub4dor&3"'],
    ["password-assignment", "spring.datasource.password=hunter2hunter2"],
    ["connection-string-password", "mongodb://admin:s3cr3tpw@mongo:27017"],
  ];
  it.each(POS)("finds %s", (kind, text) => {
    expect(findSecrets(text).map((s) => s.kind)).toContain(kind);
  });

  const NEG = [
    'password = os.environ["DB_PASSWORD"]', "password: ${DB_PASSWORD}", 'api_key = "<your-key-here>"', "secretName: web-tls",
    'password = getPassword()', "token_url = https://auth.example.com/token", "PASSWORD_MIN_LENGTH = 12",
  ];
  it.each(NEG)("leaves references and placeholders alone: %s", (text) => {
    expect(findSecrets(text)).toEqual([]);
  });

  it("does not treat code identifiers or constants as secrets (false positives found in paramiko)", () => {
    const src = "def load(password=None):\n    return f(data=data, password=password\n    )\nPOLICY_CREATE_SECRET = 0x00000020\nbag.passphrase = passphrase\n";
    expect(scanText("pkey.py", Buffer.from(src), src).filter((f) => f.detector === "secrets")).toEqual([]);
    // ...while the same unquoted form in a properties file is a real secret.
    expect(findSecrets("db.password=hunter2hunter2").length).toBe(1);
  });

  it("reports secrets in test folders at low confidence, saying they are probably test data", () => {
    const src = 'PASSWORD = "Tr0ub4dor&3"';
    const [f] = scanText("tests/test_login.py", Buffer.from(src), src);
    expect(f.confidence).toBe("low");
    expect(f.message).toMatch(/probably test data/);
  });

  it("masks multi-line private keys but keeps line numbers aligned", () => {
    const pem = read("certs/api.acme-bank.example.key").toString();
    const out = redactKeepLines(pem);
    expect(out.split("\n").length).toBe(pem.split("\n").length);
    expect(out).not.toMatch(/MII[A-Za-z0-9+/]{20}/);
    expect(out).toContain("«redacted:private-key»");
  });

  it("snippets are always redacted, even if a caller forgets to redact the file first", () => {
    expect(snippet('AWS_ACCESS_KEY_ID = "AKIAIOSFODNN7EXAMPLE"')).not.toContain("AKIAIOSFODNN7EXAMPLE");
    expect(redact("x")).toBe("x");
  });
});
