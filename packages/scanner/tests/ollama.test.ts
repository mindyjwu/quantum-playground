import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { startSimulatedOllama, SIM_MODEL, simulatedReview, type SimServer } from "../scripts/ollama-sim.js";
import { RESPONSE_SCHEMA, SYSTEM_PROMPT } from "../src/ai/analyze.js";
import { describeHost, ollamaProvider, parseOllamaHost } from "../src/ai/ollama.js";
import { guarded, SecretLeakError } from "../src/ai/provider.js";
import { main, parseArgs } from "../src/cli.js";

const FX = new URL("../fixtures/acme-bank", import.meta.url).pathname;
const CONTRACTS = new URL("../fixtures/contracts", import.meta.url).pathname;
const EXPECTED = JSON.parse(readFileSync(new URL("../fixtures/acme-bank.expected.json", import.meta.url), "utf8"));
const PLANTED: string[] = EXPECTED.plantedSecrets;
const NOW = new Date("2026-12-10T00:00:00Z");
const REQ = { system: "sys", user: 'Review these 1 findings.\n\n[{"ref":"F1","rule":"r","file":"a.py","line":1,"asset":"RSA","risk":"quantum-vulnerable","snippet":"rsa.generate(2048)"}]', schema: { type: "object" }, maxTokens: 500 };
const quiet = () => { vi.spyOn(console, "log").mockImplementation(() => {}); return vi.spyOn(console, "error").mockImplementation(() => {}); };

describe("Ollama host address", () => {
  it("defaults to this machine and accepts the forms Ollama users write", () => {
    expect(parseOllamaHost(undefined)).toMatchObject({ loopback: true, encrypted: false });
    expect(parseOllamaHost(undefined).url.host).toBe("127.0.0.1:11434");
    expect(parseOllamaHost("localhost").url.host).toBe("localhost:11434");
    expect(parseOllamaHost("0.0.0.0:11434")).toMatchObject({ loopback: true });
    expect(parseOllamaHost("0.0.0.0:11434").url.host).toBe("127.0.0.1:11434");
    expect(parseOllamaHost("http://[::1]:9000")).toMatchObject({ loopback: true });
    expect(parseOllamaHost("http://gpu-box.internal:11434")).toMatchObject({ loopback: false, encrypted: false });
    expect(parseOllamaHost("https://llm.corp.example")).toMatchObject({ loopback: false, encrypted: true });
  });

  it("rejects addresses that are not a plain http(s) host", () => {
    expect(() => parseOllamaHost("ftp://x")).toThrow(/http or https/);
    expect(() => parseOllamaHost("http://user:pw@gpu-box:11434")).toThrow(/username or password/);
    expect(() => parseOllamaHost("http://gpu-box:11434/api")).toThrow(/scheme, host and port/);
    expect(() => parseOllamaHost("http://")).toThrow(/not a valid address/);
  });

  it("says plainly when requests would leave this machine", () => {
    expect(describeHost(parseOllamaHost(undefined))).toBe("on this machine (127.0.0.1:11434)");
    expect(describeHost(parseOllamaHost("gpu-box:11434"))).toMatch(/another machine over unencrypted http\. Make sure it is inside your own network/);
    expect(describeHost(parseOllamaHost("https://gpu-box"))).not.toMatch(/unencrypted/);
  });
});

