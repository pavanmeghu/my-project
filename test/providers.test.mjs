import assert from "node:assert/strict";
import { test } from "node:test";
import { ProviderError, addressSpaceOf, createProvider, fetchModelCatalog, normalizeBaseUrl } from "../src/providers.js";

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

// ---------------------------------------------------------------- credit and balance (402)

test("402 with no amount: the account has no credit; the provider's own words are shown and the run stops", async () => {
  const fetchImpl = fakeFetch(failure(402, "Insufficient credits. Add more using https://openrouter.ai/settings/credits"));
  await assert.rejects(
    make(fetchImpl).chat({ model: "a/b", messages }),
    (err) =>
      err.fatal === true &&
      err.code === "no_credit" &&
      /Insufficient credits/.test(err.message) &&
      /no usable credit/.test(err.message) &&
      err.helpUrl === "https://openrouter.ai/settings/credits",
  );
  assert.equal(fetchImpl.calls.length, 1, "a 402 is never retried unchanged");
});

test("402 'can only afford N': one retry with a smaller reply limit that fits the balance", async () => {
  const message = "This request requires more credits, or fewer max_tokens. You requested up to 4000 tokens, but can only afford 1500. To increase, visit https://openrouter.ai/settings/credits";
  const fetchImpl = fakeFetch(failure(402, message), reply("ok"));
  const out = await make(fetchImpl).chat({ model: "a/b", messages, maxTokens: 4000 });
  assert.equal(out.text, "ok");
  assert.deepEqual(fetchImpl.calls.map((c) => c.body.max_tokens), [4000, 1425], "retried with 95% of what is affordable");
});

test("402 'can only afford N' with almost nothing affordable: stop, and say why, in the provider's words", async () => {
  const fetchImpl = fakeFetch(failure(402, "This request requires more credits, or fewer max_tokens. You requested up to 4000 tokens, but can only afford 300."));
  await assert.rejects(
    make(fetchImpl).chat({ model: "a/b", messages, maxTokens: 4000 }),
    (err) => err.fatal === true && err.code === "unaffordable" && err.affordable === 300 && /can only afford 300/.test(err.message) && /Economy/.test(err.message),
  );
  assert.equal(fetchImpl.calls.length, 1, "300 tokens would cut every answer off, so it is not worth retrying");
});

test("a balance-limited reply limit is a ceiling: a cut-off reply is not retried with more room than the balance allows", async () => {
  const fetchImpl = fakeFetch(failure(402, "You requested up to 4000 tokens, but can only afford 1000."), reply('{"half":', "length"));
  await assert.rejects(make(fetchImpl).chat({ model: "a/b", messages, maxTokens: 4000 }), (err) => err.code === "truncated" && err.retryable === false);
  assert.deepEqual(fetchImpl.calls.map((c) => c.body.max_tokens), [4000, 950], "no third attempt at the same limit");
});

test("only OpenRouter gets OpenRouter links in its errors", async () => {
  const other = make(fakeFetch(failure(402, "Payment required")), { baseUrl: "https://api.example.com/v1" });
  await assert.rejects(other.chat({ model: "gpt-x", messages }), (err) => err.code === "no_credit" && err.helpUrl === undefined);
  const keyed = make(fakeFetch(failure(401, "nope")));
  await assert.rejects(keyed.chat({ model: "a/b", messages }), (err) => err.code === "bad_key" && err.helpUrl === "https://openrouter.ai/settings/keys");
});

test("a very long provider message is shortened rather than flooding the screen", async () => {
  await assert.rejects(make(fakeFetch(failure(402, `Insufficient credits. ${"x".repeat(2000)}`))).chat({ model: "a/b", messages }), (err) => err.message.length < 600);
});

// ---------------------------------------------------------------- programs on this computer (local gateways)

test("addresses are sorted into this computer, the local network, or the internet", () => {
  for (const host of ["localhost", "127.0.0.1", "127.1.2.3", "[::1]", "::1", "foo.localhost"]) assert.equal(addressSpaceOf(host), "loopback", host);
  for (const host of ["192.168.1.20", "10.0.0.5", "172.16.4.4", "172.31.255.1", "169.254.1.1", "printer.local", "fd12:3456::1", "fe80::1"]) assert.equal(addressSpaceOf(host), "local", host);
  for (const host of ["openrouter.ai", "api.openai.com", "8.8.8.8", "172.32.0.1", "172.15.0.1", "192.169.0.1", "example.com"]) assert.equal(addressSpaceOf(host), undefined, host);
});

