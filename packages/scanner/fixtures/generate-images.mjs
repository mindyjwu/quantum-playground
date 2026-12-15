// Builds the container image fixtures in fixtures/images/: one fictional image ("acme/shop-api:1.4.2") written in
// the three layouts QSafe reads. The output is committed; re-run only to change the fixture:
//   node packages/scanner/fixtures/generate-images.mjs
//   - shop-api.tar         Docker 25+ `docker save`: OCI blobs (gzip layers), index.json and manifest.json
//   - shop-api-legacy.tar  Docker before 25: <id>/layer.tar (uncompressed), <config>.json, manifest.json, repositories
//   - shop-api-oci.tar     OCI image layout only (index.json), as skopeo or buildah write it
// EVERYTHING HERE IS FAKE DEMO DATA. The certificate and key are the acme-bank demo ones; the staging key is generated
// here. No real package, binary or service is inside: the "binaries" are a few bytes with the markers QSafe reads.
import { createHash, generateKeyPairSync } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "images");
mkdirSync(out, { recursive: true });
const BANNER = "# DEMO ONLY - fake key generated for QSafe tests. Not used anywhere real.\n";
const md5 = (s) => createHash("md5").update(s).digest("hex");
const sha256 = (b) => createHash("sha256").update(b).digest("hex");

// ---------- tar and zip writers (deterministic: fixed times and owners) ----------
function tarHeader(name, size, type = "0", mode = 0o644, link = "") {
  const h = Buffer.alloc(512);
  let prefix = "";
  if (Buffer.byteLength(name) > 100) { const i = name.lastIndexOf("/", 154); prefix = name.slice(0, i); name = name.slice(i + 1); }
  h.write(name, 0, 100);
  h.write(mode.toString(8).padStart(7, "0") + "\0", 100);
  h.write("0000000\0", 108); h.write("0000000\0", 116);
  h.write(size.toString(8).padStart(11, "0") + "\0", 124);
  h.write("00000000000\0", 136);
  h.write("        ", 148);
  h.write(type, 156);
  h.write(link, 157, 100);
  h.write("ustar\0", 257); h.write("00", 263);
  h.write(prefix, 345, 155);
  let sum = 0; for (const b of h) sum += b;
  h.write(sum.toString(8).padStart(6, "0") + "\0 ", 148);
  return h;
}
function tar(entries) {
  const parts = [];
  for (const e of entries) {
    const data = e.data === undefined ? Buffer.alloc(0) : Buffer.from(e.data);
    parts.push(tarHeader(e.name, e.type === "5" || e.type === "2" ? 0 : data.length, e.type ?? "0", e.mode ?? (e.type === "5" ? 0o755 : 0o644), e.link ?? ""));
    if (e.type !== "5" && e.type !== "2") { parts.push(data); parts.push(Buffer.alloc((512 - (data.length % 512)) % 512)); }
  }
  parts.push(Buffer.alloc(1024));
  return Buffer.concat(parts);
}
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zip(files) { // stored entries only
  const locals = [], central = [];
  let off = 0;
  for (const [name, content] of files) {
    const data = Buffer.from(content), n = Buffer.from(name), crc = crc32(data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(10, 4); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(10, 6); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(off, 42);
    locals.push(lh, n, data); central.push(ch, n);
    off += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(central);
  const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, e]);
}

// ---------- fake binaries: just the markers QSafe reads ----------
const elf = (...chunks) => Buffer.concat([Buffer.from([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1, 0]), Buffer.alloc(56), ...chunks.map((c) => Buffer.concat([Buffer.from(c, "latin1"), Buffer.alloc(16)]))]);
const varint = (n) => { const b = []; do { let x = n & 0x7f; n >>>= 7; if (n) x |= 0x80; b.push(x); } while (n); return Buffer.from(b); };
function goBuildInfo(version, modinfo) {
  const head = Buffer.alloc(32); head.write("\xff Go buildinf:", 0, "latin1"); head[14] = 8; head[15] = 2;
  const start = Buffer.from("3077af0c9274080241e1c107e6d618e6", "hex"), end = Buffer.from("f932433186182072008242104116d8f2", "hex");
  const mi = Buffer.concat([start, Buffer.from(modinfo), end]);
  return Buffer.concat([head, varint(version.length), Buffer.from(version), varint(mi.length), mi]).toString("latin1");
}

