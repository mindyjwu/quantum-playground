// Read dependency manifests and lockfiles: which packages (and which language runtime) a project uses, at which
// version. Pure text parsing, no network and no Node.js built-ins, so it runs in the browser too.
// Lockfiles give exact versions. Manifests give constraints; for those we keep the lowest version the constraint
// allows, because that is the oldest version the project may really be running.

export type Ecosystem = "npm" | "pypi" | "cargo" | "go" | "maven" | "gem" | "composer" | "nuget" | "pub" | "swiftpm" | "runtime" | "system";

export interface Dependency {
  ecosystem: Ecosystem;
  /** Package name as the ecosystem spells it. SwiftPM: the repository, e.g. github.com/apple/swift-crypto. Runtimes: node, go, java, dotnet. */
  name: string;
  /** Exact version (lockfile, pin) or the lowest version a constraint allows. Undefined when nothing can be said. */
  version?: string;
  exact: boolean;
  /** The constraint as written, when the version came from one. */
  constraint?: string;
  file: string;
  line: number;
  /** For runtimes: what the version means (e.g. "build target", "toolchain"). */
  basis?: string;
  /** Package URL when the name and version alone can't make one (OS packages: pkg:deb/debian/libssl3@3.0.11-1~deb12u2). */
  purl?: string;
}

const base = (p: string) => p.split("/").pop() ?? p;
const lineOf = (text: string, needle: string | RegExp): number => {
  const i = typeof needle === "string" ? text.indexOf(needle) : text.search(needle);
  return i < 0 ? 1 : text.slice(0, i).split("\n").length;
};
const json = (text: string): any => { try { return JSON.parse(text); } catch { return undefined; } };

/** Python package names compare case-insensitively with -, _ and . equivalent (PEP 503). */
export const normalizePypi = (n: string) => n.toLowerCase().replace(/[-_.]+/g, "-");

/**
 * Lowest version a constraint allows: "^1.2.3" -> 1.2.3, ">=42,<44" -> 42, "~> 8.3" -> 8.3, "[1.79,)" -> 1.79,
 * "18 || 20" -> 18. Upper bounds and exclusions are ignored. Undefined for "*", "latest", URLs and the like.
 */
export function lowerBound(constraint: string): string | undefined {
  const c = constraint.trim();
  if (!c || /^(\*|x|latest|next|any)$/i.test(c) || /[:/]{2}|^(git|file|link|workspace|npm|github):/i.test(c)) return undefined;
  const alts = c.split(/\s*\|\|?\s*/).map((alt) => {
    // Maven/NuGet ranges: [1.0,2.0) or (,1.0] or a bare version, which NuGet and Maven both treat as a minimum.
    const range = alt.match(/^[[(]\s*([^,\])]*)\s*,/);
    if (range) return range[1].trim() || undefined;
    for (const m of alt.matchAll(/(<=|>=|~=|===|==|!=|~>|<|>|\^|~|=|v)?\s*(\d+(?:\.(?:\d+|[x*]))*)/g)) {
      if (m[1] === "<" || m[1] === "<=" || m[1] === "!=") continue;
      return m[2].replace(/\.[x*].*$/, "");
    }
    return undefined;
  });
  if (alts.some((a) => a === undefined)) return undefined;
  return (alts as string[]).sort(compareVersions)[0];
}

/** Compare dotted versions: v/go/jdk prefixes ignored, a pre-release sorts before its release. */
export function compareVersions(a: string, b: string): number {
  const parse = (v: string) => {
    const s = v.trim().replace(/^(v|go|jdk-?|net)/i, "");
    const m = s.match(/^(\d+(?:\.\d+)*)(.*)$/);
    if (!m) return { nums: [] as number[], pre: s };
    const rest = m[2].replace(/^\+.*/, "");
    return { nums: m[1].split(".").map(Number), pre: /^[-.]?(?:[a-z])/i.test(rest) ? rest : "" };
  };
  const x = parse(a), y = parse(b);
  for (let i = 0; i < Math.max(x.nums.length, y.nums.length); i++) {
    const d = (x.nums[i] ?? 0) - (y.nums[i] ?? 0);
    if (d) return d < 0 ? -1 : 1;
  }
  if (x.pre && !y.pre) return -1;
  if (!x.pre && y.pre) return 1;
  return x.pre < y.pre ? -1 : x.pre > y.pre ? 1 : 0;
}

