// A small, read-only tar reader for container images. It never touches the disk: entries are views into the buffer.
// Handles ustar, GNU long names ('L'/'K') and pax headers ('x'); global pax headers ('g') are ignored.

export type TarType = "file" | "dir" | "symlink" | "hardlink" | "other";
export interface TarEntry { name: string; type: TarType; size: number; mode: number; linkname: string; data: Buffer }

const str = (b: Buffer) => { const z = b.indexOf(0); return (z < 0 ? b : b.subarray(0, z)).toString("utf8"); };
function num(b: Buffer): number {
  if (b[0] & 0x80) { // GNU base-256
    let n = b[0] & 0x7f;
    for (let i = 1; i < b.length; i++) n = n * 256 + b[i];
    return n;
  }
  const s = str(b).trim();
  return s ? parseInt(s, 8) : 0;
}
const zero = (b: Buffer) => { for (const x of b) if (x) return false; return true; };

function pax(data: Buffer): Record<string, string> {
  const out: Record<string, string> = {};
  let i = 0;
  while (i < data.length) {
    const sp = data.indexOf(0x20, i);
    if (sp < 0) break;
    const len = parseInt(data.subarray(i, sp).toString("ascii"), 10);
    if (!(len > 0) || i + len > data.length) break;
    const rec = data.subarray(sp + 1, i + len - 1).toString("utf8");
    const eq = rec.indexOf("=");
    if (eq > 0) out[rec.slice(0, eq)] = rec.slice(eq + 1);
    i += len;
  }
  return out;
}

/** Normalised entry path: no leading "./" or "/", no trailing "/". Null for anything that would climb out ("..") or is empty. */
export function cleanPath(name: string): string | null {
  const parts: string[] = [];
  for (const p of name.replace(/\\/g, "/").split("/")) {
    if (p === "" || p === ".") continue;
    if (p === "..") return null;
    parts.push(p);
  }
  return parts.length ? parts.join("/") : null;
}

/** Every entry in a tar buffer. Throws on a truncated or corrupt archive. */
export function* readTar(buf: Buffer): Generator<TarEntry> {
  let off = 0;
  let longName: string | undefined, longLink: string | undefined, ext: Record<string, string> = {};
  while (off + 512 <= buf.length) {
    const h = buf.subarray(off, off + 512);
    if (zero(h)) return;
    const sum = num(h.subarray(148, 156));
    let calc = 0;
    for (let i = 0; i < 512; i++) calc += i >= 148 && i < 156 ? 32 : h[i];
    if (sum !== calc) throw new Error(`corrupt tar header at byte ${off}`);
    const flag = String.fromCharCode(h[156] || 48);
    let size = num(h.subarray(124, 136));
    if (ext.size) size = Number(ext.size);
    const start = off + 512;
    if (start + size > buf.length) throw new Error("truncated tar archive");
    const data = buf.subarray(start, start + size);
    off = start + Math.ceil(size / 512) * 512;
    if (flag === "L") { longName = str(data); continue; }
    if (flag === "K") { longLink = str(data); continue; }
    if (flag === "x") { ext = pax(data); continue; }
    if (flag === "g") continue;
    const magic = h.subarray(257, 263).toString("ascii");
    const prefix = magic.startsWith("ustar") ? str(h.subarray(345, 500)) : "";
    const name = ext.path ?? longName ?? (prefix ? `${prefix}/${str(h.subarray(0, 100))}` : str(h.subarray(0, 100)));
    const linkname = ext.linkpath ?? longLink ?? str(h.subarray(157, 257));
    longName = longLink = undefined;
    ext = {};
    const type: TarType = flag === "0" || flag === "7" ? "file" : flag === "5" ? "dir" : flag === "2" ? "symlink" : flag === "1" ? "hardlink" : "other";
    yield { name, type, size, mode: num(h.subarray(100, 108)), linkname, data };
  }
}

export const isTar = (buf: Buffer) => buf.length >= 512 && buf.subarray(257, 262).toString("ascii") === "ustar";
