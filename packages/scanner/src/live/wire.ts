// Just enough of the TLS and SSH wire formats to ask a server what it supports, without completing a handshake.
// TLS: send one ClientHello, read the ServerHello (sent in the clear, even in TLS 1.3), close. RFC 8446 and RFC 5246.
// SSH: exchange version strings, read the server's KEXINIT (also in the clear), close. RFC 4253.
// No keys are agreed, nothing is authenticated, and nothing but these hellos is sent.
import { generateKeyPairSync, randomBytes } from "node:crypto";

// ---------- names ----------
export const TLS_VERSIONS: Record<number, string> = { 0x0300: "SSLv3", 0x0301: "TLSv1.0", 0x0302: "TLSv1.1", 0x0303: "TLSv1.2", 0x0304: "TLSv1.3" };

/** TLS NamedGroup code points (IANA registry). */
export const GROUPS: Record<number, string> = {
  0x0017: "secp256r1", 0x0018: "secp384r1", 0x0019: "secp521r1", 0x001d: "x25519", 0x001e: "x448",
  0x0100: "ffdhe2048", 0x0101: "ffdhe3072", 0x0102: "ffdhe4096",
  0x0200: "MLKEM512", 0x0201: "MLKEM768", 0x0202: "MLKEM1024",
  0x11eb: "SecP256r1MLKEM768", 0x11ec: "X25519MLKEM768", 0x11ed: "SecP384r1MLKEM1024", 0x6399: "X25519Kyber768Draft00",
};
export const isPqGroup = (name: string) => /MLKEM|Kyber/i.test(name);

export const CIPHER_SUITES: Record<number, string> = {
  0x1301: "TLS_AES_128_GCM_SHA256", 0x1302: "TLS_AES_256_GCM_SHA384", 0x1303: "TLS_CHACHA20_POLY1305_SHA256",
  0xc02b: "ECDHE-ECDSA-AES128-GCM-SHA256", 0xc02f: "ECDHE-RSA-AES128-GCM-SHA256", 0xc02c: "ECDHE-ECDSA-AES256-GCM-SHA384", 0xc030: "ECDHE-RSA-AES256-GCM-SHA384",
  0xcca9: "ECDHE-ECDSA-CHACHA20-POLY1305", 0xcca8: "ECDHE-RSA-CHACHA20-POLY1305",
  0xc009: "ECDHE-ECDSA-AES128-SHA", 0xc013: "ECDHE-RSA-AES128-SHA", 0xc00a: "ECDHE-ECDSA-AES256-SHA", 0xc014: "ECDHE-RSA-AES256-SHA",
  0x009e: "DHE-RSA-AES128-GCM-SHA256", 0x009f: "DHE-RSA-AES256-GCM-SHA384", 0x0033: "DHE-RSA-AES128-SHA", 0x0039: "DHE-RSA-AES256-SHA",
  0x009c: "AES128-GCM-SHA256", 0x009d: "AES256-GCM-SHA384", 0x002f: "AES128-SHA", 0x0035: "AES256-SHA",
  0xc012: "ECDHE-RSA-DES-CBC3-SHA", 0x000a: "DES-CBC3-SHA", 0x0005: "RC4-SHA", 0x0004: "RC4-MD5",
};
const TLS13_SUITES = [0x1301, 0x1302, 0x1303];
/** Offered in the TLS 1.2-and-older hellos: modern suites first, then the legacy ones we want to detect. */
const LEGACY_SUITES = [0xc02b, 0xc02f, 0xc02c, 0xc030, 0xcca9, 0xcca8, 0xc009, 0xc013, 0xc00a, 0xc014, 0x009e, 0x009f, 0x0033, 0x0039, 0x009c, 0x009d, 0x002f, 0x0035, 0xc012, 0x000a, 0x0005, 0x0004];
/** Groups offered in the TLS 1.3 hello, most preferred first, like a current browser. */
const TLS13_GROUPS = [0x11ec, 0x001d, 0x0017, 0x0018, 0x0019, 0x0100, 0x0101];
const LEGACY_GROUPS = [0x001d, 0x0017, 0x0018, 0x0019];
const SIG_ALGS = [
  0x0403, 0x0503, 0x0603, 0x0807, 0x0808, 0x0804, 0x0805, 0x0806, 0x0809, 0x080a, 0x080b, 0x0401, 0x0501, 0x0601,
  0x0904, 0x0905, 0x0906, // ML-DSA-44/65/87 (draft-ietf-tls-mldsa), so servers with ML-DSA certificates can answer
  0x0201, 0x0203, // SHA-1 based, still accepted by old servers
];

