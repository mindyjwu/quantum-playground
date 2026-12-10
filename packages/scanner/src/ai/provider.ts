// One interface for every model provider: Claude today, a local open-weight model (Ollama) in M7.
// Every provider is wrapped in guarded(), which inspects the exact text about to leave the machine and refuses to
// send it if anything secret-shaped is present. That check runs no matter which provider or caller is used.
import { findSecrets } from "../redact.ts";

export interface JsonRequest {
  system: string;
  user: string;
  /** JSON Schema the response must follow (structured output). */
  schema: Record<string, unknown>;
  maxTokens: number;
}

export interface LlmProvider {
  readonly id: string;
  readonly model: string;
  /** True when the model runs on this machine or inside the customer's network, so code never leaves it. */
  readonly local: boolean;
  generateJson(req: JsonRequest): Promise<unknown>;
}

export class SecretLeakError extends Error {
  kinds: string[];
  constructor(kinds: string[]) {
    super(`Refusing to send an AI request: it contains what looks like secret material (${[...new Set(kinds)].join(", ")}). Nothing was sent.`);
    this.kinds = kinds;
    this.name = "SecretLeakError";
  }
}

/** Throws SecretLeakError if the text contains anything the secret detector would mask. */
export function assertNoSecrets(text: string): void {
  const hits = findSecrets(text);
  if (hits.length) throw new SecretLeakError(hits.map((h) => h.kind));
}

/** Wrap a provider so every request is checked for secrets before it is sent. */
export function guarded(p: LlmProvider): LlmProvider {
  return {
    id: p.id, model: p.model, local: p.local,
    async generateJson(req) {
      assertNoSecrets(`${req.system}\n${req.user}`);
      return p.generateJson(req);
    },
  };
}

export const PROVIDERS = ["claude", "ollama"] as const;
export type ProviderId = (typeof PROVIDERS)[number];
