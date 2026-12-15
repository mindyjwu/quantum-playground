// Container images: `qsafe scan app.tar` on the output of `docker save` (Docker and OCI layouts, plain or gzipped
// layers; zstd layers where Node.js can decompress them). Everything is read in memory: no file from the image is
// written to disk, run, or followed through a symlink. The layers are applied in order, whiteouts included, to get the
// filesystem the container starts with. Then:
//   - files the image adds (your application, its configs, certificates and keys) go through the normal detectors;
//     files an OS package installed unchanged, the system CA bundle and runtime/library trees are left out;
//   - the packages that actually ship (dpkg, apk, Python, node_modules, Java archives, Go build info, the JDK, OpenSSL
//     inside binaries) go through "can we migrate yet?";
//   - a secret that a later layer deleted or replaced is still reported: it can be extracted from the image.
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import * as zlib from "node:zlib";
import { BRAND } from "../brand.ts";
import { sortFindings } from "../catalog.ts";
import { helmContext } from "../detectors/helm.ts";
import { type Dependency, parseDependencyFile } from "../deps/parse.ts";
import type { ScanContext } from "../scan-core.ts";
import type { Finding, ScanResult } from "../types.ts";
import { BINARY_OK, MAX_BYTES } from "../walk.ts";
import { goBuildInfo, isElf, opensslVersion } from "./binaries.ts";
import { JAVA_ARCHIVE, JDK_RELEASE, NODE_PKG, PY_META, javaArchive, jdkRelease, nodePackage, pythonPackage } from "./installed.ts";
import { type Distro, type OsPackage, SYSTEM_FAMILIES, parseApkInstalled, parseDpkgStatus, parseOsRelease, upstreamVersion } from "./os-packages.ts";
import { cleanPath, readTar } from "./tar.ts";
import type { ImageInfo, ImageLayer } from "./types.ts";

export type { ImageInfo, ImageLayer } from "./types.ts";

/** Uncompressed size we are willing to hold in memory for one image. */
const MAX_IMAGE = 4 * 1024 * 1024 * 1024;
const MAX_ARCHIVE = 256 * 1024 * 1024;
const MAX_BINARY = 128 * 1024 * 1024;

export const IMAGE_FILE = /\.(tar|tar\.gz|tgz)$/i;
const isGzip = (b: Buffer) => b.length > 2 && b[0] === 0x1f && b[1] === 0x8b;
const isZstd = (b: Buffer) => b.length > 4 && b.readUInt32LE(0) === 0xfd2fb528;

interface VFile { layer: number; data: Buffer; mode: number }
interface Removed { path: string; layer: number; data: Buffer; by: number; how: "deleted" | "replaced" }
export interface ImageFs { info: ImageInfo; files: Map<string, VFile>; removed: Removed[]; env: Record<string, string>; warnings: { file: string; message: string }[] }

function decompress(b: Buffer, what: string, warn: (m: string) => void): Buffer | undefined {
  try {
    if (isGzip(b)) return zlib.gunzipSync(b, { maxOutputLength: MAX_IMAGE });
    if (isZstd(b)) {
      const z = (zlib as unknown as { zstdDecompressSync?: (b: Buffer, o?: object) => Buffer }).zstdDecompressSync;
      if (!z) { warn(`${what} is zstd-compressed, which this Node.js version can't decompress (Node.js 22.15 or later can). Not analysed.`); return undefined; }
      return z(b, { maxOutputLength: MAX_IMAGE });
    }
    return b;
  } catch (e) { warn(`${what} could not be decompressed (${(e as Error).message}). Not analysed.`); return undefined; }
}

const json = (b: Buffer | undefined): any => { try { return b ? JSON.parse(b.toString("utf8")) : undefined; } catch { return undefined; } };
const blob = (digest: string) => `blobs/${digest.replace(":", "/")}`;

