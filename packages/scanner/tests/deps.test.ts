import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { assessDependencies, missingText, purlOf, readinessSummary, type LibraryStatus } from "../src/deps/assess.js";
import { LIBRARIES, libraryEntry } from "../src/deps/catalog.js";
import { compareVersions, isDependencyFile, lowerBound, parseDependencyFile, type Dependency } from "../src/deps/parse.js";
import { cisoFacts, cisoMarkdown } from "../src/output/ciso.js";
import { toCbom } from "../src/output/cbom.js";
import { planHtml, planMarkdown } from "../src/output/plan-formats.js";
import { buildPlan } from "../src/plan.js";
import { scan } from "../src/scan.js";
import { scanFiles } from "../src/browser.js";
import { sectorProfile } from "../src/sectors.js";

const FX = new URL("../fixtures/", import.meta.url).pathname;
const NO_OWNER = () => ({ owner: null, source: "none" as const, confidence: "low" as const, evidence: [] });
const short = (ds: Dependency[]) => ds.map((d) => `${d.ecosystem}:${d.name}@${d.version ?? "?"}${d.exact ? "" : "~"}:${d.line}`);
const parse = (path: string, text: string) => short(parseDependencyFile(path, text));
const assess = (files: { path: string; text: string }[]) => assessDependencies(files.flatMap((f) => parseDependencyFile(f.path, f.text)));
const by = (libs: LibraryStatus[], display: string) => libs.find((l) => l.display === display)!;

describe("versions", () => {
  it("compares dotted versions, prefixes and pre-releases", () => {
    const sorted = ["1.10.0", "1.9.9", "v0.38.0", "v0.31.0", "0.1.0-rc.4", "0.1.0", "go1.24", "1.23.4", "10.0", "8.0", "1.79", "1.78.1", "48.0.0", "48"];
    expect([...sorted].sort(compareVersions)).toEqual(["0.1.0-rc.4", "0.1.0", "v0.31.0", "v0.38.0", "1.9.9", "1.10.0", "1.23.4", "go1.24", "1.78.1", "1.79", "8.0", "10.0", "48.0.0", "48"]);
    expect(compareVersions("48", "48.0.0")).toBe(0);
    expect(compareVersions("2.0.0+build.5", "2.0.0")).toBe(0);
    expect(compareVersions("5.0.0-beta.1", "5.0.0-alpha.2")).toBe(1);
  });

  it("finds the lowest version a constraint allows, in every ecosystem's syntax", () => {
    const cases: [string, string | undefined][] = [
      ["^1.2.3", "1.2.3"], ["~1.2", "1.2"], [">=42,<44", "42"], ["<44,>=42", "42"], ["~> 8.3", "8.3"], ["[1.79,)", "1.79"], ["(,2.0]", undefined],
      ["18 || 20", "18"], ["^6.10 || ^7.0", "6.10"], ["1.2.x", "1.2"], ["==4.2.*", "4.2"], ["~=3.4.1", "3.4.1"], ["!=3.0,>=2.8", "2.8"],
      ["*", undefined], ["latest", undefined], ["git+https://example.com/x.git", undefined], ["workspace:*", undefined], ["npm:jose@6", undefined], ["", undefined],
    ];
    for (const [c, want] of cases) expect(lowerBound(c), c).toBe(want);
  });
});