type Parser = (file: string, text: string) => Dependency[];

const fromConstraint = (ecosystem: Ecosystem, name: string, constraint: string, file: string, line: number, basis?: string): Dependency => {
  const c = constraint.trim();
  const exactPin = /^(==|=)?\s*v?\d+(\.\d+)*([-+][0-9A-Za-z.-]+)?$/.test(c) && !/^\d+$/.test(c);
  const version = lowerBound(c);
  return { ecosystem, name, ...(version ? { version } : {}), exact: !!version && (exactPin || /^(==|===)\s*\d/.test(c)), constraint: c, file, line, ...(basis ? { basis } : {}) };
};

// ---------- JavaScript ----------
const packageJson: Parser = (file, text) => {
  const j = json(text);
  if (!j || typeof j !== "object") return [];
  const out: Dependency[] = [];
  for (const sec of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) {
    for (const [name, spec] of Object.entries<string>(j[sec] ?? {})) {
      if (typeof spec !== "string") continue;
      out.push(fromConstraint("npm", name, spec, file, lineOf(text, `"${name}"`)));
    }
  }
  if (typeof j.engines?.node === "string") out.push(fromConstraint("runtime", "node", j.engines.node, file, lineOf(text, /"node"\s*:/), "engines.node in package.json"));
  return out;
};

const packageLock: Parser = (file, text) => {
  const j = json(text);
  if (!j) return [];
  const out: Dependency[] = [];
  if (j.packages && typeof j.packages === "object") {
    for (const [key, v] of Object.entries<any>(j.packages)) {
      if (!key || !v?.version || v.link) continue;
      const name = v.name ?? key.split("node_modules/").pop()!;
      out.push({ ecosystem: "npm", name, version: v.version, exact: true, file, line: lineOf(text, `"${key}"`) });
    }
  } else if (j.dependencies) {
    const walk = (deps: Record<string, any>) => {
      for (const [name, v] of Object.entries<any>(deps)) {
        if (v?.version) out.push({ ecosystem: "npm", name, version: v.version, exact: true, file, line: lineOf(text, `"${name}"`) });
        if (v?.dependencies) walk(v.dependencies);
      }
    };
    walk(j.dependencies);
  }
  return out;
};

const yarnLock: Parser = (file, text) => {
  const out: Dependency[] = [];
  const lines = text.split("\n");
  let current: { name: string; line: number } | undefined;
  lines.forEach((l, i) => {
    if (/^\S.*:\s*$/.test(l) && !l.startsWith("#") && !l.startsWith("__metadata")) {
      const first = l.replace(/:\s*$/, "").split(",")[0].trim().replace(/^"|"$/g, "");
      const at = first.lastIndexOf("@");
      current = at > 0 ? { name: first.slice(0, at), line: i + 1 } : undefined;
      return;
    }
    const m = l.match(/^\s+version:?\s+"?([^"\s]+)"?/);
    if (m && current) { out.push({ ecosystem: "npm", name: current.name, version: m[1], exact: true, file, line: current.line }); current = undefined; }
  });
  return out;
};

