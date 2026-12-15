import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as zlib from "node:zlib";
import { main } from "../src/cli.js";
import { assessDependencies, purlOf } from "../src/deps/assess.js";
import { evaluate, type Expected } from "../src/eval.js";
import { goBuildInfo, opensslVersion } from "../src/image/binaries.js";
import { readImage, scanImageFs } from "../src/image/index.js";
import { javaArchive, jdkRelease, nodePackage, pythonPackage } from "../src/image/installed.js";
import { parseApkInstalled, parseDpkgStatus, parseOsRelease, upstreamVersion } from "../src/image/os-packages.js";
import { cleanPath, readTar } from "../src/image/tar.js";
import { scan, scanText } from "../src/scan.js";

const FX = join(import.meta.dirname, "..", "fixtures");
const IMAGES = ["shop-api.tar", "shop-api-legacy.tar", "shop-api-oci.tar"];
const exp = JSON.parse(readFileSync(join(FX, "images.expected.json"), "utf8")) as { expected: Expected[] };
const tmp = () => mkdtempSync(join(tmpdir(), "qsafe-img-"));
const has = (cmd: string) => { try { execFileSync(cmd, ["version"], { stdio: "ignore" }); return true; } catch { return false; } };

// ---------- a minimal tar writer for hand-made archives ----------
type E = { name: string; data?: string | Buffer; type?: string; link?: string; rawName?: Buffer };
function header(name: string, size: number, type = "0", link = "") {
  const h = Buffer.alloc(512);
  h.write(name, 0, 100); h.write("0000644\0", 100); h.write("0000000\0", 108); h.write("0000000\0", 116);
  h.write(size.toString(8).padStart(11, "0") + "\0", 124); h.write("00000000000\0", 136); h.write("        ", 148);
  h.write(type, 156); h.write(link, 157, 100); h.write("ustar\0", 257); h.write("00", 263);
  let sum = 0; for (const b of h) sum += b;
  h.write(sum.toString(8).padStart(6, "0") + "\0 ", 148);
  return h;
}
function tar(entries: E[]): Buffer {
  const parts: Buffer[] = [];
  for (const e of entries) {
    const data = Buffer.from(e.data ?? "");
    const sized = e.type === "5" || e.type === "2" || e.type === "1" ? 0 : data.length;
    parts.push(header(e.name, sized, e.type ?? "0", e.link ?? ""));
    if (sized) parts.push(data, Buffer.alloc((512 - (data.length % 512)) % 512));
  }
  parts.push(Buffer.alloc(1024));
  return Buffer.concat(parts);
}
/** A Docker-layout image from layers given as entry lists. */
function image(layers: E[][], extra: { env?: string[]; history?: string[]; gzipLayers?: boolean; zstd?: boolean } = {}): Buffer {
  const cfg = JSON.stringify({ os: "linux", architecture: "amd64", config: { Env: extra.env ?? [] }, history: (extra.history ?? layers.map((_, i) => `RUN step ${i + 1}`)).map((c) => ({ created_by: c })) });
  const blobs = layers.map((l) => {
    const t = tar(l);
    if (extra.zstd) return (zlib as any).zstdCompressSync(t);
    return extra.gzipLayers ? zlib.gzipSync(t) : t;
  });
  return tar([
    ...blobs.map((b, i) => ({ name: `l${i}/layer.tar`, data: b })),
    { name: "config.json", data: cfg },
    { name: "manifest.json", data: JSON.stringify([{ Config: "config.json", RepoTags: ["test/app:1"], Layers: blobs.map((_, i) => `l${i}/layer.tar`) }]) },
  ]);
}
const run = (buf: Buffer) => { const fs = readImage("t.tar", buf); return { fs, ...scanImageFs(fs, { scanText }) }; };
const KEY = readFileSync(join(FX, "acme-bank/certs/api.acme-bank.example.key"), "utf8");

