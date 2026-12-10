// A simulated Ollama server for tests and demos. It speaks the two endpoints QSafe uses (/api/tags, /api/chat),
// answers with deterministic rule-of-thumb reviews instead of a real model, and records every request it gets, so
// tests can check exactly what would leave the machine. Every explanation starts with "[Simulated]" so nobody
// mistakes its output for a real AI review.
//
//   npm run ollama-sim                 # listens on http://127.0.0.1:11435
//   qsafe scan <path> --ai --provider ollama --ollama-host http://127.0.0.1:11435 --model qsafe-simulated
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";

export const SIM_MODEL = "qsafe-simulated";

/** How the simulated server behaves; the non-"ok" modes reproduce real failure cases. */
export type SimMode = "ok" | "invalid-json" | "truncated" | "server-error" | "slow" | "no-models";

export interface SimRequest { path: string; method: string; body: any }
export interface SimServer { url: string; requests: SimRequest[]; mode: SimMode; close(): Promise<void> }

interface Item { ref: string; rule: string; file: string; line: number; asset: string; risk: string; snippet: string }

/** Deterministic stand-in for a model's judgement: comments, log strings and test files are doubted, the rest confirmed. */
export function simulatedReview(it: Item) {
  const s = it.snippet.trim();
  const comment = /^(\/\/|#|\*|\/\*|<!--|--)/.test(s);
  const logOnly = /\b(log|logger|print|println|printf|console\.(log|warn|error)|puts)\b/i.test(s) && /["'`]/.test(s);
  const testFile = /(^|\/)(tests?|spec|__tests__)(\/|$)|[._-](test|spec)\.[a-z]+$/i.test(it.file);
  const verdict = comment || logOnly ? "likely-false-positive" : testFile ? "needs-review" : "confirmed";
  const why =
    verdict === "likely-false-positive" ? `This line only mentions ${it.asset} in ${comment ? "a comment" : "a log or print message"}; it does not appear to use it.`
    : verdict === "needs-review" ? `This is in a test file, so it may be a test vector rather than production use of ${it.asset}.`
    : `This line uses ${it.asset}, which the scanner rates "${it.risk}".`;
  const config = /\.(conf|ya?ml|json|ini|toml|properties|xml|tf)$/i.test(it.file) || /^config\./.test(it.rule);
  const steps = config
    ? [`Find which service reads ${it.file} and which versions of its TLS or crypto library it runs.`, `Change this setting to a quantum-safe or hybrid option the service supports.`, `Roll it out to one environment first and check clients can still connect.`]
    : [`Wrap the ${it.asset} call behind one interface so the algorithm can be swapped in one place.`, `Add the replacement algorithm (ML-KEM or ML-DSA, or a hybrid) once your crypto library supports it; check its version.`, `Run the existing tests, then add one that round-trips data through the new algorithm.`];
  const big = it.risk === "secret-exposed" || it.risk === "quantum-vulnerable";
  return {
    ref: it.ref, verdict,
    explanation: `[Simulated] ${why} This answer comes from the simulated model, not a real AI.`,
    steps: verdict === "likely-false-positive" ? ["Confirm no other code path uses this algorithm, then mark the finding as reviewed."] : steps,
    effort_size: verdict === "likely-false-positive" ? "S" : big ? "M" : "S",
    effort_days_low: verdict === "likely-false-positive" ? 0.5 : big ? 2 : 1,
    effort_days_high: verdict === "likely-false-positive" ? 1 : big ? 5 : 2,
  };
}

const readBody = (req: IncomingMessage) => new Promise<string>((ok, fail) => {
  const chunks: Buffer[] = [];
  req.on("data", (c: Buffer) => chunks.push(c)).on("end", () => ok(Buffer.concat(chunks).toString("utf8"))).on("error", fail);
});

/** Start the simulator. Port 0 picks a free port. Listens on loopback only. */
export async function startSimulatedOllama(o: { port?: number; mode?: SimMode; model?: string; slowMs?: number } = {}): Promise<SimServer> {
  const model = o.model ?? SIM_MODEL;
  const requests: SimRequest[] = [];
  const state: SimServer = { url: "", requests, mode: o.mode ?? "ok", close: async () => {} };
  const send = (res: import("node:http").ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
  };
  const server: Server = createServer(async (req, res) => {
    const raw = req.method === "POST" ? await readBody(req) : "";
    let body: any = null;
    try { body = raw ? JSON.parse(raw) : null; } catch { body = raw; }
    requests.push({ path: req.url ?? "", method: req.method ?? "", body });
    if (req.method === "GET" && req.url === "/api/tags") {
      return send(res, 200, { models: state.mode === "no-models" ? [] : [{ name: `${model}:latest`, model: `${model}:latest`, details: { family: "simulated" } }] });
    }
    if (req.method === "POST" && req.url === "/api/chat") {
      if (!body || typeof body !== "object") return send(res, 400, { error: "invalid request body" });
      if (body.model !== model && body.model !== `${model}:latest`) return send(res, 404, { error: `model "${body.model}" not found, try pulling it first` });
      if (state.mode === "server-error") return send(res, 500, { error: "simulated server failure" });
      if (state.mode === "slow") await new Promise((r) => setTimeout(r, o.slowMs ?? 2000));
      const user: string = body.messages?.find((m: any) => m.role === "user")?.content ?? "";
      let items: Item[] = [];
      try { items = JSON.parse(user.slice(user.indexOf("["))); } catch { items = []; }
      const content =
        state.mode === "invalid-json" ? "Sure! Here is my review: the findings look fine."
        : state.mode === "truncated" ? '{"items":[{"ref":"F1","verd'
        : JSON.stringify({ items: items.map(simulatedReview) });
      return send(res, 200, {
        model: body.model, created_at: "2026-12-10T12:00:00Z",
        message: { role: "assistant", content },
        done: true, done_reason: state.mode === "truncated" ? "length" : "stop",
      });
    }
    send(res, 404, { error: "not found" });
  });
  await new Promise<void>((ok) => server.listen(o.port ?? 0, "127.0.0.1", ok));
  state.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  state.close = () => new Promise<void>((ok) => { server.closeAllConnections(); server.close(() => ok()); });
  return state;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.argv[2] ?? 11435);
  const s = await startSimulatedOllama({ port });
  console.log(`Simulated Ollama (model "${SIM_MODEL}") listening on ${s.url}. Answers are rule-of-thumb, not a real model. Ctrl+C to stop.`);
  console.log(`Try: qsafe scan <path> --ai --provider ollama --ollama-host ${s.url} --model ${SIM_MODEL}`);
}