// ---------- the image's files, layer by layer ----------
const sshdOriginal = "# Default sshd_config (fictional Debian package)\nPort 22\nKexAlgorithms sntrup761x25519-sha512@openssh.com,curve25519-sha256\n";
const opensslCnf = "# System OpenSSL configuration (fictional Debian package)\n[system_default_sect]\nMinProtocol = TLSv1.2\nCipherString = DEFAULT:@SECLEVEL=2\n";
const libcrypto = elf("OpenSSL 3.0.11 19 Sep 2023");
const api = readFileSync(join(here, "acme-bank/certs/api.acme-bank.example.pem"), "utf8");
const apiKey = readFileSync(join(here, "acme-bank/certs/api.acme-bank.example.key"), "utf8");
const legacyCa = readFileSync(join(here, "acme-bank/certs/legacy-batch.crt"), "utf8");
const staging = BANNER + generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ type: "pkcs8", format: "pem" });

const pkgs = [
  { name: "libssl3", source: "openssl", version: "3.0.11-1~deb12u2", files: { "usr/lib/x86_64-linux-gnu/libcrypto.so.3": libcrypto, "etc/ssl/openssl.cnf": opensslCnf }, conf: ["etc/ssl/openssl.cnf"] },
  { name: "openssh-server", source: "openssh", version: "1:9.2p1-2+deb12u3", files: { "etc/ssh/sshd_config": sshdOriginal, "usr/share/doc/openssh-server/README": "Use ssh-keygen -t rsa -b 1024 for old clients.\n" }, conf: ["etc/ssh/sshd_config"] },
  { name: "ca-certificates", source: "ca-certificates", version: "20230311", files: {}, conf: [] },
];
const status = pkgs.map((p) => [
  `Package: ${p.name}`, "Status: install ok installed", "Architecture: amd64", ...(p.source !== p.name ? [`Source: ${p.source}`] : []), `Version: ${p.version}`,
  ...(p.conf.length ? ["Conffiles:", ...p.conf.map((c) => ` /${c} ${md5(p.files[c])}`)] : []), `Description: fictional package for QSafe tests`,
].join("\n")).join("\n\n") + "\n";
const arch = (n) => (n.startsWith("lib") ? `${n}:amd64` : n);

