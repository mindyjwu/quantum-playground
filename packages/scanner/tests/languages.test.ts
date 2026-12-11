import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { scanFiles } from "../src/browser.js";
import { evaluate, type Expected } from "../src/eval.js";
import { helmChartOf, parseValues, renderHelm } from "../src/detectors/helm.js";
import { scan, scanText } from "../src/scan.js";
import { walk } from "../src/walk.js";

const FX = join(import.meta.dirname, "..", "fixtures");
const run = (file: string, src: string) => scanText(file, Buffer.from(src), src);
const names = (file: string, src: string) => run(file, src).map((f) => `${f.algorithm?.name ?? f.ruleId}:${f.risk}`);

describe("polyglot fixture (Rust, C/C++, PHP, Ruby, Helm)", () => {
  const exp = JSON.parse(readFileSync(join(FX, "polyglot.expected.json"), "utf8")) as { expected: Expected[] };

  it("finds every labelled finding and nothing else, with the labelled risk", () => {
    const r = evaluate(scan(join(FX, "polyglot")).findings, exp.expected);
    expect(r.misses).toEqual([]);
    expect(r.falsePositives.map((f) => `${f.file}:${f.line} ${f.ruleId}`)).toEqual([]);
    expect(r.riskMismatches).toEqual([]);
    expect(r.overall.recall).toBe(1);
  });

  it("gives the same result in the browser, Helm values included", () => {
    const files = [...walk(join(FX, "polyglot"))].flatMap((f) => ("skipped" in f || f.text === null ? [] : [{ path: f.rel, text: f.text }]));
    const r = evaluate(scanFiles(files).findings, exp.expected);
    expect(r.overall.tp).toBe(exp.expected.length);
    expect(r.overall.fp).toBe(0);
  });
});

/**
 * Held-out checks: written after the rules, in wordings the fixture doesn't use. [file, source, expected "algorithm:risk" list].
 * When one of these needed a rule change, the change is noted.
 */
