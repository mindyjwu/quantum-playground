// Live checks of servers the user lists: what TLS and SSH actually negotiate, as opposed to what config files say.
// Only hosts named explicitly are contacted: no ranges, no port scans, no discovery. Each TLS target gets five short
// connections (one hello per TLS version, plus one full handshake to read the certificate); each SSH target gets one.
// Connections are direct. An intercepting proxy would answer for the server, so results through one would be wrong.
import { connect as netConnect, type Socket } from "node:net";
import { connect as tlsConnect } from "node:tls";
import { clientHello, isIp, parseServerReply, parseSshReply, SSH_CLIENT_ID, type HelloOptions, type ServerReply, type SshKexInit } from "./wire.ts";

export type TargetKind = "tls" | "ssh";
export interface Target { kind: TargetKind; host: string; port: number; /** As written, for messages. */ raw: string; owner?: string }

const HOST = /^(?=.{1,253}$)(?!-)[A-Za-z0-9-]{1,63}(?<!-)(\.(?!-)[A-Za-z0-9-]{1,63}(?<!-))*\.?$/;
const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
export const MAX_TARGETS = 256;

/**
 * Parse one target: host, host:port, [v6]:port, tls://host:port, ssh://host[:port], https://host/… .
 * Port 22 (or ssh://) means SSH; anything else is TLS, default port 443. Ranges, wildcards and CIDR blocks are refused.
 */