const pnpmLock: Parser = (file, text) => {
  const out: Dependency[] = [];
  let inPackages = false;
  text.split("\n").forEach((l, i) => {
    if (/^\S/.test(l)) { inPackages = /^(packages|snapshots):/.test(l); return; }
    if (!inPackages) return;
    const m = l.match(/^ {2}['"]?\/?((?:@[^@/\s'"]+\/)?[^@/\s'"(]+)[@/](\d[^('":\s]*)/);
    // pnpm 9 lists each package again under snapshots.
    if (m && !out.some((d) => d.name === m[1] && d.version === m[2])) out.push({ ecosystem: "npm", name: m[1], version: m[2], exact: true, file, line: i + 1 });
  });
  return out;
};

const nodeVersionFile: Parser = (file, text) => {
  const v = text.trim().split(/\s/)[0]?.replace(/^v/, "");
  return v && /^\d/.test(v) ? [{ ecosystem: "runtime", name: "node", version: v, exact: /^\d+\.\d+\.\d+$/.test(v), file, line: 1, basis: `${base(file)}` }] : [];
};

// ---------- Python ----------
const REQ = /^\s*([A-Za-z0-9][A-Za-z0-9._-]*)\s*(?:\[[^\]]*\])?\s*((?:(?:==|===|>=|<=|~=|!=|<|>)\s*[^\s,;#]+\s*,?\s*)*)/;
const requirements: Parser = (file, text) => {
  const out: Dependency[] = [];
  text.split("\n").forEach((raw, i) => {
    const l = raw.replace(/\s+#.*$/, "");
    if (!l.trim() || /^\s*(#|-|\w+:\/\/|git\+|\.|\/)/.test(l)) return;
    const m = l.match(REQ);
    if (!m) return;
    const spec = m[2].trim().replace(/,\s*$/, "");
    out.push(spec ? fromConstraint("pypi", normalizePypi(m[1]), spec, file, i + 1) : { ecosystem: "pypi", name: normalizePypi(m[1]), exact: false, file, line: i + 1 });
  });
  return out;
};

/** [[package]] tables with name and version: poetry.lock, uv.lock, pdm.lock and Cargo.lock. */
const tomlPackages = (ecosystem: Ecosystem): Parser => (file, text) => {
  const out: Dependency[] = [];
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() !== "[[package]]") continue;
    let name: string | undefined, version: string | undefined;
    for (let k = i + 1; k < lines.length && !/^\s*\[/.test(lines[k]); k++) {
      const m = lines[k].match(/^\s*(name|version)\s*=\s*"([^"]+)"/);
      if (m?.[1] === "name") name = m[2];
      if (m?.[1] === "version") version = m[2];
    }
    if (name && version) out.push({ ecosystem, name: ecosystem === "pypi" ? normalizePypi(name) : name, version, exact: true, file, line: i + 1 });
  }
  return out;
};

const pipfileLock: Parser = (file, text) => {
  const j = json(text);
  if (!j) return [];
  const out: Dependency[] = [];
  for (const sec of ["default", "develop"]) {
    for (const [name, v] of Object.entries<any>(j[sec] ?? {})) {
      if (typeof v?.version === "string") out.push({ ecosystem: "pypi", name: normalizePypi(name), version: v.version.replace(/^==/, ""), exact: true, file, line: lineOf(text, `"${name}"`) });
    }
  }
  return out;
};

/** PEP 621 dependency arrays ([project] dependencies, optional-dependencies, dependency-groups) and Poetry tables. */
const pyproject: Parser = (file, text) => {
  const out: Dependency[] = [];
  const add = (req: string, line: number) => {
    const r = req.match(REQ);
    if (!r) return;
    const spec = r[2].trim().replace(/,\s*$/, "");
    out.push(spec ? fromConstraint("pypi", normalizePypi(r[1]), spec, file, line) : { ecosystem: "pypi", name: normalizePypi(r[1]), exact: false, file, line });
  };
  let section = "", inArray = false;
  text.split("\n").forEach((l, i) => {
    const unquoted = l.replace(/"[^"]*"|'[^']*'/g, "");
    if (!inArray && /^\s*\[/.test(l)) { section = l.trim().replace(/^\[+|\]+$/g, ""); return; }
    if (!inArray) {
      const key = l.match(/^\s*([\w-]+)\s*=\s*\[/)?.[1];
      const arraySection = (section === "project" && key === "dependencies") || ((section === "project.optional-dependencies" || section === "dependency-groups") && !!key);
      if (arraySection) inArray = true;
      else if (/^tool\.poetry\.(dev-)?dependencies$|^tool\.poetry\.group\..+\.dependencies$/.test(section)) {
        const m = l.match(/^\s*([A-Za-z0-9][\w.-]*)\s*=\s*(?:"([^"]+)"|\{.*?version\s*=\s*"([^"]+)")/);
        if (m && m[1] !== "python") out.push(fromConstraint("pypi", normalizePypi(m[1]), m[2] ?? m[3], file, i + 1));
        return;
      } else return;
    }
    for (const m of l.matchAll(/"([^"]+)"|'([^']+)'/g)) add(m[1] ?? m[2], i + 1);
    if (/\]/.test(unquoted.replace(/^\s*[\w-]+\s*=\s*\[/, ""))) inArray = false;
  });
  return out;
};

// ---------- Go ----------
const goMod: Parser = (file, text) => {
  const out: Dependency[] = [];
  let inRequire = false;
  let goLine: Dependency | undefined, toolchain: Dependency | undefined;
  text.split("\n").forEach((raw, i) => {
    const l = raw.replace(/\/\/.*$/, "").trim();
    let m;
    if ((m = l.match(/^go\s+(\d+\.\d+(?:\.\d+)?)/))) goLine = { ecosystem: "runtime", name: "go", version: m[1], exact: false, file, line: i + 1, basis: "go directive in go.mod (the minimum Go version)" };
    else if ((m = l.match(/^toolchain\s+go(\d[\w.]*)/))) toolchain = { ecosystem: "runtime", name: "go", version: m[1], exact: true, file, line: i + 1, basis: "toolchain directive in go.mod" };
    else if (/^require\s*\($/.test(l)) inRequire = true;
    else if (inRequire && l === ")") inRequire = false;
    else {
      const req = inRequire ? l : l.startsWith("require ") ? l.slice(8).trim() : "";
      if ((m = req.match(/^([\w.~/-]+\.[\w.~/-]+)\s+(v[\w.+-]+)/))) out.push({ ecosystem: "go", name: m[1], version: m[2], exact: true, file, line: i + 1 });
    }
  });
  const rt = toolchain ?? goLine;
  return rt ? [rt, ...out] : out;
};

// ---------- Java ----------
const tag = (xml: string, name: string) => xml.match(new RegExp(`<${name}>\\s*([^<]*?)\\s*</${name}>`))?.[1];
const pomXml: Parser = (file, text) => {
  const out: Dependency[] = [];
  const props = new Map<string, string>();
  const propBlock = text.match(/<properties>([\s\S]*?)<\/properties>/)?.[1] ?? "";
  for (const m of propBlock.matchAll(/<([\w.-]+)>\s*([^<]*?)\s*<\/\1>/g)) props.set(m[1], m[2]);
  const projectVersion = text.replace(/<parent>[\s\S]*?<\/parent>|<dependencies>[\s\S]*|<build>[\s\S]*/g, "").match(/<version>\s*([^<]+?)\s*<\/version>/)?.[1];
  if (projectVersion) props.set("project.version", projectVersion);
  const resolveProps = (s: string | undefined) => s?.replace(/\$\{([^}]+)\}/g, (all, k) => props.get(k) ?? all);
  for (const m of text.matchAll(/<dependency>([\s\S]*?)<\/dependency>/g)) {
    const g = tag(m[1], "groupId"), a = tag(m[1], "artifactId"), v = resolveProps(tag(m[1], "version"));
    if (!g || !a) continue;
    const line = lineOf(text, m[0]) + (m[0].slice(0, m[0].indexOf(`<artifactId>`)).split("\n").length - 1);
    const known = v && !v.includes("${");
    out.push({ ecosystem: "maven", name: `${g}:${a}`, ...(known ? { version: lowerBound(v!) ?? v } : {}), exact: !!known && !/[[(,]/.test(v!), ...(v ? { constraint: v } : {}), file, line });
  }
  for (const key of ["maven.compiler.release", "maven.compiler.target", "java.version"]) {
    const v = props.get(key) ?? (key === "maven.compiler.release" ? tag(text, "release") : undefined);
    if (v && /^\d/.test(v)) { out.push({ ecosystem: "runtime", name: "java", version: v.replace(/^1\.(\d)$/, "$1"), exact: false, file, line: lineOf(text, `<${key === "maven.compiler.release" && !props.has(key) ? "release" : key}>`), basis: `${key} (the oldest Java the build targets)` }); break; }
  }
  return out;
};

const gradleBuild: Parser = (file, text) => {
  const out: Dependency[] = [];
  text.split("\n").forEach((l, i) => {
    if (/^\s*\/\//.test(l)) return;
    for (const m of l.matchAll(/["']([\w.-]+):([\w.-]+):([^"'@:\s]+)(?:@\w+)?["']/g)) {
      if (m[3].includes("$")) continue;
      out.push({ ecosystem: "maven", name: `${m[1]}:${m[2]}`, version: lowerBound(m[3]) ?? m[3], exact: !/[[(,+]/.test(m[3]), constraint: m[3], file, line: i + 1 });
    }
    const jv = l.match(/JavaLanguageVersion\.of\(\s*(\d+)\s*\)|(?:sourceCompatibility|targetCompatibility|jvmTarget)\s*=?\s*(?:JavaVersion\.VERSION_(?:1_)?(\d+)|["'](?:1\.)?(\d+)["'])/);
    if (jv) out.push({ ecosystem: "runtime", name: "java", version: jv[1] ?? jv[2] ?? jv[3], exact: false, file, line: i + 1, basis: jv[1] ? "Gradle Java toolchain" : "Java compatibility level in the Gradle build" });
  });
  return out;
};

const gradleLock: Parser = (file, text) => text.split("\n").flatMap((l, i) => {
  const m = l.match(/^([\w.-]+):([\w.-]+):([^=\s]+)=/);
  return m ? [{ ecosystem: "maven" as const, name: `${m[1]}:${m[2]}`, version: m[3], exact: true, file, line: i + 1 }] : [];
});

// ---------- Ruby ----------
const gemfileLock: Parser = (file, text) => {
  const out: Dependency[] = [];
  let inSpecs = false;
  text.split("\n").forEach((l, i) => {
    if (/^\S/.test(l)) inSpecs = false;
    if (/^\s+specs:\s*$/.test(l)) { inSpecs = true; return; }
    const m = inSpecs && l.match(/^ {4}([\w.-]+) \(([^)]+)\)\s*$/);
    if (m) out.push({ ecosystem: "gem", name: m[1], version: m[2].replace(/-(?:x86|arm|aarch|java|universal|x64|mingw|mswin|darwin|linux)[\w-]*$/, ""), exact: true, file, line: i + 1 });
  });
  return out;
};

const gemfile: Parser = (file, text) => text.split("\n").flatMap((l, i) => {
  const m = l.match(/^\s*gem\s+["']([\w.-]+)["'](?:\s*,\s*["']([^"']+)["'])?/);
  if (!m) return [];
  return [m[2] ? fromConstraint("gem", m[1], m[2], file, i + 1) : { ecosystem: "gem" as const, name: m[1], exact: false, file, line: i + 1 }];
});

// ---------- PHP ----------
const composerLock: Parser = (file, text) => {
  const j = json(text);
  if (!j) return [];
  return [...(j.packages ?? []), ...(j["packages-dev"] ?? [])].filter((p: any) => p?.name && p?.version)
    .map((p: any) => ({ ecosystem: "composer" as const, name: String(p.name).toLowerCase(), version: String(p.version).replace(/^v/, ""), exact: true, file, line: lineOf(text, `"name": "${p.name}"`) }));
};

const composerJson: Parser = (file, text) => {
  const j = json(text);
  if (!j) return [];
  return ["require", "require-dev"].flatMap((sec) => Object.entries<string>(j[sec] ?? {})
    .filter(([n, v]) => n.includes("/") && typeof v === "string")
    .map(([n, v]) => fromConstraint("composer", n.toLowerCase(), v, file, lineOf(text, `"${n}"`))));
};

// ---------- .NET ----------
const DOTNET = /^net(?:coreapp)?(\d+\.\d+)/i;
const csproj: Parser = (file, text) => {
  const out: Dependency[] = [];
  for (const m of text.matchAll(/<Package(?:Reference|Version)\s+(?:Include|Update)\s*=\s*"([^"]+)"([^>]*?)(\/>|>([\s\S]*?)<\/Package(?:Reference|Version)>)/g)) {
    const v = m[2].match(/Version\s*=\s*"([^"]+)"/)?.[1] ?? tag(m[4] ?? "", "Version");
    const line = lineOf(text, m[0]);
    out.push(v && !v.includes("$(") ? fromConstraint("nuget", m[1], v, file, line) : { ecosystem: "nuget", name: m[1], exact: false, file, line });
  }
  const tf = tag(text, "TargetFramework") ?? tag(text, "TargetFrameworks");
  if (tf) {
    const versions = tf.split(";").map((t) => t.trim().match(DOTNET)?.[1]).filter((v): v is string => !!v).sort(compareVersions);
    if (versions.length) out.push({ ecosystem: "runtime", name: "dotnet", version: versions[0], exact: false, file, line: lineOf(text, "<TargetFramework"), basis: `target framework ${tf}` });
  }
  return out;
};

const nugetLock: Parser = (file, text) => {
  const j = json(text);
  if (!j?.dependencies) return [];
  const out: Dependency[] = [];
  for (const deps of Object.values<any>(j.dependencies)) {
    for (const [name, v] of Object.entries<any>(deps ?? {})) {
      if (typeof v?.resolved === "string" && v.type !== "Project") out.push({ ecosystem: "nuget", name, version: v.resolved, exact: true, file, line: lineOf(text, `"${name}"`) });
    }
  }
  return out;
};

// ---------- Dart / Flutter ----------
const pubspecLock: Parser = (file, text) => {
  const out: Dependency[] = [];
  let inPackages = false, name: string | undefined, line = 0;
  text.split("\n").forEach((l, i) => {
    if (/^\S/.test(l)) { inPackages = /^packages:\s*$/.test(l); name = undefined; return; }
    if (!inPackages) return;
    const n = l.match(/^ {2}([A-Za-z_][\w]*):\s*$/);
    if (n) { name = n[1]; line = i + 1; return; }
    const v = name && l.match(/^ {4}version:\s*["']?([^"'\s]+)["']?\s*$/);
    if (v && name) { out.push({ ecosystem: "pub", name, version: v[1], exact: true, file, line }); name = undefined; }
  });
  return out;
};

const pubspecYaml: Parser = (file, text) => {
  const out: Dependency[] = [];
  let inDeps = false;
  text.split("\n").forEach((l, i) => {
    if (/^\S/.test(l)) { inDeps = /^(dev_)?dependencies:\s*$/.test(l); return; }
    const m = inDeps && l.match(/^ {2}([A-Za-z_]\w*):\s*(.*?)\s*(?:#.*)?$/);
    if (!m || m[1] === "flutter" || m[1] === "flutter_test") return;
    const c = m[2].replace(/^["']|["']$/g, "");
    out.push(c && c !== "any" ? fromConstraint("pub", m[1], c, file, i + 1) : { ecosystem: "pub", name: m[1], exact: false, file, line: i + 1 });
  });
  return out;
};

// ---------- Swift Package Manager ----------
/** github.com/apple/swift-crypto from https://github.com/apple/swift-crypto.git or git@github.com:apple/swift-crypto.git. */
export const normalizeSwiftPackage = (url: string) =>
  url.trim().toLowerCase().replace(/^[a-z+]+:\/\//, "").replace(/^[^@/]+@([^:/]+):/, "$1/").replace(/\/+$/, "").replace(/\.git$/, "");

const packageResolved: Parser = (file, text) => {
  const j = json(text);
  const pins: any[] = j?.pins ?? j?.object?.pins ?? [];
  return pins.flatMap((p: any) => {
    const url = p?.location ?? p?.repositoryURL;
    const version = p?.state?.version;
    if (typeof url !== "string") return [];
    const name = normalizeSwiftPackage(url);
    const line = lineOf(text, url);
    return [typeof version === "string" ? { ecosystem: "swiftpm" as const, name, version, exact: true, file, line } : { ecosystem: "swiftpm" as const, name, exact: false, file, line }];
  });
};

const packageSwift: Parser = (file, text) => text.split("\n").flatMap((l, i): Dependency[] => {
  const m = l.match(/\.package\s*\(\s*(?:name\s*:\s*"[^"]*"\s*,\s*)?url\s*:\s*"([^"]+)"\s*,\s*(?:from\s*:\s*"([^"]+)"|exact\s*:\s*"([^"]+)"|\.upToNextM(?:ajor|inor)\s*\(\s*from\s*:\s*"([^"]+)")?/);
  if (!m) return [];
  const name = normalizeSwiftPackage(m[1]);
  if (m[3]) return [{ ecosystem: "swiftpm" as const, name, version: m[3], exact: true, constraint: `exact: ${m[3]}`, file, line: i + 1 }];
  const from = m[2] ?? m[4];
  return [from ? { ecosystem: "swiftpm" as const, name, version: from, exact: false, constraint: `from: ${from}`, file, line: i + 1 } : { ecosystem: "swiftpm" as const, name, exact: false, file, line: i + 1 }];
});

const PARSERS: [RegExp, Parser][] = [
  [/^package\.json$/, packageJson],
  [/^(package-lock|npm-shrinkwrap)\.json$/, packageLock],
  [/^yarn\.lock$/, yarnLock],
  [/^pnpm-lock\.ya?ml$/, pnpmLock],
  [/^\.(nvmrc|node-version)$/, nodeVersionFile],
  [/^requirements([\w.-]*)\.(txt|in)$|^constraints\.txt$/, requirements],
  [/^(poetry|uv|pdm)\.lock$/, tomlPackages("pypi")],
  [/^Pipfile\.lock$/, pipfileLock],
  [/^pyproject\.toml$/, pyproject],
  [/^Cargo\.lock$/, tomlPackages("cargo")],
  [/^go\.mod$/, goMod],
  [/^pom\.xml$/, pomXml],
  [/^build\.gradle(\.kts)?$/, gradleBuild],
  [/^gradle\.lockfile$/, gradleLock],
  [/^Gemfile\.lock$|^gems\.locked$/, gemfileLock],
  [/^Gemfile$|^gems\.rb$/, gemfile],
  [/^composer\.lock$/, composerLock],
  [/^composer\.json$/, composerJson],
  [/\.(cs|fs|vb)proj$|^Directory\.Packages\.props$|^Directory\.Build\.props$/, csproj],
  [/^packages\.lock\.json$/, nugetLock],
  [/^pubspec\.lock$/, pubspecLock],
  [/^pubspec\.ya?ml$/, pubspecYaml],
  [/^Package\.resolved$/, packageResolved],
  [/^Package\.swift$/, packageSwift],
];

export const isDependencyFile = (path: string) => PARSERS.some(([re]) => re.test(base(path)));

/** Dependencies declared in one file, or [] when the file is not a manifest or lockfile we read. Never throws. */
export function parseDependencyFile(path: string, text: string | null): Dependency[] {
  if (text === null) return [];
  const p = PARSERS.find(([re]) => re.test(base(path)));
  if (!p) return [];
  try { return p[1](path, text); } catch { return []; }
}