describe("manifests and lockfiles", () => {
  it("npm: package-lock v3 (scoped and nested), v1, package.json with engines, .nvmrc", () => {
    const v3 = JSON.stringify({ lockfileVersion: 3, packages: {
      "": { name: "app", dependencies: { jose: "^6.1.0" } },
      "node_modules/jose": { version: "6.1.3" },
      "node_modules/@noble/post-quantum": { version: "0.5.2" },
      "node_modules/a/node_modules/jose": { version: "5.9.6" },
      "packages/local": { version: "1.0.0", link: true },
    } }, null, 2);
    expect(parse("web/package-lock.json", v3)).toEqual(["npm:jose@6.1.3:10", "npm:@noble/post-quantum@0.5.2:13", "npm:jose@5.9.6:16"]);
    expect(parse("npm-shrinkwrap.json", JSON.stringify({ lockfileVersion: 1, dependencies: { jsonwebtoken: { version: "8.5.1", dependencies: { jws: { version: "3.2.2" } } } } }))).toEqual(["npm:jsonwebtoken@8.5.1:1", "npm:jws@3.2.2:1"]);
    const pkg = `{\n  "engines": { "node": ">=18 <23" },\n  "dependencies": { "jose": "^6.1.0", "local": "file:../local" },\n  "devDependencies": { "@noble/post-quantum": "0.5.2" }\n}`;
    expect(parse("package.json", pkg)).toEqual(["npm:jose@6.1.0~:3", "npm:local@?~:3", "npm:@noble/post-quantum@0.5.2:4", "runtime:node@18~:2"]);
    expect(parse(".nvmrc", "v24.7.0\n")).toEqual(["runtime:node@24.7.0:1"]);
    expect(parse(".node-version", "22\n")).toEqual(["runtime:node@22~:1"]);
  });

  it("npm: yarn.lock v1 and Berry, pnpm-lock v6 and v9", () => {
    expect(parse("yarn.lock", `# yarn lockfile v1\n\n"@noble/post-quantum@^0.5.0", "@noble/post-quantum@^0.5.2":\n  version "0.5.2"\n  resolved "https://registry.yarnpkg.com/x"\n\njose@^5.0.0:\n  version "5.9.6"\n`))
      .toEqual(["npm:@noble/post-quantum@0.5.2:3", "npm:jose@5.9.6:7"]);
    expect(parse("yarn.lock", `__metadata:\n  version: 8\n\n"jose@npm:^6.1.0":\n  version: 6.1.3\n  resolution: "jose@npm:6.1.3"\n`)).toEqual(["npm:jose@6.1.3:4"]);
    expect(parse("pnpm-lock.yaml", `lockfileVersion: '6.0'\n\npackages:\n\n  /jose@5.9.6:\n    resolution: {integrity: sha512-x}\n\n  /@noble/post-quantum@0.2.0:\n    dev: false\n`))
      .toEqual(["npm:jose@5.9.6:5", "npm:@noble/post-quantum@0.2.0:8"]);
    expect(parse("pnpm-lock.yaml", `lockfileVersion: '9.0'\n\nimporters:\n  .:\n    dependencies:\n      jose:\n        specifier: ^6.1.0\n        version: 6.1.3\n\npackages:\n\n  jose@6.1.3:\n    resolution: {integrity: sha512-x}\n\n  '@noble/post-quantum@0.5.2':\n    resolution: {integrity: sha512-y}\n\nsnapshots:\n\n  jose@6.1.3: {}\n`))
      .toEqual(["npm:jose@6.1.3:12", "npm:@noble/post-quantum@0.5.2:15"]);
  });

  it("Python: requirements, poetry.lock, uv.lock, Pipfile.lock and pyproject.toml", () => {
    const req = `# comment\n-r base.txt\nCryptography==46.0.3 --hash=sha256:abc\npy_jwt[crypto]>=2.8,<3  # note\nparamiko\nrequests ; python_version > "3.8"\nhttps://example.com/pkg.whl\ngit+https://example.com/x.git\n`;
    expect(parse("requirements-prod.txt", req)).toEqual(["pypi:cryptography@46.0.3:3", "pypi:py-jwt@2.8~:4", "pypi:paramiko@?~:5", "pypi:requests@?~:6"]);
    const lock = `[[package]]\nname = "cryptography"\nversion = "48.0.1"\ndescription = "x"\n\n[[package]]\nname = "PyCryptodome"\nversion = "4.2.0"\n`;
    expect(parse("poetry.lock", lock)).toEqual(["pypi:cryptography@48.0.1:1", "pypi:pycryptodome@4.2.0:6"]);
    expect(parse("uv.lock", `version = 1\n\n[[package]]\nname = "paramiko"\nversion = "5.1.0"\nsource = { registry = "https://pypi.org/simple" }\n`)).toEqual(["pypi:paramiko@5.1.0:3"]);
    expect(parse("Pipfile.lock", JSON.stringify({ default: { cryptography: { version: "==47.0.0" } }, develop: { PyJWT: { version: "==2.10.1" } } }, null, 2)))
      .toEqual(["pypi:cryptography@47.0.0:3", "pypi:pyjwt@2.10.1:8"]);
    const pyproject = `[project]\nname = "svc"\ndependencies = [\n  "cryptography>=48",\n  "PyJWT==2.10.1",\n]\n\n[project.optional-dependencies]\nssh = ["paramiko>=5.1"]\n\n[tool.poetry.dependencies]\npython = "^3.12"\npycryptodome = "^4.2"\nrequests = { version = "2.32.3", optional = true }\n`;
    expect(parse("pyproject.toml", pyproject)).toEqual(["pypi:cryptography@48~:4", "pypi:pyjwt@2.10.1:5", "pypi:paramiko@5.1~:9", "pypi:pycryptodome@4.2~:13", "pypi:requests@2.32.3:14"]);
  });

  it("Rust: Cargo.lock", () => {
    expect(parse("Cargo.lock", `version = 4\n\n[[package]]\nname = "rustls"\nversion = "0.23.27"\nsource = "registry+https://github.com/rust-lang/crates.io-index"\n\n[[package]]\nname = "ring"\nversion = "0.17.14"\n`))
      .toEqual(["cargo:rustls@0.23.27:3", "cargo:ring@0.17.14:8"]);
  });

  it("Go: go.mod requires, and the toolchain over the go directive", () => {
    const mod = `module example.com/x\n\ngo 1.22 // minimum\n\ntoolchain go1.24.2\n\nrequire golang.org/x/crypto v0.38.0\n\nrequire (\n\tgithub.com/cloudflare/circl v1.6.1 // indirect\n\tgolang.org/x/net v0.40.0\n)\n`;
    expect(parse("go.mod", mod)).toEqual(["runtime:go@1.24.2:5", "go:golang.org/x/crypto@v0.38.0:7", "go:github.com/cloudflare/circl@v1.6.1:10", "go:golang.org/x/net@v0.40.0:11"]);
    expect(parse("go.mod", "module x\n\ngo 1.24\n")).toEqual(["runtime:go@1.24~:3"]);
  });

  it("Java: pom.xml with properties and release, Gradle builds and gradle.lockfile", () => {
    const pom = `<project>\n  <parent><version>9.9.9</version></parent>\n  <version>1.0.0</version>\n  <properties>\n    <bc.version>1.79</bc.version>\n    <java.version>21</java.version>\n  </properties>\n  <dependencies>\n    <dependency>\n      <groupId>org.bouncycastle</groupId>\n      <artifactId>bcprov-jdk18on</artifactId>\n      <version>\${bc.version}</version>\n    </dependency>\n    <dependency>\n      <groupId>com.example</groupId>\n      <artifactId>managed</artifactId>\n    </dependency>\n  </dependencies>\n</project>\n`;
    expect(parse("pom.xml", pom)).toEqual(["maven:org.bouncycastle:bcprov-jdk18on@1.79:11", "maven:com.example:managed@?~:16", "runtime:java@21~:6"]);
    const kts = `plugins { java }\njava { toolchain { languageVersion = JavaLanguageVersion.of(25) } }\ndependencies {\n  implementation("org.bouncycastle:bcprov-jdk18on:1.78.1")\n  // implementation("org.bouncycastle:bcprov-jdk18on:1.70")\n  implementation("com.example:x:\${v}")\n}\n`;
    expect(parse("build.gradle.kts", kts)).toEqual(["runtime:java@25~:2", "maven:org.bouncycastle:bcprov-jdk18on@1.78.1:4"]);
    expect(parse("build.gradle", `sourceCompatibility = JavaVersion.VERSION_17\nimplementation 'org.bouncycastle:bcprov-jdk18on:1.79'\n`)).toEqual(["runtime:java@17~:1", "maven:org.bouncycastle:bcprov-jdk18on@1.79:2"]);
    expect(parse("gradle.lockfile", `# Gradle lock\norg.bouncycastle:bcprov-jdk18on:1.80=compileClasspath,runtimeClasspath\nempty=\n`)).toEqual(["maven:org.bouncycastle:bcprov-jdk18on@1.80:2"]);
  });

  it("Ruby, PHP and .NET", () => {
    expect(parse("Gemfile.lock", `GEM\n  remote: https://rubygems.org/\n  specs:\n    net-ssh (8.3.0)\n    nokogiri (1.18.0-x86_64-linux-gnu)\n      racc (~> 1.4)\n\nDEPENDENCIES\n  net-ssh\n`))
      .toEqual(["gem:net-ssh@8.3.0:4", "gem:nokogiri@1.18.0:5"]);
    expect(parse("Gemfile", `source "https://rubygems.org"\ngem "jwt", "~> 2.9"\ngem 'net-ssh'\n`)).toEqual(["gem:jwt@2.9~:2", "gem:net-ssh@?~:3"]);
    expect(parse("composer.lock", JSON.stringify({ packages: [{ name: "phpseclib/phpseclib", version: "3.0.47" }], "packages-dev": [{ name: "Firebase/PHP-JWT", version: "v6.10.1" }] }, null, 2)))
      .toEqual(["composer:phpseclib/phpseclib@3.0.47:4", "composer:firebase/php-jwt@6.10.1:10"]);
    expect(parse("composer.json", `{"require": {"php": ">=8.2", "firebase/php-jwt": "^6.10"}}`)).toEqual(["composer:firebase/php-jwt@6.10~:1"]);
    const csproj = `<Project Sdk="Microsoft.NET.Sdk">\n  <PropertyGroup>\n    <TargetFrameworks>net10.0;net8.0</TargetFrameworks>\n  </PropertyGroup>\n  <ItemGroup>\n    <PackageReference Include="BouncyCastle.Cryptography" Version="2.5.0" />\n    <PackageReference Include="Other">\n      <Version>[1.0,2.0)</Version>\n    </PackageReference>\n    <PackageReference Include="Central" />\n  </ItemGroup>\n</Project>\n`;
    expect(parse("src/App.csproj", csproj)).toEqual(["nuget:BouncyCastle.Cryptography@2.5.0:6", "nuget:Other@1.0~:7", "nuget:Central@?~:10", "runtime:dotnet@8.0~:3"]);
    expect(parse("Directory.Packages.props", `<Project><ItemGroup><PackageVersion Include="BouncyCastle.Cryptography" Version="2.4.0" /></ItemGroup></Project>`)).toEqual(["nuget:BouncyCastle.Cryptography@2.4.0:1"]);
    expect(parse("packages.lock.json", JSON.stringify({ version: 1, dependencies: { "net8.0": { "BouncyCastle.Cryptography": { type: "Direct", resolved: "2.4.0" }, mylib: { type: "Project" } } } }, null, 2)))
      .toEqual(["nuget:BouncyCastle.Cryptography@2.4.0:5"]);
  });

  it("ignores other files, and never throws on broken ones", () => {
    expect(isDependencyFile("a/b/package-lock.json")).toBe(true);
    expect(isDependencyFile("src/main.go")).toBe(false);
    expect(parseDependencyFile("src/main.go", "package main")).toEqual([]);
    expect(parseDependencyFile("package-lock.json", "{ not json")).toEqual([]);
    expect(parseDependencyFile("composer.lock", "null")).toEqual([]);
    expect(parseDependencyFile("go.mod", null)).toEqual([]);
  });
});