/** Read a `docker save` / OCI archive into its final filesystem. Throws when it isn't a container image. */
export function readImage(file: string, raw: Buffer): ImageFs {
  const warnings: ImageFs["warnings"] = [];
  const warn = (message: string) => warnings.push({ file, message });
  const outerBuf = decompress(raw, "The archive", warn);
  if (!outerBuf) throw new Error("not a container image archive");
  const outer = new Map<string, Buffer>();
  for (const e of readTar(outerBuf)) { const p = cleanPath(e.name); if (p && e.type === "file") outer.set(p, e.data); }

  // Docker layout (manifest.json) first: Docker 25+ writes both, and its manifest.json is the simpler of the two.
  let configPath: string | undefined, layerPaths: string[] = [], tags: string[] = [];
  const dm = json(outer.get("manifest.json"));
  if (Array.isArray(dm) && dm.length) {
    if (dm.length > 1) warn(`The archive holds ${dm.length} images; only the first (${dm[0].RepoTags?.[0] ?? "untagged"}) was scanned.`);
    configPath = cleanPath(String(dm[0].Config ?? "")) ?? undefined;
    layerPaths = (dm[0].Layers ?? []).map((l: string) => cleanPath(String(l)) ?? "");
    tags = dm[0].RepoTags ?? [];
  } else {
    let idx = json(outer.get("index.json"));
    if (!idx) throw new Error("not a container image archive (no manifest.json or index.json)");
    for (let depth = 0; depth < 4; depth++) {
      const ms: any[] = idx?.manifests ?? [];
      const pick = ms.find((m) => m.platform?.os === "linux" && m.platform?.architecture === "amd64") ?? ms[0];
      if (!pick?.digest) throw new Error("index.json lists no image");
      tags = [...tags, ...[pick.annotations?.["io.containerd.image.name"], pick.annotations?.["org.opencontainers.image.ref.name"]].filter(Boolean)];
      const doc = json(outer.get(blob(pick.digest)));
      if (doc?.manifests) { idx = doc; continue; }
      if (!doc?.config?.digest) throw new Error("image manifest not found in the archive");
      configPath = blob(doc.config.digest);
      layerPaths = (doc.layers ?? []).map((l: any) => blob(String(l.digest)));
      break;
    }
  }
  const config = json(configPath ? outer.get(configPath) : undefined) ?? {};
  const history: any[] = (config.history ?? []).filter((h: any) => !h.empty_layer);
  const env: Record<string, string> = {};
  for (const kv of config.config?.Env ?? []) { const i = String(kv).indexOf("="); if (i > 0) env[String(kv).slice(0, i)] = String(kv).slice(i + 1); }

  const files = new Map<string, VFile>();
  const removed: Removed[] = [];
  const layers: ImageLayer[] = [];
  let total = 0, escaped = 0;
  const drop = (path: string, by: number, how: Removed["how"]) => {
    for (const [p, f] of files) {
      if (p === path || p.startsWith(`${path}/`)) { removed.push({ path: p, layer: f.layer, data: f.data, by, how }); files.delete(p); }
    }
  };
  layerPaths.forEach((lp, i) => {
    const n = i + 1;
    const createdBy = history[i]?.created_by ? String(history[i].created_by) : undefined;
    const digest = lp.startsWith("blobs/") ? lp.slice(6).replace("/", ":") : undefined;
    const rawLayer = outer.get(lp);
    layers.push({ index: n, ...(digest ? { digest } : {}), ...(createdBy ? { createdBy } : {}), size: rawLayer?.length ?? 0 });
    if (!rawLayer) { warn(`Layer ${n} (${lp}) is missing from the archive. Not analysed.`); return; }
    const tar = decompress(rawLayer, `Layer ${n}`, warn);
    if (!tar) return;
    total += tar.length;
    if (total > MAX_IMAGE) throw new Error("the image is larger than 4 GB uncompressed, which QSafe doesn't read into memory");
    const entries = [...readTar(tar)];
    // Whiteouts apply to lower layers, wherever they sit in this layer's tar.
    for (const e of entries) {
      const p = cleanPath(e.name);
      if (!p) continue;
      const base = p.split("/").pop()!, dir = p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "";
      if (base === ".wh..wh..opq") { for (const q of [...files.keys()]) if (dir === "" || q.startsWith(`${dir}/`)) drop(q, n, "deleted"); }
      else if (base.startsWith(".wh.")) drop(dir ? `${dir}/${base.slice(4)}` : base.slice(4), n, "deleted");
    }
    for (const e of entries) {
      const p = cleanPath(e.name);
      if (!p) { if (e.name.replace(/^\.?\/*/, "")) escaped++; continue; }
      if (p.split("/").pop()!.startsWith(".wh.")) continue;
      if (e.type === "file") {
        const old = files.get(p);
        if (old) removed.push({ path: p, layer: old.layer, data: old.data, by: n, how: "replaced" });
        files.set(p, { layer: n, data: e.data, mode: e.mode });
      } else if (e.type === "hardlink") {
        const t = cleanPath(e.linkname);
        const target = t ? files.get(t) : undefined;
        if (target) files.set(p, { ...target, layer: n });
      } else if (e.type === "dir" || e.type === "symlink") {
        if (files.has(p)) drop(p, n, "replaced");
      }
    }
  });
  if (escaped) warn(`${escaped} entr${escaped === 1 ? "y" : "ies"} with ".." in the path ignored.`);
  return {
    info: {
      file: file.split(/[\\/]/).pop() ?? file, tags, ...(config.os ? { os: config.os } : {}), ...(config.architecture ? { architecture: config.architecture } : {}),
      layers, files: files.size, scanned: 0, packageFiles: 0, libraryFiles: 0, packages: [],
    },
    files, removed, env, warnings,
  };
}

/** Paths whose files are runtimes, libraries or system data: read for versions, not scanned as your code or config. */
const LIBRARY_TREES = [
  /^(proc|sys|dev)\//,
  /^usr\/(share|include)\//, /^usr\/local\/(share|include)\//,
  /^etc\/(ssl\/certs|pki\/ca-trust|pki\/tls\/certs|ca-certificates)\//, /^etc\/ssl\/cert\.pem$/,
  /^var\/lib\/(dpkg|apt|rpm)\//, /^(usr\/)?lib\/apk\//, /^var\/cache\//,
  /^usr\/(local\/)?lib\/(python\d[\d.]*|ruby|perl\d*|node_modules|jvm|go[\w.-]*)\//, /^usr\/local\/go\//, /^opt\/java\//,
  /(^|\/)(node_modules|site-packages|dist-packages|__pycache__|\.git)\//,
];
const VENDOR_TREES = /(^|\/)(vendor|third_party|third-party|bower_components)\//;

const fileHash = (algo: "md5" | "sha1", data: Buffer) => createHash(algo).update(data).digest("hex");

function osPackages(fs: ImageFs): { pkgs: OsPackage[]; warnings: string[] } {
  const get = (p: string) => fs.files.get(p)?.data.toString("utf8");
  const pkgs: OsPackage[] = [];
  const warnings: string[] = [];
  const status = get("var/lib/dpkg/status");
  const info = (dir: string) => (pkg: string, arch?: string) => {
    const names = arch ? [`${pkg}:${arch}`, pkg] : [pkg];
    const find = (ext: string) => { for (const n of names) { const t = get(`${dir}/${n}.${ext}`); if (t !== undefined) return t; } return undefined; };
    return { list: find("list"), md5sums: find("md5sums") };
  };
  if (status) pkgs.push(...parseDpkgStatus("var/lib/dpkg/status", status, info("var/lib/dpkg/info")));
  for (const [p, f] of fs.files) {
    if (/^var\/lib\/dpkg\/status\.d\/[^/]+$/.test(p) && !p.endsWith(".md5sums")) pkgs.push(...parseDpkgStatus(p, f.data.toString("utf8"), info("var/lib/dpkg/status.d")));
  }
  for (const db of ["lib/apk/db/installed", "usr/lib/apk/db/installed"]) { const t = get(db); if (t) pkgs.push(...parseApkInstalled(db, t)); }
  if (["var/lib/rpm/rpmdb.sqlite", "var/lib/rpm/Packages", "usr/lib/sysimage/rpm/rpmdb.sqlite"].some((p) => fs.files.has(p))) {
    warnings.push("This image uses RPM, whose package database QSafe doesn't read yet. OpenSSL is still found from the version string in libcrypto; other RPM packages are not listed.");
  }
  return { pkgs, warnings };
}

export interface ImageScanDeps {
  scanText: (file: string, bytes: Buffer, text: string | null, ctx: ScanContext) => Finding[];
}

/** Secret messages talk about repositories; in an image the exposure is to anyone who can pull it. */
const inImage = (f: Finding) => f.risk !== "secret-exposed" ? f.message : f.message
  .replace("is committed in this file", "is stored in this image").replace("committed in plain text", "stored in plain text in this image")
  .replace("Anyone with read access to the repository has it", "Anyone who can pull the image has it");
const short = (s?: string) => (s ?? "").replace(/^\/bin\/sh -c (#\(nop\) )?/, "").replace(/\s+/g, " ").replace(/ # buildkit$/, "").trim().slice(0, 80);
const layerText = (fs: ImageFs, n: number) => { const c = short(fs.info.layers[n - 1]?.createdBy); return c ? `layer ${n} (${c})` : `layer ${n}`; };

/** Findings and dependencies for an image already read with readImage. */
export function scanImageFs(fs: ImageFs, d: ImageScanDeps, opts: { includeVendor?: boolean } = {}) {
  const findings: Finding[] = [];
  const dependencies: Dependency[] = [];
  const warnings = [...fs.warnings];
  const osr = fs.files.get("etc/os-release") ?? fs.files.get("usr/lib/os-release");
  const distro = osr ? parseOsRelease(osr.data.toString("utf8")) : undefined;
  if (distro) fs.info.distro = distro;

  const { pkgs, warnings: pw } = osPackages(fs);
  warnings.push(...pw.map((message) => ({ file: fs.info.file, message })));
  fs.info.packages = (["dpkg", "apk"] as const).map((m) => ({ manager: m, count: pkgs.filter((p) => p.manager === m).length })).filter((x) => x.count);
  // Files a package installed, unless the image changed them since.
  const owned = new Map<string, OsPackage>();
  for (const p of pkgs) for (const f of p.files) owned.set(f, p);
  const changed = new Map<string, OsPackage>();
  for (const p of pkgs) {
    for (const [path, [algo, sum]] of p.sums) {
      const f = fs.files.get(path);
      if (f && fileHash(algo, f.data) !== sum) changed.set(path, p);
    }
  }

  // OS packages we have catalogue entries for.
  const seenSystem = new Set<string>();
  // Runtime library packages first, so libssl3 rather than libssl-dev or openssl-doc is named as the source.
  const rank = (p: OsPackage) => (/-(dev|doc|dbg)$/.test(p.name) ? 1 : 0);
  for (const p of [...pkgs].sort((a, b) => rank(a) - rank(b))) {
    const fam = SYSTEM_FAMILIES[p.source];
    if (!fam) continue;
    const version = fam.version(upstreamVersion(p.manager, p.version));
    const k = `${fam.name}@${version}`;
    if (seenSystem.has(k)) continue;
    seenSystem.add(k);
    const type = p.manager === "dpkg" ? "deb" : "apk";
    const ns = distro?.id ?? (p.manager === "apk" ? "alpine" : "debian");
    const q = [p.arch ? `arch=${encodeURIComponent(p.arch)}` : "", distro ? `distro=${encodeURIComponent(`${distro.id}-${distro.versionId ?? ""}`.replace(/-$/, ""))}` : ""].filter(Boolean).join("&");
    dependencies.push({
      ecosystem: "system", name: fam.name, version, exact: true, file: p.db, line: p.line,
      basis: `${p.manager === "dpkg" ? "Debian" : "Alpine"} package ${p.name} ${p.version}`,
      purl: `pkg:${type}/${encodeURIComponent(ns)}/${encodeURIComponent(p.name)}@${encodeURIComponent(p.version).replace(/%3A/g, ":")}${q ? `?${q}` : ""}`,
    });
  }

  // Runtime versions the official images record in their environment.
  const envDep = (key: string, name: "node" | "java" | "go", v?: string) => {
    if (v) dependencies.push({ ecosystem: "runtime", name, version: v, exact: false, file: "image config", line: 1, basis: `${key} in the image's environment (set by its base image)` });
  };
  envDep("NODE_VERSION", "node", fs.env.NODE_VERSION?.match(/^v?(\d+\.\d+\.\d+)/)?.[1]);
  envDep("JAVA_VERSION", "java", fs.env.JAVA_VERSION?.match(/(\d+(?:\.\d+){0,2})/)?.[1]);
  envDep("GOLANG_VERSION", "go", fs.env.GOLANG_VERSION?.match(/^(\d+\.\d+(?:\.\d+)?)/)?.[1]);

  const candidates: { path: string; f: VFile; text: string | null }[] = [];
  let libraryFiles = 0, packageFiles = 0;
  for (const [path, f] of fs.files) {
    const isOwned = owned.has(path) && !changed.has(path);
    // Versions from installed packages and binaries, wherever they are.
    try {
      if (PY_META.test(path)) dependencies.push(...pythonPackage(path, f.data.toString("utf8")));
      else if (NODE_PKG.test(path)) dependencies.push(...nodePackage(path, f.data.toString("utf8")));
      else if (JDK_RELEASE.test(path)) dependencies.push(...jdkRelease(path, f.data.toString("utf8")));
      else if (JAVA_ARCHIVE.test(path) && f.data.length <= MAX_ARCHIVE) dependencies.push(...javaArchive(path, f.data));
      else if (!isOwned && f.data.length <= MAX_BINARY && isElf(f.data)) {
        const go = goBuildInfo(f.data);
        if (go) {
          dependencies.push({ ecosystem: "runtime", name: "go", version: go.goVersion, exact: true, file: path, line: 1, basis: `the Go version this binary was built with (go${go.goVersion})` });
          for (const dep of go.deps) dependencies.push({ ecosystem: "go", name: dep.path, version: dep.version, exact: true, file: path, line: 1, basis: "build info inside the Go binary" });
        }
        const ossl = opensslVersion(f.data);
        if (ossl) dependencies.push({ ecosystem: "system", name: "openssl", version: ossl, exact: true, file: path, line: 1, basis: `the version string inside ${path.split("/").pop()}` });
      }
    } catch (e) {
      warnings.push({ file: path, message: `Could not be read (${(e as Error).message}); its libraries are not listed.` });
    }
    if (isOwned) { packageFiles++; continue; }
    if (LIBRARY_TREES.some((re) => re.test(path)) || (!opts.includeVendor && VENDOR_TREES.test(path))) { libraryFiles++; continue; }
    if (f.data.length > MAX_BYTES) continue;
    const binary = f.data.subarray(0, 8192).includes(0);
    if (binary && !BINARY_OK.test(path)) continue;
    candidates.push({ path, f, text: binary ? null : f.data.toString("utf8") });
  }
  fs.info.packageFiles = packageFiles;
  fs.info.scanned = candidates.length;
  fs.info.libraryFiles = libraryFiles;

  const ctx: ScanContext = { helmValues: helmContext(candidates.flatMap((c) => (c.text === null ? [] : [{ path: c.path, text: c.text }]))) };
  for (const c of candidates) {
    const pkg = changed.get(c.path);
    const where = `Added by ${layerText(fs, c.f.layer)}.${pkg ? ` This file belongs to the ${pkg.name} package and was changed in the image.` : ""}`;
    for (const f of d.scanText(c.path, c.f.data, c.text, ctx)) findings.push({ ...f, message: `${inImage(f)} ${where}`.trim() });
    if (c.text !== null) dependencies.push(...parseDependencyFile(c.path, c.text));
  }

  // Secrets a later layer deleted or replaced are still in the image: every layer ships.
  const current = new Set(findings.map((f) => `${f.file}|${f.ruleId}|${f.line}`));
  for (const r of fs.removed) {
    if (r.data.length > MAX_BYTES || owned.has(r.path) || LIBRARY_TREES.some((re) => re.test(r.path))) continue;
    const binary = r.data.subarray(0, 8192).includes(0);
    if (binary && !BINARY_OK.test(r.path)) continue;
    for (const f of d.scanText(r.path, r.data, binary ? null : r.data.toString("utf8"), ctx)) {
      if (f.risk !== "secret-exposed" || current.has(`${f.file}|${f.ruleId}|${f.line}`)) continue;
      findings.push({
        ...f,
        message: `${inImage(f)} ${r.how === "deleted" ? "Deleted" : "Replaced"} in ${layerText(fs, r.by)}, but still inside the image: it can be extracted from ${layerText(fs, r.layer)}. Rotate it, and rebuild without adding it in the first place (a build secret or multi-stage build).`,
      });
    }
  }
  return { findings, dependencies, warnings, read: candidates.length };
}

/** True when the path is a file that looks like a saved image (tar or tar.gz holding manifest.json or index.json). */
export function looksLikeImage(path: string): boolean {
  try { return statSync(path).isFile() && IMAGE_FILE.test(path); } catch { return false; }
}

export function scanImage(path: string, d: ImageScanDeps, opts: { includeVendor?: boolean; now?: Date } = {}): ScanResult & { image: ImageInfo } {
  const fs = readImage(path, readFileSync(path));
  const r = scanImageFs(fs, d, opts);
  fs.info.tags = fs.info.tags.map((t) => t.replace(/^docker\.io\/(library\/)?/, ""));
  const name = fs.info.tags[0] ?? fs.info.file;
  return {
    tool: { name: BRAND.name, version: BRAND.version }, root: name, startedAt: (opts.now ?? new Date()).toISOString(),
    filesScanned: r.read, filesSkipped: fs.info.files - r.read, findings: sortFindings(r.findings), dependencies: r.dependencies,
    ...(r.warnings.length ? { warnings: r.warnings } : {}), image: fs.info,
  };
}