const layer1 = [
  { name: "etc/", type: "5" },
  { name: "etc/os-release", data: 'PRETTY_NAME="Debian GNU/Linux 12 (bookworm)"\nNAME="Debian GNU/Linux"\nVERSION_ID="12"\nID=debian\n' },
  { name: "var/lib/dpkg/status", data: status },
  ...pkgs.flatMap((p) => [
    { name: `var/lib/dpkg/info/${arch(p.name)}.list`, data: ["/.", ...Object.keys(p.files).map((f) => `/${f}`)].join("\n") + "\n" },
    { name: `var/lib/dpkg/info/${arch(p.name)}.md5sums`, data: Object.entries(p.files).map(([f, c]) => `${md5(c)}  ${f}`).join("\n") + "\n" },
    ...Object.entries(p.files).map(([f, c]) => ({ name: f, data: c })),
  ]),
  // Generated by update-ca-certificates, so no package lists it: the system trust store, never reported.
  { name: "etc/ssl/certs/ca-certificates.crt", data: legacyCa },
];
const layer2 = [
  ...[["cryptography", "41.0.7"], ["PyJWT", "2.8.0"], ["paramiko", "3.4.0"]].map(([n, v]) => ({
    name: `usr/local/lib/python3.12/site-packages/${n}-${v}.dist-info/METADATA`, data: `Metadata-Version: 2.1\nName: ${n}\nVersion: ${v}\nSummary: fictional\n\nLong description mentioning md5 and RSA.\n`,
  })),
  // The Python standard library: a runtime tree, read for nothing.
  { name: "usr/local/lib/python3.12/hashlib.py", data: "def new(name):\n    return md5(b'')\nx = hashlib.md5(b'')\n" },
  // Built from source, so no package lists it: its version string is what counts.
  { name: "usr/local/lib/libcrypto.so.1.1", data: elf("OpenSSL 1.1.1w  11 Sep 2023") },
];
const serverPy = [
  '"""Shop API (fictional)."""',
  "import hashlib",
  "import jwt",
  "from cryptography.hazmat.primitives.asymmetric import rsa",
  "",
  "# hashlib.md5 was replaced by sha256 for passwords in 2024",
  "SIGNING_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)",
  "",
  "def etag(body: bytes) -> str:",
  "    return hashlib.md5(body).hexdigest()",
  "",
  "def token(claims):",
  '    return jwt.encode(claims, SIGNING_KEY, algorithm="RS256")',
  "",
].join("\n");
const layer3 = [
  { name: "app/server.py", data: serverPy },
  { name: "app/requirements.txt", data: "cryptography==41.0.7\nPyJWT==2.8.0\nparamiko==3.4.0\n" },
  { name: "app/config/nginx.conf", data: "server {\n    listen 443 ssl;\n    ssl_certificate /app/certs/server.crt;\n    ssl_certificate_key /app/certs/server.key;\n    ssl_protocols TLSv1 TLSv1.2;\n}\n" },
  { name: "app/config/old.conf", data: "server {\n    ssl_protocols SSLv3 TLSv1;\n}\n" },
  { name: "app/certs/server.crt", data: api },
  { name: "app/certs/server.key", data: apiKey },
  { name: "app/certs/staging.key", data: staging },
  { name: "app/vendor/legacy/digest.py", data: "import hashlib\nh = hashlib.md5(b'x')\n" },
  { name: "app/node_modules/jsonwebtoken/package.json", data: '{\n  "name": "jsonwebtoken",\n  "version": "9.0.2"\n}\n' },
  { name: "app/node_modules/jsonwebtoken/sign.js", data: "const crypto = require('crypto');\ncrypto.createSign('RSA-SHA256');\nconst algorithms = ['RS256'];\n" },
  // The image edits a file the openssh-server package installed: it no longer matches the package's checksum.
  { name: "etc/ssh/sshd_config", data: "# Shop API image (fictional)\nPort 22\nPermitRootLogin no\nKexAlgorithms curve25519-sha256,diffie-hellman-group14-sha1\nHostKey /etc/ssh/ssh_host_ed25519_key\n" },
];
const layer4 = [
  { name: "app/bin/gateway", mode: 0o755, data: elf(goBuildInfo("go1.21.5", "path\tacme.example/shop/gateway\nmod\tacme.example/shop/gateway\t(devel)\t\ndep\tgolang.org/x/crypto\tv0.17.0\th1:fake=\nbuild\tGOOS=linux\n")) },
  { name: "app/lib/shop.jar", data: zip([
    ["META-INF/MANIFEST.MF", "Manifest-Version: 1.0\nMain-Class: org.springframework.boot.loader.launch.JarLauncher\n"],
    ["META-INF/maven/com.acme/shop-billing/pom.properties", "groupId=com.acme\nartifactId=shop-billing\nversion=1.4.2\n"],
    ["BOOT-INF/lib/bcprov-jdk18on-1.77.jar", zip([["META-INF/MANIFEST.MF", "Bundle-SymbolicName: bcprov\nBundle-Version: 1.77.0\n"]])],
  ]) },
  { name: "opt/java/openjdk/release", data: 'IMPLEMENTOR="Eclipse Adoptium"\nJAVA_VERSION="21.0.3"\nOS_NAME="Linux"\n' },
];
// RUN rm app/certs/staging.key app/config/old.conf: whiteouts. The files stay inside layer 3.
const layer5 = [{ name: "app/certs/.wh.staging.key", data: "" }, { name: "app/config/.wh.old.conf", data: "" }];

