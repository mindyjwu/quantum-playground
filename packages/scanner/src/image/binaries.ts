// Facts read from compiled files: the OpenSSL version a library or binary carries, and a Go binary's build info.

/** "OpenSSL 3.0.13 30 Jan 2024" -> "3.0.13". Looks for the version banner OpenSSL compiles into libcrypto. */
const OPENSSL_BANNER = /OpenSSL (\d+\.\d+\.\d+[a-z]?)(?:-[\w.]+)? {1,2}\d{1,2} [A-Z][a-z]{2} \d{4}/;
export function opensslVersion(bin: Buffer): string | undefined {
  // The banner is ASCII; searching a latin1 view keeps byte offsets and never throws on binary data.
  let i = bin.indexOf("OpenSSL ");
  while (i >= 0) {
    const m = bin.subarray(i, i + 64).toString("latin1").match(OPENSSL_BANNER);
    if (m && m.index === 0) return m[1];
    i = bin.indexOf("OpenSSL ", i + 8);
  }
  return undefined;
}

export const isElf = (b: Buffer) => b.length > 4 && b[0] === 0x7f && b[1] === 0x45 && b[2] === 0x4c && b[3] === 0x46;

export interface GoBuildInfo { goVersion: string; main?: string; deps: { path: string; version: string }[] }

function varint(b: Buffer, off: number): [number, number] | undefined {
  let n = 0, shift = 0;
  for (let i = off; i < Math.min(b.length, off + 10); i++) {
    n += (b[i] & 0x7f) * 2 ** shift;
    if (!(b[i] & 0x80)) return [n, i + 1];
    shift += 7;
  }
  return undefined;
}

/**
 * Go embeds its version and module list in every binary built with modules (Go 1.18 and later write them inline after
 * the "\xff Go buildinf:" header). Returns undefined for other files and for older Go binaries, whose build info is
 * reached through pointers we don't follow.
 */
export function goBuildInfo(bin: Buffer): GoBuildInfo | undefined {
  const at = bin.indexOf("\xff Go buildinf:", 0, "latin1");
  if (at < 0 || at + 32 > bin.length) return undefined;
  if (!(bin[at + 15] & 0x2)) return undefined; // not inline: Go before 1.18
  const v = varint(bin, at + 32);
  if (!v || v[0] > 64) return undefined;
  const goVersion = bin.subarray(v[1], v[1] + v[0]).toString("utf8");
  if (!/^go1\.\d+/.test(goVersion)) return undefined;
  const m = varint(bin, v[1] + v[0]);
  const deps: GoBuildInfo["deps"] = [];
  let main: string | undefined;
  if (m && m[0] > 32 && m[0] < 4 * 1024 * 1024) {
    const text = bin.subarray(m[1] + 16, m[1] + m[0] - 16).toString("utf8");
    for (const l of text.split("\n")) {
      const p = l.split("\t");
      if (p[0] === "path") main = p[1];
      else if (p[0] === "dep" && p[1] && p[2]) deps.push({ path: p[1], version: p[2] });
      else if (p[0] === "=>" && deps.length && p[2] && /^v\d/.test(p[2])) deps[deps.length - 1] = { path: p[1], version: p[2] };
    }
  }
  return { goVersion: goVersion.replace(/^go/, "").replace(/[^\d.].*$/, ""), ...(main ? { main } : {}), deps };
}
