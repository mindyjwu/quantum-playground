// Claude provider, using the official Anthropic SDK. Loaded only when --ai is used, so the scanner itself keeps
// zero runtime dependencies. Credentials come from the environment (ANTHROPIC_API_KEY) or an `ant auth login` profile.
import type { JsonRequest, LlmProvider } from "./provider.ts";

export const DEFAULT_CLAUDE_MODEL = "claude-opus-5-5";

export class AiProviderError extends Error {
  constructor(message: string) { super(message); this.name = "AiProviderError"; }
}

export async function claudeProvider(opts: { model?: string } = {}): Promise<LlmProvider> {
  let mod: typeof import("@anthropic-ai/sdk");
  try { mod = await import("@anthropic-ai/sdk"); }
  catch { throw new AiProviderError("The Anthropic SDK is not installed. Run: npm install @anthropic-ai/sdk"); }
  const Anthropic = mod.default;
  let client: InstanceType<typeof Anthropic>;
  try { client = new Anthropic(); }
  catch { throw new AiProviderError("No Claude API credentials found. Run `ant auth login`, or set ANTHROPIC_API_KEY."); }
  const model = opts.model ?? DEFAULT_CLAUDE_MODEL;

  return {
    id: "claude", model, local: false,
    async generateJson(req: JsonRequest) {
      let res;
      try {
        res = await client.messages.create({
          model,
          max_tokens: req.maxTokens,
          system: req.system,
          messages: [{ role: "user", content: req.user }],
          output_config: { effort: "medium", format: { type: "json_schema", schema: req.schema } },
        });
      } catch (e) {
        if (e instanceof Anthropic.AuthenticationError) throw new AiProviderError("Claude API rejected the credentials. Run `ant auth login`, or check ANTHROPIC_API_KEY.");
        if (e instanceof Anthropic.RateLimitError) throw new AiProviderError("Claude API rate limit reached. Try again later or use a smaller --ai-max.");
        if (e instanceof Anthropic.APIError) throw new AiProviderError(`Claude API error ${e.status ?? ""}: ${e.message}`);
        throw new AiProviderError(`Could not reach the Claude API: ${(e as Error).message}`);
      }
      if (res.stop_reason === "refusal") throw new AiProviderError("Claude declined this request.");
      if (res.stop_reason === "max_tokens") throw new AiProviderError("Claude's answer was cut off (max_tokens). Use a smaller --ai-batch.");
      const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
      try { return JSON.parse(text); }
      catch { throw new AiProviderError("Claude returned output that is not valid JSON."); }
    },
  };
}
