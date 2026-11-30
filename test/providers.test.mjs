import assert from "node:assert/strict";
import { test } from "node:test";
import { ProviderError, createProvider } from "../src/providers.js";

// Each step answers one request; the last step repeats forever.
function fakeFetch(...steps) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    const step = steps.length > 1 ? steps.shift() : steps[0];
    return step(init);
  };
  fn.calls = calls;
  return fn;
}

const reply =
  (content, finish = "stop") =>
  () =>
    new Response(
      JSON.stringify({ model: "x/y", choices: [{ message: { content }, finish_reason: finish }], usage: { prompt_tokens: 10, completion_tokens: 5, cost: 0.002 } }),
      { status: 200 },
    );
const failure = (status, message) => () => new Response(JSON.stringify({ error: { message } }), { status });
const throwing = (error) => () => {
  throw error;
};

const messages = [{ role: "user", content: "hi" }];
const make = (fetchImpl, extra = {}) => createProvider({ apiKey: "k", fetchImpl, retries: 2, backoffBaseMs: 1, ...extra });

test("OpenRouter request shape, and usage is read back", async () => {
  const fetchImpl = fakeFetch(reply("hello"));
  const out = await make(fetchImpl).chat({ model: "a/b", messages, maxTokens: 123 });

  const [call] = fetchImpl.calls;
  assert.equal(call.url, "https://openrouter.ai/api/v1/chat/completions");
  assert.equal(call.headers.Authorization, "Bearer k");
  assert.equal(call.headers["X-Title"], "Round Table Council");
  assert.deepEqual(call.body, { model: "a/b", messages, max_tokens: 123, reasoning: { effort: "low" }, usage: { include: true } });
  assert.equal(out.text, "hello");
  assert.deepEqual(out.usage, { promptTokens: 10, completionTokens: 5, cost: 0.002 });
});

test("other endpoints get a plain OpenAI-style request with no OpenRouter extras", async () => {
  const fetchImpl = fakeFetch(reply("hello"));
  await make(fetchImpl, { baseUrl: "https://api.example.com/v1/" }).chat({ model: "gpt-x", messages });

  const [call] = fetchImpl.calls;
  assert.equal(call.url, "https://api.example.com/v1/chat/completions");
  assert.equal(call.headers["X-Title"], undefined);
  assert.equal(call.body.reasoning, undefined);
  assert.equal(call.body.usage, undefined);
});

test("rate limits and server errors are retried", async () => {
  const fetchImpl = fakeFetch(failure(429, "slow down"), failure(503, "busy"), reply("finally"));
  const out = await make(fetchImpl).chat({ model: "a/b", messages });
  assert.equal(out.text, "finally");
  assert.equal(fetchImpl.calls.length, 3);
});

test("gives up after the retry budget with a useful error", async () => {
  const fetchImpl = fakeFetch(failure(500, "boom"));
  await assert.rejects(make(fetchImpl).chat({ model: "a/b", messages }), (err) => err instanceof ProviderError && err.code === "server" && /boom/.test(err.message));
  assert.equal(fetchImpl.calls.length, 3);
});

test("a bad key or no credit is fatal and not retried", async () => {
  for (const [status, code] of [
    [401, "bad_key"],
    [402, "no_credit"],
  ]) {
    const fetchImpl = fakeFetch(failure(status, "nope"));
    await assert.rejects(make(fetchImpl).chat({ model: "a/b", messages }), (err) => err.fatal === true && err.code === code);
    assert.equal(fetchImpl.calls.length, 1);
  }
});

test("an unknown model is reported as such and not retried", async () => {
  for (const [status, message] of [
    [404, "Not found"],
    [400, "No endpoints found for model a/b"],
  ]) {
    const fetchImpl = fakeFetch(failure(status, message));
    await assert.rejects(make(fetchImpl).chat({ model: "a/b", messages }), (err) => err.code === "model_not_found" && !err.fatal);
    assert.equal(fetchImpl.calls.length, 1);
  }
});

test("other 4xx errors are not retried and keep the provider's message", async () => {
  const fetchImpl = fakeFetch(failure(400, "messages: too long"));
  await assert.rejects(make(fetchImpl).chat({ model: "a/b", messages }), (err) => err.code === "request_failed" && /too long/.test(err.message));
  assert.equal(fetchImpl.calls.length, 1);
});

test("drops the reasoning hint when a model rejects it", async () => {
  const fetchImpl = fakeFetch(failure(400, "Parameter reasoning is not supported by this model"), reply("ok"));
  const out = await make(fetchImpl).chat({ model: "a/b", messages });
  assert.equal(out.text, "ok");
  assert.ok(fetchImpl.calls[0].body.reasoning);
  assert.equal(fetchImpl.calls[1].body.reasoning, undefined);
});

test("a truncated answer is retried with more room", async () => {
  const fetchImpl = fakeFetch(reply('{"half":', "length"), reply("{}"));
  const out = await make(fetchImpl).chat({ model: "a/b", messages, maxTokens: 1000 });
  assert.equal(out.text, "{}");
  assert.equal(fetchImpl.calls[1].body.max_tokens, 2000);
});

test("network failures are retried, then explained", async () => {
  const fetchImpl = fakeFetch(throwing(new TypeError("fetch failed")));
  await assert.rejects(make(fetchImpl).chat({ model: "a/b", messages }), (err) => err.code === "network" && /openrouter\.ai/.test(err.message));
  assert.equal(fetchImpl.calls.length, 3);
});

test("an error object inside a 200 response is treated as an error", async () => {
  const inside = () => new Response(JSON.stringify({ error: { code: 429, message: "upstream busy" } }), { status: 200 });
  const fetchImpl = fakeFetch(inside, reply("ok"));
  const out = await make(fetchImpl).chat({ model: "a/b", messages });
  assert.equal(out.text, "ok");
  assert.equal(fetchImpl.calls.length, 2);
});

test("an empty reply is retried and then reported", async () => {
  const fetchImpl = fakeFetch(reply("   "));
  await assert.rejects(make(fetchImpl).chat({ model: "a/b", messages }), (err) => err.code === "empty");
  assert.equal(fetchImpl.calls.length, 3);
});

test("message content given as parts is joined", async () => {
  const parts = () => new Response(JSON.stringify({ choices: [{ message: { content: [{ text: "he" }, { text: "llo" }] }, finish_reason: "stop" }] }), { status: 200 });
  const out = await make(fakeFetch(parts)).chat({ model: "a/b", messages });
  assert.equal(out.text, "hello");
});

test("cancelling stops at once and is never retried", async () => {
  const controller = new AbortController();
  controller.abort();
  const fetchImpl = fakeFetch(reply("never"));
  await assert.rejects(make(fetchImpl).chat({ model: "a/b", messages, signal: controller.signal }), { name: "AbortError" });
  assert.equal(fetchImpl.calls.length, 0);

  const live = new AbortController();
  const hanging = (init) =>
    new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" }))));
  const slow = fakeFetch(hanging);
  const pending = make(slow).chat({ model: "a/b", messages, signal: live.signal });
  setTimeout(() => live.abort(), 10);
  await assert.rejects(pending, { name: "AbortError" });
  assert.equal(slow.calls.length, 1);
});

test("a model that never answers times out with a clear message", async () => {
  const hanging = (init) =>
    new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" }))));
  const provider = make(fakeFetch(hanging), { timeoutMs: 20, retries: 0 });
  await assert.rejects(provider.chat({ model: "a/b", messages }), (err) => err.code === "timeout" && /within 0 seconds|did not answer/.test(err.message));
});