describe("can we migrate yet?", () => {
  it("assigns each state from the catalogue and the version", () => {
    const libs = assess([
      { path: "a/requirements.txt", text: "cryptography==48.0.1\npycryptodome==4.1.0\nPyJWT==2.10.1\nliboqs-python==0.14.0\n" },
      { path: "b/requirements.txt", text: "cryptography>=40\nparamiko\n" },
      { path: "c/Cargo.lock", text: `[[package]]\nname = "openssl"\nversion = "0.10.68"\n` },
    ]);
    const st = Object.fromEntries(libs.map((l) => [l.display, l.state]));
    expect(st).toEqual({
      "cryptography (pyca)": "upgrade", // the oldest version found (>=40 in b/) counts
      PyCryptodome: "partial", "PyJWT": "no-pqc", "liboqs-python": "prototype", "openssl (Rust bindings)": "system", Paramiko: "unknown-version",
    });
    const pc = by(libs, "PyCryptodome");
    expect(pc.available.map((a) => a.cap)).toEqual(["ML-DSA"]);
    expect(missingText(pc)).toBe("ML-KEM from 4.2.0; SLH-DSA from 4.6.0");
    expect(pc.upgradeTo).toBe("4.6.0");
    const c = by(libs, "cryptography (pyca)");
    expect(c.versions).toEqual(["40", "48.0.1"]);
    expect(c.exact).toBe(false);
    expect(c.notes.join(" ")).toMatch(/Lowest version allowed by ">=40"/);
    expect(by(libs, "PyJWT").alternative).toBeTruthy();
    expect(by(libs, "PyJWT").upgradeTo).toBeUndefined();
    expect(by(libs, "Paramiko").notes.join(" ")).toMatch(/No version could be read/);
    // Most urgent first.
    expect(libs.map((l) => l.state)).toEqual(["no-pqc", "upgrade", "prototype", "partial", "unknown-version", "system"]);
  });

  it("prefers a lockfile over its manifest in the same folder", () => {
    const libs = assess([{ path: "web/package.json", text: `{"dependencies":{"jose":"^5.0.0"}}` }, { path: "web/package-lock.json", text: JSON.stringify({ packages: { "node_modules/jose": { version: "6.1.3" } } }) }]);
    expect(by(libs, "jose")).toMatchObject({ version: "6.1.3", exact: true, state: "ready", locations: [{ file: "web/package-lock.json" }] });
  });

  it("checks a package another one depends on for its post-quantum support", () => {
    const libs = assess([{ path: "requirements.txt", text: "paramiko==5.1.0\ncryptography==46.0.3\n" }]);
    expect(by(libs, "Paramiko").state).toBe("partial");
    expect(by(libs, "Paramiko").notes.join(" ")).toMatch(/cryptography 46\.0\.3; Paramiko's post-quantum support needs 48\.0\.0/);
    expect(by(assess([{ path: "requirements.txt", text: "paramiko==5.1.0\ncryptography==48.0.0\n" }]), "Paramiko").state).toBe("ready");
  });

  it("runtimes: says where the version came from and that the one you run may be newer", () => {
    const libs = assess([{ path: "go.mod", text: "module x\n\ngo 1.24\n" }, { path: "app/pom.xml", text: "<project><properties><maven.compiler.release>17</maven.compiler.release></properties></project>" }]);
    const go = by(libs, "Go");
    expect(go).toMatchObject({ state: "partial", kind: "runtime", exact: false });
    expect(missingText(go)).toBe("ML-DSA from 1.27");
    expect(go.notes.join(" ")).toMatch(/go directive in go\.mod .* may be newer/);
    expect(missingText(by(libs, "Java (JDK)"))).toBe("ML-KEM, ML-DSA from 24; hybrid TLS from 27");
  });

  it("answers in one sentence", () => {
    expect(readinessSummary([]).answer).toMatch(/No known crypto libraries/);
    const mixed = assess([{ path: "requirements.txt", text: "cryptography==46.0.3\nPyJWT==2.10.1\npycryptodome==4.7.0\n" }]);
    expect(readinessSummary(mixed).answer).toBe("Not yet everywhere. Of 3 crypto libraries and runtimes found, 1 needs an upgrade and 1 has no post-quantum support yet. 1 can already do post-quantum cryptography.");
    const good = assess([{ path: "requirements.txt", text: "cryptography==48.0.0\nparamiko\n" }]);
    expect(readinessSummary(good).answer).toBe("Yes, as far as the versions show: 1 of 2 crypto libraries and runtimes can already do post-quantum cryptography; check the other 1.");
    expect(readinessSummary(assess([{ path: "Cargo.lock", text: `[[package]]\nname = "ring"\nversion = "0.17.8"\n` }])).answer).toMatch(/None can do post-quantum cryptography/);
  });

  it("package URLs follow the purl spec", () => {
    const l = (ecosystem: LibraryStatus["ecosystem"], name: string, version = "1.0.0", exact = true) => purlOf({ ecosystem, name, version, exact });
    expect(l("npm", "@noble/post-quantum", "0.5.2")).toBe("pkg:npm/%40noble/post-quantum@0.5.2");
    expect(l("pypi", "PyCryptodome_X")).toBe("pkg:pypi/pycryptodome-x@1.0.0");
    expect(l("maven", "org.bouncycastle:bcprov-jdk18on", "1.79")).toBe("pkg:maven/org.bouncycastle/bcprov-jdk18on@1.79");
    expect(l("go", "golang.org/x/crypto", "v0.38.0")).toBe("pkg:golang/golang.org/x/crypto@v0.38.0");
    expect(l("nuget", "BouncyCastle.Cryptography", "2.5.0", false)).toBe("pkg:nuget/BouncyCastle.Cryptography");
    expect(l("runtime", "node")).toBeUndefined();
  });
});

describe("catalogue", () => {
  it("every entry is sourced, dated and parseable, with no duplicate names", () => {
    const seen = new Set<string>();
    for (const e of LIBRARIES) {
      expect(e.source, e.display).toMatch(/^https:\/\//);
      expect(e.checked, e.display).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(e.latestChecked, e.display).toBeTruthy();
      for (const c of e.caps) expect(c.since, `${e.display} ${c.cap}`).toMatch(/^v?\d/);
      // A library is either sourced to a capability, or explicitly says what to use instead.
      expect(e.caps.length > 0 || !!e.alternative || !!e.system, e.display).toBe(true);
      for (const n of e.names) { const k = `${e.ecosystem}:${n.toLowerCase()}`; expect(seen.has(k), k).toBe(false); seen.add(k); }
    }
    expect(libraryEntry("pypi", "PYCRYPTODOMEX")?.display).toBe("PyCryptodome");
    expect(libraryEntry("npm", "express")).toBeUndefined();
  });

  it("records the facts we checked at the source (2026-12-11)", () => {
    const since = (eco: Parameters<typeof libraryEntry>[0], name: string) => Object.fromEntries(libraryEntry(eco, name)!.caps.map((c) => [c.cap, c.since]));
    expect(since("runtime", "go")).toEqual({ "hybrid TLS": "1.24", "ML-KEM": "1.24", "ML-DSA": "1.27" });
    expect(since("runtime", "node")).toEqual({ "hybrid TLS": "24.5.0", "ML-KEM": "24.7.0", "ML-DSA": "24.7.0" });
    expect(since("runtime", "java")).toEqual({ "ML-KEM": "24", "ML-DSA": "24", "hybrid TLS": "27" });
    expect(since("pypi", "cryptography")).toEqual({ "ML-KEM": "48.0.0", "ML-DSA": "48.0.0" });
    expect(since("npm", "jose")).toEqual({ "ML-DSA": "6.1.0" });
    expect(since("maven", "org.bouncycastle:bcprov-jdk18on")).toEqual({ "ML-KEM": "1.79", "ML-DSA": "1.79" });
    expect(since("cargo", "rustls")).toEqual({ "hybrid TLS": "0.23.27" });
  });
});

describe("in the scan, plan and reports", () => {
  const r = scan(join(FX, "acme-bank"), { now: new Date("2026-12-10T12:00:00Z") });
  const plan = buildPlan({ result: r, sector: sectorProfile("bank"), owners: NO_OWNER, now: new Date("2026-12-10T12:00:00Z") });

  it("reads the demo bank's manifests and lockfiles", () => {
    const st = Object.fromEntries((plan.libraries ?? []).map((l) => [l.display, `${l.version}:${l.state}`]));
    expect(st).toEqual({
      jsonwebtoken: "9.0.2:no-pqc", PyJWT: "2.10.1:no-pqc",
      "Bouncy Castle (bcprov-jdk18on)": "1.78.1:upgrade", "BouncyCastle.Cryptography": "2.4.0:upgrade", "cryptography (pyca)": "46.0.3:upgrade",
      "golang.org/x/crypto (ssh)": "v0.31.0:upgrade", jose: "5.9.6:upgrade", Paramiko: "3.4:upgrade",
      ".NET": "8.0:upgrade", Go: "1.23.4:upgrade", "Java (JDK)": "17:upgrade", "Node.js": "20:upgrade", CIRCL: "v1.6.1:ready",
    });
    expect(plan.summary.readiness?.libraries).toBe(13);
    // Dependencies are not findings.
    expect(r.findings.some((f) => /package(-lock)?\.json|requirements\.txt|go\.mod|pom\.xml|\.csproj$/.test(f.file))).toBe(false);
  });

  it("the browser scan reads the same files", () => {
    const br = scanFiles([{ path: "app/requirements.txt", text: "cryptography==46.0.3\n" }, { path: "app/main.py", text: "print(1)\n" }]);
    expect(br.dependencies).toEqual([{ ecosystem: "pypi", name: "cryptography", version: "46.0.3", exact: true, constraint: "==46.0.3", file: "app/requirements.txt", line: 1 }]);
  });

  it("Markdown, HTML and the CISO summary answer 'can we migrate yet?'", () => {
    const md = planMarkdown(plan);
    expect(md).toContain("## Can we migrate yet? Crypto libraries and runtimes (13)");
    expect(md).toContain("| Go | 1.23.4 | Upgrade needed | — | hybrid TLS, ML-KEM from 1.24; ML-DSA from 1.27 | gateway/go.mod:5 |");
    expect(md).toContain("Instead: jose 6.1.0 or later signs and verifies ML-DSA JWTs");
    const html = planHtml(plan);
    expect(html).toContain("Can we migrate yet?");
    expect(html).toContain('href="https://www.npmjs.com/package/jsonwebtoken"');
    const f = cisoFacts(plan);
    expect(f.readiness?.answer).toBe(plan.summary.readiness?.answer);
    expect(f.next90.join(" ")).toMatch(/Upgrade 10 crypto libraries and runtimes .*choose replacements for 2 with none \(jsonwebtoken, PyJWT\)/);
    expect(cisoMarkdown(plan)).toContain("## Can we migrate yet?");
    // No lockfiles, no section.
    const none = buildPlan({ result: { ...r, dependencies: [] }, sector: sectorProfile("bank"), owners: NO_OWNER });
    expect(planMarkdown(none)).not.toContain("Can we migrate yet?");
    expect(cisoFacts(none).readiness).toBeUndefined();
  });

  it("the CBOM lists crypto libraries with purls and runtimes as platforms", () => {
    const bom = toCbom(r, { serial: "00000000-0000-4000-8000-000000000001" });
    const lib = bom.components.find((c: any) => c.purl === "pkg:pypi/cryptography@46.0.3")!;
    expect(lib).toMatchObject({ type: "library", name: "cryptography", version: "46.0.3", evidence: { occurrences: [{ location: "services/payments/requirements.txt", line: 2 }] } });
    expect(lib.properties).toContainEqual({ name: "qsafe:pqcUpgradeTo", value: "48.0.0" });
    expect(bom.components.find((c: any) => c.purl?.startsWith("pkg:maven/"))).toMatchObject({ group: "org.bouncycastle", name: "bcprov-jdk18on" });
    expect(bom.components.find((c: any) => c.name === "Node.js")).toMatchObject({ type: "platform", version: ">=20" });
    expect(bom.components.some((c: any) => c.name === "express")).toBe(false);
  });
});