const layers = [layer1, layer2, layer3, layer4, layer5].map(tar);
const createdBy = [
  "/bin/sh -c #(nop) ADD file:fictional-debian-rootfs in / ",
  "COPY python-runtime /usr/local/ # buildkit",
  "COPY . /app/ # buildkit",
  "COPY --from=build /out/ / # buildkit",
  "RUN /bin/sh -c rm app/certs/staging.key app/config/old.conf # buildkit",
];
const diffIds = layers.map((l) => `sha256:${sha256(l)}`);
const config = (layerCount) => Buffer.from(JSON.stringify({
  architecture: "amd64", os: "linux", created: "2026-12-01T00:00:00Z",
  config: { Env: ["PATH=/usr/local/bin:/usr/bin:/bin", "PYTHON_VERSION=3.12.1", "JAVA_VERSION=jdk-21.0.3+9"], Cmd: ["python", "/app/server.py"] },
  rootfs: { type: "layers", diff_ids: diffIds.slice(0, layerCount) },
  history: [
    ...createdBy.slice(0, 1).map((c) => ({ created: "2026-12-01T00:00:00Z", created_by: c })),
    { created: "2026-12-01T00:00:00Z", created_by: "ENV PYTHON_VERSION=3.12.1", empty_layer: true },
    ...createdBy.slice(1).map((c) => ({ created: "2026-12-01T00:00:00Z", created_by: c })),
  ],
}, null, 2));
const TAG = "acme/shop-api:1.4.2";

// Docker 25+ and pure OCI share the blob layout.
function ociBlobs() {
  const gz = layers.map((l) => gzipSync(l, { level: 9 }));
  const cfg = config(layers.length);
  const manifest = Buffer.from(JSON.stringify({
    schemaVersion: 2, mediaType: "application/vnd.oci.image.manifest.v1+json",
    config: { mediaType: "application/vnd.oci.image.config.v1+json", digest: `sha256:${sha256(cfg)}`, size: cfg.length },
    layers: gz.map((g) => ({ mediaType: "application/vnd.oci.image.layer.v1.tar+gzip", digest: `sha256:${sha256(g)}`, size: g.length })),
  }, null, 2));
  const blobs = [cfg, manifest, ...gz].map((b) => ({ name: `blobs/sha256/${sha256(b)}`, data: b }));
  const index = Buffer.from(JSON.stringify({
    schemaVersion: 2, mediaType: "application/vnd.oci.image.index.v1+json",
    manifests: [{ mediaType: "application/vnd.oci.image.manifest.v1+json", digest: `sha256:${sha256(manifest)}`, size: manifest.length,
      annotations: { "io.containerd.image.name": `docker.io/${TAG}`, "org.opencontainers.image.ref.name": "1.4.2" } }],
  }, null, 2));
  return { blobs, index, cfg, gz };
}

const { blobs, index, cfg, gz } = ociBlobs();
writeFileSync(join(out, "shop-api.tar"), tar([
  { name: "blobs/", type: "5" }, { name: "blobs/sha256/", type: "5" }, ...blobs,
  { name: "index.json", data: index },
  { name: "manifest.json", data: JSON.stringify([{ Config: `blobs/sha256/${sha256(cfg)}`, RepoTags: [TAG], Layers: gz.map((g) => `blobs/sha256/${sha256(g)}`) }]) },
  { name: "oci-layout", data: '{"imageLayoutVersion": "1.0.0"}' },
]));
writeFileSync(join(out, "shop-api-oci.tar"), tar([
  { name: "oci-layout", data: '{"imageLayoutVersion": "1.0.0"}' },
  { name: "index.json", data: index },
  { name: "blobs/", type: "5" }, { name: "blobs/sha256/", type: "5" }, ...blobs,
]));
const legacyCfg = config(layers.length);
const ids = layers.map((l, i) => sha256(Buffer.concat([Buffer.from(String(i)), l])));
writeFileSync(join(out, "shop-api-legacy.tar"), tar([
  ...layers.flatMap((l, i) => [{ name: `${ids[i]}/`, type: "5" }, { name: `${ids[i]}/VERSION`, data: "1.0" }, { name: `${ids[i]}/layer.tar`, data: l }]),
  { name: `${sha256(legacyCfg)}.json`, data: legacyCfg },
  { name: "manifest.json", data: JSON.stringify([{ Config: `${sha256(legacyCfg)}.json`, RepoTags: [TAG], Layers: ids.map((id) => `${id}/layer.tar`) }]) },
  { name: "repositories", data: JSON.stringify({ "acme/shop-api": { "1.4.2": ids[ids.length - 1] } }) },
]));
console.log(`Wrote shop-api.tar, shop-api-oci.tar and shop-api-legacy.tar to ${out}`);