test("a bare address gets /v1; an address with a path is left alone", () => {
  assert.equal(normalizeBaseUrl("http://127.0.0.1:31415"), "http://127.0.0.1:31415/v1");
  assert.equal(normalizeBaseUrl("http://127.0.0.1:31415/"), "http://127.0.0.1:31415/v1");
  assert.equal(normalizeBaseUrl("  http://127.0.0.1:11434/v1/ "), "http://127.0.0.1:11434/v1");
  assert.equal(normalizeBaseUrl("https://openrouter.ai/api/v1"), "https://openrouter.ai/api/v1");
  assert.equal(normalizeBaseUrl("https://api.groq.com/openai/v1"), "https://api.groq.com/openai/v1");
  assert.equal(normalizeBaseUrl("http://[::1]:1234"), "http://[::1]:1234/v1");
});

test("requests to a program on this computer or network are marked for the browser's permission check", async () => {
  for (const [baseUrl, space] of [
    ["http://127.0.0.1:31415", "loopback"],
    ["http://localhost:11434/v1", "loopback"],
    ["http://192.168.1.20:8000/v1", "local"],
  ]) {
    const seen = [];
    const fetchImpl = async (url, init) => {
      seen.push({ url, space: init.targetAddressSpace });
      return reply("hi")();
    };
    await createProvider({ baseUrl, apiKey: "k", fetchImpl }).chat({ model: "auto", messages });
    assert.equal(seen[0].space, space, baseUrl);
    assert.match(seen[0].url, /\/v1\/chat\/completions$/);
  }
  for (const baseUrl of ["https://openrouter.ai/api/v1", "https://api.example.com/v1"]) {
    let init;
    await createProvider({ baseUrl, fetchImpl: async (_url, i) => ((init = i), reply("hi")()) }).chat({ model: "x", messages });
    assert.equal("targetAddressSpace" in init, false, `${baseUrl} is on the internet and must not carry the marker`);
  }
});

// The browser-only diagnosis needs a page address; tests act as a page by giving the global one.
async function asPage(origin, fn) {
  const had = Object.getOwnPropertyDescriptor(globalThis, "location");
  globalThis.location = { origin };
  try {
    return await fn();
  } finally {
    if (had) Object.defineProperty(globalThis, "location", had);
    else delete globalThis.location;
  }
}
const local = (fetchImpl) => createProvider({ baseUrl: "http://127.0.0.1:31415", apiKey: "k", fetchImpl, retries: 6, backoffBaseMs: 1 });

test("a local program that is not running fails fast, in plain words (command line)", async () => {
  const fetchImpl = fakeFetch(throwing(new TypeError("fetch failed")));
  await assert.rejects(
    local(fetchImpl).chat({ model: "auto", messages }),
    (err) => err.code === "network" && /Is it running on this computer/.test(err.message) && /127\.0\.0\.1:31415/.test(err.message) && !/Allow|website/.test(err.message),
  );
  assert.equal(fetchImpl.calls.length, 2, "one retry, not seven");
});

test("on a website, nothing answering is reported as 'not running', with the permission hint", async () => {
  await asPage("https://pavanmeghu.github.io", async () => {
    const fetchImpl = async () => {
      throw new TypeError("Failed to fetch");
    };
    await assert.rejects(local(fetchImpl).chat({ model: "auto", messages }), (err) => /Is it running on this computer/.test(err.message) && /choose Allow/.test(err.message) && !/did not accept this page/.test(err.message));
  });
});

test("on a website, a program that answers but refuses the page is told apart, and the exact address to allow is shown", async () => {
  await asPage("https://pavanmeghu.github.io", async () => {
    const calls = [];
    const fetchImpl = async (url, init) => {
      calls.push({ url, mode: init.mode, space: init.targetAddressSpace });
      if (init.mode === "no-cors") return new Response(null, { status: 200 }); // something is there; the page may not read it
      throw new TypeError("Failed to fetch"); // the normal request is refused by CORS
    };
    await assert.rejects(
      local(fetchImpl).chat({ model: "auto", messages }),
      (err) =>
        /127\.0\.0\.1:31415 is running, but it did not accept this page/.test(err.message) &&
        /add https:\/\/pavanmeghu\.github\.io to its list of allowed websites/.test(err.message) &&
        /DASHBOARD_ORIGINS to https:\/\/pavanmeghu\.github\.io/.test(err.message) &&
        !/Is it running/.test(err.message),
    );
    assert.equal(calls.filter((c) => c.mode === "no-cors").length, 1, "the probe runs once, at the final failure, not on every attempt");
    assert.equal(calls.find((c) => c.mode === "no-cors").space, "loopback");
    assert.match(calls.find((c) => c.mode === "no-cors").url, /\/v1\/models$/);
  });
});