const HELD_OUT: [string, string, string[]][] = [
  // Rust
  ["a.rs", "let key = RsaPrivateKey::new(&mut rand::thread_rng(), bits)?;", ["RSA:quantum-vulnerable"]],
  ["a.rs", "use ed25519_dalek::SigningKey;\nlet signing_key = SigningKey::generate(&mut csprng);", ["Ed25519:quantum-vulnerable"]],
  ["a.rs", "use x25519_dalek::{EphemeralSecret, PublicKey};\nlet secret = EphemeralSecret::random_from_rng(OsRng);", ["X25519:quantum-vulnerable"]],
  ["a.rs", "let digest = md5::compute(b\"abc\");", ["MD5:classically-weak"]],
  ["a.rs", "type HmacSha1 = Hmac<Sha1>;", ["HMAC-SHA-1:quantum-safe"]],
  ["a.rs", "let rsa = Rsa::generate(1024)?;", ["RSA-1024:classically-weak"]],
  ["a.rs", "let md = MessageDigest::sha1();", ["SHA-1:classically-weak"]],
  ["a.rs", "let pkcs8 = Ed25519KeyPair::generate_pkcs8(&rng)?;", ["Ed25519:quantum-vulnerable"]],
  ["a.rs", "use jsonwebtoken::{encode, Algorithm, Header};\nlet h = Header::new(Algorithm::ES256);", ["ECDSA P-256 (SHA-256):quantum-vulnerable"]],
  ["a.rs", "let cfg = ClientConfig::builder_with_protocol_versions(&[&rustls::version::TLS12]);", ["TLS 1.2:info"]],
  ["a.rs", "/// Signs with RSA_PKCS1 via RsaPrivateKey::new(rng, 1024).\nfn f() {}", []],
  ["a.rs", "use rsa::{Oaep, RsaPublicKey};", []],
  // C / C++
  ["a.c", "RSA *r = RSA_generate_key(1024, RSA_F4, NULL, NULL);", ["RSA-1024:classically-weak"]],
  ["a.c", "RSA_generate_key_ex(rsa, 2048, bn, NULL);", ["RSA-2048:quantum-vulnerable"]],
  ["a.c", "EVP_PKEY *k = EVP_PKEY_Q_keygen(NULL, NULL, \"RSA\", (size_t)4096);", ["RSA-4096:quantum-vulnerable"]],
  ["a.c", "EVP_PKEY_CTX *c = EVP_PKEY_CTX_new_from_name(NULL, \"ML-DSA-65\", NULL);", ["ML-DSA-65:quantum-safe"]],
  ["a.cc", "const EVP_MD *md = EVP_sha1();", ["SHA-1:classically-weak"]],
  ["a.c", "SHA1_Init(&ctx);", ["SHA-1:classically-weak"]],
  ["a.c", "DH_generate_parameters_ex(dh, 1024, DH_GENERATOR_2, NULL);", ["DH-1024:classically-weak"]],
  ["a.cpp", "SSL_CTX *c = SSL_CTX_new(TLSv1_method());", ["TLS 1.0:classically-weak"]],
  ["a.c", "crypto_box_keypair(pk, sk);", ["X25519:quantum-vulnerable"]],
  ["a.c", "ECDSA_SIG *s = ECDSA_do_sign(dgst, len, eckey);", ["ECDSA:quantum-vulnerable"]],
  ["a.h", "// EVP_md5() is banned\n#include <openssl/sha.h>\n#include <openssl/md5.h>", []],
  // PHP
  ["a.php", "$key = openssl_pkey_new(['private_key_type' => OPENSSL_KEYTYPE_EC, 'curve_name' => 'secp384r1']);", ["EC key P-384:quantum-vulnerable"]],
  ["a.php", "openssl_sign($data, $sig, $pkey, OPENSSL_ALGO_SHA1);", ["Signature with openssl_sign (RSA, DSA or ECDSA key, SHA-1):classically-weak"]],
  ["a.php", "openssl_public_encrypt($data, $out, $pub);", ["RSA:quantum-vulnerable"]],
  ["a.php", "$h = sha1_file($path);", ["SHA-1:classically-weak"]],
  ["a.php", "$h = hash('md5', $x);", ["MD5:classically-weak"]],
  ["a.php", "use phpseclib3\\Crypt\\RSA;\n$private = RSA::createKey(1024);", ["RSA-1024:classically-weak"]],
  ["a.php", "use phpseclib3\\Crypt\\EC;\n$k = EC::createKey('Ed25519');", ["Ed25519:quantum-vulnerable"]],
  ["a.php", "$kp = sodium_crypto_box_keypair();", ["X25519:quantum-vulnerable"]],
  ["a.php", "$decoded = JWT::decode($jwt, new Key($publicKey, 'ES256'));", ["ECDSA P-256 (SHA-256):quantum-vulnerable"]],
  ["a.php", "curl_setopt($ch, CURLOPT_SSLVERSION, CURL_SSLVERSION_TLSv1_1);", ["TLS 1.1:classically-weak"]],
  ["a.php", "$a = $this->sha1($x);\n$b = Hasher::md5($x);\n# md5($legacy)\n$c = $md5($x);", []],
  // Ruby
  ["a.rb", "key = OpenSSL::PKey::RSA.generate(1024)", ["RSA-1024:classically-weak"]],
  ["a.rb", "dsa = OpenSSL::PKey::DSA.new(2048)", ["DSA-2048:quantum-vulnerable"]],
  ["a.rb", "k = OpenSSL::PKey.generate_key(\"ED25519\")", ["Ed25519:quantum-vulnerable"]],
  ["a.rb", "etag = Digest::MD5.hexdigest(str)", ["MD5:classically-weak"]],
  ["a.rb", "d = OpenSSL::Digest.new(\"SHA1\")", ["SHA-1:classically-weak"]],
  // Needed a rule change: the digest passed to HMAC was also reported as a bare SHA-1 hash.
  ["a.rb", "mac = OpenSSL::HMAC.digest(OpenSSL::Digest.new(\"SHA1\"), key, data)", ["HMAC-SHA-1:quantum-safe"]],
  ["a.rb", "cipher = OpenSSL::Cipher.new(\"aes-256-ecb\")", ["AES-256-ECB:classically-weak"]],
  ["a.rb", "http.ssl_version = :TLSv1", ["TLS 1.0:classically-weak"]],
  ["a.rb", "JWT.decode(token, pub, true, { algorithm: \"ES384\" })", ["ECDSA P-384 (SHA-384):quantum-vulnerable"]],
  ["a.rb", "sk = RbNaCl::SigningKey.generate", ["Ed25519:quantum-vulnerable"]],
  ["a.rake", "# OpenSSL::PKey::RSA.new(512)\n=begin\nDigest::MD5.hexdigest(x)\n=end\nputs 'ok'", []],
  // Found by the manual review of php-jwt and ruby-jwt (see the README), now covered:
  ["a.php", "$success = \\openssl_sign($msg, $signature, $key, $algorithm);", ["Signature with openssl_sign (RSA, DSA or ECDSA key):quantum-vulnerable"]],
  ["a.php", "return sodium_crypto_sign_verify_detached($signature, $msg, $key);", ["Ed25519:quantum-vulnerable"]],
  ["a.rb", "signing_key.sign_pss(digest_algorithm, data, salt_length: :digest)", ["RSA signature:quantum-vulnerable"]],
  ["a.rb", "verification_key.dsa_verify_asn1(hash, sig)", ["ECDSA:quantum-vulnerable"]],
  ["a.rb", "signing_key.sign(OpenSSL::Digest.new(digest), data)", ["Signature with OpenSSL::PKey (RSA, DSA or ECDSA key):quantum-vulnerable"]],
  ["a.rb", "OpenSSL::PKey::EC.new(point.group.curve_name)", ["EC key:quantum-vulnerable"]],
];