// ---------- byte helpers ----------
const u8 = (n: number) => Buffer.from([n & 0xff]);
const u16 = (n: number) => Buffer.from([(n >> 8) & 0xff, n & 0xff]);
const u24 = (n: number) => Buffer.from([(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff]);
const vec16 = (b: Buffer) => Buffer.concat([u16(b.length), b]);
const vec8 = (b: Buffer) => Buffer.concat([u8(b.length), b]);
const list16 = (xs: number[]) => Buffer.concat(xs.map(u16));
const ext = (type: number, body: Buffer) => Buffer.concat([u16(type), vec16(body)]);

/** Hosts by name get SNI; IP addresses must not (RFC 6066). */
export const isIp = (host: string) => /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":");

export interface HelloOptions {
  host: string;
  /** "tls13": offer TLS 1.3 (and 1.2) with X25519MLKEM768 first. Otherwise the highest version offered, without supported_versions. */
  mode: "tls13" | "TLSv1.2" | "TLSv1.1" | "TLSv1.0";
}

/**
 * The key share for X25519MLKEM768 is an ML-KEM-768 encapsulation key followed by an X25519 public key
 * (draft-ietf-tls-ecdhe-mlkem). We never decapsulate, so the ML-KEM part is a well-formed key with all-zero
 * coefficients (it passes the FIPS 203 modulus check) and a random seed. The handshake is abandoned after the ServerHello.
 */
function hybridShare(x25519: Buffer): Buffer {
  return Buffer.concat([Buffer.alloc(1152), randomBytes(32), x25519]);
}

export function clientHello(o: HelloOptions): Buffer {
  const x = generateKeyPairSync("x25519").publicKey.export({ format: "der", type: "spki" }).subarray(-32);
  const tls13 = o.mode === "tls13";
  const LEGACY: Record<HelloOptions["mode"], number> = { tls13: 0x0303, "TLSv1.2": 0x0303, "TLSv1.1": 0x0302, "TLSv1.0": 0x0301 };
  const legacyVersion = LEGACY[o.mode];
  const exts: Buffer[] = [];
  if (!isIp(o.host)) {
    const name = Buffer.from(o.host, "ascii");
    exts.push(ext(0x0000, vec16(Buffer.concat([u8(0), vec16(name)]))));
  }
  exts.push(ext(0x000a, vec16(list16(tls13 ? TLS13_GROUPS : LEGACY_GROUPS))));
  exts.push(ext(0x000b, vec8(u8(0))));
  exts.push(ext(0x000d, vec16(list16(SIG_ALGS))));
  exts.push(ext(0x0017, Buffer.alloc(0)));
  exts.push(ext(0xff01, vec8(Buffer.alloc(0))));
  if (tls13) {
    exts.push(ext(0x002b, vec8(list16([0x0304, 0x0303]))));
    exts.push(ext(0x002d, vec8(u8(1))));
    exts.push(ext(0x0033, vec16(Buffer.concat([u16(0x11ec), vec16(hybridShare(x)), u16(0x001d), vec16(x)]))));
  }
  const body = Buffer.concat([
    u16(legacyVersion), randomBytes(32), vec8(tls13 ? randomBytes(32) : Buffer.alloc(0)),
    vec16(list16(tls13 ? [...TLS13_SUITES, ...LEGACY_SUITES] : LEGACY_SUITES)), vec8(u8(0)), vec16(Buffer.concat(exts)),
  ]);
  const hs = Buffer.concat([u8(1), u24(body.length), body]);
  return Buffer.concat([u8(0x16), u16(0x0301), vec16(hs)]);
}

const HRR_RANDOM = Buffer.from("cf21ad74e59a6111be1d8c021e65b891c2a211167abb8c5e079e09e2c8a8339c", "hex");

export const ALERTS: Record<number, string> = {
  10: "unexpected_message", 20: "bad_record_mac", 40: "handshake_failure", 42: "bad_certificate", 47: "illegal_parameter", 50: "decode_error",
  51: "decrypt_error", 70: "protocol_version", 71: "insufficient_security", 80: "internal_error", 86: "inappropriate_fallback", 109: "missing_extension",
  110: "unsupported_extension", 112: "unrecognized_name", 120: "no_application_protocol",
};

export type ServerReply =
  | { kind: "hello"; version: string; cipher: string; group?: string; helloRetry: boolean }
  | { kind: "alert"; alert: string }
  | { kind: "incomplete" }
  | { kind: "not-tls" };

/** Read the server's first handshake message (or alert) from the bytes received so far. */
export function parseServerReply(data: Buffer): ServerReply {
  let off = 0;
  const hs: Buffer[] = [];
  while (off + 5 <= data.length) {
    const type = data[off], len = data.readUInt16BE(off + 3);
    if (![0x14, 0x15, 0x16, 0x17].includes(type) || data[off + 1] !== 3) return { kind: "not-tls" };
    if (off + 5 + len > data.length) break;
    const frag = data.subarray(off + 5, off + 5 + len);
    off += 5 + len;
    if (type === 0x15 && frag.length >= 2) return { kind: "alert", alert: ALERTS[frag[1]] ?? `alert ${frag[1]}` };
    if (type !== 0x16) continue;
    hs.push(frag);
    const all = Buffer.concat(hs);
    if (all.length < 4) continue;
    const mlen = (all[1] << 16) | (all[2] << 8) | all[3];
    if (all.length < 4 + mlen) continue;
    if (all[0] !== 2) return { kind: "not-tls" };
    return parseServerHello(all.subarray(4, 4 + mlen));
  }
  if (data.length >= 1 && ![0x14, 0x15, 0x16, 0x17].includes(data[0])) return { kind: "not-tls" };
  return { kind: "incomplete" };
}

