// OS package databases inside a container image: dpkg (Debian, Ubuntu, distroless) and apk (Alpine, Wolfi).
// RPM databases are binary (SQLite or Berkeley DB) and are not read; the OpenSSL version string fallback covers them.

export interface OsPackage {
  manager: "dpkg" | "apk";
  name: string;
  /** Version as the distro writes it, e.g. 3.0.11-1~deb12u2 or 3.3.2-r0. */
  version: string;
  /** Source (dpkg) or origin (apk) package, e.g. "openssl" for libssl3. */
  source: string;
  arch?: string;
  /** Files the package installed (paths without a leading slash). */
  files: string[];
  /** Files whose installed checksum is recorded: path -> [algorithm, digest]. dpkg: conffiles (md5); apk: every file (sha1). */
  sums: Map<string, ["md5" | "sha1", string]>;
  /** Database file and line where the package is listed. */
  db: string;
  line: number;
}

export interface Distro { id: string; versionId?: string; pretty?: string }

export function parseOsRelease(text: string): Distro | undefined {
  const v: Record<string, string> = {};
  for (const l of text.split("\n")) {
    const m = l.match(/^([A-Z_]+)=(.*)$/);
    if (m) v[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
  }
  return v.ID ? { id: v.ID.toLowerCase(), ...(v.VERSION_ID ? { versionId: v.VERSION_ID } : {}), ...(v.PRETTY_NAME ? { pretty: v.PRETTY_NAME } : {}) } : undefined;
}

/**
 * /var/lib/dpkg/status, or one file of /var/lib/dpkg/status.d/ (distroless). `info` returns the package's file list
 * (info/<pkg>.list) and checksums (info/<pkg>.md5sums, or status.d/<pkg>.md5sums on distroless).
 */
export function parseDpkgStatus(db: string, text: string, info: (pkg: string, arch?: string) => { list?: string; md5sums?: string }): OsPackage[] {
  const out: OsPackage[] = [];
  let line = 1;
  for (const para of text.split(/\n\s*\n/)) {
    const start = line;
    line += para.split("\n").length + 1;
    const f: Record<string, string> = {};
    let last = "";
    for (const l of para.split("\n")) {
      const m = l.match(/^([A-Za-z][\w-]*):\s?(.*)$/);
      if (m) { last = m[1]; f[last] = m[2]; } else if (/^\s/.test(l) && last) f[last] += `\n${l.trim()}`;
    }
    if (!f.Package || !f.Version) continue;
    // status.d files (distroless) have no Status field; in /var/lib/dpkg/status only installed packages count.
    if (f.Status !== undefined && !/\binstalled$/.test(f.Status.trim())) continue;
    const arch = f.Architecture;
    const sums = new Map<string, ["md5" | "sha1", string]>();
    for (const c of (f.Conffiles ?? "").split("\n")) {
      const m = c.trim().match(/^\/(\S+)\s+([0-9a-f]{32})(?:\s|$)/);
      if (m) sums.set(m[1], ["md5", m[2]]);
    }
    const { list, md5sums } = info(f.Package, arch);
    for (const l of (md5sums ?? "").split("\n")) {
      const m = l.match(/^([0-9a-f]{32})\s+\/?(.+)$/);
      if (m && !sums.has(m[2].trim())) sums.set(m[2].trim(), ["md5", m[1]]);
    }
    const files = list !== undefined
      ? list.split("\n").map((p) => p.trim().replace(/^\/+/, "")).filter((p) => p && p !== ".")
      : [...sums.keys()];
    out.push({
      manager: "dpkg", name: f.Package, version: f.Version, source: (f.Source ?? f.Package).split(/\s/)[0], ...(arch ? { arch } : {}),
      files, sums, db, line: start,
    });
  }
  return out;
}

/** /lib/apk/db/installed (Alpine, Wolfi). */
export function parseApkInstalled(db: string, text: string): OsPackage[] {
  const out: OsPackage[] = [];
  let cur: OsPackage | undefined, dir = "", lastFile = "", lineNo = 0;
  const flush = () => { if (cur?.name && cur.version) out.push(cur); cur = undefined; };
  for (const l of text.split("\n")) {
    lineNo++;
    if (!l.trim()) { flush(); continue; }
    const k = l[0], v = l.slice(2);
    if (l[1] !== ":") continue;
    if (!cur) { cur = { manager: "apk", name: "", version: "", source: "", files: [], sums: new Map(), db, line: lineNo }; dir = ""; }
    if (k === "P") { cur.name = v; if (!cur.source) cur.source = v; }
    else if (k === "V") cur.version = v;
    else if (k === "A") cur.arch = v;
    else if (k === "o") cur.source = v;
    else if (k === "F") dir = v;
    else if (k === "R") { lastFile = dir ? `${dir}/${v}` : v; cur.files.push(lastFile); }
    else if (k === "Z" && lastFile && v.startsWith("Q1")) cur.sums.set(lastFile, ["sha1", Buffer.from(v.slice(2), "base64").toString("hex")]);
  }
  flush();
  return out;
}

/** The upstream version inside a distro version: 1:9.6p1-3ubuntu13.5 -> 9.6p1, 3.3.2-r0 -> 3.3.2. */
export function upstreamVersion(manager: OsPackage["manager"], v: string): string {
  if (manager === "apk") return v.replace(/-r\d+$/, "");
  return v.replace(/^\d+:/, "").replace(/-[^-]*$/, "").replace(/[+~](?:dfsg|ds|really)\S*$/i, "");
}

/** Source packages we know, by the name the catalogue uses. */
export const SYSTEM_FAMILIES: Record<string, { name: string; version: (upstream: string) => string }> = {
  openssl: { name: "openssl", version: (v) => v },
  openssl3: { name: "openssl", version: (v) => v },
  "openssl1.1": { name: "openssl", version: (v) => v },
  openssh: { name: "openssh", version: (v) => v.replace(/p\d+$/, "") },
};