describe("held-out checks for the new languages", () => {
  for (const [file, src, want] of HELD_OUT) {
    it(`${file}: ${src.split("\n").pop()!.slice(0, 70)}`, () => expect(names(file, src)).toEqual(want));
  }
});

describe("Helm charts", () => {
  it("finds the chart folder of a template, at any depth", () => {
    expect(helmChartOf("deploy/charts/api/templates/cert.yaml")).toBe("deploy/charts/api");
    expect(helmChartOf("templates/cert.yaml")).toBe("");
    expect(helmChartOf("templates/_helpers.tpl")).toBeNull();
    expect(helmChartOf("k8s/cert.yaml")).toBeNull();
  });

  it("reads nested values and keeps line numbers when rendering", () => {
    const v = parseValues("tls:\n  # comment\n  cert:\n    algorithm: \"RSA\"\n    size: 4096 # bits\nlist:\n  - a\n");
    expect(v.get("tls.cert.algorithm")).toBe("RSA");
    expect(v.get("tls.cert.size")).toBe("4096");
    const r = renderHelm("a: {{ .Values.tls.cert.algorithm | quote }}\n{{- if .Values.x }}\nb: {{ .Values.missing }}\n{{- end }}", v);
    expect(r.text.split("\n")).toEqual(['a: "RSA"', "", "b: {{ .Values.missing }}", ""]);
    expect([...r.used.keys()]).toEqual([1]);
  });

  const cert = "apiVersion: cert-manager.io/v1\nkind: Certificate\nmetadata:\n  name: api\nspec:\n  privateKey:\n    algorithm: {{ .Values.cert.alg ALG }}\n    size: {{ .Values.cert.size }}\n";
  const chart = (values: string, alg = "") => scanFiles([
    { path: "deploy/charts/api/values.yaml", text: values },
    { path: "deploy/charts/api/templates/cert.yaml", text: cert.replace(" ALG", alg) },
  ]).findings.filter((f) => f.ruleId === "k8s.cert-manager.privateKey");

  it("uses the chart's values, a template default, or says it had to assume", () => {
    const [a] = chart("cert:\n  alg: RSA\n  size: 1024\n");
    expect([a.algorithm?.name, a.risk, a.confidence]).toEqual(["RSA-1024", "classically-weak", "high"]);
    expect(a.message).toMatch(/Set in deploy\/charts\/api\/values\.yaml \(cert\.alg\)/);
    const [b] = chart("cert:\n  size: 384\n", ' | default "ECDSA"');
    expect(b.algorithm?.name).toBe("ECDSA P-384");
    const [c] = chart("other: 1\n");
    expect([c.confidence, c.algorithm?.name]).toEqual(["low", "RSA-2048"]);
    expect(c.message).toMatch(/couldn't resolve/);
  });

  it("never renders credentials into a Secret, and still reports the value in values.yaml", () => {
    const r = scanFiles([
      { path: "c/values.yaml", text: "db:\n  username: app\n  password: \"Demo-Only-Helm-Pa55\"\n" },
      { path: "c/templates/secret.yaml", text: "apiVersion: v1\nkind: Secret\nmetadata:\n  name: db\nstringData:\n  username: {{ .Values.db.username }}\n  password: {{ .Values.db.password }}\n" },
    ]);
    const secret = r.findings.find((f) => f.ruleId === "k8s.secret")!;
    expect(secret.risk).toBe("info");
    const leaked = r.findings.find((f) => f.file === "c/values.yaml" && f.risk === "secret-exposed")!;
    expect(leaked.line).toBe(3);
    expect(JSON.stringify(r.findings)).not.toContain("Demo-Only-Helm-Pa55");
  });

  it("reads ingress-nginx TLS settings in plain manifests too", () => {
    const f = run("k8s/ingress.yaml", "apiVersion: networking.k8s.io/v1\nkind: Ingress\nmetadata:\n  name: web\n  annotations:\n    nginx.ingress.kubernetes.io/ssl-ciphers: \"ECDHE-RSA-AES256-GCM-SHA384\"\n");
    expect(f.map((x) => `${x.ruleId}:${x.line}:${x.risk}`)).toEqual(["ingress-nginx.ssl-ciphers:6:quantum-vulnerable"]);
  });
});