function parseServerHello(b: Buffer): ServerReply {
  let p = 0;
  const legacy = b.readUInt16BE(p); p += 2;
  const random = b.subarray(p, p + 32); p += 32;
  const sid = b[p]; p += 1 + sid;
  const suite = b.readUInt16BE(p); p += 2;
  p += 1; // compression
  let version = legacy, group: number | undefined;
  const helloRetry = random.equals(HRR_RANDOM);
  if (p + 2 <= b.length) {
    const end = p + 2 + b.readUInt16BE(p);
    p += 2;
    while (p + 4 <= end) {
      const t = b.readUInt16BE(p), l = b.readUInt16BE(p + 2), v = b.subarray(p + 4, p + 4 + l);
      if (t === 0x002b && l >= 2) version = v.readUInt16BE(0);
      if (t === 0x0033 && l >= 2) group = v.readUInt16BE(0);
      p += 4 + l;
    }
  }
  const hex = (n: number) => `0x${n.toString(16).padStart(4, "0")}`;
  return {
    kind: "hello", version: TLS_VERSIONS[version] ?? hex(version), cipher: CIPHER_SUITES[suite] ?? hex(suite),
    ...(group !== undefined ? { group: GROUPS[group] ?? hex(group) } : {}), helloRetry,
  };
}

// ---------- SSH ----------
export interface SshKexInit { banner: string; kex: string[]; hostKey: string[]; ciphers: string[]; macs: string[] }

export const SSH_CLIENT_ID = "SSH-2.0-QSafe_probe";
const SSH_NAME = /^[A-Za-z0-9@._+-]{1,64}$/;

/** Parse the server's identification line and its KEXINIT from the bytes received so far. */
export function parseSshReply(data: Buffer): { kind: "kexinit"; kexinit: SshKexInit } | { kind: "incomplete" } | { kind: "not-ssh"; detail: string } {
  // RFC 4253 §4.2: the server may send other lines before the version line.
  let off = 0, banner: string | undefined;
  while (banner === undefined) {
    const nl = data.indexOf(0x0a, off);
    if (nl < 0) return data.length - off > 8192 ? { kind: "not-ssh", detail: "no version line" } : { kind: "incomplete" };
    const line = data.subarray(off, nl).toString("latin1").replace(/\r$/, "");
    off = nl + 1;
    if (line.startsWith("SSH-")) banner = line;
    else if (off > 8192) return { kind: "not-ssh", detail: "no version line" };
  }
  if (!/^SSH-(2\.0|1\.99)-/.test(banner)) return { kind: "not-ssh", detail: `unsupported protocol (${banner.slice(0, 40)})` };
  if (data.length < off + 5) return { kind: "incomplete" };
  const plen = data.readUInt32BE(off);
  if (plen > 35000 || plen < 5) return { kind: "not-ssh", detail: "bad packet length" };
  if (data.length < off + 4 + plen) return { kind: "incomplete" };
  const pad = data[off + 4];
  const payload = data.subarray(off + 5, off + 4 + plen - pad);
  if (payload[0] !== 20) return { kind: "not-ssh", detail: "first packet is not KEXINIT" };
  let p = 17; // message type + 16-byte cookie
  const lists: string[][] = [];
  for (let i = 0; i < 10; i++) {
    if (p + 4 > payload.length) return { kind: "not-ssh", detail: "truncated KEXINIT" };
    const l = payload.readUInt32BE(p);
    if (p + 4 + l > payload.length) return { kind: "not-ssh", detail: "truncated KEXINIT" };
    // RFC 4251 §6: names are printable US-ASCII, at most 64 characters. Anything else is dropped, so remote text stays inert.
    lists.push(payload.subarray(p + 4, p + 4 + l).toString("latin1").split(",").filter((n) => SSH_NAME.test(n)).slice(0, 64));
    p += 4 + l;
  }
  // kex, host key, ciphers c2s, ciphers s2c, macs c2s, macs s2c, compression c2s, s2c, languages c2s, s2c
  return { kind: "kexinit", kexinit: { banner: banner.slice(0, 255), kex: lists[0], hostKey: lists[1], ciphers: [...new Set([...lists[2], ...lists[3]])], macs: [...new Set([...lists[4], ...lists[5]])] } };
}