test("a page opened from a file is told why it cannot work with such a program", async () => {
  await asPage("null", async () => {
    const fetchImpl = async (_url, init) => {
      if (init.mode === "no-cors") return new Response(null, { status: 200 });
      throw new TypeError("Failed to fetch");
    };
    await assert.rejects(local(fetchImpl).chat({ model: "auto", messages }), (err) => /does not accept a page opened from a file/.test(err.message));
  });
});

test("the probe cannot hang the failure message", async () => {
  await asPage("https://pavanmeghu.github.io", async () => {
    const started = Date.now();
    const fetchImpl = (_url, init) =>
      init.mode === "no-cors"
        ? new Promise((_resolve, reject) => init.signal.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" }))))
        : Promise.reject(new TypeError("Failed to fetch"));
    await assert.rejects(local(fetchImpl).chat({ model: "auto", messages }), (err) => /Is it running on this computer/.test(err.message));
    assert.ok(Date.now() - started < 8000, `took ${Date.now() - started}ms`);
  });
});

test("a model that caps its reply length: retry once with the limit it quotes", async () => {
  const fetchImpl = fakeFetch(failure(400, "max_tokens is too large: 8000. This model supports at most 4096 completion tokens"), reply("ok"));
  const out = await make(fetchImpl).chat({ model: "a/b", messages, maxTokens: 8000 });
  assert.equal(out.text, "ok");
  assert.deepEqual(fetchImpl.calls.map((c) => c.body.max_tokens), [8000, 4096]);
});

test("a reply-length error with no figure falls back to a common safe limit, and only once", async () => {
  const fetchImpl = fakeFetch(failure(400, "Invalid value for max_tokens"));
  await assert.rejects(make(fetchImpl).chat({ model: "a/b", messages, maxTokens: 8000 }), (err) => err.code === "token_limit");
  assert.deepEqual(fetchImpl.calls.map((c) => c.body.max_tokens), [8000, 4096], "asked again at 4096, then stopped");
});

test("a 'context length' complaint is about the prompt, not the reply limit, and is not retried as one", async () => {
  const fetchImpl = fakeFetch(failure(400, "This model's maximum context length is 8192 tokens, and max_tokens plus the prompt is larger"));
  await assert.rejects(make(fetchImpl).chat({ model: "a/b", messages, maxTokens: 4000 }), (err) => err.code !== "token_limit");
  assert.equal(fetchImpl.calls.length, 1);
});

test("a gateway that names a model with no provider behind it is treated as 'model not available' so the seat can fall back", async () => {
  const fetchImpl = fakeFetch(failure(503, "Model 'foo' has no providers with an enabled key. Use 'auto' to auto-route."));
  await assert.rejects(make(fetchImpl).chat({ model: "foo", messages }), (err) => err.code === "model_not_found" && !err.fatal);
  assert.equal(fetchImpl.calls.length, 1, "not retried as an outage");
});

test("the model list: sends the key, adds /v1, skips models that cannot answer right now, and fills in missing names", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, auth: init.headers?.Authorization, space: init.targetAddressSpace });
    return new Response(
      JSON.stringify({
        object: "list",
        data: [
          { id: "auto", object: "model", available: true },
          { id: "llama-3.3-70b", name: "Llama 3.3 70B", available: true, context_length: 131072 },
          { id: "needs-a-key", available: false },
          { id: "plain-openai-style", object: "model" },
        ],
      }),
      { status: 200 },
    );
  };
  const models = await fetchModelCatalog({ baseUrl: "http://127.0.0.1:31415", apiKey: "secret", fetchImpl });
  assert.deepEqual(models.map((m) => m.id), ["auto", "llama-3.3-70b", "plain-openai-style"]);
  assert.equal(models[0].name, "auto");
  assert.equal(models[1].name, "Llama 3.3 70B");
  assert.deepEqual(calls, [{ url: "http://127.0.0.1:31415/v1/models", auth: "Bearer secret", space: "loopback" }]);
});

test("the model list: a rejected key is reported with its status; OpenRouter's public list needs no key", async () => {
  const denied = async () => new Response("{}", { status: 401 });
  await assert.rejects(fetchModelCatalog({ baseUrl: "http://127.0.0.1:31415/v1", apiKey: "bad", fetchImpl: denied }), (err) => err.status === 401);

  let init;
  const open = async (_url, i) => ((init = i), new Response(JSON.stringify({ data: [{ id: "a/b", name: "A B" }] }), { status: 200 }));
  const models = await fetchModelCatalog({ fetchImpl: open });
  assert.equal(models[0].id, "a/b");
  assert.equal(init.headers, undefined, "no key, no Authorization header");
});