export function parseTarget(input: string, owner?: string): Target | { error: string } {
  const raw = input.trim();
  let s = raw, kind: TargetKind | undefined, defPort = 443;
  const scheme = s.match(/^([a-z][a-z0-9+.-]*):\/\//i)?.[1]?.toLowerCase();
  if (scheme) {
    if (scheme === "ssh") { kind = "ssh"; defPort = 22; }
    else if (["tls", "https", "ldaps", "imaps", "smtps", "wss"].includes(scheme)) kind = "tls";
    else return { error: `${raw}: unsupported scheme ${scheme}:// (use tls:// or ssh://)` };
    s = s.slice(scheme.length + 3).replace(/[/?#].*$/, "");
    if (scheme === "ldaps") defPort = 636; else if (scheme === "imaps") defPort = 993; else if (scheme === "smtps") defPort = 465;
  }
  if (/[*,\s]/.test(s) || /\/\d+$/.test(s) || /^[\d.]+-[\d.]+$/.test(s.replace(/:\d+$/, ""))) return { error: `${raw}: ranges, wildcards and lists are not probed; list each host` };
  let host: string, port: number | undefined;
  const v6 = s.match(/^\[([0-9a-f:.]+)\](?::(\d+))?$/i);
  if (v6) { host = v6[1]; port = v6[2] ? Number(v6[2]) : undefined; }
  else {
    const m = s.match(/^([^:]+)(?::(\d+))?$/);
    if (!m) return { error: `${raw}: not a host or host:port` };
    host = m[1]; port = m[2] ? Number(m[2]) : undefined;
  }
  if (!v6 && !HOST.test(host) && !IPV4.test(host)) return { error: `${raw}: not a valid host name` };
  if (port !== undefined && (!Number.isInteger(port) || port < 1 || port > 65535)) return { error: `${raw}: port must be 1 to 65535` };
  port ??= defPort;
  kind ??= port === 22 ? "ssh" : "tls";
  return { kind, host: host.replace(/\.$/, "").toLowerCase(), port, raw, ...(owner ? { owner } : {}) };
}

/** A targets file: one target per line, optionally followed by an owner; # starts a comment. */
export function parseTargetsFile(text: string): { targets: Target[]; errors: string[] } {
  const targets: Target[] = [], errors: string[] = [];
  text.split(/\r?\n/).forEach((line, i) => {
    const l = line.replace(/#.*$/, "").trim();
    if (!l) return;
    const [t, ...rest] = l.split(/\s+/);
    const r = parseTarget(t, rest.join(" ") || undefined);
    if ("error" in r) errors.push(`line ${i + 1}: ${r.error}`); else targets.push(r);
  });
  return { targets, errors };
}

export const targetUri = (t: Pick<Target, "kind" | "host" | "port">) => `${t.kind}://${t.host.includes(":") ? `[${t.host}]` : t.host}:${t.port}`;

export interface ProbeOptions { timeoutMs?: number }

/** Open a TCP connection, send `hello`, and collect bytes until `done` says enough, the server closes, or time runs out. */
function exchange(host: string, port: number, hello: Buffer | null, done: (data: Buffer, sock: Socket) => boolean, timeoutMs: number): Promise<{ data: Buffer; error?: string }> {
  return new Promise((resolve) => {
    let data = Buffer.alloc(0), settled = false;
    const sock = netConnect({ host, port });
    const finish = (error?: string) => { if (settled) return; settled = true; clearTimeout(timer); sock.destroy(); resolve({ data, ...(error ? { error } : {}) }); };
    const timer = setTimeout(() => finish(data.length ? undefined : "timed out"), timeoutMs);
    sock.on("connect", () => { if (hello) sock.write(hello); });
    sock.on("data", (d: Buffer) => { data = Buffer.concat([data, d]); if (data.length > 256 * 1024 || done(data, sock)) finish(); });
    sock.on("end", () => finish());
    sock.on("close", () => finish());
    sock.on("error", (e: NodeJS.ErrnoException) => finish(data.length ? undefined : e.code === "ECONNREFUSED" ? "connection refused" : e.code === "ENOTFOUND" ? "host not found" : e.code ?? e.message));
  });
}

async function hello(t: Target, mode: HelloOptions["mode"], timeoutMs: number): Promise<ServerReply | { kind: "error"; error: string }> {
  const r = await exchange(t.host, t.port, clientHello({ host: t.host, mode }), (d) => parseServerReply(d).kind !== "incomplete", timeoutMs);
  const reply = parseServerReply(r.data);
  if (reply.kind === "incomplete") return r.error ? { kind: "error", error: r.error } : { kind: "alert", alert: "connection closed without a reply" };
  return reply;
}

/** The leaf certificate, via a normal handshake. Not verified: we report on it, we don't trust it. */
function certificate(t: Target, timeoutMs: number): Promise<{ der?: Buffer; authorized?: boolean; error?: string }> {
  return new Promise((resolve) => {
    let settled = false;
    const sock = tlsConnect({ host: t.host, port: t.port, ...(isIp(t.host) ? {} : { servername: t.host }), rejectUnauthorized: false, minVersion: "TLSv1" });
    const finish = (r: { der?: Buffer; authorized?: boolean; error?: string }) => { if (settled) return; settled = true; clearTimeout(timer); sock.destroy(); resolve(r); };
    const timer = setTimeout(() => finish({ error: "timed out" }), timeoutMs);
    sock.on("secureConnect", () => { const c = sock.getPeerCertificate(); finish({ ...(c?.raw ? { der: c.raw } : {}), authorized: sock.authorized }); });
    sock.on("error", (e) => finish({ error: e.message }));
  });
}

export interface TlsProbe {
  target: Target;
  reachable: boolean;
  error?: string;
  /** Highest version the server picked when offered TLS 1.3 and 1.2. */
  best?: { version: string; cipher: string; group?: string; helloRetry: boolean };
  /** Each older version, and whether the server accepted it when it was the highest offered. */
  legacy: { version: "TLSv1.2" | "TLSv1.1" | "TLSv1.0"; accepted: boolean; cipher?: string; reason?: string }[];
  cert?: { der: Buffer; trusted: boolean };
}

export async function probeTls(t: Target, o: ProbeOptions = {}): Promise<TlsProbe> {
  const ms = o.timeoutMs ?? 5000;
  const first = await hello(t, "tls13", ms);
  if (first.kind === "error") return { target: t, reachable: false, error: first.error, legacy: [] };
  if (first.kind === "not-tls") return { target: t, reachable: false, error: "the server did not answer with TLS", legacy: [] };
  const out: TlsProbe = { target: t, reachable: true, legacy: [] };
  if (first.kind === "hello") out.best = { version: first.version, cipher: first.cipher, ...(first.group ? { group: first.group } : {}), helloRetry: first.helloRetry };
  for (const v of ["TLSv1.2", "TLSv1.1", "TLSv1.0"] as const) {
    const r = await hello(t, v, ms);
    out.legacy.push(r.kind === "hello" && r.version === v ? { version: v, accepted: true, cipher: r.cipher } : { version: v, accepted: false, reason: r.kind === "alert" ? r.alert : r.kind === "error" ? r.error : r.kind === "hello" ? `server answered ${r.version}` : "no TLS reply" });
  }
  if (first.kind === "alert" && !out.legacy.some((l) => l.accepted)) { out.reachable = true; out.error = `every hello was refused (${first.alert})`; }
  const c = await certificate(t, ms);
  if (c.der) out.cert = { der: c.der, trusted: !!c.authorized };
  return out;
}

export interface SshProbe { target: Target; reachable: boolean; error?: string; kexinit?: SshKexInit }

export async function probeSsh(t: Target, o: ProbeOptions = {}): Promise<SshProbe> {
  let sent = false;
  const r = await exchange(t.host, t.port, null, (d, sock) => {
    // Send our version line once the server has sent its own, then wait for its KEXINIT.
    if (!sent && d.includes(Buffer.from("SSH-"))) { sent = true; sock.write(`${SSH_CLIENT_ID}\r\n`); }
    return parseSshReply(d).kind !== "incomplete";
  }, o.timeoutMs ?? 5000);
  const p = parseSshReply(r.data);
  if (p.kind === "kexinit") return { target: t, reachable: true, kexinit: p.kexinit };
  if (p.kind === "not-ssh") return { target: t, reachable: true, error: `not an SSH server: ${p.detail}` };
  return { target: t, reachable: false, error: r.error ?? (r.data.length ? "incomplete SSH reply" : "no reply") };
}

export type ProbeResult = TlsProbe | SshProbe;

/** Probe each target, a few at a time. */
export async function probeAll(targets: Target[], o: ProbeOptions & { concurrency?: number } = {}): Promise<ProbeResult[]> {
  const out: ProbeResult[] = new Array(targets.length);
  let next = 0;
  const worker = async () => { while (next < targets.length) { const i = next++; const t = targets[i]; out[i] = t.kind === "ssh" ? await probeSsh(t, o) : await probeTls(t, o); } };
  await Promise.all(Array.from({ length: Math.min(o.concurrency ?? 4, targets.length) }, worker));
  return out;
}