describe("Ollama provider against the simulated model", () => {
  let sim: SimServer;
  beforeAll(async () => { sim = await startSimulatedOllama(); });
  afterAll(async () => { await sim.close(); });

  it("checks the model is pulled, then sends one non-streaming structured-output chat request", async () => {
    sim.requests.length = 0;
    const p = await ollamaProvider({ host: sim.url, model: SIM_MODEL });
    expect(p).toMatchObject({ id: "ollama", model: SIM_MODEL, local: true });
    const out = (await p.generateJson(REQ)) as { items: { ref: string; explanation: string }[] };
    expect(out.items).toHaveLength(1);
    expect(out.items[0]).toMatchObject({ ref: "F1", verdict: "confirmed" });
    expect(out.items[0].explanation).toMatch(/^\[Simulated\]/);
    expect(sim.requests.map((r) => `${r.method} ${r.path}`)).toEqual(["GET /api/tags", "POST /api/chat"]);
    expect(sim.requests[1].body).toEqual({
      model: SIM_MODEL, stream: false, format: { type: "object" },
      messages: [{ role: "system", content: "sys" }, { role: "user", content: REQ.user }],
      options: { temperature: 0, num_predict: 500 },
    });
  });

  it("explains how to fix a missing model or a server that is not running", async () => {
    await expect(ollamaProvider({ host: sim.url, model: "llama-not-pulled:8b" })).rejects.toThrow(/not available in Ollama.*ollama pull llama-not-pulled:8b/);
    const closed = await startSimulatedOllama();
    const url = closed.url;
    await closed.close();
    await expect(ollamaProvider({ host: url, model: SIM_MODEL })).rejects.toThrow(/Could not reach Ollama.*ollama serve/);
  });

  it("turns each failure mode into a clear error", async () => {
    const p = await ollamaProvider({ host: sim.url, model: SIM_MODEL, timeoutMs: 300 });
    const cases: [SimServer["mode"], RegExp][] = [
      ["invalid-json", /not valid JSON/], ["truncated", /cut off/], ["server-error", /Ollama error 500: simulated server failure/], ["slow", /took longer than/],
    ];
    for (const [mode, msg] of cases) {
      sim.mode = mode;
      await expect(p.generateJson(REQ)).rejects.toThrow(msg);
    }
    sim.mode = "ok";
  });

  it("the secret guard runs before Ollama too: nothing secret-shaped reaches the model", async () => {
    sim.requests.length = 0;
    const g = guarded(await ollamaProvider({ host: sim.url, model: SIM_MODEL }));
    await expect(g.generateJson({ ...REQ, user: 'aws_key = "AKIAIOSFODNN7EXAMPLE"' })).rejects.toBeInstanceOf(SecretLeakError);
    expect(sim.requests.filter((r) => r.path === "/api/chat")).toHaveLength(0);
  });
});