describe("container image fixture (acme/shop-api:1.4.2)", () => {
  for (const file of IMAGES) {
    it(`${file}: finds every labelled finding and nothing else`, () => {
      const r = evaluate(scan(join(FX, "images", file)).findings, exp.expected);
      expect(r.misses).toEqual([]);
      expect(r.falsePositives.map((f) => `${f.file}:${f.line} ${f.ruleId}`)).toEqual([]);
      expect(r.riskMismatches).toEqual([]);
      expect(r.overall.tp).toBe(exp.expected.length);
    });
  }

  it("gives the same findings, ids and libraries whatever the layout", () => {
    const rs = IMAGES.map((f) => scan(join(FX, "images", f)));
    const ids = (r: (typeof rs)[number]) => r.findings.map((f) => f.id).sort();
    const libs = (r: (typeof rs)[number]) => assessDependencies(r.dependencies ?? []).map((l) => `${l.display}@${l.version}:${l.state}`).sort();
    expect(ids(rs[1])).toEqual(ids(rs[0]));
    expect(ids(rs[2])).toEqual(ids(rs[0]));
    expect(libs(rs[1])).toEqual(libs(rs[0]));
    expect(libs(rs[2])).toEqual(libs(rs[0]));
    expect(rs.map((r) => r.root)).toEqual(["acme/shop-api:1.4.2", "acme/shop-api:1.4.2", "acme/shop-api:1.4.2"]);
  });

  it("describes the image: distro, layers and what was scanned", () => {
    const r = scan(join(FX, "images/shop-api.tar"));
    expect(r.image).toMatchObject({ tags: ["acme/shop-api:1.4.2"], os: "linux", architecture: "amd64", distro: { id: "debian", versionId: "12" }, files: 29, scanned: 7, packageFiles: 3, libraryFiles: 16, packages: [{ manager: "dpkg", count: 3 }] });
    expect(r.image!.layers.map((l) => l.index)).toEqual([1, 2, 3, 4, 5]);
    expect(r.image!.layers[4].createdBy).toMatch(/rm app\/certs\/staging\.key/);
    expect(r.image!.layers.every((l) => /^sha256:[0-9a-f]{64}$/.test(l.digest!))).toBe(true);
  });

  it("reports a key deleted by a later layer, naming both layers, and says who has it", () => {
    const f = scan(join(FX, "images/shop-api.tar")).findings.find((x) => x.file === "app/certs/staging.key")!;
    expect(f.risk).toBe("secret-exposed");
    expect(f.message).toMatch(/Deleted in layer 5 \(RUN .*rm app\/certs\/staging\.key.*\), but still inside the image: it can be extracted from layer 3 \(COPY \. \/app\/\)/);
    expect(f.message).toMatch(/stored in this image/);
    expect(f.message).toMatch(/Anyone who can pull the image has it/);
    expect(f.message).not.toMatch(/repository/);
  });

  it("names the layer that added each finding, and a package file the image changed", () => {
    const fs = scan(join(FX, "images/shop-api.tar")).findings;
    expect(fs.find((f) => f.file === "app/server.py")!.message).toMatch(/Added by layer 3 \(COPY \. \/app\/\)\.$/);
    expect(fs.find((f) => f.file === "etc/ssh/sshd_config")!.message).toMatch(/belongs to the openssh-server package and was changed in the image/);
  });

  it("says what each shipped library can do", () => {
    const libs = assessDependencies(scan(join(FX, "images/shop-api.tar")).dependencies ?? []);
    const by = (d: string) => libs.find((l) => l.display === d)!;
    // The oldest OpenSSL counts: a from-source 1.1.1w next to Debian's 3.0.11.
    expect(by("OpenSSL (system)")).toMatchObject({ version: "1.1.1w", versions: ["1.1.1w", "3.0.11"], state: "upgrade", upgradeTo: "3.5.0" });
    expect(by("OpenSSL (system)").locations.map((l) => l.file)).toEqual(["var/lib/dpkg/status", "usr/local/lib/libcrypto.so.1.1"]);
    expect(by("OpenSSH (system)")).toMatchObject({ version: "9.2", state: "ready" });
    expect(by("Bouncy Castle (bcprov-jdk18on)")).toMatchObject({ version: "1.77", state: "upgrade", upgradeTo: "1.79" });
    expect(by("Bouncy Castle (bcprov-jdk18on)").locations[0]).toMatchObject({ file: "app/lib/shop.jar!/BOOT-INF/lib/bcprov-jdk18on-1.77.jar", basis: "the archive's file name" });
    expect(by("Go")).toMatchObject({ version: "1.21.5", exact: true });
    expect(by("golang.org/x/crypto (ssh)")).toMatchObject({ version: "v0.17.0" });
    expect(by("Java (JDK)").version).toBe("21.0.3");
    expect(by("cryptography (pyca)").version).toBe("41.0.7");
    expect(by("PyJWT").state).toBe("no-pqc");
    expect(by("jsonwebtoken").version).toBe("9.0.2");
    // The CA bundle, Python's standard library, node_modules code and unchanged package files produce no findings.
    const files = new Set(scan(join(FX, "images/shop-api.tar")).findings.map((f) => f.file));
    for (const f of ["etc/ssl/certs/ca-certificates.crt", "usr/local/lib/python3.12/hashlib.py", "app/node_modules/jsonwebtoken/sign.js", "app/vendor/legacy/digest.py", "etc/ssl/openssl.cnf", "usr/share/doc/openssh-server/README", "app/config/old.conf"]) expect(files.has(f)).toBe(false);
  });

  it("gives OS packages a distro purl", () => {
    const deps = scan(join(FX, "images/shop-api.tar")).dependencies ?? [];
    expect(deps.find((d) => d.basis?.startsWith("Debian package libssl3"))!.purl).toBe("pkg:deb/debian/libssl3@3.0.11-1~deb12u2?arch=amd64&distro=debian-12");
    expect(deps.find((d) => d.name === "openssh")!.purl).toBe("pkg:deb/debian/openssh-server@1:9.2p1-2%2Bdeb12u3?arch=amd64&distro=debian-12");
    expect(purlOf({ ecosystem: "system", name: "openssl", version: "3.0.11", exact: true, purl: "pkg:deb/debian/libssl3@3.0.11-1" })).toBe("pkg:deb/debian/libssl3@3.0.11-1");
  });
});

