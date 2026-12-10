// Local-model provider: an open-weight model served by Ollama (https://ollama.com) on this machine or inside the
// customer's own network, so customer code never has to leave their environment. Same LlmProvider interface as
// Claude, and the same guarded() secret check runs before every request.
//
// Uses Ollama's /api/chat endpoint with structured output (`format` = the JSON Schema), streaming off and
// temperature 0. No SDK, no new dependency: plain fetch.
import { AiProviderError } from "./claude.ts";
import type { JsonRequest, LlmProvider } from "./provider.ts";

/** A general open-weight model that handles JSON-schema output well. Any model you have pulled works: --model <name>. */
export const DEFAULT_OLLAMA_MODEL = "qwen2.5-coder:7b";
export const DEFAULT_OLLAMA_HOST = "http://127.0.0.1:11434";
export const DEFAULT_OLLAMA_TIMEOUT_MS = 300_000;

export interface OllamaHost { url: URL; loopback: boolean; encrypted: boolean }

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/**
 * Parse a host the way Ollama users write it: "127.0.0.1:11434", "http://gpu-box:11434", "0.0.0.0" (meaning this
 * machine). Only http and https, no username or password in the URL, no path.
 */
export function parseOllamaHost(raw: string | undefined): OllamaHost {
  let s = (raw ?? "").trim() || DEFAULT_OLLAMA_HOST;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = `http://${s}`;
  let url: URL;
  try { url = new URL(s); } catch { throw new AiProviderError(`Ollama host "${raw}" is not a valid address. Example: http://127.0.0.1:11434`); }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new AiProviderError(`Ollama host must use http or https, not ${url.protocol.replace(":", "")}.`);
  if (url.username || url.password) throw new AiProviderError("Do not put a username or password in the Ollama host address.");
  if (url.pathname !== "/" || url.search || url.hash) throw new AiProviderError(`Ollama host must be just a scheme, host and port (for example http://127.0.0.1:11434), not "${raw}".`);
  if (url.hostname === "0.0.0.0" || url.hostname === "[::]") url.hostname = "127.0.0.1"; // Ollama's "listen everywhere" means "this machine" to a client
  if (!url.port) url.port = url.protocol === "https:" ? "443" : "11434";
  const loopback = LOOPBACK.has(url.hostname) || /^127\./.test(url.hostname);
  return { url, loopback, encrypted: url.protocol === "https:" };
}

/** One-line description of where requests go, shown before anything is sent. */
export function describeHost(h: OllamaHost): string {
  if (h.loopback) return `on this machine (${h.url.host})`;
  return `at ${h.url.host}, another machine${h.encrypted ? "" : " over unencrypted http"}. Make sure it is inside your own network`;
}

export interface OllamaOptions {
  model?: string;
  /** Host address. Defaults to OLLAMA_HOST, then http://127.0.0.1:11434. */
  host?: string;
  timeoutMs?: number;
  /** Injected for tests. */
  fetch?: typeof fetch;
}

const PULL_HINT = (model: string) => `Run: ollama pull ${model}  (or choose a model you have with --model; list them with: ollama list)`;

export async function ollamaProvider(o: OllamaOptions = {}): Promise<LlmProvider & { host: OllamaHost }> {
  const host = parseOllamaHost(o.host ?? process.env.OLLAMA_HOST);
  const model = o.model ?? DEFAULT_OLLAMA_MODEL;
  const doFetch = o.fetch ?? globalThis.fetch;
  const timeoutMs = o.timeoutMs ?? DEFAULT_OLLAMA_TIMEOUT_MS;
  const endpoint = (p: string) => new URL(p, host.url).toString();
  const unreachable = () => new AiProviderError(`Could not reach Ollama at ${host.url.host}. Start it with \`ollama serve\` (or open the Ollama app), or point --ollama-host at the machine that runs it.`);

  // Check the server is up and the model is pulled before sending any finding, so the error is clear and early.
  let tags: Response;
  try { tags = await doFetch(endpoint("/api/tags"), { signal: AbortSignal.timeout(10_000) }); }
  catch { throw unreachable(); }
  if (!tags.ok) throw new AiProviderError(`Ollama at ${host.url.host} answered ${tags.status} to a model listing. Is this an Ollama server?`);
  let names: string[] = [];
  try { names = (((await tags.json()) as { models?: { name?: string; model?: string }[] }).models ?? []).flatMap((m) => [m.name ?? "", m.model ?? ""]).filter(Boolean); }
  catch { throw new AiProviderError(`Ollama at ${host.url.host} returned a model listing that is not valid JSON. Is this an Ollama server?`); }
  const wanted = model.includes(":") ? [model] : [model, `${model}:latest`];
  if (!names.some((n) => wanted.includes(n))) throw new AiProviderError(`Model "${model}" is not available in Ollama at ${host.url.host}. ${PULL_HINT(model)}`);

  return {
    id: "ollama", model, local: host.loopback, host,
    async generateJson(req: JsonRequest) {
      const body = {
        model,
        stream: false,
        format: req.schema,
        messages: [{ role: "system", content: req.system }, { role: "user", content: req.user }],
        options: { temperature: 0, num_predict: req.maxTokens },
      };
      let res: Response;
      try {
        res = await doFetch(endpoint("/api/chat"), {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (e) {
        if ((e as Error).name === "TimeoutError") throw new AiProviderError(`The local model took longer than ${Math.round(timeoutMs / 1000)} s. Try a smaller model or a smaller --ai-max.`);
        throw unreachable();
      }
      if (!res.ok) {
        let detail = "";
        try { detail = String(((await res.json()) as { error?: unknown }).error ?? "").slice(0, 200); } catch { /* not JSON */ }
        if (res.status === 404) throw new AiProviderError(`Model "${model}" is not available in Ollama. ${PULL_HINT(model)}`);
        throw new AiProviderError(`Ollama error ${res.status}${detail ? `: ${detail}` : ""}`);
      }
      let data: { message?: { content?: unknown }; done_reason?: string };
      try { data = (await res.json()) as typeof data; }
      catch { throw new AiProviderError("Ollama returned a response that is not valid JSON."); }
      if (data.done_reason === "length") throw new AiProviderError("The local model's answer was cut off (too long). Use a smaller --ai-max, or a model with a larger context.");
      const text = typeof data.message?.content === "string" ? data.message.content : "";
      try { return JSON.parse(text); }
      catch { throw new AiProviderError(`The local model (${model}) returned output that is not valid JSON. Larger models follow the schema more reliably.`); }
    },
  };
}
