// Packages installed inside an image, read from what package managers leave on disk rather than from manifests:
// Python dist-info, node_modules, Java archives (with nested Spring Boot and WAR libraries) and the JDK release file.
import { readZip } from "../contracts/extract.ts";
import { LIBRARIES } from "../deps/catalog.ts";
import { normalizePypi, type Dependency } from "../deps/parse.ts";

const lineOf = (text: string, re: RegExp) => { const i = text.search(re); return i < 0 ? 1 : text.slice(0, i).split("\n").length; };

export const PY_META = /(?:^|\/)(?:site|dist)-packages\/[^/]+\.(?:dist-info\/METADATA|egg-info\/PKG-INFO)$/;
export const NODE_PKG = /(?:^|\/)node_modules\/(?:@[^/]+\/)?[^/@]+\/package\.json$/;
export const JDK_RELEASE = /(?:^|\/)(?:jvm\/[^/]+|java|openjdk|jdk[^/]*|jre[^/]*)\/release$/;
export const JAVA_ARCHIVE = /\.(jar|war|ear)$/i;

export function pythonPackage(file: string, text: string): Dependency[] {
  const head = text.split(/\n\n/)[0];
  const name = head.match(/^Name:\s*(\S+)/m)?.[1], version = head.match(/^Version:\s*(\S+)/m)?.[1];
  return name && version ? [{ ecosystem: "pypi", name: normalizePypi(name), version, exact: true, file, line: lineOf(head, /^Version:/m), basis: "installed package (dist-info)" }] : [];
}

export function nodePackage(file: string, text: string): Dependency[] {
  try {
    const j = JSON.parse(text);
    return typeof j?.name === "string" && typeof j?.version === "string"
      ? [{ ecosystem: "npm", name: j.name, version: j.version, exact: true, file, line: lineOf(text, /"version"\s*:/), basis: "installed package (node_modules)" }]
      : [];
  } catch { return []; }
}

export function jdkRelease(file: string, text: string): Dependency[] {
  const m = text.match(/^JAVA_VERSION="?([\d.]+)/m);
  return m ? [{ ecosystem: "runtime", name: "java", version: m[1], exact: true, file, line: lineOf(text, /^JAVA_VERSION=/m), basis: "the JDK's release file" }] : [];
}

/** Maven artifacts the catalogue knows, by artifactId, for archives that carry no pom.properties (Bouncy Castle's jars don't). */
const BY_ARTIFACT = new Map(LIBRARIES.filter((l) => l.ecosystem === "maven").flatMap((l) => l.names.map((n) => [n.split(":")[1], n] as const)));

function fromFileName(file: string, base: string): Dependency[] {
  const m = base.match(/^(.+?)-(\d[\w.+-]*)\.(?:jar|war|ear)$/i);
  const id = m && BY_ARTIFACT.get(m[1].toLowerCase());
  return m && id ? [{ ecosystem: "maven", name: id, version: m[2], exact: true, file, line: 1, basis: "the archive's file name" }] : [];
}

function pomProps(file: string, text: string): Dependency | undefined {
  const g = text.match(/^groupId=(.+)$/m)?.[1]?.trim(), a = text.match(/^artifactId=(.+)$/m)?.[1]?.trim(), v = text.match(/^version=(.+)$/m)?.[1]?.trim();
  return g && a && v ? { ecosystem: "maven", name: `${g}:${a}`, version: v, exact: true, file, line: lineOf(text, /^version=/m), basis: "pom.properties inside the archive" } : undefined;
}

const NESTED = /^(?:BOOT-INF\/lib|WEB-INF\/lib|lib)\/[^/]+\.jar$/i;
const POM = /^META-INF\/maven\/[^/]+\/[^/]+\/pom\.properties$/;

/**
 * Libraries inside a Java archive: its own pom.properties, then one level of nested jars (Spring Boot BOOT-INF/lib,
 * WAR WEB-INF/lib). Locations look like app.jar!/BOOT-INF/lib/bcprov-jdk18on-1.77.jar. Throws on a corrupt archive.
 */
export function javaArchive(file: string, buf: Buffer, depth = 0): Dependency[] {
  const base = file.split(/[/!]/).pop()!;
  const entries = readZip(buf, (n) => POM.test(n) || (depth === 0 && NESTED.test(n)), { maxEntries: 200_000 });
  const out: Dependency[] = [];
  for (const [name, data] of entries) {
    if (POM.test(name)) { const d = pomProps(`${file}!/${name}`, data.toString("utf8")); if (d) out.push(d); }
  }
  for (const [name, data] of entries) {
    if (!NESTED.test(name)) continue;
    const nested = `${file}!/${name}`;
    let inner: Dependency[] = [];
    try { inner = javaArchive(nested, data, depth + 1); } catch { /* unreadable nested jar: fall back to its name */ }
    out.push(...(inner.length ? inner : fromFileName(nested, name.split("/").pop()!)));
  }
  return out.length ? out : fromFileName(file, base);
}