describe("reading image archives", () => {
  it("applies whiteouts, opaque directories, replacements and hardlinks in layer order", () => {
    const { fs } = run(image([
      [{ name: "app/a.txt", data: "a" }, { name: "app/sub/b.txt", data: "b" }, { name: "etc/keep", data: "k" }, { name: "etc/old", data: "1" }],
      [{ name: "app/.wh..wh..opq", data: "" }, { name: "app/c.txt", data: "c" }, { name: "etc/old", data: "2" }, { name: "etc/link", type: "1", link: "etc/keep" }],
    ]));
    expect([...fs.files.keys()].sort()).toEqual(["app/c.txt", "etc/keep", "etc/link", "etc/old"]);
    expect(fs.files.get("etc/old")!.data.toString()).toBe("2");
    expect(fs.files.get("etc/link")!.data.toString()).toBe("k");
    expect(fs.removed.map((r) => `${r.path}:${r.how}:${r.layer}->${r.by}`).sort()).toEqual(["app/a.txt:deleted:1->2", "app/sub/b.txt:deleted:1->2", "etc/old:replaced:1->2"]);
  });

  it("never lets an entry climb out of the image, and says so", () => {
    const { fs } = run(image([[{ name: "../../etc/passwd", data: "x" }, { name: "/app/abs.txt", data: "y" }, { name: "./app/./ok.txt", data: "z" }]]));
    expect([...fs.files.keys()].sort()).toEqual(["app/abs.txt", "app/ok.txt"]);
    expect(fs.warnings.map((w) => w.message)).toEqual([expect.stringMatching(/1 entry with "\.\." in the path ignored/)]);
    expect(cleanPath("a/../../b")).toBeNull();
    expect(cleanPath("./a//b/")).toBe("a/b");
  });

  it("does not follow symlinks", () => {
    const { fs } = run(image([[{ name: "app/certs", type: "2", link: "/etc/ssl/private" }, { name: "etc/ssl/private/k.pem", data: KEY }]]));
    expect(fs.files.has("app/certs/k.pem")).toBe(false);
  });

  it("reads gzipped layers, a gzipped archive, and zstd layers where Node.js can", () => {
    const layers = [[{ name: "app/k.pem", data: KEY }]];
    expect(run(image(layers, { gzipLayers: true })).findings.map((f) => f.ruleId)).toEqual(["secrets.private-key"]);
    expect(run(zlib.gzipSync(image(layers))).findings.map((f) => f.ruleId)).toEqual(["secrets.private-key"]);
    if ((zlib as any).zstdCompressSync) expect(run(image(layers, { zstd: true })).findings.map((f) => f.ruleId)).toEqual(["secrets.private-key"]);
  });

  it("warns about a missing layer instead of failing", () => {
    const buf = tar([{ name: "config.json", data: "{}" }, { name: "manifest.json", data: JSON.stringify([{ Config: "config.json", Layers: ["gone/layer.tar"] }]) }]);
    expect(readImage("t.tar", buf).warnings.map((w) => w.message)).toEqual([expect.stringMatching(/Layer 1 \(gone\/layer\.tar\) is missing/)]);
  });

  it("refuses archives that are not images, and corrupt or truncated tars", () => {
    expect(() => readImage("src.tar", tar([{ name: "src/main.py", data: "print(1)" }]))).toThrow(/not a container image archive/);
    const good = tar([{ name: "a.txt", data: "hello" }]);
    const bad = Buffer.from(good); bad[0] ^= 0xff;
    expect(() => [...readTar(bad)]).toThrow(/corrupt tar header/);
    expect(() => [...readTar(good.subarray(0, 514))]).toThrow(/truncated/);
  });

  it("reads pax and GNU long names", () => {
    const long = `app/${"d".repeat(120)}/server.key`;
    const paxRec = (k: string, v: string) => { let s = ` ${k}=${v}\n`; let n = s.length + 1; n = String(n + String(n).length - 1).length + s.length; return `${n}${s}`; };
    const pax = paxRec("path", long);
    const entries = [...readTar(Buffer.concat([
      header("PaxHeader", pax.length, "x"), Buffer.from(pax), Buffer.alloc(512 - pax.length), header("short", 3), Buffer.from("abc"), Buffer.alloc(509),
      header("././@LongLink", long.length + 1, "L"), Buffer.from(long + "\0"), Buffer.alloc(512 - long.length - 1), header("x", 1), Buffer.from("z"), Buffer.alloc(511),
      Buffer.alloc(1024),
    ]))];
    expect(entries.map((e) => [e.name, e.data.toString()])).toEqual([[long, "abc"], [long, "z"]]);
  });

  it("names a removed secret only once when a later layer still has it", () => {
    const { findings } = run(image([[{ name: "app/k.pem", data: KEY }], [{ name: "app/k.pem", data: KEY }]]));
    expect(findings.map((f) => f.file)).toEqual(["app/k.pem"]);
    expect(findings[0].message).not.toMatch(/still inside the image/);
  });

  it("ignores a deleted file that holds no secret", () => {
    const { findings } = run(image([[{ name: "app/old.conf", data: "ssl_protocols SSLv3;\n" }], [{ name: "app/.wh.old.conf", data: "" }]]));
    expect(findings).toEqual([]);
  });

  it("reads runtime versions from the image's environment", () => {
    const { dependencies } = run(image([[{ name: "app/x", data: "x" }]], { env: ["NODE_VERSION=20.11.1", "JAVA_VERSION=jdk-21.0.3+9", "GOLANG_VERSION=1.22.4"] }));
    expect(dependencies.map((d) => `${d.name}@${d.version}:${d.exact}`)).toEqual(["node@20.11.1:false", "java@21.0.3:false", "go@1.22.4:false"]);
    expect(dependencies[0].basis).toMatch(/NODE_VERSION in the image's environment/);
  });
});

describe("OS package databases", () => {
  const status = [
    "Package: libssl3\nStatus: install ok installed\nArchitecture: amd64\nSource: openssl\nVersion: 3.0.11-1~deb12u2\nDescription: x",
    "Package: old-tool\nStatus: deinstall ok config-files\nVersion: 1.0-1\nDescription: removed, config left",
    "Package: openssh-server\nStatus: install ok installed\nArchitecture: amd64\nSource: openssh (1:9.2p1-2)\nVersion: 1:9.2p1-2+deb12u3\nConffiles:\n /etc/ssh/sshd_config 0123456789abcdef0123456789abcdef\nDescription: x\n continued",
  ].join("\n\n");

  it("reads installed dpkg packages, their sources, files and conffile checksums", () => {
    const pk = parseDpkgStatus("var/lib/dpkg/status", status, (p) => (p === "libssl3" ? { list: "/.\n/usr/lib/libcrypto.so.3\n" } : {}));
    expect(pk.map((p) => [p.name, p.source, p.version, p.line])).toEqual([["libssl3", "openssl", "3.0.11-1~deb12u2", 1], ["openssh-server", "openssh", "1:9.2p1-2+deb12u3", 13]]);
    expect(pk[0].files).toEqual(["usr/lib/libcrypto.so.3"]);
    expect([...pk[1].sums]).toEqual([["etc/ssh/sshd_config", ["md5", "0123456789abcdef0123456789abcdef"]]]);
  });

  it("reads distroless status.d entries, taking the file list from md5sums", () => {
    const pk = parseDpkgStatus("var/lib/dpkg/status.d/libssl3", "Package: libssl3\nSource: openssl\nVersion: 3.0.15-1~deb12u1\nArchitecture: amd64\n", () => ({ md5sums: "0123456789abcdef0123456789abcdef  usr/lib/x86_64-linux-gnu/libssl.so.3\n" }));
    expect(pk.map((p) => [p.name, p.version, p.files])).toEqual([["libssl3", "3.0.15-1~deb12u1", ["usr/lib/x86_64-linux-gnu/libssl.so.3"]]]);
  });

  it("reads apk's installed database with origins and file checksums", () => {
    const db = "C:Q1abc=\nP:libssl3\nV:3.3.2-r0\nA:x86_64\no:openssl\nF:usr/lib\nR:libssl.so.3\nZ:Q1AAECAwQFBgcICQoLDA0ODxAREhM=\n\nP:openssh-client-default\nV:9.7_p1-r4\no:openssh\n";
    const pk = parseApkInstalled("lib/apk/db/installed", db);
    expect(pk.map((p) => [p.name, p.source, p.version, p.line])).toEqual([["libssl3", "openssl", "3.3.2-r0", 1], ["openssh-client-default", "openssh", "9.7_p1-r4", 10]]);
    expect([...pk[0].sums]).toEqual([["usr/lib/libssl.so.3", ["sha1", "000102030405060708090a0b0c0d0e0f10111213"]]]);
  });

  it("turns distro versions into upstream ones", () => {
    expect(upstreamVersion("dpkg", "1:9.6p1-3ubuntu13.5")).toBe("9.6p1");
    expect(upstreamVersion("dpkg", "3.0.13-0ubuntu3.16")).toBe("3.0.13");
    expect(upstreamVersion("dpkg", "20230311")).toBe("20230311");
    expect(upstreamVersion("apk", "3.3.2-r0")).toBe("3.3.2");
    expect(parseOsRelease('ID=alpine\nVERSION_ID=3.20.3\nPRETTY_NAME="Alpine Linux v3.20"')).toEqual({ id: "alpine", versionId: "3.20.3", pretty: "Alpine Linux v3.20" });
  });

  it("treats a package file the image changed as the image's own", () => {
    const sshd = "KexAlgorithms diffie-hellman-group1-sha1\n";
    const st = (sum: string) => `Package: openssh-server\nStatus: install ok installed\nSource: openssh\nVersion: 1:9.2p1-2\nConffiles:\n /etc/ssh/sshd_config ${sum}\n`;
    const md5 = (s: string) => createHash("md5").update(s).digest("hex");
    const layer = (sum: string) => [{ name: "var/lib/dpkg/status", data: st(sum) }, { name: "var/lib/dpkg/info/openssh-server.list", data: "/etc/ssh/sshd_config\n" }, { name: "etc/ssh/sshd_config", data: sshd }];
    expect(run(image([layer(md5(sshd))])).findings).toEqual([]);
    expect(run(image([layer(md5("original"))])).findings.map((f) => f.ruleId)).toEqual(["ssh.KexAlgorithms"]);
  });

  it("warns that RPM databases are not read", () => {
    const { warnings } = run(image([[{ name: "var/lib/rpm/rpmdb.sqlite", data: "SQLite format 3\0" }]]));
    expect(warnings.map((w) => w.message)).toEqual([expect.stringMatching(/RPM, whose package database QSafe doesn't read yet/)]);
  });
});

describe("binaries and installed packages", () => {
  it("reads the OpenSSL version banner", () => {
    expect(opensslVersion(Buffer.from("\0\0OpenSSL 3.0.13 30 Jan 2024\0"))).toBe("3.0.13");
    expect(opensslVersion(Buffer.from("xx OpenSSL 1.1.1w  11 Sep 2023 yy"))).toBe("1.1.1w");
    expect(opensslVersion(Buffer.from("OpenSSL 3.5.0-dev  1 Apr 2025"))).toBe("3.5.0");
    expect(opensslVersion(Buffer.from("Linked against OpenSSL 3.0 or later"))).toBeUndefined();
  });

  it("reads Go build info, replacements included", () => {
    const head = Buffer.alloc(32); head.write("\xff Go buildinf:", 0, "latin1"); head[14] = 8; head[15] = 2;
    const mod = Buffer.concat([Buffer.alloc(16), Buffer.from("path\tx\ndep\tgolang.org/x/crypto\tv0.17.0\th1:a\ndep\tgithub.com/a/b\tv1.0.0\n=>\tgithub.com/c/b\tv1.2.0\th1:b\n"), Buffer.alloc(16)]);
    const bin = Buffer.concat([Buffer.from("\x7fELF"), Buffer.alloc(100), head, Buffer.from([8]), Buffer.from("go1.22.4"), Buffer.from([(mod.length & 0x7f) | 0x80, mod.length >> 7]), mod]);
    expect(goBuildInfo(bin)).toEqual({ goVersion: "1.22.4", main: "x", deps: [{ path: "golang.org/x/crypto", version: "v0.17.0" }, { path: "github.com/c/b", version: "v1.2.0" }] });
    head[15] = 0;
    expect(goBuildInfo(Buffer.concat([head, Buffer.alloc(64)]))).toBeUndefined();
  });

  it.runIf(has("go"))("reads the build info of a real Go binary", () => {
    const d = tmp();
    writeFileSync(join(d, "go.mod"), "module example.com/hello\n\ngo 1.21\n");
    writeFileSync(join(d, "main.go"), "package main\n\nfunc main() { println(\"hi\") }\n");
    execFileSync("go", ["build", "-o", "hello", "."], { cwd: d, env: { ...process.env, GOFLAGS: "-mod=mod", CGO_ENABLED: "0" }, stdio: "ignore" });
    const want = execFileSync("go", ["env", "GOVERSION"], { encoding: "utf8" }).trim().replace(/^go/, "");
    expect(goBuildInfo(readFileSync(join(d, "hello")))).toMatchObject({ goVersion: want, main: "example.com/hello" });
  }, 120_000); // a cold Go build cache compiles the runtime first: ~9 s on CI runners

  it("reads Python dist-info, node_modules, JDK release files and Java archives", () => {
    expect(pythonPackage("x/site-packages/PyJWT-2.8.0.dist-info/METADATA", "Metadata-Version: 2.1\nName: PyJWT\nVersion: 2.8.0\n\nVersion: 9.9.9 in the description\n")).toMatchObject([{ ecosystem: "pypi", name: "pyjwt", version: "2.8.0", line: 3 }]);
    expect(nodePackage("node_modules/jose/package.json", '{"name":"jose","version":"6.1.0"}')).toMatchObject([{ name: "jose", version: "6.1.0" }]);
    expect(nodePackage("node_modules/x/package.json", "not json")).toEqual([]);
    expect(jdkRelease("opt/java/openjdk/release", 'JAVA_VERSION="17.0.11"\n')).toMatchObject([{ ecosystem: "runtime", name: "java", version: "17.0.11", exact: true }]);
    const jar = readImage("t.tar", readFileSync(join(FX, "images/shop-api.tar"))).files.get("app/lib/shop.jar")!.data;
    expect(javaArchive("app/lib/shop.jar", jar).map((d) => `${d.name}@${d.version}`)).toEqual(["com.acme:shop-billing@1.4.2", "org.bouncycastle:bcprov-jdk18on@1.77"]);
  });
});

describe("qsafe scan on an image", () => {
  it("writes the reports with an image section, a container CBOM and image paths in SARIF", async () => {
    const out = tmp();
    const code = await main(["scan", join(FX, "images/shop-api.tar"), "--out", out, "--quiet"]);
    expect(code).toBe(0);
    const md = readFileSync(join(out, "migration-plan.md"), "utf8");
    expect(md).toMatch(/## Container image/);
    expect(md).toMatch(/`acme\/shop-api:1\.4\.2` \(`shop-api\.tar`\) · `Debian GNU\/Linux 12 \(bookworm\) · linux\/amd64 · 5 layers`/);
    expect(md).toMatch(/Of 29 files, the 7 the image adds/);
    expect(readFileSync(join(out, "migration-plan.html"), "utf8")).toMatch(/<h2>Container image<\/h2>/);
    const cbom = JSON.parse(readFileSync(join(out, "cbom.cdx.json"), "utf8"));
    expect(cbom.metadata.component).toMatchObject({ type: "container", name: "acme/shop-api:1.4.2" });
    const sarif = readFileSync(join(out, "qsafe.sarif"), "utf8");
    expect(sarif).toMatch(/"uri": "app\/server\.py"/);
    expect(sarif).not.toMatch(/fixtures\/images/);
    // Image paths are not files here: no owners from this checkout, no fixes.
    const plan = JSON.parse(readFileSync(join(out, "plan.json"), "utf8"));
    expect(plan.items.every((i: { owner: { owner: unknown } }) => i.owner.owner === null)).toBe(true);
    expect(plan.fixes ?? []).toEqual([]);
    expect(existsSync(join(out, "fixes.patch"))).toBe(false);
  });

  it("escapes build steps from the image in Markdown and HTML", async () => {
    const d = tmp(), out = tmp();
    writeFileSync(join(d, "evil.tar"), image([[{ name: "app/k.pem", data: KEY }]], { history: ["RUN echo `x` <script>alert(1)</script> @someone [link](http://e.example)"] }));
    expect(await main(["scan", join(d, "evil.tar"), "--out", out, "--quiet"])).toBe(0);
    const md = readFileSync(join(out, "migration-plan.md"), "utf8");
    expect(md).toContain("1. `RUN echo 'x' <script>alert(1)</script> @someone [link](http://e.example)`");
    const html = readFileSync(join(out, "migration-plan.html"), "utf8");
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });

  it("exits 2 with a plain message for a tar that isn't an image", async () => {
    const d = tmp();
    writeFileSync(join(d, "src.tar"), tar([{ name: "src/main.py", data: "import hashlib\n" }]));
    const errs: string[] = [];
    const orig = console.error;
    console.error = (m: string) => errs.push(m);
    try { expect(await main(["scan", join(d, "src.tar"), "--out", tmp(), "--quiet"])).toBe(2); } finally { console.error = orig; }
    expect(errs.join("\n")).toMatch(/not a container image archive.*unpack it and scan the folder/);
  });

  it("takes images in a portfolio", async () => {
    const d = tmp(), out = tmp();
    mkdirSync(join(d, "svc"));
    writeFileSync(join(d, "svc/app.py"), "import hashlib\nhashlib.md5(b'x')\n");
    writeFileSync(join(d, "repos.txt"), `${join(FX, "images/shop-api.tar")}  team=payments\n${join(d, "svc")}  team=web\n`);
    const log = console.log; console.log = () => {};
    let code: number;
    try { code = await main(["portfolio", "--repos", join(d, "repos.txt"), "--out", out, "--quiet", "--no-git"]); } finally { console.log = log; }
    expect(code).toBe(0);
    const p = JSON.parse(readFileSync(join(out, "portfolio.json"), "utf8"));
    expect(p.repos.map((r: { name: string }) => r.name).sort()).toEqual(["shop-api", "svc"]);
  });
});