describe("CLI with --provider ollama", () => {
  let sim: SimServer;
  beforeAll(async () => { sim = await startSimulatedOllama(); });
  afterAll(async () => { await sim.close(); });

  it("parses the new options", () => {
    expect(parseArgs(["scan", ".", "--provider", "ollama"])).toMatchObject({ provider: "ollama", error: "" });
    expect(parseArgs(["scan", ".", "--ai-batch", "0"]).error).toMatch(/--ai-batch/);
    expect(parseArgs(["scan", ".", "--ai-batch", "8"]).aiBatch).toBe(8);
    expect(parseArgs(["scan", ".", "--ollama-host", "ftp://x"]).error).toMatch(/http or https/);
  });

  it("reviews the demo repo end to end, changes no score, and sends no secret, person or contract text", async () => {
    quiet();
    const a = mkdtempSync(join(tmpdir(), "qsafe-ol-")), b = mkdtempSync(join(tmpdir(), "qsafe-ol-"));
    const args = ["--quiet", "--no-git", "--sector", "bank", "--contracts", CONTRACTS];
    expect(await main(["scan", FX, "--out", a, ...args], { now: NOW })).toBe(0);
    sim.requests.length = 0;
    expect(await main(["scan", FX, "--out", b, ...args, "--ai", "--provider", "ollama", "--ollama-host", sim.url, "--model", SIM_MODEL], { now: NOW })).toBe(0);
    vi.restoreAllMocks();

    const pa = JSON.parse(readFileSync(join(a, "plan.json"), "utf8")), pb = JSON.parse(readFileSync(join(b, "plan.json"), "utf8"));
    expect(pb.items.map((i: any) => [i.findingId, i.score, i.priority])).toEqual(pa.items.map((i: any) => [i.findingId, i.score, i.priority]));
    expect(pb.summary.ai).toMatchObject({ used: true, provider: "ollama", model: SIM_MODEL });
    const reviewed = pb.items.filter((i: any) => i.ai);
    expect(reviewed.length).toBeGreaterThan(30);
    expect(reviewed.every((i: any) => i.ai.explanation.startsWith("[Simulated]"))).toBe(true);
    expect(reviewed.some((i: any) => i.detector === "contract" || i.risk === "secret-exposed")).toBe(false);

    const chats = sim.requests.filter((r) => r.path === "/api/chat");
    expect(chats.length).toBeGreaterThan(1);
    for (const c of chats) {
      expect(c.body.format).toEqual(RESPONSE_SCHEMA);
      expect(c.body.messages[0].content).toBe(SYSTEM_PROMPT);
      expect(JSON.parse(c.body.messages[1].content.slice(c.body.messages[1].content.indexOf("["))).length).toBeLessThanOrEqual(5);
    }
    const sent = JSON.stringify(sim.requests);
    for (const s of PLANTED) expect(sent).not.toContain(s);
    const people = JSON.parse(readFileSync(new URL("../fixtures/acme-bank.history.json", import.meta.url), "utf8")).commits.flatMap((c: any) => [c.author, c.email]);
    for (const who of people) expect(sent).not.toContain(who);
    const clauses = pb.items.filter((i: any) => i.detector === "contract");
    expect(clauses.length).toBeGreaterThan(10);
    for (const c of clauses) { expect(sent).not.toContain(c.file); expect(sent).not.toContain(c.snippet.slice(0, 60)); }
    expect(sent).not.toMatch(/Bluefin|Keystone|Harbor|Cirrus/i);
  });

  it("an Ollama that is not running never breaks the scan", async () => {
    const err = quiet();
    const out = mkdtempSync(join(tmpdir(), "qsafe-ol-"));
    expect(await main(["scan", FX, "--out", out, "--no-git", "--ai", "--provider", "ollama", "--ollama-host", "http://127.0.0.1:9"], { now: NOW })).toBe(0);
    expect(JSON.parse(readFileSync(join(out, "plan.json"), "utf8")).summary.ai).toMatchObject({ used: false, error: expect.stringMatching(/Could not reach Ollama/) });
    expect(err.mock.calls.flat().join("\n")).toMatch(/AI review skipped: Could not reach Ollama/);
    vi.restoreAllMocks();
  });

  it("warns, even with --quiet, when the model runs on another machine", async () => {
    const err = quiet();
    const remote = { id: "ollama", model: "m", local: false, host: parseOllamaHost("gpu-box:11434"), generateJson: async () => ({ items: [] }) };
    const out = mkdtempSync(join(tmpdir(), "qsafe-ol-"));
    expect(await main(["scan", FX, "--out", out, "--quiet", "--no-git", "--ai", "--provider", "ollama", "--ai-max", "1"], { now: NOW, provider: async () => remote })).toBe(0);
    expect(err.mock.calls.flat().join("\n")).toMatch(/gpu-box:11434, another machine over unencrypted http/);
    vi.restoreAllMocks();
  });
});

describe("the simulated model", () => {
  it("doubts comments, log strings and test files, and labels every answer as simulated", () => {
    const base = { ref: "F1", rule: "code.python.rsa", file: "app/x.py", line: 3, asset: "RSA", risk: "quantum-vulnerable", snippet: "key = rsa.generate_private_key(65537, 2048)" };
    expect(simulatedReview(base).verdict).toBe("confirmed");
    expect(simulatedReview({ ...base, snippet: "# TODO replace RSA" }).verdict).toBe("likely-false-positive");
    expect(simulatedReview({ ...base, snippet: 'logger.info("RSA key loaded")' }).verdict).toBe("likely-false-positive");
    expect(simulatedReview({ ...base, file: "tests/test_rsa.py" }).verdict).toBe("needs-review");
    expect(simulatedReview(base).explanation).toMatch(/^\[Simulated\].*not a real AI/);
  });
});
